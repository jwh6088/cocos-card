/**
 * 经济系统冒烟验证：不依赖 Cocos 编辑器，用 Node 直接跑。
 * 运行：npm run verify
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Rng } from '../assets/scripts/core/Rng';
import { indexContracts, rollContractChoices } from '../assets/scripts/data/ContractData';
import { STARTER_DECK } from '../assets/scripts/data/CardData';
import { rollLayerEnemies } from '../assets/scripts/data/LayerData';
import type { LayerType } from '../assets/scripts/data/LayerData';
import type { CardConfig, ContractConfig } from '../assets/scripts/data/types';
import { EconomyManager } from '../assets/scripts/economy/EconomyManager';
import { rollRewards } from '../assets/scripts/economy/RewardManager';
import { ShopManager } from '../assets/scripts/economy/ShopManager';

const root = process.cwd();
const cards = JSON.parse(readFileSync(join(root, 'assets/resources/config/cards.json'), 'utf8')) as CardConfig[];
const contractList = JSON.parse(
  readFileSync(join(root, 'assets/resources/config/contracts.json'), 'utf8'),
) as ContractConfig[];
const contracts = indexContracts(contractList);

function createEconomy(contractId?: ContractConfig['id'], seed = 20261201): EconomyManager {
  const economy = new EconomyManager({
    rng: new Rng(seed),
    contract: contractId ? contracts.get(contractId) ?? null : null,
  });
  economy.startRun();
  return economy;
}

// ---------- 用例 5：标准流 8 层收支，对照 docs/04-economy.md §3 ----------
{
  const economy = createEconomy();
  const types: LayerType[] = ['normal', 'normal', 'elite', 'normal', 'boss', 'elite', 'normal', 'boss'];
  const spends = [4, 4, 6, 6, 6, 6, 6, 10];
  const expected = [12, 14, 17, 17, 22, 26, 27, 29];

  for (let i = 0; i < types.length; i++) {
    economy.beginLayer(i + 1);
    economy.settleWin(types[i]);
    assert.ok(economy.spend(spends[i]), `第 ${i + 1} 层金币不足以支付 ${spends[i]}`);
  }
  economy.closeLayer();

  const actual = economy.state.history.map((item) => item.endGold);
  assert.deepEqual(actual, expected, '8 层结束金币应与 GDD 表格一致');
  console.log(`[5] 标准流 8 层收支: ${actual.join('/')}，与 GDD 表格一致`);
}

// ---------- 用例 6：利息、契约与金币上限 ----------
{
  const base = createEconomy();
  assert.equal(base.calcInterest(9), 0);
  assert.equal(base.calcInterest(10), 1);
  assert.equal(base.calcInterest(29), 2);
  assert.equal(base.calcInterest(30), 3);
  assert.equal(base.calcInterest(40), 3);

  base.state.gold = 39;
  base.addGold(10);
  assert.equal(base.state.gold, 40, '金币应封顶在 40');
  base.state.gold = 3;

  const usury = createEconomy('usury');
  usury.state.gold = 40;
  assert.equal(usury.calcInterest(40), 4, '高利贷利息上限应为 5，40 金吃 4 点');
  usury.beginLayer(1);
  assert.equal(usury.state.hp, 28, '高利贷每层开始扣 2 血');

  const iron = createEconomy('iron');
  assert.equal(iron.state.gold, 20, '铁公鸡初始金币 20');
  assert.equal(iron.cardPrice, 5, '铁公鸡商店价格 +1');

  const ascetic = createEconomy('ascetic');
  ascetic.state.gold = 20;
  assert.equal(ascetic.canBuySlot(), false, '苦行僧不能买槽位');
  ascetic.state.hp = 20;
  ascetic.beginLayer(1);
  assert.equal(ascetic.state.hp, 22, '苦行僧每层回 2 血');

  for (let seed = 1; seed <= 30; seed++) {
    const gambler = createEconomy('gambler', seed);
    gambler.beginLayer(1);
    const gained = gambler.state.gold - 10;
    assert.ok(gained >= 0 && gained <= 6, `赌徒本层金币 ${gained} 应在 0–6`);
  }

  const choices = rollContractChoices(contractList, new Rng(5));
  assert.equal(choices.length, 2, '开局应随机给出 2 个契约');
  assert.notEqual(choices[0].id, choices[1].id, '两个契约不应重复');

  console.log('[6] 利息与契约: 10 金利息 1，高利贷上限 5，铁公鸡初始 20 金，苦行僧每层回 2 血');
}

// ---------- 用例 7：三选一抽取规则 ----------
{
  const deck = [...STARTER_DECK];
  const early = rollRewards(cards, deck, 1, new Rng(7));
  assert.equal(early.length, 3, '三选一应给出 3 张');
  assert.ok(early.every((card) => card.rarity === 'common'), '第 1 层只应出普通卡');

  let sawEpic = false;
  for (let seed = 1; seed <= 200 && !sawEpic; seed++) {
    sawEpic = rollRewards(cards, deck, 5, new Rng(seed)).some((card) => card.rarity === 'epic');
  }
  assert.ok(sawEpic, '第 5 层应有机会出史诗');

  const twoCopyIds = ['moyu_001', 'moyu_002', 'moyu_005', 'guo_004'];
  const limited = rollRewards(cards, deck, 1, new Rng(11));
  assert.ok(
    limited.every((card) => !twoCopyIds.includes(card.id)),
    '卡组里已有 2 张的卡不应再出现',
  );

  console.log('[7] 三选一: 第 1 层只出普通，第 5 层可出现史诗，同名卡不超过 2 张');
}

// ---------- 用例 8：商店价格与槽位限购 ----------
{
  const economy = createEconomy();
  const shop = new ShopManager({ cards, economy, rng: new Rng(12) });
  shop.open(2, [...STARTER_DECK]);
  assert.equal(shop.offers.length, 3, '商店应刷 3 张');
  assert.ok(shop.offers.every((offer) => offer.price === 4), '单卡价格应为 4');

  const beforeBuy = economy.state.gold;
  const bought = shop.buy(0);
  assert.ok(bought, '付得起时应买入成功');
  assert.equal(economy.state.gold, beforeBuy - 4);

  economy.state.gold = 20;
  assert.ok(shop.refresh(2, [...STARTER_DECK]), '刷新应成功');
  assert.equal(economy.state.gold, 18, '刷新扣 2 金');

  assert.ok(economy.buySlot());
  assert.equal(economy.state.slotCount, 6);
  assert.equal(economy.state.gold, 12);
  assert.ok(economy.buySlot());
  assert.equal(economy.state.gold, 6);
  assert.equal(economy.canBuySlot(), false, '槽位每局限买 2 次');

  console.log('[8] 商店: 3 张卡单价 4，刷新 2，槽位 6 限 2 次');
}

// ---------- 用例 9：层敌人池 ----------
{
  const layer3 = rollLayerEnemies(3, new Rng(1));
  assert.equal(layer3.length, 2);
  assert.ok(layer3.every((id) => ['enemy_client', 'enemy_hr'].includes(id)), '第 3 层应出甲方或 HR');
  assert.deepEqual(rollLayerEnemies(5, new Rng(1)), ['boss_wang'], '第 5 层固定王总');
  assert.deepEqual(rollLayerEnemies(8, new Rng(1)), ['boss_ceo'], '第 8 层固定 CEO');

  console.log('[9] 层敌人池: 第 3 层 2 个精英，第 5 层王总，第 8 层 CEO');
}

console.log('\n全部经济冒烟用例通过');

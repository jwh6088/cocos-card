/**
 * 冒烟验证：不依赖 Cocos 编辑器，用 Node 直接跑通一条完整战斗链路。
 * 运行：npm run verify
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BattleManager } from '../assets/scripts/battle/BattleManager';
import { Rng } from '../assets/scripts/core/Rng';
import { STARTER_DECK, indexCards } from '../assets/scripts/data/CardData';
import { indexEnemies } from '../assets/scripts/data/EnemyData';
import type { CardConfig, EnemyConfig } from '../assets/scripts/data/types';
import { buildBattleView } from '../assets/scripts/ui/viewModel';

const root = process.cwd();
const cards = JSON.parse(readFileSync(join(root, 'assets/resources/config/cards.json'), 'utf8')) as CardConfig[];
const enemies = JSON.parse(readFileSync(join(root, 'assets/resources/config/enemies.json'), 'utf8')) as EnemyConfig[];

const cardMap = indexCards(cards);
const enemyMap = indexEnemies(enemies);

function createBattle(enemyId: string, seed: number): BattleManager {
  const battle = new BattleManager({
    deck: [...STARTER_DECK],
    hp: 30,
    maxHp: 30,
    maxEnergy: 3,
    slotCount: 5,
    enemies: [{ configId: enemyId, floor: 1 }],
    cards: cardMap,
    enemyConfigs: enemyMap,
    rng: new Rng(seed),
  });
  battle.startBattle();
  return battle;
}

// ---------- 用例 1：完整战斗能分出胜负，且状态始终合法 ----------
{
  const battle = createBattle('enemy_report', 20261201);
  const events: string[] = [];
  battle.events.on('battleEnd', (payload) => events.push(`battleEnd:${payload.result}`));
  battle.events.on('draw', (payload) => {
    if (payload.bombed > 0) events.push(`bomb:${payload.bombed}`);
  });

  let guard = 0;
  while (!battle.isOver() && guard < 200) {
    guard += 1;

    let played = true;
    while (played) {
      played = false;
      const hand = battle.state.hand;
      for (let i = 0; i < hand.length; i++) {
        const card = battle.getCard(hand[i]);
        if (!card || card.type === 'junk') continue;
        if (card.cost > battle.state.energy) continue;
        if (battle.state.buffs.restrictAttack && card.type === 'attack') continue;
        if (battle.playCard(i, 0)) {
          played = true;
          break;
        }
      }
    }

    assert.ok(battle.state.player.hp >= 0 && battle.state.player.hp <= battle.state.player.maxHp, '生命值越界');
    assert.ok(battle.state.hand.length <= battle.effectiveSlots(), '手牌数超过槽位上限');

    if (!battle.isOver()) battle.endTurn();
  }

  assert.ok(battle.isOver(), '战斗未在 200 回合内结束');
  const report = battle.state.enemies[0];
  assert.ok(report.hp <= 0 || battle.state.player.hp <= 0, '结束后仍有双方存活');

  console.log(`[1] 完整战斗: ${battle.state.phase === 'end' ? '已结束' : '未结束'}，` +
    `回合 ${battle.state.turn}，玩家剩余 ${battle.state.player.hp} 血，` +
    `敌人剩余 ${report.hp} 血，累计伤害 ${battle.state.totalDamage}，事件 ${events.join('/') || '无'}`);
}

// ---------- 用例 2：爆牌规则符合 GDD 示例 ----------
{
  const battle = createBattle('enemy_report', 7);
  battle.state.hand = ['moyu_001', 'moyu_001', 'moyu_001', 'moyu_001'];
  const hpBefore = battle.state.player.hp;

  battle.drawCards(2);

  assert.equal(battle.state.hand.length, 5, '手牌应停在槽位上限 5 张');
  assert.equal(hpBefore - battle.state.player.hp, 2, '溢出的 1 张牌应造成 2 点伤害');
  assert.equal(battle.state.bombCount, 1, '爆牌计数应为 1');
  assert.equal(battle.state.discard.length, 1, '溢出的牌应进入弃牌堆');

  console.log(`[2] 爆牌规则: 手牌 ${battle.state.hand.length} 张，掉血 ${hpBefore - battle.state.player.hp}，` +
    `爆牌 ${battle.state.bombCount} 次`);
}

// ---------- 用例 3：敌人意图固定循环 ----------
{
  const battle = createBattle('enemy_meeting', 1);
  const config = enemyMap.get('enemy_meeting');
  assert.ok(config, '敌人配置应存在');
  assert.equal(config.phases[0].pattern.length, 3, '无效会议应为 3 回合循环');

  console.log('[3] 敌人意图: 无效会议 3 回合循环配置正常');
}

// ---------- 用例 4：UI 视图数据转换 ----------
{
  const battle = createBattle('enemy_report', 99);
  const view = buildBattleView(
    battle.state,
    (id) => battle.getCard(id),
    (index) => battle.getEnemyIntent(index),
  );

  assert.equal(view.turn, 1, '开局应为第 1 回合');
  assert.equal(view.hand.length, 2, '开局应抽 2 张');
  assert.equal(view.energy, 3, '开局能量应为 3');
  assert.equal(view.slots, 5, '初始槽位应为 5');
  assert.equal(view.enemies.length, 1, '单敌人场景');
  assert.ok(view.enemies[0].intent.length > 0, '敌人意图文案不应为空');
  assert.ok(view.hand.every((card) => card.name.length > 0), '手牌名称不应为空');

  console.log(`[4] UI 视图: 手牌 ${view.hand.length} 张，意图「${view.enemies[0].intent}」，` +
    `可打出 ${view.hand.filter((card) => card.playable).length} 张`);
}

console.log('\n全部冒烟用例通过');

import {
  _decorator,
  BlockInputEvents,
  Color,
  Component,
  Graphics,
  JsonAsset,
  Label,
  Node,
  resources,
  UITransform,
  view,
} from 'cc';

import { BattleManager } from '../battle/BattleManager';
import { Rng } from '../core/Rng';
import { indexContracts, rollContractChoices } from '../data/ContractData';
import { STARTER_DECK, indexCards } from '../data/CardData';
import { indexEnemies } from '../data/EnemyData';
import { LAST_LAYER, getLayerConfig, rollLayerEnemies } from '../data/LayerData';
import type { CardConfig, ContractConfig, EnemyConfig } from '../data/types';
import { EconomyManager } from '../economy/EconomyManager';
import { SKIP_REWARD_GOLD, rollRewards } from '../economy/RewardManager';
import { ShopManager } from '../economy/ShopManager';
import { buildBattleView } from './viewModel';
import type { BattleViewData } from './viewModel';

const { ccclass } = _decorator;

const BG = new Color(20, 20, 24);
const MODAL_BG = new Color(14, 14, 18, 252);
const ENEMY_BOX = new Color(78, 40, 40);
const ENEMY_DEAD = new Color(46, 46, 50);
const CARD_PLAYABLE = new Color(40, 92, 72);
const CARD_BLOCKED = new Color(52, 52, 60);
const CARD_JUNK = new Color(62, 62, 66);
const BUTTON = new Color(66, 66, 76);
const BUTTON_DIM = new Color(44, 44, 50);
const TEXT = new Color(235, 235, 235);
const TEXT_DIM = new Color(190, 190, 190);
const TEXT_WARN = new Color(255, 200, 120);

const RARITY_NAME: Record<string, string> = {
  common: '普通',
  rare: '稀有',
  epic: '史诗',
};

const LAYER_TYPE_NAME: Record<string, string> = {
  normal: '普通',
  elite: '精英',
  boss: 'BOSS',
};

/** 用 Graphics 画一个纯色块，不依赖任何美术资源 */
function panel(parent: Node, width: number, height: number, color: Color): Node {
  const node = new Node('panel');
  node.addComponent(UITransform).setContentSize(width, height);
  const graphics = node.addComponent(Graphics);
  graphics.fillColor = color;
  graphics.rect(-width / 2, -height / 2, width, height);
  graphics.fill();
  parent.addChild(node);
  return node;
}

function makeLabel(parent: Node, text: string, size = 22, color: Color = TEXT): Label {
  const node = new Node('label');
  node.addComponent(UITransform);
  const label = node.addComponent(Label);
  label.string = text;
  label.fontSize = size;
  label.lineHeight = size + 6;
  label.color = color;
  parent.addChild(node);
  return label;
}

/** 定宽自动换行的文字，用于卡面描述和契约说明 */
function makeText(parent: Node, text: string, width: number, size = 14, color: Color = TEXT_DIM): Label {
  const label = makeLabel(parent, text, size, color);
  label.node.getComponent(UITransform)!.setContentSize(width, 0);
  label.overflow = Label.Overflow.RESIZE_HEIGHT;
  return label;
}

/**
 * M2 局内循环入口：契约选择 → 8 层战斗 → 三选一 → 商店。
 * 用法：场景 Canvas 下建一个空节点挂上本组件即可，全部 UI 代码生成。
 */
@ccclass('BattleRoot')
export class BattleRoot extends Component {
  private manager: BattleManager | null = null;
  private economy: EconomyManager | null = null;
  private shop: ShopManager | null = null;

  private cards: CardConfig[] = [];
  private cardMap = new Map<string, CardConfig>();
  private enemyMap = new Map<string, EnemyConfig>();
  private contracts: ContractConfig[] = [];

  private rng = new Rng(1);
  private deck: string[] = [];
  private layer = 1;
  private battleGold = 0;
  private resultHandled = true;

  private enemyLayer!: Node;
  private handLayer!: Node;
  private modalLayer!: Node;
  private statusLabel!: Label;
  private tipLabel!: Label;

  private width = 0;
  private height = 0;

  start(): void {
    const size = view.getVisibleSize();
    this.width = size.width;
    this.height = size.height;

    panel(this.node, this.width, this.height, BG);

    this.enemyLayer = this.createLayer('enemies');
    this.handLayer = this.createLayer('hand');
    this.modalLayer = this.createLayer('modal');

    this.statusLabel = makeLabel(this.node, '加载配置中…', 16);
    this.statusLabel.node.setPosition(0, -this.height / 2 + 300);

    this.tipLabel = makeLabel(this.node, '加载配置中…', 18, TEXT_DIM);

    this.makeButton(this.node, '结束回合', this.width / 2 - 130, -this.height / 2 + 46, () => this.onEndTurn());

    this.loadConfigs()
      .then(() => {
        this.tipLabel.node.active = false;
        this.rng = new Rng(Date.now() & 0xffffffff);
        this.showContractChoice();
      })
      .catch((err: Error) => {
        this.tipLabel.string = `配置加载失败：${err.message}`;
      });
  }

  private createLayer(name: string): Node {
    const node = new Node(name);
    node.addComponent(UITransform);
    this.node.addChild(node);
    return node;
  }

  private loadConfigs(): Promise<void> {
    return new Promise((resolve, reject) => {
      resources.load(['config/cards', 'config/enemies', 'config/contracts'], JsonAsset, (err, assets) => {
        if (err) {
          reject(err);
          return;
        }
        this.cards = assets[0].json as CardConfig[];
        this.cardMap = indexCards(this.cards);
        this.enemyMap = indexEnemies(assets[1].json as EnemyConfig[]);
        this.contracts = assets[2].json as ContractConfig[];
        resolve();
      });
    });
  }

  // ---------- 局内循环 ----------

  private showContractChoice(): void {
    this.manager = null;
    this.resultHandled = true;
    this.clearModal();
    this.renderModalBg();
    this.statusLabel.string = '选择本局契约';

    makeLabel(this.modalLayer, '选择本局契约', 26).node.setPosition(0, this.height / 2 - 150);

    const choices = rollContractChoices(this.contracts, this.rng, 2);
    const gap = 300;
    choices.forEach((contract, index) => {
      const node = panel(this.modalLayer, 260, 220, BUTTON);
      node.setPosition((index - (choices.length - 1) / 2) * gap, 20);

      makeLabel(node, contract.name, 22).node.setPosition(0, 72);
      makeText(node, contract.description, 220, 15, TEXT_DIM).node.setPosition(0, 10);

      node.on(Node.EventType.TOUCH_END, () => this.beginRun(contract));
    });
  }

  private beginRun(contract: ContractConfig): void {
    this.economy = new EconomyManager({ rng: this.rng, contract });
    this.economy.startRun();
    this.shop = new ShopManager({ cards: this.cards, economy: this.economy, rng: this.rng });
    this.deck = [...STARTER_DECK];
    this.layer = 1;
    this.enterLayer();
  }

  private enterLayer(): void {
    const economy = this.economy;
    const layerConfig = getLayerConfig(this.layer);
    if (!economy || !layerConfig) return;

    economy.beginLayer(this.layer);
    if (economy.state.hp <= 0) {
      this.showRunEnd(false);
      return;
    }

    this.clearModal();
    this.resultHandled = false;
    this.battleGold = 0;

    this.manager = new BattleManager({
      deck: [...this.deck],
      hp: economy.state.hp,
      maxHp: economy.state.maxHp,
      maxEnergy: 3,
      slotCount: economy.state.slotCount,
      enemies: rollLayerEnemies(this.layer, this.rng).map((configId) => ({ configId, floor: this.layer })),
      cards: this.cardMap,
      enemyConfigs: this.enemyMap,
      rng: this.rng,
    });
    this.manager.events.on('battleEnd', (payload) => {
      this.battleGold = payload.gold;
    });
    this.manager.startBattle();
    this.refresh();
  }

  private onPlayCard(index: number): void {
    if (!this.manager || this.resultHandled) return;
    if (this.manager.playCard(index, 0)) this.refresh();
  }

  private onEndTurn(): void {
    if (!this.manager || this.resultHandled || this.manager.isOver()) return;
    this.manager.endTurn();
    this.refresh();
  }

  private refresh(): void {
    const manager = this.manager;
    const economy = this.economy;
    if (!manager || !economy) return;

    const data = buildBattleView(
      manager.state,
      (id) => manager.getCard(id),
      (index) => manager.getEnemyIntent(index),
    );

    const layerConfig = getLayerConfig(this.layer);
    const typeName = layerConfig ? LAYER_TYPE_NAME[layerConfig.type] : '';
    const state = economy.state;
    this.statusLabel.string =
      `第 ${this.layer}/${LAST_LAYER} 层 ${typeName}   金币 ${state.gold}（利息 +${economy.calcInterest()}）   ` +
      `生命 ${data.hp}/${data.maxHp}   护甲 ${data.block}   能量 ${data.energy}/${data.maxEnergy}   槽位 ${data.slots}`;

    this.renderEnemies(data);
    this.renderHand(data);

    if (data.ended && !this.resultHandled) {
      this.resultHandled = true;
      this.onBattleEnd(data);
    }
  }

  private onBattleEnd(data: BattleViewData): void {
    const manager = this.manager;
    const economy = this.economy;
    if (!manager || !economy) return;

    if (data.result !== 'win') {
      economy.syncHp(0);
      this.showRunEnd(false);
      return;
    }

    economy.syncHp(manager.state.player.hp);
    const layerConfig = getLayerConfig(this.layer);
    if (!layerConfig) return;
    economy.settleWin(layerConfig.type, this.battleGold);

    if (this.layer >= LAST_LAYER) {
      economy.closeLayer();
      this.showRunEnd(true);
      return;
    }

    this.showReward();
  }

  // ---------- 三选一 ----------

  private showReward(): void {
    const economy = this.economy;
    if (!economy) return;

    this.clearModal();
    this.renderModalBg();

    makeLabel(this.modalLayer, `第 ${this.layer} 层胜利 · 三选一`, 24).node.setPosition(0, this.height / 2 - 130);
    makeLabel(this.modalLayer, `金币 ${economy.state.gold}`, 16, TEXT_DIM).node.setPosition(0, this.height / 2 - 170);
    makeLabel(this.modalLayer, '选择一张加入卡组，或跳过换取金币', 15, TEXT_DIM).node.setPosition(0, this.height / 2 - 205);

    const rewards = rollRewards(this.cards, this.deck, this.layer, this.rng);
    const gap = 210;
    rewards.forEach((card, index) => {
      const node = panel(this.modalLayer, 190, 200, CARD_PLAYABLE);
      node.setPosition((index - (rewards.length - 1) / 2) * gap, 30);

      makeLabel(node, card.name, 17).node.setPosition(0, 76);
      makeLabel(node, `${card.cost} 费 · ${RARITY_NAME[card.rarity] ?? card.rarity}`, 13, TEXT_WARN)
        .node.setPosition(0, 50);
      makeText(node, card.text, 170, 13, TEXT_DIM).node.setPosition(0, 0);

      node.on(Node.EventType.TOUCH_END, () => {
        this.deck.push(card.id);
        this.openShop();
      });
    });

    this.makeButton(
      this.modalLayer,
      `跳过，换 ${SKIP_REWARD_GOLD} 金`,
      0,
      -this.height / 2 + 150,
      () => {
        economy.addGold(SKIP_REWARD_GOLD);
        this.openShop();
      },
      240,
    );
  }

  // ---------- 商店 ----------

  private openShop(): void {
    const shop = this.shop;
    if (!shop) return;
    shop.open(this.layer, this.deck);
    this.renderShop();
  }

  private renderShop(): void {
    const economy = this.economy;
    const shop = this.shop;
    if (!economy || !shop) return;

    this.clearModal();
    this.renderModalBg();

    const price = economy.cardPrice;
    const interest = economy.calcInterest();
    const interestAfter = economy.previewInterest(price).after;

    makeLabel(this.modalLayer, `商店 · 金币 ${economy.state.gold}`, 24).node.setPosition(0, this.height / 2 - 130);
    makeLabel(
      this.modalLayer,
      `下回合利息 +${interest} · 买一张后 +${interestAfter}`,
      15,
      TEXT_DIM,
    ).node.setPosition(0, this.height / 2 - 168);

    const gap = 210;
    shop.offers.forEach((offer, index) => {
      const card = this.cardMap.get(offer.cardId);
      const node = panel(this.modalLayer, 190, 200, offer.sold ? CARD_BLOCKED : CARD_PLAYABLE);
      node.setPosition((index - (shop.offers.length - 1) / 2) * gap, 30);

      makeLabel(node, card?.name ?? offer.cardId, 17).node.setPosition(0, 76);
      makeLabel(
        node,
        card ? `${card.cost} 费 · ${RARITY_NAME[card.rarity] ?? card.rarity}` : '',
        13,
        TEXT_WARN,
      ).node.setPosition(0, 50);
      makeText(node, card?.text ?? '', 170, 13, TEXT_DIM).node.setPosition(0, 0);
      makeLabel(node, offer.sold ? '已售出' : `-${offer.price} 金`, 15, offer.sold ? TEXT_DIM : TEXT_WARN)
        .node.setPosition(0, -76);

      if (!offer.sold) {
        node.on(Node.EventType.TOUCH_END, () => {
          const bought = shop.buy(index);
          if (!bought) return;
          this.deck.push(bought.id);
          this.renderShop();
        });
      }
    });

    const remaining = economy.slotPurchaseLimit - economy.state.slotPurchases;
    this.makeButton(
      this.modalLayer,
      `刷新 -${economy.refreshPrice}`,
      -300,
      -this.height / 2 + 110,
      () => {
        if (shop.refresh(this.layer, this.deck)) this.renderShop();
      },
      200,
      54,
    );

    const canBuySlot = economy.canBuySlot();
    this.makeButton(
      this.modalLayer,
      `槽位 +1 -${economy.slotPrice}（剩 ${remaining}）`,
      -60,
      -this.height / 2 + 110,
      () => {
        if (shop.buySlot()) this.renderShop();
      },
      230,
      54,
      canBuySlot,
    );

    this.makeButton(
      this.modalLayer,
      `进入第 ${this.layer + 1} 层`,
      190,
      -this.height / 2 + 110,
      () => {
        economy.closeLayer();
        this.layer += 1;
        this.enterLayer();
      },
      200,
      54,
    );
  }

  // ---------- 结算 ----------

  private showRunEnd(win: boolean): void {
    const economy = this.economy;

    this.clearModal();
    this.renderModalBg();

    makeLabel(this.modalLayer, win ? '通关' : '本局结束', 34).node.setPosition(0, 140);
    if (economy) {
      makeLabel(this.modalLayer, `抵达第 ${this.layer} 层`, 18, TEXT_DIM).node.setPosition(0, 70);
      makeLabel(this.modalLayer, `剩余金币 ${economy.state.gold} · 卡组 ${this.deck.length} 张`, 18, TEXT_DIM)
        .node.setPosition(0, 34);
    }

    this.makeButton(this.modalLayer, '再来一局', 0, -120, () => this.showContractChoice(), 220);
  }

  // ---------- 渲染 ----------

  private renderEnemies(data: BattleViewData): void {
    this.enemyLayer.removeAllChildren();

    const gap = 220;
    const startX = -((data.enemies.length - 1) * gap) / 2;

    data.enemies.forEach((enemy, index) => {
      const box = panel(this.enemyLayer, 200, 136, enemy.hp > 0 ? ENEMY_BOX : ENEMY_DEAD);
      box.setPosition(startX + index * gap, this.height / 2 - 220);

      makeLabel(box, enemy.name, 20).node.setPosition(0, 38);
      makeLabel(box, `HP ${enemy.hp}/${enemy.maxHp}   盾 ${enemy.block}`, 16, TEXT_DIM).node.setPosition(0, 8);
      makeLabel(box, enemy.intent, 16, TEXT_WARN).node.setPosition(0, -34);
    });
  }

  private renderHand(data: BattleViewData): void {
    this.handLayer.removeAllChildren();
    if (data.hand.length === 0) return;

    const cardWidth = 96;
    const cardHeight = 132;
    const gap = 8;
    const totalWidth = data.hand.length * cardWidth + (data.hand.length - 1) * gap;
    const startX = -totalWidth / 2 + cardWidth / 2;

    data.hand.forEach((card, index) => {
      const color = card.junk ? CARD_JUNK : card.playable ? CARD_PLAYABLE : CARD_BLOCKED;
      const node = panel(this.handLayer, cardWidth, cardHeight, color);
      node.setPosition(startX + index * (cardWidth + gap), -this.height / 2 + 160);

      makeLabel(node, card.name, 15).node.setPosition(0, 36);
      makeLabel(node, `${card.cost} 费`, 15, TEXT_WARN).node.setPosition(0, 4);
      makeLabel(node, card.junk ? '废牌' : card.playable ? '可打出' : '不可用', 13, TEXT_DIM).node.setPosition(0, -34);

      if (card.playable) {
        node.on(Node.EventType.TOUCH_END, () => this.onPlayCard(index));
      }
    });
  }

  private renderModalBg(): void {
    const bg = panel(this.modalLayer, this.width, this.height, MODAL_BG);
    bg.setPosition(0, 0);
    bg.addComponent(BlockInputEvents);
  }

  private clearModal(): void {
    this.modalLayer.removeAllChildren();
  }

  private makeButton(
    parent: Node,
    text: string,
    x: number,
    y: number,
    onClick: () => void,
    width = 200,
    height = 60,
    enabled = true,
  ): Node {
    const node = panel(parent, width, height, enabled ? BUTTON : BUTTON_DIM);
    node.setPosition(x, y);
    makeLabel(node, text, 18, enabled ? TEXT : TEXT_DIM);
    if (enabled) node.on(Node.EventType.TOUCH_END, onClick);
    return node;
  }
}

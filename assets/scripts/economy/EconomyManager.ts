import { EventBus } from '../core/EventBus';
import type { Rng } from '../core/Rng';
import type { LayerType } from '../data/LayerData';
import type { ContractConfig } from '../data/types';
import { DEFAULT_ECONOMY, LAYER_BONUS } from './types';
import type {
  EconomyConfig,
  LayerEconomySnapshot,
  LayerSettlement,
  RunEconomyState,
} from './types';

export type EconomyEvents = {
  goldChanged: { gold: number; delta: number };
  hpChanged: { hp: number; delta: number };
  layerSettled: LayerEconomySnapshot;
};

export interface EconomyOptions {
  rng: Rng;
  contract?: ContractConfig | null;
  config?: Partial<EconomyConfig>;
}

/** 已结算但还没收尾的层，收尾时才能拿到商店消费额 */
interface PendingSettlement {
  layer: number;
  type: LayerType;
  interest: number;
  income: number;
  bonus: number;
  relief: number;
}

/**
 * 局内经济：金币、利息、契约、层结算、槽位购买。
 * 不依赖 cc，可在 Node 里直接验证；数值来源 docs/04-economy.md。
 */
export class EconomyManager {
  readonly state: RunEconomyState;
  readonly events = new EventBus<EconomyEvents>();

  private readonly rng: Rng;
  private readonly contract: ContractConfig | null;
  private readonly config: EconomyConfig;

  private layerStartGold = 0;
  private layerSpend = 0;
  private pending: PendingSettlement | null = null;

  constructor(options: EconomyOptions) {
    this.rng = options.rng;
    this.contract = options.contract ?? null;
    this.config = { ...DEFAULT_ECONOMY, ...options.config };
    this.state = {
      gold: 0,
      hp: 0,
      maxHp: 0,
      slotCount: 0,
      slotPurchases: 0,
      contract: this.contract?.id ?? null,
      layer: 0,
      history: [],
    };
  }

  startRun(): void {
    const startGold = this.effectNumber('startGold') ?? this.config.initialGold;
    this.state.gold = Math.min(this.config.goldCap, startGold);
    this.state.hp = this.config.initialHp;
    this.state.maxHp = this.config.initialHp;
    this.state.slotCount = this.config.initialSlots;
    this.state.slotPurchases = 0;
    this.state.contract = this.contract?.id ?? null;
    this.state.layer = 0;
    this.state.history = [];

    this.layerStartGold = this.state.gold;
    this.layerSpend = 0;
    this.pending = null;
  }

  /** 进入某一层：先收尾上一层，再结算契约的每层效果 */
  beginLayer(layer: number): void {
    this.closeLayer();

    this.state.layer = layer;
    this.layerSpend = 0;

    const hpDelta = this.effectNumber('hpPerLayer') ?? 0;
    if (hpDelta !== 0) this.changeHp(hpDelta);

    const randomMax = this.effectNumber('layerGoldRandomMax');
    if (randomMax && randomMax > 0) this.addGold(this.rng.int(randomMax + 1));

    this.layerStartGold = this.state.gold;
  }

  settleWin(type: LayerType, battleGold = 0): LayerSettlement {
    const interest = this.calcInterest(this.layerStartGold);
    const bonus = LAYER_BONUS[type];
    const relief = this.layerStartGold < this.config.reliefThreshold ? this.config.reliefGold : 0;
    const income = this.config.baseIncome + interest + bonus + relief + battleGold;

    this.pending = {
      layer: this.state.layer,
      type,
      interest,
      income,
      bonus,
      relief,
    };
    this.addGold(income);

    return {
      layer: this.state.layer,
      type,
      interest,
      income,
      bonus,
      relief,
      battleGold,
      goldAfter: this.state.gold,
    };
  }

  /** 商店结束后收尾本层，写入 history */
  closeLayer(): LayerEconomySnapshot | null {
    if (!this.pending) return null;

    const snapshot: LayerEconomySnapshot = {
      layer: this.pending.layer,
      type: this.pending.type,
      startGold: this.layerStartGold,
      interest: this.pending.interest,
      income: this.pending.income,
      bonus: this.pending.bonus,
      relief: this.pending.relief,
      spend: this.layerSpend,
      endGold: this.state.gold,
    };

    this.state.history.push(snapshot);
    this.pending = null;
    this.layerSpend = 0;
    this.events.emit('layerSettled', snapshot);
    return snapshot;
  }

  calcInterest(gold = this.state.gold): number {
    return Math.min(this.interestCap(), Math.floor(Math.max(0, gold) / 10));
  }

  /** 商店 UI 用：花掉 spend 金后利息会变成多少 */
  previewInterest(spend: number): { current: number; after: number } {
    return {
      current: this.calcInterest(this.state.gold),
      after: this.calcInterest(Math.max(0, this.state.gold - spend)),
    };
  }

  interestCap(): number {
    return this.effectNumber('interestCap') ?? this.config.interestCap;
  }

  price(base: number): number {
    return base + (this.effectNumber('shopPriceDelta') ?? 0);
  }

  get cardPrice(): number {
    return this.price(this.config.cardPrice);
  }

  get refreshPrice(): number {
    return this.price(this.config.refreshPrice);
  }

  get slotPrice(): number {
    return this.price(this.config.slotPrice);
  }

  get slotPurchaseLimit(): number {
    return this.config.slotPurchaseLimit;
  }

  /** 战斗结束后把战斗内血量同步回局内血量 */
  syncHp(hp: number): void {
    const target = Math.max(0, Math.min(this.state.maxHp, Math.round(hp)));
    this.changeHp(target - this.state.hp);
  }

  addGold(value: number): number {
    if (value <= 0) return 0;
    const applied = Math.min(value, this.config.goldCap - this.state.gold);
    if (applied <= 0) return 0;
    this.state.gold += applied;
    this.events.emit('goldChanged', { gold: this.state.gold, delta: applied });
    return applied;
  }

  spend(value: number): boolean {
    if (value <= 0) return true;
    if (this.state.gold < value) return false;
    this.state.gold -= value;
    this.layerSpend += value;
    this.events.emit('goldChanged', { gold: this.state.gold, delta: -value });
    return true;
  }

  canBuySlot(): boolean {
    if (this.effectFlag('noSlotPurchase')) return false;
    if (this.state.slotPurchases >= this.config.slotPurchaseLimit) return false;
    return this.state.gold >= this.slotPrice;
  }

  buySlot(): boolean {
    if (!this.canBuySlot()) return false;
    if (!this.spend(this.slotPrice)) return false;
    this.state.slotCount += 1;
    this.state.slotPurchases += 1;
    return true;
  }

  private changeHp(delta: number): void {
    const before = this.state.hp;
    this.state.hp = Math.max(0, Math.min(this.state.maxHp, this.state.hp + delta));
    const applied = this.state.hp - before;
    if (applied !== 0) this.events.emit('hpChanged', { hp: this.state.hp, delta: applied });
  }

  private effectNumber(key: string): number | undefined {
    const value = this.contract?.effects[key];
    return typeof value === 'number' ? value : undefined;
  }

  private effectFlag(key: string): boolean {
    return this.contract?.effects[key] === true;
  }
}

import type { Rng } from '../core/Rng';
import type { CardConfig, EnemyConfig } from '../data/types';

export type BattlePhase = 'player' | 'enemy' | 'end';

/** 回合内生效的状态，回合开始时重置 */
export interface BuffState {
  /** 本回合加算伤害（福报） */
  damageBonus: number;
  /** 本场伤害倍率（上市） */
  damageMultiplier: number;
  /** 本回合受到的伤害减免比例（甩得一手好锅） */
  damageReduction: number;
  /** 本回合禁止打出攻击牌（已离职） */
  restrictAttack: boolean;
  /** 下回合禁止打出攻击牌（HR 约谈） */
  restrictAttackNext: boolean;
  /** 下一次敌人攻击转移给其他敌人（甩锅） */
  redirectAttack: boolean;
  /** 下回合额外抽牌（画饼） */
  extraDraw: number;
  /** 本回合跳过敌人行动（带薪年假） */
  skipEnemyTurn: boolean;
  /** 下回合能量惩罚（大小周） */
  energyPenalty: number;
  /** 每打出一张牌失去的生命（福报） */
  loseHpPerCard: number;
  /** 每回合结束失去的生命（上市） */
  loseHpPerTurn: number;
  /** 战斗胜利额外金币（期权） */
  goldOnWin: number;
}

export interface PlayerState {
  hp: number;
  maxHp: number;
  block: number;
}

export interface EnemyState {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  attackBonus: number;
  turnCount: number;
  /** 本回合反弹给玩家的伤害（甩锅同事） */
  reflect: number;
  /** 蓄力倍率，默认 1 */
  charge: number;
  affixes: string[];
}

export interface BattleState {
  player: PlayerState;
  enemies: EnemyState[];
  deck: string[];
  hand: string[];
  discard: string[];
  exhaust: string[];
  energy: number;
  maxEnergy: number;
  slotCount: number;
  /** 被 BOSS 锁定的槽位数 */
  slotLocked: number;
  turn: number;
  phase: BattlePhase;
  buffs: BuffState;
  bombCount: number;
  bombDamage: number;
  totalDamage: number;
}

export type BattleEvents = {
  turnStart: { turn: number; energy: number };
  draw: { drawn: string[]; bombed: number; bombDamage: number };
  cardPlayed: { cardId: string; targetIndex: number };
  damage: { target: 'player' | string; amount: number; absorbed: number };
  enemyActed: { enemyId: string; description: string };
  battleEnd: { result: 'win' | 'lose'; turn: number; gold: number };
};

export interface BattleSetup {
  deck: string[];
  hp: number;
  maxHp: number;
  maxEnergy: number;
  slotCount: number;
  enemies: Array<{ configId: string; floor: number }>;
  cards: Map<string, CardConfig>;
  enemyConfigs: Map<string, EnemyConfig>;
  rng: Rng;
}

/**
 * 卡牌结算需要的最小运行时能力。
 * CardResolver 只依赖这个接口，不直接引用 BattleManager，避免循环依赖。
 */
export interface BattleRuntime {
  getState(): BattleState;
  getCard(id: string): CardConfig | undefined;
  effectiveSlots(): number;

  drawCards(count: number): string[];
  discardCards(amount: number | 'all'): string[];
  discardHighestCost(): CardConfig | null;
  clearJunk(): string[];

  dealDamageToEnemy(index: number, base: number): number;
  dealDamageToAllEnemies(base: number): number;
  dealDamageToRandomEnemy(base: number): number;
  executeEnemy(index: number, threshold: number): boolean;

  gainBlock(value: number): void;
  heal(value: number): void;
  loseHp(value: number): void;
  gainEnergy(value: number): void;

  addSlots(value: number): void;
  raiseMaxEnergy(value: number): void;
}

/**
 * 数据层类型定义。
 * 与 docs/02-card-system.md、docs/03-enemy-design.md、docs/04-economy.md 保持一致。
 * 这里只描述「配置长什么样」，不含任何运行时逻辑。
 */

export type Rarity = 'common' | 'rare' | 'epic';
export type School = 'moyu' | 'shuaiguo' | 'neijuan' | 'huabing' | 'neutral';
export type CardType = 'attack' | 'defense' | 'skill' | 'junk';
export type TargetType = 'single' | 'all' | 'self' | 'none';

export type Duration = 'battle' | 'turn';

export type ConditionKind = 'handSizeAtMost' | 'handSizeAtLeast';

export interface Condition {
  kind: ConditionKind;
  value: number;
}

/**
 * 卡牌效果。
 * 前 16 种来自 GDD 的 CardEffect 定义，后面是 24 张卡表实际需要补充的语义。
 */
export type CardEffect =
  | { kind: 'damage'; value: number; condition?: Condition }
  | { kind: 'block'; value: number }
  | { kind: 'draw'; value: number }
  | { kind: 'discard'; value: number | 'all' }
  | { kind: 'energy'; value: number }
  | { kind: 'heal'; value: number }
  | { kind: 'loseHp'; value: number }
  | { kind: 'clearJunk' }
  | { kind: 'addSlots'; value: number; duration: Duration }
  | { kind: 'maxEnergy'; value: number }
  | { kind: 'damageMultiplier'; value: number; duration: Duration }
  | { kind: 'skipEnemyTurn' }
  | { kind: 'execute'; threshold: number }
  | { kind: 'discardDamage'; perCard: number; amount: number | 'all' }
  | { kind: 'costDamage'; multiplier: number }
  | { kind: 'handSizeDamage'; base: number; perCard: number }
  | { kind: 'redirectAttack' }
  | { kind: 'restrictAttack' }
  | { kind: 'damageReduction'; value: number; duration: Duration }
  | { kind: 'energyPenaltyNextTurn'; value: number }
  | { kind: 'nextTurnDraw'; value: number }
  | { kind: 'goldOnWin'; value: number }
  | { kind: 'damageBonus'; value: number; duration: Duration }
  | { kind: 'loseHpPerCard'; value: number }
  | { kind: 'loseHpPerTurn'; value: number };

export interface CardConfig {
  id: string;
  name: string;
  cost: number;
  rarity: Rarity;
  school: School;
  type: CardType;
  target: TargetType;
  exhaust: boolean;
  text: string;
  effects: CardEffect[];
}

export type IntentType = 'attack' | 'block' | 'addJunk' | 'buff' | 'debuff' | 'special';

export type IntentEffect =
  | 'discardHand'
  | 'restrictAttack'
  | 'reflect'
  | 'charge'
  | 'backstab'
  | 'lockSlot';

export interface IntentConfig {
  type: IntentType;
  value: number;
  /** 连击的第二段、反弹伤害、背刺的低档伤害等附加数值 */
  extra?: number;
  /** special / debuff 的具体语义 */
  effect?: IntentEffect;
  /** 攻击时顺带塞入的废牌数量 */
  addJunk?: number;
  description: string;
}

export interface EnemyPhase {
  /** 血量比例低于或等于该值时进入此阶段，初始阶段写 1 */
  hpThreshold: number;
  pattern: IntentConfig[];
}

export interface EnemyConfig {
  id: string;
  name: string;
  baseHp: number;
  baseFloor: number;
  affixes: string[];
  phases: EnemyPhase[];
}

export type ContractId = 'usury' | 'iron' | 'gambler' | 'ascetic';

export interface ContractConfig {
  id: ContractId;
  name: string;
  description: string;
  effects: Record<string, number | boolean>;
}

export const JUNK_CARD_ID = 'junk_001';

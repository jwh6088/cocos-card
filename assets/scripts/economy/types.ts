import type { LayerType } from '../data/LayerData';
import type { ContractId } from '../data/types';

/** 经济数值全部来自 docs/04-economy.md §2，改这里即可调参 */
export interface EconomyConfig {
  initialGold: number;
  initialHp: number;
  initialSlots: number;
  baseIncome: number;
  interestCap: number;
  goldCap: number;
  reliefThreshold: number;
  reliefGold: number;
  cardPrice: number;
  refreshPrice: number;
  slotPrice: number;
  slotPurchaseLimit: number;
}

export const DEFAULT_ECONOMY: EconomyConfig = {
  initialGold: 10,
  initialHp: 30,
  initialSlots: 5,
  baseIncome: 5,
  interestCap: 3,
  goldCap: 40,
  reliefThreshold: 5,
  reliefGold: 3,
  cardPrice: 4,
  refreshPrice: 2,
  slotPrice: 6,
  slotPurchaseLimit: 2,
};

/** 层奖励：精英 +3，BOSS +5 */
export const LAYER_BONUS: Record<LayerType, number> = {
  normal: 0,
  elite: 3,
  boss: 5,
};

export interface LayerEconomySnapshot {
  layer: number;
  type: LayerType;
  startGold: number;
  interest: number;
  income: number;
  bonus: number;
  relief: number;
  spend: number;
  endGold: number;
}

export interface RunEconomyState {
  gold: number;
  hp: number;
  maxHp: number;
  slotCount: number;
  slotPurchases: number;
  contract: ContractId | null;
  layer: number;
  history: LayerEconomySnapshot[];
}

export interface LayerSettlement {
  layer: number;
  type: LayerType;
  interest: number;
  income: number;
  bonus: number;
  relief: number;
  battleGold: number;
  goldAfter: number;
}

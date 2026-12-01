import type { Rng } from '../core/Rng';
import type { ContractConfig } from './types';

export function indexContracts(list: ContractConfig[]): Map<string, ContractConfig> {
  const map = new Map<string, ContractConfig>();
  for (const contract of list) map.set(contract.id, contract);
  return map;
}

/** 每局随机 2 个契约供玩家二选一，见 docs/04-economy.md §8 */
export function rollContractChoices(
  list: readonly ContractConfig[],
  rng: Rng,
  count = 2,
): ContractConfig[] {
  return rng.shuffle(list.slice()).slice(0, count);
}

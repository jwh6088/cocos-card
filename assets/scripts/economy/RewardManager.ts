import type { Rng } from '../core/Rng';
import type { CardConfig, Rarity } from '../data/types';

export const REWARD_COUNT = 3;
/** 跳过三选一换 5 金，见 docs/02-card-system.md §8.3 */
export const SKIP_REWARD_GOLD = 5;
/** 同名卡在卡组中最多 2 张 */
export const MAX_COPIES = 2;

const RARITY_WEIGHT: Record<Rarity, number> = {
  common: 70,
  rare: 25,
  epic: 5,
};

/** 第 1–2 层只出普通，第 3 层起可能出稀有，第 5 层起可能出史诗 */
export function isRarityAllowed(rarity: Rarity, layer: number): boolean {
  if (rarity === 'epic') return layer >= 5;
  if (rarity === 'rare') return layer >= 3;
  return true;
}

function weightOf(rarity: Rarity): number {
  return RARITY_WEIGHT[rarity] ?? 0;
}

function countCopies(deck: readonly string[]): Map<string, number> {
  const copies = new Map<string, number>();
  for (const id of deck) copies.set(id, (copies.get(id) ?? 0) + 1);
  return copies;
}

function pickWeighted(pool: CardConfig[], rng: Rng): CardConfig {
  const total = pool.reduce((sum, card) => sum + weightOf(card.rarity), 0);
  let roll = rng.next() * total;
  for (const card of pool) {
    roll -= weightOf(card.rarity);
    if (roll < 0) return card;
  }
  return pool[pool.length - 1];
}

/**
 * 三选一抽卡。按稀有度权重抽，不重复，且同名卡不超过 2 张。
 * 纯函数，商店刷新也复用它。
 */
export function rollRewards(
  cards: readonly CardConfig[],
  deck: readonly string[],
  layer: number,
  rng: Rng,
  count = REWARD_COUNT,
): CardConfig[] {
  const copies = countCopies(deck);
  const pool = cards.filter((card) => {
    if (card.type === 'junk') return false;
    if (!isRarityAllowed(card.rarity, layer)) return false;
    return (copies.get(card.id) ?? 0) < MAX_COPIES;
  });

  const result: CardConfig[] = [];
  while (result.length < count && pool.length > 0) {
    const picked = pickWeighted(pool, rng);
    result.push(picked);
    pool.splice(pool.indexOf(picked), 1);
  }
  return result;
}

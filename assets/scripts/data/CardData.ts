import type { CardConfig } from './types';

export function indexCards(list: CardConfig[]): Map<string, CardConfig> {
  const map = new Map<string, CardConfig>();
  for (const card of list) map.set(card.id, card);
  return map;
}

/** 起始卡组 10 张，见 docs/02-card-system.md §5 */
export const STARTER_DECK: readonly string[] = [
  'moyu_005',
  'moyu_005',
  'guo_004',
  'guo_004',
  'moyu_001',
  'moyu_001',
  'moyu_002',
  'moyu_002',
  'guo_002',
  'guo_005',
];

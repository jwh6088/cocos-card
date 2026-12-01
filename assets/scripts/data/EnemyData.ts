import type { EnemyConfig } from './types';

export function indexEnemies(list: EnemyConfig[]): Map<string, EnemyConfig> {
  const map = new Map<string, EnemyConfig>();
  for (const enemy of list) map.set(enemy.id, enemy);
  return map;
}

/**
 * 同一敌人出现在更深层时只缩放血量，不缩放伤害。
 * 见 docs/03-enemy-design.md §6。
 */
export function scaleHp(baseHp: number, baseFloor: number, currentFloor: number): number {
  const scaled = baseHp * (1 + 0.08 * (currentFloor - baseFloor));
  return Math.max(1, Math.round(scaled));
}

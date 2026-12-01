import type { Rng } from '../core/Rng';

export type LayerType = 'normal' | 'elite' | 'boss';

export interface LayerConfig {
  layer: number;
  type: LayerType;
  enemyPool: readonly string[];
  countMin: number;
  countMax: number;
}

/** 8 层结构与敌人池，见 docs/01-core-gameplay.md §6.2、docs/03-enemy-design.md §4 */
export const LAYERS: readonly LayerConfig[] = [
  { layer: 1, type: 'normal', enemyPool: ['enemy_meeting'], countMin: 1, countMax: 1 },
  { layer: 2, type: 'normal', enemyPool: ['enemy_report', 'enemy_meeting'], countMin: 1, countMax: 2 },
  { layer: 3, type: 'elite', enemyPool: ['enemy_client', 'enemy_hr'], countMin: 2, countMax: 2 },
  { layer: 4, type: 'normal', enemyPool: ['enemy_colleague', 'enemy_client'], countMin: 2, countMax: 2 },
  { layer: 5, type: 'boss', enemyPool: ['boss_wang'], countMin: 1, countMax: 1 },
  { layer: 6, type: 'elite', enemyPool: ['enemy_kpi', 'enemy_overtime'], countMin: 2, countMax: 2 },
  { layer: 7, type: 'normal', enemyPool: ['enemy_backstab', 'enemy_overtime', 'enemy_kpi'], countMin: 2, countMax: 3 },
  { layer: 8, type: 'boss', enemyPool: ['boss_ceo'], countMin: 1, countMax: 1 },
];

export const LAST_LAYER = LAYERS.length;

export function getLayerConfig(layer: number): LayerConfig | undefined {
  return LAYERS.find((item) => item.layer === layer);
}

export function rollLayerEnemies(layer: number, rng: Rng): string[] {
  const config = getLayerConfig(layer);
  if (!config) return [];
  const count = config.countMin + rng.int(config.countMax - config.countMin + 1);
  const result: string[] = [];
  for (let i = 0; i < count; i++) result.push(rng.pick(config.enemyPool));
  return result;
}

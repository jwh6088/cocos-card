import type { EnemyConfig, EnemyPhase, IntentConfig } from '../data/types';
import type { EnemyState } from './types';

/** 按当前血量比例选出所处阶段，hpThreshold 为 1 的阶段是初始阶段 */
export function currentPhase(config: EnemyConfig, enemy: EnemyState): EnemyPhase {
  const ratio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;
  let chosen = config.phases[0];
  for (const phase of config.phases) {
    if (ratio <= phase.hpThreshold) chosen = phase;
  }
  return chosen;
}

/** 第一版固定循环：按回合数取模，确定性执行，方便调试 */
export function pickIntent(config: EnemyConfig, enemy: EnemyState): IntentConfig {
  const phase = currentPhase(config, enemy);
  const pattern = phase.pattern;
  return pattern[enemy.turnCount % pattern.length];
}

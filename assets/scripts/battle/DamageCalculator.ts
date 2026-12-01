import type { BuffState, EnemyState, PlayerState } from './types';

export interface DamageResult {
  dealt: number;
  absorbed: number;
}

/** 玩家打出的伤害：先加算增伤，再乘倍率 */
export function computeOutgoing(base: number, buffs: BuffState): number {
  const value = (base + buffs.damageBonus) * buffs.damageMultiplier;
  return Math.max(0, Math.round(value));
}

/** 伤害先扣护甲，溢出部分扣血 */
export function hitEnemy(enemy: EnemyState, raw: number): DamageResult {
  const amount = Math.max(0, Math.round(raw));
  const absorbed = Math.min(enemy.block, amount);
  enemy.block -= absorbed;
  const dealt = amount - absorbed;
  enemy.hp = Math.max(0, enemy.hp - dealt);
  return { dealt, absorbed };
}

export function hitPlayer(player: PlayerState, raw: number, reduction: number): DamageResult {
  const amount = Math.max(0, Math.round(raw * (1 - Math.max(0, Math.min(1, reduction)))));
  const absorbed = Math.min(player.block, amount);
  player.block -= absorbed;
  const dealt = amount - absorbed;
  player.hp = Math.max(0, player.hp - dealt);
  return { dealt, absorbed };
}

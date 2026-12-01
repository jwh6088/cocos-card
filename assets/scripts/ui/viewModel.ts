import type { BattleState } from '../battle/types';
import type { CardConfig } from '../data/types';

export interface CardView {
  id: string;
  name: string;
  cost: number;
  playable: boolean;
  junk: boolean;
}

export interface EnemyView {
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  intent: string;
}

export interface BattleViewData {
  turn: number;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  block: number;
  slots: number;
  hand: CardView[];
  enemies: EnemyView[];
  ended: boolean;
  result: 'win' | 'lose' | null;
}

/**
 * 把战斗状态翻译成 UI 能直接用的数据。
 * 纯函数，不依赖 cc，可以在 Node 里断言，渲染层只负责画。
 */
export function buildBattleView(
  state: BattleState,
  getCard: (id: string) => CardConfig | undefined,
  getIntent: (index: number) => string,
): BattleViewData {
  const ended = state.phase === 'end';
  const result = ended ? (state.player.hp <= 0 ? 'lose' : 'win') : null;

  const hand = state.hand.map((id) => {
    const card = getCard(id);
    const canAfford = !!card && state.energy >= card.cost;
    const blockedByRestrict = !!card && state.buffs.restrictAttack && card.type === 'attack';
    return {
      id,
      name: card?.name ?? id,
      cost: card?.cost ?? 0,
      junk: card?.type === 'junk',
      playable: !ended && state.phase === 'player' && canAfford && !blockedByRestrict,
    };
  });

  const enemies = state.enemies.map((enemy, index) => ({
    name: enemy.name,
    hp: enemy.hp,
    maxHp: enemy.maxHp,
    block: enemy.block,
    intent: enemy.hp > 0 ? getIntent(index) : '已倒下',
  }));

  return {
    turn: state.turn,
    hp: state.player.hp,
    maxHp: state.player.maxHp,
    energy: state.energy,
    maxEnergy: state.maxEnergy,
    block: state.player.block,
    slots: Math.max(1, state.slotCount - state.slotLocked),
    hand,
    enemies,
    ended,
    result,
  };
}

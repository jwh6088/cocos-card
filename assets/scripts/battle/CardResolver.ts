import type { CardConfig, Condition } from '../data/types';
import type { BattleRuntime } from './types';

function matchCondition(handSize: number, condition: Condition): boolean {
  return condition.kind === 'handSizeAtMost' ? handSize <= condition.value : handSize >= condition.value;
}

/**
 * 按顺序结算一张卡的所有效果。
 * 这里只负责「效果语义」，具体的抽牌、扣血、伤害都由运行时提供。
 */
export function resolveCard(runtime: BattleRuntime, card: CardConfig, targetIndex: number): void {
  const state = runtime.getState();

  for (const effect of card.effects) {
    switch (effect.kind) {
      case 'damage': {
        if (effect.condition && !matchCondition(state.hand.length, effect.condition)) break;
        if (card.target === 'all') runtime.dealDamageToAllEnemies(effect.value);
        else runtime.dealDamageToEnemy(targetIndex, effect.value);
        break;
      }
      case 'block':
        runtime.gainBlock(effect.value);
        break;
      case 'draw':
        runtime.drawCards(effect.value);
        break;
      case 'discard':
        runtime.discardCards(effect.value);
        break;
      case 'energy':
        runtime.gainEnergy(effect.value);
        break;
      case 'heal':
        runtime.heal(effect.value);
        break;
      case 'loseHp':
        runtime.loseHp(effect.value);
        break;
      case 'clearJunk':
        runtime.clearJunk();
        break;
      case 'addSlots':
        runtime.addSlots(effect.value);
        break;
      case 'maxEnergy':
        runtime.raiseMaxEnergy(effect.value);
        break;
      case 'damageMultiplier':
        // 当前只有「上市」使用本项，作用域为整场战斗
        state.buffs.damageMultiplier *= effect.value;
        break;
      case 'skipEnemyTurn':
        state.buffs.skipEnemyTurn = true;
        break;
      case 'execute':
        runtime.executeEnemy(targetIndex, effect.threshold);
        break;
      case 'discardDamage': {
        const discarded = runtime.discardCards(effect.amount);
        for (let i = 0; i < discarded.length; i++) {
          runtime.dealDamageToRandomEnemy(effect.perCard);
        }
        break;
      }
      case 'costDamage': {
        const discarded = runtime.discardHighestCost();
        const base = discarded ? discarded.cost * effect.multiplier : 0;
        if (base > 0) runtime.dealDamageToEnemy(targetIndex, base);
        break;
      }
      case 'handSizeDamage':
        runtime.dealDamageToEnemy(targetIndex, effect.base + effect.perCard * state.hand.length);
        break;
      case 'redirectAttack':
        state.buffs.redirectAttack = true;
        break;
      case 'restrictAttack':
        state.buffs.restrictAttack = true;
        break;
      case 'damageReduction':
        state.buffs.damageReduction = Math.min(1, state.buffs.damageReduction + effect.value);
        break;
      case 'energyPenaltyNextTurn':
        state.buffs.energyPenalty += effect.value;
        break;
      case 'nextTurnDraw':
        state.buffs.extraDraw += effect.value;
        break;
      case 'goldOnWin':
        state.buffs.goldOnWin += effect.value;
        break;
      case 'damageBonus':
        state.buffs.damageBonus += effect.value;
        break;
      case 'loseHpPerCard':
        state.buffs.loseHpPerCard += effect.value;
        break;
      case 'loseHpPerTurn':
        state.buffs.loseHpPerTurn += effect.value;
        break;
    }
  }
}

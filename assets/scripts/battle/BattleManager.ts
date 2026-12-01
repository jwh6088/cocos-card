import { EventBus } from '../core/EventBus';
import type { Rng } from '../core/Rng';
import { JUNK_CARD_ID } from '../data/types';
import type { CardConfig, EnemyConfig, IntentConfig } from '../data/types';
import { scaleHp } from '../data/EnemyData';
import { resolveCard } from './CardResolver';
import { computeOutgoing, hitEnemy, hitPlayer } from './DamageCalculator';
import { pickIntent } from './EnemyAI';
import type {
  BattleEvents,
  BattleRuntime,
  BattleSetup,
  BattleState,
  BuffState,
  EnemyState,
} from './types';


export class BattleManager implements BattleRuntime {
  readonly state: BattleState;
  readonly events = new EventBus<BattleEvents>();

  private readonly cards: Map<string, CardConfig>;
  private readonly enemyConfigs: Map<string, EnemyConfig>;
  private readonly rng: Rng;

  constructor(setup: BattleSetup) {
    this.cards = setup.cards;
    this.enemyConfigs = setup.enemyConfigs;
    this.rng = setup.rng;
    this.state = {
      player: { hp: setup.hp, maxHp: setup.maxHp, block: 0 },
      enemies: setup.enemies.map((entry) => this.createEnemy(entry.configId, entry.floor)),
      deck: setup.rng.shuffle(setup.deck.slice()),
      hand: [],
      discard: [],
      exhaust: [],
      energy: 0,
      maxEnergy: setup.maxEnergy,
      slotCount: setup.slotCount,
      slotLocked: 0,
      turn: 0,
      phase: 'player',
      buffs: createBuffs(),
      bombCount: 0,
      bombDamage: 0,
      totalDamage: 0,
    };
  }

  // ---------- 对外流程 ----------

  startBattle(): void {
    this.startPlayerTurn();
  }

  isOver(): boolean {
    return this.state.phase === 'end';
  }

  getCard(id: string): CardConfig | undefined {
    return this.cards.get(id);
  }

  /** 给 UI 用的意图文案，未行动的敌人按当前回合数推演 */
  getEnemyIntent(index: number): string {
    const enemy = this.state.enemies[index];
    if (!enemy) return '';
    const config = this.enemyConfigs.get(enemy.id);
    if (!config) return '';
    return pickIntent(config, enemy).description;
  }

  playCard(handIndex: number, targetIndex: number): boolean {
    const state = this.state;
    if (state.phase !== 'player') return false;

    const id = state.hand[handIndex];
    if (!id) return false;
    const card = this.cards.get(id);
    if (!card) return false;
    if (state.energy < card.cost) return false;
    if (state.buffs.restrictAttack && card.type === 'attack') return false;

    state.energy -= card.cost;
    state.hand.splice(handIndex, 1);
    this.events.emit('cardPlayed', { cardId: id, targetIndex });

    resolveCard(this, card, targetIndex);

    if (card.exhaust) state.exhaust.push(id);
    else state.discard.push(id);

    if (state.buffs.loseHpPerCard > 0) this.loseHp(state.buffs.loseHpPerCard);

    this.checkEnd();
    return true;
  }

  endTurn(): void {
    const state = this.state;
    if (state.phase !== 'player') return;

    state.phase = 'enemy';
    state.player.block = 0;

    if (state.buffs.loseHpPerTurn > 0) this.loseHp(state.buffs.loseHpPerTurn);
    if (this.checkEnd()) return;

    if (state.buffs.skipEnemyTurn) state.buffs.skipEnemyTurn = false;
    else this.runEnemyTurn();
    if (this.checkEnd()) return;

    this.startPlayerTurn();
  }

  startPlayerTurn(): void {
    const state = this.state;
    if (state.phase === 'end') return;

    state.turn += 1;
    state.phase = 'player';
    this.resetTurnBuffs();

    const penalty = state.buffs.energyPenalty;
    state.buffs.energyPenalty = 0;
    state.energy = Math.max(0, state.maxEnergy - penalty);

    const extra = state.buffs.extraDraw;
    state.buffs.extraDraw = 0;

    this.events.emit('turnStart', { turn: state.turn, energy: state.energy });
    this.drawCards(2 + extra);
  }

  // ---------- BattleRuntime ----------

  getState(): BattleState {
    return this.state;
  }

  effectiveSlots(): number {
    return Math.max(1, this.state.slotCount - this.state.slotLocked);
  }

  drawCards(count: number): string[] {
    const state = this.state;
    const drawn: string[] = [];
    const overflow: string[] = [];

    for (let i = 0; i < count; i++) {
      const id = this.takeFromDeck();
      if (!id) break;
      if (state.hand.length < this.effectiveSlots()) {
        state.hand.push(id);
        drawn.push(id);
      } else {
        overflow.push(id);
      }
    }

    if (overflow.length > 0) {
      state.discard.push(...overflow);
      const damage = overflow.length * 2;
      state.bombCount += overflow.length;
      state.bombDamage += damage;
      this.loseHp(damage);
    }

    if (drawn.length > 0 || overflow.length > 0) {
      this.events.emit('draw', { drawn, bombed: overflow.length, bombDamage: overflow.length * 2 });
    }

    this.checkEnd();
    return drawn;
  }

  discardCards(amount: number | 'all'): string[] {
    const state = this.state;
    const count = amount === 'all' ? state.hand.length : Math.min(amount, state.hand.length);
    if (count <= 0) return [];
    const removed = state.hand.splice(0, count);
    state.discard.push(...removed);
    return removed;
  }

  discardHighestCost(): CardConfig | null {
    const state = this.state;
    let bestIndex = -1;
    let bestCost = -1;
    for (let i = 0; i < state.hand.length; i++) {
      const card = this.cards.get(state.hand[i]);
      if (!card || card.type === 'junk') continue;
      if (card.cost > bestCost) {
        bestCost = card.cost;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) return null;
    const [id] = state.hand.splice(bestIndex, 1);
    state.discard.push(id);
    return this.cards.get(id) ?? null;
  }

  clearJunk(): string[] {
    const state = this.state;
    const removed: string[] = [];
    for (let i = state.hand.length - 1; i >= 0; i--) {
      if (this.cards.get(state.hand[i])?.type === 'junk') {
        removed.push(state.hand[i]);
        state.hand.splice(i, 1);
      }
    }
    state.discard.push(...removed);
    return removed;
  }

  dealDamageToEnemy(index: number, base: number): number {
    const state = this.state;
    const enemy = state.enemies[index];
    if (!enemy || enemy.hp <= 0) return 0;

    const result = hitEnemy(enemy, computeOutgoing(base, state.buffs));
    state.totalDamage += result.dealt;
    this.events.emit('damage', { target: enemy.id, amount: result.dealt, absorbed: result.absorbed });

    if (enemy.reflect > 0 && result.dealt > 0) this.loseHp(enemy.reflect);
    return result.dealt;
  }

  dealDamageToAllEnemies(base: number): number {
    let total = 0;
    this.state.enemies.forEach((enemy, index) => {
      if (enemy.hp > 0) total += this.dealDamageToEnemy(index, base);
    });
    return total;
  }

  dealDamageToRandomEnemy(base: number): number {
    const living = this.state.enemies
      .map((enemy, index) => ({ enemy, index }))
      .filter((item) => item.enemy.hp > 0);
    if (living.length === 0) return 0;
    return this.dealDamageToEnemy(this.rng.pick(living).index, base);
  }

  executeEnemy(index: number, threshold: number): boolean {
    const enemy = this.state.enemies[index];
    if (!enemy || enemy.hp <= 0) return false;
    if (enemy.hp / enemy.maxHp < threshold) {
      enemy.hp = 0;
      return true;
    }
    return false;
  }

  gainBlock(value: number): void {
    this.state.player.block += value;
  }

  heal(value: number): void {
    const player = this.state.player;
    player.hp = Math.min(player.maxHp, player.hp + value);
  }

  loseHp(value: number): void {
    const player = this.state.player;
    player.hp = Math.max(0, player.hp - value);
  }

  gainEnergy(value: number): void {
    this.state.energy += value;
  }

  addSlots(value: number): void {
    this.state.slotCount = Math.max(1, this.state.slotCount + value);
  }

  raiseMaxEnergy(value: number): void {
    this.state.maxEnergy = Math.max(1, this.state.maxEnergy + value);
  }

  // ---------- 内部 ----------

  private createEnemy(configId: string, floor: number): EnemyState {
    const config = this.enemyConfigs.get(configId);
    if (!config) throw new Error(`未知敌人配置: ${configId}`);
    const maxHp = scaleHp(config.baseHp, config.baseFloor, floor);
    return {
      id: configId,
      name: config.name,
      hp: maxHp,
      maxHp,
      block: 0,
      attackBonus: 0,
      turnCount: 0,
      reflect: 0,
      charge: 1,
      affixes: [...config.affixes],
    };
  }

  private takeFromDeck(): string | null {
    const state = this.state;
    if (state.deck.length === 0) {
      if (state.discard.length === 0) return null;
      state.deck = this.rng.shuffle(state.discard.slice());
      state.discard = [];
    }
    return state.deck.pop() ?? null;
  }

  private resetTurnBuffs(): void {
    const buffs = this.state.buffs;
    buffs.damageBonus = 0;
    buffs.damageReduction = 0;
    buffs.loseHpPerCard = 0;
    buffs.redirectAttack = false;
    buffs.restrictAttack = buffs.restrictAttackNext;
    buffs.restrictAttackNext = false;
  }

  private runEnemyTurn(): void {
    const state = this.state;
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;

      // 护甲与反弹只在自己行动的这一回合有效
      enemy.block = 0;
      enemy.reflect = 0;

      const config = this.enemyConfigs.get(enemy.id);
      if (!config) continue;

      const intent = pickIntent(config, enemy);
      this.executeIntent(enemy, intent);
      enemy.turnCount += 1;

      if (state.player.hp <= 0) return;
    }
  }

  private executeIntent(enemy: EnemyState, intent: IntentConfig): void {
    const state = this.state;

    switch (intent.type) {
      case 'attack': {
        const multiplier = enemy.charge > 0 ? enemy.charge : 1;
        this.damagePlayer((intent.value + enemy.attackBonus) * multiplier);
        if (intent.extra) this.damagePlayer((intent.extra + enemy.attackBonus) * multiplier);
        if (intent.addJunk) this.addJunk(intent.addJunk);
        enemy.charge = 1;
        break;
      }
      case 'block':
        enemy.block += intent.value;
        break;
      case 'addJunk':
        this.addJunk(intent.value);
        break;
      case 'buff':
        enemy.attackBonus += intent.value;
        break;
      case 'debuff':
        this.applyEnemyDebuff(intent);
        break;
      case 'special':
        this.applyEnemySpecial(enemy, intent);
        break;
    }

    this.events.emit('enemyActed', { enemyId: enemy.id, description: intent.description });
  }

  private addJunk(count: number): void {
    const state = this.state;
    for (let i = 0; i < count; i++) {
      if (state.hand.length < this.effectiveSlots()) state.hand.push(JUNK_CARD_ID);
      else state.discard.push(JUNK_CARD_ID);
    }
  }

  private applyEnemyDebuff(intent: IntentConfig): void {
    switch (intent.effect) {
      case 'discardHand':
        this.discardCards(intent.value);
        break;
      case 'restrictAttack':
        this.state.buffs.restrictAttackNext = true;
        break;
    }
  }

  private applyEnemySpecial(enemy: EnemyState, intent: IntentConfig): void {
    switch (intent.effect) {
      case 'reflect':
        enemy.block += intent.value;
        enemy.reflect = intent.extra ?? 0;
        break;
      case 'charge':
        enemy.charge = 2;
        break;
      case 'backstab': {
        const handSize = this.state.hand.length;
        const raw = (handSize >= 4 ? intent.value : (intent.extra ?? intent.value)) + enemy.attackBonus;
        this.damagePlayer(raw);
        break;
      }
      case 'lockSlot':
        this.state.slotLocked += intent.value;
        break;
    }
  }

  private damagePlayer(base: number): void {
    const state = this.state;

    if (state.buffs.redirectAttack) {
      const living = state.enemies.filter((enemy) => enemy.hp > 0);
      if (living.length > 1) {
        state.buffs.redirectAttack = false;
        const victim = this.rng.pick(living);
        const result = hitEnemy(victim, base);
        this.events.emit('damage', { target: victim.id, amount: result.dealt, absorbed: result.absorbed });
        return;
      }
    }

    const result = hitPlayer(state.player, base, state.buffs.damageReduction);
    this.events.emit('damage', { target: 'player', amount: result.dealt, absorbed: result.absorbed });
  }

  private checkEnd(): boolean {
    const state = this.state;
    if (state.phase === 'end') return true;

    if (state.player.hp <= 0) {
      state.phase = 'end';
      this.events.emit('battleEnd', { result: 'lose', turn: state.turn, gold: 0 });
      return true;
    }

    if (state.enemies.length > 0 && state.enemies.every((enemy) => enemy.hp <= 0)) {
      state.phase = 'end';
      this.events.emit('battleEnd', { result: 'win', turn: state.turn, gold: state.buffs.goldOnWin });
      return true;
    }

    return false;
  }
}

function createBuffs(): BuffState {
  return {
    damageBonus: 0,
    damageMultiplier: 1,
    damageReduction: 0,
    restrictAttack: false,
    restrictAttackNext: false,
    redirectAttack: false,
    extraDraw: 0,
    skipEnemyTurn: false,
    energyPenalty: 0,
    loseHpPerCard: 0,
    loseHpPerTurn: 0,
    goldOnWin: 0,
  };
}

import type { Rng } from '../core/Rng';
import type { CardConfig } from '../data/types';
import type { EconomyManager } from './EconomyManager';
import { rollRewards } from './RewardManager';

export interface ShopOffer {
  cardId: string;
  price: number;
  sold: boolean;
}

export interface ShopOptions {
  cards: readonly CardConfig[];
  economy: EconomyManager;
  rng: Rng;
}

/**
 * 商店：3 张卡、刷新、买槽位。
 * 数值见 docs/04-economy.md §2、docs/02-card-system.md §8.2。
 */
export class ShopManager {
  readonly offers: ShopOffer[] = [];
  locked = false;

  private readonly cards: readonly CardConfig[];
  private readonly economy: EconomyManager;
  private readonly rng: Rng;

  constructor(options: ShopOptions) {
    this.cards = options.cards;
    this.economy = options.economy;
    this.rng = options.rng;
  }

  /** 进入商店或刷新后重新抽 3 张 */
  open(layer: number, deck: readonly string[]): void {
    this.offers.length = 0;
    this.locked = false;

    for (const card of rollRewards(this.cards, deck, layer, this.rng)) {
      this.offers.push({ cardId: card.id, price: this.economy.cardPrice, sold: false });
    }
  }

  refresh(layer: number, deck: readonly string[]): boolean {
    if (this.locked) return false;
    if (!this.economy.spend(this.economy.refreshPrice)) return false;
    this.open(layer, deck);
    return true;
  }

  toggleLock(): boolean {
    this.locked = !this.locked;
    return this.locked;
  }

  /** 买卡成功返回卡配置，失败返回 null */
  buy(index: number): CardConfig | null {
    const offer = this.offers[index];
    if (!offer || offer.sold) return null;
    if (!this.economy.spend(offer.price)) return null;
    offer.sold = true;
    return this.cards.find((card) => card.id === offer.cardId) ?? null;
  }

  buySlot(): boolean {
    return this.economy.buySlot();
  }
}

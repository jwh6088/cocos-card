import type { StorageLike } from '../platform/PlatformAdapter';

export interface SaveData {
  version: number;
  bestLayer: number;
  totalRuns: number;
  unlockedCards: string[];
  settings: { sound: boolean; music: boolean };
  lastPlayDate: string;
  dailyAdsWatched: number;
}

const SAVE_KEY = 'baopai_save';
const SAVE_VERSION = 1;

function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    bestLayer: 0,
    totalRuns: 0,
    unlockedCards: [],
    settings: { sound: true, music: true },
    lastPlayDate: '',
    dailyAdsWatched: 0,
  };
}

/**
 * 存档读写。存储介质由平台适配器提供，这里不关心是 wx / tt / my。
 * 任何异常都回落到默认存档，避免坏数据把游戏卡死。
 */
export class SaveManager {
  constructor(private readonly storage: StorageLike) {}

  load(): SaveData {
    const raw = this.storage.get(SAVE_KEY);
    if (!raw) return createDefaultSave();
    try {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return { ...createDefaultSave(), ...parsed, settings: { ...createDefaultSave().settings, ...parsed.settings } };
    } catch {
      return createDefaultSave();
    }
  }

  save(data: SaveData): void {
    this.storage.set(SAVE_KEY, JSON.stringify(data));
  }

  reset(): void {
    this.storage.remove(SAVE_KEY);
  }
}

export type PlatformName = 'wechat' | 'douyin' | 'alipay' | 'unknown';

/** 广告点位，三端共用同一套枚举，只是广告单元 ID 不同 */
export type AdPlacement = 'revive' | 'slot' | 'doubleGold' | 'freeRefresh' | 'dailyCard';

export interface SystemInfo {
  platform: string;
  language: string;
}

export interface ShareOptions {
  title: string;
  imageUrl?: string;
  query?: string;
}

export interface StorageLike {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/**
 * 平台能力抽象。
 * 业务层只依赖这个接口，禁止出现 wx. / tt. / my. 字样。
 */
export interface PlatformAdapter {
  readonly name: PlatformName;
  readonly storage: StorageLike;
  init(): Promise<void>;
  showRewardedAd(placement: AdPlacement): Promise<boolean>;
  vibrate(type: 'light' | 'heavy'): void;
  getSystemInfo(): SystemInfo;
  share(options: ShareOptions): void;
  onShow(cb: () => void): void;
  onHide(cb: () => void): void;
}

/** 各平台广告单元 ID 配置，由调用方按环境注入 */
export interface AdUnitConfig {
  wechat?: Partial<Record<AdPlacement, string>>;
  douyin?: Partial<Record<AdPlacement, string>>;
  alipay?: Partial<Record<AdPlacement, string>>;
}

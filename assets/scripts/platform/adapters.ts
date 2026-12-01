import type {
  AdPlacement,
  AdUnitConfig,
  PlatformAdapter,
  PlatformName,
  ShareOptions,
  StorageLike,
  SystemInfo,
} from './PlatformAdapter';

type MiniApi = Record<string, any>;

function getMiniApi(name: 'wx' | 'tt' | 'my'): MiniApi | null {
  const scope = globalThis as unknown as Record<string, unknown>;
  const api = scope[name];
  return typeof api === 'object' && api !== null ? (api as MiniApi) : null;
}

export function detectPlatform(): PlatformName {
  if (getMiniApi('wx')?.getSystemInfoSync) return 'wechat';
  if (getMiniApi('tt')?.getSystemInfoSync) return 'douyin';
  if (getMiniApi('my')?.getSystemInfo) return 'alipay';
  return 'unknown';
}

/**
 * 三端小游戏的公共实现。
 * 差异只有三处：全局对象名、存储 API 签名、激励视频 API 名。
 */
abstract class MiniGameAdapter implements PlatformAdapter {
  abstract readonly name: PlatformName;

  private storageImpl: StorageLike | null = null;
  private ads = new Map<AdPlacement, MiniApi>();

  protected abstract readonly apiName: 'wx' | 'tt' | 'my';
  protected abstract readonly adUnitIds: Partial<Record<AdPlacement, string>>;

  get storage(): StorageLike {
    if (!this.storageImpl) this.storageImpl = this.buildStorage();
    return this.storageImpl;
  }

  async init(): Promise<void> {
    // 首版无异步初始化项，保留接口占位给登录、配置拉取等
  }

  showRewardedAd(placement: AdPlacement): Promise<boolean> {
    const adUnitId = this.adUnitIds[placement];
    if (!adUnitId) return Promise.resolve(false);

    let ad = this.ads.get(placement);
    if (!ad) {
      ad = this.createRewardedAd(adUnitId) ?? undefined;
      if (!ad) return Promise.resolve(false);
      this.ads.set(placement, ad);
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      try {
        ad.onClose?.((res: any) => finish(res?.isEnded === true || res === undefined));
        const shown = ad.show?.();
        if (shown && typeof shown.catch === 'function') {
          shown.catch(() => {
            const loaded = ad.load?.();
            if (loaded && typeof loaded.then === 'function') {
              loaded.then(() => ad.show?.()).catch?.(() => finish(false));
            } else {
              finish(false);
            }
          });
        }
      } catch {
        finish(false);
      }
    });
  }

  vibrate(type: 'light' | 'heavy'): void {
    this.call('vibrateShort', { type });
  }

  getSystemInfo(): SystemInfo {
    const info = this.call<Record<string, unknown>>('getSystemInfoSync') ?? {};
    return { platform: String(info.platform ?? ''), language: String(info.language ?? '') };
  }

  share(options: ShareOptions): void {
    this.call('shareAppMessage', options);
  }

  onShow(cb: () => void): void {
    this.call('onShow', cb);
  }

  onHide(cb: () => void): void {
    this.call('onHide', cb);
  }

  /** 微信与抖音的激励视频创建方式一致 */
  protected createRewardedAd(adUnitId: string): MiniApi | null {
    const api = this.api();
    return api?.createRewardedVideoAd?.({ adUnitId }) ?? null;
  }

  protected buildStorage(): StorageLike {
    return {
      get: (key) => (this.call<string>('getStorageSync', key) ?? null),
      set: (key, value) => {
        this.call('setStorageSync', key, value);
      },
      remove: (key) => {
        this.call('removeStorageSync', key);
      },
    };
  }

  protected api(): MiniApi | null {
    return getMiniApi(this.apiName);
  }

  protected call<T = unknown>(method: string, ...args: unknown[]): T | undefined {
    const api = this.api();
    const fn = api?.[method];
    if (typeof fn !== 'function') return undefined;
    return fn.apply(api, args) as T;
  }
}

export class WechatAdapter extends MiniGameAdapter {
  readonly name = 'wechat' as const;
  protected readonly apiName = 'wx' as const;
  protected readonly adUnitIds: Partial<Record<AdPlacement, string>>;

  constructor(adUnitIds: Partial<Record<AdPlacement, string>> = {}) {
    super();
    this.adUnitIds = adUnitIds;
  }
}

export class DouyinAdapter extends MiniGameAdapter {
  readonly name = 'douyin' as const;
  protected readonly apiName = 'tt' as const;
  protected readonly adUnitIds: Partial<Record<AdPlacement, string>>;

  constructor(adUnitIds: Partial<Record<AdPlacement, string>> = {}) {
    super();
    this.adUnitIds = adUnitIds;
  }
}

export class AlipayAdapter extends MiniGameAdapter {
  readonly name = 'alipay' as const;
  protected readonly apiName = 'my' as const;
  protected readonly adUnitIds: Partial<Record<AdPlacement, string>>;

  constructor(adUnitIds: Partial<Record<AdPlacement, string>> = {}) {
    super();
    this.adUnitIds = adUnitIds;
  }

  // 支付宝的激励视频 API 与其他两端不同名
  protected override createRewardedAd(adUnitId: string): MiniApi | null {
    const api = this.api();
    return api?.createRewardedAd?.({ adUnitId }) ?? null;
  }

  // 支付宝存储参数是对象形式，不是 (key, value)
  protected override buildStorage(): StorageLike {
    return {
      get: (key) => {
        const res = this.call<{ data?: string }>('getStorageSync', { key });
        return res?.data ?? null;
      },
      set: (key, value) => {
        this.call('setStorageSync', { key, data: value });
      },
      remove: (key) => {
        this.call('removeStorageSync', { key });
      },
    };
  }
}

/** 本地开发与 Node 环境使用，保证逻辑可在无平台环境下跑通 */
export class MemoryAdapter implements PlatformAdapter {
  readonly name: PlatformName = 'unknown';
  private memory = new Map<string, string>();

  readonly storage: StorageLike = {
    get: (key) => this.memory.get(key) ?? null,
    set: (key, value) => {
      this.memory.set(key, value);
    },
    remove: (key) => {
      this.memory.delete(key);
    },
  };

  async init(): Promise<void> {}

  showRewardedAd(): Promise<boolean> {
    return Promise.resolve(false);
  }

  vibrate(): void {}

  getSystemInfo(): SystemInfo {
    return { platform: 'devtools', language: 'zh_CN' };
  }

  share(): void {}

  onShow(): void {}

  onHide(): void {}
}

export function createAdapter(config: AdUnitConfig = {}): PlatformAdapter {
  switch (detectPlatform()) {
    case 'wechat':
      return new WechatAdapter(config.wechat);
    case 'douyin':
      return new DouyinAdapter(config.douyin);
    case 'alipay':
      return new AlipayAdapter(config.alipay);
    default:
      return new MemoryAdapter();
  }
}

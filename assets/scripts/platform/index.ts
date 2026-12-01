export type {
  AdPlacement,
  AdUnitConfig,
  PlatformAdapter,
  PlatformName,
  ShareOptions,
  StorageLike,
  SystemInfo,
} from './PlatformAdapter';

export { AlipayAdapter, DouyinAdapter, MemoryAdapter, WechatAdapter, createAdapter, detectPlatform } from './adapters';

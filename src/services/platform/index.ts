import { IPlatformService, PlatformType } from './types';
import { VKPlatform } from './vkPlatform';
import { OKPlatform } from './okPlatform';
import { NativePlatform } from './nativePlatform';
import { MockPlatform } from './mockPlatform';
import { TelegramPlatform } from './telegramPlatform';
import { MAXPlatform } from './maxPlatform';
import { RuStorePlatform } from './rustorePlatform';
import { StandalonePlatform } from './standalonePlatform';

/**
 * Timeout helper for ad promises: guards ad calls so hanging SDKs never deadlock the app.
 */
export function withTimeout<T>(promise: Promise<T>, timeoutMs: number = 10000): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Ad display timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * Priority Platform Runtime Detection Router:
 * 1. Telegram Mini Apps (if explicit)
 * 2. MAX Messenger (if explicit)
 * 3. VK Mini Apps (vk_user_id, vk_app_id, vk_platform, window.vkBridge, window.name with vk_)
 * 4. OK Games (logged_user_id, apiconnection, api_server contains ok.ru, window.FAPI)
 * 5. Native / Mobile Wrapper (window.Capacitor, platform=native)
 * 6. RuStore Android (window.RuStoreBilling, RuStoreApp, AndroidBridge, platform=rustore)
 * 7. Fallback: Clean standalone web browsers -> 'mock'
 */
export function detectPlatform(
  customParams?: Record<string, string> | URLSearchParams | string,
  customWindow?: any
): PlatformType {
  const win = customWindow !== undefined ? customWindow : (typeof window !== 'undefined' ? window : null);

  let urlParams: URLSearchParams;
  try {
    if (customParams instanceof URLSearchParams) {
      urlParams = customParams;
    } else if (typeof customParams === 'string') {
      urlParams = new URLSearchParams(customParams);
    } else if (customParams && typeof customParams === 'object') {
      urlParams = new URLSearchParams();
      for (const [k, v] of Object.entries(customParams)) {
        if (k) urlParams.set(k, String(v));
      }
    } else if (win && win.location && typeof win.location.search === 'string') {
      urlParams = new URLSearchParams(win.location.search);
    } else {
      urlParams = new URLSearchParams();
    }
  } catch {
    urlParams = new URLSearchParams();
  }

  function safeCheck(fn: () => any): boolean {
    try {
      return Boolean(fn());
    } catch {
      return false;
    }
  }

  // 1. Telegram Mini Apps (if explicit)
  const hasTelegramGlobal = safeCheck(
    () => win?.Telegram?.WebApp || win?.Telegram?.WebApp?.initData || win?.tgWebAppPlatform
  );
  const hasTelegramUrl = urlParams.has('tgWebAppPlatform') || urlParams.has('tg_user_id');
  if (hasTelegramGlobal || hasTelegramUrl) {
    return 'telegram';
  }

  // 2. MAX Messenger (if explicit)
  const hasMaxGlobal = safeCheck(() => win?.WebApp && !win?.Telegram?.WebApp);
  const hasMaxUrl = urlParams.has('max_user_id') || urlParams.get('platform') === 'max';
  if (hasMaxGlobal || hasMaxUrl) {
    return 'max';
  }

  // 3. VK Mini Apps
  let winName = '';
  try {
    if (win && typeof win.name === 'string') winName = win.name;
  } catch {
    winName = '';
  }
  const hasVkGlobal = safeCheck(() => win?.vkBridge);
  const hasVkUrl =
    urlParams.has('vk_user_id') ||
    urlParams.has('vk_app_id') ||
    urlParams.has('vk_platform') ||
    winName.includes('vk_');
  if (hasVkGlobal || hasVkUrl) {
    return 'vk';
  }

  // 4. OK Games (Odnoklassniki)
  const apiServer = urlParams.get('api_server') || '';
  const hasOkGlobal = safeCheck(() => win?.FAPI);
  const hasOkUrl =
    urlParams.has('logged_user_id') ||
    urlParams.has('apiconnection') ||
    apiServer.includes('ok.ru');
  if (hasOkGlobal || hasOkUrl) {
    return 'ok';
  }

  // 5. Native (Capacitor / Mobile Wrapper)
  const hasCapacitorGlobal = safeCheck(() => win?.Capacitor);
  const hasNativeUrl = urlParams.get('platform') === 'native';
  if (hasCapacitorGlobal || hasNativeUrl) {
    return 'native';
  }

  // 6. RuStore Android (if explicit)
  const hasRuStoreGlobal = safeCheck(
    () => win?.RuStoreBilling || win?.RuStoreApp || win?.AndroidBridge
  );
  const hasRuStoreUrl = urlParams.has('rustore') || urlParams.get('platform') === 'rustore';
  if (hasRuStoreGlobal || hasRuStoreUrl) {
    return 'rustore';
  }

  // 7. Explicit standalone requested
  if (urlParams.get('platform') === 'standalone') {
    return 'standalone';
  }

  // 8. Fallback: Mock Platform for standalone web browsers
  return 'mock';
}

export function createPlatform(overrideType?: PlatformType): IPlatformService {
  const detected = overrideType || detectPlatform();
  switch (detected) {
    case 'vk':
      return new VKPlatform();
    case 'ok':
      return new OKPlatform();
    case 'native':
      return new NativePlatform();
    case 'mock':
      return new MockPlatform();
    case 'telegram':
      return new TelegramPlatform();
    case 'max':
      return new MAXPlatform();
    case 'rustore':
      return new RuStorePlatform();
    case 'standalone':
      return new StandalonePlatform();
    default:
      return new MockPlatform();
  }
}

export const platform: IPlatformService = createPlatform();

export * from './types';
export * from './PlatformBridge';
export * from './mockPlatform';
export * from './nativePlatform';
export { VKPlatform } from './vkPlatform';
export { OKPlatform } from './okPlatform';
export { TelegramPlatform } from './telegramPlatform';
export { RuStorePlatform } from './rustorePlatform';
export { MAXPlatform } from './maxPlatform';
export { StandalonePlatform } from './standalonePlatform';

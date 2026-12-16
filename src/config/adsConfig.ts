/**
 * src/config/adsConfig.ts
 *
 * Centralized ad network configuration for Android (Google Play / RuStore)
 * and iOS (App Store). Reads production Ad Unit IDs from Vite build-time env
 * variables (`VITE_YANDEX_*`) with safe Yandex test defaults for local/QA builds.
 */

export type AdPlatformOs = 'ios' | 'android' | 'web';

const TEST_REWARDED_ID = 'demo-rewarded-yandex';
const TEST_INTERSTITIAL_ID = 'demo-interstitial-yandex';

const env = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};

export const ADS_CONFIG = {
  android: {
    rewardedAdUnitId: (env.VITE_YANDEX_REWARDED_ANDROID as string) || TEST_REWARDED_ID,
    interstitialAdUnitId: (env.VITE_YANDEX_INTERSTITIAL_ANDROID as string) || TEST_INTERSTITIAL_ID,
  },
  ios: {
    rewardedAdUnitId: (env.VITE_YANDEX_REWARDED_IOS as string) || TEST_REWARDED_ID,
    interstitialAdUnitId: (env.VITE_YANDEX_INTERSTITIAL_IOS as string) || TEST_INTERSTITIAL_ID,
  },
  appMetricaApiKey: (env.VITE_APPMETRICA_API_KEY as string) || '',
} as const;

export function getActivePlatformOs(): AdPlatformOs {
  if (typeof window !== 'undefined') {
    const capPlatform = (window as any).Capacitor?.getPlatform?.();
    if (capPlatform === 'ios') return 'ios';
    if (capPlatform === 'android') return 'android';
  }
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
  }
  return 'web';
}

export function getRewardedAdUnitId(os: AdPlatformOs = getActivePlatformOs()): string {
  if (os === 'ios') return ADS_CONFIG.ios.rewardedAdUnitId;
  return ADS_CONFIG.android.rewardedAdUnitId;
}

export function getInterstitialAdUnitId(os: AdPlatformOs = getActivePlatformOs()): string {
  if (os === 'ios') return ADS_CONFIG.ios.interstitialAdUnitId;
  return ADS_CONFIG.android.interstitialAdUnitId;
}

export function isUsingTestAdUnits(os: AdPlatformOs = getActivePlatformOs()): boolean {
  const rewarded = getRewardedAdUnitId(os);
  const interstitial = getInterstitialAdUnitId(os);
  return rewarded.startsWith('demo-') || interstitial.startsWith('demo-');
}

import {
  IPlatformService,
  PlatformType,
  UserProfile,
  PurchaseResult,
  TrackingAuthorizationStatus,
} from './types';
import { Preferences } from '@capacitor/preferences';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { getRewardedAdUnitId, getInterstitialAdUnitId } from '../../config/adsConfig';

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
      Plugins?: {
        YandexAds?: {
          preloadRewardedAd?: (options?: { adUnitId?: string }) => Promise<{ loaded: boolean; error?: string }>;
          showRewardedAd?: (options?: { adUnitId?: string }) => Promise<{ rewarded: boolean; error?: string }>;
          isRewardedAdReady?: () => Promise<{ ready: boolean }>;
          preloadInterstitialAd?: (options?: { adUnitId?: string }) => Promise<{ loaded: boolean; error?: string }>;
          showInterstitialAd?: (options?: { adUnitId?: string }) => Promise<{ shown: boolean; error?: string }>;
          isInterstitialAdReady?: () => Promise<{ ready: boolean }>;
          requestTrackingAuthorization?: () => Promise<{ status: TrackingAuthorizationStatus }>;
          setUserConsent?: (options: { consent: boolean }) => Promise<void>;
          [key: string]: any;
        };
        AdMob?: {
          showRewardVideoAd?: (options?: any) => Promise<{ rewarded: boolean }>;
          [key: string]: any;
        };
        Haptics?: {
          impact?: (options: { style: string }) => Promise<void>;
          notification?: (options: { type: string }) => Promise<void>;
          selectionChanged?: () => Promise<void>;
          [key: string]: any;
        };
        Preferences?: {
          get?: (options: { key: string }) => Promise<{ value: string | null }>;
          set?: (options: { key: string; value: string }) => Promise<void>;
          [key: string]: any;
        };
        [key: string]: any;
      };
      [key: string]: any;
    };
  }
}

/** Default Yandex Mobile Ads Rewarded Unit ID (backward-compatible constant; overridden by env in adsConfig) */
export const DEFAULT_YANDEX_REWARDED_AD_UNIT_ID = 'demo-rewarded-yandex';

/**
 * NativePlatform — Mobile Capacitor / Native App Wrapper Platform (Android + iOS).
 * Supports Yandex Mobile Ads (YandexAds plugin for Rewarded + Interstitial + ATT),
 * AdMob fallback, Haptics, and Preferences plugins with safe web fallback.
 */
export class NativePlatform implements IPlatformService {
  public readonly type: PlatformType = 'native';
  public readonly name: PlatformType = 'native';
  public readonly isSupported: boolean = true;
  private user: UserProfile | null = null;
  private rewardedAdUnitId: string = getRewardedAdUnitId();
  private interstitialAdUnitId: string = getInterstitialAdUnitId();

  private get capacitor(): any {
    if (typeof window !== 'undefined' && window.Capacitor) {
      return window.Capacitor;
    }
    return null;
  }

  public async init(): Promise<void> {
    this.user = {
      id: 'native_player',
      name: 'Игрок',
      avatarUrl: undefined,
    };
    this.rewardedAdUnitId = getRewardedAdUnitId();
    this.interstitialAdUnitId = getInterstitialAdUnitId();

    // Warm up Yandex Rewarded & Interstitial Ad caches non-blockingly on startup
    this.preloadRewardedAd().catch(() => {});
    this.preloadInterstitialAd().catch(() => {});
  }

  public async getUser(): Promise<UserProfile | null> {
    return this.user;
  }

  public async preloadRewardedAd(adUnitId?: string): Promise<boolean> {
    if (adUnitId) {
      this.rewardedAdUnitId = adUnitId;
    }
    const yandexAds = this.capacitor?.Plugins?.YandexAds;
    if (!yandexAds || typeof yandexAds.preloadRewardedAd !== 'function') {
      return false;
    }
    try {
      const res = await yandexAds.preloadRewardedAd({ adUnitId: this.rewardedAdUnitId });
      return Boolean(res?.loaded);
    } catch (e) {
      console.warn('[NativePlatform] preloadRewardedAd failed:', e);
      return false;
    }
  }

  public async preloadInterstitialAd(adUnitId?: string): Promise<boolean> {
    if (adUnitId) {
      this.interstitialAdUnitId = adUnitId;
    }
    const yandexAds = this.capacitor?.Plugins?.YandexAds;
    if (!yandexAds || typeof yandexAds.preloadInterstitialAd !== 'function') {
      return false;
    }
    try {
      const res = await yandexAds.preloadInterstitialAd({ adUnitId: this.interstitialAdUnitId });
      return Boolean(res?.loaded);
    } catch (e) {
      console.warn('[NativePlatform] preloadInterstitialAd failed:', e);
      return false;
    }
  }

  public async isInterstitialAdReady(): Promise<boolean> {
    const yandexAds = this.capacitor?.Plugins?.YandexAds;
    if (!yandexAds || typeof yandexAds.isInterstitialAdReady !== 'function') {
      return false;
    }
    try {
      const res = await yandexAds.isInterstitialAdReady();
      return Boolean(res?.ready);
    } catch {
      return false;
    }
  }

  public async showRewardedAd(timeoutMs: number = 10000): Promise<boolean> {
    const cap = this.capacitor;
    const yandexAds = cap?.Plugins?.YandexAds;
    const adMob = cap?.Plugins?.AdMob;

    // 1. Primary stack: Yandex Mobile Ads SDK (YandexAdsPlugin for Android & iOS)
    if (yandexAds && typeof yandexAds.showRewardedAd === 'function') {
      let timer: any;
      try {
        const adPromise = yandexAds.showRewardedAd({ adUnitId: this.rewardedAdUnitId });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Native YandexAds Rewarded Ad timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
        });

        const res = await Promise.race([adPromise, timeoutPromise]);
        return Boolean(res?.rewarded);
      } catch (e) {
        console.warn('[NativePlatform] YandexAds showRewardedAd error or timeout:', e);
        return false;
      } finally {
        clearTimeout(timer);
      }
    }

    // 2. Legacy bridge fallback (AdMob)
    if (adMob && typeof adMob.showRewardVideoAd === 'function') {
      let timer: any;
      try {
        const adPromise = adMob.showRewardVideoAd();
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Native AdMob Rewarded Ad timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
        });

        const res = await Promise.race([adPromise, timeoutPromise]);
        return res?.rewarded ?? true;
      } catch (e) {
        console.warn('[NativePlatform] showRewardedAd error or timeout:', e);
        return false;
      } finally {
        clearTimeout(timer);
      }
    }

    // 3. In Capacitor web browser or when native ad plugin is unavailable, safely resolve true
    return true;
  }

  public async showInterstitialAd(timeoutMs: number = 8000): Promise<boolean> {
    const yandexAds = this.capacitor?.Plugins?.YandexAds;
    if (yandexAds && typeof yandexAds.showInterstitialAd === 'function') {
      let timer: any;
      try {
        const adPromise = yandexAds.showInterstitialAd({ adUnitId: this.interstitialAdUnitId });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Native YandexAds Interstitial Ad timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
        });
        const res = await Promise.race([adPromise, timeoutPromise]);
        return Boolean(res?.shown);
      } catch (e) {
        console.warn('[NativePlatform] YandexAds showInterstitialAd error or timeout:', e);
        return false;
      } finally {
        clearTimeout(timer);
      }
    }
    return false;
  }

  public async requestTrackingAuthorization(): Promise<TrackingAuthorizationStatus> {
    const yandexAds = this.capacitor?.Plugins?.YandexAds;
    if (!yandexAds || typeof yandexAds.requestTrackingAuthorization !== 'function') {
      return 'unavailable';
    }
    try {
      const res = await yandexAds.requestTrackingAuthorization();
      return (res?.status as TrackingAuthorizationStatus) || 'unavailable';
    } catch {
      return 'unavailable';
    }
  }

  public async setUserConsent(consent: boolean): Promise<void> {
    const yandexAds = this.capacitor?.Plugins?.YandexAds;
    if (!yandexAds || typeof yandexAds.setUserConsent !== 'function') {
      return;
    }
    try {
      await yandexAds.setUserConsent({ consent });
    } catch (e) {
      console.warn('[NativePlatform] setUserConsent failed:', e);
    }
  }

  public async saveData(key: string, data: any): Promise<boolean> {
    const strVal = typeof data === 'string' ? data : JSON.stringify(data);
    const prefs = this.capacitor?.Plugins?.Preferences || Preferences;
    if (prefs && typeof prefs.set === 'function') {
      try {
        await prefs.set({ key: `cw_${key}`, value: strVal });
        return true;
      } catch {
        // Fall back to localStorage
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`cw_${key}`, strVal);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public async loadData(key: string): Promise<any> {
    const prefs = this.capacitor?.Plugins?.Preferences || Preferences;
    if (prefs && typeof prefs.get === 'function') {
      try {
        let res = await prefs.get({ key: `cw_${key}` });
        if (res?.value === null || res?.value === undefined) {
          res = await prefs.get({ key });
        }
        if (res?.value !== null && res?.value !== undefined) {
          try {
            return JSON.parse(res.value);
          } catch {
            return res.value;
          }
        }
      } catch {
        // Fall back to localStorage
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        let raw = localStorage.getItem(`cw_${key}`);
        if (raw === null || raw === undefined) {
          raw = localStorage.getItem(key);
        }
        if (raw === null || raw === undefined) return null;
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  public hapticFeedback(type?: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void {
    const haptics = this.capacitor?.Plugins?.Haptics || Haptics;
    if (haptics) {
      try {
        if (type === 'light') {
          haptics.impact?.({ style: ImpactStyle?.Light || 'LIGHT' });
          return;
        } else if (type === 'medium') {
          haptics.impact?.({ style: ImpactStyle?.Medium || 'MEDIUM' });
          return;
        } else if (type === 'heavy') {
          haptics.impact?.({ style: ImpactStyle?.Heavy || 'HEAVY' });
          return;
        } else if (type === 'selection') {
          if (typeof haptics.selectionChanged === 'function') {
            haptics.selectionChanged();
            return;
          } else {
            haptics.impact?.({ style: ImpactStyle?.Light || 'LIGHT' });
            return;
          }
        } else if (type === 'success') {
          haptics.notification?.({ type: NotificationType?.Success || 'SUCCESS' });
          return;
        } else if (type === 'warning') {
          haptics.notification?.({ type: NotificationType?.Warning || 'WARNING' });
          return;
        } else if (type === 'error') {
          haptics.notification?.({ type: NotificationType?.Error || 'ERROR' });
          return;
        }
      } catch {
        // Fall back to navigator.vibrate
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        const ms =
          type === 'light' || type === 'selection'
            ? 15
            : type === 'medium'
            ? 30
            : type === 'heavy'
            ? 60
            : 40;
        navigator.vibrate(ms);
      } catch {
        // Safe no-op
      }
    }
  }

  public async buyItem(itemId: string): Promise<PurchaseResult> {
    return { success: true, itemId };
  }

  public async inviteFriends(): Promise<boolean> {
    return true;
  }

  public async share(text: string, url?: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'CrossWorld',
          text,
          url: url || (typeof window !== 'undefined' ? window.location.href : ''),
        });
        return true;
      } catch {
        return false;
      }
    }
    return true;
  }

  public async addToFavorites(): Promise<boolean> {
    return true;
  }

  public getDeepLinkRoom(): string | null {
    return null;
  }
}

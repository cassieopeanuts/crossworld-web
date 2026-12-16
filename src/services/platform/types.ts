export type PlatformType = 'vk' | 'ok' | 'native' | 'mock' | 'telegram' | 'max' | 'rustore' | 'standalone';

export interface UserProfile {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
}

export interface PurchaseResult {
  success: boolean;
  itemId: string;
  error?: string;
}

export type TrackingAuthorizationStatus =
  | 'authorized'
  | 'denied'
  | 'restricted'
  | 'notDetermined'
  | 'unavailable';

export interface IPlatformService {
  readonly type?: PlatformType;
  readonly name: PlatformType;
  readonly isSupported: boolean;

  /** Initialize SDK */
  init(): Promise<void>;

  /** Preload rewarded video ad into native cache */
  preloadRewardedAd?(adUnitId?: string): Promise<boolean>;

  /** Show rewarded video ad for hint unlock (guarded by timeoutMs) */
  showRewardedAd(timeoutMs?: number): Promise<boolean>;

  /** Preload interstitial video/fullscreen ad into native cache */
  preloadInterstitialAd?(adUnitId?: string): Promise<boolean>;

  /** Check if an interstitial ad is already cached and ready for instant display */
  isInterstitialAdReady?(): Promise<boolean>;

  /** Request Apple App Tracking Transparency authorization (iOS 14.5+) */
  requestTrackingAuthorization?(): Promise<TrackingAuthorizationStatus>;

  /** Pass GDPR/ATT user consent to underlying ad SDK */
  setUserConsent?(consent: boolean): Promise<void>;

  /** Save persistent key-value in platform cloud storage or local storage */
  saveData(key: string, data: any): Promise<boolean>;

  /** Load persistent key-value from platform storage */
  loadData(key: string): Promise<any>;

  /** Retrieve authenticated player profile (or null if guest/offline) */
  getUser(): Promise<UserProfile | null>;

  /** Show interstitial video/banner ad */
  showInterstitialAd(): Promise<boolean>;

  /** Purchase item via platform currency (VK Voices / OK OKi / Stars / RUB) */
  buyItem(itemId: string): Promise<PurchaseResult>;

  /** Open native platform friend invite dialog with optional target co-op room and custom message */
  inviteFriends(roomId?: string, customText?: string): Promise<boolean>;

  /** Share score or game post to user wall / feed */
  share(text: string, url?: string): Promise<boolean>;

  /** Trigger tactile haptic feedback pulse */
  hapticFeedback?(type?: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void;

  /** Enable platform closing confirmation dialog (e.g. Telegram TMA swipe protection) */
  enableClosingConfirmation?(): void;

  /** Show banner ad (e.g. VKWebAppShowBannerAd) with optional position */
  showBannerAd?(location?: 'top' | 'bottom'): Promise<boolean>;

  /** Hide active banner ad (e.g. VKWebAppHideBannerAd) */
  hideBannerAd?(): Promise<boolean>;

  /** Add game to user favorites / bookmarks */
  addToFavorites?(): Promise<boolean>;

  /** Extract target co-op room from deep link parameters if available */
  getDeepLinkRoom?(): string | null;
}

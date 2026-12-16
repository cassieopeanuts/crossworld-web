/**
 * Unified CrossWorld Platform Bridge Interface.
 * Standardizes lifecycle, haptics, and advertising capabilities across
 * Telegram Mini Apps, VK Games Bridge, and standalone web fallbacks.
 */

export interface PlatformBridge {
  /** Initialize platform SDK and bindings */
  init(): Promise<void>;

  /** Enable platform closing confirmation dialog (e.g. Telegram TMA swipe protection) */
  enableClosingConfirmation?(): void;

  /** Trigger tactile haptic feedback pulse */
  hapticFeedback?(type: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void;

  /** Show banner ad (e.g. VKWebAppShowBannerAd) with optional position */
  showBannerAd?(location?: 'top' | 'bottom'): Promise<boolean>;

  /** Hide active banner ad (e.g. VKWebAppHideBannerAd) */
  hideBannerAd?(): Promise<boolean>;

  /** Show rewarded video ad */
  showRewardedAd?(): Promise<boolean>;
}

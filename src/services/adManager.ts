/**
 * src/services/adManager.ts
 *
 * Central Rewarded-Video-Only Ad Orchestrator for CrossWorld (Yandex Mobile Ads).
 * Zero interstitials, zero banners, zero IAP — voluntary Rewarded Videos only:
 *  - Audio is automatically suspended during fullscreen video ads and cleanly restored afterward
 *    without modifying the user's persisted `audioMuted` setting.
 *  - Tracks whether a non-reward outcome was a technical SDK error vs user closing the video early,
 *    so "pity" fallback grants never fire when a player skips an ad.
 */

import { platform } from './platform';
import { storageService } from './storageService';
import { sounds } from '../utils/sound';
import { biomeAudio } from '../world/biomeAudio';
import { getRewardedAdUnitId } from '../config/adsConfig';

export type RewardedPlacement =
  | 'hint_refill'
  | 'instant_letter'
  | 'energy_refill'
  | 'page_bonus_3x'
  | 'daily_gift_2x'
  | 'quest_chest_2x'
  | 'supply_crate'
  | 'daily_word_letter'
  | 'streak_restore'
  | 'biome_guest_pass';

export const AD_POLICY = {
  /** Timeout guarding against hanging SDK promises */
  REWARDED_TIMEOUT_MS: 12_000,
} as const;

export interface RewardedAdResult {
  rewarded: boolean;
  placement: RewardedPlacement;
  /** True only when SDK failed / threw (not when user dismissed the video early) */
  error?: boolean;
}

class AdManager {
  private adInFlight = false;
  private attAttemptedThisSession = false;

  public isBusy(): boolean {
    return this.adInFlight;
  }

  /**
   * Pause all Web Audio (SFX, Terraria BGM, Biome Audio) cleanly during fullscreen ad playback
   * without touching the player's saved `audioMuted` preference.
   */
  public async withAudioPaused<T>(fn: () => Promise<T>): Promise<T> {
    const userMuted = storageService.getAudioMuted();
    const wasBiomeRunning = biomeAudio.isRunning();

    try {
      sounds.handleVisibilityChange(true);
      if (wasBiomeRunning) {
        biomeAudio.setMuted(true);
      }
    } catch {}

    try {
      return await fn();
    } finally {
      try {
        sounds.handleVisibilityChange(false);
        if (!userMuted && wasBiomeRunning) {
          biomeAudio.setMuted(false);
        }
      } catch {}
    }
  }

  /**
   * Show an optional Yandex Rewarded Video ad for a specific placement.
   */
  public async showRewarded(
    placement: RewardedPlacement,
    customShow?: () => Promise<boolean>
  ): Promise<RewardedAdResult> {
    if (this.adInFlight) {
      return { rewarded: false, placement, error: false };
    }
    this.adInFlight = true;

    try {
      const rewarded = await this.withAudioPaused(async () => {
        if (customShow) {
          return Boolean(await customShow());
        }
        return Boolean(await platform.showRewardedAd(AD_POLICY.REWARDED_TIMEOUT_MS));
      });

      if (rewarded) {
        const eng = storageService.getEngagement();
        storageService.setEngagement({
          ...eng,
          lastRewardedAtMs: Date.now(),
          totalRewardedAds: (eng.totalRewardedAds || 0) + 1,
        });
      }

      // Warm up the next rewarded ad cleanly in background
      platform.preloadRewardedAd?.(getRewardedAdUnitId()).catch(() => {});

      return { rewarded, placement, error: false };
    } catch (err) {
      console.warn(`[adManager] showRewarded(${placement}) failed:`, err);
      return { rewarded: false, placement, error: true };
    } finally {
      this.adInFlight = false;
    }
  }

  /**
   * Request Apple App Tracking Transparency (ATT) once after onboarding on iOS
   * and pass consent preference to Yandex Mobile Ads SDK.
   */
  public async requestATTIfNeeded(): Promise<void> {
    if (this.attAttemptedThisSession) return;
    this.attAttemptedThisSession = true;

    const eng = storageService.getEngagement();
    if (eng.attRequested) return;

    try {
      const status = await platform.requestTrackingAuthorization?.();
      if (status && status !== 'unavailable') {
        await platform.setUserConsent?.(status === 'authorized');
        storageService.setEngagement({
          ...storageService.getEngagement(),
          attRequested: true,
        });
      }
    } catch (err) {
      console.warn('[adManager] requestATTIfNeeded failed:', err);
    }
  }
}

export const adManager = new AdManager();

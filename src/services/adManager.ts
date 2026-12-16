/**
 * src/services/adManager.ts
 *
 * Central Video Ad Orchestrator for CrossWorld.
 * Balances high ARPDAU with zero player frustration ("Cozy & Respectful Monetization"):
 *  - Audio is automatically suspended during fullscreen video ads and cleanly restored afterward
 *    without modifying the user's persisted `audioMuted` setting.
 *  - Interstitials never interrupt mid-word typing, never show to brand-new players
 *    during their first 2 pages, respect a 3-minute cooldown, a 6/day cap, and a 5-minute
 *    "Rewarded Shield" after watching any optional Rewarded Video.
 *  - Never displays a loading spinner for interstitials: skips instantly if not pre-cached.
 */

import { platform } from './platform';
import { storageService } from './storageService';
import { dayKey } from '../progression/hintService';
import { sounds } from '../utils/sound';
import { biomeAudio } from '../world/biomeAudio';
import { getRewardedAdUnitId, getInterstitialAdUnitId } from '../config/adsConfig';

export type RewardedPlacement =
  | 'hint_refill'
  | 'instant_letter'
  | 'page_bonus_3x'
  | 'daily_gift_2x'
  | 'quest_chest_2x'
  | 'supply_crate'
  | 'daily_word_letter'
  | 'streak_restore'
  | 'biome_guest_pass';

export type InterstitialTrigger = 'page_complete_continue' | 'region_exit';

export const AD_POLICY = {
  /** New players experience zero forced ads during their first 2 completed pages */
  NEW_PLAYER_GRACE_PAGES: 2,
  /** Show interstitial only on every Nth completed page when not shielded */
  PAGES_BETWEEN_INTERSTITIALS: 2,
  /** Minimum 3 minutes between interstitial impressions */
  MIN_INTERSTITIAL_INTERVAL_MS: 180_000,
  /** 5-minute interstitial immunity after voluntarily watching any Rewarded Video */
  REWARDED_SHIELD_MS: 300_000,
  /** Hard daily cap on interstitial ads to protect long-term D7/D30 retention */
  INTERSTITIAL_DAILY_CAP: 6,
  /** Timeouts guarding against hanging SDK promises */
  REWARDED_TIMEOUT_MS: 12_000,
  INTERSTITIAL_TIMEOUT_MS: 8_000,
} as const;

export interface InterstitialPolicyInput {
  pagesCompleted: number;
  interstitialDay: string;
  interstitialsToday: number;
  lastInterstitialAtMs: number;
  lastRewardedAtMs: number;
}

export interface InterstitialPolicyDecision {
  allowed: boolean;
  reason:
    | 'ok'
    | 'grace_period'
    | 'page_cadence'
    | 'daily_cap'
    | 'cooldown'
    | 'rewarded_shield';
}

/**
 * Pure, deterministic evaluator for whether a respectful interstitial may be shown right now.
 */
export function canShowInterstitial(
  input: InterstitialPolicyInput,
  nowMs: number = Date.now(),
  today: string = dayKey()
): InterstitialPolicyDecision {
  if (input.pagesCompleted <= AD_POLICY.NEW_PLAYER_GRACE_PAGES) {
    return { allowed: false, reason: 'grace_period' };
  }

  // Trigger on cadence after grace period (e.g. pages 4, 6, 8...)
  const postGraceIndex = input.pagesCompleted - AD_POLICY.NEW_PLAYER_GRACE_PAGES;
  if (postGraceIndex % AD_POLICY.PAGES_BETWEEN_INTERSTITIALS !== 0) {
    return { allowed: false, reason: 'page_cadence' };
  }

  const todayCount = input.interstitialDay === today ? input.interstitialsToday : 0;
  if (todayCount >= AD_POLICY.INTERSTITIAL_DAILY_CAP) {
    return { allowed: false, reason: 'daily_cap' };
  }

  if (
    input.lastRewardedAtMs > 0 &&
    nowMs - input.lastRewardedAtMs < AD_POLICY.REWARDED_SHIELD_MS
  ) {
    return { allowed: false, reason: 'rewarded_shield' };
  }

  if (
    input.lastInterstitialAtMs > 0 &&
    nowMs - input.lastInterstitialAtMs < AD_POLICY.MIN_INTERSTITIAL_INTERVAL_MS
  ) {
    return { allowed: false, reason: 'cooldown' };
  }

  return { allowed: true, reason: 'ok' };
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
   * Show an optional Rewarded Video ad for a specific placement.
   * Automatically grants a 5-minute Rewarded Shield against interstitials upon completion.
   */
  public async showRewarded(
    placement: RewardedPlacement,
    customShow?: () => Promise<boolean>
  ): Promise<{ rewarded: boolean; placement: RewardedPlacement }> {
    if (this.adInFlight) {
      return { rewarded: false, placement };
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

      return { rewarded, placement };
    } catch (err) {
      console.warn(`[adManager] showRewarded(${placement}) failed:`, err);
      return { rewarded: false, placement };
    } finally {
      this.adInFlight = false;
    }
  }

  /**
   * Evaluate interstitial policy and show a pre-cached interstitial ONLY if allowed AND ready.
   * Never blocks or shows spinners when no ad is cached.
   */
  public async maybeShowInterstitial(
    _trigger: InterstitialTrigger,
    pagesCompleted: number,
    nowMs: number = Date.now()
  ): Promise<boolean> {
    if (this.adInFlight) return false;

    const today = dayKey(new Date(nowMs));
    const eng = storageService.getEngagement();
    const decision = canShowInterstitial(
      {
        pagesCompleted,
        interstitialDay: eng.interstitialDay,
        interstitialsToday: eng.interstitialsToday,
        lastInterstitialAtMs: eng.lastInterstitialAtMs,
        lastRewardedAtMs: eng.lastRewardedAtMs,
      },
      nowMs,
      today
    );

    if (!decision.allowed) {
      return false;
    }

    // Only show on platforms with real pre-cached native interstitial capability
    if (typeof platform.isInterstitialAdReady === 'function') {
      const ready = await platform.isInterstitialAdReady().catch(() => false);
      if (!ready) {
        platform.preloadInterstitialAd?.(getInterstitialAdUnitId()).catch(() => {});
        return false;
      }
    } else if (platform.name === 'mock' || platform.name === 'standalone') {
      return false;
    }

    this.adInFlight = true;
    try {
      const shown = await this.withAudioPaused(async () => {
        return Boolean(await platform.showInterstitialAd());
      });

      if (shown) {
        const latest = storageService.getEngagement();
        const prevCount = latest.interstitialDay === today ? latest.interstitialsToday : 0;
        storageService.setEngagement({
          ...latest,
          interstitialDay: today,
          interstitialsToday: prevCount + 1,
          lastInterstitialAtMs: nowMs,
        });
      }

      platform.preloadInterstitialAd?.(getInterstitialAdUnitId()).catch(() => {});
      return shown;
    } catch (err) {
      console.warn('[adManager] maybeShowInterstitial failed:', err);
      return false;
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

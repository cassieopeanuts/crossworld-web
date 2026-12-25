/**
 * src/progression/hintService.ts
 *
 * Cozy hint economy ("Лупы картографа" 🔍).
 *
 * Design rules (see redesign_plan.md §3):
 *  - Ads REFILL the wallet; they never gate a single hint tap.
 *  - Lenses are earned by playing (jar), daily gift, region completion, and rewarded ads.
 *  - Stronger hint types unlock with the explorer rank (total solved words).
 *  - No timers, no FOMO, a soft daily ad cap, and a pity grant when an ad fails.
 *
 * The file is split into PURE functions (easy to test, no I/O) and a tiny stateful
 * facade (`hintService`) that persists via storageService and notifies subscribers.
 */

import { storageService, HintWalletState, DEFAULT_HINT_WALLET } from '../services/storageService';
import { isHintUnlockedAtLevel, daysBetween } from './journey';

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------

export const HINT_ECONOMY = {
  /** Solved words needed to fill the jar and earn +1 lens (rebalanced for Rewarded Video) */
  JAR_SIZE: 15,
  DAILY_GIFT: 1,
  REGION_COMPLETE_BONUS: 3,
  AD_REWARD: 2,
  /** Soft daily cap for rewarded video hint refills */
  AD_DAILY_CAP: 12,
  /** Max "on the house" grants per day when an ad technically fails (never on manual skip) */
  PITY_DAILY_CAP: 1,
  PITY_REWARD: 1,
} as const;

export type HintType = 'letter' | 'check' | 'word';

export interface HintTypeDef {
  type: HintType;
  title: string;
  description: string;
  cost: number;
  /** Total solved words required (explorer rank threshold) */
  unlockAt: number;
}

export const HINT_TYPES: HintTypeDef[] = [
  {
    type: 'letter',
    title: 'Открыть букву',
    description: 'Покажет букву в клетке под курсором',
    cost: 1,
    unlockAt: 0,
  },
  {
    type: 'check',
    title: 'Проверить слово',
    description: 'Уберёт неверные буквы — бесплатно',
    cost: 0,
    unlockAt: 15,
  },
  {
    type: 'word',
    title: 'Открыть слово',
    description: 'Покажет слово целиком',
    cost: 3,
    unlockAt: 60,
  },
];

export interface ExplorerRank {
  id: string;
  title: string;
  minWords: number;
}

export const EXPLORER_RANKS: ExplorerRank[] = [
  { id: 'novice', title: 'Новичок', minWords: 0 },
  { id: 'wanderer', title: 'Путник', minWords: 15 },
  { id: 'explorer', title: 'Исследователь', minWords: 35 },
  { id: 'cartographer', title: 'Картограф', minWords: 60 },
  { id: 'navigator', title: 'Мореплаватель', minWords: 120 },
  { id: 'legend', title: 'Легенда', minWords: 250 },
];

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Local calendar day key, e.g. "2026-10-11" (local time, not UTC — gifts follow the player's day). */
export function dayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRank(totalSolved: number): ExplorerRank {
  let rank = EXPLORER_RANKS[0];
  for (const r of EXPLORER_RANKS) {
    if (totalSolved >= r.minWords) rank = r;
  }
  return rank;
}

export function getNextRank(totalSolved: number): ExplorerRank | null {
  return EXPLORER_RANKS.find((r) => r.minWords > totalSolved) || null;
}

export function getRankForThreshold(minWords: number): ExplorerRank {
  return getRank(minWords);
}

/**
 * Hint unlock check. When `level` is given (the live game), the guild-level ladder is used
 * (see journey.HINT_UNLOCK_LEVELS); otherwise the legacy word-count thresholds apply.
 */
export function isHintUnlocked(type: HintType, totalSolved: number, level?: number): boolean {
  if (typeof level === 'number') return isHintUnlockedAtLevel(type, level);
  const def = HINT_TYPES.find((h) => h.type === type);
  return !!def && totalSolved >= def.unlockAt;
}

export function getHintDef(type: HintType): HintTypeDef {
  const def = HINT_TYPES.find((h) => h.type === type);
  if (!def) throw new Error(`Unknown hint type: ${type}`);
  return def;
}

/** Roll per-day counters over when the day changes. */
export function rollDay(wallet: HintWalletState, today: string): HintWalletState {
  if (wallet.adsDay === today) return wallet;
  return { ...wallet, adsDay: today, adsToday: 0, pityToday: 0 };
}

export function canAfford(wallet: HintWalletState, type: HintType): boolean {
  return wallet.balance >= getHintDef(type).cost;
}

export function spend(wallet: HintWalletState, type: HintType): HintWalletState | null {
  const cost = getHintDef(type).cost;
  if (wallet.balance < cost) return null;
  return { ...wallet, balance: wallet.balance - cost };
}

export function grant(wallet: HintWalletState, amount: number): HintWalletState {
  return { ...wallet, balance: wallet.balance + Math.max(0, Math.floor(amount)) };
}

/** A word was solved: fill the jar; returns lenses earned (0 or 1). */
export function applyWordSolved(wallet: HintWalletState): { wallet: HintWalletState; earned: number } {
  const jar = wallet.jar + 1;
  if (jar >= HINT_ECONOMY.JAR_SIZE) {
    return { wallet: { ...wallet, jar: 0, balance: wallet.balance + 1 }, earned: 1 };
  }
  return { wallet: { ...wallet, jar }, earned: 0 };
}

/** Max days of daily gifts the pigeon keeps for an absent player. */
export const COMEBACK_MAX_DAYS = 2;

export function applyDailyGift(
  wallet: HintWalletState,
  today: string
): { wallet: HintWalletState; granted: number; daysAccumulated: number } {
  if (wallet.dailyGiftDay === today) return { wallet, granted: 0, daysAccumulated: 0 };
  const missedDays = wallet.dailyGiftDay ? daysBetween(wallet.dailyGiftDay, today) : 1;
  const days = Math.min(COMEBACK_MAX_DAYS, Math.max(1, missedDays));
  const granted = HINT_ECONOMY.DAILY_GIFT * days;
  return {
    wallet: { ...wallet, dailyGiftDay: today, balance: wallet.balance + granted },
    granted,
    daysAccumulated: days,
  };
}

export function adsLeftToday(wallet: HintWalletState, today: string): number {
  const w = rollDay(wallet, today);
  return Math.max(0, HINT_ECONOMY.AD_DAILY_CAP - w.adsToday);
}

export function applyAdReward(wallet: HintWalletState, today: string): { wallet: HintWalletState; granted: number } {
  const w = rollDay(wallet, today);
  if (w.adsToday >= HINT_ECONOMY.AD_DAILY_CAP) return { wallet: w, granted: 0 };
  return {
    wallet: { ...w, adsToday: w.adsToday + 1, balance: w.balance + HINT_ECONOMY.AD_REWARD },
    granted: HINT_ECONOMY.AD_REWARD,
  };
}

export function applyPity(wallet: HintWalletState, today: string): { wallet: HintWalletState; granted: number } {
  const w = rollDay(wallet, today);
  if (w.pityToday >= HINT_ECONOMY.PITY_DAILY_CAP) return { wallet: w, granted: 0 };
  return {
    wallet: { ...w, pityToday: w.pityToday + 1, balance: w.balance + HINT_ECONOMY.PITY_REWARD },
    granted: HINT_ECONOMY.PITY_REWARD,
  };
}

// ---------------------------------------------------------------------------
// Stateful facade (persists through storageService, notifies UI)
// ---------------------------------------------------------------------------

export type HintGrantSource =
  | 'jar'
  | 'daily'
  | 'region'
  | 'ad'
  | 'pity'
  | 'level'
  | 'page'
  | 'quest'
  | 'daily_word'
  | 'crate'
  | 'streak'
  | 'combo'
  | 'ad_bonus';

export interface HintEvent {
  wallet: HintWalletState;
  /** Present when lenses were granted */
  granted?: { amount: number; source: HintGrantSource };
}

type Listener = (e: HintEvent) => void;

export type AdOutcome =
  | { status: 'rewarded'; granted: number }
  | { status: 'pity'; granted: number }
  | { status: 'capped' }
  | { status: 'failed' };

class HintService {
  private listeners = new Set<Listener>();
  private adInFlight = false;

  getWallet(): HintWalletState {
    return rollDay(storageService.getHintWallet(), dayKey());
  }

  getTotalSolved(): number {
    return storageService.getTotalSolvedCount();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private commit(wallet: HintWalletState, granted?: HintEvent['granted']): HintWalletState {
    const saved = storageService.setHintWallet(wallet);
    const event: HintEvent = { wallet: saved, granted };
    this.listeners.forEach((l) => {
      try {
        l(event);
      } catch (err) {
        console.warn('[hintService] listener failed', err);
      }
    });
    return saved;
  }

  /** Spend lenses for a hint. Returns false if locked or unaffordable. */
  trySpend(type: HintType): boolean {
    if (!isHintUnlocked(type, this.getTotalSolved(), storageService.getProgression().level)) return false;
    const next = spend(this.getWallet(), type);
    if (!next) return false;
    this.commit(next);
    return true;
  }

  /** Refund a hint (e.g. nothing to reveal after spending). */
  refund(type: HintType): void {
    this.commit(grant(this.getWallet(), getHintDef(type).cost));
  }

  onWordSolved(): number {
    const { wallet, earned } = applyWordSolved(this.getWallet());
    this.commit(wallet, earned > 0 ? { amount: earned, source: 'jar' } : undefined);
    return earned;
  }

  onRegionCompleted(): number {
    const amount = HINT_ECONOMY.REGION_COMPLETE_BONUS;
    this.commit(grant(this.getWallet(), amount), { amount, source: 'region' });
    return amount;
  }

  onLevelUp(earnedLenses: number): number {
    if (earnedLenses > 0) {
      this.commit(grant(this.getWallet(), earnedLenses), { amount: earnedLenses, source: 'level' });
    }
    return earnedLenses;
  }

  onPageCompleted(amount: number = 1): number {
    if (amount > 0) {
      this.commit(grant(this.getWallet(), amount), { amount, source: 'page' });
    }
    return amount;
  }

  /** Grant bonus lenses from retention loops (daily quests, streaks, crates, 2x/3x ad rewards). */
  grantBonus(amount: number, source: HintGrantSource): number {
    const safe = Math.max(0, Math.floor(amount));
    if (safe > 0) {
      this.commit(grant(this.getWallet(), safe), { amount: safe, source });
    }
    return safe;
  }

  /** Claim the daily gift once per local day. Returns lenses granted (0 if already claimed) and days accumulated. */
  claimDailyGiftIfAvailable(): { granted: number; daysAccumulated: number } {
    const { wallet, granted, daysAccumulated } = applyDailyGift(this.getWallet(), dayKey());
    if (granted > 0) this.commit(wallet, { amount: granted, source: 'daily' });
    return { granted, daysAccumulated };
  }

  adsLeftToday(): number {
    return adsLeftToday(this.getWallet(), dayKey());
  }

  /**
   * Show a rewarded ad and grant lenses.
   * `showAd` returns true if watched to completion, false if skipped early, or throws on SDK error.
   * A small pity grant (+1, max 1/day) is given ONLY on technical failure, never on manual dismiss.
   */
  async watchAdForHints(
    showAd: () => Promise<boolean>,
    options?: { allowPityOnFalse?: boolean }
  ): Promise<AdOutcome> {
    if (this.adInFlight) return { status: 'failed' };
    const today = dayKey();
    if (adsLeftToday(this.getWallet(), today) <= 0) return { status: 'capped' };

    this.adInFlight = true;
    let rewarded = false;
    let technicalError = false;
    try {
      rewarded = await showAd();
    } catch (err) {
      console.warn('[hintService] rewarded ad failed', err);
      rewarded = false;
      technicalError = true;
    } finally {
      this.adInFlight = false;
    }

    if (rewarded) {
      const { wallet, granted } = applyAdReward(this.getWallet(), today);
      this.commit(wallet, { amount: granted, source: 'ad' });
      return { status: 'rewarded', granted };
    }

    if (technicalError || options?.allowPityOnFalse) {
      const { wallet, granted } = applyPity(this.getWallet(), today);
      if (granted > 0) {
        this.commit(wallet, { amount: granted, source: 'pity' });
        return { status: 'pity', granted };
      }
    }
    return { status: 'failed' };
  }
}

export const hintService = new HintService();

/** Convenience export used by App/map for the daily gift toast. */
export function claimDailyGiftIfAvailable(): { granted: number; daysAccumulated: number } {
  return hintService.claimDailyGiftIfAvailable();
}

export { DEFAULT_HINT_WALLET };

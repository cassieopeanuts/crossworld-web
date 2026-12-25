/**
 * src/progression/engagementService.ts
 *
 * Habit-forming & retention engine for CrossWorld:
 *  1. Daily Quests (3 per day + Grand Chest with optional 2x rewarded video)
 *  2. Playable Word of the Day + 7-day Streak & 1-time Video Streak Restore
 *  3. Daily Supply Crate (1 free + 2 rewarded video openings per day)
 *  4. In-session Flow Combo multipliers & 5-streak Spark Lenses
 *  5. Early Biome Guest Pass (unlock any locked region for today via rewarded video)
 */

import { storageService } from '../services/storageService';
import { dayKey, hintService } from './hintService';
import { progressionService } from './progressionService';
import { getWordOfTheDay, hashDateString, DailyWord } from './dailyQuestService';
import { daysBetween } from './journey';
import {
  DailyQuestId,
  DailyQuestProgress,
  DEFAULT_DAILY_QUESTS,
  EngagementState,
} from './engagementTypes';

export interface DailyQuestDef {
  id: DailyQuestId;
  title: string;
  description: string;
  target: number;
  lenses: number;
  xp: number;
}

export const DAILY_QUESTS: DailyQuestDef[] = [
  {
    id: 'solve_3',
    title: 'Разминка ума',
    description: 'Решите 3 слова за день',
    target: 3,
    lenses: 0,
    xp: 80,
  },
  {
    id: 'clean_3',
    title: 'Чистое перо',
    description: 'Решите 3 слова без подсказок',
    target: 3,
    lenses: 0,
    xp: 100,
  },
  {
    id: 'solve_10',
    title: 'Страница дневника',
    description: 'Решите 10 слов за день',
    target: 10,
    lenses: 0,
    xp: 180,
  },
];

export const GRAND_CHEST_REWARD = {
  lenses: 1,
  xp: 250,
} as const;

export const CRATE_DAILY_CAP = 3;

export interface CrateReward {
  lenses: number;
  xp: number;
  label: string;
}

const CRATE_REWARD_TABLE: CrateReward[] = [
  { lenses: 1, xp: 70, label: 'Мешочек картографа' },
  { lenses: 2, xp: 90, label: 'Латунный футляр Гильдии' },
  { lenses: 1, xp: 120, label: 'Путевые заметки мастера' },
  { lenses: 2, xp: 150, label: 'Золотой тайник Атласа' },
];

export interface ComboBonus {
  combo: number;
  multiplier: number;
  label: string | null;
  sparkLenses: number;
  sparkXP: number;
}

/**
 * Pure helper: computes bonus XP multiplier and 5-streak Spark reward for an active clean combo.
 */
export function getComboBonus(combo: number): ComboBonus {
  const safe = Math.max(0, Math.floor(combo));
  const isSpark = safe > 0 && safe % 5 === 0;
  // Combos reward extra XP (hints stay tied to progression milestones & Rewarded Video)
  const sparkLenses = 0;
  const sparkXP = isSpark ? 60 : 0;

  if (safe >= 7) {
    return { combo: safe, multiplier: 1.5, label: 'Озарение ×1.5', sparkLenses, sparkXP };
  }
  if (safe >= 4) {
    return { combo: safe, multiplier: 1.3, label: 'Поток ×1.3', sparkLenses, sparkXP };
  }
  if (safe >= 2) {
    return { combo: safe, multiplier: 1.15, label: 'Искра ×1.15', sparkLenses, sparkXP };
  }
  return { combo: safe, multiplier: 1.0, label: null, sparkLenses: 0, sparkXP: 0 };
}

/**
 * Pure helper: formats YYYY-MM-DD for the calendar day immediately preceding `dateStr`.
 */
export function previousDayKey(dateStr: string): string {
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7)) - 1;
  const d = Number(dateStr.slice(8, 10));
  const dt = new Date(Date.UTC(y, m, d - 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Pure helper: rolls daily counters, guest passes, and streak continuity forward to `today`.
 */
export function rollEngagementDay(state: EngagementState, today: string): EngagementState {
  let next: EngagementState = {
    ...state,
    quests: { ...state.quests, claimedIds: [...state.quests.claimedIds] },
    dailyWordRevealedIndices: [...state.dailyWordRevealedIndices],
    guestPassRegions: [...state.guestPassRegions],
  };

  if (next.guestPassDay !== today) {
    next.guestPassDay = today;
    next.guestPassRegions = [];
  }

  if (next.day !== today) {
    next.day = today;
    next.quests = { ...DEFAULT_DAILY_QUESTS, claimedIds: [] };
    next.cratesOpenedToday = 0;
    next.dailyWordRevealedIndices = [];

    if (next.lastStreakDay) {
      const gap = daysBetween(next.lastStreakDay, today);
      if (gap === 2 && next.dailyStreakDays >= 2) {
        next.restorableStreakDays = next.dailyStreakDays;
        next.dailyStreakDays = 0;
      } else if (gap > 2) {
        next.restorableStreakDays = 0;
        next.dailyStreakDays = 0;
      }
    }
  }

  return next;
}

export function getQuestValue(id: DailyQuestId, quests: DailyQuestProgress): number {
  if (id === 'clean_3') return quests.cleanSolved;
  return quests.wordsSolved;
}

export function isQuestCompleted(id: DailyQuestId, quests: DailyQuestProgress): boolean {
  const def = DAILY_QUESTS.find((q) => q.id === id);
  if (!def) return false;
  return getQuestValue(id, quests) >= def.target;
}

export function isGrandChestReady(quests: DailyQuestProgress): boolean {
  return (
    !quests.grandChestClaimed &&
    DAILY_QUESTS.every((q) => isQuestCompleted(q.id, quests))
  );
}

export function normalizeCyrillicWord(raw: string): string {
  return raw.trim().toUpperCase().replace(/Ё/g, 'Е');
}

export function getDailyWordEntry(today: string = dayKey()): DailyWord {
  const raw = getWordOfTheDay(today);
  return {
    ...raw,
    answer: normalizeCyrillicWord(raw.answer),
  };
}

export function getCrateRewardForSlot(today: string, slotIndex: number): CrateReward {
  const seed = hashDateString(today) + Math.max(0, Math.floor(slotIndex)) * 7;
  return CRATE_REWARD_TABLE[seed % CRATE_REWARD_TABLE.length];
}

export function countPendingBadges(state: EngagementState, today: string): number {
  const s = rollEngagementDay(state, today);
  let count = 0;

  for (const q of DAILY_QUESTS) {
    if (isQuestCompleted(q.id, s.quests) && !s.quests.claimedIds.includes(q.id)) {
      count++;
    }
  }
  if (isGrandChestReady(s.quests)) {
    count++;
  }
  if (s.dailyWordSolvedDay !== today) {
    count++;
  }
  if (s.cratesOpenedToday < CRATE_DAILY_CAP) {
    count++;
  }
  return count;
}

export interface WordSolveEngagementResult {
  combo: number;
  comboLabel: string | null;
  bonusXP: number;
  sparkLenses: number;
  newlyCompletedQuests: DailyQuestDef[];
}

export interface DailyWordSolveResult {
  correct: boolean;
  alreadySolved?: boolean;
  lensesAwarded: number;
  xpAwarded: number;
  newStreakDays: number;
  isSevenDayMilestone: boolean;
}

type EngagementListener = (state: EngagementState) => void;

class EngagementService {
  private listeners = new Set<EngagementListener>();

  getState(today: string = dayKey()): EngagementState {
    const raw = storageService.getEngagement();
    const rolled = rollEngagementDay(raw, today);
    if (
      rolled.day !== raw.day ||
      rolled.guestPassDay !== raw.guestPassDay ||
      rolled.dailyStreakDays !== raw.dailyStreakDays ||
      rolled.restorableStreakDays !== raw.restorableStreakDays
    ) {
      return storageService.setEngagement(rolled);
    }
    return rolled;
  }

  subscribe(listener: EngagementListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private commit(next: EngagementState): EngagementState {
    const saved = storageService.setEngagement(next);
    this.listeners.forEach((fn) => {
      try {
        fn(saved);
      } catch (err) {
        console.warn('[engagementService] listener error:', err);
      }
    });
    return saved;
  }

  getPendingBadgeCount(today: string = dayKey()): number {
    return countPendingBadges(this.getState(today), today);
  }

  hasGuestPass(regionId: string, today: string = dayKey()): boolean {
    const s = this.getState(today);
    return s.guestPassDay === today && s.guestPassRegions.includes(regionId);
  }

  grantGuestPass(regionId: string, today: string = dayKey()): EngagementState {
    const s = this.getState(today);
    if (!s.guestPassRegions.includes(regionId)) {
      return this.commit({
        ...s,
        guestPassDay: today,
        guestPassRegions: [...s.guestPassRegions, regionId],
      });
    }
    return s;
  }

  /**
   * Called once whenever a word in a region crossword is solved.
   * Updates daily quests, flow combo streak, bonus combo XP, and 5-streak spark lenses.
   */
  onWordSolved(
    wordLength: number,
    isClean: boolean,
    today: string = dayKey()
  ): WordSolveEngagementResult {
    const s = this.getState(today);
    const prevQuests = s.quests;

    const nextWords = prevQuests.wordsSolved + 1;
    const nextClean = prevQuests.cleanSolved + (isClean ? 1 : 0);
    const nextQuests: DailyQuestProgress = {
      ...prevQuests,
      wordsSolved: nextWords,
      cleanSolved: nextClean,
    };

    const newlyCompletedQuests = DAILY_QUESTS.filter(
      (q) => !isQuestCompleted(q.id, prevQuests) && isQuestCompleted(q.id, nextQuests)
    );

    const nextCombo = isClean ? s.currentCombo + 1 : 0;
    const nextBestCombo = Math.max(s.bestCombo, nextCombo);
    const bonus = getComboBonus(nextCombo);

    const baseWordXP = Math.max(1, Math.floor(wordLength)) * 10 * (isClean ? 1.2 : 1.0);
    const extraComboXP =
      bonus.multiplier > 1 ? Math.round(baseWordXP * (bonus.multiplier - 1)) : 0;
    const totalBonusXP = extraComboXP + bonus.sparkXP;

    this.commit({
      ...s,
      quests: nextQuests,
      currentCombo: nextCombo,
      bestCombo: nextBestCombo,
    });

    if (totalBonusXP > 0) {
      progressionService.grantBonusXP(totalBonusXP);
    }
    if (bonus.sparkLenses > 0) {
      hintService.grantBonus(bonus.sparkLenses, 'combo');
    }

    return {
      combo: nextCombo,
      comboLabel: bonus.label,
      bonusXP: totalBonusXP,
      sparkLenses: bonus.sparkLenses,
      newlyCompletedQuests,
    };
  }

  resetSessionCombo(today: string = dayKey()): void {
    const s = this.getState(today);
    if (s.currentCombo !== 0) {
      this.commit({ ...s, currentCombo: 0 });
    }
  }

  claimQuest(id: DailyQuestId, today: string = dayKey()): { lenses: number; xp: number } | null {
    const s = this.getState(today);
    const def = DAILY_QUESTS.find((q) => q.id === id);
    if (!def) return null;
    if (!isQuestCompleted(id, s.quests) || s.quests.claimedIds.includes(id)) {
      return null;
    }

    this.commit({
      ...s,
      quests: {
        ...s.quests,
        claimedIds: [...s.quests.claimedIds, id],
      },
    });

    hintService.grantBonus(def.lenses, 'quest');
    progressionService.grantBonusXP(def.xp);
    return { lenses: def.lenses, xp: def.xp };
  }

  claimGrandChest(doubled: boolean = false, today: string = dayKey()): { lenses: number; xp: number } | null {
    const s = this.getState(today);
    if (!isGrandChestReady(s.quests)) return null;

    const factor = doubled ? 2 : 1;
    const lenses = GRAND_CHEST_REWARD.lenses * factor;
    const xp = GRAND_CHEST_REWARD.xp * factor;

    this.commit({
      ...s,
      quests: {
        ...s.quests,
        grandChestClaimed: true,
        grandChestDoubled: doubled,
      },
    });

    hintService.grantBonus(lenses, doubled ? 'ad_bonus' : 'quest');
    progressionService.grantBonusXP(xp);
    return { lenses, xp };
  }

  revealDailyWordLetter(today: string = dayKey()): { index: number; char: string } | null {
    const s = this.getState(today);
    if (s.dailyWordSolvedDay === today) return null;

    const entry = getDailyWordEntry(today);
    const revealedSet = new Set(s.dailyWordRevealedIndices);
    for (let i = 0; i < entry.answer.length; i++) {
      if (!revealedSet.has(i)) {
        const nextRevealed = [...s.dailyWordRevealedIndices, i];
        this.commit({ ...s, dailyWordRevealedIndices: nextRevealed });
        return { index: i, char: entry.answer[i] };
      }
    }
    return null;
  }

  submitDailyWordAttempt(guess: string, today: string = dayKey()): DailyWordSolveResult {
    const s = this.getState(today);
    if (s.dailyWordSolvedDay === today) {
      return {
        correct: true,
        alreadySolved: true,
        lensesAwarded: 0,
        xpAwarded: 0,
        newStreakDays: s.dailyStreakDays,
        isSevenDayMilestone: false,
      };
    }

    const entry = getDailyWordEntry(today);
    if (normalizeCyrillicWord(guess) !== entry.answer) {
      return {
        correct: false,
        lensesAwarded: 0,
        xpAwarded: 0,
        newStreakDays: s.dailyStreakDays,
        isSevenDayMilestone: false,
      };
    }

    const gap = s.lastStreakDay ? daysBetween(s.lastStreakDay, today) : -1;
    const nextStreak =
      gap === 0
        ? Math.max(1, s.dailyStreakDays)
        : gap === 1
        ? s.dailyStreakDays + 1
        : 1;
    const isSevenDayMilestone = nextStreak > 0 && nextStreak % 7 === 0;

    const lensesAwarded = 1 + (isSevenDayMilestone ? 3 : 0);
    const xpAwarded = entry.xp + (isSevenDayMilestone ? 300 : 0);

    this.commit({
      ...s,
      dailyWordSolvedDay: today,
      dailyStreakDays: nextStreak,
      bestStreakDays: Math.max(s.bestStreakDays, nextStreak),
      lastStreakDay: today,
      restorableStreakDays: 0,
    });

    hintService.grantBonus(lensesAwarded, 'daily_word');
    progressionService.grantBonusXP(xpAwarded);

    return {
      correct: true,
      lensesAwarded,
      xpAwarded,
      newStreakDays: nextStreak,
      isSevenDayMilestone,
    };
  }

  restoreStreak(today: string = dayKey()): { restoredDays: number; bonusLenses: number } | null {
    const s = this.getState(today);
    if (s.restorableStreakDays < 2) return null;

    const restoredDays = s.restorableStreakDays;
    this.commit({
      ...s,
      dailyStreakDays: restoredDays,
      restorableStreakDays: 0,
      lastStreakDay: previousDayKey(today),
    });

    hintService.grantBonus(1, 'streak');
    return { restoredDays, bonusLenses: 1 };
  }

  openSupplyCrate(usedRewardedAd: boolean, today: string = dayKey()): CrateReward | null {
    const s = this.getState(today);
    if (s.cratesOpenedToday >= CRATE_DAILY_CAP) return null;
    // Supply crates are rewarded-video only (no free lens flood)
    if (!usedRewardedAd) return null;

    const reward = getCrateRewardForSlot(today, s.cratesOpenedToday);
    this.commit({
      ...s,
      cratesOpenedToday: s.cratesOpenedToday + 1,
    });

    hintService.grantBonus(reward.lenses, 'crate');
    progressionService.grantBonusXP(reward.xp);
    return reward;
  }
}

export const engagementService = new EngagementService();

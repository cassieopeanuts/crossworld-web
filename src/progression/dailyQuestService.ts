import { PlayerProfile } from './types';
import { STARTER_WORD_POOL, StarterWord } from './starterWords';
import { calculateWordXP, addXP } from './progressionService';

export interface DailyWord {
  answer: string;
  clue: string;
  length: number;
  category: string;
  author: string;
  xp: number;
  coins: number;
  date: string;
}

export interface StreakReward {
  day: number;
  xp: number;
  hints: number;
  coins: number;
  inkVials: number;
  title?: string;
  description: string;
}

export interface StreakUpdateResult {
  updatedProfile: PlayerProfile;
  isNewDay: boolean;
  streakDays: number;
  rewardGranted?: StreakReward;
  freezeConsumed: boolean;
  streakReset: boolean;
  message: string;
}

export const STREAK_REWARDS: Record<number, StreakReward> = {
  1: { day: 1, xp: 50, hints: 0, coins: 0, inkVials: 0, description: '50 XP' },
  2: { day: 2, xp: 0, hints: 1, coins: 0, inkVials: 0, description: '1 подсказка' },
  3: { day: 3, xp: 100, hints: 0, coins: 10, inkVials: 0, description: '100 XP + 10 Монет' },
  4: { day: 4, xp: 150, hints: 0, coins: 0, inkVials: 0, description: '150 XP' },
  5: { day: 5, xp: 0, hints: 2, coins: 20, inkVials: 0, description: '2 подсказки + 20 Монет' },
  6: { day: 6, xp: 250, hints: 0, coins: 0, inkVials: 0, description: '250 XP' },
  7: {
    day: 7,
    xp: 0,
    hints: 0,
    coins: 0,
    inkVials: 1,
    title: 'Хранитель Дней',
    description: '1 Чернила Творца + Титул «Хранитель Дней»',
  },
};

/**
 * 32-bit integer polynomial date string hashing function.
 * Deterministic across platforms and environments.
 */
export function hashDateString(dateStr: string): number {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash << 5) - hash + dateStr.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * Deterministically generates the Word of the Day based on the date string (YYYY-MM-DD).
 * Rewards 3x standard XP and 10 Erudite Coins.
 */
export function getWordOfTheDay(dateStr: string): DailyWord {
  const safeDateStr = dateStr && typeof dateStr === 'string' ? dateStr : new Date().toISOString().slice(0, 10);
  const hash = hashDateString(safeDateStr);
  const pool = STARTER_WORD_POOL;
  const idx = hash % pool.length;
  const entry: StarterWord = pool[idx] || pool[0];

  const standardXP = calculateWordXP(entry.length, 1, false, 0);
  const tripleXP = standardXP * 3;

  return {
    answer: entry.answer,
    clue: entry.clue,
    length: entry.length,
    category: entry.category || 'general',
    author: entry.author || 'Русская_Энциклопедия',
    xp: tripleXP,
    coins: 10,
    date: safeDateStr,
  };
}

/**
 * Applies a given streak day reward to a player profile.
 */
export function applyStreakReward(profile: PlayerProfile, reward: StreakReward): PlayerProfile {
  let updated = { ...profile };
  if (reward.xp > 0) {
    const res = addXP(updated, reward.xp);
    updated = res.updatedProfile;
  }
  if (reward.hints > 0) {
    const currentHints = updated.hintsCount ?? updated.hints ?? 0;
    updated.hintsCount = currentHints + reward.hints;
    updated.hints = updated.hintsCount;
  }
  if (reward.coins > 0) {
    updated.coins = (updated.coins || 0) + reward.coins;
  }
  if (reward.inkVials > 0) {
    updated.inkVials = (updated.inkVials || 0) + reward.inkVials;
  }
  if (reward.title) {
    updated.title = reward.title;
  }
  return updated;
}

/**
 * Checks and updates daily login streak progression with freeze mechanics.
 */
export function checkDailyStreak(
  profile: PlayerProfile,
  currentDateStr: string = new Date().toISOString().slice(0, 10)
): StreakUpdateResult {
  const lastLogin = profile.lastLoginDate;

  // First ever login
  if (!lastLogin) {
    const streak = 1;
    const reward = STREAK_REWARDS[streak];
    let updated = applyStreakReward(profile, reward);
    updated.lastLoginDate = currentDateStr;
    updated.streakDays = streak;
    updated.streakFrozen = false;

    return {
      updatedProfile: updated,
      isNewDay: true,
      streakDays: streak,
      rewardGranted: reward,
      freezeConsumed: false,
      streakReset: false,
      message: `Добро пожаловать! День ${streak}: награда ${reward.description}`,
    };
  }

  // Same day login: idempotent no-op
  if (lastLogin === currentDateStr) {
    return {
      updatedProfile: profile,
      isNewDay: false,
      streakDays: profile.streakDays || 1,
      freezeConsumed: false,
      streakReset: false,
      message: 'Серия на сегодня уже зафиксирована',
    };
  }

  // Calculate day difference using UTC dates
  const lastTime = new Date(`${lastLogin}T00:00:00Z`).getTime();
  const currTime = new Date(`${currentDateStr}T00:00:00Z`).getTime();
  const diffDays = Math.round((currTime - lastTime) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) {
    return {
      updatedProfile: profile,
      isNewDay: false,
      streakDays: profile.streakDays || 1,
      freezeConsumed: false,
      streakReset: false,
      message: 'Серия на сегодня уже зафиксирована',
    };
  }

  // Consecutive day login (diff == 1)
  if (diffDays === 1) {
    const newStreak = (profile.streakDays && profile.streakDays >= 7) ? 1 : ((profile.streakDays || 0) + 1);
    const reward = STREAK_REWARDS[newStreak];
    let updated = applyStreakReward(profile, reward);
    updated.lastLoginDate = currentDateStr;
    updated.streakDays = newStreak;
    updated.streakFrozen = false;

    return {
      updatedProfile: updated,
      isNewDay: true,
      streakDays: newStreak,
      rewardGranted: reward,
      freezeConsumed: false,
      streakReset: false,
      message: `Серия продолжается! День ${newStreak}: ${reward.description}`,
    };
  }

  // Missed 1 day (diff == 2)
  if (diffDays === 2) {
    if (profile.streakFrozen) {
      // Freeze absorbed the missed day
      const newStreak = (profile.streakDays && profile.streakDays >= 7) ? 1 : ((profile.streakDays || 0) + 1);
      const reward = STREAK_REWARDS[newStreak];
      let updated = applyStreakReward(profile, reward);
      updated.lastLoginDate = currentDateStr;
      updated.streakDays = newStreak;
      updated.streakFrozen = false;

      return {
        updatedProfile: updated,
        isNewDay: true,
        streakDays: newStreak,
        rewardGranted: reward,
        freezeConsumed: true,
        streakReset: false,
        message: `Заморозка спасла серию! День ${newStreak}: ${reward.description}`,
      };
    } else {
      // Unprotected skip -> reset to Day 1
      const streak = 1;
      const reward = STREAK_REWARDS[streak];
      let updated = applyStreakReward(profile, reward);
      updated.lastLoginDate = currentDateStr;
      updated.streakDays = streak;
      updated.streakFrozen = false;

      return {
        updatedProfile: updated,
        isNewDay: true,
        streakDays: streak,
        rewardGranted: reward,
        freezeConsumed: false,
        streakReset: true,
        message: `Серия прервана. Начат новый цикл: День 1 (${reward.description})`,
      };
    }
  }

  // Missed > 2 days -> reset to Day 1
  const streak = 1;
  const reward = STREAK_REWARDS[streak];
  let updated = applyStreakReward(profile, reward);
  updated.lastLoginDate = currentDateStr;
  updated.streakDays = streak;
  updated.streakFrozen = false;

  return {
    updatedProfile: updated,
    isNewDay: true,
    streakDays: streak,
    rewardGranted: reward,
    freezeConsumed: false,
    streakReset: true,
    message: `Серия прервана. Начат новый цикл: День 1 (${reward.description})`,
  };
}

/**
 * Protects streak against a future missed day.
 */
export function freezeStreak(profile: PlayerProfile): PlayerProfile {
  return {
    ...profile,
    streakFrozen: true,
  };
}

/**
 * Claims the Word of the Day reward once per calendar day.
 */
export function claimDailyQuest(
  profile: PlayerProfile,
  dateStr: string = new Date().toISOString().slice(0, 10)
): { success: boolean; updatedProfile: PlayerProfile; gainedXP: number; gainedCoins: number } {
  if (profile.dailyQuestDate === dateStr) {
    return {
      success: false,
      updatedProfile: profile,
      gainedXP: 0,
      gainedCoins: 0,
    };
  }

  const daily = getWordOfTheDay(dateStr);
  const gainedXP = daily.xp;
  const gainedCoins = daily.coins;

  let updated = addXP(profile, gainedXP).updatedProfile;
  updated = {
    ...updated,
    coins: (updated.coins || 0) + gainedCoins,
    dailyQuestDate: dateStr,
  };

  return {
    success: true,
    updatedProfile: updated,
    gainedXP,
    gainedCoins,
  };
}

/**
 * Oracle adapter class matching test harness expectations.
 */
export class DailyQuestOracle {
  static getWordOfTheDay(dateStr: string): { answer: string; clue: string; xp: number } {
    const daily = getWordOfTheDay(dateStr);
    return {
      answer: daily.answer,
      clue: daily.clue,
      xp: daily.xp,
    };
  }
}

export class StreakOracle {
  static updateStreak(
    currentStreak: number,
    lastLoginDate: string | null,
    todayDate: string,
    hasActiveFreeze: boolean
  ): { streak: number; freezeConsumed: boolean; isNewDay: boolean; reset: boolean } {
    if (!lastLoginDate) {
      return { streak: 1, freezeConsumed: false, isNewDay: true, reset: false };
    }
    if (lastLoginDate === todayDate) {
      return { streak: currentStreak, freezeConsumed: false, isNewDay: false, reset: false };
    }

    const last = new Date(`${lastLoginDate}T00:00:00Z`).getTime();
    const now = new Date(`${todayDate}T00:00:00Z`).getTime();
    const diffDays = Math.round((now - last) / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      const nextStreak = currentStreak >= 7 ? 1 : currentStreak + 1;
      return { streak: nextStreak, freezeConsumed: false, isNewDay: true, reset: false };
    } else if (diffDays === 2 && hasActiveFreeze) {
      const nextStreak = currentStreak >= 7 ? 1 : currentStreak + 1;
      return { streak: nextStreak, freezeConsumed: true, isNewDay: true, reset: false };
    } else {
      return { streak: 1, freezeConsumed: false, isNewDay: true, reset: true };
    }
  }
}

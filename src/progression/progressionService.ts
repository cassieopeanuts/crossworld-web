import { WordTier } from '../types';
import {
  PlayerProfile,
  LevelProgress,
  AddXPResult,
  DEFAULT_PLAYER_PROFILE,
  PlayerProgressionState,
  DEFAULT_PROGRESSION_STATE,
  InkPreset,
  INK_PRESETS,
  LevelUpEvent,
} from './types';
import { storageService } from '../services/storageService';
import { hintService, dayKey } from './hintService';
import { applyWarmDay, getLevelUnlocks, isRegionUnlocked, PASSPORT_REVEAL_LEVEL } from './journey';
export { DEFAULT_PLAYER_PROFILE, INK_PRESETS };

/**
 * Tier multipliers for XP reward: [1.0, 1.2, 1.5, 2.0, 2.5, 3.0]
 */
export const TIER_XP_MULTIPLIERS: Record<WordTier | number, number> = {
  1: 1.0,
  2: 1.2,
  3: 1.5,
  4: 2.0,
  5: 2.5,
  6: 3.0,
};

/**
 * Storage key for cloud persistence across platforms (VK Bridge, OK FAPI, Standalone).
 */
export const PROFILE_STORAGE_KEY = 'cw_profile_v1';

/**
 * Flow State combo multiplier based on consecutive solve streak:
 * - 10+: x1.50
 * - 5-9: x1.30
 * - 3-4: x1.15
 * - otherwise: x1.0
 */
export function getComboMultiplier(comboStreak: number = 0): number {
  if (comboStreak >= 10) return 1.5;
  if (comboStreak >= 5) return 1.3;
  if (comboStreak >= 3) return 1.15;
  return 1.0;
}

export interface SpeedSparkResult {
  newStreak: number;
  multiplier: number;
  isFieryAura: boolean;
  speedBonusXP: number;
}

/**
 * Authoritative Speed Spark calculation:
 * Evaluates consecutive solve speed window (<= 45s, or <= 18s fast threshold).
 */
export function evaluateSpeedSpark(
  currentStreak: number,
  lastSolveTimeMs: number | null,
  nowMs: number = Date.now(),
  isCorrect: boolean = true,
  speedWindowSec: number = 45
): SpeedSparkResult {
  if (!isCorrect) {
    return { newStreak: 0, multiplier: 1.0, isFieryAura: false, speedBonusXP: 0 };
  }

  if (lastSolveTimeMs === null) {
    return { newStreak: 1, multiplier: 1.0, isFieryAura: false, speedBonusXP: 5 };
  }

  const deltaSec = (nowMs - lastSolveTimeMs) / 1000;
  if (deltaSec <= speedWindowSec) {
    const newStreak = currentStreak + 1;
    const multiplier = getComboMultiplier(newStreak);
    const isFieryAura = newStreak >= 3;
    const speedBonusXP = Math.round(15 * multiplier);
    return { newStreak, multiplier, isFieryAura, speedBonusXP };
  } else {
    // Speed window expired: resets to streak 1
    return { newStreak: 1, multiplier: 1.0, isFieryAura: false, speedBonusXP: 0 };
  }
}

/**
 * Calculate XP gained for solving a word based on length, tier, Clean Mind bonus, combo streak,
 * and active World Pulse community buff multiplier (+20% -> 1.2x).
 * Formula: Math.round(baseXP * cleanMindMultiplier * comboMultiplier * communityBuffMultiplier)
 */
export function calculateWordXP(
  length: number,
  tier: WordTier | number = 1,
  isCleanMind: boolean = false,
  comboStreak: number = 0,
  communityBuffMultiplier: number = 1.0
): number {
  const safeLength = Math.max(0, Math.floor(length));
  const multiplier = TIER_XP_MULTIPLIERS[tier] ?? 1.0;
  const baseXP = safeLength * 10 * multiplier;
  const cleanMindMultiplier = isCleanMind ? 1.25 : 1.0;
  const comboMultiplier = getComboMultiplier(comboStreak);
  const buffMult = typeof communityBuffMultiplier === 'number' && communityBuffMultiplier > 0 ? communityBuffMultiplier : 1.0;
  return Math.round(baseXP * cleanMindMultiplier * comboMultiplier * buffMult + 1e-9);
}

/**
 * Detailed breakdown of XP gains including bonuses and community buff.
 */
export function calculateWordXPWithBonuses(
  length: number,
  tier: WordTier | number = 1,
  isClean: boolean = true,
  comboStreak: number = 0,
  communityBuffMultiplier: number = 1.0
): { baseXP: number; totalXP: number; cleanBonusXP: number; comboMultiplier: number; communityBuffMultiplier: number } {
  const safeLength = Math.max(0, Math.floor(length));
  const multiplier = TIER_XP_MULTIPLIERS[tier] ?? 1.0;
  const baseXP = Math.round(safeLength * 10 * multiplier);
  const cleanMindMultiplier = isClean ? 1.25 : 1.0;
  const comboMultiplier = getComboMultiplier(comboStreak);
  const buffMult = typeof communityBuffMultiplier === 'number' && communityBuffMultiplier > 0 ? communityBuffMultiplier : 1.0;
  const totalXP = Math.round(baseXP * cleanMindMultiplier * comboMultiplier * buffMult + 1e-9);
  const cleanBonusXP = Math.round(baseXP * (cleanMindMultiplier - 1.0) + 1e-9);
  return { baseXP, totalXP, cleanBonusXP, comboMultiplier, communityBuffMultiplier: buffMult };
}

/**
 * Atmospheric title corresponding to player level.
 * 1–2: «Странник слов»
 * 3–4: «Искатель смыслов»
 * 5–7: «Книгочей»
 * 8–9: «Знаток галактик»
 * 10–12: «Архитектор вселенной»
 * 13–18: «Исследователь тайн»
 * 19–25: «Мастер созвездий»
 * 26+: «Хранитель Вселенной»
 */
export function getAtmosphericTitle(level: number): string {
  const safeLevel = Math.max(1, Math.floor(level));
  if (safeLevel <= 2) return 'Странник слов';
  if (safeLevel <= 4) return 'Искатель смыслов';
  if (safeLevel <= 7) return 'Книгочей';
  if (safeLevel <= 9) return 'Знаток галактик';
  if (safeLevel <= 12) return 'Архитектор вселенной';
  if (safeLevel <= 18) return 'Исследователь тайн';
  if (safeLevel <= 25) return 'Мастер созвездий';
  return 'Хранитель Вселенной';
}

/**
 * Calculate the cumulative XP threshold required to reach a specific level.
 * Rebalanced FTUE piecewise curve:
 * - Level <= 1: 0 XP
 * - Level 2: 60 XP (reachable in 45-60s with two 3-letter words)
 * - Level 3: 200 XP (+140 XP)
 * - Level 4: 450 XP (+250 XP)
 * - Level >= 4: 50 * (level - 1) * level - 150
 */
export function calculateLevelThreshold(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  if (safeLevel <= 1) return 0;
  if (safeLevel === 2) return 60;
  if (safeLevel === 3) return 200;
  if (safeLevel === 4) return 450;
  return 50 * (safeLevel - 1) * safeLevel - 150;
}

/**
 * Invert piecewise threshold function to compute level from cumulative XP.
 * Strictly invertible across all levels (tested 1..50):
 * - xp < 60 => 1
 * - xp < 200 => 2
 * - xp < 450 => 3
 * - xp >= 450 => Math.max(4, Math.floor((1.0 + Math.sqrt(1.0 + 0.08 * (xp + 150))) / 2.0))
 */
export function calculateLevel(xp: number): number {
  const safeXP = Math.max(0, Math.floor(xp));
  if (safeXP < 60) return 1;
  if (safeXP < 200) return 2;
  if (safeXP < 450) return 3;
  const lvl = Math.floor((1.0 + Math.sqrt(1.0 + 0.08 * (safeXP + 150))) / 2.0);
  return Math.max(4, lvl);
}

/**
 * Compute progress within the current level:
 * - level: current level number
 * - title: atmospheric title
 * - currentLevelXP: XP earned above the threshold of the current level
 * - nextLevelXP: XP span needed to complete the current level (threshold(L+1) - threshold(L))
 * - progressPercent: integer percentage [0..100]
 */
export function getLevelProgress(xp: number): LevelProgress {
  const safeXP = Math.max(0, Math.floor(xp));
  const level = calculateLevel(safeXP);
  const title = getAtmosphericTitle(level);
  const currentBase = calculateLevelThreshold(level);
  const nextBase = calculateLevelThreshold(level + 1);
  const span = nextBase - currentBase;
  const currentLevelXP = safeXP - currentBase;
  const nextLevelXP = span;

  const progressPercent =
    span > 0
      ? Math.min(100, Math.max(0, Math.round((currentLevelXP / span) * 100)))
      : 100;

  return {
    level,
    title,
    currentLevelXP,
    nextLevelXP,
    progressPercent,
    totalXP: safeXP,
    rewardLenses: getCozyLevelReward(level).lenses,
  };
}

/**
 * Add XP to a player profile, updating level and title, and granting level 10 rewards if applicable.
 */
export function addXP(profile: PlayerProfile, xpAmount: number): AddXPResult {
  const safeXPAmount = Math.max(0, Math.round(xpAmount));
  const oldLevel = profile.level;
  const newXP = profile.xp + safeXPAmount;
  const newLevel = calculateLevel(newXP);
  const leveledUp = newLevel > oldLevel;

  let inkVials = profile.inkVials;
  let level10RewardClaimed = profile.level10RewardClaimed;
  let unlockedCreatorReward = false;

  // Level 10 milestone: award 1 free Creator's Ink vial once
  if (newLevel >= 10 && !level10RewardClaimed) {
    level10RewardClaimed = true;
    inkVials += 1;
    unlockedCreatorReward = true;
  }

  const updatedProfile: PlayerProfile = {
    ...profile,
    xp: newXP,
    level: newLevel,
    title: getAtmosphericTitle(newLevel),
    inkVials,
    level10RewardClaimed,
  };

  return {
    updatedProfile,
    leveledUp,
    oldLevel,
    newLevel,
    unlockedCreatorReward,
  };
}

/**
 * Serializes PlayerProfile into a compact JSON string (< 350 bytes)
 * adhering to platform storage limits (e.g. OK 1024-byte ceiling).
 */
export function serializeProfile(profile: PlayerProfile): string {
  const data: Record<string, any> = {
    xp: profile.xp,
    lvl: profile.level,
    cnt: profile.solvedCount,
    ink: profile.inkVials,
  };
  if (profile.adProgressForInk) data.ad = profile.adProgressForInk;
  if ((profile.level10RewardClaimed && profile.level < 10) || (!profile.level10RewardClaimed && profile.level >= 10)) {
    data.rc = profile.level10RewardClaimed;
  }
  if (profile.comboStreak) data.cbo = profile.comboStreak;
  if (profile.coins) data.cns = profile.coins;
  if (profile.streakDays && profile.streakDays !== 1) data.str = profile.streakDays;
  if (profile.hintsCount !== undefined && profile.hintsCount !== 2) data.hnt = profile.hintsCount;
  const hasCampaignProgress =
    (profile.currentCampaignLevel !== undefined && profile.currentCampaignLevel > 1) ||
    (profile.highestCampaignLevel !== undefined && profile.highestCampaignLevel > 1) ||
    (profile.levelStars !== undefined && Object.keys(profile.levelStars).length > 0);

  if (hasCampaignProgress) {
    data.clvl = profile.currentCampaignLevel ?? 1;
    data.hlvl = profile.highestCampaignLevel ?? 1;
    data.strs = profile.levelStars ?? {};
  }
  if (profile.lastLoginDate) data.lld = profile.lastLoginDate;
  if (profile.streakFrozen) data.frz = true;
  if (profile.dailyQuestDate) data.dqd = profile.dailyQuestDate;
  if (profile.vipUntil) data.vip = profile.vipUntil;
  return JSON.stringify(data);
}

/**
 * Deserializes compact JSON string back to PlayerProfile, with fallback to default profile.
 */
export function deserializeProfile(payload: string | null | undefined): PlayerProfile {
  if (!payload || typeof payload !== 'string') {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
  try {
    const data = JSON.parse(payload);
    if (!data || typeof data !== 'object') {
      return { ...DEFAULT_PLAYER_PROFILE };
    }

    const xp = typeof data.xp === 'number' && data.xp >= 0 ? Math.floor(data.xp) : 0;
    const level =
      typeof data.lvl === 'number' && data.lvl >= 1
        ? Math.floor(data.lvl)
        : calculateLevel(xp);
    const title =
      typeof data.ttl === 'string' && data.ttl.length > 0
        ? data.ttl
        : getAtmosphericTitle(level);
    const solvedCount =
      typeof data.cnt === 'number' && data.cnt >= 0 ? Math.floor(data.cnt) : 0;
    const inkVials =
      typeof data.ink === 'number' && data.ink >= 0 ? Math.floor(data.ink) : 0;
    const adProgressForInk = data.ad === 1 ? 1 : 0;
    const level10RewardClaimed =
      typeof data.rc === 'boolean' ? data.rc : level >= 10;
    const comboStreak =
      typeof data.cbo === 'number' && data.cbo >= 0 ? Math.floor(data.cbo) : 0;
    const coins =
      typeof data.cns === 'number' && data.cns >= 0 ? Math.floor(data.cns) : 0;
    const lastLoginDate =
      typeof data.lld === 'string' ? data.lld : undefined;
    const streakDays =
      typeof data.str === 'number' && data.str >= 1 ? Math.floor(data.str) : 1;
    const streakFrozen = Boolean(data.frz);
    const dailyQuestDate =
      typeof data.dqd === 'string' ? data.dqd : undefined;
    const hintsCount =
      typeof data.hnt === 'number' && data.hnt >= 0 ? Math.floor(data.hnt) : 2;
    const vipUntil =
      typeof data.vip === 'number' && data.vip > 0 ? data.vip : undefined;
    const currentCampaignLevel =
      typeof data.clvl === 'number' && data.clvl >= 1
        ? Math.floor(data.clvl)
        : 1;
    const highestCampaignLevel =
      typeof data.hlvl === 'number' && data.hlvl >= 1
        ? Math.floor(data.hlvl)
        : Math.max(1, currentCampaignLevel);
    const levelStars =
      typeof data.strs === 'object' && data.strs !== null
        ? data.strs
        : {};

    return {
      xp,
      level,
      title,
      solvedCount,
      inkVials,
      adProgressForInk,
      level10RewardClaimed,
      comboStreak,
      coins,
      lastLoginDate,
      streakDays,
      streakFrozen,
      dailyQuestDate,
      hintsCount,
      hints: hintsCount,
      vipUntil,
      currentCampaignLevel,
      highestCampaignLevel,
      levelStars,
    };
  } catch {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
}

/**
 * Records completion of a campaign level:
 * - Awards XP via addXP (respecting mastery level up and milestones)
 * - Awards coins
 * - Updates levelStars if stars > current rating
 * - Unlocks next level by bumping highestCampaignLevel
 * - Advances currentCampaignLevel to next level (level + 1)
 */
export function completeCampaignLevel(
  profile: PlayerProfile,
  level: number,
  stars: 1 | 2 | 3 | number,
  xp: number,
  coins: number,
  inkVials: number = 0
): PlayerProfile {
  const safeLevel = Math.max(1, Math.floor(level));
  const safeStars = Math.min(3, Math.max(1, Math.floor(stars))) as 1 | 2 | 3;
  const safeCoins = Math.max(0, Math.floor(coins));
  const safeInk = Math.max(0, Math.floor(inkVials));

  const addResult = addXP(profile, xp);
  const updated = addResult.updatedProfile;

  const currentStars = updated.levelStars?.[safeLevel] || 0;
  const newLevelStars = {
    ...(updated.levelStars || {}),
    [safeLevel]: Math.max(currentStars, safeStars),
  };

  const nextLevel = safeLevel + 1;
  const newHighest = Math.max(updated.highestCampaignLevel || 1, nextLevel);

  return {
    ...updated,
    coins: (updated.coins || 0) + safeCoins,
    inkVials: (updated.inkVials || 0) + safeInk,
    currentCampaignLevel: nextLevel,
    highestCampaignLevel: newHighest,
    levelStars: newLevelStars,
  };
}

// ===========================================================================
// Cozy Leveling & Explorer Progression («Дневник первооткрывателя»)
// ===========================================================================

/**
 * Explorer Guild Titles based on player level.
 */
export function getExplorerTitle(level: number): string {
  const safe = Math.max(1, Math.floor(level));
  if (safe <= 2) return 'Ученик картографа';
  if (safe <= 4) return 'Читатель карт';
  if (safe <= 7) return 'Путник';
  if (safe <= 11) return 'Искатель истоков';
  if (safe <= 16) return 'Картограф';
  if (safe <= 22) return 'Архивариус знаний';
  if (safe <= 29) return 'Мастер компаса';
  if (safe <= 39) return 'Навигатор глубин';
  if (safe <= 49) return 'Хранитель Атласа';
  return 'Легенда Terra Incognita';
}

/**
 * Level reward calculation:
 * - Every 10 levels: +3 lenses
 * - Every 5 levels: +2 lenses
 * - Other levels: +1 lens
 * - Ink unlocks at milestone levels 5, 10, 20, 30
 */
export function getCozyLevelReward(level: number): { lenses: number; inkUnlock?: InkPreset } {
  // Lenses granted on milestone levels (5, 10, 15...) to keep Rewarded Video valuable
  const lenses = level % 10 === 0 ? 2 : level % 5 === 0 ? 1 : 0;
  const inkUnlock = INK_PRESETS.find((ink) => ink.unlockLevel === level);
  return { lenses, inkUnlock };
}

/**
 * Cozy Word XP calculation:
 * - Base XP = length * 10
 * - Clean Mind Bonus = +20% (if solved without hint)
 */
export function calculateCozyWordXP(length: number, isClean: boolean = false): number {
  const safeLength = Math.max(1, Math.floor(length));
  const base = safeLength * 10;
  return isClean ? Math.round(base * 1.2) : base;
}

/**
 * Detailed progress for cozy leveling.
 */
export function getCozyLevelProgress(xp: number): LevelProgress {
  const safeXP = Math.max(0, Math.floor(xp));
  const level = calculateLevel(safeXP);
  const title = getExplorerTitle(level);
  const currentBase = calculateLevelThreshold(level);
  const nextBase = calculateLevelThreshold(level + 1);
  const span = Math.max(1, nextBase - currentBase);
  const currentLevelXP = Math.max(0, safeXP - currentBase);
  const progressPercent = Math.min(100, Math.max(0, Math.round((currentLevelXP / span) * 100)));
  const rewardLenses = getCozyLevelReward(level + 1).lenses;

  return {
    level,
    title,
    currentLevelXP,
    nextLevelXP: span,
    progressPercent,
    totalXP: safeXP,
    rewardLenses,
  };
}

type StateListener = (state: PlayerProgressionState) => void;
type LevelUpListener = (event: LevelUpEvent) => void;

class ProgressionService {
  private stateListeners = new Set<StateListener>();
  private levelUpListeners = new Set<LevelUpListener>();

  getState(): PlayerProgressionState {
    // One-time migration: saves from before leveling get XP for words already solved.
    if (!storageService.load().progression) {
      const legacySolved = storageService.getTotalSolvedCount();
      if (legacySolved > 0) {
        const xp = legacySolved * 60;
        return storageService.setProgression({
          ...DEFAULT_PROGRESSION_STATE,
          xp,
          level: calculateLevel(xp),
          introSeen: true,
        });
      }
    }
    const raw = storageService.getProgression();
    const accurateLevel = calculateLevel(raw.xp);
    if (raw.level !== accurateLevel) {
      return storageService.setProgression({ ...raw, level: accurateLevel });
    }
    return raw;
  }

  getProgress(): LevelProgress {
    return getCozyLevelProgress(this.getState().xp);
  }

  getLevel(): number {
    return this.getState().level;
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onLevelUp(listener: LevelUpListener): () => void {
    this.levelUpListeners.add(listener);
    return () => {
      this.levelUpListeners.delete(listener);
    };
  }

  recordWordSolve(wordLength: number, isClean: boolean): { xpGained: number; levelUpEvent?: LevelUpEvent } {
    const current = this.getState();
    const xpGained = calculateCozyWordXP(wordLength, isClean);
    const newXP = current.xp + xpGained;
    const oldLevel = current.level;
    const newLevel = calculateLevel(newXP);
    const cleanSolvesCount = current.cleanSolvesCount + (isClean ? 1 : 0);
    const warm = applyWarmDay(current, dayKey());

    let levelUpEvent: LevelUpEvent | undefined = undefined;

    if (newLevel > oldLevel) {
      let totalLenses = 0;
      let latestInkUnlock: InkPreset | undefined = undefined;
      const regions: string[] = [];
      const hints: string[] = [];
      const decor: string[] = [];
      let passportRevealed = false;

      for (let lvl = oldLevel + 1; lvl <= newLevel; lvl++) {
        const reward = getCozyLevelReward(lvl);
        totalLenses += reward.lenses;
        if (reward.inkUnlock) latestInkUnlock = reward.inkUnlock;
        const unlocks = getLevelUnlocks(lvl);
        regions.push(...unlocks.regions);
        hints.push(...unlocks.hints);
        decor.push(...unlocks.decor.map((d) => d.name));
        if (unlocks.passport) passportRevealed = true;
      }

      if (totalLenses > 0) {
        hintService.onLevelUp(totalLenses);
      }

      levelUpEvent = {
        oldLevel,
        newLevel,
        title: getExplorerTitle(newLevel),
        rewardLenses: totalLenses,
        unlockedInk: latestInkUnlock,
        unlockedRegions: regions,
        unlockedHints: hints,
        unlockedDecor: decor,
        passportRevealed,
      };
    }

    const somethingForPassport =
      !!levelUpEvent &&
      (levelUpEvent.passportRevealed || !!levelUpEvent.unlockedInk || (levelUpEvent.unlockedDecor?.length ?? 0) > 0);

    const updated = storageService.setProgression({
      ...current,
      xp: newXP,
      level: newLevel,
      cleanSolvesCount,
      warmDays: warm.warmDays,
      lastPlayDay: warm.lastPlayDay,
      passportUnread: current.passportUnread || (somethingForPassport && newLevel >= PASSPORT_REVEAL_LEVEL),
    });

    this.notifyState(updated);
    if (levelUpEvent) {
      this.notifyLevelUp(levelUpEvent);
    }

    return { xpGained, levelUpEvent };
  }

  /** A 12-word page was completed: passport stamp + reward lens. */
  recordPageComplete(rewardLenses: number = 0): number {
    const current = this.getState();
    const pagesCompleted = (current.pagesCompleted ?? 0) + 1;
    const updated = storageService.setProgression({ ...current, pagesCompleted });
    if (rewardLenses > 0) hintService.onPageCompleted(rewardLenses);
    this.notifyState(updated);
    return pagesCompleted;
  }

  /** Grant bonus XP from retention mechanics (quests, Word of the Day, combo sparks, 3x page bonus). */
  grantBonusXP(amount: number): { xpGained: number; levelUpEvent?: LevelUpEvent } {
    const safeAmount = Math.max(0, Math.round(amount));
    if (safeAmount <= 0) return { xpGained: 0 };

    const current = this.getState();
    const newXP = current.xp + safeAmount;
    const oldLevel = current.level;
    const newLevel = calculateLevel(newXP);

    let levelUpEvent: LevelUpEvent | undefined = undefined;

    if (newLevel > oldLevel) {
      let totalLenses = 0;
      let latestInkUnlock: InkPreset | undefined = undefined;
      const regions: string[] = [];
      const hints: string[] = [];
      const decor: string[] = [];
      let passportRevealed = false;

      for (let lvl = oldLevel + 1; lvl <= newLevel; lvl++) {
        const reward = getCozyLevelReward(lvl);
        totalLenses += reward.lenses;
        if (reward.inkUnlock) latestInkUnlock = reward.inkUnlock;
        const unlocks = getLevelUnlocks(lvl);
        regions.push(...unlocks.regions);
        hints.push(...unlocks.hints);
        decor.push(...unlocks.decor.map((d) => d.name));
        if (unlocks.passport) passportRevealed = true;
      }

      if (totalLenses > 0) {
        hintService.onLevelUp(totalLenses);
      }

      levelUpEvent = {
        oldLevel,
        newLevel,
        title: getExplorerTitle(newLevel),
        rewardLenses: totalLenses,
        unlockedInk: latestInkUnlock,
        unlockedRegions: regions,
        unlockedHints: hints,
        unlockedDecor: decor,
        passportRevealed,
      };
    }

    const somethingForPassport =
      !!levelUpEvent &&
      (levelUpEvent.passportRevealed || !!levelUpEvent.unlockedInk || (levelUpEvent.unlockedDecor?.length ?? 0) > 0);

    const updated = storageService.setProgression({
      ...current,
      xp: newXP,
      level: newLevel,
      passportUnread: current.passportUnread || (somethingForPassport && newLevel >= PASSPORT_REVEAL_LEVEL),
    });

    this.notifyState(updated);
    if (levelUpEvent) {
      this.notifyLevelUp(levelUpEvent);
    }

    return { xpGained: safeAmount, levelUpEvent };
  }

  isIntroSeen(): boolean {
    return !!this.getState().introSeen;
  }

  markIntroSeen(): void {
    const updated = storageService.setProgression({ ...this.getState(), introSeen: true });
    this.notifyState(updated);
  }

  markPassportRead(): void {
    const current = this.getState();
    if (!current.passportUnread) return;
    const updated = storageService.setProgression({ ...current, passportUnread: false });
    this.notifyState(updated);
  }

  isRegionUnlocked(regionId: string, solvedInRegion: number = 0): boolean {
    return isRegionUnlocked(regionId, this.getState().level, solvedInRegion);
  }

  selectInk(inkId: string): boolean {
    const current = this.getState();
    const ink = INK_PRESETS.find((p) => p.id === inkId);
    if (!ink) return false;
    if (current.level < ink.unlockLevel) return false;

    const updated = storageService.setProgression({
      ...current,
      selectedInk: inkId,
    });
    this.notifyState(updated);
    return true;
  }

  getSelectedInk(): InkPreset {
    const current = this.getState();
    return INK_PRESETS.find((p) => p.id === current.selectedInk) || INK_PRESETS[0];
  }

  getUnlockedInks(): InkPreset[] {
    const current = this.getState();
    return INK_PRESETS.filter((p) => p.unlockLevel <= current.level);
  }

  private notifyState(state: PlayerProgressionState) {
    this.stateListeners.forEach((fn) => {
      try {
        fn(state);
      } catch (err) {
        console.warn('[progressionService] listener error', err);
      }
    });
  }

  private notifyLevelUp(event: LevelUpEvent) {
    this.levelUpListeners.forEach((fn) => {
      try {
        fn(event);
      } catch (err) {
        console.warn('[progressionService] level-up listener error', err);
      }
    });
  }
}

export const progressionService = new ProgressionService();


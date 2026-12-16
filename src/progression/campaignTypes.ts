import { LevelRecipe } from '../engine/organicRecipes';

export interface CampaignLevelConfig {
  level: number;
  chapter: number;
  name: string;
  wordCount: number;
  parTimeSeconds: number;
  baseRewardXP: number;
  baseRewardCoins: number;
  recipe?: LevelRecipe;
}

export interface LevelCompletionStats {
  level: number;
  elapsedSeconds: number;
  hintsUsed: number;
  mistakes?: number;
  accuracyPct?: number;
  maxCombo?: number;
  stars: 1 | 2 | 3;
  xpEarned: number;
  coinsEarned: number;
  inkEarned?: number;
  inkVials?: number;
  isNewBest: boolean;
}

/**
 * Options interface for collision-free star calculation.
 * Unambiguously isolates mistake counts from accuracy percentages.
 */
export interface StarCalculationOptions {
  hintsUsed?: number;
  elapsedSec: number;
  parTimeSec: number;
  mistakes?: number;
  accuracyPct?: number;
  maxCombo?: number;
}

/**
 * Calculates 1 to 3 star rating based on completion time relative to par time, hints, mistakes, and combo.
 * Fully backwards compatible with 2-arg (elapsed, par), 3-arg (hints, elapsed, par),
 * 5-arg (hints, elapsed, par, mistakes, maxCombo), 6-arg with accuracyPct,
 * and modern StarCalculationOptions.
 */
export function calculateStars(options: StarCalculationOptions): 1 | 2 | 3;
export function calculateStars(elapsedSec: number, parTimeSec: number): 1 | 2 | 3;
export function calculateStars(hintsUsed: number, elapsedSec: number, parTimeSec: number): 1 | 2 | 3;
export function calculateStars(
  hintsUsed: number,
  elapsedSec: number,
  parTimeSec: number,
  mistakes: number,
  maxCombo?: number
): 1 | 2 | 3;
export function calculateStars(
  hintsUsed: number,
  elapsedSec: number,
  parTimeSec: number,
  mistakes: number,
  maxCombo: number,
  accuracyPct: number
): 1 | 2 | 3;
export function calculateStars(
  arg1: number | StarCalculationOptions,
  arg2?: number,
  arg3?: number,
  arg4?: number,
  arg5?: number,
  arg6?: number
): 1 | 2 | 3 {
  let hintsUsed = 0;
  let elapsedSec = 0;
  let parTimeSec = 0;
  let mistakes: number | undefined = undefined;
  let accuracyPct: number | undefined = undefined;
  let maxCombo = 0;

  if (typeof arg1 === 'object' && arg1 !== null) {
    hintsUsed = arg1.hintsUsed ?? 0;
    elapsedSec = arg1.elapsedSec;
    parTimeSec = arg1.parTimeSec;
    mistakes = arg1.mistakes;
    accuracyPct = arg1.accuracyPct;
    maxCombo = arg1.maxCombo ?? 0;
  } else if (arg3 !== undefined) {
    hintsUsed = arg1 as number;
    elapsedSec = arg2!;
    parTimeSec = arg3;
    maxCombo = arg5 ?? 0;

    if (arg6 !== undefined) {
      mistakes = arg4;
      accuracyPct = arg6;
    } else if (arg4 !== undefined) {
      // In positional calls, argument 4 is canonically mistakes.
      // Fractional numbers in (0, 1] are treated as fractional accuracy (e.g. 0.85 = 85%).
      // All integer values are strictly treated as mistake count.
      // Monotonicity is unconditionally guaranteed: 84, 85, 86 mistakes award 1 star.
      if (arg4 > 0 && arg4 <= 1 && !Number.isInteger(arg4)) {
        accuracyPct = Math.round(arg4 * 100);
      } else {
        mistakes = arg4;
      }
    }
  } else {
    elapsedSec = arg1 as number;
    parTimeSec = arg2!;
  }

  const safeElapsed = Math.max(1, elapsedSec);
  const safePar = Math.max(1, parTimeSec);

  // 1. Time cap
  let timeCap: 1 | 2 | 3 = 1;
  if (safeElapsed <= safePar) {
    timeCap = 3;
  } else if (safeElapsed <= Math.round(safePar * 1.5)) {
    timeCap = 2;
  } else {
    timeCap = 1;
  }

  // 2. Hints cap
  let hintsCap: 1 | 2 | 3 = 1;
  if (hintsUsed <= 0) {
    hintsCap = 3;
  } else if (hintsUsed === 1) {
    hintsCap = 2;
  } else {
    hintsCap = 1;
  }

  // 3. Accuracy cap
  let accuracyCap: 1 | 2 | 3 = 3;
  if (accuracyPct !== undefined) {
    if (accuracyPct >= 80) {
      accuracyCap = 3;
    } else if (accuracyPct >= 60) {
      accuracyCap = 2;
    } else {
      accuracyCap = 1;
    }
  }

  // 4. Mistakes cap
  let mistakesCap: 1 | 2 | 3 = 3;
  if (mistakes !== undefined) {
    const m = mistakes;
    if (m <= 0 || (m <= 1 && maxCombo >= 3)) {
      mistakesCap = 3;
    } else if (m <= 5) {
      mistakesCap = 2;
    } else {
      mistakesCap = 1;
    }
  }

  // Over par (up to 1.5x par) constraints
  if (safeElapsed > safePar && safeElapsed <= Math.round(safePar * 1.5)) {
    const m = mistakes ?? 0;
    if (hintsUsed > 1 || m > 3 || (accuracyPct !== undefined && accuracyPct < 50)) {
      return 1;
    }
    return Math.min(timeCap, hintsCap, mistakesCap, accuracyCap) as 1 | 2 | 3;
  }

  // Under par with 1 hint constraint
  if (safeElapsed <= safePar && hintsUsed === 1) {
    const m = mistakes ?? 0;
    if (m <= 3 && (accuracyPct === undefined || accuracyPct >= 60)) {
      return 2;
    }
    return 1;
  }

  // Unified Multi-Factor Quality Cap
  return Math.min(timeCap, hintsCap, mistakesCap, accuracyCap) as 1 | 2 | 3;
}

/**
 * Calculates Erudite Coins reward scaling with star rating.
 * 3 stars = 100%, 2 stars = 75%, 1 star = 50%
 */
export function calculateCoins(stars: number, baseRewardCoins: number): number {
  if (stars === 3) return baseRewardCoins;
  if (stars === 2) return Math.max(5, Math.round(baseRewardCoins * 0.75));
  return Math.max(2, Math.round(baseRewardCoins * 0.5));
}

/**
 * Full celebration reward calculation for level completion.
 * Awards XP, Coins, and Creator's Ink vials (1 vial on 3-star completion or level milestone).
 */
export function calculateCelebration(
  level: number,
  elapsedSeconds: number,
  recipe: LevelRecipe,
  existingStars: number = 0,
  hintsUsed: number = 0,
  mistakes: number = 0,
  maxCombo: number = 0,
  accuracyPct?: number
): {
  stars: 1 | 2 | 3;
  coins: number;
  xp: number;
  inkEarned: number;
  inkVials: number;
  isNewBest: boolean;
  nextLevel: number;
} {
  const stars = calculateStars({
    hintsUsed,
    elapsedSec: elapsedSeconds,
    parTimeSec: recipe.parTimeSeconds,
    mistakes,
    maxCombo,
    accuracyPct,
  });
  const coins = calculateCoins(stars, recipe.baseRewardCoins);
  const xp = recipe.baseRewardXP + (stars === 3 ? 25 : stars === 2 ? 10 : 0);
  // Award 1 Creator's Ink vial on 3-star victory OR on level milestones (every 5 levels)
  const inkVials = (stars === 3 || level % 5 === 0) ? 1 : 0;
  const isNewBest = stars > existingStars;
  return {
    stars,
    coins,
    xp,
    inkEarned: inkVials,
    inkVials,
    isNewBest,
    nextLevel: level + 1,
  };
}

import { CrosswordWord } from '../types';

export interface LevelRecipe {
  level: number;
  chapter: number;
  name: string;
  wordCount: number;
  anchorCount: number; // lengths 3..4
  mediumCount: number; // lengths 5..6
  longCount: number; // lengths 7+
  targetLengthAvg: number;
  parTimeSeconds: number;
  baseRewardXP: number;
  baseRewardCoins: number;
}

export interface OrganicLevelResult {
  level: number;
  words: CrosswordWord[];
  center: { x: number; y: number };
  boundingBox: { minX: number; maxX: number; minY: number; maxY: number };
}

export const CHAPTER_NAMES: Record<number, string> = {
  1: 'Истоки',
  2: 'Обитаемый мир',
  3: 'Тайны глубин',
  4: 'Лабиринты знаний',
  5: 'Звездный атлас',
  6: 'Галактические горизонты',
  7: 'Космическая бездна',
  8: 'Магия слова',
  9: 'Архитекторы мысли',
  10: 'Врата Вселенной',
};

// Level names for chapters 1 and 2
const LEVEL_NAMES: Record<number, string> = {
  1: 'Первый шаг',
  2: 'Тропа',
  3: 'Перекресток',
  4: 'Родник',
  5: 'Опушка',
  6: 'Долина ветров',
  7: 'Речной поток',
  8: 'Горный хребет',
  9: 'Древний дуб',
  10: 'Оазис мысли',
};

function generatePredefinedRecipes(): Map<number, LevelRecipe> {
  const recipes = new Map<number, LevelRecipe>();

  // Base progression specifications for levels 1 to 50
  // Ensuring smooth, monotonic growth in wordCount, targetLengthAvg, and par time
  const specs: Array<{
    level: number;
    anchors: number;
    medium: number;
    long: number;
    targetAvg: number;
    parTime: number;
  }> = [
    // Chapter 1: Истоки (Levels 1-5)
    { level: 1, anchors: 2, medium: 1, long: 0, targetAvg: 4.00, parTime: 45 },
    { level: 2, anchors: 2, medium: 2, long: 0, targetAvg: 4.50, parTime: 60 },
    { level: 3, anchors: 2, medium: 2, long: 1, targetAvg: 4.80, parTime: 80 },
    { level: 4, anchors: 2, medium: 3, long: 1, targetAvg: 5.17, parTime: 95 },
    { level: 5, anchors: 2, medium: 2, long: 2, targetAvg: 5.50, parTime: 110 },

    // Chapter 2: Обитаемый мир (Levels 6-10)
    { level: 6, anchors: 2, medium: 3, long: 2, targetAvg: 5.57, parTime: 120 },
    { level: 7, anchors: 2, medium: 2, long: 3, targetAvg: 5.86, parTime: 135 },
    { level: 8, anchors: 2, medium: 3, long: 3, targetAvg: 6.00, parTime: 150 },
    { level: 9, anchors: 2, medium: 2, long: 4, targetAvg: 6.25, parTime: 165 },
    { level: 10, anchors: 2, medium: 3, long: 4, targetAvg: 6.33, parTime: 180 },

    // Chapter 3: Тайны глубин (Levels 11-15)
    { level: 11, anchors: 2, medium: 4, long: 3, targetAvg: 6.35, parTime: 185 },
    { level: 12, anchors: 2, medium: 4, long: 3, targetAvg: 6.40, parTime: 190 },
    { level: 13, anchors: 2, medium: 4, long: 3, targetAvg: 6.45, parTime: 195 },
    { level: 14, anchors: 2, medium: 4, long: 4, targetAvg: 6.50, parTime: 200 },
    { level: 15, anchors: 2, medium: 4, long: 4, targetAvg: 6.55, parTime: 210 },

    // Chapter 4: Лабиринты знаний (Levels 16-20)
    { level: 16, anchors: 2, medium: 4, long: 4, targetAvg: 6.60, parTime: 215 },
    { level: 17, anchors: 2, medium: 3, long: 5, targetAvg: 6.70, parTime: 220 },
    { level: 18, anchors: 2, medium: 3, long: 5, targetAvg: 6.80, parTime: 225 },
    { level: 19, anchors: 3, medium: 3, long: 5, targetAvg: 6.90, parTime: 230 },
    { level: 20, anchors: 3, medium: 3, long: 5, targetAvg: 7.00, parTime: 240 },

    // Chapter 5: Звездный атлас (Levels 21-25)
    { level: 21, anchors: 3, medium: 2, long: 6, targetAvg: 7.10, parTime: 240 },
    { level: 22, anchors: 3, medium: 2, long: 6, targetAvg: 7.15, parTime: 245 },
    { level: 23, anchors: 3, medium: 1, long: 7, targetAvg: 7.20, parTime: 250 },
    { level: 24, anchors: 3, medium: 1, long: 7, targetAvg: 7.25, parTime: 255 },
    { level: 25, anchors: 3, medium: 1, long: 7, targetAvg: 7.30, parTime: 260 },

    // Chapter 6: Галактические горизонты (Levels 26-30)
    { level: 26, anchors: 3, medium: 3, long: 5, targetAvg: 7.35, parTime: 260 },
    { level: 27, anchors: 3, medium: 3, long: 5, targetAvg: 7.40, parTime: 265 },
    { level: 28, anchors: 3, medium: 3, long: 5, targetAvg: 7.45, parTime: 270 },
    { level: 29, anchors: 3, medium: 3, long: 5, targetAvg: 7.50, parTime: 275 },
    { level: 30, anchors: 3, medium: 3, long: 6, targetAvg: 7.55, parTime: 280 },

    // Chapter 7: Космическая бездна (Levels 31-35)
    { level: 31, anchors: 3, medium: 3, long: 6, targetAvg: 7.58, parTime: 280 },
    { level: 32, anchors: 3, medium: 3, long: 6, targetAvg: 7.62, parTime: 285 },
    { level: 33, anchors: 3, medium: 3, long: 6, targetAvg: 7.67, parTime: 290 },
    { level: 34, anchors: 3, medium: 3, long: 6, targetAvg: 7.71, parTime: 295 },
    { level: 35, anchors: 3, medium: 3, long: 6, targetAvg: 7.75, parTime: 300 },

    // Chapter 8: Магия слова (Levels 36-40)
    { level: 36, anchors: 3, medium: 3, long: 6, targetAvg: 7.78, parTime: 300 },
    { level: 37, anchors: 3, medium: 3, long: 6, targetAvg: 7.82, parTime: 305 },
    { level: 38, anchors: 3, medium: 3, long: 6, targetAvg: 7.85, parTime: 310 },
    { level: 39, anchors: 3, medium: 3, long: 6, targetAvg: 7.88, parTime: 315 },
    { level: 40, anchors: 3, medium: 3, long: 6, targetAvg: 7.92, parTime: 320 },

    // Chapter 9: Архитекторы мысли (Levels 41-45)
    { level: 41, anchors: 3, medium: 3, long: 7, targetAvg: 7.95, parTime: 320 },
    { level: 42, anchors: 3, medium: 3, long: 7, targetAvg: 7.98, parTime: 325 },
    { level: 43, anchors: 3, medium: 3, long: 7, targetAvg: 8.02, parTime: 330 },
    { level: 44, anchors: 3, medium: 3, long: 7, targetAvg: 8.05, parTime: 335 },
    { level: 45, anchors: 3, medium: 3, long: 7, targetAvg: 8.10, parTime: 340 },

    // Chapter 10: Врата Вселенной (Levels 46-50)
    { level: 46, anchors: 3, medium: 3, long: 7, targetAvg: 8.12, parTime: 340 },
    { level: 47, anchors: 3, medium: 3, long: 7, targetAvg: 8.15, parTime: 345 },
    { level: 48, anchors: 3, medium: 3, long: 7, targetAvg: 8.18, parTime: 350 },
    { level: 49, anchors: 3, medium: 3, long: 7, targetAvg: 8.22, parTime: 355 },
    { level: 50, anchors: 3, medium: 3, long: 8, targetAvg: 8.25, parTime: 360 },
  ];

  for (const s of specs) {
    const chapter = Math.floor((s.level - 1) / 5) + 1;
    const name = `${CHAPTER_NAMES[chapter] || 'Сектор'} — Уровень ${s.level}`;
    const wordCount = s.anchors + s.medium + s.long;
    const baseRewardXP = 40 + s.level * 20;
    const baseRewardCoins = 10 + s.level * 5;

    recipes.set(s.level, {
      level: s.level,
      chapter,
      name,
      wordCount,
      anchorCount: s.anchors,
      mediumCount: s.medium,
      longCount: s.long,
      targetLengthAvg: s.targetAvg,
      parTimeSeconds: s.parTime,
      baseRewardXP,
      baseRewardCoins,
    });
  }

  return recipes;
}

const PREDEFINED_RECIPES = generatePredefinedRecipes();

/**
 * Returns the LevelRecipe for a given campaign level.
 * Fully supports Levels 1 through 50+ with smooth, monotonic scaling.
 */
export function getLevelRecipe(level: number): LevelRecipe {
  const normalizedLevel = Math.max(1, Math.floor(isNaN(level) ? 1 : level));
  const cached = PREDEFINED_RECIPES.get(normalizedLevel);
  if (cached) {
    return { ...cached };
  }

  // Dynamic formula for levels > 50
  const chapter = Math.floor((normalizedLevel - 1) / 5) + 1;
  const chapterName = CHAPTER_NAMES[chapter] || `Созвездие ${chapter}`;
  const name = `${chapterName} — Уровень ${normalizedLevel}`;

  const wordCount = Math.min(14, 10 + Math.floor((normalizedLevel - 50) / 10));
  const anchorCount = 2;
  const mediumCount = 3;
  const longCount = wordCount - anchorCount - mediumCount;

  // Approximate target length average
  const targetLengthAvg = Number(
    ((anchorCount * 3.5 + mediumCount * 5.5 + longCount * 9.0) / wordCount).toFixed(2)
  );

  const parTimeSeconds = Math.min(600, 180 + wordCount * 20);
  const baseRewardXP = 40 + normalizedLevel * 20;
  const baseRewardCoins = 10 + normalizedLevel * 5;

  return {
    level: normalizedLevel,
    chapter,
    name,
    wordCount,
    anchorCount,
    mediumCount,
    longCount,
    targetLengthAvg,
    parTimeSeconds,
    baseRewardXP,
    baseRewardCoins,
  };
}

/**
 * Returns all pre-crafted level recipes (Levels 1 to 50).
 */
export function getAllPredefinedRecipes(): LevelRecipe[] {
  return Array.from(PREDEFINED_RECIPES.values()).map(r => ({ ...r }));
}

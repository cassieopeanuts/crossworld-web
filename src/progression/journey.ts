/**
 * Journey design data & pure helpers ("Атлас выцвел" progression).
 *
 * Four nested loops:
 *   word (seconds) → page of 12 words (5–8 min) → region milestones (days) → guild level (weeks)
 *
 * Everything here is pure / data-only so it can be unit-tested without UI or storage.
 */
import type { HintType } from './hintService';

// ---------------------------------------------------------------------------
// Pages — the session-sized "middle loop"
// ---------------------------------------------------------------------------

export const PAGE_SIZE = 12;

/** Split a region's ordered word ids into pages of PAGE_SIZE neighbouring words. */
export function buildPages(wordIds: string[], pageSize: number = PAGE_SIZE): string[][] {
  const pages: string[][] = [];
  for (let i = 0; i < wordIds.length; i += pageSize) {
    pages.push(wordIds.slice(i, i + pageSize));
  }
  return pages;
}

export interface PageInfo {
  /** 0-based index of the current (first not fully solved) page */
  pageIndex: number;
  totalPages: number;
  /** Words solved on the current page */
  solvedInPage: number;
  /** Words on the current page (last page can be shorter) */
  pageSize: number;
  pageWordIds: string[];
  /** Fully completed pages in this region */
  completedPages: number;
  /** True when every page is complete */
  regionComplete: boolean;
}

export function getPageInfo(wordIds: string[], solved: Set<string>, pageSize: number = PAGE_SIZE): PageInfo {
  const pages = buildPages(wordIds, pageSize);
  let completedPages = 0;
  let current = -1;
  pages.forEach((page, idx) => {
    const done = page.every((id) => solved.has(id));
    if (done) completedPages++;
    else if (current === -1) current = idx;
  });
  const regionComplete = current === -1;
  const pageIndex = regionComplete ? Math.max(0, pages.length - 1) : current;
  const pageWordIds = pages[pageIndex] || [];
  return {
    pageIndex,
    totalPages: pages.length,
    solvedInPage: pageWordIds.filter((id) => solved.has(id)).length,
    pageSize: pageWordIds.length,
    pageWordIds,
    completedPages,
    regionComplete,
  };
}

/** Index of the page containing a word, or -1. */
export function pageIndexOfWord(wordIds: string[], wordId: string, pageSize: number = PAGE_SIZE): number {
  const i = wordIds.indexOf(wordId);
  return i < 0 ? -1 : Math.floor(i / pageSize);
}

/**
 * Did solving `justSolvedId` complete its page? `solvedAfter` must already include it.
 * Returns the completed page index or -1.
 */
export function completedPageAfterSolve(
  wordIds: string[],
  solvedAfter: Set<string>,
  justSolvedId: string,
  pageSize: number = PAGE_SIZE
): number {
  const idx = pageIndexOfWord(wordIds, justSolvedId, pageSize);
  if (idx < 0) return -1;
  const page = buildPages(wordIds, pageSize)[idx] || [];
  return page.length > 0 && page.every((id) => solvedAfter.has(id)) ? idx : -1;
}

/** Region milestone percentages that earn a landmark on the map. */
export const REGION_MILESTONES = [25, 50, 75, 100] as const;

export function reachedMilestones(solvedCount: number, totalWords: number): number[] {
  if (totalWords <= 0) return [];
  const pct = (solvedCount / totalWords) * 100;
  return REGION_MILESTONES.filter((m) => pct >= m);
}

// ---------------------------------------------------------------------------
// Unlock ladder — something new on every level
// ---------------------------------------------------------------------------

/**
 * Soft region unlocking by guild level. Order follows the 3D journey path
 * (climate gradient coast → summit, see src/world/biomes.ts) and the difficulty ramp.
 */
export const REGION_UNLOCK_LEVELS: Record<string, number> = {
  region_africa_cradle: 1,
  region_europe_mediterranean: 6,
  region_africa_sahara: 9,
  region_asia_silkroad: 12,
  region_asia_orient: 15,
  region_america_amazon: 18,
  region_africa_cape: 22,
  region_australia_outback: 26,
  region_america_pacific: 30,
  region_europe_boreal: 33,
  region_america_andes: 36,
  region_antarctica_glacier: 40,
};

export function getRegionUnlockLevel(regionId: string): number {
  return REGION_UNLOCK_LEVELS[regionId] ?? 1;
}

/** A region is open if the level allows it OR the player already has progress there (never take things away). */
export function isRegionUnlocked(regionId: string, level: number, solvedInRegion: number = 0): boolean {
  return solvedInRegion > 0 || level >= getRegionUnlockLevel(regionId);
}

/** Hint ladder by level (single progression ladder). */
export const HINT_UNLOCK_LEVELS: Record<HintType, number> = {
  letter: 1,
  check: 4,
  word: 8,
};

export function isHintUnlockedAtLevel(type: HintType, level: number): boolean {
  return level >= (HINT_UNLOCK_LEVELS[type] ?? 1);
}

/** Level at which the passport is introduced (badge dot). */
export const PASSPORT_REVEAL_LEVEL = 3;

export interface MapDecor {
  id: string;
  name: string;
  lore: string;
  level: number;
  /** lucide icon key, rendered by the map */
  icon: 'compass' | 'ship' | 'fish' | 'wind' | 'anchor' | 'scroll' | 'telescope' | 'crown';
  /** Position on the world map in % of width / height (ocean areas) */
  x: number;
  y: number;
}

/** Hand-drawn map ornaments earned with levels (fill the "reward desert"). */
export const MAP_DECOR: MapDecor[] = [
  {
    id: 'compass_rose',
    name: 'Роза ветров',
    lore: 'Указывает путь сквозь туман неведения. Стрелка всегда держится истины.',
    level: 7,
    icon: 'compass',
    x: 8,
    y: 80,
  },
  {
    id: 'galleon',
    name: 'Галеон первооткрывателей',
    lore: 'Корабль первой экспедиции Гильдии. На таких парусах открывали новые берега.',
    level: 11,
    icon: 'ship',
    x: 30,
    y: 58,
  },
  {
    id: 'sea_serpent',
    name: 'Морской змей',
    lore: 'Легендарный змей со старинных гравюр, сторожащий границу неизведанных вод.',
    level: 14,
    icon: 'fish',
    x: 92,
    y: 62,
  },
  {
    id: 'wind_face',
    name: 'Дух западного ветра',
    lore: 'Попутный бриз, надувающий паруса странников и развеивающий сомнения.',
    level: 17,
    icon: 'wind',
    x: 4,
    y: 30,
  },
  {
    id: 'anchor',
    name: 'Якорь гильдии',
    lore: 'Символ надежной гавани и твердости духа исследователя после долгих странствий.',
    level: 21,
    icon: 'anchor',
    x: 64,
    y: 86,
  },
  {
    id: 'cartouche',
    name: 'Картуш Атласа',
    lore: 'Хранит старинную печать мастера, начертавшего первые меридианы этой карты.',
    level: 24,
    icon: 'scroll',
    x: 86,
    y: 12,
  },
  {
    id: 'telescope',
    name: 'Подзорная труба',
    lore: 'Подзорная труба из полированной латуни помогает разглядеть скрытые тайны слов.',
    level: 28,
    icon: 'telescope',
    x: 48,
    y: 92,
  },
  {
    id: 'golden_crown',
    name: 'Золотая корона карты',
    lore: 'Венчает Атлас мастера, когда все тайны континентов сошлись воедино.',
    level: 50,
    icon: 'crown',
    x: 50,
    y: 4,
  },
];

export function getUnlockedDecor(level: number): MapDecor[] {
  return MAP_DECOR.filter((d) => level >= d.level);
}

export interface LevelUnlocks {
  regions: string[];
  hints: HintType[];
  decor: MapDecor[];
  passport: boolean;
}

/** Everything (besides lenses / inks) that a given level unlocks. */
export function getLevelUnlocks(level: number): LevelUnlocks {
  return {
    regions: Object.entries(REGION_UNLOCK_LEVELS)
      .filter(([, lvl]) => lvl === level && lvl > 1)
      .map(([id]) => id),
    hints: (Object.entries(HINT_UNLOCK_LEVELS) as [HintType, number][])
      .filter(([, lvl]) => lvl === level && lvl > 1)
      .map(([t]) => t),
    decor: MAP_DECOR.filter((d) => d.level === level),
    passport: level === PASSPORT_REVEAL_LEVEL,
  };
}

// ---------------------------------------------------------------------------
// Warm days (a streak that pauses, never resets)
// ---------------------------------------------------------------------------

export function applyWarmDay(
  state: { warmDays?: number; lastPlayDay?: string },
  today: string
): { warmDays: number; lastPlayDay: string; isNewDay: boolean } {
  const warm = state.warmDays ?? 0;
  if (state.lastPlayDay === today) return { warmDays: warm, lastPlayDay: today, isNewDay: false };
  return { warmDays: warm + 1, lastPlayDay: today, isNewDay: true };
}

/** Whole local days between two YYYY-MM-DD keys (b - a), never negative. */
export function daysBetween(a: string, b: string): number {
  const pa = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const pb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  if (!Number.isFinite(pa) || !Number.isFinite(pb)) return 0;
  return Math.max(0, Math.round((pb - pa) / 86400000));
}

/** Russian plural helper: plural(5, ['лупа','лупы','луп']) → 'луп'. */
export function plural(n: number, forms: [string, string, string]): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

/**
 * src/services/storageService.ts
 *
 * Central Persistence for CrossWorld v2 with Mobile Resilience.
 * Strictly adheres to PROJECT.md — Storage Schema (crossworld_save_v2).
 * Dual-writes to localStorage and asynchronously syncs with platform.saveData (Capacitor Preferences / SharedPreferences).
 * In load(): If localStorage is empty (e.g. after WebView cache clear), hydrates from platform.loadData.
 *
 * Schema v2 is extended with OPTIONAL fields only (fully backward compatible):
 *  - hints: cozy hint wallet ("Лупы картографа") state
 *  - lastRegionId: last region the player opened (drives the map "Продолжить" CTA)
 */

import { platform } from './platform';
import { PlayerProgressionState, DEFAULT_PROGRESSION_STATE } from '../progression/types';
import {
  EngagementState,
  DEFAULT_ENGAGEMENT_STATE,
  DEFAULT_DAILY_QUESTS,
  DailyQuestId,
} from '../progression/engagementTypes';

/** Persistent state of the cozy hint economy. See src/progression/hintService.ts for rules. */
export interface HintWalletState {
  /** Current number of hint lenses (🔍) */
  balance: number;
  /** Words solved towards the next free lens (0..jarSize-1) */
  jar: number;
  /** Local day key (YYYY-MM-DD) when the daily gift was last claimed */
  dailyGiftDay: string;
  /** Local day key for the ad counters below */
  adsDay: string;
  /** Rewarded ads watched on adsDay */
  adsToday: number;
  /** "On the house" pity grants given on adsDay (ad failed / unavailable) */
  pityToday: number;
}

/** Persistent state of the soft energy pool ("Свечи картографа"). */
export interface EnergyState {
  /** Current available energy units (0..max) */
  current: number;
  /** Epoch ms of last regeneration tick */
  lastRegenAtMs: number;
}

export interface CrossWorldSaveData {
  version: 2;
  solvedWordsByRegion: Record<string, string[]>; // regionId -> array of solved wordIds
  audioMuted: boolean;
  /** Optional: player's chosen display name for greetings & passport */
  playerName?: string;
  /** Optional: IDs of achievements already claimed */
  claimedAchievements?: string[];
  /** Optional: hint wallet (absent in legacy saves → defaults applied) */
  hints?: HintWalletState;
  /** Optional: soft energy pool for opening new chapters/pages */
  energy?: EnergyState;
  /** Optional: pages already unlocked with energy per region (page 0 is always free) */
  unlockedPagesByRegion?: Record<string, number[]>;
  /** Optional: last opened region id */
  lastRegionId?: string;
  /** Optional: player progression (level, xp, clean solves, ink) */
  progression?: PlayerProgressionState;
  /** Optional: retention quests, daily word, streak, combo, guest passes, ad telemetry */
  engagement?: EngagementState;
}

export const STORAGE_KEY = 'crossworld_save_v2';

export const STARTING_HINT_BALANCE = 2;
export const MAX_ENERGY = 10;

export const DEFAULT_ENERGY_STATE: EnergyState = {
  current: MAX_ENERGY,
  lastRegenAtMs: 0,
};

export const DEFAULT_HINT_WALLET: HintWalletState = {
  balance: STARTING_HINT_BALANCE,
  jar: 0,
  dailyGiftDay: '',
  adsDay: '',
  adsToday: 0,
  pityToday: 0,
};

export const DEFAULT_SAVE_DATA: CrossWorldSaveData = {
  version: 2,
  solvedWordsByRegion: {},
  audioMuted: false,
};

const toNonNegInt = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

/** Sanitize an arbitrary hint wallet payload. Returns undefined if absent. */
export function normalizeHintWallet(raw: unknown): HintWalletState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<HintWalletState>;
  return {
    balance: toNonNegInt(r.balance, STARTING_HINT_BALANCE),
    jar: toNonNegInt(r.jar, 0),
    dailyGiftDay: typeof r.dailyGiftDay === 'string' ? r.dailyGiftDay : '',
    adsDay: typeof r.adsDay === 'string' ? r.adsDay : '',
    adsToday: toNonNegInt(r.adsToday, 0),
    pityToday: toNonNegInt(r.pityToday, 0),
  };
}

/** Sanitize player progression payload. Returns undefined if absent. */
export function normalizeProgression(raw: unknown): PlayerProgressionState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<PlayerProgressionState>;
  const out: PlayerProgressionState = {
    xp: toNonNegInt(r.xp, 0),
    level: Math.max(1, toNonNegInt(r.level, 1)),
    cleanSolvesCount: toNonNegInt(r.cleanSolvesCount, 0),
    selectedInk: typeof r.selectedInk === 'string' && r.selectedInk.trim() ? r.selectedInk.trim() : 'amber',
  };
  if (r.pagesCompleted !== undefined) out.pagesCompleted = toNonNegInt(r.pagesCompleted, 0);
  if (typeof r.introSeen === 'boolean') out.introSeen = r.introSeen;
  if (typeof r.passportUnread === 'boolean') out.passportUnread = r.passportUnread;
  if (r.warmDays !== undefined) out.warmDays = toNonNegInt(r.warmDays, 0);
  if (typeof r.lastPlayDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastPlayDay)) out.lastPlayDay = r.lastPlayDay;
  return out;
}

/** Sanitize engagement state payload. Returns undefined if absent. */
export function normalizeEngagement(raw: unknown): EngagementState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<EngagementState>;
  const qRaw = (r.quests && typeof r.quests === 'object' ? r.quests : {}) as Partial<EngagementState['quests']>;
  const validQuestIds = new Set<string>(['solve_3', 'clean_3', 'solve_10']);
  const claimedIds = Array.isArray(qRaw.claimedIds)
    ? qRaw.claimedIds.filter((id): id is DailyQuestId => typeof id === 'string' && validQuestIds.has(id))
    : [];

  return {
    day: typeof r.day === 'string' ? r.day : '',
    quests: {
      wordsSolved: toNonNegInt(qRaw.wordsSolved, 0),
      cleanSolved: toNonNegInt(qRaw.cleanSolved, 0),
      claimedIds,
      grandChestClaimed: Boolean(qRaw.grandChestClaimed),
      grandChestDoubled: Boolean(qRaw.grandChestDoubled),
    },
    dailyWordSolvedDay: typeof r.dailyWordSolvedDay === 'string' ? r.dailyWordSolvedDay : '',
    dailyWordRevealedIndices: Array.isArray(r.dailyWordRevealedIndices)
      ? r.dailyWordRevealedIndices.filter((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)
      : [],
    dailyStreakDays: toNonNegInt(r.dailyStreakDays, 0),
    bestStreakDays: toNonNegInt(r.bestStreakDays, 0),
    lastStreakDay: typeof r.lastStreakDay === 'string' ? r.lastStreakDay : '',
    restorableStreakDays: toNonNegInt(r.restorableStreakDays, 0),
    cratesOpenedToday: toNonNegInt(r.cratesOpenedToday, 0),
    currentCombo: toNonNegInt(r.currentCombo, 0),
    bestCombo: toNonNegInt(r.bestCombo, 0),
    guestPassDay: typeof r.guestPassDay === 'string' ? r.guestPassDay : '',
    guestPassRegions: Array.isArray(r.guestPassRegions)
      ? r.guestPassRegions.filter((s) => typeof s === 'string' && s.length > 0)
      : [],
    interstitialDay: typeof r.interstitialDay === 'string' ? r.interstitialDay : '',
    interstitialsToday: toNonNegInt(r.interstitialsToday, 0),
    lastInterstitialAtMs: toNonNegInt(r.lastInterstitialAtMs, 0),
    lastRewardedAtMs: toNonNegInt(r.lastRewardedAtMs, 0),
    totalRewardedAds: toNonNegInt(r.totalRewardedAds, 0),
    attRequested: Boolean(r.attRequested),
  };
}

/** Sanitize soft energy state payload. Returns undefined if absent. */
export function normalizeEnergy(raw: unknown): EnergyState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<EnergyState>;
  return {
    current: Math.min(MAX_ENERGY, toNonNegInt(r.current, MAX_ENERGY)),
    lastRegenAtMs: toNonNegInt(r.lastRegenAtMs, 0),
  };
}

/** Sanitize unlocked pages map (regionId -> unique non-negative page indices). */
export function normalizeUnlockedPages(raw: unknown): Record<string, number[]> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, number[]> = {};
  for (const [regionId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(val)) {
      const unique = Array.from(
        new Set(val.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0))
      );
      if (unique.length > 0) out[regionId] = unique;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Sanitize player display name (trimmed, collapsed spaces, max 24 chars). */
export function normalizePlayerName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Single source of truth for turning any parsed payload (localStorage, platform storage,
 * legacy saves) into a clean CrossWorldSaveData. Always returns fresh objects (no aliasing).
 */
export function normalizeSaveData(raw: unknown): CrossWorldSaveData {
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<CrossWorldSaveData>;
  const solvedSrc =
    parsed.solvedWordsByRegion && typeof parsed.solvedWordsByRegion === 'object' ? parsed.solvedWordsByRegion : {};
  const solved: Record<string, string[]> = {};
  for (const [regionId, ids] of Object.entries(solvedSrc)) {
    if (Array.isArray(ids)) solved[regionId] = ids.filter((id) => typeof id === 'string');
  }
  const data: CrossWorldSaveData = {
    version: 2,
    solvedWordsByRegion: solved,
    audioMuted: typeof parsed.audioMuted === 'boolean' ? parsed.audioMuted : false,
  };
  const playerName = normalizePlayerName(parsed.playerName);
  if (playerName) data.playerName = playerName;
  if (Array.isArray(parsed.claimedAchievements)) {
    const unique = Array.from(
      new Set(parsed.claimedAchievements.filter((id): id is string => typeof id === 'string' && id.length > 0))
    );
    if (unique.length > 0) data.claimedAchievements = unique;
  }
  const hints = normalizeHintWallet(parsed.hints);
  if (hints) data.hints = hints;
  const energy = normalizeEnergy(parsed.energy);
  if (energy) data.energy = energy;
  const unlockedPages = normalizeUnlockedPages(parsed.unlockedPagesByRegion);
  if (unlockedPages) data.unlockedPagesByRegion = unlockedPages;
  if (typeof parsed.lastRegionId === 'string' && parsed.lastRegionId) data.lastRegionId = parsed.lastRegionId;
  const progression = normalizeProgression(parsed.progression);
  if (progression) data.progression = progression;
  const engagement = normalizeEngagement(parsed.engagement);
  if (engagement) data.engagement = engagement;
  return data;
}

/** Deep-ish clone so callers can never mutate the in-memory cache by accident. */
function cloneSaveData(data: CrossWorldSaveData): CrossWorldSaveData {
  return normalizeSaveData(data);
}

export class StorageService {
  private memoryData: CrossWorldSaveData = normalizeSaveData(DEFAULT_SAVE_DATA);
  private lastRawJson: string | null = null;
  private hasWriteFailed = false;
  private isHydrating = false;
  private hydrationPromise: Promise<CrossWorldSaveData | null> | null = null;

  /**
   * Safely obtain localStorage reference without throwing in sandboxed iframes.
   */
  private getStorage(): Storage | null {
    try {
      if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
        return (globalThis as any).localStorage;
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
      if (typeof localStorage !== 'undefined') {
        return localStorage;
      }
    } catch {
      // Sandboxed iframe or permission denied
      return null;
    }
    return null;
  }

  /**
   * Helper to check if data object has any solved words or non-default state.
   */
  private countSolved(data: CrossWorldSaveData): number {
    let total = 0;
    for (const ids of Object.values(data.solvedWordsByRegion || {})) {
      total += Array.isArray(ids) ? ids.length : 0;
    }
    return total;
  }

  private hasProgress(data: CrossWorldSaveData): boolean {
    return (
      this.countSolved(data) > 0 ||
      Boolean(data.playerName) ||
      Boolean(data.claimedAchievements?.length) ||
      Boolean(data.hints) ||
      Boolean(data.energy) ||
      Boolean(data.unlockedPagesByRegion) ||
      Boolean(data.lastRegionId) ||
      Boolean(data.progression) ||
      Boolean(data.engagement)
    );
  }

  /** Fallback when localStorage is unavailable/empty: return memory copy and kick off hydration. */
  private memoryFallback(): CrossWorldSaveData {
    if (!this.hasProgress(this.memoryData)) {
      this.triggerAsyncHydration();
    }
    return cloneSaveData(this.memoryData);
  }

  /**
   * Asynchronously hydrate save data from platform native storage (Preferences / SharedPreferences).
   * Called when localStorage is empty (e.g. following WebView cache purge).
   */
  public async hydrateFromPlatform(): Promise<CrossWorldSaveData | null> {
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }
    this.isHydrating = true;
    this.hydrationPromise = (async () => {
      try {
        const nativeData = await platform.loadData(STORAGE_KEY);
        if (nativeData) {
          const parsed = typeof nativeData === 'string' ? JSON.parse(nativeData) : nativeData;
          if (parsed && typeof parsed === 'object') {
            const hydratedData = normalizeSaveData(parsed);
            const storage = this.getStorage();
            let existingRaw: string | null = null;
            try {
              existingRaw = storage?.getItem(STORAGE_KEY) ?? null;
            } catch {}

            // Never clobber newer localStorage progress with a stale native snapshot
            if (existingRaw) {
              try {
                const existing = normalizeSaveData(JSON.parse(existingRaw));
                if (
                  this.countSolved(existing) >= this.countSolved(hydratedData) &&
                  this.hasProgress(existing)
                ) {
                  return null;
                }
              } catch {}
            } else if (
              this.hasProgress(this.memoryData) &&
              this.countSolved(this.memoryData) >= this.countSolved(hydratedData)
            ) {
              return null;
            }

            const serialized = JSON.stringify(hydratedData);
            this.memoryData = cloneSaveData(hydratedData);
            this.lastRawJson = serialized;
            // Write back to localStorage so subsequent synchronous reads immediately hit localStorage
            if (storage) {
              try {
                storage.setItem(STORAGE_KEY, serialized);
                this.hasWriteFailed = false;
              } catch {}
            }
            return hydratedData;
          }
        }
        return null;
      } catch (err) {
        console.warn('[StorageService] Error hydrating from platform storage:', err);
        return null;
      } finally {
        this.isHydrating = false;
        this.hydrationPromise = null;
      }
    })();
    return this.hydrationPromise;
  }

  /**
   * Non-blocking trigger for asynchronous platform hydration.
   */
  public triggerAsyncHydration(): void {
    if (this.isHydrating) return;
    this.hydrateFromPlatform().catch((err) => {
      console.warn('[StorageService] Background platform hydration failed:', err);
    });
  }

  /**
   * Load entire save data from localStorage, in-memory fallback, or hydrate from platform storage.
   * If localStorage is empty (e.g. after WebView cache clear), triggers hydration from platform.loadData('crossworld_save_v2').
   */
  public load(): CrossWorldSaveData {
    const storage = this.getStorage();
    if (!storage || this.hasWriteFailed) {
      return this.memoryFallback();
    }

    try {
      let raw: string | null = null;
      try {
        raw = storage.getItem(STORAGE_KEY);
      } catch (e) {
        console.warn('[StorageService] Access to localStorage.getItem blocked:', e);
        return this.memoryFallback();
      }

      if (!raw) {
        // localStorage is empty (e.g. fresh start or after WebView cache clear)!
        this.lastRawJson = null;
        return this.memoryFallback();
      }

      // Fast path: skip JSON.parse + double normalization when raw string is unchanged
      if (raw === this.lastRawJson) {
        return cloneSaveData(this.memoryData);
      }

      // Parse + migrate/fallback in one place
      const data = normalizeSaveData(JSON.parse(raw));
      this.memoryData = cloneSaveData(data);
      this.lastRawJson = raw;
      return data;
    } catch (e) {
      console.warn('[StorageService] Failed to parse save data, using default:', e);
      return this.memoryFallback();
    }
  }

  /**
   * Asynchronous load that guarantees platform hydration completes if localStorage is empty.
   */
  public async loadAsync(): Promise<CrossWorldSaveData> {
    const local = this.load();
    const storage = this.getStorage();
    let hasLocal = false;
    try {
      if (storage && storage.getItem(STORAGE_KEY)) {
        hasLocal = true;
      }
    } catch {}

    if (hasLocal || this.hasProgress(local)) {
      return local;
    }

    const hydrated = await this.hydrateFromPlatform();
    return hydrated || local;
  }

  /**
   * Persist entire save data.
   * Dual-writes to localStorage and asynchronously syncs with platform.saveData('crossworld_save_v2', data).
   */
  public save(data: CrossWorldSaveData): boolean {
    const clean = normalizeSaveData(data);
    this.memoryData = cloneSaveData(clean);
    const serialized = JSON.stringify(clean);
    const storage = this.getStorage();
    let localSuccess = true;
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, serialized);
        this.lastRawJson = serialized;
        this.hasWriteFailed = false;
      } catch (e) {
        console.error('[StorageService] Failed to write localStorage:', e);
        this.hasWriteFailed = true;
        localSuccess = false;
      }
    }

    // Dual-write: asynchronously sync with native platform storage (Preferences / SharedPreferences)
    try {
      platform.saveData(STORAGE_KEY, clean).catch((err) => {
        console.warn('[StorageService] Background platform saveData failed:', err);
      });
    } catch (e) {
      console.warn('[StorageService] platform.saveData call failed:', e);
    }

    return localSuccess;
  }

  /**
   * Get dictionary mapping each regionId to its array of solved wordIds.
   */
  public getSolvedWordsByRegion(): Record<string, string[]> {
    const current = this.load();
    return current.solvedWordsByRegion;
  }

  /**
   * Mark a word as solved within a region.
   */
  public setWordSolved(regionId: string, wordId: string): void {
    const current = this.load();
    if (!current.solvedWordsByRegion[regionId]) {
      current.solvedWordsByRegion[regionId] = [];
    }
    if (!current.solvedWordsByRegion[regionId].includes(wordId)) {
      current.solvedWordsByRegion[regionId].push(wordId);
      this.save(current);
    }
  }

  /**
   * Alias for setWordSolved with return value.
   */
  public recordWordSolved(regionId: string, wordId: string): CrossWorldSaveData {
    this.setWordSolved(regionId, wordId);
    return this.load();
  }

  /**
   * Alias for setWordSolved.
   */
  public markWordSolved(regionId: string, wordId: string): void {
    this.setWordSolved(regionId, wordId);
  }

  /**
   * Get solved word IDs for a single region.
   */
  public getSolvedWords(regionId: string): string[] {
    return this.getSolvedWordsByRegion()[regionId] || [];
  }

  /**
   * Total number of solved words across all regions (drives the explorer rank).
   */
  public getTotalSolvedCount(): number {
    return Object.values(this.getSolvedWordsByRegion()).reduce((sum, ids) => sum + ids.length, 0);
  }

  /**
   * Reset all progress across all regions, preserving user's audio mute preference.
   * The hint wallet and last region are reset too (fresh journey).
   */
  public resetProgress(): void {
    const current = this.load();
    current.solvedWordsByRegion = {};
    delete current.hints;
    delete current.energy;
    delete current.unlockedPagesByRegion;
    delete current.claimedAchievements;
    delete current.lastRegionId;
    delete current.progression;
    delete current.engagement;
    this.save(current);
  }

  /**
   * Alias for resetProgress.
   */
  public resetAllProgress(): void {
    this.resetProgress();
  }

  /**
   * Check if audio is muted.
   */
  public getAudioMuted(): boolean {
    return this.load().audioMuted;
  }

  /**
   * Alias for getAudioMuted.
   */
  public isAudioMuted(): boolean {
    return this.getAudioMuted();
  }

  /**
   * Persist audio mute preference.
   */
  public setAudioMuted(muted: boolean): CrossWorldSaveData {
    const current = this.load();
    current.audioMuted = muted;
    this.save(current);
    return this.load();
  }

  public getPlayerName(): string {
    return this.load().playerName || '';
  }

  public setPlayerName(name: string): string {
    const current = this.load();
    const cleaned = normalizePlayerName(name);
    if (cleaned) current.playerName = cleaned;
    else delete current.playerName;
    this.save(current);
    return cleaned || '';
  }

  public getClaimedAchievements(): string[] {
    const list = this.load().claimedAchievements;
    return Array.isArray(list) ? [...list] : [];
  }

  public addClaimedAchievement(achievementId: string): void {
    if (!achievementId) return;
    const current = this.load();
    const list = current.claimedAchievements ? [...current.claimedAchievements] : [];
    if (!list.includes(achievementId)) {
      list.push(achievementId);
      current.claimedAchievements = list;
      this.save(current);
    }
  }

  /**
   * Soft energy pool ("Свечи картографа").
   */
  public getEnergy(): EnergyState {
    return { ...(this.load().energy || DEFAULT_ENERGY_STATE) };
  }

  public setEnergy(energy: EnergyState): EnergyState {
    const current = this.load();
    current.energy = normalizeEnergy(energy) || { ...DEFAULT_ENERGY_STATE };
    this.save(current);
    return { ...current.energy };
  }

  public getUnlockedPages(regionId: string): number[] {
    const list = this.load().unlockedPagesByRegion?.[regionId];
    return Array.isArray(list) ? [...list] : [];
  }

  public addUnlockedPage(regionId: string, pageIndex: number): void {
    if (pageIndex < 0) return;
    const current = this.load();
    const map = current.unlockedPagesByRegion ? { ...current.unlockedPagesByRegion } : {};
    const list = map[regionId] ? [...map[regionId]] : [];
    if (!list.includes(pageIndex)) {
      list.push(pageIndex);
      map[regionId] = list;
      current.unlockedPagesByRegion = map;
      this.save(current);
    }
  }

  /**
   * Hint wallet (defaults applied for legacy saves / fresh players).
   */
  public getHintWallet(): HintWalletState {
    return { ...(this.load().hints || DEFAULT_HINT_WALLET) };
  }

  /**
   * Persist hint wallet state.
   */
  public setHintWallet(wallet: HintWalletState): HintWalletState {
    const current = this.load();
    current.hints = normalizeHintWallet(wallet) || { ...DEFAULT_HINT_WALLET };
    this.save(current);
    return { ...current.hints };
  }

  /**
   * Last opened region id (or null if none yet).
   */
  public getLastRegionId(): string | null {
    return this.load().lastRegionId || null;
  }

  /**
   * Remember last opened region id.
   */
  public setLastRegionId(regionId: string): void {
    const current = this.load();
    if (current.lastRegionId === regionId) return;
    current.lastRegionId = regionId;
    this.save(current);
  }

  /**
   * Player progression (level, xp, clean solves, selected ink).
   */
  public getProgression(): PlayerProgressionState {
    return { ...(this.load().progression || DEFAULT_PROGRESSION_STATE) };
  }

  /**
   * Persist player progression.
   */
  public setProgression(prog: PlayerProgressionState): PlayerProgressionState {
    const current = this.load();
    current.progression = normalizeProgression(prog) || { ...DEFAULT_PROGRESSION_STATE };
    this.save(current);
    return { ...current.progression };
  }

  /**
   * Engagement & retention state (daily quests, daily word, streak, guest passes, ad telemetry).
   */
  public getEngagement(): EngagementState {
    const current = this.load().engagement;
    if (!current) {
      return {
        ...DEFAULT_ENGAGEMENT_STATE,
        quests: { ...DEFAULT_DAILY_QUESTS, claimedIds: [] },
        dailyWordRevealedIndices: [],
        guestPassRegions: [],
      };
    }
    return normalizeEngagement(current) || { ...DEFAULT_ENGAGEMENT_STATE, quests: { ...DEFAULT_DAILY_QUESTS, claimedIds: [] }, dailyWordRevealedIndices: [], guestPassRegions: [] };
  }

  /**
   * Persist engagement state.
   */
  public setEngagement(engagement: EngagementState): EngagementState {
    const current = this.load();
    current.engagement = normalizeEngagement(engagement) || {
      ...DEFAULT_ENGAGEMENT_STATE,
      quests: { ...DEFAULT_DAILY_QUESTS, claimedIds: [] },
      dailyWordRevealedIndices: [],
      guestPassRegions: [],
    };
    this.save(current);
    return this.getEngagement();
  }

  /**
   * Get completion statistics for a region.
   */
  public getRegionStats(regionId: string, totalWordsCount: number): {
    solvedCount: number;
    totalCount: number;
    percent: number;
    isCompleted: boolean;
  } {
    const solved = this.getSolvedWords(regionId).length;
    const total = Math.max(1, totalWordsCount);
    const percent = Math.min(100, Math.round((solved / total) * 100));
    return {
      solvedCount: solved,
      totalCount: total,
      percent,
      isCompleted: solved >= total,
    };
  }
}

export const storageService = new StorageService();

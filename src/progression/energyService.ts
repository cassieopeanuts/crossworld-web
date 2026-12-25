/**
 * src/progression/energyService.ts
 *
 * Soft Energy system ("Энергия экспедиции"):
 *  - Max 10 energy, regenerates +1 every 12 minutes (full refill in 2 hours).
 *  - Page 0 (first 12 words) of every region is ALWAYS free, and already-unlocked or
 *    already-started pages stay permanently free.
 *  - Unlocking a new page (pageIndex >= 1) costs 1 energy.
 *  - When energy is low/empty, players can wait for regeneration OR watch a Yandex
 *    Rewarded Video for +3 energy.
 */

import {
  storageService,
  EnergyState,
  MAX_ENERGY,
} from '../services/storageService';

export const ENERGY_CONFIG = {
  MAX: MAX_ENERGY,
  /** 12 minutes per energy unit (10 units = 2 hours to full) */
  REGEN_INTERVAL_MS: 12 * 60 * 1000,
  /** Energy cost to open a brand new page (page index >= 1) */
  PAGE_COST: 1,
  /** Energy restored per completed Yandex Rewarded Video */
  AD_REFILL: 3,
} as const;

export interface ReconciledEnergy {
  state: EnergyState;
  msUntilNext: number;
  changed: boolean;
}

/**
 * Pure helper: applies offline/elapsed time regeneration ticks up to MAX.
 */
export function reconcileEnergy(
  raw: EnergyState,
  nowMs: number = Date.now()
): ReconciledEnergy {
  const safeMax = ENERGY_CONFIG.MAX;
  const current = Math.max(0, Math.min(safeMax, Math.floor(raw.current)));

  if (current >= safeMax) {
    return {
      state: { current: safeMax, lastRegenAtMs: nowMs },
      msUntilNext: 0,
      changed: raw.current !== safeMax || raw.lastRegenAtMs !== nowMs,
    };
  }

  const anchor = raw.lastRegenAtMs > 0 && raw.lastRegenAtMs <= nowMs ? raw.lastRegenAtMs : nowMs;
  const elapsed = nowMs - anchor;
  const ticks = Math.floor(elapsed / ENERGY_CONFIG.REGEN_INTERVAL_MS);

  if (ticks <= 0) {
    const msUntilNext = Math.max(0, ENERGY_CONFIG.REGEN_INTERVAL_MS - elapsed);
    return {
      state: { current, lastRegenAtMs: anchor },
      msUntilNext,
      changed: raw.lastRegenAtMs !== anchor || raw.current !== current,
    };
  }

  const nextCurrent = Math.min(safeMax, current + ticks);
  if (nextCurrent >= safeMax) {
    return {
      state: { current: safeMax, lastRegenAtMs: nowMs },
      msUntilNext: 0,
      changed: true,
    };
  }

  const nextAnchor = anchor + ticks * ENERGY_CONFIG.REGEN_INTERVAL_MS;
  const msUntilNext = Math.max(0, ENERGY_CONFIG.REGEN_INTERVAL_MS - (nowMs - nextAnchor));
  return {
    state: { current: nextCurrent, lastRegenAtMs: nextAnchor },
    msUntilNext,
    changed: true,
  };
}

export function spendEnergy(
  raw: EnergyState,
  cost: number = ENERGY_CONFIG.PAGE_COST,
  nowMs: number = Date.now()
): EnergyState | null {
  const { state } = reconcileEnergy(raw, nowMs);
  const safeCost = Math.max(0, Math.floor(cost));
  if (state.current < safeCost) return null;

  const wasFull = state.current >= ENERGY_CONFIG.MAX;
  return {
    current: state.current - safeCost,
    lastRegenAtMs: wasFull ? nowMs : state.lastRegenAtMs,
  };
}

export function refillEnergy(
  raw: EnergyState,
  amount: number = ENERGY_CONFIG.AD_REFILL,
  nowMs: number = Date.now()
): EnergyState {
  const { state } = reconcileEnergy(raw, nowMs);
  const nextCurrent = Math.min(ENERGY_CONFIG.MAX, state.current + Math.max(0, Math.floor(amount)));
  return {
    current: nextCurrent,
    lastRegenAtMs: nextCurrent >= ENERGY_CONFIG.MAX ? nowMs : state.lastRegenAtMs,
  };
}

export function formatEnergyTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface EnergySnapshot {
  current: number;
  max: number;
  msUntilNext: number;
}

type Listener = (snapshot: EnergySnapshot) => void;

class EnergyService {
  private listeners = new Set<Listener>();

  getSnapshot(nowMs: number = Date.now()): EnergySnapshot {
    const raw = storageService.getEnergy();
    const { state, msUntilNext, changed } = reconcileEnergy(raw, nowMs);
    if (changed) {
      storageService.setEnergy(state);
    }
    return {
      current: state.current,
      max: ENERGY_CONFIG.MAX,
      msUntilNext,
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(nowMs: number = Date.now()): EnergySnapshot {
    const snap = this.getSnapshot(nowMs);
    this.listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[energyService] listener error:', err);
      }
    });
    return snap;
  }

  /**
   * Page 0 is always free. Pages already unlocked OR containing any solved word stay free.
   */
  isPageUnlocked(regionId: string, pageIndex: number, hasSolvedWordInPage: boolean = false): boolean {
    if (pageIndex <= 0 || hasSolvedWordInPage) return true;
    return storageService.getUnlockedPages(regionId).includes(pageIndex);
  }

  /**
   * Attempts to unlock a region page. Returns true if already unlocked or successfully paid.
   */
  tryUnlockPage(
    regionId: string,
    pageIndex: number,
    hasSolvedWordInPage: boolean = false,
    nowMs: number = Date.now()
  ): { unlocked: boolean; spent: boolean; snapshot: EnergySnapshot } {
    if (this.isPageUnlocked(regionId, pageIndex, hasSolvedWordInPage)) {
      return { unlocked: true, spent: false, snapshot: this.getSnapshot(nowMs) };
    }

    const next = spendEnergy(storageService.getEnergy(), ENERGY_CONFIG.PAGE_COST, nowMs);
    if (!next) {
      return { unlocked: false, spent: false, snapshot: this.getSnapshot(nowMs) };
    }

    storageService.setEnergy(next);
    storageService.addUnlockedPage(regionId, pageIndex);
    const snapshot = this.emit(nowMs);
    return { unlocked: true, spent: true, snapshot };
  }

  grantAdRefill(amount: number = ENERGY_CONFIG.AD_REFILL, nowMs: number = Date.now()): EnergySnapshot {
    const next = refillEnergy(storageService.getEnergy(), amount, nowMs);
    storageService.setEnergy(next);
    return this.emit(nowMs);
  }
}

export const energyService = new EnergyService();

/**
 * CrossWorld Modular Theme Engine - ThemeManager Singleton
 * Manages active theme, ephemeral 15-second live preview lifecycle, pub/sub, audio sync, and cloud saves.
 */

import { ThemeDefinition } from './types';
import { THEME_PRESETS } from './presets';
import { platform } from '../services/platform';
import { terrariaBgm } from '../utils/sound';

export type ThemeListener = (
  theme: ThemeDefinition,
  isPreview?: boolean,
  remainingMs?: number
) => void;

export class ThemeManager {
  public permanentThemeId: string = 'cozy';
  public previewThemeId: string | null = null;
  public previewExpiresAt: number = 0;

  private previewIntervalId: any = null;
  private listeners: Set<ThemeListener> = new Set();
  private ownedThemeIds: Set<string> = new Set(['cozy', 'space', 'eink']);

  constructor() {
    // Initial audio setup will trigger on first user interaction
  }

  /**
   * Derive the currently active theme (preview overrides permanent if active and not expired)
   */
  public getActiveTheme(): ThemeDefinition {
    if (this.previewThemeId && Date.now() < this.previewExpiresAt) {
      return THEME_PRESETS[this.previewThemeId] || THEME_PRESETS['cozy'] || THEME_PRESETS['space'];
    }
    return THEME_PRESETS[this.permanentThemeId] || THEME_PRESETS['cozy'] || THEME_PRESETS['space'];
  }

  /**
   * Whether a live preview is currently active
   */
  public isPreviewing(): boolean {
    return this.previewThemeId !== null && Date.now() < this.previewExpiresAt;
  }

  /**
   * Remaining preview duration in milliseconds
   */
  public getRemainingPreviewMs(): number {
    if (!this.isPreviewing()) return 0;
    return Math.max(0, this.previewExpiresAt - Date.now());
  }

  /**
   * Start a 15-second ephemeral live preview on canvas with zero page reload
   * Supports both milliseconds (>60) and seconds (<=60).
   */
  public startPreview(themeId: string, durationInput: number = 15000): void {
    const targetTheme = THEME_PRESETS[themeId];
    if (!targetTheme) {
      // Unknown theme, ignore or fallback safely
      return;
    }

    // Convert seconds to milliseconds if small positive number (<= 60)
    let durationMs = durationInput;
    if (durationInput > 0 && durationInput <= 60) {
      durationMs = durationInput * 1000;
    }

    // Clear any active timer ticker
    if (this.previewIntervalId !== null) {
      clearInterval(this.previewIntervalId);
      this.previewIntervalId = null;
    }

    // If duration is <= 0, immediate expiry/revert
    if (durationMs <= 0) {
      this.cancelPreview();
      return;
    }

    this.previewThemeId = themeId;
    this.previewExpiresAt = Date.now() + durationMs;

    // Adapt procedural audio soundscape to preview theme
    this.syncAudioToCurrentTheme();
    this.notifyListeners(true, durationMs);

    // High precision ticker for smooth countdown bar
    this.previewIntervalId = setInterval(() => {
      const remaining = this.previewExpiresAt - Date.now();
      if (remaining <= 0) {
        this.cancelPreview();
      } else {
        this.notifyListeners(true, remaining);
      }
    }, 100);
  }

  /**
   * Revert live preview back to permanent theme immediately
   */
  public cancelPreview(): void {
    if (this.previewIntervalId !== null) {
      clearInterval(this.previewIntervalId);
      this.previewIntervalId = null;
    }

    this.previewThemeId = null;
    this.previewExpiresAt = 0;

    // Restore permanent audio soundscape
    this.syncAudioToCurrentTheme();
    this.notifyListeners(false, 0);
  }

  /**
   * Commit the preview theme as the permanent theme
   */
  public confirmPreview(): void {
    if (this.previewThemeId) {
      const confirmedId = this.previewThemeId;
      this.cancelPreview();
      this.setPermanentTheme(confirmedId);
    }
  }

  /**
   * Set permanent theme, persist to Cloud / LocalStorage, and broadcast
   */
  public setPermanentTheme(themeId: string): void {
    if (!THEME_PRESETS[themeId]) return;

    this.permanentThemeId = themeId;
    this.ownedThemeIds.add(themeId);

    // Save to platform cloud storage
    platform.saveData('cw_active_theme', themeId).catch(() => {});
    platform.saveData('cw_owned_themes', JSON.stringify([...this.ownedThemeIds])).catch(() => {});

    this.syncAudioToCurrentTheme();
    this.notifyListeners(false, 0);
  }

  /**
   * Purchase or unlock theme via coins, platform currency, or level
   */
  public async buyTheme(themeId: string): Promise<boolean> {
    const theme = THEME_PRESETS[themeId];
    if (!theme) return false;

    if (this.isOwned(themeId)) {
      this.setPermanentTheme(themeId);
      return true;
    }

    // Trigger platform purchase if paid with hard currency
    if (theme.isPaid) {
      const res = await platform.buyItem(`theme_${themeId}`);
      if (!res.success) {
        return false;
      }
    }

    this.ownedThemeIds.add(themeId);
    this.setPermanentTheme(themeId);
    return true;
  }

  /**
   * Check if a theme is owned by the player
   */
  public isOwned(themeId: string): boolean {
    if (themeId === 'cozy' || themeId === 'space' || themeId === 'eink') return true;
    return this.ownedThemeIds.has(themeId);
  }

  /**
   * Get all currently owned theme IDs
   */
  public getOwnedThemeIds(): string[] {
    return Array.from(this.ownedThemeIds);
  }

  /**
   * Subscribe to theme change & preview countdown events
   */
  public subscribe(listener: ThemeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Load saved theme preferences from cloud storage
   */
  public async loadSavedThemes(): Promise<void> {
    try {
      const savedTheme = await platform.loadData('cw_active_theme');
      if (savedTheme && THEME_PRESETS[savedTheme]) {
        this.permanentThemeId = savedTheme;
      }

      const savedOwned = await platform.loadData('cw_owned_themes');
      if (savedOwned) {
        const parsed = JSON.parse(savedOwned);
        if (Array.isArray(parsed)) {
          parsed.forEach((id: string) => {
            if (THEME_PRESETS[id]) this.ownedThemeIds.add(id);
          });
        }
      }
      this.notifyListeners(false, 0);
    } catch {
      // Fallback cleanly to default cozy theme
    }
  }

  private syncAudioToCurrentTheme() {
    try {
      const active = this.getActiveTheme();
      if ((terrariaBgm as any).applyThemeAudio) {
        (terrariaBgm as any).applyThemeAudio(active.audio || active.soundPreset);
      }
    } catch {
      // Audio safety
    }
  }

  private notifyListeners(isPreview: boolean = false, remainingMs: number = 0) {
    const active = this.getActiveTheme();
    for (const listener of this.listeners) {
      try {
        listener(active, isPreview, remainingMs);
      } catch (err) {
        console.error('Error in theme listener:', err);
      }
    }
  }
}

export const themeManager = new ThemeManager();

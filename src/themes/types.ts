/**
 * CrossWorld Modular Theme Engine - Types & Contracts
 * Complies with SUBAGENTS_MASTER_SPEC_AND_ROADMAP.md § 2 & Cozy Aesthetic Transformation.
 */

export type SoundPresetType = 'space' | 'slavic' | 'academic' | 'cyber' | 'retro';

export interface ThemeCanvasColors {
  // World background & grid lines
  background: string;
  gridLines: string;

  // Cells Pass A: Backgrounds
  cellUnsolvedBg: string;
  cellUnsolvedActiveBg?: string;
  cellSolvedBg: string;
  cellSolvedActiveBg?: string;

  // Cells Pass B: Borders
  cellUnsolvedBorder: string;
  cellUnsolvedActiveBorder?: string;
  cellSolvedBorder: string;
  cellSolvedActiveBorder?: string;

  // Glyphs & Indicators Pass C
  cellLetterColor: string;
  cellLetterFont?: string;
  mysterySlotColor: string;
  mysterySlotFont?: string;
  cellIntersectionGlow: string;
  activeWordHalo: string;
  cursorTrailColor: string;

  // Active word beam
  activeWordBeamFill?: string;
  activeWordBeamStroke?: string;

  // Remote MMO Peers & Ghost Universe
  peerOutlineColor: string; // High contrast: #ffffff on dark themes, #000000 on light themes
  peerTextColor: string;
  peerPillBg?: string;

  // Low LOD Heatmap
  heatmapSolved?: string;
  heatmapUnsolved?: string;

  // MMO Celebration & Pulses
  pulseColorPrimary?: string;
  pulseColorSecondary?: string;
  celebrationSparkColors?: string[];

  // Tabletop tile extrusion (cozy style). Defaults: mahogany / forest green.
  tileBevel?: string;
  tileBevelSolved?: string;
  tileGlaze?: string;
  /** Biome id whose ornaments replace the generic herbarium decor in empty clearings */
  biomeOrnament?: string;
}

export interface ThemeUIColors {
  surfaceBg: string;
  surfaceHeaderBg?: string;
  surfaceCardBg?: string;
  textPrimary: string;
  textSecondary: string;
  textMuted?: string;
  accent: string;
  accentHover?: string;
  cardBorder: string;
  hudBg?: string;
  hudBorder?: string;
  hudTextColor?: string;
  badgeBg?: string;
  badgeTextColor?: string;
}

export interface ThemeAudioProfile {
  preset: SoundPresetType;
  baseTempo?: number;
  masterGainMultiplier?: number;
  filterCutoff?: number;
  reverbDecayTime?: number;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  subtitle?: string;
  description?: string;
  isPaid: boolean;
  unlockType?: 'free' | 'ad' | 'level' | 'hard_currency' | 'soft_currency';
  unlockLevel?: number;
  requiredLevel?: number;
  priceCoins?: number;   // Монеты Эрудита (Soft Currency)
  priceVotes?: number;   // Голоса ВК
  priceStars?: number;   // Telegram Stars
  priceOK?: number;      // OK OKi
  priceOki?: number;     // OK OKi alias
  priceRubles?: number;  // RuStore / Card
  priceRub?: number;     // RuStore alias
  previewGradient: string; // CSS linear-gradient for preview cards & swatches
  canvas: ThemeCanvasColors;
  ui: ThemeUIColors;
  soundPreset: SoundPresetType;
  audio?: ThemeAudioProfile;
  /** Biome skins (3D journey mode) keep their own palette in dark mode */
  fixedPalette?: boolean;
}

/**
 * Compatible alias with MASTER_SPEC § 2.1 ThemeColors interface
 */
export type ThemeColors = ThemeDefinition;

import { WordTier } from '../types';

export interface InkPreset {
  id: string;
  name: string;
  unlockLevel: number;
  activeColor: string; // Accent color for active word highlight
  activeCellBg: string; // Soft background for the active word's letters
  activeBorder: string; // Frame color
  description: string;
}

export const INK_PRESETS: InkPreset[] = [
  {
    id: 'amber',
    name: 'Золотой янтарь',
    unlockLevel: 1,
    activeColor: '#D4A359',
    activeCellBg: '#FEF3C7',
    activeBorder: '#D97706',
    description: 'Классический тёплый янтарь старинных атласов',
  },
  {
    id: 'sepia',
    name: 'Античная сепия',
    unlockLevel: 5,
    activeColor: '#8C6239',
    activeCellBg: '#F5ECE1',
    activeBorder: '#704824',
    description: 'Благородный оттенок выдержанных рукописей',
  },
  {
    id: 'jade',
    name: 'Лесной нефрит',
    unlockLevel: 10,
    activeColor: '#2D7D46',
    activeCellBg: '#E8F5E9',
    activeBorder: '#1E5A31',
    description: 'Глубокий изумруд заповедных лесов',
  },
  {
    id: 'lapis',
    name: 'Океанский лазурит',
    unlockLevel: 20,
    activeColor: '#1E6B96',
    activeCellBg: '#E1F0F8',
    activeBorder: '#124866',
    description: 'Морская лазурь Великих открытий',
  },
  {
    id: 'amethyst',
    name: 'Королевский аметист',
    unlockLevel: 30,
    activeColor: '#7E38B7',
    activeCellBg: '#F3E8FF',
    activeBorder: '#5B1E8A',
    description: 'Императорский пурпур античных мыслителей',
  },
];

export interface PlayerProgressionState {
  xp: number;
  level: number;
  cleanSolvesCount: number;
  selectedInk: string;
  /** Total completed pages (12-word chapters) across all regions → passport stamps */
  pagesCompleted?: number;
  /** First-launch pigeon letter was read */
  introSeen?: boolean;
  /** Something new in the passport (badge dot) */
  passportUnread?: boolean;
  /** Distinct days played — pauses, never resets */
  warmDays?: number;
  lastPlayDay?: string;
}

export const DEFAULT_PROGRESSION_STATE: PlayerProgressionState = {
  xp: 0,
  level: 1,
  cleanSolvesCount: 0,
  selectedInk: 'amber',
};

export interface LevelProgress {
  level: number;
  title: string;
  currentLevelXP: number;
  nextLevelXP: number;
  progressPercent: number;
  totalXP?: number;
  rewardLenses?: number;
}

export interface LevelUpEvent {
  oldLevel: number;
  newLevel: number;
  title: string;
  rewardLenses: number;
  unlockedInk?: InkPreset;
  /** Region ids opened by this level-up */
  unlockedRegions?: string[];
  /** Hint types opened by this level-up */
  unlockedHints?: string[];
  /** Map ornament names earned */
  unlockedDecor?: string[];
  /** Passport introduced */
  passportRevealed?: boolean;
}

// ---------------------------------------------------------------------------
// Legacy profile types preserved for backward compatibility
// ---------------------------------------------------------------------------
export interface PlayerProfile {
  xp: number;
  level: number;
  title: string;
  solvedCount: number;
  inkVials: number;
  adProgressForInk: number;
  level10RewardClaimed: boolean;
  comboStreak: number;
  coins?: number;
  lastLoginDate?: string;
  streakDays: number;
  streakFrozen?: boolean;
  dailyQuestDate?: string;
  hintsCount: number;
  hints?: number;
  vipUntil?: number;
  currentCampaignLevel?: number;
  highestCampaignLevel?: number;
  levelStars?: Record<number, number>;
  lastSolveTimestamp?: number;
}

export interface AddXPResult {
  updatedProfile: PlayerProfile;
  leveledUp: boolean;
  oldLevel: number;
  newLevel: number;
  unlockedCreatorReward: boolean;
}

export const DEFAULT_PLAYER_PROFILE: PlayerProfile = {
  xp: 0,
  level: 1,
  title: 'Странник слов',
  solvedCount: 0,
  inkVials: 0,
  adProgressForInk: 0,
  level10RewardClaimed: false,
  comboStreak: 0,
  coins: 0,
  lastLoginDate: undefined,
  streakDays: 1,
  streakFrozen: false,
  dailyQuestDate: undefined,
  hintsCount: 2,
  hints: 2,
  vipUntil: undefined,
  currentCampaignLevel: 1,
  highestCampaignLevel: 1,
  levelStars: {},
};

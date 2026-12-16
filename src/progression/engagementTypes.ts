/**
 * src/progression/engagementTypes.ts
 *
 * Pure data structures for CrossWorld's retention, daily habit loops,
 * combo streak bonuses, guest passes, and ad frequency telemetry.
 */

export type DailyQuestId = 'solve_3' | 'clean_3' | 'solve_10';

export interface DailyQuestProgress {
  /** Words solved today (for solve_3 and solve_10) */
  wordsSolved: number;
  /** Clean (hint-free) words solved today (for clean_3) */
  cleanSolved: number;
  /** Quest IDs already claimed today */
  claimedIds: DailyQuestId[];
  /** Whether the grand chest (all 3 quests completed) was claimed today */
  grandChestClaimed: boolean;
  /** Whether the grand chest reward was doubled via rewarded video */
  grandChestDoubled: boolean;
}

export interface EngagementState {
  /** Local YYYY-MM-DD key for daily resettable counters */
  day: string;
  /** Daily quests progress & claims */
  quests: DailyQuestProgress;
  /** YYYY-MM-DD of the most recent solved "Word of the Day" */
  dailyWordSolvedDay: string;
  /** Revealed letter indices for today's Word of the Day (resets when day changes) */
  dailyWordRevealedIndices: number[];
  /** Current Word-of-the-Day / daily habit streak (days) */
  dailyStreakDays: number;
  /** Longest streak achieved */
  bestStreakDays: number;
  /** YYYY-MM-DD of last streak increment */
  lastStreakDay: string;
  /** If player missed 1 day, stores previous streak (>1) eligible for 1-time video restore */
  restorableStreakDays: number;
  /** Supply Crate openings used today (1st free, 2nd & 3rd rewarded video) */
  cratesOpenedToday: number;
  /** Current in-session clean solve combo streak */
  currentCombo: number;
  /** Highest clean solve combo streak */
  bestCombo: number;
  /** Local YYYY-MM-DD key for active Biome Guest Passes */
  guestPassDay: string;
  /** Region IDs unlocked for today via rewarded video */
  guestPassRegions: string[];
  /** Local YYYY-MM-DD key for interstitial frequency cap */
  interstitialDay: string;
  /** Interstitial ads displayed today */
  interstitialsToday: number;
  /** Epoch ms of last interstitial ad */
  lastInterstitialAtMs: number;
  /** Epoch ms of last rewarded video completed (drives 5-min Interstitial Shield) */
  lastRewardedAtMs: number;
  /** Total rewarded videos watched lifetime */
  totalRewardedAds: number;
  /** Whether iOS ATT tracking prompt has already been requested */
  attRequested: boolean;
}

export const DEFAULT_DAILY_QUESTS: DailyQuestProgress = {
  wordsSolved: 0,
  cleanSolved: 0,
  claimedIds: [],
  grandChestClaimed: false,
  grandChestDoubled: false,
};

export const DEFAULT_ENGAGEMENT_STATE: EngagementState = {
  day: '',
  quests: { ...DEFAULT_DAILY_QUESTS, claimedIds: [] },
  dailyWordSolvedDay: '',
  dailyWordRevealedIndices: [],
  dailyStreakDays: 0,
  bestStreakDays: 0,
  lastStreakDay: '',
  restorableStreakDays: 0,
  cratesOpenedToday: 0,
  currentCombo: 0,
  bestCombo: 0,
  guestPassDay: '',
  guestPassRegions: [],
  interstitialDay: '',
  interstitialsToday: 0,
  lastInterstitialAtMs: 0,
  lastRewardedAtMs: 0,
  totalRewardedAds: 0,
  attRequested: false,
};

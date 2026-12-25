/**
 * src/progression/achievementsService.ts
 *
 * Player personalization, lifetime progress stats, and claimable achievements
 * with cozy rewards (lenses, energy, XP) balanced for Rewarded-Video-Only mode.
 */

import { storageService } from '../services/storageService';
import { progressionService } from './progressionService';
import { hintService } from './hintService';
import { energyService } from './energyService';
import { CONTINENTAL_REGIONS } from '../planet/regionsData';

export interface PlayerStats {
  totalWordsSolved: number;
  totalWordsCatalog: number;
  atlasPercent: number;
  pagesCompleted: number;
  regionsCompleted: number;
  totalRegions: number;
  cleanSolves: number;
  bestStreakDays: number;
  bestCombo: number;
  warmDays: number;
  totalRewardedAds: number;
  level: number;
}

export interface AchievementReward {
  lenses?: number;
  energy?: number;
  xp?: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  target: number;
  getValue: (stats: PlayerStats) => number;
  reward: AchievementReward;
  category: 'progress' | 'mastery' | 'support';
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_word',
    title: 'Первое слово',
    description: 'Отгадайте своё первое слово в Атласе',
    target: 1,
    getValue: (s) => s.totalWordsSolved,
    reward: { lenses: 1 },
    category: 'progress',
  },
  {
    id: 'words_25',
    title: 'Любознательный ум',
    description: 'Отгадайте 25 слов',
    target: 25,
    getValue: (s) => s.totalWordsSolved,
    reward: { xp: 150 },
    category: 'progress',
  },
  {
    id: 'words_100',
    title: 'Мастер словаря',
    description: 'Отгадайте 100 слов',
    target: 100,
    getValue: (s) => s.totalWordsSolved,
    reward: { lenses: 1, xp: 300 },
    category: 'progress',
  },
  {
    id: 'page_1',
    title: 'Первая глава',
    description: 'Завершите 1 страницу кроссворда',
    target: 1,
    getValue: (s) => s.pagesCompleted,
    reward: { xp: 100 },
    category: 'progress',
  },
  {
    id: 'page_10',
    title: 'Хроникёр Атласа',
    description: 'Завершите 10 страниц',
    target: 10,
    getValue: (s) => s.pagesCompleted,
    reward: { energy: 2, xp: 250 },
    category: 'progress',
  },
  {
    id: 'region_1',
    title: 'Покоритель континента',
    description: 'Полностью заполните 1 регион',
    target: 1,
    getValue: (s) => s.regionsCompleted,
    reward: { lenses: 2, xp: 500 },
    category: 'progress',
  },
  {
    id: 'clean_10',
    title: 'Чистое перо',
    description: 'Решите 10 слов без единой подсказки',
    target: 10,
    getValue: (s) => s.cleanSolves,
    reward: { lenses: 1 },
    category: 'mastery',
  },
  {
    id: 'combo_5',
    title: 'В потоке',
    description: 'Достигните серии ×5 слов без подсказок',
    target: 5,
    getValue: (s) => s.bestCombo,
    reward: { xp: 150 },
    category: 'mastery',
  },
  {
    id: 'streak_3',
    title: 'Три дня вместе',
    description: 'Сохраните серию «Слова дня» на 3 дня',
    target: 3,
    getValue: (s) => s.bestStreakDays,
    reward: { lenses: 1 },
    category: 'mastery',
  },
  {
    id: 'patron_3',
    title: 'Меценат Атласа',
    description: 'Посмотрите 3 видео в поддержку игры',
    target: 3,
    getValue: (s) => s.totalRewardedAds,
    reward: { lenses: 1, energy: 2 },
    category: 'support',
  },
  {
    id: 'patron_15',
    title: 'Покровитель Гильдии',
    description: 'Посмотрите 15 видео в поддержку игры',
    target: 15,
    getValue: (s) => s.totalRewardedAds,
    reward: { lenses: 2, energy: 3, xp: 300 },
    category: 'support',
  },
];

export interface AchievementStatus {
  def: AchievementDef;
  value: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
  percent: number;
}

/**
 * Pure time-aware personalized greeting.
 */
export function getPlayerGreeting(name: string, hour: number = new Date().getHours()): string {
  const clean = name.trim();
  let prefix = 'Добрый день';
  if (hour >= 5 && hour < 12) prefix = 'Доброе утро';
  else if (hour >= 18 && hour < 23) prefix = 'Добрый вечер';
  else if (hour >= 23 || hour < 5) prefix = 'Доброй ночи';
  return clean ? `${prefix}, ${clean}!` : `${prefix}!`;
}

export function formatAchievementReward(reward: AchievementReward): string {
  const parts: string[] = [];
  if (reward.lenses) parts.push(`+${reward.lenses} 🔍`);
  if (reward.energy) parts.push(`+${reward.energy} ⚡`);
  if (reward.xp) parts.push(`+${reward.xp} XP`);
  return parts.join(' · ');
}

export function collectPlayerStats(): PlayerStats {
  const solvedMap = storageService.getSolvedWordsByRegion();
  const prog = storageService.getProgression();
  const eng = storageService.getEngagement();

  const totalWordsSolved = Object.values(solvedMap).reduce((sum, ids) => sum + ids.length, 0);
  const totalWordsCatalog = CONTINENTAL_REGIONS.reduce((sum, r) => sum + r.wordsCount, 0);
  const regionsCompleted = CONTINENTAL_REGIONS.filter(
    (r) => (solvedMap[r.id]?.length ?? 0) >= r.wordsCount
  ).length;

  return {
    totalWordsSolved,
    totalWordsCatalog,
    atlasPercent:
      totalWordsCatalog > 0
        ? Math.min(100, Math.round((totalWordsSolved / totalWordsCatalog) * 1000) / 10)
        : 0,
    pagesCompleted: prog.pagesCompleted ?? 0,
    regionsCompleted,
    totalRegions: CONTINENTAL_REGIONS.length,
    cleanSolves: prog.cleanSolvesCount,
    bestStreakDays: eng.bestStreakDays ?? 0,
    bestCombo: eng.bestCombo ?? 0,
    warmDays: prog.warmDays ?? 0,
    totalRewardedAds: eng.totalRewardedAds ?? 0,
    level: prog.level,
  };
}

export function getAchievementStatuses(stats: PlayerStats = collectPlayerStats()): AchievementStatus[] {
  const claimedSet = new Set(storageService.getClaimedAchievements());
  return ACHIEVEMENTS.map((def) => {
    const value = Math.max(0, def.getValue(stats));
    const completed = value >= def.target;
    const claimed = claimedSet.has(def.id);
    const percent = Math.min(100, Math.round((Math.min(value, def.target) / Math.max(1, def.target)) * 100));
    return {
      def,
      value,
      completed,
      claimed,
      claimable: completed && !claimed,
      percent,
    };
  });
}

export function countClaimableAchievements(): number {
  return getAchievementStatuses().filter((s) => s.claimable).length;
}

export function claimAchievement(id: string): AchievementReward | null {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return null;

  const claimedSet = new Set(storageService.getClaimedAchievements());
  if (claimedSet.has(id)) return null;

  const stats = collectPlayerStats();
  if (def.getValue(stats) < def.target) return null;

  storageService.addClaimedAchievement(id);

  if (def.reward.lenses && def.reward.lenses > 0) {
    hintService.grantBonus(def.reward.lenses, 'level');
  }
  if (def.reward.energy && def.reward.energy > 0) {
    energyService.grantAdRefill(def.reward.energy);
  }
  if (def.reward.xp && def.reward.xp > 0) {
    progressionService.grantBonusXP(def.reward.xp);
  }

  return def.reward;
}

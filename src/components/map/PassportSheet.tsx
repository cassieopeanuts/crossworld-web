import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Feather,
  Check,
  Lock,
  Sparkles,
  BookOpen,
  Compass,
  Award,
  Trophy,
  Flame,
  Film,
  Map as MapIcon,
  FileText,
  Pencil,
} from 'lucide-react';
import {
  progressionService,
  getCozyLevelReward,
} from '../../progression/progressionService';
import {
  collectPlayerStats,
  getAchievementStatuses,
  claimAchievement,
  formatAchievementReward,
  getPlayerGreeting,
} from '../../progression/achievementsService';
import { INK_PRESETS, InkPreset, LevelProgress } from '../../progression/types';
import { storageService } from '../../services/storageService';
import { energyService } from '../../progression/energyService';
import { hintService } from '../../progression/hintService';
import { sounds } from '../../utils/sound';
import { platform } from '../../services/platform';
import { LensIcon } from '../LensIcon';

export interface PassportSheetProps {
  onClose: () => void;
  onNameChange?: (name: string) => void;
}

const EXIT_MS = 220;

export const PassportSheet: React.FC<PassportSheetProps> = ({ onClose, onNameChange }) => {
  const [closing, setClosing] = useState(false);
  const [progState, setProgState] = useState(() => progressionService.getState());
  const [progress, setProgress] = useState<LevelProgress>(() => progressionService.getProgress());
  const [lenses, setLenses] = useState(() => hintService.getWallet().balance);
  const [playerName, setPlayerName] = useState(() => storageService.getPlayerName());
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(() => storageService.getPlayerName());
  const [stats, setStats] = useState(() => collectPlayerStats());
  const [achievements, setAchievements] = useState(() => getAchievementStatuses());
  const [claimToast, setClaimToast] = useState<string | null>(null);
  const editingNameRef = useRef(editingName);
  editingNameRef.current = editingName;
  const closeTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshStatsAndAchievements = useCallback(() => {
    const nextStats = collectPlayerStats();
    setStats(nextStats);
    setAchievements(getAchievementStatuses(nextStats));
  }, []);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(onClose, EXIT_MS);
  }, [closing, onClose]);

  useEffect(() => {
    const unsubProg = progressionService.subscribe((next) => {
      setProgState(next);
      setProgress(progressionService.getProgress());
      refreshStatsAndAchievements();
    });
    const unsubHint = hintService.subscribe((evt) => {
      setLenses(evt.wallet.balance);
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingNameRef.current) requestClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      unsubProg();
      unsubHint();
      window.removeEventListener('keydown', onKey);
    };
  }, [requestClose, refreshStatsAndAchievements]);

  const nextReward = getCozyLevelReward(progress.level + 1);

  const handleSelectInk = (ink: InkPreset) => {
    if (progress.level < ink.unlockLevel) return;
    progressionService.selectInk(ink.id);
  };

  const handleSaveName = () => {
    const saved = storageService.setPlayerName(draftName);
    setPlayerName(saved);
    setDraftName(saved);
    setEditingName(false);
    onNameChange?.(saved);
  };

  const handleClaim = (id: string, title: string) => {
    const energyBefore = energyService.getSnapshot();
    const reward = claimAchievement(id);
    if (!reward) return;
    try {
      sounds.playVictoryFanfare();
      platform.hapticFeedback?.('success');
    } catch {}
    refreshStatsAndAchievements();
    const energyCapped =
      Boolean(reward.energy) && energyBefore.current >= energyBefore.max;
    setClaimToast(
      energyCapped
        ? `${title}: ${formatAchievementReward(reward)} (энергия уже полна)`
        : `${title}: ${formatAchievementReward(reward)}`
    );
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setClaimToast(null), 2600);
  };

  const claimableCount = achievements.filter((a) => a.claimable).length;
  const completedCount = achievements.filter((a) => a.completed).length;

  return (
    <div
      data-map-ui
      data-testid="passport-sheet"
      className="absolute inset-0 z-40 flex items-end justify-center pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Паспорт исследователя"
    >
      {/* Backdrop */}
      <div
        data-testid="passport-sheet-backdrop"
        onClick={requestClose}
        className={`absolute inset-0 bg-[#2D2620]/30 dark:bg-black/50 ${closing ? 'cw-fade-out' : 'cw-fade-in'}`}
      />

      {/* Panel */}
      <div
        className={`relative w-full max-w-[520px] max-h-[88vh] overflow-y-auto rounded-t-[28px] bg-[#FFFDF9] dark:bg-[#1F1913] border-t border-x border-[#E4DDD0] dark:border-[#3A322C] shadow-[0_-10px_40px_rgba(45,38,32,0.22)] px-5 pt-2.5 pb-[calc(24px+var(--safe-bottom))] ${
          closing ? 'cw-sheet-down' : 'cw-sheet-up'
        }`}
      >
        {/* Grabber */}
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#E0D6C6] dark:bg-[#3E342B]" />

        {/* Close Button */}
        <button
          type="button"
          aria-label="Закрыть"
          data-testid="passport-sheet-close"
          onClick={requestClose}
          className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full text-[#8C7A6B] dark:text-[#A69B8D] hover:bg-[#F4EFE6] dark:hover:bg-[#2A231D] active:scale-95 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header: Personalized Greeting + Antique Passport Emblem */}
        <div className="flex items-center gap-3 pr-10">
          <div className="w-14 h-14 shrink-0 rounded-2xl flex items-center justify-center border bg-[#FFF8EA] dark:bg-[#2A2116] border-[#D4A359] text-[#9A7333] dark:text-[#E8C27F] shadow-sm">
            <Compass className="w-7 h-7 text-[#BD6346] dark:text-[#E2A053]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-serif text-[11px] uppercase tracking-wider text-[#BD6346] dark:text-[#E2A053] font-bold">
              {getPlayerGreeting(playerName)}
            </span>

            {editingName ? (
              <div className="flex items-center gap-1.5 mt-0.5">
                <input
                  type="text"
                  data-testid="passport-name-input"
                  autoFocus
                  maxLength={24}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                    if (e.key === 'Escape') {
                      setDraftName(playerName);
                      setEditingName(false);
                    }
                  }}
                  placeholder="Ваше имя"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#F7F3EB] dark:bg-[#16110D] border border-[#D4A359] text-[14px] font-serif font-bold text-[#2D2620] dark:text-[#F7F2EC] outline-none select-text"
                />
                <button
                  type="button"
                  data-testid="passport-name-save"
                  onClick={handleSaveName}
                  className="w-8 h-8 rounded-lg bg-[#4A6B53] text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Сохранить имя"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="font-serif font-bold text-[21px] leading-tight text-[#2D2620] dark:text-[#F7F2EC] truncate">
                  {playerName || progress.title}
                </h2>
                <button
                  type="button"
                  data-testid="passport-edit-name"
                  onClick={() => {
                    setDraftName(playerName);
                    setEditingName(true);
                  }}
                  title="Изменить имя"
                  aria-label="Изменить имя"
                  className="p-1 rounded-full text-[#8C7A6B] hover:text-[#BD6346] hover:bg-[#F4EFE6] dark:hover:bg-[#2A231D] transition cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="font-serif italic text-[12.5px] text-[#7A6B5D] dark:text-[#BFAF9F] truncate">
              {progress.title} · Уровень {progress.level} · {progress.totalXP} XP
            </div>
          </div>
        </div>

        {/* Claim Toast */}
        {claimToast && (
          <div className="mt-3 rounded-xl bg-[#E8F0EA] dark:bg-[#243428] border border-[#4A6B53]/40 px-3.5 py-2 text-[13px] font-serif font-bold text-[#2C4C3B] dark:text-[#9BC4A3] text-center">
            {claimToast}
          </div>
        )}

        {/* Level XP Progress Bar */}
        <div className="mt-4 p-3.5 rounded-2xl bg-[#F7F3EB] dark:bg-[#271F18] border border-[#EBE2D4] dark:border-[#382D22]">
          <div className="flex items-center justify-between text-[13px] mb-1.5 font-serif">
            <span className="text-[#5C5248] dark:text-[#CFC4B6]">
              Прогресс уровня: <span className="font-bold text-[#2D2620] dark:text-[#F7F2EC]">{progress.currentLevelXP}</span> / {progress.nextLevelXP} XP
            </span>
            <span className="font-bold text-[#BD6346] dark:text-[#E2A053]">
              {progress.progressPercent}%
            </span>
          </div>

          <div className="relative h-3 w-full rounded-full bg-[#E5DCD0] dark:bg-[#3A2E24] overflow-hidden shadow-[inset_0_1px_2px_rgba(45,38,32,0.18)]">
            <div
              className="relative h-full rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${Math.max(progress.progressPercent, progress.progressPercent > 0 ? 4 : 0)}%`,
                background: 'linear-gradient(90deg, #EDC071 0%, #C98B3A 100%)',
              }}
            >
              <div className="absolute inset-x-1 top-[2px] h-[3px] rounded-full bg-white/45" />
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-[11.5px] text-[#8C7A6B] dark:text-[#A69B8D]">
            <span>Следующий ранг: Ур. {progress.level + 1}</span>
            <span className="flex items-center gap-1 font-semibold text-[#5C5248] dark:text-[#D4A359]">
              <Sparkles className="w-3 h-3 text-[#D4A359]" />
              {nextReward.lenses > 0 ? (
                <>
                  Награда: +{nextReward.lenses} <LensIcon size={14} />
                </>
              ) : (
                'Запас луп: ' + lenses
              )}
            </span>
          </div>
        </div>

        {/* Rich Progress Stats Grid (2x3) */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <BookOpen className="w-4 h-4 text-[#8C7A6B] dark:text-[#A69B8D] mb-1" />
            <span className="font-serif font-bold text-[16px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight">
              {stats.totalWordsSolved}
            </span>
            <span className="text-[10px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5 leading-tight">
              Слов ({stats.atlasPercent}%)
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <FileText className="w-4 h-4 text-[#BD6346] dark:text-[#E2A053] mb-1" />
            <span className="font-serif font-bold text-[16px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight">
              {stats.pagesCompleted}
            </span>
            <span className="text-[10px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5 leading-tight">
              Страниц пройдено
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <MapIcon className="w-4 h-4 text-[#4A6B53] dark:text-[#9BC4A3] mb-1" />
            <span className="font-serif font-bold text-[16px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight">
              {stats.regionsCompleted}/{stats.totalRegions}
            </span>
            <span className="text-[10px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5 leading-tight">
              Регионов 100%
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <Award className="w-4 h-4 text-[#2D7D46] dark:text-[#4ADE80] mb-1" />
            <span className="font-serif font-bold text-[16px] text-[#2D7D46] dark:text-[#4ADE80] leading-tight">
              {stats.cleanSolves}
            </span>
            <span className="text-[10px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5 leading-tight">
              Чистый разум
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <Flame className="w-4 h-4 text-[#C9733F] dark:text-[#E8B254] mb-1" />
            <span className="font-serif font-bold text-[16px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight">
              {stats.bestStreakDays} дн.
            </span>
            <span className="text-[10px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5 leading-tight">
              Серия · ×{stats.bestCombo}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <Film className="w-4 h-4 text-[#8A5A1F] dark:text-[#E2B777] mb-1" />
            <span className="font-serif font-bold text-[16px] text-[#8A5A1F] dark:text-[#E2B777] leading-tight">
              {stats.totalRewardedAds}
            </span>
            <span className="text-[10px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5 leading-tight">
              Видео просмотрено
            </span>
          </div>
        </div>

        {/* Achievements with Rewards */}
        <div className="mt-5" data-testid="passport-achievements">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#D4A359]" />
              <h3 className="font-serif font-bold text-[15px] text-[#2D2620] dark:text-[#F7F2EC]">
                Достижения
              </h3>
            </div>
            <span className="text-[11.5px] font-medium text-[#8C7A6B] dark:text-[#A69B8D]">
              {completedCount}/{achievements.length}
              {claimableCount > 0 ? ` · ${claimableCount} готово` : ''}
            </span>
          </div>

          <div className="space-y-2">
            {achievements.map((a) => (
              <div
                key={a.def.id}
                data-testid={`achievement-${a.def.id}`}
                className={`p-3 rounded-2xl border transition-all ${
                  a.claimable
                    ? 'bg-[#FFF8EA] dark:bg-[#2A2116] border-[#D4A359] shadow-xs'
                    : a.claimed
                      ? 'bg-[#F2F6F3] dark:bg-[#1E2720] border-[#4A6B53]/30'
                      : 'bg-[#FFFDF9] dark:bg-[#231B14] border-[#EDE3D3] dark:border-[#3A2E24]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-serif font-bold text-[13.5px] text-[#2D2620] dark:text-[#F7F2EC] truncate">
                        {a.def.title}
                      </span>
                      <span className="text-[10.5px] font-semibold text-[#8A5A1F] dark:text-[#E2B777] shrink-0">
                        {formatAchievementReward(a.def.reward)}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#7A6B5D] dark:text-[#BFAF9F] leading-tight mt-0.5">
                      {a.def.description}
                    </div>
                  </div>

                  {a.claimable ? (
                    <button
                      type="button"
                      data-testid={`claim-achievement-${a.def.id}`}
                      onClick={() => handleClaim(a.def.id, a.def.title)}
                      className="shrink-0 px-3 h-9 rounded-full bg-[#BD6346] hover:bg-[#A9553A] text-white text-[12px] font-serif font-bold cursor-pointer active:scale-95 transition"
                    >
                      Забрать
                    </button>
                  ) : a.claimed ? (
                    <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#4A6B53] dark:text-[#9BC4A3]">
                      <Check className="w-3.5 h-3.5" />
                      Получено
                    </span>
                  ) : (
                    <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-[#8C7A6B] dark:text-[#A69B8D]">
                      {Math.min(a.value, a.def.target)}/{a.def.target}
                    </span>
                  )}
                </div>

                {!a.claimed && (
                  <div className="mt-2 h-1.5 w-full rounded-full bg-[#EAE1D2] dark:bg-[#352B22] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${a.percent}%`,
                        backgroundColor: a.claimable ? '#D4A359' : '#4A6B53',
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Ink Customization (Чернила картографа) */}
        <div className="mt-5">
          <div className="flex items-center gap-2 mb-2">
            <Feather className="w-4 h-4 text-[#BD6346] dark:text-[#E2A053]" />
            <h3 className="font-serif font-bold text-[15px] text-[#2D2620] dark:text-[#F7F2EC]">
              Чернила картографа
            </h3>
            <span className="text-[11px] text-[#8C7A6B] dark:text-[#A69B8D] italic">
              (подсветка слова)
            </span>
          </div>

          <div className="space-y-2">
            {INK_PRESETS.map((ink) => {
              const isUnlocked = progress.level >= ink.unlockLevel;
              const isSelected = progState.selectedInk === ink.id;

              return (
                <button
                  key={ink.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => handleSelectInk(ink)}
                  data-testid={`ink-option-${ink.id}`}
                  className={`w-full flex items-center justify-between p-3 rounded-2xl border transition-all text-left ${
                    isSelected
                      ? 'bg-[#FFF8EA] dark:bg-[#2A2116] border-[#D4A359] shadow-xs'
                      : isUnlocked
                        ? 'bg-[#FFFDF9] dark:bg-[#231B14] border-[#EDE3D3] dark:border-[#3A2E24] hover:bg-[#F9F5EE] dark:hover:bg-[#2A2219]'
                        : 'bg-[#F2ECE1]/50 dark:bg-[#1A140F]/50 border-transparent opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Color Swatch */}
                    <div
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center border shadow-xs"
                      style={{
                        backgroundColor: ink.activeColor,
                        borderColor: ink.activeBorder,
                      }}
                    >
                      {isSelected && <Check className="w-4 h-4 text-white drop-shadow-sm" />}
                    </div>

                    <div className="min-w-0">
                      <div className="font-serif font-bold text-[14px] text-[#2D2620] dark:text-[#F7F2EC] truncate">
                        {ink.name}
                      </div>
                      <div className="text-[11.5px] text-[#8C7A6B] dark:text-[#A69B8D] truncate">
                        {ink.description}
                      </div>
                    </div>
                  </div>

                  {/* Lock status or Selected badge */}
                  <div className="shrink-0 pl-2">
                    {isSelected ? (
                      <span className="text-[11px] font-bold text-[#D4A359] uppercase tracking-wider font-serif">
                        Выбрано
                      </span>
                    ) : !isUnlocked ? (
                      <span className="flex items-center gap-1 text-[11px] text-[#8C7A6B] dark:text-[#A69B8D] font-serif">
                        <Lock className="w-3 h-3" />
                        Ур. {ink.unlockLevel}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

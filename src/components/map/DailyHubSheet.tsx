import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Flame,
  Sparkles,
  Check,
  Gift,
  Play,
  Compass,
  BookOpen,
  Package,
  Award,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  engagementService,
  DAILY_QUESTS,
  GRAND_CHEST_REWARD,
  CRATE_DAILY_CAP,
  getDailyWordEntry,
  getQuestValue,
  isQuestCompleted,
  isGrandChestReady,
  type CrateReward,
} from '../../progression/engagementService';
import { dayKey } from '../../progression/hintService';
import { adManager } from '../../services/adManager';
import { platform } from '../../services/platform';
import { sounds } from '../../utils/sound';
import { LensIcon } from '../LensIcon';
import { plural } from '../../progression/journey';
import type { DailyQuestId } from '../../progression/engagementTypes';

export interface DailyHubSheetProps {
  onClose: () => void;
  initialTab?: 'word' | 'quests' | 'crate';
  onToast?: (message: string) => void;
}

const EXIT_MS = 220;

export const DailyHubSheet: React.FC<DailyHubSheetProps> = ({
  onClose,
  initialTab = 'word',
  onToast,
}) => {
  const today = useMemo(() => dayKey(), []);
  const [closing, setClosing] = useState(false);
  const [tab, setTab] = useState<'word' | 'quests' | 'crate'>(initialTab);
  const [eng, setEng] = useState(() => engagementService.getState(today));
  const [guess, setGuess] = useState('');
  const [wordFeedback, setWordFeedback] = useState<'idle' | 'wrong' | 'solved'>('idle');
  const [adBusy, setAdBusy] = useState(false);
  const [lastCrateReward, setLastCrateReward] = useState<CrateReward | null>(null);

  const dailyWord = useMemo(() => getDailyWordEntry(today), [today]);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, EXIT_MS);
  }, [closing, onClose]);

  useEffect(() => {
    const unsub = engagementService.subscribe((next) => setEng(next));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [requestClose]);

  const isDailyWordSolved = eng.dailyWordSolvedDay === today;
  const revealedSet = new Set(eng.dailyWordRevealedIndices);

  const handleSubmitDailyWord = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isDailyWordSolved || !guess.trim()) return;
    const res = engagementService.submitDailyWordAttempt(guess, today);
    if (res.correct) {
      setWordFeedback('solved');
      try {
        sounds.playVictoryFanfare();
        platform.hapticFeedback?.('success');
      } catch {}
      onToast?.(
        res.isSevenDayMilestone
          ? `7-й день серии! +${res.lensesAwarded} луп и +${res.xpAwarded} XP`
          : `Слово дня разгадано! +${res.lensesAwarded} лупы · +${res.xpAwarded} XP`
      );
    } else {
      setWordFeedback('wrong');
      try {
        platform.hapticFeedback?.('warning');
      } catch {}
      window.setTimeout(() => setWordFeedback('idle'), 900);
    }
  };

  const handleRevealDailyLetterAd = async () => {
    if (adBusy || isDailyWordSolved) return;
    setAdBusy(true);
    try {
      const { rewarded } = await adManager.showRewarded('daily_word_letter');
      if (rewarded) {
        const rev = engagementService.revealDailyWordLetter(today);
        if (rev) {
          sounds.playLetterCorrect();
          try {
            platform.hapticFeedback?.('medium');
          } catch {}
        }
      }
    } finally {
      setAdBusy(false);
    }
  };

  const handleRestoreStreakAd = async () => {
    if (adBusy || eng.restorableStreakDays < 2) return;
    setAdBusy(true);
    try {
      const { rewarded } = await adManager.showRewarded('streak_restore');
      if (rewarded) {
        const res = engagementService.restoreStreak(today);
        if (res) {
          sounds.playWordSolved();
          onToast?.(`Серия (${res.restoredDays} дн.) восстановлена! +1 лупа`);
        }
      }
    } finally {
      setAdBusy(false);
    }
  };

  const handleClaimQuest = (id: DailyQuestId) => {
    const res = engagementService.claimQuest(id, today);
    if (res) {
      sounds.playWordSolved();
      try {
        platform.hapticFeedback?.('success');
      } catch {}
      onToast?.(`Задание выполнено! +${res.lenses} луп · +${res.xp} XP`);
    }
  };

  const handleClaimGrandChest = async (doubled: boolean) => {
    if (!isGrandChestReady(eng.quests)) return;
    if (doubled) {
      if (adBusy) return;
      setAdBusy(true);
      try {
        const { rewarded } = await adManager.showRewarded('quest_chest_2x');
        if (!rewarded) return;
      } finally {
        setAdBusy(false);
      }
    }
    const res = engagementService.claimGrandChest(doubled, today);
    if (res) {
      sounds.playVictoryFanfare();
      try {
        platform.hapticFeedback?.('success');
      } catch {}
      onToast?.(`Сундук картографа! +${res.lenses} луп · +${res.xp} XP`);
    }
  };

  const handleOpenCrate = async (viaAd: boolean) => {
    if (eng.cratesOpenedToday >= CRATE_DAILY_CAP) return;
    if (viaAd) {
      if (adBusy) return;
      setAdBusy(true);
      try {
        const { rewarded } = await adManager.showRewarded('supply_crate');
        if (!rewarded) return;
      } finally {
        setAdBusy(false);
      }
    }
    const reward = engagementService.openSupplyCrate(viaAd, today);
    if (reward) {
      setLastCrateReward(reward);
      sounds.playWordSolved();
      try {
        platform.hapticFeedback?.('success');
      } catch {}
      onToast?.(`${reward.label}: +${reward.lenses} луп · +${reward.xp} XP`);
    }
  };

  const streakSlot = eng.dailyStreakDays % 7;
  const filledDots = eng.dailyStreakDays > 0 && streakSlot === 0 ? 7 : streakSlot;
  const chestReady = isGrandChestReady(eng.quests);
  const cratesLeft = Math.max(0, CRATE_DAILY_CAP - eng.cratesOpenedToday);

  return (
    <div
      data-map-ui
      data-testid="daily-hub-sheet"
      className="fixed inset-0 z-50 flex items-end justify-center pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Экспедиция дня"
    >
      <div
        onClick={requestClose}
        className={`absolute inset-0 bg-[#2D2620]/40 dark:bg-black/60 backdrop-blur-[2px] ${
          closing ? 'cw-fade-out' : 'cw-fade-in'
        }`}
      />

      <div
        className={`relative w-full max-w-[520px] max-h-[88vh] overflow-y-auto rounded-t-[28px] bg-[#FAF6EE] dark:bg-[#1F1913] border-t-2 border-x border-[#D8CFC0] dark:border-[#3A322C] shadow-[0_-12px_40px_rgba(28,16,8,0.34)] px-5 pt-2.5 ${
          closing ? 'cw-sheet-down' : 'cw-sheet-up'
        }`}
        style={{ paddingBottom: 'calc(1.4rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Grabber */}
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#D8CBB8] dark:bg-[#3E342B]" />

        <button
          type="button"
          aria-label="Закрыть"
          data-testid="daily-hub-close"
          onClick={requestClose}
          className="absolute top-3 right-3 w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#7A6B5D] dark:text-[#A69B8D] hover:bg-[#EFE6D6] dark:hover:bg-[#2A231D] active:scale-95 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pr-10">
          <div className="w-12 h-12 shrink-0 rounded-2xl bg-gradient-to-br from-[#BD6346] to-[#9E381B] text-white flex items-center justify-center shadow-sm">
            <Compass className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif font-bold text-[20px] leading-tight text-[#1E140C] dark:text-[#F7F2EC]">
              Дневник экспедиции
            </h2>
            <div className="flex items-center gap-2 text-[12.5px] text-[#6E5A46] dark:text-[#BFAF9F] mt-0.5">
              <span className="inline-flex items-center gap-1 font-semibold text-[#BD6346] dark:text-[#E2A053]">
                <Flame className="w-3.5 h-3.5 fill-current" />
                Серия: {eng.dailyStreakDays} {plural(eng.dailyStreakDays, ['день', 'дня', 'дней'])}
              </span>
              {eng.bestCombo >= 2 && (
                <span>· Рекорд потока: ×{eng.bestCombo}</span>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#EDE3D2] dark:bg-[#2A221B]">
          {[
            { id: 'word' as const, label: 'Слово дня', icon: BookOpen, dot: !isDailyWordSolved },
            {
              id: 'quests' as const,
              label: 'Задания',
              icon: Award,
              dot:
                chestReady ||
                DAILY_QUESTS.some(
                  (q) => isQuestCompleted(q.id, eng.quests) && !eng.quests.claimedIds.includes(q.id)
                ),
            },
            { id: 'crate' as const, label: 'Посылка', icon: Package, dot: eng.cratesOpenedToday === 0 },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`daily-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`relative flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl text-[13px] font-serif font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#FFFDF9] dark:bg-[#1A140F] text-[#1E140C] dark:text-[#F7F2EC] shadow-sm'
                    : 'text-[#6E5A46] dark:text-[#A69B8D] hover:text-[#1E140C]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.label}</span>
                {t.dot && (
                  <span className="w-2 h-2 rounded-full bg-[#BD6346] shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* =============================================================== */}
        {/* TAB 1: WORD OF THE DAY & 7-DAY STREAK                           */}
        {/* =============================================================== */}
        {tab === 'word' && (
          <div className="mt-4 space-y-3.5">
            {/* 7-day Streak Bar */}
            <div className="rounded-2xl bg-[#F2E9D8] dark:bg-[#271F18] border border-[#DFD2BC] dark:border-[#3A2E24] p-3.5">
              <div className="flex items-center justify-between text-[12px] mb-2">
                <span className="font-serif font-bold text-[#2D2620] dark:text-[#F7F2EC]">
                  7-дневный цикл экспедиции
                </span>
                <span className="font-semibold text-[#8A5A1F] dark:text-[#E2B777]">
                  День 7 = +5 луп
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                  const done = day <= filledDots;
                  const isTreasure = day === 7;
                  return (
                    <div
                      key={day}
                      className={`flex flex-col items-center justify-center py-2 rounded-xl border text-[11px] font-bold ${
                        done
                          ? 'bg-[#4A6B53] border-[#2E4A35] text-white'
                          : isTreasure
                            ? 'bg-[#FFF3D9] dark:bg-[#332717] border-[#D4A359] text-[#8A5A1F] dark:text-[#E2B777]'
                            : 'bg-[#FAF6EE] dark:bg-[#1E1813] border-[#D8CBB8] dark:border-[#3A2E24] text-[#7A6B5D]'
                      }`}
                    >
                      {done ? <Check className="w-3.5 h-3.5" /> : <span>{isTreasure ? '★7' : day}</span>}
                    </div>
                  );
                })}
              </div>

              {eng.restorableStreakDays >= 2 && (
                <button
                  type="button"
                  data-testid="restore-streak-ad"
                  disabled={adBusy}
                  onClick={handleRestoreStreakAd}
                  className="mt-3 w-full min-h-[48px] rounded-xl bg-[#BD6346] hover:bg-[#A9553A] text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {adBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                  <span>Восстановить серию ({eng.restorableStreakDays} дн.) за видео</span>
                </button>
              )}
            </div>

            {/* Word of the Day Card */}
            <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#DDD2BE] dark:border-[#3A2E24] p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-serif font-bold uppercase tracking-wider text-[#BD6346] dark:text-[#E2A053]">
                  <Sparkles className="w-3.5 h-3.5" />
                  Слово дня · {dailyWord.length} букв
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FBEFD9] dark:bg-[#3A2E20] px-2.5 py-0.5 text-[11.5px] font-bold text-[#8A5A1F] dark:text-[#E2B777]">
                  +2 <LensIcon size={13} /> · +{dailyWord.xp} XP
                </span>
              </div>

              <p className="font-serif font-bold text-[15.5px] leading-snug text-[#1E140C] dark:text-[#F7F2EC] mb-3">
                «{dailyWord.clue}»
              </p>

              {/* Letter tiles preview */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-3">
                {dailyWord.answer.split('').map((ch, idx) => {
                  const normalizedGuess = guess.trim().toUpperCase().replace(/Ё/g, 'Е');
                  const shownChar = isDailyWordSolved
                    ? ch
                    : revealedSet.has(idx)
                      ? ch
                      : normalizedGuess[idx] || '';
                  const locked = isDailyWordSolved || revealedSet.has(idx);
                  return (
                    <div
                      key={idx}
                      className={`w-9 h-10 rounded-lg border-2 flex items-center justify-center font-serif font-bold text-[17px] transition-colors ${
                        isDailyWordSolved
                          ? 'bg-[#D6EAD9] border-[#4A6B53] text-[#183824]'
                          : locked
                            ? 'bg-[#FBEFD9] border-[#D4A359] text-[#5C3412]'
                            : wordFeedback === 'wrong'
                              ? 'bg-[#FDECE8] border-[#C85A38] text-[#8E2A12]'
                              : 'bg-[#F4ECE0] dark:bg-[#2B231C] border-[#BFA98B] dark:border-[#4A3B2E] text-[#1E140C] dark:text-[#F7F2EC]'
                      }`}
                    >
                      {shownChar}
                    </div>
                  );
                })}
              </div>

              {isDailyWordSolved ? (
                <div className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#E8F0EA] dark:bg-[#243428] text-[#2C4C3B] dark:text-[#9BC4A3] font-serif font-bold text-[14px]">
                  <Check className="w-4 h-4" />
                  <span>Слово дня разгадано! Возвращайся завтра</span>
                </div>
              ) : (
                <form onSubmit={handleSubmitDailyWord} className="space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      data-testid="daily-word-input"
                      value={guess}
                      onChange={(e) => setGuess(e.target.value)}
                      maxLength={dailyWord.length + 2}
                      placeholder="Введите ответ..."
                      className="flex-1 min-w-0 h-12 px-3.5 rounded-xl bg-[#F4ECE0] dark:bg-[#19140F] border border-[#C8B292] dark:border-[#44372C] text-[#1E140C] dark:text-[#F7F2EC] font-serif font-bold text-[15px] uppercase tracking-wider focus:outline-none focus:border-[#BD6346]"
                    />
                    <button
                      type="submit"
                      data-testid="daily-word-submit"
                      className="px-4 h-12 rounded-xl bg-[#4A6B53] hover:bg-[#3A5642] text-white font-serif font-bold text-[14px] cursor-pointer active:scale-95 transition"
                    >
                      Проверить
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid="daily-word-hint-ad"
                    disabled={adBusy}
                    onClick={handleRevealDailyLetterAd}
                    className="w-full min-h-[48px] rounded-xl bg-[#FBEFD9] dark:bg-[#332717] border border-[#D4A359]/60 text-[#7A4B12] dark:text-[#E2B777] text-[13.5px] font-semibold flex items-center justify-center gap-2 hover:bg-[#F5E3C2] cursor-pointer disabled:opacity-60"
                  >
                    {adBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                    <span>Открыть букву за видео</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 2: DAILY QUESTS & 2x GRAND CHEST                            */}
        {/* =============================================================== */}
        {tab === 'quests' && (
          <div className="mt-4 space-y-2.5">
            {DAILY_QUESTS.map((q) => {
              const current = Math.min(q.target, getQuestValue(q.id, eng.quests));
              const completed = isQuestCompleted(q.id, eng.quests);
              const claimed = eng.quests.claimedIds.includes(q.id);
              const pct = Math.min(100, Math.round((current / q.target) * 100));

              return (
                <div
                  key={q.id}
                  data-testid={`quest-row-${q.id}`}
                  className="rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#E2D6C1] dark:border-[#3A2E24] p-3.5 flex items-center gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif font-bold text-[15px] text-[#1E140C] dark:text-[#F7F2EC]">
                        {q.title}
                      </span>
                      <span className="text-[12px] font-bold tabular-nums text-[#6E5A46] dark:text-[#BFAF9F]">
                        {current}/{q.target}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#7A6B5D] dark:text-[#A69B8D] mt-0.5">
                      {q.description}
                    </p>
                    <div className="mt-2 h-2 w-full rounded-full bg-[#EDE3D2] dark:bg-[#2F241C] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: completed ? '#4A6B53' : '#BD6346',
                        }}
                      />
                    </div>
                  </div>

                  {claimed ? (
                    <span className="shrink-0 w-24 h-11 rounded-xl bg-[#E8F0EA] dark:bg-[#243428] text-[#2C4C3B] dark:text-[#9BC4A3] text-[12px] font-bold flex items-center justify-center gap-1">
                      <Check className="w-4 h-4" />
                      Забрано
                    </span>
                  ) : completed ? (
                    <button
                      type="button"
                      data-testid={`claim-quest-${q.id}`}
                      onClick={() => handleClaimQuest(q.id)}
                      className="shrink-0 px-3.5 h-11 min-h-[44px] rounded-xl bg-[#BD6346] hover:bg-[#A9553A] text-white text-[12.5px] font-bold shadow-sm cursor-pointer active:scale-95 transition"
                    >
                      +{q.lenses} 🔍
                    </button>
                  ) : (
                    <span className="shrink-0 px-3 h-10 rounded-xl bg-[#F4ECE0] dark:bg-[#2C231B] text-[#7A6B5D] dark:text-[#B5A89B] text-[12px] font-bold flex items-center gap-1">
                      +{q.lenses} <LensIcon size={13} />
                    </span>
                  )}
                </div>
              );
            })}

            {/* Grand Chest Card */}
            <div className="mt-3 rounded-2xl bg-gradient-to-br from-[#FFF6E3] to-[#F3E1BE] dark:from-[#2C2216] dark:to-[#211910] border-2 border-[#D4A359] p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <Gift className="w-5 h-5 text-[#B84020] dark:text-[#E2A053]" />
                  <span className="font-serif font-bold text-[16px] text-[#1E140C] dark:text-[#F7F2EC]">
                    Сундук дня
                  </span>
                </div>
                <span className="text-[12.5px] font-bold text-[#8A5A1F] dark:text-[#E2B777]">
                  +{GRAND_CHEST_REWARD.lenses} 🔍 · +{GRAND_CHEST_REWARD.xp} XP
                </span>
              </div>

              {eng.quests.grandChestClaimed ? (
                <div className="py-2 text-center text-[13px] font-serif font-bold text-[#4A6B53] dark:text-[#9BC4A3]">
                  Сундук дня уже получен{eng.quests.grandChestDoubled ? ' (×2)!' : '!'}
                </div>
              ) : chestReady ? (
                <div className="flex flex-col sm:flex-row gap-2 mt-2">
                  <button
                    type="button"
                    data-testid="claim-grand-chest-2x"
                    disabled={adBusy}
                    onClick={() => handleClaimGrandChest(true)}
                    className="flex-1 min-h-[48px] rounded-xl bg-[#BD6346] hover:bg-[#A9553A] text-white text-[13.5px] font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    {adBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                    <span>Забрать ×2 (+{GRAND_CHEST_REWARD.lenses * 2} 🔍)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="claim-grand-chest"
                    disabled={adBusy}
                    onClick={() => handleClaimGrandChest(false)}
                    className="px-4 min-h-[48px] rounded-xl bg-white/80 dark:bg-[#2A2118] border border-[#C8B292] text-[#4A3422] dark:text-[#E5D8C7] text-[13px] font-semibold cursor-pointer"
                  >
                    Обычно (+{GRAND_CHEST_REWARD.lenses})
                  </button>
                </div>
              ) : (
                <p className="text-[12.5px] text-[#6E5540] dark:text-[#BFAF9F]">
                  Выполните все 3 задания дня, чтобы открыть сундук с удвоением награды.
                </p>
              )}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 3: SUPPLY CRATE                                             */}
        {/* =============================================================== */}
        {tab === 'crate' && (
          <div className="mt-4 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#DDD2BE] dark:border-[#3A2E24] p-5 text-center">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-[#FBEFD9] dark:bg-[#3A2E20] border border-[#D4A359] flex items-center justify-center text-[#BD6346] dark:text-[#E2B777] mb-3">
              <Package className="w-8 h-8" />
            </div>
            <h3 className="font-serif font-bold text-[18px] text-[#1E140C] dark:text-[#F7F2EC]">
              Посылка Гильдии
            </h3>
            <p className="text-[13px] text-[#6E5A46] dark:text-[#BFAF9F] mt-1">
              Первая посылка каждый день — бесплатно! Ещё 2 можно открыть за просмотр видео.
            </p>
            <div className="mt-2 text-[12px] font-semibold text-[#8A5A1F] dark:text-[#E2B777]">
              Осталось сегодня: {cratesLeft} из {CRATE_DAILY_CAP}
            </div>

            {lastCrateReward && (
              <div className="mt-3 rounded-xl bg-[#E8F0EA] dark:bg-[#243428] border border-[#4A6B53]/30 px-4 py-2.5 text-[13.5px] font-bold text-[#2C4C3B] dark:text-[#9BC4A3]">
                {lastCrateReward.label}: +{lastCrateReward.lenses} луп · +{lastCrateReward.xp} XP
              </div>
            )}

            <div className="mt-4">
              {cratesLeft <= 0 ? (
                <div className="py-3 rounded-xl bg-[#F2ECE0] dark:bg-[#2A221B] text-[13px] text-[#6E5A46] dark:text-[#A69B8D]">
                  Все посылки на сегодня открыты — ждём завтрашнего рейса!
                </div>
              ) : eng.cratesOpenedToday === 0 ? (
                <button
                  type="button"
                  data-testid="open-free-crate"
                  onClick={() => handleOpenCrate(false)}
                  className="w-full h-14 rounded-full bg-[#4A6B53] hover:bg-[#3A5642] text-white font-serif font-bold text-[16px] shadow-md cursor-pointer active:scale-95 transition"
                >
                  Открыть бесплатно
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="open-ad-crate"
                  disabled={adBusy}
                  onClick={() => handleOpenCrate(true)}
                  className="w-full h-14 rounded-full bg-[#BD6346] hover:bg-[#A9553A] text-white font-serif font-bold text-[15.5px] shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 active:scale-95 transition"
                >
                  {adBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-4.5 h-4.5 fill-current" />}
                  <span>Открыть посылку за видео</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

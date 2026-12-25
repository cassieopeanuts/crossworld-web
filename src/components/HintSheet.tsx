import React, { useEffect, useState } from 'react';
import { X, Search, SpellCheck, BookOpen, Play, Lock, Loader2, Moon } from 'lucide-react';
import type { HintWalletState } from '../services/storageService';
import {
  HINT_TYPES,
  HINT_ECONOMY,
  HintType,
  isHintUnlocked,
} from '../progression/hintService';
import { HINT_UNLOCK_LEVELS } from '../progression/journey';
import { progressionService } from '../progression/progressionService';
import { LensIcon } from './LensIcon';

export interface HintSheetProps {
  isOpen: boolean;
  onClose: () => void;
  wallet: HintWalletState;
  totalSolved: number;
  /** False when there is no active unsolved word (hints disabled) */
  canUseHints: boolean;
  onUseHint: (type: HintType) => void;
  onWatchAd: () => void;
  onWatchAdAndRevealLetter?: () => void;
  isAdLoading: boolean;
  adsLeftToday: number;
}

const HINT_ICONS: Record<HintType, React.ComponentType<{ className?: string }>> = {
  letter: Search,
  check: SpellCheck,
  word: BookOpen,
};

function pluralWords(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'слово';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'слова';
  return 'слов';
}

/**
 * Cozy bottom sheet with the hint ladder, the jar and an optional rewarded-ad refill.
 * Never blocks: the player can always close it and keep solving.
 */
export const HintSheet: React.FC<HintSheetProps> = ({
  isOpen,
  onClose,
  wallet,
  totalSolved,
  canUseHints,
  onUseHint,
  onWatchAd,
  onWatchAdAndRevealLetter,
  isAdLoading,
  adsLeftToday,
}) => {
  // Keep mounted during the exit animation
  const [rendered, setRendered] = useState(isOpen);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (isOpen) {
      setRendered(true);
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }
    setVisible(false);
    const t = setTimeout(() => setRendered(false), 220);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  if (!rendered) return null;

  const explorer = progressionService.getProgress();
  const jarLeft = HINT_ECONOMY.JAR_SIZE - wallet.jar;
  const isEmpty = wallet.balance === 0;
  const adsCapped = adsLeftToday <= 0;

  return (
    <div
      data-testid="hint-sheet"
      className="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Подсказки"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Закрыть"
        onClick={onClose}
        className={`absolute inset-0 bg-[#2D2620]/35 backdrop-blur-[3px] transition-opacity duration-200 cursor-default ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Panel */}
      <div
        className={`relative w-full max-w-md mx-auto rounded-t-[28px] bg-gradient-to-b from-[#F4ECDC] to-[#E6D5B8] dark:from-[#261E17] dark:to-[#1B1510] border-t-[3px] border-x-[2px] border-[#4A321E] dark:border-[#46382C] shadow-[0_-14px_44px_rgba(28,16,8,0.34)] px-5 pt-3 transition-transform duration-200 ease-out ${
          visible ? 'translate-y-0' : 'translate-y-full'
        }`}
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Grabber */}
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#8A6D4E] dark:bg-[#4A3B2E]" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-serif text-xl font-bold tracking-tight text-[#1E140C] dark:text-[#F2ECE4]">Подсказки</h2>
            <span
              data-testid="hint-balance"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#EAD6B3] dark:bg-[#3A2E20] border border-[#7A5430] dark:border-[#59442A] px-2.5 py-1 text-sm font-bold text-[#5C3412] dark:text-[#E2B777] shadow-[inset_0_1px_0_rgba(244,236,220,0.6)]"
            >
              <LensIcon size={16} />
              {wallet.balance}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть подсказки"
            className="flex items-center justify-center w-11 h-11 -mr-2 rounded-full text-[#5C4430] dark:text-[#B5A89B] hover:bg-[#E4D3B6] dark:hover:bg-[#2B241F] active:scale-95 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Jar */}
        <div className="mt-3 rounded-2xl bg-[#EFE3CC] dark:bg-[#25201C] border border-[#7A5838] dark:border-[#332B25] px-4 py-3 shadow-[0_2px_0_#4A3422]">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-serif font-bold text-[#1E140C] dark:text-[#F2ECE4]">Копилка</span>
            <span className="font-medium text-[#5C4430] dark:text-[#B5A89B]">
              ещё {jarLeft} {pluralWords(jarLeft)} — и +1 лупа
            </span>
          </div>
          <div className="mt-2 flex gap-1.5">
            {Array.from({ length: HINT_ECONOMY.JAR_SIZE }).map((_, i) => (
              <div
                key={i}
                className={`h-2 flex-1 rounded-full transition-all duration-300 ${
                  i < wallet.jar
                    ? 'bg-gradient-to-r from-[#C88A32] to-[#9E6418]'
                    : 'bg-[#D6C3A5] dark:bg-[#332B25]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Hint ladder */}
        <div className="mt-3 flex flex-col gap-2">
          {HINT_TYPES.map((def) => {
            const Icon = HINT_ICONS[def.type];
            const unlocked = isHintUnlocked(def.type, totalSolved, explorer.level);
            const affordable = wallet.balance >= def.cost;
            const enabled = unlocked && affordable && canUseHints;
            const unlockLevel = HINT_UNLOCK_LEVELS[def.type];
            return (
              <button
                key={def.type}
                type="button"
                data-testid={`hint-option-${def.type}`}
                disabled={!enabled}
                onClick={() => onUseHint(def.type)}
                className={`flex items-center gap-3 w-full min-h-[62px] rounded-2xl border px-3.5 py-2.5 text-left transition-all duration-150 active:scale-[0.99] ${
                  enabled
                    ? 'bg-[#F4ECDC] dark:bg-[#25201C] border-[#6E5036] dark:border-[#3A322C] hover:border-[#B84020] shadow-[0_2.5px_0_#382516] cursor-pointer'
                    : 'bg-[#E2D3B8] dark:bg-[#211D19] border-[#9C8266] dark:border-[#2C2621] opacity-70 cursor-not-allowed'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-10 h-10 rounded-full shrink-0 transition-colors ${
                    unlocked
                      ? 'bg-[#EAD6B3] text-[#5C3412] dark:bg-[#3A2E20] dark:text-[#E2B777] border border-[#7A5430] dark:border-[#59442A]'
                      : 'bg-[#D6C3A5] text-[#6E5A46] dark:bg-[#2C2621]'
                  }`}
                >
                  {unlocked ? <Icon className="w-5 h-5" /> : <Lock className="w-4.5 h-4.5" />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-[#1E140C] dark:text-[#F2ECE4]">{def.title}</span>
                  <span className="block text-[12.5px] text-[#5C4430] dark:text-[#B5A89B] truncate">
                    {unlocked
                      ? !canUseHints
                        ? 'Выберите нерешённое слово на сетке'
                        : def.description
                      : `Откроется на ${unlockLevel}-м уровне · или через ${Math.max(1, def.unlockAt - totalSolved)} ${pluralWords(Math.max(1, def.unlockAt - totalSolved))}`}
                  </span>
                </span>
                {unlocked && (
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold ${
                      def.cost === 0
                        ? 'bg-[#C4DFC8] text-[#183824] border border-[#244B33] dark:bg-[#2A382C] dark:text-[#9BC4A3]'
                        : affordable
                          ? 'bg-[#E5D4B7] text-[#2E1D10] border border-[#7A5838] dark:bg-[#2F2924] dark:text-[#DDD5CB]'
                          : 'bg-[#F0D2C4] text-[#8E2A12] dark:bg-[#3A231E] dark:text-[#E59885]'
                    }`}
                  >
                    {def.cost === 0 ? 'Бесплатно' : (
                      <span className="inline-flex items-center gap-1">{def.cost} <LensIcon size={15} /></span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Rewarded ad refill */}
        <div className="mt-4 space-y-2">
          {adsCapped ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-[#F2ECE4] dark:bg-[#25201C] border border-[#E4DDD0] dark:border-[#3A322C] px-4 py-3 text-[14px] text-[#5C4E42] dark:text-[#DDD5CB]">
              <Moon className="w-4 h-4 text-[#8A5A1F] dark:text-[#E2B777]" />
              На сегодня хватит — отдохни, завтра будет ещё
            </div>
          ) : (
            <>
              {isEmpty && canUseHints && onWatchAdAndRevealLetter && (
                <button
                  type="button"
                  data-testid="hint-instant-letter-ad"
                  onClick={onWatchAdAndRevealLetter}
                  disabled={isAdLoading}
                  className="flex items-center justify-center gap-2.5 w-full h-14 rounded-2xl text-[15px] font-semibold transition-all duration-150 active:scale-[0.99] disabled:opacity-70 cursor-pointer bg-gradient-to-r from-[#C88A32] to-[#BD6346] text-white shadow-[0_6px_18px_rgba(189,99,70,0.32)] hover:brightness-105"
                >
                  {isAdLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-4.5 h-4.5 fill-current" />}
                  <span>Открыть букву сейчас</span>
                  <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-bold bg-white/20 text-white">
                    +{Math.max(0, HINT_ECONOMY.AD_REWARD - 1)} <LensIcon size={14} className="ml-1" /> в запас
                  </span>
                </button>
              )}
              <button
                type="button"
                data-testid="hint-watch-ad"
                onClick={onWatchAd}
                disabled={isAdLoading}
                className={`flex items-center justify-center gap-2.5 w-full h-14 rounded-2xl text-[15px] font-semibold transition-all duration-150 active:scale-[0.99] disabled:opacity-70 cursor-pointer ${
                  isEmpty && !onWatchAdAndRevealLetter
                    ? 'bg-[#BD6346] text-white shadow-[0_6px_18px_rgba(189,99,70,0.32)] hover:bg-[#A9553A]'
                    : 'bg-white dark:bg-[#25201C] text-[#2D2620] dark:text-[#F2ECE4] border border-[#E4DDD0] dark:border-[#3A322C] hover:border-[#D4A359] shadow-[0_2px_8px_rgba(45,38,32,0.04)]'
                }`}
              >
                {isAdLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-4.5 h-4.5 fill-current" />}
                <span>Посмотреть видео</span>
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-bold ${isEmpty && !onWatchAdAndRevealLetter ? 'bg-white/20 text-white' : 'bg-[#FBEFD9] text-[#8A5A1F] dark:bg-[#3A2E20] dark:text-[#E2B777]'}`}>
                  +{HINT_ECONOMY.AD_REWARD} <LensIcon size={15} className="ml-1" />
                </span>
              </button>
            </>
          )}
        </div>

        {/* Explorer level footer (same progression as the map badge & passport) */}
        <p className="mt-3 text-center text-[12.5px] text-[#8C7A6B] dark:text-[#A69B8D] font-serif italic">
          Ур. {explorer.level} · {explorer.title} · до следующего уровня {Math.max(0, explorer.nextLevelXP - explorer.currentLevelXP)} XP
        </p>
      </div>
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import { X, Feather, Check, Lock, Sparkles, BookOpen, Compass, Award } from 'lucide-react';
import {
  progressionService,
  getCozyLevelReward,
} from '../../progression/progressionService';
import { INK_PRESETS, InkPreset, LevelProgress } from '../../progression/types';
import { storageService } from '../../services/storageService';
import { hintService } from '../../progression/hintService';
import { LensIcon } from '../LensIcon';

export interface PassportSheetProps {
  onClose: () => void;
}

const EXIT_MS = 220;

export const PassportSheet: React.FC<PassportSheetProps> = ({ onClose }) => {
  const [closing, setClosing] = useState(false);
  const [progState, setProgState] = useState(() => progressionService.getState());
  const [progress, setProgress] = useState<LevelProgress>(() => progressionService.getProgress());
  const [lenses, setLenses] = useState(() => hintService.getWallet().balance);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, EXIT_MS);
  }, [closing, onClose]);

  useEffect(() => {
    const unsubProg = progressionService.subscribe((next) => {
      setProgState(next);
      setProgress(progressionService.getProgress());
    });
    const unsubHint = hintService.subscribe((evt) => {
      setLenses(evt.wallet.balance);
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      unsubProg();
      unsubHint();
      window.removeEventListener('keydown', onKey);
    };
  }, [requestClose]);

  const totalWordsSolved = storageService.getTotalSolvedCount();
  const nextReward = getCozyLevelReward(progress.level + 1);

  const handleSelectInk = (ink: InkPreset) => {
    if (progress.level < ink.unlockLevel) return;
    progressionService.selectInk(ink.id);
  };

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
        className={`relative w-full max-w-[520px] max-h-[85vh] overflow-y-auto rounded-t-[28px] bg-[#FFFDF9] dark:bg-[#1F1913] border-t border-x border-[#E4DDD0] dark:border-[#3A322C] shadow-[0_-10px_40px_rgba(45,38,32,0.22)] px-5 pt-2.5 pb-[calc(24px+var(--safe-bottom))] ${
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
          className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full text-[#8C7A6B] dark:text-[#A69B8D] hover:bg-[#F4EFE6] dark:hover:bg-[#2A231D] active:scale-95 transition"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header: Antique Passport Emblem */}
        <div className="flex items-center gap-3 pr-10">
          <div className="w-14 h-14 shrink-0 rounded-2xl flex items-center justify-center border bg-[#FFF8EA] dark:bg-[#2A2116] border-[#D4A359] text-[#9A7333] dark:text-[#E8C27F] shadow-sm">
            <Compass className="w-7 h-7 text-[#BD6346] dark:text-[#E2A053]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-serif text-[11px] uppercase tracking-wider text-[#BD6346] dark:text-[#E2A053] font-bold">
                Паспорт исследователя
              </span>
            </div>
            <h2 className="font-serif font-bold text-[22px] leading-tight text-[#2D2620] dark:text-[#F7F2EC] truncate">
              {progress.title}
            </h2>
            <div className="font-serif italic text-[13px] text-[#7A6B5D] dark:text-[#BFAF9F]">
              Уровень {progress.level} · {progress.totalXP} очков опыта
            </div>
          </div>
        </div>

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
              Награда: +{nextReward.lenses} <LensIcon size={14} />
            </span>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <BookOpen className="w-4 h-4 text-[#8C7A6B] dark:text-[#A69B8D] mb-1" />
            <span className="font-serif font-bold text-[17px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight">
              {totalWordsSolved}
            </span>
            <span className="text-[10.5px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5">
              Слов решено
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <Award className="w-4 h-4 text-[#2D7D46] dark:text-[#4ADE80] mb-1" />
            <span className="font-serif font-bold text-[17px] text-[#2D7D46] dark:text-[#4ADE80] leading-tight">
              {progState.cleanSolvesCount}
            </span>
            <span className="text-[10.5px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5">
              Чистый разум
            </span>
          </div>

          <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#231B14] border border-[#EDE3D3] dark:border-[#3A2E24] text-center shadow-xs">
            <LensIcon size={18} className="mb-1" />
            <span className="font-serif font-bold text-[17px] text-[#BD6346] dark:text-[#E2A053] leading-tight">
              {lenses}
            </span>
            <span className="text-[10.5px] text-[#8C7A6B] dark:text-[#A69B8D] mt-0.5">
              Запас луп
            </span>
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

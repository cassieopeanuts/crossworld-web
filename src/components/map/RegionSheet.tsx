import React, { useEffect, useState, useCallback } from 'react';
import { X, Lock, Play, Loader2 } from 'lucide-react';
import { BiomeIcon } from '../atlas/BiomeIcons';
import { DifficultyDots } from './DifficultyDots';
import type { RegionLayoutNode } from '../FlatRegionMap';

export interface RegionSheetProps {
  region: RegionLayoutNode;
  solvedCount: number;
  onClose: () => void;
  onPlay: (regionId: string) => void;
  lockedUntilLevel?: number;
  onUnlockGuestPass?: (regionId: string) => Promise<void>;
  isUnlockingGuestPass?: boolean;
}

const EXIT_MS = 220;

/**
 * Bottom sheet with region details, opened by tapping a map pin.
 */
export const RegionSheet: React.FC<RegionSheetProps> = ({
  region,
  solvedCount,
  onClose,
  onPlay,
  lockedUntilLevel,
  onUnlockGuestPass,
  isUnlockingGuestPass = false,
}) => {
  const [closing, setClosing] = useState(false);
  const isLocked = typeof lockedUntilLevel === 'number';

  const total = region.wordsCount;
  const pct = total > 0 ? Math.min(100, Math.round((solvedCount / total) * 100)) : 0;
  const isComplete = total > 0 && solvedCount >= total;
  const isOceanic = region.id === 'region_antarctica_glacier';

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, EXIT_MS);
  }, [closing, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  return (
    <div
      data-map-ui
      data-testid="region-sheet"
      className="absolute inset-0 z-40 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={region.name}
    >
      {/* Backdrop */}
      <div
        data-testid="region-sheet-backdrop"
        onClick={requestClose}
        className={`absolute inset-0 bg-[#2D2620]/30 dark:bg-black/50 ${closing ? 'cw-fade-out' : 'cw-fade-in'}`}
      />

      {/* Panel */}
      <div
        className={`relative w-full max-w-[520px] rounded-t-[28px] bg-[#FFFDF9] dark:bg-[#1F1913] border-t border-x border-[#E4DDD0] dark:border-[#3A322C] shadow-[0_-10px_40px_rgba(45,38,32,0.22)] px-5 pt-2.5 pb-[calc(20px+var(--safe-bottom))] ${
          closing ? 'cw-sheet-down' : 'cw-sheet-up'
        }`}
      >
        {/* Grabber */}
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#E0D6C6] dark:bg-[#3E342B]" />

        <button
          type="button"
          aria-label="Закрыть"
          data-testid="region-sheet-close"
          onClick={requestClose}
          className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-full text-[#8C7A6B] dark:text-[#A69B8D] hover:bg-[#F4EFE6] dark:hover:bg-[#2A231D] active:scale-95 transition"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pr-10">
          <div
            className={`w-12 h-12 shrink-0 rounded-full flex items-center justify-center border ${
              isOceanic
                ? 'bg-[#EEF6FB] dark:bg-[#1A2630] border-[#90C2DE] dark:border-[#33566B] text-[#1E6B96] dark:text-[#76BBE0]'
                : isComplete
                  ? 'bg-[#FFF8EA] dark:bg-[#2A2116] border-[#D4A359] text-[#9A7333] dark:text-[#E8C27F]'
                  : 'bg-[#F4EFE6] dark:bg-[#2A231D] border-[#E4DDD0] dark:border-[#3A322C] text-[#4A6B53] dark:text-[#9BC4A3]'
            }`}
          >
            <BiomeIcon regionId={region.id} size={24} />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif font-bold text-[20px] leading-tight text-[#2D2620] dark:text-[#F7F2EC] truncate">
              {region.name}
            </h2>
            <div className="font-serif italic text-[13px] text-[#7A6B5D] dark:text-[#BFAF9F] truncate">
              {region.continentName}
              {isOceanic && <span className="text-[#3E708E] dark:text-[#88BBD8]"> · глубины мудрости</span>}
            </div>
          </div>
        </div>

        {/* Description */}
        <p className="mt-3 text-[15px] leading-relaxed text-[#5C5248] dark:text-[#CFC4B6]">{region.description}</p>

        {/* Cartographic Dossier Card: Difficulty & Progress */}
        <div className="mt-3.5 rounded-2xl bg-[#FAF6EE]/90 dark:bg-[#26201A] border border-[#E8E0D2] dark:border-[#342B23] px-4 py-3">
          {/* Difficulty */}
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[#8C7A6B] dark:text-[#A69B8D]">Сложность</span>
            <DifficultyDots level={region.difficulty} />
          </div>

          {/* Progress */}
          <div className="mt-2.5 pt-2.5 border-t border-[#ECE4D6] dark:border-[#342B23]">
            <div className="flex items-center justify-between text-[13px] mb-1.5">
              <span className="text-[#5C5248] dark:text-[#CFC4B6]">
                <span className="font-semibold text-[#2D2620] dark:text-[#F7F2EC]">{solvedCount}</span> из {total} слов
              </span>
              <span className={`font-semibold ${isComplete ? 'text-[#B88748] dark:text-[#D4A359]' : 'text-[#2D2620] dark:text-[#F7F2EC]'}`}>
                {pct}%{isComplete && ' ★'}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#EDE5D6] dark:bg-[#2F241C] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: isComplete ? '#D4A359' : '#BD6346' }}
              />
            </div>
          </div>
        </div>

        {/* Primary action */}
        {isLocked ? (
          <div className="mt-4 space-y-2.5">
            <div
              data-testid="region-sheet-locked"
              className="w-full h-12 rounded-full bg-[#EAE3D5] dark:bg-[#2B231C] text-[#8C7A6B] dark:text-[#A69B8D] font-serif font-bold text-[15px] flex items-center justify-center gap-2 border border-[#D8CFC0] dark:border-[#423428] shadow-inner select-none"
            >
              <Lock className="w-4 h-4 text-[#8C7A6B] dark:text-[#A69B8D]" />
              <span>Откроется на {lockedUntilLevel}-м уровне</span>
            </div>
            {onUnlockGuestPass && (
              <button
                type="button"
                data-testid="region-guest-pass-ad"
                disabled={isUnlockingGuestPass}
                onClick={() => onUnlockGuestPass(region.id)}
                className="w-full h-14 rounded-full bg-gradient-to-r from-[#C88A32] to-[#BD6346] hover:brightness-105 text-white font-serif font-bold text-[16px] shadow-[0_6px_18px_rgba(189,99,70,0.35)] active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
              >
                {isUnlockingGuestPass ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Play className="w-4.5 h-4.5 fill-current" />
                )}
                <span>Открыть на сегодня за видео</span>
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            data-testid="region-sheet-play"
            onClick={() => onPlay(region.id)}
            className="mt-4 w-full h-14 rounded-full bg-[#BD6346] hover:bg-[#A9553A] dark:bg-[#C9733F] dark:hover:bg-[#B5652F] text-white font-serif font-bold text-[17px] border border-[#E59A7E]/30 shadow-[0_6px_18px_rgba(189,99,70,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] active:scale-[0.98] transition cursor-pointer"
          >
            {solvedCount > 0 ? 'Продолжить' : 'Играть'}
          </button>
        )}
      </div>
    </div>
  );
};

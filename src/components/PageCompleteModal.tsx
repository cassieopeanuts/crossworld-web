import React, { useEffect, useCallback } from 'react';
import { LensIcon } from './LensIcon';
import { BookOpen, Sparkles, CheckCircle, Play, Loader2, Flame } from 'lucide-react';
import { sounds } from '../utils/sound';

export interface PageCompleteModalProps {
  isOpen: boolean;
  pageNumber: number;
  totalPages: number;
  regionName: string;
  onContinue: () => void;
  onWatchBonusAd?: () => Promise<void>;
  bonusClaimed?: boolean;
  isAdLoading?: boolean;
  adsAvailable?: boolean;
  streakCount?: number;
  xpToNextLevel?: number;
}

export const PageCompleteModal: React.FC<PageCompleteModalProps> = ({
  isOpen,
  pageNumber,
  totalPages,
  regionName,
  onContinue,
  onWatchBonusAd,
  bonusClaimed = false,
  isAdLoading = false,
  adsAvailable = true,
  streakCount = 0,
  xpToNextLevel,
}) => {
  useEffect(() => {
    if (isOpen) {
      try {
        sounds.playVictoryFanfare();
      } catch {}
    }
  }, [isOpen]);

  const handleContinue = useCallback(() => {
    onContinue();
  }, [onContinue]);

  if (!isOpen) return null;

  const showAdOffer = Boolean(onWatchBonusAd && adsAvailable && !bonusClaimed);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Страница заполнена"
      data-testid="page-complete-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none"
    >
      {/* Dimmed Warm Backdrop */}
      <div
        onClick={handleContinue}
        className="absolute inset-0 bg-[#2D2620]/60 dark:bg-black/75 backdrop-blur-sm transition-opacity duration-300"
      />

      {/* Parchment Page Card */}
      <div
        className="relative w-full max-w-[420px] rounded-[24px] bg-[#FAF6EE] dark:bg-[#201A15] border-2 border-[#D8CFC0] dark:border-[#423428] shadow-[0_20px_60px_rgba(45,38,32,0.45)] p-6 sm:p-7 flex flex-col items-center text-center transition-all duration-300 scale-100"
        style={{
          boxShadow: '0 20px 50px rgba(0,0,0,0.35), inset 0 0 30px rgba(216,196,168,0.2)',
        }}
      >
        {/* Cartographic Page Stamp Medallion */}
        <div className="relative -mt-12 mb-3 w-16 h-16 rounded-full bg-gradient-to-br from-[#4A6B53] to-[#2E4A35] dark:from-[#5C8266] dark:to-[#385540] border-3 border-[#FAF6EE] dark:border-[#201A15] shadow-[0_8px_20px_rgba(74,107,83,0.35)] flex items-center justify-center text-white">
          <BookOpen className="w-8 h-8 text-[#FFFDF9]" />
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#D4A359] text-[10px] font-bold text-[#2D2620] shadow-sm">
            <CheckCircle className="w-3.5 h-3.5 text-[#2D2620]" />
          </span>
        </div>

        {/* Region & Page Subtitle */}
        <div className="flex items-center gap-1.5 text-xs font-serif uppercase tracking-[0.18em] text-[#8C7A6B] dark:text-[#A69B8D] mb-1">
          <Sparkles className="w-3 h-3 text-[#D4A359]" />
          <span>{regionName}</span>
          <Sparkles className="w-3 h-3 text-[#D4A359]" />
        </div>

        {/* Title */}
        <h2 className="font-serif font-bold text-[22px] sm:text-[24px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight mb-2">
          Страница {pageNumber} заполнена!
        </h2>

        {/* Progress note */}
        <p className="font-serif text-[14px] text-[#7A6B5D] dark:text-[#BFAF9F] mb-3">
          Глава {pageNumber} из {totalPages} успешно восстановлена чернилами.
        </p>

        {/* Flow Streak & Next Level Teaser */}
        {(streakCount >= 2 || typeof xpToNextLevel === 'number') && (
          <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
            {streakCount >= 2 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FDF1ED] dark:bg-[#35211B] border border-[#BD6346]/30 text-[11.5px] font-bold text-[#B84020] dark:text-[#E2A053]">
                <Flame className="w-3.5 h-3.5 fill-current" />
                Поток: ×{streakCount}
              </span>
            )}
            {typeof xpToNextLevel === 'number' && xpToNextLevel > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#F0E9DC] dark:bg-[#2B231C] text-[11.5px] font-medium text-[#6E5A46] dark:text-[#C5B9A9]">
                До следующего уровня: {xpToNextLevel} XP
              </span>
            )}
          </div>
        )}

        {/* Reward Pill */}
        <div className="w-full py-3 px-4 rounded-2xl bg-[#F0E9DC] dark:bg-[#2B231C] border border-[#DDD3C2] dark:border-[#423428] flex items-center justify-center gap-2.5 mb-4 shadow-inner">
          <LensIcon size={24} />
          <span className="font-serif font-bold text-[15px] text-[#8A5A1F] dark:text-[#E2B777]">
            {bonusClaimed
              ? '+2 Лупы и +120 XP получено!'
              : 'Штамп главы добавлен в паспорт'}
          </span>
        </div>

        {/* Optional Video Reward CTA */}
        {showAdOffer && (
          <button
            type="button"
            data-testid="page-bonus-ad-button"
            disabled={isAdLoading}
            onClick={() => onWatchBonusAd?.()}
            className="w-full h-14 rounded-full bg-gradient-to-r from-[#C88A32] to-[#BD6346] hover:from-[#B57924] hover:to-[#A9553A] text-white font-serif font-bold text-[15.5px] shadow-[0_8px_24px_rgba(189,99,70,0.38)] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 mb-2.5 disabled:opacity-65"
          >
            {isAdLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Play className="w-4.5 h-4.5 fill-current" />
            )}
            <span>Забрать +2 🔍 и +120 XP за видео</span>
          </button>
        )}

        {/* Continue Button */}
        <button
          type="button"
          data-testid="page-continue-button"
          onClick={handleContinue}
          className={`w-full h-13 rounded-full font-serif font-bold text-[16px] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 ${
            showAdOffer
              ? 'bg-[#EFE6D6] hover:bg-[#E5D8C2] dark:bg-[#2C241D] dark:hover:bg-[#362C24] text-[#4A3422] dark:text-[#E5D8C7] border border-[#D4C6B0] dark:border-[#46382C]'
              : 'h-14 bg-[#BD6346] hover:bg-[#A9553A] dark:bg-[#C9733F] dark:hover:bg-[#B5652F] text-white shadow-[0_8px_24px_rgba(189,99,70,0.38)]'
          }`}
        >
          <span>Продолжить</span>
        </button>
      </div>
    </div>
  );
};

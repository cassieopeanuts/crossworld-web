import React, { useCallback, useEffect, useState } from 'react';
import { LensIcon } from '../LensIcon';
import { Mail, Sparkles, Flame, Check, Play, Loader2 } from 'lucide-react';
import { sounds } from '../../utils/sound';
import { plural } from '../../progression/journey';

export interface ComebackGiftModalProps {
  isOpen: boolean;
  granted: number;
  daysAccumulated: number;
  warmDays: number;
  onClaim: () => void;
  onDoubleWithAd?: () => Promise<boolean>;
}

export const ComebackGiftModal: React.FC<ComebackGiftModalProps> = ({
  isOpen,
  granted,
  daysAccumulated,
  warmDays,
  onClaim,
  onDoubleWithAd,
}) => {
  const [doubled, setDoubled] = useState(false);
  const [isDoubling, setIsDoubling] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDoubled(false);
      setIsDoubling(false);
      try {
        sounds.playPaperFlutter();
      } catch {}
    }
  }, [isOpen]);

  const handleClaim = useCallback(() => {
    try {
      sounds.playWordSolved();
    } catch {}
    onClaim();
  }, [onClaim]);

  const handleDouble = async () => {
    if (!onDoubleWithAd || isDoubling || doubled) return;
    setIsDoubling(true);
    try {
      const ok = await onDoubleWithAd();
      if (ok) {
        setDoubled(true);
        try {
          sounds.playVictoryFanfare();
        } catch {}
      }
    } finally {
      setIsDoubling(false);
    }
  };

  if (!isOpen || granted <= 0) return null;

  const isComeback = daysAccumulated > 1;
  const lensWord = plural(granted, ['лупа', 'лупы', 'луп']);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Почта Гильдии Картографов"
      data-testid="comeback-gift-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none"
    >
      {/* Dimmed Warm Backdrop */}
      <div
        onClick={handleClaim}
        className="absolute inset-0 bg-[#2D2620]/60 dark:bg-black/75 backdrop-blur-sm transition-opacity duration-300"
      />

      {/* Parchment Envelope Card */}
      <div
        className="relative w-full max-w-[430px] rounded-[24px] bg-[#FAF6EE] dark:bg-[#201A15] border-2 border-[#D8CFC0] dark:border-[#423428] shadow-[0_20px_60px_rgba(45,38,32,0.45)] p-6 sm:p-7 flex flex-col items-center text-center transition-all duration-300 scale-100"
        style={{
          boxShadow: '0 20px 50px rgba(0,0,0,0.35), inset 0 0 30px rgba(216,196,168,0.2)',
        }}
      >
        {/* Postal Pigeon Medallion */}
        <div className="relative -mt-12 mb-3.5 w-16 h-16 rounded-full bg-gradient-to-br from-[#3B6E8C] to-[#254A5E] dark:from-[#4E8AA8] dark:to-[#2B4E63] border-3 border-[#FAF6EE] dark:border-[#201A15] shadow-[0_8px_20px_rgba(59,110,140,0.35)] flex items-center justify-center text-white">
          <Mail className="w-8 h-8 text-[#FFFDF9]" />
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#D4A359] text-[10px] font-bold text-[#2D2620] shadow-sm">
            <Check className="w-3.5 h-3.5 text-[#2D2620]" />
          </span>
        </div>

        {/* Guild Header Subtitle */}
        <div className="flex items-center gap-1.5 text-xs font-serif uppercase tracking-[0.18em] text-[#8C7A6B] dark:text-[#A69B8D] mb-1">
          <Sparkles className="w-3 h-3 text-[#D4A359]" />
          <span>Почтовый голубь Гильдии</span>
          <Sparkles className="w-3 h-3 text-[#D4A359]" />
        </div>

        {/* Title */}
        <h2 className="font-serif font-bold text-[22px] sm:text-[24px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight mb-2">
          {isComeback ? 'С возвращением, Исследователь!' : 'Утренняя почта Гильдии!'}
        </h2>

        {/* Narrative text */}
        <p className="font-serif text-[14.5px] leading-relaxed text-[#5C5248] dark:text-[#CFC4B6] mb-4">
          {isComeback ? (
            <>
              Пока ты странствовал вдали от Атласа, почтовый голубь бережно собирал для тебя припасы за{' '}
              <strong className="text-[#BD6346] dark:text-[#E2A053] font-semibold">
                {daysAccumulated} {plural(daysAccumulated, ['день', 'дня', 'дней'])}
              </strong>
              . Огонёк экспедиции терпеливо ждал тебя!
            </>
          ) : (
            <>Новый день — новые берега. Почтовый голубь доставил свежую депешу и припас на сегодняшнюю экспедицию.</>
          )}
        </p>

        {/* Warm Streak Pill */}
        {warmDays > 0 && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4EBE0] dark:bg-[#2C221A] border border-[#E5DACB] dark:border-[#443528] text-xs font-serif text-[#8C6239] dark:text-[#E8C27F] mb-4">
            <Flame className="w-3.5 h-3.5 text-[#BD6346] fill-[#BD6346]/40" />
            <span>Твой тёплый путь: {warmDays}-й день экспедиции</span>
          </div>
        )}

        {/* Reward Pill */}
        <div className="w-full py-3.5 px-4 rounded-2xl bg-[#F0E9DC] dark:bg-[#2B231C] border border-[#DDD3C2] dark:border-[#423428] flex items-center justify-center gap-2.5 mb-4 shadow-inner">
          <LensIcon size={26} />
          <span className="font-serif font-bold text-[17px] text-[#8A5A1F] dark:text-[#E2B777]">
            +{granted} {lensWord} в дорожную сумку{doubled ? ' (×2!)' : ''}
          </span>
        </div>

        {/* Optional 2x Video Doubler CTA */}
        {onDoubleWithAd && !doubled && (
          <button
            type="button"
            data-testid="comeback-double-ad-button"
            disabled={isDoubling}
            onClick={handleDouble}
            className="w-full h-14 rounded-full bg-gradient-to-r from-[#C88A32] to-[#BD6346] hover:from-[#B57924] hover:to-[#A9553A] text-white font-serif font-bold text-[15.5px] shadow-[0_8px_24px_rgba(189,99,70,0.38)] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 mb-2.5 disabled:opacity-65"
          >
            {isDoubling ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Play className="w-4.5 h-4.5 fill-current" />
            )}
            <span>Удвоить припасы (×2) за видео</span>
          </button>
        )}

        {/* Claim CTA Button */}
        <button
          type="button"
          data-testid="comeback-claim-button"
          onClick={handleClaim}
          className={`w-full h-14 rounded-full font-serif font-bold text-[17px] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 ${
            onDoubleWithAd && !doubled
              ? 'bg-[#EFE6D6] hover:bg-[#E5D8C2] dark:bg-[#2C241D] dark:hover:bg-[#362C24] text-[#4A3422] dark:text-[#E5D8C7] border border-[#D4C6B0] dark:border-[#46382C]'
              : 'bg-[#BD6346] hover:bg-[#A9553A] dark:bg-[#C9733F] dark:hover:bg-[#B5652F] text-white shadow-[0_8px_24px_rgba(189,99,70,0.38)]'
          }`}
        >
          <span>Забрать припасы</span>
        </button>
      </div>
    </div>
  );
};

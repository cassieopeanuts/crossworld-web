import React, { useEffect, useState } from 'react';
import { X, Zap, Play, Loader2, Clock } from 'lucide-react';
import { ENERGY_CONFIG, EnergySnapshot, formatEnergyTimer } from '../progression/energyService';

export interface EnergySheetProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: EnergySnapshot;
  onWatchAd: () => void;
  isAdLoading: boolean;
}

/**
 * Cozy bottom sheet for the Soft Energy pool ("Энергия экспедиции").
 * Offers waiting for automatic regeneration OR watching a Yandex Rewarded Video for +3 energy.
 */
export const EnergySheet: React.FC<EnergySheetProps> = ({
  isOpen,
  onClose,
  snapshot,
  onWatchAd,
  isAdLoading,
}) => {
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

  const isFull = snapshot.current >= snapshot.max;

  return (
    <div
      data-testid="energy-sheet"
      className="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Энергия экспедиции"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label="Закрыть"
        onClick={onClose}
        className={`absolute inset-0 bg-[#2D2620]/35 backdrop-blur-[3px] transition-opacity duration-200 cursor-default ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        className={`relative w-full max-w-md mx-auto rounded-t-[28px] bg-gradient-to-b from-[#F4ECDC] to-[#E6D5B8] dark:from-[#261E17] dark:to-[#1B1510] border-t-[3px] border-x-[2px] border-[#4A321E] dark:border-[#46382C] shadow-[0_-14px_44px_rgba(28,16,8,0.34)] px-5 pt-3 transition-transform duration-200 ease-out ${
          visible ? 'translate-y-0' : 'translate-y-full'
        }`}
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#8A6D4E] dark:bg-[#4A3B2E]" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-serif text-xl font-bold tracking-tight text-[#1E140C] dark:text-[#F2ECE4]">
              Энергия
            </h2>
            <span
              data-testid="energy-balance"
              className="inline-flex items-center gap-1 rounded-full bg-[#EAD6B3] dark:bg-[#3A2E20] border border-[#7A5430] dark:border-[#59442A] px-2.5 py-1 text-sm font-bold text-[#5C3412] dark:text-[#E2B777]"
            >
              <Zap className="w-4 h-4 fill-current" />
              {snapshot.current}/{snapshot.max}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть энергию"
            className="flex items-center justify-center w-11 h-11 -mr-2 rounded-full text-[#5C4430] dark:text-[#B5A89B] hover:bg-[#E4D3B6] dark:hover:bg-[#2B241F] active:scale-95 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Visual meter */}
        <div className="mt-3 rounded-2xl bg-[#EFE3CC] dark:bg-[#25201C] border border-[#7A5838] dark:border-[#332B25] px-4 py-3 shadow-[0_2px_0_#4A3422]">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-serif font-bold text-[#1E140C] dark:text-[#F2ECE4]">Запас сил</span>
            <span className="inline-flex items-center gap-1 font-medium text-[#5C4430] dark:text-[#B5A89B] tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              {isFull
                ? 'Запас полон'
                : `+1 через ${formatEnergyTimer(snapshot.msUntilNext)}`}
            </span>
          </div>
          <div className="mt-2.5 flex gap-1">
            {Array.from({ length: snapshot.max }).map((_, i) => (
              <div
                key={i}
                className={`h-2.5 flex-1 rounded-full transition-all duration-300 ${
                  i < snapshot.current
                    ? 'bg-gradient-to-r from-[#C88A32] to-[#BD6346]'
                    : 'bg-[#D6C3A5] dark:bg-[#332B25]'
                }`}
              />
            ))}
          </div>
          <p className="mt-2.5 text-[12.5px] leading-snug text-[#5C4430] dark:text-[#B5A89B]">
            Первая страница каждого региона всегда бесплатна. Открытие новой страницы (12 слов) стоит{' '}
            <strong className="text-[#1E140C] dark:text-[#F2ECE4]">{ENERGY_CONFIG.PAGE_COST} ед.</strong> энергии.
          </p>
        </div>

        <div className="mt-4">
          <button
            type="button"
            data-testid="energy-watch-ad"
            onClick={onWatchAd}
            disabled={isAdLoading || isFull}
            className="flex items-center justify-center gap-2.5 w-full h-14 rounded-2xl text-[15px] font-semibold transition-all duration-150 active:scale-[0.99] disabled:opacity-60 cursor-pointer bg-gradient-to-r from-[#C88A32] to-[#BD6346] text-white shadow-[0_6px_18px_rgba(189,99,70,0.32)] hover:brightness-105"
          >
            {isAdLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Play className="w-4.5 h-4.5 fill-current" />
            )}
            <span>{isFull ? 'Энергия уже полная' : 'Восполнить за видео'}</span>
            {!isFull && (
              <span className="inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-bold bg-white/20 text-white">
                +{ENERGY_CONFIG.AD_REFILL} <Zap className="w-3.5 h-3.5 fill-current" />
              </span>
            )}
          </button>
        </div>

        <p className="mt-3 text-center text-[12px] text-[#8C7A6B] dark:text-[#A69B8D] font-serif italic">
          Полное восстановление: +1 энергия каждые 12 минут
        </p>
      </div>
    </div>
  );
};

import React, { useEffect } from 'react';
import { X, Sparkles } from 'lucide-react';
import type { MapDecor } from '../../progression/journey';

export interface DecorLoreModalProps {
  decor: MapDecor | null;
  onClose: () => void;
  renderIcon: (icon: string) => React.ReactNode;
}

export const DecorLoreModal: React.FC<DecorLoreModalProps> = ({ decor, onClose, renderIcon }) => {
  useEffect(() => {
    if (!decor) return;
    const timer = setTimeout(() => {
      onClose();
    }, 6500);
    return () => clearTimeout(timer);
  }, [decor, onClose]);

  if (!decor) return null;

  return (
    <div
      role="dialog"
      aria-label={decor.name}
      data-testid={`decor-lore-modal-${decor.id}`}
      className="absolute bottom-24 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-30 flex justify-center pointer-events-none"
    >
      <div
        className="pointer-events-auto max-w-[440px] w-full rounded-2xl bg-[#FAF6EE]/95 dark:bg-[#201A15]/95 backdrop-blur-md border-2 border-[#D8CFC0] dark:border-[#423428] shadow-[0_16px_40px_rgba(45,38,32,0.35)] p-4 flex items-start gap-3.5 transition-all animate-in fade-in slide-in-from-bottom-3 duration-200 select-none"
        style={{
          boxShadow: '0 16px 40px rgba(0,0,0,0.3), inset 0 0 24px rgba(216,196,168,0.2)',
        }}
      >
        {/* Decor Medallion */}
        <div className="w-12 h-12 rounded-full shrink-0 bg-[#F2ECE3] dark:bg-[#2A221B] border border-[#D4A359]/70 flex items-center justify-center shadow-xs">
          {renderIcon(decor.icon)}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="font-serif font-bold text-[15px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight">
              {decor.name}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-serif text-[#8C6239] dark:text-[#E8C27F] bg-[#D4A359]/20 px-2 py-0.5 rounded-full border border-[#D4A359]/30">
              <Sparkles className="w-3 h-3 text-[#D4A359]" />
              {decor.level}-й уровень
            </span>
          </div>
          <p className="font-serif italic text-[13px] leading-relaxed text-[#5C5042] dark:text-[#C5B8A8]">
            «{decor.lore}»
          </p>
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-full flex items-center justify-center text-[#8C7A6B] hover:text-[#2D2620] dark:text-[#A69B8D] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <X className="w-4.5 h-4.5" />
        </button>
      </div>
    </div>
  );
};

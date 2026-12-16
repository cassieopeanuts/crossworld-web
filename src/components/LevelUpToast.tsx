import React, { useEffect, useState } from 'react';
import { Feather, Sparkles } from 'lucide-react';
import type { LevelUpEvent } from '../progression/types';
import { LensIcon } from './LensIcon';

export interface LevelUpToastProps {
  event: LevelUpEvent | null;
  onDismiss: () => void;
}

export const LevelUpToast: React.FC<LevelUpToastProps> = ({ event, onDismiss }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!event) {
      setVisible(false);
      return;
    }

    setVisible(true);
    const timer = window.setTimeout(() => {
      setVisible(false);
      window.setTimeout(onDismiss, 300);
    }, 3800);

    return () => window.clearTimeout(timer);
  }, [event, onDismiss]);

  if (!event || !visible) return null;

  return (
    <aside
      aria-label="Оповещение о новом уровне"
      className="fixed left-1/2 -translate-x-1/2 z-50 pointer-events-none w-[92%] max-w-[420px] transition-all duration-300"
      style={{
        top: 'calc(4.75rem + env(safe-area-inset-top, 0px))',
        animation: 'cwToastEnter 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      }}
    >
      <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#FFFDF9]/95 dark:bg-[#1F1913]/95 border-2 border-[#D4A359] shadow-[0_10px_30px_rgba(45,38,32,0.25)] backdrop-blur-md">
        {/* Emblem */}
        <div className="w-11 h-11 rounded-full bg-[#FFF8EA] dark:bg-[#2A2116] border border-[#D4A359] flex items-center justify-center shrink-0 shadow-xs">
          <Feather className="w-5 h-5 text-[#BD6346] dark:text-[#E2A053]" />
        </div>

        {/* Text */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-serif font-bold text-[11px] text-[#BD6346] dark:text-[#E2A053] uppercase tracking-wider">
              Новый уровень {event.newLevel}!
            </span>
            <Sparkles className="w-3.5 h-3.5 text-[#D4A359]" />
          </div>
          <div className="font-serif font-bold text-[15px] text-[#2D2620] dark:text-[#F7F2EC] truncate leading-snug">
            {event.title}
          </div>
          <div className="text-[12px] text-[#5C5248] dark:text-[#CFC4B6] flex items-center gap-2 mt-0.5">
            <span className="inline-flex items-center gap-1">
              +{event.rewardLenses} <LensIcon size={14} /> в кошелёк
            </span>
            {event.unlockedInk && (
              <span className="text-[#8C6239] dark:text-[#D4A359] font-medium">
                · Чернила: {event.unlockedInk.name}
              </span>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};

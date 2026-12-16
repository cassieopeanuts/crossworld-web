import React from 'react';
import { Feather } from 'lucide-react';
import type { LevelProgress } from '../../progression/types';

export interface LevelBadgeProps {
  progress: LevelProgress;
  onClick: () => void;
  hasUnread?: boolean;
}

const BADGE_SIZE = 44; // Minimum touch target
const RING_R = 19.5;
const RING_C = 2 * Math.PI * RING_R;

export const LevelBadge: React.FC<LevelBadgeProps> = React.memo(({ progress, onClick, hasUnread = false }) => {
  const { level, progressPercent } = progress;
  const pct = Math.min(1, Math.max(0, progressPercent / 100));

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Паспорт исследователя: Уровень ${level}${hasUnread ? ' (есть новое)' : ''}`}
      data-testid="map-level-badge"
      className="cw-spring-btn cw-journal-card group relative flex items-center gap-2 pl-1.5 pr-3.5 py-1 rounded-full outline-none cursor-pointer"
      style={{ minHeight: BADGE_SIZE }}
    >
      {/* Unread notification badge dot */}
      {hasUnread && (
        <span
          data-testid="passport-unread-dot"
          className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#B84020] border-2 border-[#F2E8D5] dark:border-[#1A140F] shadow-sm animate-pulse z-10"
        />
      )}
      {/* Medallion with Circular XP Ring */}
      <span
        className="relative flex items-center justify-center rounded-full bg-[#E8DAC0] dark:bg-[#2A231D] border border-[#7A5838] dark:border-[#524132] text-[#6E4928] dark:text-[#E8C27F] shrink-0"
        style={{ width: 36, height: 36 }}
      >
        <svg
          aria-hidden
          width={36}
          height={36}
          viewBox="0 0 36 36"
          className="absolute inset-0 -rotate-90 pointer-events-none"
        >
          <circle
            cx={18}
            cy={18}
            r={15}
            fill="none"
            strokeWidth={2.5}
            className="stroke-[#D0BE9F] dark:stroke-[#3A2E24]"
          />
          {pct > 0 && (
            <circle
              cx={18}
              cy={18}
              r={15}
              fill="none"
              stroke="#B84020"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray={`${Math.max(2, pct * 2 * Math.PI * 15)} ${2 * Math.PI * 15}`}
            />
          )}
        </svg>

        <Feather className="w-4 h-4 text-[#B84020] dark:text-[#E2A053] relative" />
      </span>

      {/* Level Label */}
      <div className="flex flex-col text-left leading-tight">
        <span className="font-serif font-bold text-[13px] text-[#1E140C] dark:text-[#F2E9DC] whitespace-nowrap">
          Ур. {level}
        </span>
        <span className="font-serif italic text-[10px] text-[#5C4430] dark:text-[#A69B8D] leading-none whitespace-nowrap">
          {progress.title}
        </span>
      </div>
    </button>
  );
});

LevelBadge.displayName = 'LevelBadge';

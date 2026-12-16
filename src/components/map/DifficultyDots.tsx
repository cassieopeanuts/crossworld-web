import React from 'react';

export interface DifficultyDotsProps {
  /** Difficulty level 1..max */
  level: number;
  /** Total dots shown (default 5) */
  max?: number;
  className?: string;
}

/**
 * Cozy difficulty indicator: ●●●○○ (replaces the old difficulty stars).
 */
export const DifficultyDots: React.FC<DifficultyDotsProps> = ({ level, max = 5, className = '' }) => {
  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      role="img"
      aria-label={`Сложность ${level} из ${max}`}
      data-testid="difficulty-dots"
    >
      {Array.from({ length: max }).map((_, i) => (
        <span
          key={i}
          className={`block w-2 h-2 rounded-full ${
            i < level
              ? 'bg-[#BD6346] dark:bg-[#E2A053]'
              : 'bg-transparent border border-[#CDBFAE] dark:border-[#5A4A3C]'
          }`}
        />
      ))}
    </span>
  );
};

import React from 'react';
import { Search } from 'lucide-react';

export interface LensIconProps {
  /** Pixel size of the coin. */
  size?: number;
  className?: string;
}

/**
 * Unified in-game currency glyph for hint lenses.
 * Replaces the system 🔍 emoji (which renders differently on every OEM)
 * with a consistent brass "coin", like a real mobile game currency icon.
 */
export const LensIcon: React.FC<LensIconProps> = ({ size = 16, className = '' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-center justify-center rounded-full shrink-0 align-[-0.2em] ${className}`}
    style={{
      width: size,
      height: size,
      background: 'linear-gradient(180deg, #F6D893 0%, #E2AE5C 55%, #B97F33 100%)',
      boxShadow: 'inset 0 -1px 0 rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.55), 0 0 0 1px rgba(150,104,40,0.55), 0 1px 2px rgba(45,38,32,0.25)',
    }}
  >
    <Search
      strokeWidth={3}
      className="text-[#5A3A12]"
      style={{ width: size * 0.58, height: size * 0.58 }}
    />
  </span>
);

export default LensIcon;

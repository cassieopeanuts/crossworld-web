import React from 'react';
import { Lock } from 'lucide-react';
import { BiomeIcon } from '../atlas/BiomeIcons';

export interface RegionPinProps {
  regionId: string;
  name: string;
  /** Screen-space position of the geographic point (medallion center), px */
  screenX: number;
  screenY: number;
  solvedCount: number;
  totalCount: number;
  isRecommended: boolean;
  isSelected?: boolean;
  /** When set, the region is still locked until this guild level */
  lockedUntilLevel?: number;
  onTap: (regionId: string) => void;
}

const MEDALLION = 44; // px, also the minimum touch target
const RING_R = 19.5;
const RING_C = 2 * Math.PI * RING_R;
const MILESTONE_TICKS = [0.25, 0.5, 0.75].map((m) => {
  const a = m * 2 * Math.PI;
  return {
    m,
    cx: MEDALLION / 2 + RING_R * Math.cos(a),
    cy: MEDALLION / 2 + RING_R * Math.sin(a),
  };
});

interface RegionPinInnerProps {
  regionId: string;
  name: string;
  solvedCount: number;
  totalCount: number;
  isRecommended: boolean;
  isSelected: boolean;
  lockedUntilLevel?: number;
}

const RegionPinInner: React.FC<RegionPinInnerProps> = React.memo(
  ({ regionId, name, solvedCount, totalCount, isRecommended, isSelected, lockedUntilLevel }) => {
    const isLocked = typeof lockedUntilLevel === 'number';
    const pct = totalCount > 0 ? Math.min(1, solvedCount / totalCount) : 0;
    const isComplete = totalCount > 0 && solvedCount >= totalCount;
    const isOceanic = regionId === 'region_antarctica_glacier';

    const medallionClass = isLocked
      ? 'bg-gradient-to-b from-[#DFD3BE] to-[#CEBEA4] dark:from-[#2B231C] dark:to-[#211A14] border-[#6E563E] dark:border-[#4A3B2E] text-[#6E5A46] dark:text-[#6E6255] shadow-[0_3.5px_0_#3E2D1E,0_6px_14px_rgba(28,16,8,0.28)] dark:shadow-[0_3px_0_#140F0A,0_5px_12px_rgba(0,0,0,0.45)]'
      : isOceanic
      ? 'bg-gradient-to-b from-[#DCECF4] to-[#C4DDEB] dark:from-[#1E2C38] dark:to-[#162029] border-[#2E6E8E] dark:border-[#396078] text-[#145274] dark:text-[#76BBE0] shadow-[0_3.5px_0_#1B455C,0_6px_14px_rgba(20,65,95,0.32),inset_0_1px_0_rgba(240,244,244,0.75)] dark:shadow-[0_3px_0_#0D151B,0_6px_14px_rgba(0,0,0,0.48)]'
      : isComplete
        ? 'bg-gradient-to-b from-[#F4E7C8] to-[#E4CE9C] dark:from-[#332718] dark:to-[#251C11] border-[#9A6820] text-[#7A5014] dark:text-[#E8C27F] shadow-[0_3.5px_0_#4A300C,0_6px_14px_rgba(110,70,20,0.34),inset_0_1px_0_rgba(244,236,220,0.85)] dark:shadow-[0_3px_0_#1A130A,0_6px_14px_rgba(0,0,0,0.48)]'
        : 'bg-gradient-to-b from-[#F4ECDC] to-[#E2D1B4] dark:from-[#2A2119] dark:to-[#1F1812] border-[#5C3F26] dark:border-[#524132] text-[#1E5638] dark:text-[#9BC4A3] shadow-[0_3.5px_0_#382516,0_6px_14px_rgba(28,16,8,0.32),inset_0_1px_0_rgba(244,236,220,0.85)] dark:shadow-[0_3px_0_#140F0A,0_6px_14px_rgba(0,0,0,0.48)]';

    const ringColor = isComplete ? '#C88A32' : isOceanic ? '#1E6E98' : '#B84020';

    return (
      <>
        {/* Medallion */}
        <span
          className={`relative flex items-center justify-center rounded-full border-2 transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${medallionClass} ${
            isSelected ? 'ring-2 ring-[#B84020]/80 ring-offset-1 ring-offset-transparent scale-105' : ''
          }`}
          style={{ width: MEDALLION, height: MEDALLION }}
        >
          {/* Soft pulse for the recommended destination */}
          {isRecommended && !isComplete && !isLocked && (
            <span
              aria-hidden
              className="cw-map-pulse absolute -inset-1 rounded-full border-2 border-[#B84020] dark:border-[#E2A053] pointer-events-none"
            />
          )}

          {/* Progress ring */}
          {!isLocked && (
            <svg
              aria-hidden
              width={MEDALLION}
              height={MEDALLION}
              viewBox={`0 0 ${MEDALLION} ${MEDALLION}`}
              className="absolute inset-0 -rotate-90 pointer-events-none"
            >
              <circle
                cx={MEDALLION / 2}
                cy={MEDALLION / 2}
                r={RING_R}
                fill="none"
                strokeWidth={3}
                className={isOceanic ? 'stroke-[#B8D6E6] dark:stroke-[#2C4250]' : 'stroke-[#D2C0A4] dark:stroke-[#3A2E24]'}
              />
              {pct > 0 && (
                <circle
                  cx={MEDALLION / 2}
                  cy={MEDALLION / 2}
                  r={RING_R}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(2, pct * RING_C)} ${RING_C}`}
                />
              )}
              {/* Milestone landmarks at 25 / 50 / 75 % */}
              {MILESTONE_TICKS.map(({ m, cx, cy }) => {
                const reached = pct >= m;
                return (
                  <circle
                    key={m}
                    cx={cx}
                    cy={cy}
                    r={reached ? 3.2 : 2.2}
                    fill={reached ? '#C88A32' : '#EFE5D2'}
                    stroke={reached ? '#6E4612' : '#7A6248'}
                    strokeWidth={1}
                  />
                );
              })}
            </svg>
          )}

          {isLocked ? (
            <Lock className="relative w-[18px] h-[18px]" strokeWidth={2.2} />
          ) : (
            <BiomeIcon regionId={regionId} size={20} className="relative" />
          )}

          {/* Gold stamp on completion */}
          {isComplete && (
            <span className="absolute -top-1.5 -right-1.5 w-[18px] h-[18px] rounded-full bg-[#C88A32] border border-[#F2E8D5] dark:border-[#201A14] shadow-md flex items-center justify-center text-[#F4ECDC] text-[10px] leading-none font-bold">
              ★
            </span>
          )}

          {/* "Сюда" flag */}
          {isRecommended && !isComplete && (
            <span className="absolute -top-[22px] left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-[2px] rounded-full bg-[#B84020] dark:bg-[#C9733F] border border-[#5C1A08] text-[#F4ECDC] text-[10.5px] font-bold leading-none shadow-md tracking-wide">
              ▶ Сюда
            </span>
          )}
        </span>

        {/* Name pill (solid warm-paper fill without backdrop-blur for 0 GPU readback during pan) */}
        <span
          className={`mt-1 max-w-[184px] truncate whitespace-nowrap px-2.5 py-[3px] rounded-full font-serif font-bold text-[13px] leading-tight border-[1.5px] transition-colors ${
            isOceanic
              ? 'bg-gradient-to-b from-[#DCECF4] to-[#C8DFEE] dark:from-[#16242E] dark:to-[#111C24] text-[#113A52] dark:text-[#CFE7F5] border-[#2E6E8E] dark:border-[#2C485A] shadow-[0_2.5px_0_#183E54,0_4px_10px_rgba(20,55,80,0.26)] dark:shadow-[0_2px_0_#0A1116,0_3px_8px_rgba(0,0,0,0.45)]'
              : 'bg-gradient-to-b from-[#F4ECDC] to-[#E4D3B6] dark:from-[#261E17] dark:to-[#1B1510] text-[#1E140C] dark:text-[#F2E9DC] border-[#5C3F26] dark:border-[#3E3126] group-hover:border-[#B84020] shadow-[0_2.5px_0_#382516,0_4px_10px_rgba(28,16,8,0.26)] dark:shadow-[0_2px_0_#110D09,0_3px_8px_rgba(0,0,0,0.45)]'
          }`}
        >
          {name}
        </span>
        {isOceanic && (
          <span className="mt-0.5 font-serif italic text-[10.5px] leading-none text-[#1D4E6B] dark:text-[#88BBD8] [text-shadow:0_1px_2px_rgba(240,234,220,0.9)] dark:[text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">
            всемирный океан
          </span>
        )}
      </>
    );
  }
);
RegionPinInner.displayName = 'RegionPinInner';

/**
 * Constant-size map pin rendered in the non-scaled overlay layer.
 * Anchor: the medallion center sits exactly on the geographic point.
 */
export const RegionPin: React.FC<RegionPinProps> = React.memo(
  ({ regionId, name, screenX, screenY, solvedCount, totalCount, isRecommended, isSelected = false, lockedUntilLevel, onTap }) => {
    const isLocked = typeof lockedUntilLevel === 'number';

    return (
      <button
        type="button"
        data-region-id={regionId}
        data-ui-role="map-node"
        data-locked={isLocked ? 'true' : undefined}
        aria-label={
          isLocked
            ? `${name}: откроется на уровне ${lockedUntilLevel}`
            : `${name}: ${solvedCount} из ${totalCount} слов`
        }
        onClick={() => onTap(regionId)}
        className={`group absolute left-0 top-0 flex flex-col items-center pointer-events-auto cursor-pointer select-none outline-none bg-transparent border-0 p-0 will-change-transform ${
          isLocked ? 'opacity-80' : ''
        }`}
        style={{
          transform: `translate3d(${Math.round(screenX)}px, ${Math.round(screenY - MEDALLION / 2)}px, 0) translateX(-50%)`,
          minWidth: MEDALLION,
          zIndex: isSelected ? 3 : isRecommended ? 2 : 1,
        }}
      >
        <RegionPinInner
          regionId={regionId}
          name={name}
          solvedCount={solvedCount}
          totalCount={totalCount}
          isRecommended={isRecommended}
          isSelected={isSelected}
          lockedUntilLevel={lockedUntilLevel}
        />
      </button>
    );
  }
);
RegionPin.displayName = 'RegionPin';

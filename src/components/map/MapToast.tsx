import React, { useEffect, useRef, useState } from 'react';

export interface MapToastProps {
  message: string;
  onDone?: () => void;
  /** Visible duration before fade-out, ms */
  durationMs?: number;
}

const EXIT_MS = 350;

/**
 * Cozy paper toast shown top-center on the map (e.g. daily gift).
 * Mount it with `key={message}` so a new message restarts the timer.
 */
export const MapToast: React.FC<MapToastProps> = ({ message, onDone, durationMs = 3500 }) => {
  const [leaving, setLeaving] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    setLeaving(false);
    const t1 = window.setTimeout(() => setLeaving(true), durationMs);
    const t2 = window.setTimeout(() => onDoneRef.current?.(), durationMs + EXIT_MS);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [message, durationMs]);

  return (
    <div
      data-map-ui
      className="absolute left-0 right-0 z-30 flex justify-center pointer-events-none px-4 top-[calc(var(--safe-top)+76px)] sm:top-[calc(var(--safe-top)+20px)]"
    >
      <div
        role="status"
        aria-live="polite"
        data-testid="map-toast"
        className={`max-w-[360px] px-5 py-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#221B15] border border-[#E4DDD0] dark:border-[#3A322C] shadow-[0_8px_28px_rgba(45,38,32,0.22)] font-serif text-[15px] leading-snug text-center text-[#2D2620] dark:text-[#F2ECE4] ${
          leaving ? 'cw-toast-out' : 'cw-toast-in'
        }`}
      >
        {message}
      </div>
    </div>
  );
};

/** Keyframes shared by the map overlay components. Rendered once by FlatRegionMap. */
export const MapOverlayStyles: React.FC = () => (
  <style>{`
@keyframes cw-map-pulse { 0% { transform: scale(1); opacity: .75 } 70% { transform: scale(1.45); opacity: 0 } 100% { transform: scale(1.45); opacity: 0 } }
.cw-map-pulse { animation: cw-map-pulse 2.2s ease-out infinite; }
@keyframes cw-toast-in { from { opacity: 0; transform: translateY(-14px) } to { opacity: 1; transform: translateY(0) } }
@keyframes cw-toast-out { from { opacity: 1; transform: translateY(0) } to { opacity: 0; transform: translateY(-10px) } }
.cw-toast-in { animation: cw-toast-in .35s cubic-bezier(.2,.8,.2,1) both; }
.cw-toast-out { animation: cw-toast-out .35s ease-in both; }
@keyframes cw-sheet-up { from { transform: translateY(100%) } to { transform: translateY(0) } }
@keyframes cw-sheet-down { from { transform: translateY(0) } to { transform: translateY(100%) } }
.cw-sheet-up { animation: cw-sheet-up .28s cubic-bezier(.2,.8,.2,1) both; }
.cw-sheet-down { animation: cw-sheet-down .22s ease-in both; }
@keyframes cw-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes cw-fade-out { from { opacity: 1 } to { opacity: 0 } }
.cw-fade-in { animation: cw-fade-in .25s ease-out both; }
.cw-fade-out { animation: cw-fade-out .22s ease-in both; }
@keyframes cw-cta-in { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: translateY(0) } }
.cw-cta-in { animation: cw-cta-in .3s cubic-bezier(.2,.8,.2,1) both; }
@media (prefers-reduced-motion: reduce) {
  .cw-map-pulse, .cw-toast-in, .cw-toast-out, .cw-sheet-up, .cw-sheet-down, .cw-fade-in, .cw-fade-out, .cw-cta-in { animation-duration: 1ms !important; animation-iteration-count: 1 !important; }
}
`}</style>
);

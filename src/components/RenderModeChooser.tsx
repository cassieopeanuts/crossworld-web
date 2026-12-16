import React from 'react';
import { detectCapabilities, getStoredRenderMode, type RenderMode } from '../world/renderMode';

export interface RenderModeChooserProps {
  onChoose: (mode: RenderMode) => void;
}

/**
 * Optional map style picker (shown via ?render=chooser).
 */
export const RenderModeChooser: React.FC<RenderModeChooserProps> = ({ onChoose }) => {
  const caps = detectCapabilities();
  const last = getStoredRenderMode() ?? caps.recommended;

  const card = (mode: RenderMode, title: string, subtitle: string, emoji: string, disabled = false) => (
    <button
      type="button"
      data-testid={`render-mode-${mode}`}
      disabled={disabled}
      onClick={() => onChoose(mode)}
      className={`cw-spring-btn group relative flex flex-col items-center gap-2 w-full sm:w-64 px-6 py-6 rounded-2xl border-2 text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
        last === mode && !disabled
          ? 'border-[#C88A32] bg-[#FFF7E8] shadow-[0_10px_30px_rgba(120,70,20,0.25)]'
          : 'border-[#6E5036]/40 bg-[#F6ECD8]/90'
      }`}
    >
      <span className="text-5xl leading-none" aria-hidden>
        {emoji}
      </span>
      <span className="font-serif font-bold text-xl text-[#1E140C]">{title}</span>
      <span className="text-sm text-center text-[#5C4430] leading-snug">{subtitle}</span>
      {last === mode && !disabled && (
        <span className="absolute top-2 right-3 text-[10px] uppercase tracking-wider font-bold text-[#B84020]">в прошлый раз</span>
      )}
    </button>
  );

  return (
    <div
      data-testid="render-mode-chooser"
      className="absolute inset-0 z-[100] flex flex-col items-center justify-center gap-6 px-6 bg-[radial-gradient(ellipse_at_center,#EADBC0_0%,#C8AE84_70%,#8A6A48_100%)]"
    >
      <div className="text-center">
        <div className="font-serif font-bold text-3xl text-[#1E140C]">CrossWorld</div>
        <div className="mt-1 text-sm text-[#5C4430]">Выберите стиль карты</div>
      </div>
      <div className="flex flex-col sm:flex-row flex-wrap gap-4 w-full max-w-4xl items-center justify-center">
        {card('3d', '3D-диорама «Тропа Слов»', 'Живой объёмный остров из 12 биомов с прибоем, облаками и эффектом миниатюры', '🌊', !caps.can3d)}
        {card('2d', '2D-атлас', 'Классическая карта регионов с живым океанским прибоем', '🗺️')}
      </div>
      {caps.reason && <div className="text-xs text-[#7A2E16]">{caps.reason}</div>}
    </div>
  );
};

import React from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { CrosswordWord } from '../types';

export interface ClueBannerProps {
  word: CrosswordWord | null;
  className?: string;
  onPrevWord?: () => void;
  onNextWord?: () => void;
  /** Retained for backward-compatibility if passed, but uses unified Cozy styling */
  variant?: any;
}

const CHEVRON_BUTTON_CLASS =
  'cw-spring-btn shrink-0 flex items-center justify-center w-11 h-11 min-w-[44px] min-h-[44px] rounded-full border-[1.5px] border-[#5C3F26] dark:border-[#44372C] bg-gradient-to-b from-[#EFE2C8] to-[#DAC29B] dark:from-[#362D24] dark:to-[#282019] text-[#28190D] dark:text-[#D5C7B8] hover:from-[#F4E9D2] hover:to-[#E2CBAA] hover:border-[#B84020] dark:hover:bg-[#342A21] shadow-[0_2.5px_0_#382516,0_4px_8px_rgba(28,16,8,0.22),inset_0_1px_0_rgba(244,236,220,0.82)] dark:shadow-[0_2px_0_#140F0B] cursor-pointer';

/**
 * Clue card shown at the top of the bottom solving panel.
 * The panel itself provides the solid background, so the banner is chrome-free.
 */
export const ClueBanner: React.FC<ClueBannerProps> = ({
  word,
  className = '',
  onPrevWord,
  onNextWord,
}) => {
  const [isExpanded, setIsExpanded] = React.useState(false);

  React.useEffect(() => {
    setIsExpanded(false);
  }, [word?.id]);

  if (!word) {
    return (
      <div
        data-testid="clue-banner"
        data-ui-role="clue-banner"
        className={`w-full max-w-xl mx-auto px-4 py-3 text-center select-none ${className}`}
      >
        <span className="block font-serif italic text-[15px] text-[#5C4430] dark:text-[#A69B8D]">
          Выберите слово на сетке, чтобы начать разгадывание
        </span>
      </div>
    );
  }

  const directionText = word.direction === 'H' ? 'По горизонтали' : 'По вертикали';

  return (
    <div
      data-testid="clue-banner"
      data-ui-role="clue-banner"
      className={`w-full max-w-xl mx-auto flex items-center gap-1.5 select-none transition-all duration-200 ${className}`}
    >
      {onPrevWord && (
        <button
          type="button"
          onClick={onPrevWord}
          aria-label="Предыдущее слово"
          title="Предыдущее слово"
          className={CHEVRON_BUTTON_CLASS}
        >
          <ChevronLeft className="w-5 h-5 stroke-[2.4]" />
        </button>
      )}

      <div
        onClick={() => setIsExpanded((prev) => !prev)}
        className="flex-1 min-w-0 py-1.5 px-1 cursor-pointer active:opacity-80 transition-opacity"
        title="Нажмите, чтобы развернуть/свернуть определение"
      >
        {/* Meta line: direction • length (+ solved chip) */}
        <div className="flex items-center justify-center gap-2 mb-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-gradient-to-b from-[#EAD5B0] to-[#D9BC8A] dark:from-[#332A21] dark:to-[#282019] border border-[#7A5430] dark:border-[#46382C] text-[11.5px] leading-4 font-sans font-bold tracking-wide text-[#2E1B0C] dark:text-[#DEB882] shadow-[0_1px_0_#4A321D,inset_0_1px_0_rgba(244,236,220,0.75)]">
            <span className="text-[#B84020] dark:text-[#E2A053] text-[9px]">◆</span>
            {`${directionText} • ${word.answer.length} букв`}
            <span className="text-[#B84020] dark:text-[#E2A053] text-[9px]">◆</span>
          </span>
          {word.solved && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] leading-none font-sans font-bold bg-[#C4DFC8] dark:bg-[#2A382C] border border-[#244B33] text-[#183824] dark:text-[#9BC4A3] shadow-[0_1px_0_#183623]">
              <Check className="w-3 h-3 stroke-[2.5]" />
              Разгадано
            </span>
          )}
        </div>

        {/* Clue text */}
        <p
          className={`font-serif font-bold text-[16px] sm:text-[16.5px] leading-snug text-center text-[#1E140C] dark:text-[#F2E9DC] transition-all ${
            isExpanded ? '' : 'line-clamp-3'
          }`}
        >
          {`«${word.clue}»`}
        </p>
      </div>

      {onNextWord && (
        <button
          type="button"
          onClick={onNextWord}
          aria-label="Следующее слово"
          title="Следующее слово"
          className={CHEVRON_BUTTON_CLASS}
        >
          <ChevronRight className="w-5 h-5 stroke-[2.4]" />
        </button>
      )}
    </div>
  );
};

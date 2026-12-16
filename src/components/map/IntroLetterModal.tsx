import React, { useState, useCallback, useEffect } from 'react';
import { Compass, Feather, Sparkles } from 'lucide-react';
import { sounds } from '../../utils/sound';

export interface IntroLetterModalProps {
  isOpen: boolean;
  onStart: () => void;
}

export const IntroLetterModal: React.FC<IntroLetterModalProps> = ({ isOpen, onStart }) => {
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      try {
        sounds.playPaperFlutter();
      } catch {}
    }
  }, [isOpen]);

  const handleStart = useCallback(() => {
    try {
      sounds.playLetterCorrect();
    } catch {}
    setClosing(true);
    setTimeout(() => {
      onStart();
    }, 250);
  }, [onStart]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Письмо Гильдии Картографов"
      data-testid="intro-letter-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none"
    >
      {/* Dimmed Warm Backdrop */}
      <div
        className={`absolute inset-0 bg-[#2D2620]/60 dark:bg-black/75 backdrop-blur-sm transition-opacity duration-300 ${
          closing ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Parchment Letter Card */}
      <div
        className={`relative w-full max-w-[440px] rounded-[24px] bg-[#FAF6EE] dark:bg-[#201A15] border-2 border-[#D8CFC0] dark:border-[#423428] shadow-[0_20px_60px_rgba(45,38,32,0.45)] p-6 sm:p-7 flex flex-col items-center text-center transition-all duration-300 ${
          closing ? 'scale-95 opacity-0' : 'scale-100 opacity-100'
        }`}
        style={{
          boxShadow: '0 20px 50px rgba(0,0,0,0.35), inset 0 0 40px rgba(216,196,168,0.2)',
        }}
      >
        {/* Wax Seal Badge with Feather */}
        <div className="relative -mt-12 mb-4 w-16 h-16 rounded-full bg-gradient-to-br from-[#BD6346] to-[#8C3A24] dark:from-[#C9733F] dark:to-[#8E4420] border-3 border-[#FAF6EE] dark:border-[#201A15] shadow-[0_8px_20px_rgba(189,99,70,0.4)] flex items-center justify-center text-white">
          <Feather className="w-8 h-8 text-[#FFFDF9]" />
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#D4A359] text-[10px] font-bold text-[#2D2620] shadow-sm">
            ★
          </span>
        </div>

        {/* Guild Subtitle */}
        <div className="flex items-center gap-1.5 text-xs font-serif uppercase tracking-[0.2em] text-[#8C7A6B] dark:text-[#A69B8D] mb-1">
          <Sparkles className="w-3.5 h-3.5 text-[#D4A359]" />
          <span>Гильдия Картографов</span>
          <Sparkles className="w-3.5 h-3.5 text-[#D4A359]" />
        </div>

        {/* Title */}
        <h2 className="font-serif font-bold text-[22px] sm:text-[24px] text-[#2D2620] dark:text-[#F7F2EC] leading-tight mb-3">
          Атлас Знаний ждёт тебя!
        </h2>

        {/* Letter Body */}
        <div className="space-y-3 font-serif text-[15px] leading-relaxed text-[#5C5248] dark:text-[#D5CABE] mb-6">
          <p>
            Время стёрло чернила со старинного Атласа. Земли поблекли, а слова потеряли свои буквы.
          </p>
          <p className="italic text-[#7A6B5D] dark:text-[#BFAF9F] border-y border-[#E8DFCFA0] dark:border-[#3A2E24] py-2">
            «Лишь тот, кто находит верные слова, возвращает миру свет и ясность».
          </p>
          <p>
            Твоё ученичество начинается в <strong className="text-[#BD6346] dark:text-[#E2A053] font-semibold">Великой Саванне</strong>. Разгадывай слова страница за страницей, собирай лупы и открой все тайны континентов!
          </p>
        </div>

        {/* Start CTA Button */}
        <button
          type="button"
          data-testid="intro-start-button"
          onClick={handleStart}
          className="w-full h-14 rounded-full bg-[#BD6346] hover:bg-[#A9553A] dark:bg-[#C9733F] dark:hover:bg-[#B5652F] text-white font-serif font-bold text-[17px] shadow-[0_8px_24px_rgba(189,99,70,0.38)] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
        >
          <Compass className="w-5 h-5" />
          <span>В путь</span>
        </button>
      </div>
    </div>
  );
};

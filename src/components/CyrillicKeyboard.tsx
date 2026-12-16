import React, { useCallback } from 'react';
import { Delete } from 'lucide-react';
import { sounds } from '../utils/sound';
import { platform } from '../services/platform';

export interface CyrillicKeyboardProps {
  onKeyPress: (char: string) => void;
  onBackspace: () => void;
  disabled?: boolean;
  className?: string;
}

// 3 compact rows matching standard Russian JCUKEN layout (32 Cyrillic letters + ⌫)
export const KEYBOARD_ROW_1 = ['Й', 'Ц', 'У', 'К', 'Е', 'Н', 'Г', 'Ш', 'Щ', 'З', 'Х', 'Ъ'] as const;
export const KEYBOARD_ROW_2 = ['Ф', 'Ы', 'В', 'А', 'П', 'Р', 'О', 'Л', 'Д', 'Ж', 'Э'] as const;
export const KEYBOARD_ROW_3 = ['Я', 'Ч', 'С', 'М', 'И', 'Т', 'Ь', 'Б', 'Ю'] as const;

// Shared tactile key styling (height 48px; min-h-[42px] is the touch-ergonomics floor checked by tests)
const KEY_BASE_CLASS =
  'cw-keycap flex-1 h-[48px] min-h-[42px] flex items-center justify-center rounded-[10px] cursor-pointer disabled:opacity-40 select-none touch-manipulation';

const LETTER_KEY_CLASS = `${KEY_BASE_CLASS} text-[#1E140C] dark:text-[#F2E9DC] font-serif text-[17.5px] font-bold leading-none`;

/**
 * On-screen Russian keyboard. Rendered inside the solid bottom solving panel,
 * which provides the background and the safe-area padding.
 */
export const CyrillicKeyboard: React.FC<CyrillicKeyboardProps> = ({
  onKeyPress,
  onBackspace,
  disabled = false,
  className = '',
}) => {
  const handleKeyClick = useCallback(
    (char: string) => {
      if (disabled) return;
      sounds.playKeyType();
      try {
        platform.hapticFeedback?.('light');
      } catch {}
      onKeyPress(char);
    },
    [disabled, onKeyPress]
  );

  const handleBackspaceClick = useCallback(() => {
    if (disabled) return;
    sounds.playKeyType();
    try {
      platform.hapticFeedback?.('light');
    } catch {}
    onBackspace();
  }, [disabled, onBackspace]);

  return (
    <div
      data-testid="cyrillic-keyboard"
      data-ui-role="virtual-keyboard"
      className={`w-full max-w-xl mx-auto px-1.5 pt-1 pb-2 select-none touch-manipulation ${className}`}
    >
      <div className="flex flex-col gap-1.5 rounded-[14px] bg-[#362315]/16 dark:bg-[#0D0906]/55 border border-[#4A3220]/35 dark:border-[#3D2E22] p-1.5 shadow-[inset_0_2px_6px_rgba(28,16,8,0.22)]">
        {/* Row 1: 12 keys */}
        <div className="flex items-center justify-center gap-1 w-full">
          {KEYBOARD_ROW_1.map((char) => (
            <button
              key={char}
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleKeyClick(char)}
              aria-label={`Буква ${char}`}
              data-testid={`key-${char}`}
              className={`${LETTER_KEY_CLASS} flex-col min-w-[22px] max-w-[44px]`}
            >
              <span>{char}</span>
              {char === 'Е' && (
                <span className="text-[9px] mt-0.5 text-[#5C4430] dark:text-[#A69B8D] font-normal leading-none opacity-85">
                  ё
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Row 2: 11 keys (indented by ~half a key) */}
        <div className="flex items-center justify-center gap-1 w-full px-[4%]">
          {KEYBOARD_ROW_2.map((char) => (
            <button
              key={char}
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleKeyClick(char)}
              aria-label={`Буква ${char}`}
              data-testid={`key-${char}`}
              className={`${LETTER_KEY_CLASS} min-w-[22px] max-w-[44px]`}
            >
              {char}
            </button>
          ))}
        </div>

        {/* Row 3: 9 letters + Backspace = 10 keys */}
        <div className="flex items-center justify-center gap-1 w-full">
          {KEYBOARD_ROW_3.map((char) => (
            <button
              key={char}
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleKeyClick(char)}
              aria-label={`Буква ${char}`}
              data-testid={`key-${char}`}
              className={`${LETTER_KEY_CLASS} min-w-[22px] max-w-[44px]`}
            >
              {char}
            </button>
          ))}

          {/* Tactile Terracotta & Brass Backspace Key */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleBackspaceClick}
            aria-label="Стереть букву"
            data-testid="keyboard-backspace"
            className="cw-spring-btn flex-[1.6] h-[48px] min-h-[42px] min-w-[48px] max-w-[64px] flex items-center justify-center rounded-[10px] cursor-pointer disabled:opacity-40 select-none touch-manipulation bg-gradient-to-b from-[#C85A38] to-[#9E381B] dark:from-[#542818] dark:to-[#3D1B0F] border border-[#6E2610] border-b-[3.5px] border-b-[#3A1206] text-[#F4ECDC] shadow-[0_2px_4px_rgba(28,16,8,0.28)]"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

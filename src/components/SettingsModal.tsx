import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, RotateCcw, X, Check, AlertTriangle } from 'lucide-react';
import { platform } from '../services/platform';

export interface SettingsModalProps {
  /**
   * Whether the modal dialog is currently visible.
   */
  isOpen: boolean;

  /**
   * Callback to close the modal.
   */
  onClose: () => void;

  /**
   * Whether audio (BGM and SFX) is currently muted.
   */
  isAudioMuted: boolean;

  /**
   * Callback to toggle audio mute state.
   */
  onToggleAudio: () => void;

  /**
   * Callback to reset all local progress across regions.
   */
  onResetProgress: () => void;
}

/**
 * SettingsModal — Milestone 2 Minimal Cozy Settings Dialog.
 *
 * Requirements:
 * - Minimal UI chrome: no clutter, no rank/coins/MMO counters.
 * - Strictly <= 2 options:
 *   Option 1: Звук и Музыка (audio toggle).
 *   Option 2: Сбросить прогресс (reset progress with inline confirmation).
 * - "Warm Paper & Botanical Sage" palette with clean Cyrillic typography.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  isAudioMuted,
  onToggleAudio,
  onResetProgress,
}) => {
  const [isConfirmingReset, setIsConfirmingReset] = useState<boolean>(false);
  const [resetSuccessNotice, setResetSuccessNotice] = useState<boolean>(false);
  const modalRef = useRef<HTMLDivElement>(null);

  // Clear confirmation states whenever modal open state changes
  useEffect(() => {
    if (!isOpen) {
      setIsConfirmingReset(false);
      setResetSuccessNotice(false);
    }
  }, [isOpen]);

  // Handle ESC key to dismiss modal
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAudioToggle = () => {
    try {
      platform.hapticFeedback?.('light');
    } catch {
      // safe fallback
    }
    onToggleAudio();
  };

  const handleStartReset = () => {
    try {
      platform.hapticFeedback?.('medium');
    } catch {
      // safe fallback
    }
    setIsConfirmingReset(true);
  };

  const handleCancelReset = () => {
    try {
      platform.hapticFeedback?.('light');
    } catch {
      // safe fallback
    }
    setIsConfirmingReset(false);
  };

  const handleConfirmReset = () => {
    try {
      platform.hapticFeedback?.('warning');
    } catch {
      // safe fallback
    }
    onResetProgress();
    setIsConfirmingReset(false);
    setResetSuccessNotice(true);
    setTimeout(() => {
      setResetSuccessNotice(false);
    }, 2500);
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
      onClose();
    }
  };

  return (
    <div
      data-testid="settings-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#2D2620]/45 backdrop-blur-sm transition-opacity duration-200"
    >
      <div
        ref={modalRef}
        data-testid="settings-modal"
        className="relative w-full max-w-sm sm:max-w-md bg-[#FAF8F5] dark:bg-[#1F1913] text-[#23211E] dark:text-[#F7F2EC] rounded-3xl p-6 sm:p-7 shadow-[0_20px_54px_rgba(45,38,32,0.28)] border border-[#E2DDD3] dark:border-[#3A322C] transition-all transform animate-fade-in"
      >
        {/* Header: Title and Close button */}
        <div className="flex items-center justify-between pb-4 border-b border-[#EFEAE1] dark:border-[#332B25]">
          <h2
            id="settings-title"
            className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-[#23211E] dark:text-[#F7F2EC]"
          >
            Настройки
          </h2>
          <button
            type="button"
            data-testid="close-settings"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-12 h-12 min-w-[48px] min-h-[48px] -mr-2 flex items-center justify-center rounded-full text-[#8C857B] dark:text-[#B5A89B] hover:text-[#23211E] dark:hover:text-[#F7F2EC] hover:bg-[#EFEAE1]/70 dark:hover:bg-[#2B241F] transition-colors active:scale-95 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Options List: STRICTLY <= 2 options */}
        <div data-testid="settings-options-list" className="divide-y divide-[#EFEAE1] dark:divide-[#332B25]">
          {/* OPTION 1: Звук и Музыка */}
          <div data-setting-option="audio" className="py-4.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors shrink-0 ${
                  !isAudioMuted
                    ? 'bg-[#E8F0EA] text-[#2C4C3B] dark:bg-[#243428] dark:text-[#9BC4A3]'
                    : 'bg-[#EFEAE1] text-[#8C857B] dark:bg-[#2B241F] dark:text-[#8C7A6B]'
                }`}
              >
                {!isAudioMuted ? (
                  <Volume2 className="w-5 h-5" />
                ) : (
                  <VolumeX className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-base font-semibold text-[#23211E] dark:text-[#F7F2EC] leading-snug">
                  Звук и Музыка
                </div>
                <div className="text-xs text-[#57534E] dark:text-[#B5A89B] leading-tight truncate">
                  {!isAudioMuted ? 'Фоновая музыка и звуки включены' : 'Звуковые эффекты выключены'}
                </div>
              </div>
            </div>

            {/* Toggle Switch with 48x48dp touch area */}
            <button
              type="button"
              role="switch"
              data-testid="toggle-audio"
              aria-checked={!isAudioMuted}
              aria-label="Переключить звук и музыку"
              onClick={handleAudioToggle}
              className="relative flex items-center justify-center min-h-[48px] min-w-[48px] py-2.5 cursor-pointer focus:outline-none"
            >
              <div
                className={`relative inline-flex h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:ring-2 focus:ring-[#2C4C3B]/30 ${
                  !isAudioMuted ? 'bg-[#4A6B53]' : 'bg-[#D5CFBE] dark:bg-[#3A322C]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    !isAudioMuted ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </div>
            </button>
          </div>

          {/* OPTION 2: Сбросить прогресс */}
          <div data-setting-option="reset-progress" className="py-4.5">
            {!isConfirmingReset ? (
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-[#FDF2EE] dark:bg-[#35211B] text-[#C86D51] dark:text-[#E58A6E] shrink-0">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[#23211E] dark:text-[#F7F2EC] leading-snug">
                      Сбросить прогресс
                    </div>
                    <div className="text-xs text-[#57534E] dark:text-[#B5A89B] leading-tight truncate">
                      Очистить разгаданные слова всех регионов
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="reset-progress-button"
                  onClick={handleStartReset}
                  className="shrink-0 px-4 py-3 min-h-[48px] flex items-center justify-center text-xs font-semibold rounded-xl border border-[#E2DDD3] dark:border-[#3A322C] bg-[#FAF8F5] dark:bg-[#28211B] hover:bg-[#FDF2EE] dark:hover:bg-[#35211B] hover:border-[#C86D51]/40 text-[#57534E] dark:text-[#DDD5CB] hover:text-[#C86D51] dark:hover:text-[#E58A6E] transition-all active:scale-95 cursor-pointer"
                >
                  Сбросить
                </button>
              </div>
            ) : (
              /* Inline Confirmation View */
              <div className="rounded-2xl bg-[#FDF2EE] dark:bg-[#2F1E19] border border-[#C86D51]/30 p-3.5 animate-fade-in">
                <div className="flex items-start gap-2.5 mb-3">
                  <AlertTriangle className="w-4 h-4 text-[#C86D51] dark:text-[#E58A6E] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#23211E] dark:text-[#F7F2EC] leading-relaxed">
                    <span className="font-semibold text-[#C86D51] dark:text-[#E58A6E]">Внимание:</span> Стереть весь
                    прогресс на карте? Это действие необратимо.
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    data-testid="cancel-reset-button"
                    onClick={handleCancelReset}
                    className="px-4 py-3 min-h-[48px] flex items-center justify-center text-xs font-medium rounded-xl bg-white dark:bg-[#25201C] border border-[#E2DDD3] dark:border-[#3A322C] text-[#57534E] dark:text-[#DDD5CB] hover:bg-[#EFEAE1]/60 dark:hover:bg-[#2E2722] transition-colors cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-reset-button"
                    onClick={handleConfirmReset}
                    className="px-4 py-3 min-h-[48px] flex items-center justify-center text-xs font-semibold rounded-xl bg-[#C86D51] hover:bg-[#B2583D] text-white shadow-sm transition-colors active:scale-95 cursor-pointer"
                  >
                    Да, сбросить
                  </button>
                </div>
              </div>
            )}

            {/* Temporary Success Toast Indicator */}
            {resetSuccessNotice && (
              <div className="mt-3 flex items-center gap-2 text-xs font-medium text-[#2C4C3B] dark:text-[#9BC4A3] bg-[#E8F0EA] dark:bg-[#243428] border border-[#2C4C3B]/20 dark:border-[#4A6B53]/40 rounded-xl px-3 py-2 animate-fade-in">
                <Check className="w-4 h-4 shrink-0 text-[#2C4C3B] dark:text-[#9BC4A3]" />
                <span>Прогресс успешно сброшен. Все регионы обновлены.</span>
              </div>
            )}
          </div>
        </div>

        {/* Minimal Understated Branding Footer */}
        <div className="pt-4 mt-1 border-t border-[#EFEAE1]/80 dark:border-[#332B25] text-center">
          <span className="font-serif italic text-[11.5px] text-[#8C857B] dark:text-[#A69B8D] tracking-wide">
            CrossWorld v1.1.0 · Уютная Вселенная Слов
          </span>
        </div>
      </div>
    </div>
  );
};

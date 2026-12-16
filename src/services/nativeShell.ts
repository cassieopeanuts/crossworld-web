import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';

/**
 * Native shell behaviour that players expect from a real mobile game:
 *  - Android hardware/gesture Back closes the top-most sheet, then goes up one
 *    screen, and on the root screen sends the game to background (never kills it).
 */

/** Return true if the press was consumed. Last registered runs first. */
export type BackHandler = () => boolean;

const handlers: BackHandler[] = [];
let initialized = false;

export function pushBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  return () => {
    const idx = handlers.lastIndexOf(handler);
    if (idx >= 0) handlers.splice(idx, 1);
  };
}

/** Exposed for tests / web fallback. */
export function handleBackPress(): 'dialog' | 'handler' | 'minimize' {
  // 1. Any open modal sheet listens to Escape — reuse that close path (with its exit animation).
  if (typeof document !== 'undefined' && document.querySelector('[role="dialog"][aria-modal="true"]')) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return 'dialog';
  }
  // 2. Screen-level handlers (crossword -> map, settings -> close, ...)
  for (let i = handlers.length - 1; i >= 0; i--) {
    try {
      if (handlers[i]()) return 'handler';
    } catch (err) {
      console.warn('[nativeShell] back handler failed', err);
    }
  }
  // 3. Root screen: background the game like native titles do.
  if (Capacitor.isNativePlatform()) {
    CapApp.minimizeApp().catch(() => {});
  }
  return 'minimize';
}

export function initNativeShell(): void {
  if (initialized) return;
  initialized = true;
  if (!Capacitor.isNativePlatform()) return;
  CapApp.addListener('backButton', () => {
    handleBackPress();
  }).catch((err) => console.warn('[nativeShell] backButton listener failed', err));
}

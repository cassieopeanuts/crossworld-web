/**
 * Render mode selection: classic 2D atlas vs the 3D "Тропа Слов" diorama.
 *
 * Policy: old Android (< 8) and devices without WebGL2 always get 2D; everyone else gets 3D
 * by default. During web testing a temporary chooser is shown on launch (see RenderModeChooser).
 */
import type { WorldQuality } from './WorldScene';

export type RenderMode = '2d' | '3d';

const STORAGE_KEY = 'cw_render_mode_v1';

export interface RenderCapabilities {
  webgl2: boolean;
  legacyAndroid: boolean;
  androidVersion: number | null;
  /** 3D is allowed on this device */
  can3d: boolean;
  recommended: RenderMode;
  reason: string | null;
}

let cachedCaps: RenderCapabilities | null = null;

function hasWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const ok = !!gl;
    (gl as WebGL2RenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

export function detectCapabilities(): RenderCapabilities {
  if (cachedCaps) return cachedCaps;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const m = ua.match(/Android\s+(\d+)/i);
  const androidVersion = m ? parseInt(m[1], 10) : null;
  const legacyAndroid = androidVersion !== null && androidVersion < 8;
  const webgl2 = typeof document !== 'undefined' ? hasWebGL2() : false;
  const can3d = webgl2 && !legacyAndroid;
  let reason: string | null = null;
  if (!webgl2) reason = 'Устройство не поддерживает WebGL 2';
  else if (legacyAndroid) reason = `Android ${androidVersion} — доступна 2D-карта`;
  cachedCaps = { webgl2, legacyAndroid, androidVersion, can3d, recommended: can3d ? '3d' : '2d', reason };
  return cachedCaps;
}

/** URL override: ?render=2d|3d (or ?render=chooser to force the mode picker) */
export function getUrlRenderMode(): RenderMode | 'chooser' | null {
  if (typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location.search).get('render');
  if (v === 'chooser') return 'chooser';
  if (v === 'pure3d') return '3d';
  return v === '2d' || v === '3d' ? v : null;
}

export function getStoredRenderMode(): RenderMode | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'pure3d') return '3d';
    return v === '2d' || v === '3d' ? v : null;
  } catch {
    return null;
  }
}

export function storeRenderMode(mode: RenderMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {}
}

/**
 * Initial mode without UI: URL param wins, automated browsers keep the legacy 2D flow
 * (existing E2E suites), WebGL2 devices launch straight into the 3D diorama by default.
 */
export function resolveInitialRenderMode(): RenderMode | null {
  const caps = detectCapabilities();
  const url = getUrlRenderMode();
  if (url === 'chooser') return null;
  if (url) return url === '3d' && !caps.can3d ? '2d' : url;
  if (!caps.can3d) return '2d';
  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { webdriver?: boolean };
    if (nav.webdriver || /HeadlessChrome/i.test(nav.userAgent)) return '2d';
  }
  const stored = getStoredRenderMode();
  if (stored) return stored === '3d' && !caps.can3d ? '2d' : stored;
  return '3d';
}

export function detectQuality(): WorldQuality {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q === 'low' || q === 'medium' || q === 'high') return q;
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent);
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory;
  if (!mobile) return cores >= 6 ? 'high' : 'medium';
  if ((mem !== undefined && mem <= 3) || cores <= 4) return 'low';
  return 'medium';
}

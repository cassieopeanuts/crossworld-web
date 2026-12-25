/**
 * Resolves a public/ static asset URL cleanly across root domains (/),
 * GitHub Pages subpaths (/crossworld-web/), AI Studio, and Capacitor WebViews.
 */
export function assetUrl(path: string): string {
  const base =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = path.replace(/^\/+/, '');
  return `${normalizedBase}${cleanPath}`;
}

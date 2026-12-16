import { IPlatformService, PlatformType, UserProfile, PurchaseResult } from './types';

/**
 * Adapter for Telegram Mini Apps (TMA SDK / window.Telegram.WebApp).
 * Supports Telegram Stars (openInvoice), CloudStorage, HapticFeedback, and viral sharing.
 */
export class TelegramPlatform implements IPlatformService {
  public readonly name: PlatformType = 'telegram';
  public readonly isSupported: boolean = true;
  private user: UserProfile | null = null;

  private get webApp(): any {
    return typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
  }

  public async init(): Promise<void> {
    try {
      const app = this.webApp;
      if (app) {
        try { if (typeof app.ready === 'function') app.ready(); } catch {}
        try { if (typeof app.expand === 'function') app.expand(); } catch {}
        try { if (typeof app.enableClosingConfirmation === 'function') app.enableClosingConfirmation(); } catch {}
        try { if (typeof app.disableVerticalSwipes === 'function') app.disableVerticalSwipes(); } catch {}
        try { if (typeof app.requestFullscreen === 'function') app.requestFullscreen(); } catch {}

        // Apply dynamic safe area and viewport CSS variables
        try {
          this.setupSafeAreaAndViewport(app);
        } catch {}

        // Extract player profile from initDataUnsafe
        try {
          const userData = app.initDataUnsafe?.user;
          if (userData && userData.id) {
            const firstName = (userData.first_name || '').trim();
            const lastName = (userData.last_name || '').trim();
            const fullName = `${firstName} ${lastName}`.trim();
            this.user = {
              id: `tg_${userData.id}`,
              name: fullName || userData.username || 'Игрок Telegram',
              username: userData.username,
              avatarUrl: userData.photo_url,
            };
          }
        } catch {}
      }

      // Check query parameter fallback (e.g. ?tg_user_id=123&tg_name=Alice&tg_username=alice&tg_avatar=...)
      if (!this.user && typeof window !== 'undefined') {
        const searchStr = window.location.search || (window.location.hash ? window.location.hash.replace(/^[#?]+/, '?') : '');
        if (searchStr) {
          const params = new URLSearchParams(searchStr);
          const tgUserId = params.get('tg_user_id') || params.get('user_id');
          if (tgUserId) {
            const tgName = params.get('tg_name') || params.get('name') || params.get('tg_first_name');
            const tgUsername = params.get('tg_username') || params.get('username');
            const tgAvatar = params.get('tg_avatar') || params.get('avatar_url') || params.get('tg_photo_url');
            this.user = {
              id: `tg_${tgUserId}`,
              name: tgName || tgUsername || 'Игрок Telegram',
              username: tgUsername || undefined,
              avatarUrl: tgAvatar || undefined,
            };
          }
        }
      }
    } catch (err) {
      console.warn('[TelegramPlatform] Init error:', err);
    }

    if (!this.user) {
      this.user = {
        id: 'tg_guest',
        name: 'Игрок Telegram',
        avatarUrl: undefined,
      };
    }
  }

  private setupSafeAreaAndViewport(app: any): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    const applyMetrics = () => {
      try {
        if (app) {
          const topInset = app.safeAreaInset?.top ?? app.contentSafeAreaInset?.top;
          const bottomInset = app.safeAreaInset?.bottom ?? app.contentSafeAreaInset?.bottom;
          const leftInset = app.safeAreaInset?.left ?? app.contentSafeAreaInset?.left;
          const rightInset = app.safeAreaInset?.right ?? app.contentSafeAreaInset?.right;

          if (topInset !== undefined && topInset >= 0) {
            root.style.setProperty('--tg-safe-area-inset-top', `${topInset}px`);
          }
          if (bottomInset !== undefined && bottomInset >= 0) {
            root.style.setProperty('--tg-safe-area-inset-bottom', `${bottomInset}px`);
          }
          if (leftInset !== undefined && leftInset >= 0) {
            root.style.setProperty('--tg-safe-area-inset-left', `${leftInset}px`);
          }
          if (rightInset !== undefined && rightInset >= 0) {
            root.style.setProperty('--tg-safe-area-inset-right', `${rightInset}px`);
          }
          if (app.viewportHeight) {
            root.style.setProperty('--tg-viewport-height', `${app.viewportHeight}px`);
          }
        }
      } catch {}
    };

    applyMetrics();

    if (app && typeof app.onEvent === 'function') {
      try {
        app.onEvent('viewportChanged', applyMetrics);
        app.onEvent('safeAreaChanged', applyMetrics);
      } catch {}
    }
  }

  public async getUser(): Promise<UserProfile | null> {
    return this.user;
  }

  public async saveData(key: string, value: string): Promise<boolean> {
    const app = this.webApp;
    let cloudSaved = false;

    if (app?.CloudStorage?.setItem) {
      try {
        await new Promise<void>((resolve, reject) => {
          app.CloudStorage.setItem(
            key.substring(0, 128),
            value,
            (err: any, stored: boolean) => {
              if (err) {
                reject(err);
              } else {
                cloudSaved = stored ?? true;
                resolve();
              }
            }
          );
        });
      } catch (cloudErr) {
        console.warn('[TelegramPlatform] CloudStorage.setItem error, falling back to localStorage:', cloudErr);
      }
    }

    // LocalStorage fallback / cache
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`cw_tg_${key}`, value);
        return true;
      }
      return cloudSaved;
    } catch {
      return cloudSaved;
    }
  }

  public async loadData(key: string): Promise<string | null> {
    const app = this.webApp;

    if (app?.CloudStorage?.getItem) {
      try {
        const val = await new Promise<string | null>((resolve) => {
          app.CloudStorage.getItem(key.substring(0, 128), (err: any, value: string) => {
            if (err || value === undefined || value === null) {
              resolve(null);
            } else {
              resolve(value);
            }
          });
        });
        if (val !== null && val !== undefined) {
          return val;
        }
      } catch (cloudErr) {
        console.warn('[TelegramPlatform] CloudStorage.getItem error:', cloudErr);
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(`cw_tg_${key}`);
      }
      return null;
    } catch {
      return null;
    }
  }

  public async showInterstitialAd(): Promise<boolean> {
    const app = this.webApp;
    if (app && typeof app.showAd === 'function') {
      try {
        return await app.showAd();
      } catch {
        return false;
      }
    }
    return true;
  }

  public async showRewardedAd(): Promise<boolean> {
    const app = this.webApp;
    if (app && typeof app.showRewardedAd === 'function') {
      try {
        return await app.showRewardedAd();
      } catch {
        return false;
      }
    }
    return true;
  }

  public async buyItem(itemId: string): Promise<PurchaseResult> {
    const app = this.webApp;
    if (app && typeof app.openInvoice === 'function') {
      return new Promise<PurchaseResult>((resolve) => {
        try {
          const invoiceUrl = `https://t.me/invoice/stars_${itemId}`;
          app.openInvoice(invoiceUrl, (status: string) => {
            if (status === 'paid') {
              resolve({ success: true, itemId });
            } else if (status === 'cancelled') {
              resolve({ success: false, itemId, error: 'Оплата отменена пользователем' });
            } else if (status === 'failed') {
              resolve({ success: false, itemId, error: 'Ошибка проведения платежа Telegram Stars' });
            } else {
              resolve({
                success: status === 'paid',
                itemId,
                error: status !== 'paid' ? status : undefined,
              });
            }
          });
        } catch (e: any) {
          resolve({
            success: false,
            itemId,
            error: e?.message || 'Invoice failed',
          });
        }
      });
    }

    // Fallback simulation for dev/preview
    return {
      success: true,
      itemId,
    };
  }

  public enableClosingConfirmation(): void {
    try {
      const app = this.webApp;
      if (app && typeof app.enableClosingConfirmation === 'function') {
        app.enableClosingConfirmation();
      }
    } catch (err) {
      console.warn('[TelegramPlatform] enableClosingConfirmation error:', err);
    }
  }

  public async showBannerAd(_location: 'top' | 'bottom' = 'bottom'): Promise<boolean> {
    return true; // No-op fallback on Telegram Mini Apps
  }

  public async hideBannerAd(): Promise<boolean> {
    return true; // No-op fallback on Telegram Mini Apps
  }

  public hapticFeedback(type: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void {
    try {
      const app = this.webApp;
      const haptic = app?.HapticFeedback;
      if (!haptic) return;
      if (type === 'light' || type === 'medium' || type === 'heavy') {
        haptic.impactOccurred?.(type);
      } else if (type === 'success' || type === 'error' || type === 'warning') {
        haptic.notificationOccurred?.(type === 'warning' ? 'warning' : type);
      } else if (type === 'selection') {
        haptic.selectionChanged?.();
      }
    } catch {
      // Safe no-op
    }
  }

  public async inviteFriends(roomId?: string, customText?: string): Promise<boolean> {
    const targetRoom = roomId || this.getDeepLinkRoom() || 'tg_test_lobby';
    const env =
      (typeof globalThis !== 'undefined' && (globalThis as any).process?.env) ||
      (typeof import.meta !== 'undefined' && (import.meta as any).env) ||
      {};
    const botUsername = env.VITE_TELEGRAM_BOT_NAME || env.VITE_TELEGRAM_BOT || 'crossworld_game_bot';
    const appName = env.VITE_TELEGRAM_APP_NAME || 'app';
    const directLink = `https://t.me/${botUsername}/${appName}?startapp=room_${encodeURIComponent(targetRoom)}`;
    const text =
      customText ||
      '🌟 Присоединяйся ко мне в CrossWorld! Разгадываем бесконечный кроссворд вместе в реальном времени:';
    return this.share(text, directLink);
  }

  /**
   * Extracts raw start_param from Telegram WebApp or URL search/hash query.
   */
  public getStartParam(): string | null {
    const app = this.webApp;
    if (app?.initDataUnsafe?.start_param) {
      return String(app.initDataUnsafe.start_param);
    }
    if (typeof window !== 'undefined') {
      if (window.location?.search) {
        const params = new URLSearchParams(window.location.search);
        const p =
          params.get('tgWebAppStartParam') ||
          params.get('start_param') ||
          params.get('startapp') ||
          null;
        if (p) return p;
      }
      if (window.location?.hash) {
        const hashStr = window.location.hash.replace(/^[#?]+/, '');
        const hashParams = new URLSearchParams(hashStr);
        const p =
          hashParams.get('tgWebAppStartParam') ||
          hashParams.get('start_param') ||
          hashParams.get('startapp') ||
          null;
        if (p) return p;
      }
    }
    return null;
  }

  /**
   * Extracts target co-op room ID from Telegram deep link parameters.
   * Strips 'room_' prefix if present (e.g., 'room_tg_test_lobby' -> 'tg_test_lobby').
   */
  public getDeepLinkRoom(): string | null {
    const raw = this.getStartParam();
    if (raw) {
      return raw.startsWith('room_') ? raw.slice(5) : raw;
    }
    if (typeof window !== 'undefined') {
      if (window.location?.search) {
        const params = new URLSearchParams(window.location.search);
        const r = params.get('room');
        if (r) return r;
      }
      if (window.location?.hash) {
        const hashStr = window.location.hash.replace(/^[#?]+/, '');
        const hashParams = new URLSearchParams(hashStr);
        const r = hashParams.get('room');
        if (r) return r;
      }
    }
    return null;
  }

  public async share(text: string, url?: string): Promise<boolean> {
    const shareUrl = url || (typeof window !== 'undefined' ? window.location.href : 'https://t.me/crossworld_game_bot/app');
    const telegramShareLink = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(text)}`;

    const app = this.webApp;
    if (app && typeof app.openTelegramLink === 'function') {
      try {
        app.openTelegramLink(telegramShareLink);
        return true;
      } catch {
        // Fallback below
      }
    }

    if (typeof window !== 'undefined') {
      try {
        window.open(telegramShareLink, '_blank');
        return true;
      } catch {
        // Fallback below
      }
    }

    return false;
  }

  public async addToFavorites(): Promise<boolean> {
    const app = this.webApp;
    if (app && typeof app.addToHomeScreen === 'function') {
      try {
        app.addToHomeScreen();
        return true;
      } catch {
        return false;
      }
    }
    return true;
  }
}

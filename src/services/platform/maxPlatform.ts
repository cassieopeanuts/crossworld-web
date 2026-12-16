import { IPlatformService, PlatformType, UserProfile, PurchaseResult } from './types';

/**
 * Adapter for MAX Messenger (Мессенджер МАКС - национальная цифровая платформа РФ).
 * Integrates with MAX Bridge SDK (window.WebApp / max-web-app.js).
 */
export class MAXPlatform implements IPlatformService {
  public readonly name: PlatformType = 'max';
  public readonly isSupported: boolean = true;
  private user: UserProfile | null = null;

  private get webApp(): any {
    return typeof window !== 'undefined' ? (window as any).WebApp : null;
  }

  public async init(): Promise<void> {
    try {
      const app = this.webApp;
      if (app) {
        if (typeof app.ready === 'function') {
          app.ready();
        }
        if (typeof app.expand === 'function') {
          app.expand();
        }

        // Extract user profile from validated or raw initData
        const userData = app.initDataUnsafe?.user;
        if (userData && (userData.id !== undefined && userData.id !== null)) {
          const firstName = userData.first_name || '';
          const lastName = userData.last_name || '';
          const fullName = `${firstName} ${lastName}`.trim();
          const displayName = fullName || userData.name || userData.username || 'Игрок МАКС';
          this.user = {
            id: `max_${userData.id}`,
            name: displayName,
            avatarUrl: userData.photo_url || userData.avatarUrl,
          };
        }
      }

      // Check URL param fallback (e.g. ?max_user_id=123)
      if (!this.user && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const maxUserId = params.get('max_user_id');
        if (maxUserId) {
          this.user = {
            id: `max_${maxUserId}`,
            name: 'Игрок МАКС',
            avatarUrl: undefined,
          };
        }
      }
    } catch (err) {
      console.warn('[MAXPlatform] Init error:', err);
    }

    if (!this.user) {
      this.user = {
        id: 'max_guest',
        name: 'Игрок МАКС',
        avatarUrl: undefined,
      };
    }
  }

  public async getUser(): Promise<UserProfile | null> {
    return this.user;
  }

  public async saveData(key: string, value: string): Promise<boolean> {
    const app = this.webApp;
    // Try CloudStorage if supported by MAX Bridge
    if (app?.CloudStorage?.setItem) {
      try {
        await new Promise<void>((resolve, reject) => {
          app.CloudStorage.setItem(
            key.substring(0, 64),
            value.substring(0, 4096),
            (err: any, stored: boolean) => {
              if (err || !stored) reject(err);
              else resolve();
            }
          );
        });
        return true;
      } catch {
        // Fallback to localStorage
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`cw_max_${key}`, value);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public async loadData(key: string): Promise<string | null> {
    const app = this.webApp;
    if (app?.CloudStorage?.getItem) {
      try {
        const val = await new Promise<string | null>((resolve) => {
          app.CloudStorage.getItem(key.substring(0, 64), (err: any, value: string) => {
            if (err) resolve(null);
            else resolve(value || null);
          });
        });
        if (val !== null && val !== undefined) return val;
      } catch {
        // Fallback to localStorage
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(`cw_max_${key}`);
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
      try {
        const invoiceUrl = `https://pay.max.ru/inv_${itemId}`;
        const result = await new Promise<{ status: string }>((resolve) => {
          let resolved = false;
          const onStatus = (status: string | { status?: string }) => {
            if (resolved) return;
            resolved = true;
            if (typeof status === 'object' && status !== null) {
              resolve({ status: status.status || 'unknown' });
            } else {
              resolve({ status: String(status) });
            }
          };

          try {
            // Support both openInvoice(url, callback) and openInvoice({ itemId }, callback)
            const ret = app.openInvoice(invoiceUrl, onStatus);
            if (ret && typeof ret.then === 'function') {
              ret.then((res: any) => onStatus(res?.status || (res ? 'paid' : 'failed'))).catch(() => onStatus('failed'));
            }
          } catch {
            onStatus('failed');
          }
        });

        if (result.status === 'paid' || result.status === 'success') {
          return { success: true, itemId };
        }
        return {
          success: false,
          itemId,
          error: result.status === 'failed' ? 'Ошибка оплаты в MAX' : result.status,
        };
      } catch (e: any) {
        return {
          success: false,
          itemId,
          error: e?.message || 'Invoice failed',
        };
      }
    }

    // Fallback simulation for dev/preview
    return {
      success: true,
      itemId,
    };
  }

  public hapticFeedback(type: 'light' | 'medium' | 'heavy' | 'success' | 'error'): void {
    const app = this.webApp;
    if (!app?.HapticFeedback) return;
    try {
      if (type === 'light' || type === 'medium' || type === 'heavy') {
        app.HapticFeedback.impactOccurred?.(type);
      } else if (type === 'success' || type === 'error') {
        app.HapticFeedback.notificationOccurred?.(type);
      }
    } catch {
      // Safe no-op on desktop or unsupported devices
    }
  }

  public async inviteFriends(): Promise<boolean> {
    const inviteUrl = 'https://max.ru/apps/crossworld';
    const text = '🌟 Присоединяйся ко мне в бесконечном кроссворде CrossWorld в МАКС!';
    return this.share(text, inviteUrl);
  }

  public async share(text: string, url?: string): Promise<boolean> {
    const app = this.webApp;
    const shareUrl = url || 'https://max.ru/apps/crossworld';
    const cleanText = text?.trim() || 'Играй в CrossWorld!';

    if (app && typeof app.shareUrl === 'function') {
      try {
        app.shareUrl(shareUrl, cleanText);
        return true;
      } catch {
        // Fallback
      }
    }

    if (app && typeof app.shareMessage === 'function') {
      try {
        app.shareMessage({ text: cleanText, url: shareUrl });
        return true;
      } catch {
        // Fallback
      }
    }

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'CrossWorld', text: cleanText, url: shareUrl });
        return true;
      } catch {
        // Fallback
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${cleanText} ${shareUrl}`);
        return true;
      } catch {
        // Fallback
      }
    }

    return false;
  }

  /**
   * Share crossword challenge directly to a MAX chat.
   */
  public async shareToChat(chatId: string, text?: string, url?: string): Promise<boolean> {
    const app = this.webApp;
    const shareUrl = url || 'https://max.ru/apps/crossworld';
    const cleanText = text?.trim() || 'Играй в CrossWorld!';

    if (app && typeof app.shareToChat === 'function') {
      try {
        await app.shareToChat(chatId, cleanText, shareUrl);
        return true;
      } catch {
        return false;
      }
    }

    return this.share(cleanText, shareUrl);
  }

  /**
   * Share crossword tournament or stats to a public MAX channel.
   */
  public async shareToChannel(channelId: string, text?: string, url?: string): Promise<boolean> {
    const app = this.webApp;
    const shareUrl = url || 'https://max.ru/apps/crossworld';
    const cleanText = text?.trim() || 'Играй в CrossWorld!';

    if (app && typeof app.shareToChannel === 'function') {
      try {
        await app.shareToChannel(channelId, cleanText, shareUrl);
        return true;
      } catch {
        return false;
      }
    }

    return this.share(cleanText, shareUrl);
  }

  public async addToFavorites(): Promise<boolean> {
    const app = this.webApp;
    if (app && typeof app.addToFavorites === 'function') {
      try {
        await app.addToFavorites();
        return true;
      } catch {
        return false;
      }
    }
    return true;
  }
}

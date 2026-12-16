import { IPlatformService, PlatformType, UserProfile, PurchaseResult } from './types';

// Declaring OK FAPI types supporting both lowercase 'ui' and uppercase 'UI'
declare global {
  interface Window {
    FAPI?: {
      init: (apiServer: string, apiConnection: string, onSuccess: () => void, onFail: (e: unknown) => void) => void;
      Client: {
        call: (params: Record<string, unknown>, callback: (status: string, data: unknown, error: unknown) => void) => void;
      };
      UI?: Record<string, any>;
      ui?: Record<string, any>;
    };
  }
}

export class OKPlatform implements IPlatformService {
  public readonly type: PlatformType = 'ok';
  public readonly name: PlatformType = 'ok';
  public readonly isSupported: boolean = true;
  private user: UserProfile | null = null;
  private isInitialized: boolean = false;

  private get fapiUI(): any {
    if (typeof window === 'undefined' || !window.FAPI) return null;
    return window.FAPI.ui || window.FAPI.UI || null;
  }

  public async init(): Promise<void> {
    if (typeof window === 'undefined') return;

    const urlParams = new URLSearchParams(window.location.search);
    const apiServer = urlParams.get('api_server') || '';
    const apiConnection = urlParams.get('apiconnection') || '';
    const loggedUserId = urlParams.get('logged_user_id') || '';

    // Register mobile touch iframe resize handling
    this.setupMobileIframeResize();

    // Load FAPI script dynamically if not present
    if (!window.FAPI) {
      await new Promise<void>((resolve) => {
        const script = document.createElement('script');
        script.src = 'https://api.ok.ru/js/fapi5.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => resolve();
        document.head.appendChild(script);
      });
    }

    if (window.FAPI && apiServer && apiConnection) {
      await new Promise<void>((resolve) => {
        try {
          window.FAPI!.init(
            apiServer,
            apiConnection,
            () => {
              this.isInitialized = true;
              this.resizeIframe();
              resolve();
            },
            () => {
              this.isInitialized = false;
              resolve();
            }
          );
        } catch {
          this.isInitialized = false;
          resolve();
        }
      });
    }

    if (this.isInitialized && window.FAPI) {
      try {
        const currentUser = await new Promise<any>((resolve) => {
          window.FAPI!.Client.call(
            {
              method: 'users.getCurrentUser',
              fields: 'uid,first_name,last_name,pic_1',
            },
            (status: string, data: any) => {
              if (status === 'ok' && data) {
                resolve(data);
              } else {
                resolve(null);
              }
            }
          );
        });

        if (currentUser) {
          this.user = {
            id: `ok_${currentUser.uid}`,
            name: `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim() || 'Игрок OK',
            avatarUrl: currentUser.pic_1,
          };
        }
      } catch {
        // Fallback
      }
    }

    if (!this.user) {
      this.user = {
        id: loggedUserId ? `ok_${loggedUserId}` : 'ok_guest',
        name: 'Игрок OK',
        avatarUrl: undefined,
      };
    }
  }

  public async getUser(): Promise<UserProfile | null> {
    return this.user;
  }

  public async saveData(key: string, data: any): Promise<boolean> {
    const value = typeof data === 'string' ? data : JSON.stringify(data);
    const byteLength = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(value).length
      : (typeof (globalThis as any).Buffer !== 'undefined'
          ? (globalThis as any).Buffer.byteLength(value, 'utf8')
          : value.length);

    if (byteLength > 1024) {
      console.warn(
        `[OKPlatform] saveData: payload size (${byteLength} bytes) exceeds OK 1024-byte storage ceiling. Skipping FAPI cloud storage.`
      );
      // Save to localStorage safely to avoid corrupting OK storage or losing local progress
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(`cw_ok_${key}`, value);
        }
      } catch {
        // Storage full
      }
      return false;
    }

    if (this.isInitialized && window.FAPI) {
      try {
        window.FAPI.Client.call(
          {
            method: 'storage.set',
            key: key.substring(0, 32),
            value: value,
          },
          () => {}
        );
      } catch (err) {
        console.warn('[OKPlatform] FAPI storage.set error:', err);
      }
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`cw_ok_${key}`, value);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public async loadData(key: string): Promise<any> {
    let raw: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(`cw_ok_${key}`);
      }
    } catch {
      raw = null;
    }

    if (raw === null || raw === undefined) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  public async showInterstitialAd(): Promise<boolean> {
    const ui = this.fapiUI;
    if (ui && typeof ui.showLoadedAd === 'function') {
      try {
        ui.showLoadedAd();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public async showRewardedAd(timeoutMs: number = 10000): Promise<boolean> {
    const ui = this.fapiUI;
    if (!ui) {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      let finished = false;
      const timer = setTimeout(() => {
        if (!finished) {
          finished = true;
          cleanup();
          console.warn(`[OKPlatform] showRewardedAd timed out after ${timeoutMs}ms`);
          resolve(false);
        }
      }, timeoutMs);

      const prevCallback = (window as any).API_callback;
      (window as any).API_callback = (method: string, result: string, data: any) => {
        if (typeof prevCallback === 'function') {
          try { prevCallback(method, result, data); } catch {}
        }
        if (method === 'showLoadedAd' || method === 'showAd') {
          if (!finished) {
            finished = true;
            cleanup();
            resolve(result === 'ok');
          }
        }
      };

      const cleanup = () => {
        clearTimeout(timer);
        (window as any).API_callback = prevCallback;
      };

      try {
        if (typeof ui.showLoadedAd === 'function') {
          const res = ui.showLoadedAd({ ad_format: 'reward' });
          if (res && typeof res.then === 'function') {
            res.then((val: any) => {
              if (!finished) {
                finished = true;
                cleanup();
                resolve(Boolean(val?.result || val === true || val === 'ok'));
              }
            }).catch(() => {
              if (!finished) {
                finished = true;
                cleanup();
                resolve(false);
              }
            });
          }
        } else if (typeof ui.showAd === 'function') {
          ui.showAd();
        } else {
          cleanup();
          resolve(false);
        }
      } catch (err) {
        if (!finished) {
          finished = true;
          cleanup();
          console.warn('[OKPlatform] showRewardedAd error:', err);
          resolve(false);
        }
      }
    });
  }

  /**
   * Purchase item with OKi currency via FAPI.ui.showPayment / FAPI.UI.showPayment.
   */
  public async buyItem(itemId: string): Promise<PurchaseResult> {
    const ui = this.fapiUI;
    if (!ui) {
      // Fallback for dev / tests outside OK iframe
      return { success: true, itemId };
    }

    return new Promise((resolve) => {
      try {
        const name =
          itemId === 'ink_pack_10' ? '10 флаконов Чернил Творца' :
          itemId === 'ink_pack_3' ? '3 флакона Чернил Творца' :
          itemId.startsWith('vip') ? 'VIP-статус Эрудит' :
          itemId.startsWith('theme') ? 'Тема оформления' : 'Подсказки';
        const price =
          itemId === 'ink_pack_10' ? 150 :
          itemId === 'ink_pack_3' ? 50 :
          itemId.startsWith('vip') ? 199 : 30;

        if (typeof ui.showPayment === 'function') {
          ui.showPayment(
            name,
            'Подсказки для CrossWorld',
            itemId,
            price,
            null,
            null,
            'OK',
            'true'
          );
          resolve({ success: true, itemId });
        } else {
          resolve({ success: false, itemId, error: 'FAPI showPayment not supported' });
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Ошибка оплаты в OK';
        resolve({ success: false, itemId, error: msg });
      }
    });
  }

  public async inviteFriends(): Promise<boolean> {
    const ui = this.fapiUI;
    if (ui && typeof ui.showInvite === 'function') {
      try {
        ui.showInvite('Разгадай бесконечный кроссворд вместе со мной в CrossWorld!');
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public async share(text: string, url?: string): Promise<boolean> {
    const ui = this.fapiUI;
    if (ui && typeof ui.postMediatopic === 'function') {
      try {
        ui.postMediatopic({
          media: [
            { type: 'text', text },
            { type: 'link', url: url || (typeof window !== 'undefined' ? window.location.href : '') },
          ],
        });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public hapticFeedback(type?: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      const ms =
        type === 'light' || type === 'selection'
          ? 15
          : type === 'medium'
          ? 30
          : type === 'heavy'
          ? 60
          : 40;
      try {
        navigator.vibrate(ms);
      } catch {
        // Safe guard
      }
    }
  }

  public async addToFavorites(): Promise<boolean> {
    return true;
  }

  /**
   * Support responsive mobile touch iframe resize events.
   */
  public resizeIframe(width?: number, height?: number): void {
    if (typeof window === 'undefined') return;
    const w = width || window.innerWidth;
    const h = height || window.innerHeight;
    const ui = this.fapiUI;

    if (typeof ui?.setWindowSize === 'function') {
      try {
        ui.setWindowSize(w, h);
      } catch {
        // Ignored
      }
    }

    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'ok_resize', width: w, height: h }, '*');
      }
    } catch {
      // Ignored
    }
  }

  private setupMobileIframeResize(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    window.addEventListener('resize', () => this.resizeIframe());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resizeIframe(), 200);
    });
  }
}

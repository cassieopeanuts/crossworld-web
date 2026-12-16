import bridge from '@vkontakte/vk-bridge';
import { IPlatformService, PlatformType, UserProfile, PurchaseResult } from './types';

export class VKPlatform implements IPlatformService {
  public readonly type: PlatformType = 'vk';
  public readonly name: PlatformType = 'vk';
  public readonly isSupported: boolean = true;
  private user: UserProfile | null = null;

  private get bridge(): any {
    if (typeof window !== 'undefined' && (window as any).vkBridge) {
      return (window as any).vkBridge;
    }
    return bridge;
  }

  private async bridgeSend(method: string, params?: any, timeoutMs: number = 2000): Promise<any> {
    const bridgeObj = this.bridge;
    if (!bridgeObj || typeof bridgeObj.send !== 'function') {
      return null;
    }
    return Promise.race([
      bridgeObj.send(method, params),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`VK Bridge timeout for ${method}`)), timeoutMs)
      ),
    ]);
  }

  public async init(): Promise<void> {
    try {
      await this.bridgeSend('VKWebAppInit');
      // Fetch user profile
      try {
        const data = await this.bridgeSend('VKWebAppGetUserInfo');
        if (data && data.id) {
          this.user = {
            id: `vk_${data.id}`,
            name: `${data.first_name} ${data.last_name}`.trim(),
            avatarUrl: data.photo_100 || data.photo_200,
          };
        }
      } catch {
        // May fail if user denies profile access
      }
    } catch (e) {
      console.warn('[VKPlatform] Init error:', e);
    }

    if (!this.user) {
      this.user = {
        id: 'vk_guest',
        name: 'Игрок VK',
        avatarUrl: undefined,
      };
    }
  }

  public async getUser(): Promise<UserProfile | null> {
    return this.user;
  }

  public async saveData(key: string, data: any): Promise<boolean> {
    const value = typeof data === 'string' ? data : JSON.stringify(data);
    try {
      await this.bridgeSend('VKWebAppStorageSet', {
        key: key.substring(0, 64),
        value: value.substring(0, 4096),
      });
      return true;
    } catch {
      // Fallback to localStorage
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(`cw_vk_${key}`, value);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    }
  }

  public async loadData(key: string): Promise<any> {
    let raw: string | null = null;
    try {
      const res = await this.bridgeSend('VKWebAppStorageGet', {
        keys: [key.substring(0, 64)],
      });
      if (res && res.keys && res.keys.length > 0) {
        raw = res.keys[0].value || null;
      }
    } catch {
      // Fallback
    }

    if (raw === null || raw === undefined) {
      try {
        if (typeof localStorage !== 'undefined') {
          raw = localStorage.getItem(`cw_vk_${key}`);
        }
      } catch {
        raw = null;
      }
    }

    if (raw === null || raw === undefined) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  public async showInterstitialAd(): Promise<boolean> {
    try {
      const res = await this.bridgeSend('VKWebAppShowNativeAds', { ad_format: 'interstitial' });
      return Boolean(res?.result);
    } catch {
      return false;
    }
  }

  public async showRewardedAd(timeoutMs: number = 60000): Promise<boolean> {
    try {
      const res = await this.bridgeSend('VKWebAppShowNativeAds', { ad_format: 'reward' }, timeoutMs);
      return Boolean(res?.result);
    } catch (e) {
      console.warn('[VKPlatform] showRewardedAd failed or timed out:', e);
      return false;
    }
  }

  public async showBannerAd(location: 'top' | 'bottom' = 'bottom'): Promise<boolean> {
    try {
      const res = await this.bridgeSend('VKWebAppShowBannerAd', {
        banner_location: location,
      });
      return Boolean(res?.result);
    } catch {
      return false;
    }
  }

  public async hideBannerAd(): Promise<boolean> {
    try {
      const res = await this.bridgeSend('VKWebAppHideBannerAd');
      return Boolean(res?.result);
    } catch {
      return false;
    }
  }

  public async buyItem(itemId: string): Promise<PurchaseResult> {
    try {
      const res = await this.bridgeSend('VKWebAppShowOrderBox', {
        type: 'item',
        item: itemId,
      });
      if (res && (res as { success?: boolean }).success) {
        return { success: true, itemId };
      }
      return { success: false, itemId, error: 'Оплата не подтверждена' };
    } catch (e: unknown) {
      console.warn('[VKPlatform] buyItem error:', e);
      const msg = e instanceof Error ? e.message : 'Ошибка оплаты в VK';
      return { success: false, itemId, error: msg };
    }
  }

  public async inviteFriends(): Promise<boolean> {
    try {
      const res = await this.bridgeSend('VKWebAppShowInviteBox');
      return Boolean(res?.success);
    } catch {
      return false;
    }
  }

  public async share(text: string, url?: string): Promise<boolean> {
    const postUrl = url || (typeof window !== 'undefined' ? window.location.href : '');
    try {
      const res = await this.bridgeSend('VKWebAppShowWallPostBox', {
        message: text,
        attachments: postUrl,
      });
      return Boolean(res);
    } catch {
      try {
        const res = await this.bridgeSend('VKWebAppShare', {
          link: postUrl,
        });
        return Boolean(res);
      } catch {
        return false;
      }
    }
  }

  public async addToFavorites(): Promise<boolean> {
    try {
      const res = await this.bridgeSend('VKWebAppAddToFavorites');
      return Boolean((res as any)?.result);
    } catch {
      return false;
    }
  }

  public hapticFeedback(type?: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void {
    try {
      const bridgeObj = this.bridge;
      if (type === 'light' || type === 'medium' || type === 'heavy') {
        bridgeObj?.send?.('VKWebAppTapticImpactOccurred' as any, { style: type });
      } else if (type === 'selection') {
        bridgeObj?.send?.('VKWebAppTapticSelectionChanged' as any);
      } else if (type === 'success' || type === 'error' || type === 'warning') {
        bridgeObj?.send?.('VKWebAppTapticNotificationOccurred' as any, { type: type === 'warning' ? 'warning' : type });
      }
    } catch {
      // Safe no-op on desktop or unsupported devices
    }
  }
}

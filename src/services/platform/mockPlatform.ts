import { IPlatformService, PlatformType, UserProfile, PurchaseResult } from './types';

/**
 * MockPlatform — Cozy Standalone & Development Fallback Platform.
 * Guarantees zero errors, zero console warnings, and instant ad resolution.
 */
export class MockPlatform implements IPlatformService {
  public readonly type: PlatformType = 'mock';
  public readonly name: PlatformType = 'mock';
  public readonly isSupported: boolean = true;
  private user: UserProfile | null = null;
  private inMemoryStorage = new Map<string, string>();

  public async init(): Promise<void> {
    this.user = {
      id: 'mock_player',
      name: 'Игрок',
      avatarUrl: undefined,
    };
  }

  public async getUser(): Promise<UserProfile | null> {
    return this.user;
  }

  public async showRewardedAd(_timeoutMs?: number): Promise<boolean> {
    // Instant ad resolution for cozy local gameplay & development
    return Promise.resolve(true);
  }

  public async showInterstitialAd(): Promise<boolean> {
    return Promise.resolve(true);
  }

  public async saveData(key: string, data: any): Promise<boolean> {
    const value = typeof data === 'string' ? data : JSON.stringify(data);
    this.inMemoryStorage.set(`cw_${key}`, value);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`cw_${key}`, value);
        return true;
      }
      return true;
    } catch {
      // In-memory fallback succeeded
      return true;
    }
  }

  public async loadData(key: string): Promise<any> {
    let raw: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(`cw_${key}`);
      }
    } catch {
      raw = null;
    }

    if (raw === null || raw === undefined) {
      raw = this.inMemoryStorage.get(`cw_${key}`) ?? null;
    }

    if (raw === null) return null;

    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  public hapticFeedback(type?: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error'): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        const duration =
          type === 'light' || type === 'selection'
            ? 15
            : type === 'medium'
            ? 30
            : type === 'heavy'
            ? 60
            : 40;
        navigator.vibrate(duration);
      } catch {
        // Safe no-op
      }
    }
  }

  public async buyItem(itemId: string): Promise<PurchaseResult> {
    return { success: true, itemId };
  }

  public async inviteFriends(_roomId?: string, _customText?: string): Promise<boolean> {
    return true;
  }

  public async share(_text: string, _url?: string): Promise<boolean> {
    return true;
  }

  public async addToFavorites(): Promise<boolean> {
    return true;
  }

  public getDeepLinkRoom(): string | null {
    return null;
  }
}

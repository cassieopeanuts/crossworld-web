import { MockPlatform } from './mockPlatform';
import { PlatformType } from './types';

/**
 * StandalonePlatform — Web standalone browser platform delegating to MockPlatform.
 */
export class StandalonePlatform extends MockPlatform {
  public override readonly type: PlatformType = 'standalone';
  public override readonly name: PlatformType = 'standalone';

  /**
   * Extracts target co-op room ID from URL search or hash parameters in standalone mode.
   * Strips 'room_' prefix if present.
   */
  public override getDeepLinkRoom(): string | null {
    if (typeof window !== 'undefined') {
      if (window.location?.search) {
        const params = new URLSearchParams(window.location.search);
        const r =
          params.get('room') ||
          params.get('startapp') ||
          params.get('start_param') ||
          params.get('tgWebAppStartParam');
        if (r && r.trim()) {
          const trimmed = r.trim();
          return trimmed.startsWith('room_') ? trimmed.slice(5) : trimmed;
        }
      }
      if (window.location?.hash) {
        const hashStr = window.location.hash.replace(/^[#?]+/, '');
        const hashParams = new URLSearchParams(hashStr);
        const r =
          hashParams.get('room') ||
          hashParams.get('startapp') ||
          hashParams.get('start_param') ||
          hashParams.get('tgWebAppStartParam');
        if (r && r.trim()) {
          const trimmed = r.trim();
          return trimmed.startsWith('room_') ? trimmed.slice(5) : trimmed;
        }
      }
    }
    return null;
  }
}

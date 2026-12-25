import React, { useState, useEffect, useCallback } from 'react';
import { CameraState, CrosswordWord } from './types';
import { CrosswordView } from './components/CrosswordView';
import { FlatRegionMap } from './components/FlatRegionMap';
import { SettingsModal } from './components/SettingsModal';
import { ComebackGiftModal } from './components/map/ComebackGiftModal';
import { storageService, CrossWorldSaveData } from './services/storageService';
import { sounds, terrariaBgm } from './utils/sound';
import { platform } from './services/platform';
import { adManager } from './services/adManager';
import { hintService, claimDailyGiftIfAvailable } from './progression/hintService';
import { pushBackHandler } from './services/nativeShell';
import { RenderModeChooser } from './components/RenderModeChooser';
import { resolveInitialRenderMode, storeRenderMode, type RenderMode } from './world/renderMode';
import { getBiomeByRegion } from './world/biomes';
import { biomeAudio } from './world/biomeAudio';

// three.js lives in its own chunk so 2D-only devices never download it
const WorldMap3D = React.lazy(() => import('./components/WorldMap3D').then((m) => ({ default: m.WorldMap3D })));

export interface InfiniteCanvasCameraHandle {
  flyTo: (x: number, y: number, targetZoom?: number, duration?: number, onComplete?: () => void) => void;
  getCamera: () => CameraState;
  setCamera: (c: CameraState) => void;
  requestRender: () => void;
  flyToArc?: (targetX: number, targetY: number, targetZoom?: number, duration?: number, onComplete?: () => void) => void;
  flyToWordVisible?: (word: CrosswordWord, targetZoom?: number, duration?: number, onComplete?: () => void) => void;
  spawnFloatingEmoji?: (emoji: string, worldCoords?: { x: number; y: number }) => void;
  triggerFireworks?: (worldX: number, worldY: number) => void;
  triggerFogDissipation?: (sectorOriginX: number, sectorOriginY: number) => void;
}

export const App: React.FC = () => {
  // 2D atlas vs 3D diorama. `null` = show the launch chooser (?render=chooser).
  const [renderMode, setRenderMode] = useState<RenderMode | null>(() => resolveInitialRenderMode());
  const is3d = renderMode === '3d';

  useEffect(() => {
    terrariaBgm.setSuppressed(is3d);
  }, [is3d]);

  const handleChooseRenderMode = useCallback((mode: RenderMode) => {
    storeRenderMode(mode);
    setRenderMode(mode);
  }, []);

  // Top-Level Routing: 'map' | 'crossword'
  const [viewMode, setViewMode] = useState<'map' | 'crossword'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'crossword' || params.get('mode') === 'surface') {
        return 'crossword';
      }
    }
    return 'map';
  });

  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('region') || 'region_africa_cradle';
    }
    return 'region_africa_cradle';
  });

  // Local Save Data & Settings Modal State
  const [saveData, setSaveData] = useState<CrossWorldSaveData>(() => storageService.load());
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [comebackGift, setComebackGift] = useState<{
    granted: number;
    daysAccumulated: number;
    warmDays: number;
  } | null>(null);

  // One-time interaction gesture listener for graceful AudioContext unlock
  useEffect(() => {
    const unlockAudio = () => {
      if (!storageService.getAudioMuted()) {
        sounds.handleUserGesture();
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true, once: true });
    window.addEventListener('keydown', unlockAudio, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  // Sync initial audio state with persistence
  useEffect(() => {
    const isMuted = storageService.getAudioMuted();
    sounds.setMuted(isMuted);
    terrariaBgm.setMuted(isMuted);
  }, []);

  // Platform initialization & native storage hydration if WebView cache was cleared
  useEffect(() => {
    let active = true;
    platform
      .init()
      .then(() => storageService.hydrateFromPlatform())
      .then((hydrated) => {
        if (active && hydrated) {
          setSaveData({ ...hydrated });
        }
      })
      .catch((err) => {
        console.warn('[Platform] Init fallback:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Avoid stacking the iOS ATT system prompt on top of the Comeback Gift modal
  useEffect(() => {
    if (viewMode === 'map' && renderMode !== null && !comebackGift) {
      const t = window.setTimeout(() => {
        adManager.requestATTIfNeeded().catch(() => {});
      }, 1500);
      return () => window.clearTimeout(t);
    }
  }, [viewMode, renderMode, comebackGift]);

  // Dynamically sync Safari / mobile browser theme-color bar with active view
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const isDark =
      document.documentElement.classList.contains('dark') ||
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const lightColor = viewMode === 'map' ? '#EDE5D6' : '#F8F5EE';
    const darkColor = viewMode === 'map' ? '#130F0C' : '#1E1B18';
    const activeColor = isDark ? darkColor : lightColor;

    document.body.style.backgroundColor = activeColor;
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    metas.forEach((meta) => {
      const media = meta.getAttribute('media');
      if (media?.includes('dark')) {
        meta.setAttribute('content', darkColor);
      } else if (media?.includes('light')) {
        meta.setAttribute('content', lightColor);
      } else {
        meta.setAttribute('content', activeColor);
      }
    });
  }, [viewMode]);

  // Audio Toggle Handler
  const handleToggleAudio = useCallback(() => {
    const currentMuted = storageService.getAudioMuted();
    const nextMuted = !currentMuted;
    sounds.setMuted(nextMuted);
    terrariaBgm.setMuted(nextMuted);
    biomeAudio.setMuted(nextMuted);
    const updated = storageService.setAudioMuted(nextMuted);
    setSaveData({ ...updated });
  }, []);

  // Reset Progress Handler from SettingsModal
  const handleResetProgress = useCallback(() => {
    storageService.resetProgress();
    const fresh = storageService.load();
    setSaveData({ ...fresh });
  }, []);

  // Select Region from Flat Map
  const handleSelectRegion = (regionId: string) => {
    try {
      platform.hapticFeedback?.('medium');
    } catch {}
    storageService.setLastRegionId(regionId);
    setSelectedRegionId(regionId);
    setViewMode('crossword');
  };

  // Back to Flat Map Handler
  const handleBackToMap = () => {
    try {
      platform.hapticFeedback?.('light');
    } catch {}
    setSaveData(storageService.load());
    setViewMode('map');
  };

  // Android hardware Back: close settings, or leave the crossword for the map.
  useEffect(() => {
    return pushBackHandler(() => {
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
        return true;
      }
      if (viewMode === 'crossword') {
        handleBackToMap();
        return true;
      }
      return false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSettingsOpen, viewMode]);

  // Cozy map toast (e.g. daily gift). Set via setMapToast(message); cleared when the toast hides.
  const [mapToast, setMapToast] = useState<string | null>(null);

  // Check daily gift availability on startup
  useEffect(() => {
    try {
      const { granted, daysAccumulated } = claimDailyGiftIfAvailable();
      if (granted > 0) {
        const prog = storageService.getProgression();
        setComebackGift({
          granted,
          daysAccumulated: daysAccumulated || 1,
          warmDays: prog.warmDays ?? 1,
        });
      }
    } catch (e) {
      console.warn('[App] Daily gift check failed:', e);
    }
  }, []);

  const isUnlockAll =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('unlockAll') === '1';

  return (
    <div className="relative w-full h-[100dvh] max-h-[100dvh] overflow-hidden font-sans bg-[#F8F5EE] dark:bg-[#1E1B18] text-[#2D2620] dark:text-[#F2ECE4] transition-colors duration-300">
      {/* ========================================================================= */}
      {/* 0. Map render mode chooser (?render=chooser)                              */}
      {/* ========================================================================= */}
      {renderMode === null && <RenderModeChooser onChoose={handleChooseRenderMode} />}

      {/* ========================================================================= */}
      {/* 1a. 3D Biome Journey Diorama (kept mounted while solving, paused)         */}
      {/* ========================================================================= */}
      {is3d && (
        <div className="absolute inset-0" style={{ visibility: viewMode === 'map' ? 'visible' : 'hidden' }}>
          <React.Suspense
            fallback={
              <div className="absolute inset-0 flex items-center justify-center bg-[#1E140C] text-[#F2E9DC] font-serif text-lg">
                Собираем диораму…
              </div>
            }
          >
          <WorldMap3D
            active={viewMode === 'map'}
            onSelectRegion={handleSelectRegion}
            solvedWordsByRegion={saveData.solvedWordsByRegion}
            audioMuted={saveData.audioMuted}
            onToggleAudio={handleToggleAudio}
            onOpenSettings={() => setIsSettingsOpen(true)}
            lastRegionId={saveData.lastRegionId ?? null}
            toastMessage={mapToast}
            onToastDone={() => setMapToast(null)}
            onSwitchRenderMode={handleChooseRenderMode}
          />
          </React.Suspense>
        </div>
      )}
      {is3d && viewMode === 'map' && (
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          isAudioMuted={saveData.audioMuted}
          onToggleAudio={handleToggleAudio}
          onResetProgress={handleResetProgress}
        />
      )}

      {/* ========================================================================= */}
      {/* 1. Flat 2D Region Map Screen */}
      {/* ========================================================================= */}
      {renderMode === '2d' && viewMode === 'map' && (
        <>
          <FlatRegionMap
            onSelectRegion={handleSelectRegion}
            solvedWordsByRegion={saveData.solvedWordsByRegion}
            audioMuted={saveData.audioMuted}
            onToggleAudio={handleToggleAudio}
            onOpenSettings={() => setIsSettingsOpen(true)}
            initialCenterRegionId={selectedRegionId || 'region_africa_cradle'}
            lastRegionId={saveData.lastRegionId ?? null}
            toastMessage={mapToast}
            onToastDone={() => setMapToast(null)}
            onSwitchRenderMode={handleChooseRenderMode}
          />

          {/* Minimal Settings Modal (Strictly <= 2 Options) */}
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            isAudioMuted={saveData.audioMuted}
            onToggleAudio={handleToggleAudio}
            onResetProgress={handleResetProgress}
          />
        </>
      )}

      {/* ========================================================================= */}
      {/* 2. Cozy Crossword Solving Screen */}
      {/* ========================================================================= */}
      {viewMode === 'crossword' && renderMode !== null && (
        <CrosswordView
          key={selectedRegionId || 'region_africa_cradle'}
          regionId={selectedRegionId || 'region_africa_cradle'}
          biome={is3d ? getBiomeByRegion(selectedRegionId || 'region_africa_cradle') : null}
          onBackToMap={handleBackToMap}
          audioMuted={saveData.audioMuted}
          onToggleAudio={handleToggleAudio}
          onWordSolved={(_rId, _wId) => {
            setSaveData(storageService.load());
          }}
        />
      )}

      {/* Postal Comeback Gift Modal */}
      {comebackGift && viewMode === 'map' && renderMode !== null && !isUnlockAll && (
        <ComebackGiftModal
          isOpen={true}
          granted={comebackGift.granted}
          daysAccumulated={comebackGift.daysAccumulated}
          warmDays={comebackGift.warmDays}
          onDoubleWithAd={async () => {
            const { rewarded } = await adManager.showRewarded('daily_gift_2x');
            if (rewarded) {
              hintService.grantBonus(comebackGift.granted, 'ad_bonus');
              setComebackGift((prev) => (prev ? { ...prev, granted: prev.granted * 2 } : prev));
              setSaveData(storageService.load());
              return true;
            }
            return false;
          }}
          onClaim={() => setComebackGift(null)}
        />
      )}
    </div>
  );
};

export default App;

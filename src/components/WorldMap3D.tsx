import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Settings,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Search,
  MoreHorizontal,
  Plane,
  Bike,
  Aperture,
  Compass,
  Lock,
  Sun,
  Sunset,
  Moon,
  Maximize2,
  Minimize2,
  Play,
  CheckCircle2,
  X,
  CalendarDays,
} from 'lucide-react';
import { WorldScene, type WorldProgress, type LightingMood } from '../world/WorldScene';
import { BIOMES, BIOME_COUNT } from '../world/biomes';
import { biomeAudio } from '../world/biomeAudio';
import { pathXZ } from '../world/terrain';
import { detectQuality, type RenderMode } from '../world/renderMode';
import { REGION_MAP_LAYOUT } from './FlatRegionMap';
import { LevelBadge } from './map/LevelBadge';
import { PassportSheet } from './map/PassportSheet';
import { DailyHubSheet } from './map/DailyHubSheet';
import { IntroLetterModal } from './map/IntroLetterModal';
import { MapToast, MapOverlayStyles } from './map/MapToast';
import { progressionService } from '../progression/progressionService';
import { engagementService } from '../progression/engagementService';
import { countClaimableAchievements, getPlayerGreeting } from '../progression/achievementsService';
import { storageService } from '../services/storageService';
import { adManager } from '../services/adManager';
import { isRegionUnlocked, getRegionUnlockLevel } from '../progression/journey';
import { sounds } from '../utils/sound';

export interface WorldMap3DProps {
  /** False while the crossword is open: rendering + map audio pause */
  active: boolean;
  onSelectRegion: (regionId: string) => void;
  solvedWordsByRegion: Record<string, string[]>;
  audioMuted: boolean;
  onToggleAudio: () => void;
  onOpenSettings: () => void;
  lastRegionId?: string | null;
  toastMessage?: string | null;
  onToastDone?: () => void;
  onSwitchRenderMode?: (mode: RenderMode) => void;
}

const regionInfo = (id: string) => REGION_MAP_LAYOUT.find((r) => r.id === id);

const LIGHTING_ORDER: LightingMood[] = ['day', 'golden', 'sunset'];
const LIGHTING_LABELS: Record<LightingMood, string> = {
  day: 'Освещение: Солнечный день',
  golden: 'Освещение: Золотой час',
  sunset: 'Освещение: Сумерки',
};

export const WorldMap3D: React.FC<WorldMap3DProps> = ({
  active,
  onSelectRegion,
  solvedWordsByRegion,
  audioMuted,
  onToggleAudio,
  onOpenSettings,
  lastRegionId,
  toastMessage,
  onToastDone,
  onSwitchRenderMode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniBgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniLastStateRef = useRef<{ x: number; z: number; s: number } | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const markersContainerRef = useRef<HTMLDivElement | null>(null);
  const markerRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [localToast, setLocalToast] = useState<string | null>(null);
  const [levelProgress, setLevelProgress] = useState(() => progressionService.getProgress());
  const [hasPassportUnread, setHasPassportUnread] = useState(() => progressionService.getState().passportUnread ?? false);
  const [isPassportOpen, setIsPassportOpen] = useState(false);
  const [playerName, setPlayerName] = useState(() => storageService.getPlayerName());
  const [claimableAch, setClaimableAch] = useState(() => countClaimableAchievements());
  const [isDailyHubOpen, setIsDailyHubOpen] = useState(false);
  const [engState, setEngState] = useState(() => engagementService.getState());
  const [pendingBadges, setPendingBadges] = useState(() => engagementService.getPendingBadgeCount());
  const [unlockingPass, setUnlockingPass] = useState(false);

  const urlQuery = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search);
  }, []);
  const isUnlockAll = urlQuery?.get('unlockAll') === '1';

  const [isIntroOpen, setIsIntroOpen] = useState(() => {
    const total = Object.values(solvedWordsByRegion).reduce((a, arr) => a + arr.length, 0);
    return !isUnlockAll && total === 0 && !progressionService.isIntroSeen();
  });

  // Camera, lens & lighting controls
  const [tiltShift, setTiltShift] = useState(true);
  const [tiltBlur, setTiltBlur] = useState(3.6);
  const [pixelMode, setPixelMode] = useState<1 | 2 | 3>(1);
  const [lightingMood, setLightingMood] = useState<LightingMood>('day');
  const [isOverview, setIsOverview] = useState(false);
  const isOverviewRef = useRef(false);
  const [flyMode, setFlyMode] = useState(false);
  const [bikeMode, setBikeMode] = useState(false);
  const [showDistrictSearch, setShowDistrictSearch] = useState(false);
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);

  const toggleTiltShift = useCallback(() => {
    setTiltShift((prev) => {
      const next = !prev;
      sceneRef.current?.setTiltShift(next, tiltBlur);
      return next;
    });
  }, [tiltBlur]);

  const cyclePixelMode = useCallback(() => {
    setPixelMode((prev) => {
      const next = prev === 1 ? 2 : prev === 2 ? 3 : 1;
      const scale = next === 1 ? 1.0 : next === 2 ? 1.85 : 2.75;
      sceneRef.current?.setPixelScale(scale);
      return next;
    });
  }, []);

  const cycleLightingMood = useCallback(() => {
    setLightingMood((prev) => {
      const idx = LIGHTING_ORDER.indexOf(prev);
      const next = LIGHTING_ORDER[(idx + 1) % LIGHTING_ORDER.length];
      sceneRef.current?.setLightingMood(next);
      return next;
    });
  }, []);

  const toggleOverview = useCallback(() => {
    setFlyMode(false);
    setBikeMode(false);
    const next = !isOverviewRef.current;
    isOverviewRef.current = next;
    setIsOverview(next);
    sceneRef.current?.setOverview(next);
  }, []);

  // Spiral-following automated aerial / street-level cruise
  useEffect(() => {
    if (!active || (!flyMode && !bikeMode)) return;
    let raf = 0;
    let t0 = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - t0) / 1000);
      t0 = now;
      const sc = sceneRef.current;
      if (sc) {
        sc.advanceCruise((flyMode ? 0.018 : 0.011) * dt, flyMode ? 0.28 : 0.06);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, flyMode, bikeMode]);

  // Live bottom-left Minimap + overview floating 3D biome pins updater (no per-frame React state churn)
  useEffect(() => {
    if (!ready || !active) return;
    let raf = 0;
    const miniColors = [
      '#749B42', '#8FA45A', '#DFB668', '#B89E5A', '#569868', '#2E7838',
      '#688C48', '#C46438', '#2E6444', '#385C4C', '#8C8268', '#DCEAF4',
    ];

    const drawFrame = () => {
      const sc = sceneRef.current;
      if (sc) {
        const vp = sc.getViewportState();
        const ovNow = vp.zoom > 0.55;
        if (ovNow !== isOverviewRef.current) {
          isOverviewRef.current = ovNow;
          setIsOverview(ovNow);
        }

        // 1. Update 3D Biome Pins: ALWAYS show the focused biome badge, fade in all others on zoom-out
        const container = markersContainerRef.current;
        if (container) {
          const otherOp = Math.max(0, Math.min(1, (vp.zoom - 0.36) / 0.18));
          container.style.opacity = '1';
          const markers = sc.getBiomeScreenMarkers();
          const currentFocusIdx = focusRef.current;
          for (const m of markers) {
            const el = markerRefs.current[m.index];
            if (!el) continue;
            const isFocusedPin = m.index === currentFocusIdx;
            const pinOp = isFocusedPin ? 1 : otherOp;
            if (m.visible && pinOp > 0.02) {
              el.style.display = 'flex';
              el.style.opacity = pinOp.toFixed(3);
              el.style.pointerEvents = pinOp > 0.25 ? 'auto' : 'none';
              el.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
            } else {
              el.style.display = 'none';
              el.style.pointerEvents = 'none';
            }
          }
        }

        // 2. Update Minimap Canvas (cached static background + dirty check)
        const mc = miniCanvasRef.current;
        const ctx = mc?.getContext('2d');
        if (mc && ctx) {
          const w = mc.width;
          const h = mc.height;
          const ps = sc.getPlayerS();
          const last = miniLastStateRef.current;
          const moved =
            !last ||
            Math.abs(last.x - vp.x) > 0.08 ||
            Math.abs(last.z - vp.z) > 0.08 ||
            Math.abs(last.s - ps) > 0.0005;

          if (moved) {
            miniLastStateRef.current = { x: vp.x, z: vp.z, s: ps };
            let bg = miniBgCanvasRef.current;
            if (!bg || bg.width !== w || bg.height !== h) {
              bg = document.createElement('canvas');
              bg.width = w;
              bg.height = h;
              const bctx = bg.getContext('2d');
              if (bctx) {
                bctx.fillStyle = '#143848';
                bctx.fillRect(0, 0, w, h);

                const icx = w * 0.5;
                const icy = h * 0.5;
                const rx = w * 0.36;
                const ry = h * 0.4;

                bctx.fillStyle = '#246C74';
                bctx.beginPath();
                bctx.ellipse(icx, icy, rx * 1.12, ry * 1.12, 0, 0, Math.PI * 2);
                bctx.fill();

                bctx.fillStyle = '#E6C278';
                bctx.beginPath();
                bctx.ellipse(icx, icy, rx, ry, 0, 0, Math.PI * 2);
                bctx.fill();

                for (let b = 0; b < 12; b++) {
                  const a0 = (b / 12) * Math.PI * 2;
                  const a1 = ((b + 1) / 12) * Math.PI * 2;
                  bctx.fillStyle = miniColors[b];
                  bctx.beginPath();
                  bctx.moveTo(icx, icy);
                  bctx.arc(icx, icy, Math.min(rx, ry) * 0.92, a0, a1);
                  bctx.closePath();
                  bctx.fill();
                }

                bctx.fillStyle = '#EAF4FC';
                bctx.beginPath();
                bctx.arc(icx, icy, Math.min(rx, ry) * 0.24, 0, Math.PI * 2);
                bctx.fill();

                // Spiral road overlay on minimap
                bctx.strokeStyle = 'rgba(255, 232, 184, 0.48)';
                bctx.lineWidth = 1.1;
                bctx.beginPath();
                for (let k = 0; k <= 48; k++) {
                  const p = pathXZ(k / 48);
                  const sx = ((p.x + 38) / 76) * w;
                  const sy = ((p.z + 38) / 76) * h;
                  if (k === 0) bctx.moveTo(sx, sy);
                  else bctx.lineTo(sx, sy);
                }
                bctx.stroke();
              }
              miniBgCanvasRef.current = bg;
            }

            ctx.drawImage(bg, 0, 0);

            // Player's current journey banner position on minimap
            const pp = pathXZ(ps);
            const ppx = Math.max(4, Math.min(w - 4, ((pp.x + 38) / 76) * w));
            const ppy = Math.max(4, Math.min(h - 4, ((pp.z + 38) / 76) * h));
            ctx.fillStyle = '#1C1E24';
            ctx.beginPath();
            ctx.arc(ppx, ppy, 3.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFD166';
            ctx.beginPath();
            ctx.arc(ppx, ppy, 2.4, 0, Math.PI * 2);
            ctx.fill();

            // Live camera viewport terracotta ring (#D86B43)
            const normX = Math.max(0.12, Math.min(0.88, (vp.x + 38) / 76));
            const normZ = Math.max(0.12, Math.min(0.88, (vp.z + 38) / 76));
            const cx = normX * w;
            const cy = normZ * h;

            ctx.strokeStyle = '#D86B43';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = '#D86B43';
            ctx.beginPath();
            ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      raf = requestAnimationFrame(drawFrame);
    };
    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [ready, active]);

  useEffect(() => {
    const unsubProg = progressionService.subscribe(() => {
      setLevelProgress(progressionService.getProgress());
      setHasPassportUnread(progressionService.getState().passportUnread ?? false);
      setClaimableAch(countClaimableAchievements());
    });
    const unsubEng = engagementService.subscribe((next) => {
      setEngState(next);
      setPendingBadges(engagementService.getPendingBadgeCount());
      setClaimableAch(countClaimableAchievements());
    });
    return () => {
      unsubProg();
      unsubEng();
    };
  }, []);

  useEffect(() => {
    if (active) {
      setClaimableAch(countClaimableAchievements());
      setPlayerName(storageService.getPlayerName());
    }
  }, [active]);

  // Progress snapshot for the scene
  const progress: WorldProgress = useMemo(() => {
    const unlocked: boolean[] = [];
    const fraction: number[] = [];
    BIOMES.forEach((b) => {
      const solved = (solvedWordsByRegion[b.regionId] || []).length;
      const total = regionInfo(b.regionId)?.wordsCount ?? 500;
      const hasPass = engState.guestPassRegions.includes(b.regionId);
      unlocked.push(isUnlockAll || hasPass || isRegionUnlocked(b.regionId, levelProgress.level, solved));
      fraction.push(Math.min(1, solved / Math.max(1, total)));
    });
    let current = -1;
    if (lastRegionId) {
      const i = BIOMES.findIndex((b) => b.regionId === lastRegionId);
      if (i >= 0 && unlocked[i] && fraction[i] < 1) current = i;
    }
    if (current < 0) current = BIOMES.findIndex((_, i) => unlocked[i] && fraction[i] < 1);
    if (current < 0) current = 0;
    return { unlocked, fraction, current };
  }, [solvedWordsByRegion, levelProgress.level, lastRegionId, isUnlockAll, engState.guestPassRegions]);

  const progressRef = useRef(progress);
  progressRef.current = progress;

  // Celebrate when a new biome unlocks
  const prevUnlockedRef = useRef<boolean[] | null>(null);
  useEffect(() => {
    if (prevUnlockedRef.current === null) {
      prevUnlockedRef.current = [...progress.unlocked];
      return;
    }
    const prev = prevUnlockedRef.current;
    const newlyUnlocked = progress.unlocked.findIndex((u, i) => u && !prev[i]);
    prevUnlockedRef.current = [...progress.unlocked];
    if (newlyUnlocked >= 0 && ready) {
      setLocalToast(`Открыт новый биом: «${BIOMES[newlyUnlocked].name}»!`);
      sceneRef.current?.focusBiome(newlyUnlocked);
      setFocus(newlyUnlocked);
    }
  }, [progress.unlocked, ready]);

  // Build the world once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    const id = window.setTimeout(() => {
      if (disposed) return;
      try {
        const scene = new WorldScene(canvas, detectQuality(), {
          onFocusBiome: (i) => setFocus(i),
          onTapBiome: (i) => {
            setFocus(i);
            try {
              sounds.playPaperFlutter();
            } catch {}
          },
        });
        sceneRef.current = scene;
        scene.setProgress(progressRef.current);
        setReady(true);
      } catch (e) {
        console.error('[WorldMap3D] init failed', e);
        setError('Не удалось запустить 3D-режим на этом устройстве');
      }
    }, 40);
    return () => {
      disposed = true;
      window.clearTimeout(id);
      sceneRef.current?.dispose();
      sceneRef.current = null;
      biomeAudio.stop();
    };
  }, []);

  useEffect(() => {
    if (ready) sceneRef.current?.setProgress(progress);
  }, [progress, ready]);

  const unlockedAudioRef = useRef(false);

  // Pause rendering + switch audio context when the crossword is open
  useEffect(() => {
    sceneRef.current?.setActive(active);
    if (active) {
      biomeAudio.uninstallCrosswordVoices();
      biomeAudio.setIntensity(0.7);
      biomeAudio.setMode('map');
      if (!audioMuted && unlockedAudioRef.current) biomeAudio.start(BIOMES[focus], 'map');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ready]);

  // Audio follows the focused biome (after initial user gesture)
  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => {
      if (audioMuted || !unlockedAudioRef.current) return;
      if (biomeAudio.isRunning()) biomeAudio.switchBiome(BIOMES[focus]);
      else biomeAudio.start(BIOMES[focus], 'map');
    }, 650);
    return () => window.clearTimeout(id);
  }, [focus, active, audioMuted]);

  const focusRef = useRef(focus);
  focusRef.current = focus;
  const mutedRef = useRef(audioMuted);
  mutedRef.current = audioMuted;
  const storageMuted = () => mutedRef.current;

  // First gesture unlocks audio cleanly without pre-gesture AudioContext warnings
  useEffect(() => {
    const unlock = () => {
      unlockedAudioRef.current = true;
      if (!storageMuted()) biomeAudio.start(BIOMES[focusRef.current], 'map');
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const biome = BIOMES[focus];
  const region = regionInfo(biome.regionId);
  const solved = (solvedWordsByRegion[biome.regionId] || []).length;
  const total = region?.wordsCount ?? 0;
  const unlocked = progress.unlocked[focus];
  const pct = total > 0 ? Math.min(100, Math.round((solved / total) * 100)) : 0;
  const unlockLevel = getRegionUnlockLevel(biome.regionId);

  const handleUnlockGuestPass = useCallback(async (regionId: string, biomeName: string) => {
    if (unlockingPass) return;
    setUnlockingPass(true);
    try {
      const { rewarded } = await adManager.showRewarded('biome_guest_pass');
      if (rewarded) {
        engagementService.grantGuestPass(regionId);
        sounds.playWordSolved();
        setLocalToast(`Пропуск на сегодня в «${biomeName}» открыт!`);
      }
    } finally {
      setUnlockingPass(false);
    }
  }, [unlockingPass]);

  const handlePlay = useCallback(() => {
    setFlyMode(false);
    setBikeMode(false);
    if (!unlocked) {
      handleUnlockGuestPass(biome.regionId, biome.name);
      return;
    }
    try {
      sounds.playPaperFlutter();
    } catch {}
    const scene = sceneRef.current;
    if (scene) scene.diveIn(() => onSelectRegion(biome.regionId));
    else onSelectRegion(biome.regionId);
  }, [unlocked, biome, handleUnlockGuestPass, onSelectRegion]);

  const selectAndFocusBiome = useCallback(
    (index: number) => {
      setFlyMode(false);
      setBikeMode(false);
      const clamped = Math.max(0, Math.min(BIOME_COUNT - 1, index));
      sceneRef.current?.focusBiome(
        clamped,
        clamped === progressRef.current.current ? sceneRef.current.getPlayerS() : undefined
      );
      setFocus(clamped);
    },
    []
  );

  const goBiome = useCallback(
    (delta: number) => {
      selectAndFocusBiome(focusRef.current + delta);
    },
    [selectAndFocusBiome]
  );

  // Full keyboard navigation & diorama shortcuts
  useEffect(() => {
    if (!active || isPassportOpen || isIntroOpen || isDailyHubOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const k = e.key;
      if (k === 'ArrowLeft') {
        e.preventDefault();
        goBiome(-1);
      } else if (k === 'ArrowRight') {
        e.preventDefault();
        goBiome(1);
      } else if (k === 'Enter' && (e.target === document.body || e.target === canvasRef.current)) {
        e.preventDefault();
        handlePlay();
      } else if (k === 'd' || k === 'D' || k === 'в' || k === 'В') {
        toggleTiltShift();
      } else if (k === 'p' || k === 'P' || k === 'з' || k === 'З') {
        cyclePixelMode();
      } else if (k === 'f' || k === 'F' || k === 'а' || k === 'А') {
        setBikeMode(false);
        setFlyMode((v) => !v);
      } else if (k === 'b' || k === 'B' || k === 'и' || k === 'И') {
        setFlyMode(false);
        setBikeMode((v) => !v);
      } else if (k === '/') {
        e.preventDefault();
        setShowDistrictSearch((v) => !v);
      } else if (k === '+' || k === '=') {
        sceneRef.current?.zoomBy(-0.18);
      } else if (k === '-' || k === '_') {
        sceneRef.current?.zoomBy(0.22);
      } else if (k === 'Escape') {
        setShowDistrictSearch(false);
        setShowMoreDrawer(false);
        setFlyMode(false);
        setBikeMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, isPassportOpen, isIntroOpen, isDailyHubOpen, goBiome, handlePlay, toggleTiltShift, cyclePixelMode]);

  const handleMiniClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const nz = (e.clientY - rect.top) / Math.max(1, rect.height);
    const wx = (nx - 0.5) * 76;
    const wz = (nz - 0.5) * 76;
    setFlyMode(false);
    setBikeMode(false);
    sceneRef.current?.panToWorld(wx, wz);
  };

  return (
    <div data-testid="world-map-3d" className="absolute inset-0 overflow-hidden bg-[#183040] select-none">
      <MapOverlayStyles />
      <canvas
        ref={canvasRef}
        onPointerDown={() => {
          if (flyMode || bikeMode) {
            setFlyMode(false);
            setBikeMode(false);
          }
        }}
        className="absolute inset-0 w-full h-full block"
        data-testid="world-canvas"
      />

      {/* Interactive Overview 12-Biome Floating Pins (fade in smoothly when zoomed out) */}
      <div
        ref={markersContainerRef}
        className="absolute inset-0 z-20 pointer-events-none"
        style={{ opacity: 1 }}
      >
        {BIOMES.map((b, i) => {
          const bSolved = (solvedWordsByRegion[b.regionId] || []).length;
          const bTotal = regionInfo(b.regionId)?.wordsCount ?? 500;
          const bPct = bTotal > 0 ? Math.min(100, Math.round((bSolved / bTotal) * 100)) : 0;
          const bUnlocked = progress.unlocked[i];
          const isFocused = i === focus;
          return (
            <button
              key={b.id}
              type="button"
              ref={(el) => {
                markerRefs.current[i] = el;
              }}
              onClick={() => {
                setFlyMode(false);
                setBikeMode(false);
                if (i === focus && bUnlocked && (sceneRef.current?.getZoom() ?? 1) <= 0.55) {
                  handlePlay();
                } else {
                  selectAndFocusBiome(i);
                }
              }}
              onWheel={(e) => {
                sceneRef.current?.zoomBy(e.deltaY * 0.0011);
              }}
              style={{ display: 'none' }}
              className={`absolute left-0 top-0 items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap backdrop-blur-md shadow-[0_4px_14px_rgba(0,0,0,0.42)] border transition-colors cursor-pointer ${
                isFocused
                  ? 'bg-[#D86B43] text-[#1C1E24] border-[#FFE8C8] font-bold'
                  : bUnlocked
                    ? 'bg-[#1C1E24]/86 text-[#F4EFE6] border-white/15 hover:bg-[#1C1E24]/95'
                    : 'bg-[#1C1E24]/72 text-[#E5E0D5]/65 border-white/10 hover:bg-[#1C1E24]/90'
              }`}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.palette.accent }} />
              <span>{b.name}</span>
              <span className="text-[10px] opacity-80">
                {bUnlocked ? `${bPct}%` : <Lock className="w-2.5 h-2.5 inline" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Loading */}
      {!ready && !error && (
        <div
          data-testid="world-loading"
          className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#1C1E24] text-[#F2E9DC]"
        >
          <div className="w-10 h-10 rounded-full border-4 border-[#D86B43]/30 border-t-[#D86B43] animate-spin" />
          <div className="font-serif text-sm tracking-wide">Пробуждаем остров Кроссвордов…</div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-8 text-center bg-[#1C1E24] text-[#F2E9DC]">
          {error}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. TOP-LEFT: Brand Pill, LevelBadge & Daily Expedition Hub            */}
      {/* ===================================================================== */}
      <div
        className="absolute left-3.5 z-30 flex flex-col items-start gap-2 pointer-events-none"
        style={{ top: 'calc(0.85rem + env(safe-area-inset-top, 0px))' }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPassportOpen(true)}
            title="Открыть паспорт исследователя"
            className="pointer-events-auto flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-full bg-[#1C1E24]/86 backdrop-blur-md text-[#F4EFE6] text-[13px] font-medium shadow-[0_4px_16px_rgba(0,0,0,0.28)] border border-white/10 hover:bg-[#1C1E24]/95 transition-colors cursor-pointer max-w-[60vw]"
          >
            <Compass className="w-3.5 h-3.5 text-[#D86B43] shrink-0" />
            <span className="font-serif font-semibold truncate">
              {playerName ? getPlayerGreeting(playerName) : 'CrossWorld'}
            </span>
            {!playerName && (
              <span className="hidden sm:inline text-[#E5E0D5]/70">· Тропа Слов</span>
            )}
          </button>

          <div className="pointer-events-auto">
            <LevelBadge
              progress={levelProgress}
              onClick={() => setIsPassportOpen(true)}
              hasUnread={hasPassportUnread || claimableAch > 0}
            />
          </div>
        </div>

        <button
          type="button"
          data-testid="daily-hub-button"
          onClick={() => setIsDailyHubOpen(true)}
          className="pointer-events-auto relative flex items-center gap-2 px-3.5 min-h-[48px] rounded-full bg-[#1C1E24]/88 backdrop-blur-md text-[#F4EFE6] text-[12.5px] font-serif font-bold shadow-[0_4px_16px_rgba(0,0,0,0.28)] border border-white/12 hover:border-[#D86B43]/70 active:scale-95 transition-all cursor-pointer"
        >
          <CalendarDays className="w-4 h-4 text-[#E8B254] shrink-0" />
          <span>Задания</span>
          {engState.dailyStreakDays > 0 && (
            <span className="text-[11px] font-sans font-bold text-[#E8B254]">
              🔥{engState.dailyStreakDays}
            </span>
          )}
          {pendingBadges > 0 && (
            <span
              data-testid="daily-hub-badge"
              className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#D86B43] text-[#1C1E24] text-[11px] font-sans font-extrabold"
            >
              {pendingBadges}
            </span>
          )}
        </button>
      </div>

      {/* ===================================================================== */}
      {/* 2. TOP-RIGHT: Quick Actions Pill + Vertical Tilt-Shift Aperture Pill  */}
      {/* ===================================================================== */}
      <div
        className="absolute right-3.5 z-30 flex flex-col items-end gap-2.5 pointer-events-none"
        style={{ top: 'calc(0.85rem + env(safe-area-inset-top, 0px))' }}
      >
        {/* Top-Right Compact Quick-Actions Pill */}
        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-full bg-[#1C1E24]/86 backdrop-blur-md border border-white/10 shadow-[0_4px_16px_rgba(0,0,0,0.28)]">
          <button
            type="button"
            onClick={toggleOverview}
            title={isOverview ? 'Вернуться ближе' : 'Обзор всего острова'}
            aria-label={isOverview ? 'Вернуться ближе' : 'Обзор всего острова'}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isOverview ? 'bg-[#D86B43] text-[#1C1E24]' : 'text-[#F4EFE6] hover:bg-white/10'
            }`}
          >
            {isOverview ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={cycleLightingMood}
            title={LIGHTING_LABELS[lightingMood]}
            aria-label={LIGHTING_LABELS[lightingMood]}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#F4EFE6] hover:bg-white/10 transition-colors cursor-pointer"
          >
            {lightingMood === 'day' ? (
              <Sun className="w-4 h-4 text-[#F6C86E]" />
            ) : lightingMood === 'golden' ? (
              <Sunset className="w-4 h-4 text-[#D86B43]" />
            ) : (
              <Moon className="w-4 h-4 text-[#9FB8F2]" />
            )}
          </button>

          <button
            type="button"
            data-testid="sound-toggle"
            aria-label="Звук и музыка"
            title="Звук и музыка"
            onClick={onToggleAudio}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#F4EFE6] hover:bg-white/10 transition-colors cursor-pointer"
          >
            {audioMuted ? <VolumeX className="w-4 h-4 text-white/50" /> : <Volume2 className="w-4 h-4 text-[#D86B43]" />}
          </button>

          <button
            type="button"
            data-testid="settings-button"
            aria-label="Настройки"
            title="Настройки"
            onClick={onOpenSettings}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#F4EFE6] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* Vertical Tilt-Shift Slider Pill */}
        <div
          data-testid="tinyrj-controls"
          className="pointer-events-auto flex flex-col items-center w-12 py-1.5 rounded-full bg-[#1C1E24]/86 backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.32)] border border-white/10"
        >
          <button
            type="button"
            data-testid="toggle-tiltshift"
            onClick={toggleTiltShift}
            title="Тилт-шифт (D)"
            aria-label="Тилт-шифт (D)"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              tiltShift ? 'bg-[#D86B43] text-[#1C1E24]' : 'bg-white/10 text-[#F4EFE6] hover:bg-white/20'
            }`}
          >
            <Aperture className="w-5 h-5 stroke-[2.2]" />
          </button>

          <div className="relative h-24 w-8 flex items-center justify-center my-1.5">
            <div className="relative w-1.5 h-20 rounded-full bg-black/55 overflow-hidden pointer-events-none">
              <div
                className="absolute bottom-0 inset-x-0 rounded-full bg-[#D86B43]"
                style={{ height: `${((tiltBlur - 1) / 11) * 100}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute w-4 h-6 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
              style={{
                bottom: `calc(${((tiltBlur - 1) / 11) * 72}% + 4px)`,
              }}
            />
            <input
              type="range"
              min={1}
              max={12}
              step={0.5}
              value={tiltBlur}
              aria-label="Сила размытия"
              title="Сила размытия"
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setTiltBlur(v);
                setTiltShift(true);
                sceneRef.current?.setTiltShift(true, v);
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
            />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. BOTTOM-LEFT: Interactive Minimap (hidden on narrow phones)         */}
      {/* ===================================================================== */}
      <div
        className="hidden sm:block absolute left-3.5 z-30 pointer-events-auto"
        style={{ bottom: 'calc(1.1rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="rounded-2xl overflow-hidden border-[3px] border-[#1C1E24]/90 shadow-[0_6px_20px_rgba(0,0,0,0.38)] bg-[#183040]">
          <canvas
            ref={miniCanvasRef}
            width={116}
            height={58}
            onClick={handleMiniClick}
            title="Мини-карта: нажмите, чтобы переместить камеру"
            className="block w-[116px] h-[58px] cursor-pointer"
          />
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 4. BOTTOM-CENTER: Always-Visible Biome Play Card                      */}
      {/* ===================================================================== */}
      <div
        className="absolute inset-x-0 z-30 flex justify-center pointer-events-none px-3"
        style={{ bottom: 'calc(1.0rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div
          data-testid="biome-card"
          className="pointer-events-auto flex items-center gap-2 sm:gap-3 w-full max-w-[340px] sm:max-w-[500px] px-2 sm:px-3 py-2 rounded-2xl bg-[#1C1E24]/90 backdrop-blur-xl text-[#F4EFE6] border border-white/12 shadow-[0_10px_32px_rgba(0,0,0,0.45)]"
        >
          <button
            type="button"
            data-testid="biome-prev"
            aria-label="Предыдущий биом"
            title="Предыдущий биом (←)"
            disabled={focus === 0}
            onClick={() => goBiome(-1)}
            className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl flex items-center justify-center disabled:opacity-30 hover:bg-white/10 active:scale-95 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => selectAndFocusBiome(focus)}
            className="flex-1 min-w-0 text-left cursor-pointer group"
            title="Навести камеру на биом"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/30"
                style={{ backgroundColor: biome.palette.accent }}
              />
              <span className="font-serif font-bold text-[13px] sm:text-[15px] text-[#F7F2EC] truncate group-hover:text-white">
                {biome.name}
              </span>
              <span className="text-[10px] font-mono text-[#E5E0D5]/55 shrink-0">
                {focus + 1}/12
              </span>
            </div>

            <div className="hidden sm:block text-[11px] text-[#E5E0D5]/70 truncate mt-0.5">
              {biome.tagline}
            </div>

            <div className="flex items-center gap-2 mt-1.5">
              <div className="flex-1 h-1.5 rounded-full bg-white/12 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    pct >= 100
                      ? 'bg-[#48B878]'
                      : 'bg-gradient-to-r from-[#D86B43] to-[#E8B254]'
                  }`}
                  style={{ width: `${unlocked ? Math.max(pct, solved > 0 ? 4 : 0) : 0}%` }}
                />
              </div>
              <span className="text-[10px] sm:text-[11px] text-[#E5E0D5]/80 whitespace-nowrap font-medium">
                {unlocked ? `${solved} / ${total} слов` : `Откроется на ур. ${unlockLevel}`}
              </span>
            </div>
          </button>

          <button
            type="button"
            data-testid="biome-play"
            onClick={handlePlay}
            className={`shrink-0 px-3 sm:px-4 py-2 rounded-xl font-bold text-xs sm:text-[13px] flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer ${
              unlocked
                ? 'bg-[#D86B43] hover:bg-[#E5784E] text-[#1C1E24] shadow-[0_4px_14px_rgba(216,107,67,0.45)]'
                : 'bg-white/10 hover:bg-white/15 text-[#E5E0D5]/85'
            }`}
          >
            {unlocked ? (
              pct >= 100 ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Пройден</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{solved > 0 ? 'Продолжить' : 'Играть'}</span>
                </>
              )
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current text-[#E8B254]" />
                <span>Пропуск · Ур.{unlockLevel}</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="biome-next"
            aria-label="Следующий биом"
            title="Следующий биом (→)"
            disabled={focus === BIOME_COUNT - 1}
            onClick={() => goBiome(1)}
            className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl flex items-center justify-center disabled:opacity-30 hover:bg-white/10 active:scale-95 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 5. BOTTOM-RIGHT: Atlas Popover, Utility Drawer & Vertical Tool Rail   */}
      {/* ===================================================================== */}
      <div
        className="absolute right-3.5 z-30 flex items-end gap-2.5 pointer-events-none"
        style={{ bottom: 'calc(1.1rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* 12-Biome Quick-Jump Atlas Popover */}
        {showDistrictSearch && (
          <div className="pointer-events-auto w-72 sm:w-80 max-h-[62vh] flex flex-col rounded-2xl bg-[#1C1E24]/94 backdrop-blur-xl border border-white/12 shadow-2xl overflow-hidden text-[#F4EFE6]">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10">
              <span className="font-serif font-semibold text-xs tracking-wide text-[#F7F2EC]">
                12 Биомов · Тропа Слов
              </span>
              <button
                type="button"
                aria-label="Закрыть список биомов"
                onClick={() => setShowDistrictSearch(false)}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[#E5E0D5]/70 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-y-auto p-2 flex flex-col gap-1">
              {BIOMES.map((b, i) => {
                const bSolved = (solvedWordsByRegion[b.regionId] || []).length;
                const bTotal = regionInfo(b.regionId)?.wordsCount ?? 500;
                const bUnlocked = progress.unlocked[i];
                const bPct = bTotal > 0 ? Math.min(100, Math.round((bSolved / bTotal) * 100)) : 0;
                const bUnlockLvl = getRegionUnlockLevel(b.regionId);
                const activeRow = i === focus;
                return (
                  <div
                    key={b.id}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl transition-colors ${
                      activeRow
                        ? 'bg-[#D86B43]/22 ring-1 ring-[#D86B43]/60'
                        : 'hover:bg-white/8'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectAndFocusBiome(i);
                        setShowDistrictSearch(false);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.palette.accent }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate text-[#F4EFE6]">{b.name}</div>
                        <div className="text-[10px] text-[#E5E0D5]/65">
                          {bUnlocked ? `${bSolved}/${bTotal} · ${bPct}%` : `Откроется на ур. ${bUnlockLvl}`}
                        </div>
                      </div>
                    </button>
                    {bUnlocked ? (
                      <button
                        type="button"
                        aria-label={`Играть в ${b.name}`}
                        title={`Играть в ${b.name}`}
                        onClick={() => {
                          setShowDistrictSearch(false);
                          setFlyMode(false);
                          setBikeMode(false);
                          setFocus(i);
                          try {
                            sounds.playPaperFlutter();
                          } catch {}
                          const scene = sceneRef.current;
                          if (scene) {
                            scene.focusBiome(i);
                            scene.diveIn(() => onSelectRegion(b.regionId));
                          } else {
                            onSelectRegion(b.regionId);
                          }
                        }}
                        className="w-7 h-7 rounded-lg bg-[#D86B43] hover:bg-[#E5784E] text-[#1C1E24] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#E5E0D5]/50 flex items-center gap-0.5 px-1.5 shrink-0">
                        <Lock className="w-3 h-3" />
                        {bUnlockLvl}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col items-end gap-2">
          {/* Expandable utility tray (always mounted in DOM for stable testids) */}
          <div
            className={`pointer-events-auto flex flex-col items-center gap-1.5 p-1.5 rounded-3xl bg-[#1C1E24]/90 backdrop-blur-md border border-white/10 shadow-lg transition-all ${
              showMoreDrawer ? 'opacity-100 scale-100' : 'opacity-0 pointer-events-none h-0 overflow-hidden p-0 border-0'
            }`}
          >
            <button
              type="button"
              data-testid="zoom-in"
              aria-label="Приблизить"
              title="Приблизить (+)"
              onClick={() => sceneRef.current?.zoomBy(-0.18)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#F4EFE6] hover:bg-white/10 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="zoom-out"
              aria-label="Отдалить"
              title="Отдалить (-)"
              onClick={() => sceneRef.current?.zoomBy(0.22)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#F4EFE6] hover:bg-white/10 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Полёт над островом"
              title="Полёт над островом (F)"
              onClick={() => {
                setBikeMode(false);
                setFlyMode((v) => !v);
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                flyMode ? 'bg-[#D86B43] text-[#1C1E24]' : 'text-[#F4EFE6] hover:bg-white/10'
              }`}
            >
              <Plane className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Прогулка по тропе"
              title="Прогулка по тропе (B)"
              onClick={() => {
                setFlyMode(false);
                setBikeMode((v) => !v);
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                bikeMode ? 'bg-[#D86B43] text-[#1C1E24]' : 'text-[#F4EFE6] hover:bg-white/10'
              }`}
            >
              <Bike className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="toggle-pixel-mode"
              aria-label="Пиксельный стиль"
              title="Пиксельный стиль (P)"
              onClick={cyclePixelMode}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[10px] font-mono text-[#D86B43] hover:bg-white/10 cursor-pointer"
            >
              {pixelMode}x
            </button>
            {onSwitchRenderMode && (
              <button
                type="button"
                data-testid="switch-to-2d"
                onClick={() => onSwitchRenderMode('2d')}
                className="px-2 py-1 rounded-full text-[10px] text-[#E5E0D5] hover:bg-white/10 cursor-pointer"
              >
                2D-карта
              </button>
            )}
          </div>

          {/* Main Vertical Tools Pill */}
          <nav
            aria-label="Управление картой"
            className="pointer-events-auto flex flex-col items-center w-12 py-2 gap-1.5 rounded-full bg-[#1C1E24]/86 backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] border border-white/10"
          >
            <button
              type="button"
              onClick={() => {
                setFlyMode(false);
                setBikeMode(false);
                sceneRef.current?.focusPlayer();
                setFocus(progress.current);
              }}
              title="К вашему текущему биому"
              aria-label="К вашему текущему биому"
              className="w-10 h-12 flex flex-col items-center justify-center cursor-pointer group"
            >
              <span
                className="flex flex-col items-center transition-transform group-hover:scale-105"
                style={{ transform: 'rotate(20.8deg)' }}
              >
                <b className="text-[9px] font-bold tracking-tighter text-[#D86B43] leading-none mb-0.5">С</b>
                <svg width="12" height="22" viewBox="0 0 12 22" aria-hidden="true">
                  <polygon points="6,0 10,11 6,9 2,11" fill="#D86B43" />
                  <polygon points="6,22 10,11 6,13 2,11" fill="#8A8F99" />
                </svg>
              </span>
            </button>

            <div className="w-6 h-px bg-white/12" />

            <button
              type="button"
              onClick={() => setShowDistrictSearch((v) => !v)}
              title="Все 12 биомов (/)"
              aria-label="Все 12 биомов"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                showDistrictSearch ? 'bg-[#D86B43] text-[#1C1E24]' : 'text-[#F4EFE6] hover:bg-white/10'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowMoreDrawer((v) => !v)}
              title="Дополнительные инструменты"
              aria-label="Дополнительные инструменты"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                showMoreDrawer ? 'bg-white/15 text-white' : 'text-[#F4EFE6] hover:bg-white/10'
              }`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </nav>
        </div>
      </div>

      {/* First-Time Onboarding Letter */}
      <IntroLetterModal
        isOpen={isIntroOpen}
        onStart={(savedName) => {
          progressionService.markIntroSeen();
          if (savedName !== undefined) setPlayerName(savedName);
          setIsIntroOpen(false);
          unlockedAudioRef.current = true;
          if (!audioMuted) biomeAudio.start(BIOMES[progress.current], 'map');
          setFocus(progress.current);
          sceneRef.current?.focusBiome(progress.current);
        }}
      />

      {isPassportOpen && (
        <PassportSheet
          onClose={() => {
            setIsPassportOpen(false);
            setClaimableAch(countClaimableAchievements());
          }}
          onNameChange={(name) => setPlayerName(name)}
        />
      )}

      {isDailyHubOpen && (
        <DailyHubSheet
          onClose={() => setIsDailyHubOpen(false)}
          onToast={(msg) => setLocalToast(msg)}
        />
      )}

      {(localToast || toastMessage) && (
        <MapToast
          key={localToast || toastMessage || ''}
          message={(localToast || toastMessage) as string}
          onDone={() => {
            if (localToast) setLocalToast(null);
            else onToastDone?.();
          }}
        />
      )}
    </div>
  );
};

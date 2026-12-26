import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { assetUrl } from '../utils/assetUrl';
import {
  Volume2,
  VolumeX,
  Settings,
  Compass,
  Ship,
  Fish,
  Wind,
  Anchor,
  Scroll,
  Telescope,
  Crown,
  CalendarDays,
} from 'lucide-react';
import { RegionPin } from './map/RegionPin';
import { RegionSheet } from './map/RegionSheet';
import { LevelBadge } from './map/LevelBadge';
import { PassportSheet } from './map/PassportSheet';
import { DailyHubSheet } from './map/DailyHubSheet';
import { MapToast, MapOverlayStyles } from './map/MapToast';
import { IntroLetterModal } from './map/IntroLetterModal';
import { DecorLoreModal } from './map/DecorLoreModal';
import { TinyRjAtlasOverlay } from './map/TinyRjAtlasOverlay';
import { sounds } from '../utils/sound';
import { progressionService } from '../progression/progressionService';
import { engagementService } from '../progression/engagementService';
import { countClaimableAchievements, getPlayerGreeting } from '../progression/achievementsService';
import { storageService } from '../services/storageService';
import { adManager } from '../services/adManager';
import {
  isRegionUnlocked,
  getRegionUnlockLevel,
  getUnlockedDecor,
  type MapDecor,
} from '../progression/journey';

export interface RegionLayoutNode {
  id: string;
  name: string;
  continentName: string;
  x: number;          // World X center
  y: number;          // World Y center
  width: number;      // Backward compat hit card width
  height: number;     // Backward compat hit card height
  color: string;      // Accent / Biome color
  glowColor: string;  // Aura color
  difficulty: 1 | 2 | 3 | 4 | 5;
  wordsCount: number;
  description: string;
}

export const WORLD_WIDTH = 2329;
export const WORLD_HEIGHT = 1300;
export const MAX_ZOOM = 2.20;

export const REGION_MAP_LAYOUT: RegionLayoutNode[] = [
  // --- Americas (West) ---
  {
    id: 'region_america_pacific',
    name: 'Каньон Инноваций',
    continentName: 'Северная Америка',
    x: 465,
    y: 560,
    width: 200,
    height: 84,
    color: '#8b5cf6',
    glowColor: '#c4b5fd',
    difficulty: 3,
    wordsCount: 570,
    description: 'Кремниевые горизонты, кибернетика и современные открытия.',
  },
  {
    id: 'region_america_amazon',
    name: 'Амазонская Сельва',
    continentName: 'Южная Америка',
    x: 745,
    y: 790,
    width: 200,
    height: 84,
    color: '#15803d',
    glowColor: '#4ade80',
    difficulty: 2,
    wordsCount: 530,
    description: 'Зеленый океан планеты: богатейшая флора и фауна.',
  },
  {
    id: 'region_america_andes',
    name: 'Андийский Хребет',
    continentName: 'Южная Америка',
    x: 675,
    y: 960,
    width: 200,
    height: 84,
    color: '#b91c1c',
    glowColor: '#f87171',
    difficulty: 4,
    wordsCount: 520,
    description: 'Горные вершины, цитадели инков и геодезия.',
  },

  // --- Europe & Africa (Center) ---
  {
    id: 'region_europe_boreal',
    name: 'Скандинавские Фьорды',
    continentName: 'Европа',
    x: 1225,
    y: 290,
    width: 200,
    height: 84,
    color: '#3b82f6',
    glowColor: '#93c5fd',
    difficulty: 4,
    wordsCount: 540,
    description: 'Суровые северные берега, точные науки и ледяные тайны.',
  },
  {
    id: 'region_europe_mediterranean',
    name: 'Средиземноморье',
    continentName: 'Европа',
    x: 1215,
    y: 480,
    width: 200,
    height: 84,
    color: '#06b6d4',
    glowColor: '#67e8f9',
    difficulty: 1,
    wordsCount: 549,
    description: 'Колыбель античной философии, театра и архитектуры.',
  },
  {
    id: 'region_africa_sahara',
    name: 'Великая Сахара',
    continentName: 'Африка',
    x: 1155,
    y: 610,
    width: 200,
    height: 84,
    color: '#f97316',
    glowColor: '#fdba74',
    difficulty: 2,
    wordsCount: 530,
    description: 'Бескрайние барханы забытых знаний и пирамид мысли.',
  },
  {
    id: 'region_africa_cradle',
    name: 'Великая Саванна',
    continentName: 'Африка',
    x: 1275,
    y: 790,
    width: 200,
    height: 84,
    color: '#eab308',
    glowColor: '#fde047',
    difficulty: 1,
    wordsCount: 519,
    description: 'Земли первых открытий и базовых понятий. Старт игры.',
  },
  {
    id: 'region_africa_cape',
    name: 'Берег Открытий',
    continentName: 'Африка',
    x: 1195,
    y: 995,
    width: 200,
    height: 84,
    color: '#ec4899',
    glowColor: '#f472b6',
    difficulty: 3,
    wordsCount: 510,
    description: 'Бурные океанские мысы и тайны великих экспедиций.',
  },

  // --- Asia & Australia (East) ---
  {
    id: 'region_asia_silkroad',
    name: 'Шёлковый Путь',
    continentName: 'Азия',
    x: 1495,
    y: 450,
    width: 200,
    height: 84,
    color: '#84cc16',
    glowColor: '#bef264',
    difficulty: 2,
    wordsCount: 557,
    description: 'Перекресток культур, караваны мудрецов и ремесла.',
  },
  {
    id: 'region_asia_orient',
    name: 'Императорские Долины',
    continentName: 'Азия',
    x: 1815,
    y: 560,
    width: 200,
    height: 84,
    color: '#e11d48',
    glowColor: '#fda4af',
    difficulty: 3,
    wordsCount: 550,
    description: 'Древние династии, иероглифика и гармония природы.',
  },
  {
    id: 'region_australia_outback',
    name: 'Красный Континент',
    continentName: 'Австралия',
    x: 1945,
    y: 960,
    width: 200,
    height: 84,
    color: '#ea580c',
    glowColor: '#fed7aa',
    difficulty: 3,
    wordsCount: 520,
    description: 'Коралловые лагуны, реликтовая природа и мифы времен сновидений.',
  },

  // --- Indian Ocean / World Ocean ---
  {
    id: 'region_antarctica_glacier',
    name: 'Океан Знаний',
    continentName: 'Всемирный Океан',
    x: 1615,
    y: 1070,
    width: 200,
    height: 84,
    color: '#0284c7',
    glowColor: '#38bdf8',
    difficulty: 5,
    wordsCount: 600,
    description: 'Великие морские глубины, тайны затонувших цивилизаций и всемирная библиотека знаний.',
  },
];

export const REGION_ROUTES: [string, string][] = [
  ['region_america_pacific', 'region_america_amazon'],
  ['region_america_amazon', 'region_america_andes'],
  ['region_america_amazon', 'region_africa_cradle'],
  ['region_europe_boreal', 'region_europe_mediterranean'],
  ['region_europe_mediterranean', 'region_africa_sahara'],
  ['region_africa_sahara', 'region_africa_cradle'],
  ['region_africa_cradle', 'region_africa_cape'],
  ['region_africa_cape', 'region_antarctica_glacier'],
  ['region_europe_mediterranean', 'region_asia_silkroad'],
  ['region_asia_silkroad', 'region_asia_orient'],
  ['region_asia_orient', 'region_australia_outback'],
  ['region_australia_outback', 'region_antarctica_glacier'],
];

export const RECOMMENDED_ORDER: string[] = [
  'region_africa_cradle',
  'region_europe_mediterranean',
  'region_africa_sahara',
  'region_asia_silkroad',
  'region_asia_orient',
  'region_america_amazon',
  'region_africa_cape',
  'region_australia_outback',
  'region_america_pacific',
  'region_europe_boreal',
  'region_america_andes',
  'region_antarctica_glacier',
];

export interface FlatRegionMapProps {
  onSelectRegion: (regionId: string) => void;
  solvedWordsByRegion: Record<string, string[]>;
  audioMuted: boolean;
  onToggleAudio: () => void;
  onOpenSettings: () => void;
  initialCenterRegionId?: string;
  lastRegionId?: string | null;
  toastMessage?: string | null;
  onToastDone?: () => void;
  variant?: any;
  onSelectVariant?: (variant: any) => void;
  onSwitchRenderMode?: (mode: '2d' | '3d') => void;
}

function renderDecorIcon(icon: string) {
  switch (icon) {
    case 'compass':
      return <Compass className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'ship':
      return <Ship className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'fish':
      return <Fish className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'wind':
      return <Wind className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'anchor':
      return <Anchor className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'scroll':
      return <Scroll className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'telescope':
      return <Telescope className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
    case 'crown':
      return <Crown className="w-7 h-7 text-[#D4A359] dark:text-[#E8C27F]" />;
    default:
      return <Compass className="w-7 h-7 text-[#8C6239] dark:text-[#E8C27F]" />;
  }
}

export const FlatRegionMap: React.FC<FlatRegionMapProps> = ({
  onSelectRegion,
  solvedWordsByRegion,
  audioMuted,
  onToggleAudio,
  onOpenSettings,
  initialCenterRegionId = 'region_africa_cradle',
  lastRegionId,
  toastMessage,
  onToastDone,
  onSwitchRenderMode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1000,
    height: typeof window !== 'undefined' ? window.innerHeight : 700,
  });

  const [activeSheetRegionId, setActiveSheetRegionId] = useState<string | null>(null);
  const [isPassportOpen, setIsPassportOpen] = useState(false);
  const [isDailyHubOpen, setIsDailyHubOpen] = useState(false);
  const [engState, setEngState] = useState(() => engagementService.getState());
  const [pendingBadges, setPendingBadges] = useState(() => engagementService.getPendingBadgeCount());
  const [unlockingPass, setUnlockingPass] = useState(false);
  const [localToast, setLocalToast] = useState<string | null>(null);
  const [levelProgress, setLevelProgress] = useState(() => progressionService.getProgress());
  const [hasPassportUnread, setHasPassportUnread] = useState(() => progressionService.getState().passportUnread ?? false);
  const [playerName, setPlayerName] = useState(() => storageService.getPlayerName());
  const [claimableAch, setClaimableAch] = useState(() => countClaimableAchievements());
  const [isIntroModalOpen, setIsIntroModalOpen] = useState(() => !progressionService.isIntroSeen());
  const [activeDecorLore, setActiveDecorLore] = useState<MapDecor | null>(null);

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

  const unlockedDecor = useMemo(() => getUnlockedDecor(levelProgress.level), [levelProgress.level]);

  // Determine recommended region: first unlocked region with unsolved words
  const recommendedRegionId = useMemo(() => {
    if (lastRegionId) {
      const reg = REGION_MAP_LAYOUT.find((r) => r.id === lastRegionId);
      const solved = (solvedWordsByRegion[lastRegionId] || []).length;
      const unlocked = isRegionUnlocked(lastRegionId, levelProgress.level, solved);
      if (reg && unlocked && solved < reg.wordsCount) {
        return lastRegionId;
      }
    }
    for (const id of RECOMMENDED_ORDER) {
      const reg = REGION_MAP_LAYOUT.find((r) => r.id === id);
      const solved = (solvedWordsByRegion[id] || []).length;
      const unlocked = isRegionUnlocked(id, levelProgress.level, solved);
      if (reg && unlocked && solved < reg.wordsCount) {
        return id;
      }
    }
    return 'region_africa_cradle';
  }, [lastRegionId, solvedWordsByRegion, levelProgress.level]);

  // Compute minimum zoom so map covers viewport entirely
  const minZoom = useMemo(() => {
    return Math.max(containerSize.width / WORLD_WIDTH, containerSize.height / WORLD_HEIGHT);
  }, [containerSize.width, containerSize.height]);

  // Clamping helper considering container size
  const clampCamera = useCallback(
    (x: number, y: number, zoom: number, width: number, height: number) => {
      const clampedZoom = Math.max(
        Math.max(width / WORLD_WIDTH, height / WORLD_HEIGHT),
        Math.min(MAX_ZOOM, zoom)
      );

      const halfW = width / (2 * clampedZoom);
      const halfH = height / (2 * clampedZoom);

      let clampedX: number;
      if (halfW * 2 >= WORLD_WIDTH) {
        clampedX = WORLD_WIDTH / 2;
      } else {
        clampedX = Math.max(halfW, Math.min(WORLD_WIDTH - halfW, x));
      }

      let clampedY: number;
      if (halfH * 2 >= WORLD_HEIGHT) {
        clampedY = WORLD_HEIGHT / 2;
      } else {
        clampedY = Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, y));
      }

      return { x: clampedX, y: clampedY, zoom: clampedZoom };
    },
    []
  );

  // Camera state
  const [camera, setCamera] = useState<{ x: number; y: number; zoom: number }>(() => {
    const starter =
      REGION_MAP_LAYOUT.find((r) => r.id === (initialCenterRegionId || recommendedRegionId)) ||
      REGION_MAP_LAYOUT[6];
    const initialZoom = Math.max(0.75, 700 / WORLD_HEIGHT);
    return { x: starter.x, y: starter.y, zoom: initialZoom };
  });

  // Keep camera inside bounds when container size changes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setContainerSize({ width, height });
          setCamera((prev) => clampCamera(prev.x, prev.y, prev.zoom, width, height));
        }
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [clampCamera]);

  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; camX: number; camY: number; time: number }>({
    clientX: 0,
    clientY: 0,
    camX: 0,
    camY: 0,
    time: 0,
  });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number; anchorWorldX: number; anchorWorldY: number } | null>(null);
  const velocityRef = useRef<{ vx: number; vy: number; lastTime: number; lastX: number; lastY: number }>({
    vx: 0,
    vy: 0,
    lastTime: 0,
    lastX: 0,
    lastY: 0,
  });
  const inertiaAnimRef = useRef<number | null>(null);
  const pointerMovementRef = useRef<number>(0);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const cameraRafRef = useRef<number | null>(null);

  const scheduleCameraUpdate = useCallback((nextCam: { x: number; y: number; zoom: number }) => {
    cameraRef.current = nextCam;
    if (cameraRafRef.current === null) {
      cameraRafRef.current = requestAnimationFrame(() => {
        cameraRafRef.current = null;
        setCamera(cameraRef.current);
      });
    }
  }, []);

  const flushCameraUpdate = useCallback(() => {
    if (cameraRafRef.current !== null) {
      cancelAnimationFrame(cameraRafRef.current);
      cameraRafRef.current = null;
      setCamera(cameraRef.current);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (cameraRafRef.current !== null) {
        cancelAnimationFrame(cameraRafRef.current);
      }
      if (inertiaAnimRef.current !== null) {
        cancelAnimationFrame(inertiaAnimRef.current);
      }
    };
  }, []);

  const screenToWorld = useCallback(
    (screenX: number, screenY: number, cam: { x: number; y: number; zoom: number }, width: number, height: number) => {
      return {
        x: cam.x + (screenX - width / 2) / cam.zoom,
        y: cam.y + (screenY - height / 2) / cam.zoom,
      };
    },
    []
  );

  // Mouse wheel listener
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const prev = cameraRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 0.88;
      const currentMinZoom = Math.max(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
      const newZoom = Math.max(currentMinZoom, Math.min(MAX_ZOOM, prev.zoom * factor));
      const worldX = prev.x + (mouseX - rect.width / 2) / prev.zoom;
      const worldY = prev.y + (mouseY - rect.height / 2) / prev.zoom;
      const newCamX = worldX - (mouseX - rect.width / 2) / newZoom;
      const newCamY = worldY - (mouseY - rect.height / 2) / newZoom;
      scheduleCameraUpdate(clampCamera(newCamX, newCamY, newZoom, rect.width, rect.height));
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [clampCamera, scheduleCameraUpdate]);

  // Pointer Down
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inertiaAnimRef.current) {
      cancelAnimationFrame(inertiaAnimRef.current);
      inertiaAnimRef.current = null;
    }

    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}

    const now = performance.now();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const curCam = cameraRef.current;

    if (pointersRef.current.size === 1) {
      isDraggingRef.current = true;
      pointerMovementRef.current = 0;
      dragStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        camX: curCam.x,
        camY: curCam.y,
        time: now,
      };
      velocityRef.current = { vx: 0, vy: 0, lastTime: now, lastX: e.clientX, lastY: e.clientY };
    } else if (pointersRef.current.size === 2 && containerRef.current) {
      isDraggingRef.current = false;
      pointerMovementRef.current = Math.max(pointerMovementRef.current, 999);
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = containerRef.current.getBoundingClientRect();
      const anchor = screenToWorld(midX - rect.left, midY - rect.top, curCam, rect.width, rect.height);

      pinchStartRef.current = {
        dist,
        zoom: curCam.zoom,
        anchorWorldX: anchor.x,
        anchorWorldY: anchor.y,
      };
    }
  };

  // Pointer Move
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const now = performance.now();
    const curCam = cameraRef.current;

    if (pointersRef.current.size === 1 && isDraggingRef.current) {
      const dx = e.clientX - dragStartRef.current.clientX;
      const dy = e.clientY - dragStartRef.current.clientY;
      pointerMovementRef.current += Math.hypot(dx, dy);

      const targetX = dragStartRef.current.camX - dx / curCam.zoom;
      const targetY = dragStartRef.current.camY - dy / curCam.zoom;

      scheduleCameraUpdate(clampCamera(targetX, targetY, curCam.zoom, containerSize.width, containerSize.height));

      const dt = now - velocityRef.current.lastTime;
      if (dt > 16) {
        const vx = (e.clientX - velocityRef.current.lastX) / dt;
        const vy = (e.clientY - velocityRef.current.lastY) / dt;
        velocityRef.current = { vx, vy, lastTime: now, lastX: e.clientX, lastY: e.clientY };
      }
    } else if (pointersRef.current.size === 2 && pinchStartRef.current && containerRef.current) {
      pointerMovementRef.current = Math.max(pointerMovementRef.current, 999);
      const pts = Array.from(pointersRef.current.values());
      const currentDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = currentDist / pinchStartRef.current.dist;
      const newZoom = Math.max(minZoom, Math.min(MAX_ZOOM, pinchStartRef.current.zoom * ratio));

      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = containerRef.current.getBoundingClientRect();

      const newCamX = pinchStartRef.current.anchorWorldX - (midX - rect.left - rect.width / 2) / newZoom;
      const newCamY = pinchStartRef.current.anchorWorldY - (midY - rect.top - rect.height / 2) / newZoom;

      scheduleCameraUpdate(clampCamera(newCamX, newCamY, newZoom, containerSize.width, containerSize.height));
    }
  };

  // Pointer Up
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);

    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}

    if (pointersRef.current.size === 0) {
      isDraggingRef.current = false;
      pinchStartRef.current = null;
      flushCameraUpdate();

      const now = performance.now();
      const dt = now - velocityRef.current.lastTime;
      if (dt < 100) {
        let vx = velocityRef.current.vx;
        let vy = velocityRef.current.vy;
        const speed = Math.hypot(vx, vy);

        if (speed > 0.15) {
          let lastFrameTime = performance.now();
          const stepInertia = () => {
            const frameNow = performance.now();
            const frameDt = Math.min(32, frameNow - lastFrameTime);
            lastFrameTime = frameNow;

            vx *= 0.92;
            vy *= 0.92;

            const prev = cameraRef.current;
            const nextX = prev.x - (vx * frameDt) / prev.zoom;
            const nextY = prev.y - (vy * frameDt) / prev.zoom;
            const nextCam = clampCamera(nextX, nextY, prev.zoom, containerSize.width, containerSize.height);
            cameraRef.current = nextCam;
            setCamera(nextCam);

            if (Math.hypot(vx, vy) > 0.02) {
              inertiaAnimRef.current = requestAnimationFrame(stepInertia);
            } else {
              inertiaAnimRef.current = null;
            }
          };
          inertiaAnimRef.current = requestAnimationFrame(stepInertia);
        }
      }
    }
  };

  const handlePinTap = useCallback((regionId: string) => {
    const elapsed = performance.now() - dragStartRef.current.time;
    if (pointerMovementRef.current > 8 || elapsed > 350) {
      return;
    }
    setActiveDecorLore(null);
    setActiveSheetRegionId(regionId);
  }, []);

  const handleDecorTap = (decor: MapDecor, e: React.MouseEvent) => {
    e.stopPropagation();
    const elapsed = performance.now() - dragStartRef.current.time;
    if (pointerMovementRef.current > 8 || elapsed > 350) {
      return;
    }
    try {
      sounds.playPaperFlutter();
    } catch {}
    setActiveSheetRegionId(null);
    setActiveDecorLore((prev) => (prev?.id === decor.id ? null : decor));
  };

  const handleUnlockGuestPass = useCallback(async (regionId: string) => {
    if (unlockingPass) return;
    setUnlockingPass(true);
    try {
      const { rewarded } = await adManager.showRewarded('biome_guest_pass');
      if (rewarded) {
        engagementService.grantGuestPass(regionId);
        sounds.playWordSolved();
        setLocalToast('Пропуск на сегодня открыт!');
      }
    } finally {
      setUnlockingPass(false);
    }
  }, [unlockingPass]);

  const handleOpenPassport = useCallback(() => {
    setActiveDecorLore(null);
    progressionService.markPassportRead();
    setHasPassportUnread(false);
    setIsPassportOpen(true);
  }, []);

  const handleIntroStart = useCallback((savedName?: string) => {
    progressionService.markIntroSeen();
    if (savedName !== undefined) setPlayerName(savedName);
    setIsIntroModalOpen(false);
    const cradle = REGION_MAP_LAYOUT.find((r) => r.id === 'region_africa_cradle');
    if (cradle) {
      setCamera(() =>
        clampCamera(cradle.x, cradle.y, Math.max(1.1, minZoom * 1.4), containerSize.width, containerSize.height)
      );
    }
  }, [clampCamera, containerSize.width, containerSize.height, minZoom]);

  const transformStyle = useMemo(() => {
    const offsetX = containerSize.width / 2 - camera.x * camera.zoom;
    const offsetY = containerSize.height / 2 - camera.y * camera.zoom;
    return {
      transform: `translate3d(${offsetX}px, ${offsetY}px, 0px) scale(${camera.zoom})`,
      transformOrigin: '0 0',
    };
  }, [camera, containerSize.width, containerSize.height]);

  // Dynamic route segments computed from REGION_ROUTES and REGION_MAP_LAYOUT
  const routeSegments = useMemo(() => {
    const lookup = new Map<string, RegionLayoutNode>();
    for (const r of REGION_MAP_LAYOUT) lookup.set(r.id, r);

    return REGION_ROUTES.map(([fromId, toId]) => {
      const from = lookup.get(fromId);
      const to = lookup.get(toId);
      if (!from || !to) return null;

      const midX = (from.x + to.x) / 2;
      const midY = (from.y + to.y) / 2;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy);

      // Perpendicular curvature offset ~12%
      const nx = -dy / (dist || 1);
      const ny = dx / (dist || 1);
      const curveMag = dist * 0.12;
      const cx = midX + nx * curveMag;
      const cy = midY + ny * curveMag;

      const pathData = `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
      // Waypoint at curve vertex
      const wx = 0.25 * from.x + 0.5 * cx + 0.25 * to.x;
      const wy = 0.25 * from.y + 0.5 * cy + 0.25 * to.y;

      return { key: `${fromId}-${toId}`, pathData, wx, wy };
    }).filter(Boolean);
  }, []);

  const activeSheetRegion = useMemo(() => {
    if (!activeSheetRegionId) return null;
    return REGION_MAP_LAYOUT.find((r) => r.id === activeSheetRegionId) || null;
  }, [activeSheetRegionId]);

  const recommendedNode = useMemo(() => {
    return REGION_MAP_LAYOUT.find((r) => r.id === recommendedRegionId) || REGION_MAP_LAYOUT[6];
  }, [recommendedRegionId]);

  const recommendedSolved = (solvedWordsByRegion[recommendedRegionId] || []).length;
  const isAllComplete = useMemo(() => {
    return REGION_MAP_LAYOUT.every((r) => (solvedWordsByRegion[r.id] || []).length >= r.wordsCount);
  }, [solvedWordsByRegion]);

  return (
    <div
      ref={containerRef}
      data-testid="flat-region-map"
      data-ui-role="map-canvas"
      className="relative w-full h-full min-h-[100dvh] overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing font-sans bg-[#E2D3B8] dark:bg-[#130F0C] transition-colors duration-300"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <MapOverlayStyles />

      {/* Screen-Space Cartographer's Mahogany Study Desk Frame, Alternating Degree Neatline & Copperplate Grain */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-15 border-[9px] border-[#26180E] dark:border-[#0E0A07] shadow-[inset_0_0_0_2px_rgba(200,138,50,0.85),inset_0_0_42px_rgba(24,14,6,0.34)]"
      >
        <svg className="w-full h-full">
          <defs>
            <pattern id="atlasScreenCopperplate" width="16" height="16" patternUnits="userSpaceOnUse">
              <line x1="0" y1="4" x2="16" y2="4" stroke="#26180E" strokeOpacity="0.24" strokeWidth="0.9" />
              <line x1="0" y1="12" x2="16" y2="12" stroke="#26180E" strokeOpacity="0.20" strokeWidth="0.8" />
              <line x1="4" y1="0" x2="4" y2="16" stroke="#382516" strokeOpacity="0.16" strokeWidth="0.7" />
              <circle cx="3" cy="7" r="1.05" fill="#1E140C" fillOpacity="0.52" />
              <circle cx="11" cy="3" r="0.95" fill="#1E140C" fillOpacity="0.48" />
              <circle cx="9" cy="14" r="1.05" fill="#1E140C" fillOpacity="0.50" />
              <circle cx="14" cy="9" r="0.9" fill="#5C3418" fillOpacity="0.44" />
            </pattern>
            <pattern id="neatlineHoriz" width="96" height="6" patternUnits="userSpaceOnUse">
              <rect x="0" y="0" width="48" height="6" fill="#26180E" />
              <rect x="48" y="0" width="48" height="6" fill="#EFE3CC" />
              <line x1="24" y1="0" x2="24" y2="6" stroke="#C88A32" strokeWidth="1.2" />
              <line x1="72" y1="0" x2="72" y2="6" stroke="#26180E" strokeWidth="1.2" />
            </pattern>
            <pattern id="neatlineVert" width="6" height="96" patternUnits="userSpaceOnUse">
              <rect x="0" y="0" width="6" height="48" fill="#26180E" />
              <rect x="0" y="48" width="6" height="48" fill="#EFE3CC" />
              <line x1="0" y1="24" x2="6" y2="24" stroke="#C88A32" strokeWidth="1.2" />
              <line x1="0" y1="72" x2="6" y2="72" stroke="#26180E" strokeWidth="1.2" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="100%" height="100%" fill="url(#atlasScreenCopperplate)" className="dark:opacity-35" />
          <rect x="0" y="0" width="100%" height="5" fill="url(#neatlineHoriz)" stroke="#382516" strokeWidth="1" />
          <rect x="0" y="100%" width="100%" height="5" transform="translate(0, -5)" fill="url(#neatlineHoriz)" stroke="#382516" strokeWidth="1" />
          <rect x="0" y="0" width="5" height="100%" fill="url(#neatlineVert)" stroke="#382516" strokeWidth="1" />
          <rect x="100%" y="0" width="5" height="100%" transform="translate(-5, 0)" fill="url(#neatlineVert)" stroke="#382516" strokeWidth="1" />
        </svg>
      </div>

      {/* Cartographic Title Bookplate (Centered on desktop so it never collides with LevelBadge) */}
      <div className="hidden md:flex absolute top-4 left-1/2 -translate-x-1/2 pointer-events-none z-20 items-center gap-2.5 px-4 py-1.5 rounded-full cw-journal-card mt-[env(safe-area-inset-top,0px)]">
        <Compass className="w-4 h-4 text-[#B84020] dark:text-[#E2A053] shrink-0" />
        <span className="text-[15px] font-bold tracking-tight text-[#1E140C] dark:text-[#F2E9DC] font-serif">
          {playerName ? getPlayerGreeting(playerName) : 'CrossWorld'}
        </span>
        <span className="text-[#8A6D4E] dark:text-[#5C4D3C]">•</span>
        <span className="text-xs text-[#4A3524] dark:text-[#B8A99A] font-serif italic">
          Атлас Путешественника · 12 Регионов
        </span>
      </div>

      {/* World Transform Plane (Seamless, no borders, covers full viewport) */}
      <div
        data-testid="world-plane"
        className="absolute top-0 left-0 w-[2329px] h-[1300px] pointer-events-auto will-change-transform overflow-hidden"
        style={transformStyle}
      >
        {/* Hand-painted Cozy Atlas Background */}
        <img
          src={assetUrl('atlas/atlas_light.jpg')}
          alt="Atlas Map Light"
          loading="eager"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none dark:hidden"
          draggable={false}
        />
        <img
          src={assetUrl('atlas/atlas_dark.jpg')}
          alt="Atlas Map Dark"
          loading="lazy"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none hidden dark:block"
          draggable={false}
        />

        {/* @xthomasms (tinyrj.com) WebGL2 Refracting Coastline Surf Overlay */}
        <TinyRjAtlasOverlay width={WORLD_WIDTH} height={WORLD_HEIGHT} />

        {/* Engraved Copperplate Cartography, Bathymetric Hatching, Portolan Rhumb Lines & Wind Roses */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none fill-none">
          <defs>
            <radialGradient id="atlasGoldenHour" cx="52%" cy="38%" r="58%">
              <stop offset="0%" stopColor="#EED492" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#DEB868" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#1A0F06" stopOpacity="0.16" />
            </radialGradient>
          </defs>

          <rect x="0" y="0" width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#atlasGoldenHour)" className="dark:opacity-35" />

          {/* Antique Cartographic Latitude / Longitude Graticule & Sub-Grid */}
          {[162, 325, 487, 650, 812, 975, 1137].map((gy, idx) => (
            <g key={`lat-${gy}`}>
              <line
                x1={0}
                y1={gy}
                x2={WORLD_WIDTH}
                y2={gy}
                stroke="#26180E"
                strokeOpacity={idx === 3 ? '0.48' : '0.32'}
                strokeWidth={idx === 3 ? '1.6' : '1.15'}
                strokeDasharray={idx === 3 ? '10,4,2,4' : '5,6'}
              />
              <text
                x={36}
                y={gy - 5}
                fill="#26180E"
                fillOpacity="0.68"
                fontSize="10"
                fontWeight="700"
                fontFamily="Georgia, serif"
              >
                {idx === 3 ? '0° EQUATOR' : `${Math.abs((3 - idx) * 20)}° ${idx < 3 ? 'N' : 'S'}`}
              </text>
            </g>
          ))}
          {[194, 388, 582, 776, 970, 1164, 1358, 1552, 1746, 1940, 2134].map((gx, idx) => (
            <g key={`lon-${gx}`}>
              <line
                x1={gx}
                y1={0}
                x2={gx}
                y2={WORLD_HEIGHT}
                stroke="#26180E"
                strokeOpacity={idx === 5 ? '0.46' : '0.30'}
                strokeWidth={idx === 5 ? '1.5' : '1.1'}
                strokeDasharray="5,6"
              />
              <text
                x={gx + 5}
                y={34}
                fill="#26180E"
                fillOpacity="0.68"
                fontSize="10"
                fontWeight="700"
                fontFamily="Georgia, serif"
              >
                {idx === 5 ? '0° MERIDIAN' : `${Math.abs((idx - 5) * 30)}° ${idx < 5 ? 'W' : 'E'}`}
              </text>
            </g>
          ))}

          {/* Three 16-Point Engraved Portolan Wind Roses & Rhumb-Line Webs */}
          {[
            { cx: 950, cy: 865, r: 92, rayLen: 640 },
            { cx: 280, cy: 830, r: 72, rayLen: 480 },
            { cx: 1620, cy: 760, r: 76, rayLen: 520 },
          ].map((rose, rIdx) => (
            <g key={`rose-${rIdx}`} transform={`translate(${rose.cx}, ${rose.cy})`} opacity="0.88">
              {/* 16 Portolan Rhumb Rays */}
              {Array.from({ length: 16 }).map((_, i) => {
                const deg = i * 22.5;
                const rad = (deg * Math.PI) / 180;
                return (
                  <line
                    key={`ray-${i}`}
                    x1="0"
                    y1="0"
                    x2={Math.cos(rad) * rose.rayLen}
                    y2={Math.sin(rad) * rose.rayLen}
                    stroke={i % 2 === 0 ? '#26180E' : '#6E4624'}
                    strokeOpacity={i % 4 === 0 ? '0.45' : '0.28'}
                    strokeWidth={i % 4 === 0 ? '1.35' : '0.95'}
                  />
                );
              })}
              {/* Outer Engraved Degree Rings */}
              <circle cx="0" cy="0" r={rose.r} stroke="#1E140C" strokeWidth="2.0" fill="#EFE3CC" fillOpacity="0.22" />
              <circle cx="0" cy="0" r={rose.r - 7} stroke="#1E140C" strokeWidth="1.2" strokeDasharray="3,3" />
              <circle cx="0" cy="0" r={rose.r * 0.42} stroke="#1E462E" strokeWidth="1.5" />
              {/* Minor 8 Ordinal Points */}
              {[45, 135, 225, 315].map((deg) => (
                <g key={`ord-${deg}`} transform={`rotate(${deg})`}>
                  <polygon
                    points={`0,${-rose.r * 0.76} 8,-12 0,0`}
                    fill="#24583C"
                    stroke="#1E140C"
                    strokeWidth="1.2"
                  />
                  <polygon
                    points={`0,${-rose.r * 0.76} -8,-12 0,0`}
                    fill="#EFE3CC"
                    stroke="#1E140C"
                    strokeWidth="1.2"
                  />
                </g>
              ))}
              {/* Major 4 Cardinal Points */}
              {[0, 90, 180, 270].map((deg) => (
                <g key={`card-${deg}`} transform={`rotate(${deg})`}>
                  <polygon
                    points={`0,${-rose.r + 3} 12,-16 0,0`}
                    fill={deg === 0 ? '#B84020' : '#C88A32'}
                    stroke="#1E140C"
                    strokeWidth="1.35"
                  />
                  <polygon
                    points={`0,${-rose.r + 3} -12,-16 0,0`}
                    fill="#EFE3CC"
                    stroke="#1E140C"
                    strokeWidth="1.35"
                  />
                </g>
              ))}
              <circle cx="0" cy="0" r="7.5" fill="#C88A32" stroke="#1E140C" strokeWidth="1.8" />
              <circle cx="0" cy="0" r="2.8" fill="#1E140C" />
            </g>
          ))}

          {/* Engraved Copperplate Mountain Hachure Ridges & Ocean Wave Swells */}
          {[
            { x: 420, y: 420, n: 6 },
            { x: 640, y: 860, n: 7 },
            { x: 1180, y: 370, n: 5 },
            { x: 1480, y: 510, n: 8 },
            { x: 1720, y: 460, n: 6 },
            { x: 1210, y: 690, n: 5 },
          ].map((ridge, rIdx) => (
            <g key={`ridge-${rIdx}`} transform={`translate(${ridge.x}, ${ridge.y})`} opacity="0.72">
              {Array.from({ length: ridge.n }).map((_, i) => {
                const ox = i * 24;
                const oy = (i % 2) * 7;
                return (
                  <g key={`pk-${i}`} transform={`translate(${ox}, ${oy})`}>
                    <polygon points="0,14 12,0 24,14" fill="#DFCAA8" fillOpacity="0.6" />
                    <polyline points="0,14 12,0 24,14" stroke="#26180E" strokeWidth="1.6" strokeLinejoin="round" />
                    <line x1="12" y1="0" x2="10" y2="14" stroke="#26180E" strokeWidth="1.1" />
                    <line x1="15" y1="4" x2="15" y2="14" stroke="#26180E" strokeWidth="0.9" />
                    <line x1="18" y1="8" x2="19" y2="14" stroke="#26180E" strokeWidth="0.9" />
                  </g>
                );
              })}
            </g>
          ))}

          {routeSegments.map((seg) => (
            <g key={seg!.key}>
              <path
                d={seg!.pathData}
                className="stroke-[#EFE3CC]/85 dark:stroke-[#0E0B08]/60 stroke-[6.5]"
                strokeLinecap="round"
              />
              <path
                d={seg!.pathData}
                className="cw-dash-march stroke-[#382010]/92 dark:stroke-[#E2B777]/75 stroke-[3.5] [stroke-dasharray:8,9]"
                strokeLinecap="round"
              />
            </g>
          ))}
        </svg>

        {/* Waypoint pearls along expedition trails */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          {routeSegments.map((seg) => (
            <g key={`pt-${seg!.key}`}>
              <circle cx={seg!.wx} cy={seg!.wy} r={5.5} className="fill-[#EFE3CC]/90 dark:fill-[#1C1611]/85 stroke-[#382516] stroke-[1.2]" />
              <circle cx={seg!.wx} cy={seg!.wy} r={3.5} className="fill-[#B84020] dark:fill-[#E2B777]" />
            </g>
          ))}
        </svg>

        {/* Unlocked Cartographic Map Ornaments */}
        {unlockedDecor.map((d) => {
          const wx = (d.x / 100) * WORLD_WIDTH;
          const wy = (d.y / 100) * WORLD_HEIGHT;
          const isSelected = activeDecorLore?.id === d.id;
          return (
            <button
              key={d.id}
              type="button"
              data-testid={`map-decor-${d.id}`}
              onClick={(e) => handleDecorTap(d, e)}
              aria-label={`${d.name} (${d.level}-й уровень)`}
              className={`absolute pointer-events-auto cursor-pointer flex flex-col items-center justify-center -translate-x-1/2 -translate-y-1/2 select-none transition-transform duration-200 group outline-none bg-transparent border-0 p-0 ${
                isSelected ? 'scale-110 opacity-100 z-10' : 'opacity-90 hover:opacity-100 active:scale-95'
              }`}
              style={{ left: wx, top: wy }}
            >
              <div
                className={`p-2.5 rounded-full transition-colors duration-200 ${
                  isSelected
                    ? 'bg-[#F2E7D2] dark:bg-[#1E1813] border-2 border-[#C88A32] shadow-[0_4px_16px_rgba(200,138,50,0.45)]'
                    : 'bg-[#F2E7D2] dark:bg-[#1E1813] border border-[#6E4D2E]/65 dark:border-[#E8C27F]/50 group-hover:border-[#C88A32] shadow-sm'
                }`}
              >
                {renderDecorIcon(d.icon)}
              </div>
              <span
                className={`mt-1 font-serif italic text-[11px] whitespace-nowrap px-2.5 py-0.5 rounded-full transition-colors duration-200 ${
                  isSelected
                    ? 'text-[#3A220C] dark:text-[#F3D7A6] bg-[#F2E7D2] dark:bg-[#2A2016] border-2 border-[#C88A32] shadow-sm font-semibold'
                    : 'text-[#5C4128] dark:text-[#E2B777] bg-[#F2E7D2] dark:bg-[#1E1813] border border-[#5C4128]/35 shadow-xs'
                }`}
              >
                {d.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Non-scaled Overlay Layer for Constant-size Pins */}
      <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
        {REGION_MAP_LAYOUT.map((region) => {
          const screenX = containerSize.width / 2 + (region.x - camera.x) * camera.zoom;
          const screenY = containerSize.height / 2 + (region.y - camera.y) * camera.zoom;

          // Cull pins that are far outside viewport
          if (
            screenX < -120 ||
            screenX > containerSize.width + 120 ||
            screenY < -120 ||
            screenY > containerSize.height + 120
          ) {
            return null;
          }

          const solved = (solvedWordsByRegion[region.id] || []).length;
          const isUnlocked =
            isRegionUnlocked(region.id, levelProgress.level, solved) ||
            engState.guestPassRegions.includes(region.id);
          const lockedUntilLevel = isUnlocked ? undefined : getRegionUnlockLevel(region.id);
          const isRecommended = region.id === recommendedRegionId;
          const isSelected = region.id === activeSheetRegionId;

          return (
            <RegionPin
              key={region.id}
              regionId={region.id}
              name={region.name}
              screenX={screenX}
              screenY={screenY}
              solvedCount={solved}
              totalCount={region.wordsCount}
              isRecommended={isRecommended}
              isSelected={isSelected}
              lockedUntilLevel={lockedUntilLevel}
              onTap={handlePinTap}
            />
          );
        })}
      </div>

      {/* Explorer Level Badge & Daily Expedition Hub (Top Left) */}
      <div className="absolute top-4 left-4 z-20 flex flex-col items-start gap-2 pt-[env(safe-area-inset-top,0px)] pl-[env(safe-area-inset-left,0px)] pointer-events-none">
        <aside
          data-testid="map-explorer-badge"
          className="flex items-center pointer-events-auto"
        >
          <LevelBadge
            progress={levelProgress}
            hasUnread={hasPassportUnread || claimableAch > 0}
            onClick={handleOpenPassport}
          />
        </aside>

        <button
          type="button"
          data-testid="daily-hub-button"
          onClick={() => setIsDailyHubOpen(true)}
          className="cw-spring-btn cw-journal-card pointer-events-auto relative flex items-center gap-2 px-3.5 min-h-[48px] rounded-full text-[#2B2118] dark:text-[#F2E9DC] text-[12.5px] font-serif font-bold cursor-pointer"
        >
          <CalendarDays className="w-4 h-4 text-[#B84020] dark:text-[#E2A053] shrink-0" />
          <span>Задания</span>
          {engState.dailyStreakDays > 0 && (
            <span className="text-[11px] font-sans font-bold text-[#B84020] dark:text-[#E2A053]">
              🔥{engState.dailyStreakDays}
            </span>
          )}
          {pendingBadges > 0 && (
            <span
              data-testid="daily-hub-badge"
              className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#BD6346] text-white text-[11px] font-sans font-extrabold"
            >
              {pendingBadges}
            </span>
          )}
        </button>
      </div>

      {/* Persistent Controls (Sound + Settings) */}
      <header
        data-testid="map-persistent-controls"
        data-ui-group="map-persistent-controls"
        className="absolute top-4 right-4 z-20 flex items-center gap-2 pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pointer-events-auto"
      >
        {onSwitchRenderMode && (
          <button
            type="button"
            data-testid="switch-3d-btn"
            onClick={() => onSwitchRenderMode('3d')}
            className="hidden sm:flex cw-spring-btn cw-journal-card items-center gap-1.5 px-3 h-10 rounded-full text-xs font-bold text-[#2B2118] dark:text-[#F2E9DC] cursor-pointer"
          >
            <span className="inline-block w-2 h-2 rounded-full bg-[#1C857A]" />
            <span>3D TinyRJ</span>
          </button>
        )}
        <button
          type="button"
          data-testid="sound-toggle"
          data-ui-control="persistent"
          aria-label="Звук и музыка"
          title="Звук и музыка"
          onClick={onToggleAudio}
          className="cw-spring-btn cw-journal-card flex items-center justify-center w-12 h-12 min-w-[48px] min-h-[48px] rounded-full text-[#2B2118] dark:text-[#F2E9DC] cursor-pointer"
        >
          {audioMuted ? (
            <VolumeX className="w-5 h-5 text-[#8C7A6B] dark:text-[#A69B8D]" />
          ) : (
            <Volume2 className="w-5 h-5 text-[#4A6B53] dark:text-[#7EA087]" />
          )}
        </button>

        <button
          type="button"
          data-testid="settings-button"
          data-ui-control="persistent"
          aria-label="Настройки"
          title="Настройки"
          onClick={onOpenSettings}
          className="cw-spring-btn cw-journal-card flex items-center justify-center w-12 h-12 min-w-[48px] min-h-[48px] rounded-full text-[#2B2118] dark:text-[#F2E9DC] cursor-pointer"
        >
          <Settings className="w-5 h-5 text-[#2B2118] dark:text-[#F2E9DC]" />
        </button>
      </header>

      {/* Bottom CTA Bar (Visible when sheet is closed) */}
      {!activeSheetRegion && !isPassportOpen && (
        <div
          data-map-ui
          className="absolute bottom-5 inset-x-0 z-20 flex justify-center pointer-events-none px-4 pb-[env(safe-area-inset-bottom,0px)]"
        >
          <button
            type="button"
            data-testid="map-continue-cta"
            onClick={() => onSelectRegion(recommendedRegionId)}
            className="cw-cta-in cw-spring-btn pointer-events-auto flex items-center gap-2.5 px-6 h-14 max-w-[420px] w-full rounded-full bg-gradient-to-b from-[#C85A38] to-[#9E381B] hover:from-[#D26442] hover:to-[#A84022] dark:from-[#CF7744] dark:to-[#B05E2D] text-[#F4ECDC] font-serif font-bold text-[16px] border-[1.5px] border-[#5C1A08] shadow-[0_4px_0_#3A1206,0_10px_28px_rgba(68,24,10,0.46),inset_0_1px_0_rgba(244,236,220,0.38)] cursor-pointer justify-center"
          >
            <Compass className="w-5 h-5 shrink-0 text-[#F0DAAD]" />
            <span className="truncate">
              {isAllComplete
                ? 'Атлас полностью исследован ★'
                : recommendedSolved > 0
                  ? `Продолжить · ${recommendedNode.name}`
                  : `Начать путешествие · ${recommendedNode.name}`}
            </span>
          </button>
        </div>
      )}

      {/* Region Sheet Modal */}
      {activeSheetRegion && (
        <RegionSheet
          region={activeSheetRegion}
          solvedCount={(solvedWordsByRegion[activeSheetRegion.id] || []).length}
          lockedUntilLevel={
            isRegionUnlocked(
              activeSheetRegion.id,
              levelProgress.level,
              (solvedWordsByRegion[activeSheetRegion.id] || []).length
            ) || engState.guestPassRegions.includes(activeSheetRegion.id)
              ? undefined
              : getRegionUnlockLevel(activeSheetRegion.id)
          }
          onUnlockGuestPass={handleUnlockGuestPass}
          isUnlockingGuestPass={unlockingPass}
          onClose={() => setActiveSheetRegionId(null)}
          onPlay={(id) => {
            setActiveSheetRegionId(null);
            onSelectRegion(id);
          }}
        />
      )}

      {/* Passport Sheet Modal */}
      {isPassportOpen && (
        <PassportSheet
          onClose={() => {
            setIsPassportOpen(false);
            setClaimableAch(countClaimableAchievements());
          }}
          onNameChange={(name) => setPlayerName(name)}
        />
      )}

      {/* Daily Expedition Hub Sheet */}
      {isDailyHubOpen && (
        <DailyHubSheet
          onClose={() => setIsDailyHubOpen(false)}
          onToast={(msg) => setLocalToast(msg)}
        />
      )}

      {/* First-time Intro Letter Modal */}
      <IntroLetterModal
        isOpen={isIntroModalOpen}
        onStart={handleIntroStart}
      />

      {/* Map Ornament Lore Card */}
      <DecorLoreModal
        decor={activeDecorLore}
        onClose={() => setActiveDecorLore(null)}
        renderIcon={renderDecorIcon}
      />

      {/* Toast Notification (e.g. Daily Gift or Quests) */}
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

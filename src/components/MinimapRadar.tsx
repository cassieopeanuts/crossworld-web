import React, { useRef, useEffect, useState, useCallback } from 'react';
import { CrosswordEngine } from '../engine/crosswordEngine';
import { CrosswordWord, CameraState } from '../types';
import { ThemeDefinition } from '../themes/types';
import { Compass, ChevronDown, ChevronUp, Radio } from 'lucide-react';

export interface MinimapBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export interface SectorNodeInfo {
  level: number;
  originX: number;
  originY: number;
  status: 'solved' | 'active' | 'uncharted';
  wordCount: number;
  solvedCount: number;
}

export interface FogDissipationParticle {
  id: string;
  originX: number;
  originY: number;
  angle: number;
  speed: number;
  size: number;
  color: string;
  startTime: number;
  durationMs: number;
}

/**
 * Computes world envelope bounding box from words with generous padding.
 */
export function computeWorldEnvelope(
  words: Iterable<CrosswordWord> | CrosswordWord[],
  paddingX = 10,
  paddingY = 8
): MinimapBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;

  for (const w of words) {
    count++;
    const endX = w.startX + (w.direction === 'H' ? (w.answer?.length || 1) : 1);
    const endY = w.startY + (w.direction === 'V' ? (w.answer?.length || 1) : 1);
    if (w.startX < minX) minX = w.startX;
    if (endX > maxX) maxX = endX;
    if (w.startY < minY) minY = w.startY;
    if (endY > maxY) maxY = endY;
  }

  if (count === 0 || !Number.isFinite(minX)) {
    return { minX: -20, maxX: 20, minY: -20, maxY: 20, width: 40, height: 40 };
  }

  const paddedMinX = minX - paddingX;
  const paddedMaxX = maxX + paddingX;
  const paddedMinY = minY - paddingY;
  const paddedMaxY = maxY + paddingY;

  return {
    minX: paddedMinX,
    maxX: paddedMaxX,
    minY: paddedMinY,
    maxY: paddedMaxY,
    width: Math.max(10, paddedMaxX - paddedMinX),
    height: Math.max(10, paddedMaxY - paddedMinY),
  };
}

/**
 * Projects a world coordinate (cells) into minimap pixel space.
 */
export function projectWorldToMinimap(
  wx: number,
  wy: number,
  bounds: MinimapBounds,
  mapWidth: number,
  mapHeight: number,
  padding = 8
): { x: number; y: number } {
  const innerW = mapWidth - padding * 2;
  const innerH = mapHeight - padding * 2;
  const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, wx));
  const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, wy));
  const normX = (clampedX - bounds.minX) / bounds.width;
  const normY = (clampedY - bounds.minY) / bounds.height;
  return {
    x: padding + normX * innerW,
    y: padding + normY * innerH,
  };
}

/**
 * Maps camera visible frustum rectangle into minimap pixel space.
 */
export function projectFrustumToMinimap(
  cam: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  bounds: MinimapBounds,
  mapWidth: number,
  mapHeight: number,
  padding = 8,
  baseCellSize = 44
): { x: number; y: number; width: number; height: number } {
  const zoom = Math.max(0.1, cam.zoom);
  const viewHalfW = (viewportWidth / 2 / zoom) / baseCellSize + 2;
  const viewHalfH = (viewportHeight / 2 / zoom) / baseCellSize + 2;

  const minVisX = cam.x - viewHalfW;
  const maxVisX = cam.x + viewHalfW;
  const minVisY = cam.y - viewHalfH;
  const maxVisY = cam.y + viewHalfH;

  const pMin = projectWorldToMinimap(minVisX, minVisY, bounds, mapWidth, mapHeight, padding);
  const pMax = projectWorldToMinimap(maxVisX, maxVisY, bounds, mapWidth, mapHeight, padding);

  const rawW = pMax.x - pMin.x;
  const rawH = pMax.y - pMin.y;

  return {
    x: pMin.x,
    y: pMin.y,
    width: Math.max(4, rawW),
    height: Math.max(4, rawH),
  };
}

/**
 * Computes sector nodes across campaign levels.
 */
export function computeSectorNodes(
  engine: CrosswordEngine,
  currentCampaignLevel: number
): SectorNodeInfo[] {
  const levels = engine.getCampaignLevels();
  const list: SectorNodeInfo[] = [];

  for (const lvl of levels) {
    const words = engine.getLevelWords(lvl);
    let avgX = 0;
    let avgY = 0;
    if (words.length > 0) {
      let sumX = 0;
      let sumY = 0;
      for (const w of words) {
        sumX += w.startX;
        sumY += w.startY;
      }
      avgX = sumX / words.length;
      avgY = sumY / words.length;
    } else {
      const fallback = CrosswordEngine.getLevelOrigin(lvl);
      avgX = fallback.x;
      avgY = fallback.y;
    }

    const stats = engine.getLevelStats(lvl);
    let status: 'solved' | 'active' | 'uncharted';
    if (lvl < currentCampaignLevel) {
      status = 'solved';
    } else if (lvl === currentCampaignLevel) {
      status = 'active';
    } else {
      status = 'uncharted';
    }

    list.push({
      level: lvl,
      originX: avgX,
      originY: avgY,
      status,
      wordCount: stats.total,
      solvedCount: stats.solved,
    });
  }

  return list;
}

/**
 * Calculates pulsing radar ring radius.
 * Ring expands dynamically: r = 4 + 6*sin(t*4)
 */
export function computeRadarPulseRadius(timeSec: number): number {
  return 4 + 6 * Math.sin(timeSec * 4);
}

/**
 * Friction decay formula: 0.92^(dtSec * 60)
 */
export function calculateKineticVelocityDecay(v: number, dtSec: number): number {
  return v * Math.pow(0.92, dtSec * 60);
}

/**
 * Cinematic Parabolic Arc-Zoom altitude dip:
 * Peaks altitude drop at progress = 0.5 (arc = 4*p*(1-p))
 */
export function calculateArcZoom(
  progress: number,
  startZoom: number,
  targetZoom: number,
  distance: number
): number {
  const p = Math.max(0, Math.min(1, progress));
  const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const baseZoom = startZoom + (targetZoom - startZoom) * ease;
  const arc = 4 * p * (1 - p); // 0 at 0 and 1, 1.0 at 0.5
  const dipFactor = 0.35 * Math.min(1, distance / 60);
  const zTarget = baseZoom - dipFactor * arc;
  return Math.max(0.30, Math.min(1.80, zTarget));
}

/**
 * Soft boundary clamping for camera position.
 */
export function clampCameraToBounds(
  camX: number,
  camY: number,
  bounds: MinimapBounds,
  margin = 15
): { x: number; y: number } {
  const minX = bounds.minX - margin;
  const maxX = bounds.maxX + margin;
  const minY = bounds.minY - margin;
  const maxY = bounds.maxY + margin;
  return {
    x: Math.max(minX, Math.min(maxX, camX)),
    y: Math.max(minY, Math.min(maxY, camY)),
  };
}

/**
 * Fog of war classification.
 */
export function calculateFogShroud(
  cellLevel: number | undefined,
  currentCampaignLevel: number
): { shrouded: boolean; type: 'none' | 'frontier' | 'nebula'; opacity: number } {
  if (cellLevel === undefined || cellLevel <= currentCampaignLevel) {
    return { shrouded: false, type: 'none', opacity: 0 };
  }
  if (cellLevel === currentCampaignLevel + 1) {
    return { shrouded: true, type: 'frontier', opacity: 0.70 };
  }
  return { shrouded: true, type: 'nebula', opacity: 0.92 };
}

/**
 * Spawns 28 radial fog dissipation particles.
 */
export function createFogDissipationParticles(
  originX: number,
  originY: number,
  count = 28,
  startTime = performance.now()
): FogDissipationParticle[] {
  const particles: FogDissipationParticle[] = [];
  const colors = ['#38bdf8', '#fbbf24', '#34d399', '#c084fc', '#f8fafc', '#818cf8'];

  for (let s = 0; s < count; s++) {
    const baseAngle = (s * Math.PI * 2) / count;
    const jitter = Math.sin(s * 5.71) * 0.15;
    const angle = baseAngle + jitter;
    const speed = 90 + ((s * 31) % 95); // 90 to 185 px/sec
    const size = 3 + (s % 3);
    const color = colors[s % colors.length];

    particles.push({
      id: `fog_p_${s}_${Math.random().toString(36).slice(2, 6)}`,
      originX,
      originY,
      angle,
      speed,
      size,
      color,
      startTime,
      durationMs: 1600, // 1.6s
    });
  }

  return particles;
}

export interface MinimapRadarProps {
  engine: CrosswordEngine;
  cameraRef: React.MutableRefObject<any>;
  currentCampaignLevel: number;
  theme?: ThemeDefinition;
  onNavigateToSector?: (level: number, originX: number, originY: number) => void;
  className?: string;
}

export const MinimapRadar: React.FC<MinimapRadarProps> = ({
  engine,
  cameraRef,
  currentCampaignLevel,
  theme,
  onNavigateToSector,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 480 : true
  );
  const sectorNodesRef = useRef<SectorNodeInfo[]>([]);

  const mapWidth = 132;
  const mapHeight = 84;
  const padding = 8;

  // Click on minimap sector node
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;

      const words = engine.words.values();
      const bounds = computeWorldEnvelope(words);
      const nodes = sectorNodesRef.current;

      for (const node of nodes) {
        const p = projectWorldToMinimap(node.originX, node.originY, bounds, mapWidth, mapHeight, padding);
        const dist = Math.hypot(clickX - p.x, clickY - p.y);
        if (dist <= 14) {
          if (cameraRef.current) {
            if (cameraRef.current.flyToArc) {
              cameraRef.current.flyToArc(node.originX, node.originY, 1.05, 850);
            } else if (cameraRef.current.flyTo) {
              cameraRef.current.flyTo(node.originX, node.originY, 1.05, 850);
            }
          }
          if (onNavigateToSector) {
            onNavigateToSector(node.level, node.originX, node.originY);
          }
          break;
        }
      }
    },
    [engine, cameraRef, onNavigateToSector, mapWidth, mapHeight, padding]
  );

  // 60 FPS Render loop
  useEffect(() => {
    let animId: number;

    const render = () => {
      if (!isExpanded) {
        animId = requestAnimationFrame(render);
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) {
        animId = requestAnimationFrame(render);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        animId = requestAnimationFrame(render);
        return;
      }

      const now = performance.now() / 1000;
      const words = Array.from(engine.words.values());
      const bounds = computeWorldEnvelope(words);
      const sectorNodes = computeSectorNodes(engine, currentCampaignLevel);
      sectorNodesRef.current = sectorNodes;

      // Clear
      ctx.clearRect(0, 0, mapWidth, mapHeight);

      // Radar background with subtle cosmic grid dots
      ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.fillRect(0, 0, mapWidth, mapHeight);

      // Constellation dashed connection paths
      if (sectorNodes.length > 1) {
        ctx.beginPath();
        ctx.setLineDash([2, 2]);
        for (let i = 0; i < sectorNodes.length; i++) {
          const node = sectorNodes[i];
          const p = projectWorldToMinimap(node.originX, node.originY, bounds, mapWidth, mapHeight, padding);
          if (i === 0) {
            ctx.moveTo(p.x, p.y);
          } else {
            ctx.lineTo(p.x, p.y);
          }
        }
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Layer 1: Constellation Sector Nodes
      for (const node of sectorNodes) {
        const p = projectWorldToMinimap(node.originX, node.originY, bounds, mapWidth, mapHeight, padding);

        if (node.status === 'solved') {
          // Golden / Emerald node (radius = 4px)
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#10b981'; // Emerald/golden
          ctx.fill();
          ctx.strokeStyle = '#fbbf24'; // Golden rim
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (node.status === 'active') {
          // Active level: Glowing cyan pip with pulsing radar ring r = 4 + 6*sin(t*4)
          const pulseR = Math.max(1, computeRadarPulseRadius(now));
          ctx.beginPath();
          ctx.arc(p.x, p.y, pulseR, 0, Math.PI * 2);
          const alpha = Math.max(0.1, Math.min(0.9, 1 - (pulseR - 1) / 9));
          ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Center Pip
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#38bdf8';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          // Uncharted sector: shrouded gray node with fog halo
          ctx.beginPath();
          ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#64748b';
          ctx.fill();
        }
      }

      // Layer 2: Viewport Frustum Rectangle
      if (cameraRef.current && cameraRef.current.getCamera) {
        const cam = cameraRef.current.getCamera();
        const vW = window.innerWidth || 800;
        const vH = window.innerHeight || 600;
        const frustum = projectFrustumToMinimap(
          cam,
          vW,
          vH,
          bounds,
          mapWidth,
          mapHeight,
          padding,
          44
        );

        ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
        ctx.fillRect(frustum.x, frustum.y, frustum.width, frustum.height);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(frustum.x, frustum.y, frustum.width, frustum.height);
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [engine, cameraRef, currentCampaignLevel, isExpanded]);

  return (
    <div
      className={`select-none transition-all duration-200 z-20 ${className}`}
      style={{
        pointerEvents: 'auto',
      }}
    >
      {isExpanded ? (
        <div
          className="relative rounded-2xl overflow-hidden shadow-2xl border backdrop-blur-md transition-all flex flex-col"
          style={{
            width: mapWidth,
            backgroundColor: theme?.ui?.hudBg || 'rgba(15, 23, 42, 0.88)',
            borderColor: theme?.ui?.hudBorder || 'rgba(51, 65, 85, 0.70)',
          }}
        >
          {/* Header Bar */}
          <div className="flex items-center justify-between px-2.5 py-1 bg-slate-900/60 border-b border-slate-800/80 text-[10px] font-mono text-slate-300">
            <span className="flex items-center gap-1">
              <Radio className="w-2.5 h-2.5 text-cyan-400 animate-pulse" />
              <span className="font-bold tracking-wider text-[9px] uppercase text-cyan-400">РАДАР</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-amber-400 font-bold text-[9px]">Ур.{currentCampaignLevel}</span>
              <button
                onClick={() => setIsExpanded(false)}
                className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer transition"
                title="Свернуть радар"
              >
                <ChevronUp className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Minimap Canvas */}
          <canvas
            ref={canvasRef}
            width={mapWidth}
            height={mapHeight}
            onClick={handleCanvasClick}
            className="cursor-crosshair block w-full"
            title="Нажмите на сектор для быстрого перемещения"
          />
        </div>
      ) : (
        /* Collapsed Compass Icon Button */
        <button
          onClick={() => setIsExpanded(true)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border shadow-xl backdrop-blur-md text-xs font-mono transition-all hover:scale-105 active:scale-95 cursor-pointer"
          style={{
            backgroundColor: theme?.ui?.hudBg || 'rgba(15, 23, 42, 0.90)',
            borderColor: theme?.ui?.hudBorder || 'rgba(51, 65, 85, 0.80)',
            color: theme?.ui?.hudTextColor || '#cbd5e1',
          }}
          title="Развернуть радар сектора"
        >
          <Compass className="w-4 h-4 text-cyan-400 animate-spin" style={{ animationDuration: '12s' }} />
          <span className="font-bold text-[10px] text-cyan-300">Ур.{currentCampaignLevel}</span>
          <ChevronDown className="w-3 h-3 text-slate-400" />
        </button>
      )}
    </div>
  );
};

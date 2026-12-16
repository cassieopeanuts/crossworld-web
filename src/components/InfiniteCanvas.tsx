import React, { useRef, useEffect, useCallback } from 'react';
import { CrosswordEngine } from '../engine/crosswordEngine';
import { CrosswordWord, CameraState } from '../types';
import { ThemeDefinition } from '../themes/types';
import { themeManager } from '../themes/themeManager';
import { drawBiomeOrnament } from './biomeOrnaments';
import {
  computeWorldEnvelope,
  clampCameraToBounds,
  calculateKineticVelocityDecay,
  calculateArcZoom,
  calculateFogShroud,
  createFogDissipationParticles,
  FogDissipationParticle,
} from './MinimapRadar';

interface InfiniteCanvasProps {
  engine: CrosswordEngine;
  activeWord: CrosswordWord | null;
  onSelectWord: (word: CrosswordWord, cellIndex?: number) => void;
  cameraRef: React.MutableRefObject<{
    flyTo: (x: number, y: number, targetZoom?: number, duration?: number, onComplete?: () => void) => void;
    flyToArc?: (targetX: number, targetY: number, targetZoom?: number, duration?: number, onComplete?: () => void) => void;
    flyToWordVisible?: (word: CrosswordWord, targetZoom?: number, duration?: number, onComplete?: () => void) => void;
    getCamera: () => CameraState;
    setCamera: (c: CameraState) => void;
    requestRender: () => void;
    spawnFloatingEmoji?: (emoji: string, worldCoords?: { x: number; y: number }) => void;
    triggerFireworks?: (worldX: number, worldY: number) => void;
    triggerFogDissipation?: (sectorOriginX: number, sectorOriginY: number) => void;
  }>;
  typedLetters?: Record<string, string>;
  activeCellIndex?: number;
  theme?: ThemeDefinition;
  suppressClickUntil?: number;
  currentCampaignLevel?: number;
  /**
   * Live CSS-pixel heights of UI overlays covering the canvas (top bar, bottom clue/keyboard panel).
   * Used by flyToWordVisible to fit the active word inside the actually visible region.
   */
  insetsRef?: React.MutableRefObject<{ top: number; bottom: number }>;
}

/** Fallback overlay insets when the parent does not measure them. */
const DEFAULT_TOP_INSET = 56;
const DEFAULT_BOTTOM_INSET_MOBILE = 300;
const DEFAULT_BOTTOM_INSET_DESKTOP = 80;

/** Cozy theme palette overrides for dark mode (warm mahogany + amber). */
const COZY_DARK_CANVAS = {
  background: '#18130F',
  gridLines: 'rgba(212, 175, 125, 0.09)',
  cellUnsolvedBg: '#2F261E',
  cellUnsolvedBorder: '#574636',
  cellUnsolvedActiveBg: '#463521',
  cellUnsolvedActiveBorder: '#E5A358',
  cellSolvedBg: '#213828',
  cellSolvedActiveBg: '#2C4935',
  cellSolvedBorder: '#5A8766',
  cellSolvedActiveBorder: '#79AA87',
  cellLetterColor: '#F5EFE4',
  cellIntersectionGlow: '#EAB065',
  activeWordBeamFill: 'rgba(226, 160, 83, 0.24)',
  activeWordBeamStroke: 'rgba(226, 160, 83, 0.62)',
  heatmapUnsolved: '#3A322C',
};

/** Solid fill for the cell under the typing cursor (per theme id, per mode). */
const CURSOR_CELL_FILL: Record<string, { light: string; dark: string }> = {
  cozy: { light: '#FCE0A2', dark: '#6E4F27' },
};

/**
 * Generates an offscreen cold-press cotton parchment & vellum pattern (240x240)
 * with subtle watercolor pigment washes, woven linen cross-hatch, and iron-gall speckles.
 */
function createColdPressPaperPattern(
  ctx: CanvasRenderingContext2D,
  bgHex: string,
  isDark: boolean
): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  const size = 240;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.fillStyle = bgHex;
  octx.fillRect(0, 0, size, size);

  let seed = isDark ? 987654321 : 123456789;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Soft watercolor wash pools (STYLE_05_TRANSLUCENT_WATERCOLOR)
  for (let i = 0; i < 6; i++) {
    const wx = rand() * size;
    const wy = rand() * size;
    const wr = 32 + rand() * 54;
    const grad = octx.createRadialGradient(wx, wy, 4, wx, wy, wr);
    if (isDark) {
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(180, 120, 62, 0.045)' : 'rgba(56, 108, 82, 0.045)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      grad.addColorStop(0, i % 3 === 0 ? 'rgba(218, 152, 92, 0.11)' : i % 3 === 1 ? 'rgba(96, 148, 118, 0.10)' : 'rgba(246, 236, 214, 0.28)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    octx.fillStyle = grad;
    octx.beginPath();
    octx.arc(wx, wy, wr, 0, Math.PI * 2);
    octx.fill();
  }

  // Fine woven linen cross-hatch (STYLE_17)
  octx.lineWidth = 0.5;
  octx.strokeStyle = isDark ? 'rgba(255, 232, 200, 0.022)' : 'rgba(110, 82, 52, 0.065)';
  octx.beginPath();
  for (let p = 0; p < size; p += 6) {
    octx.moveTo(p, 0);
    octx.lineTo(p, size);
    octx.moveTo(0, p);
    octx.lineTo(size, p);
  }
  octx.stroke();

  // Cold-press paper tooth & iron-gall vellum speckles (STYLE_11)
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 0.55 + rand() * 1.4;
    const bright = rand() > 0.48;
    if (isDark) {
      octx.fillStyle = bright ? 'rgba(255, 235, 205, 0.024)' : 'rgba(0, 0, 0, 0.18)';
    } else {
      octx.fillStyle = bright ? 'rgba(248, 240, 224, 0.58)' : 'rgba(112, 82, 50, 0.13)';
    }
    octx.beginPath();
    octx.arc(px, py, r, 0, Math.PI * 2);
    octx.fill();
  }

  octx.lineWidth = 0.85;
  for (let i = 0; i < 36; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const angle = rand() * Math.PI * 2;
    const len = 3.5 + rand() * 6.5;
    octx.strokeStyle = isDark ? 'rgba(212, 163, 89, 0.045)' : 'rgba(106, 76, 46, 0.14)';
    octx.beginPath();
    octx.moveTo(px, py);
    octx.lineTo(px + Math.cos(angle) * len, py + Math.sin(angle) * len);
    octx.stroke();
  }

  return ctx.createPattern(off, 'repeat');
}

/**
 * Renders hand-illustrated Botanical Herbarium Specimens, Brass Compass Roses,
 * Crimson Wax Guild Seals, and Cartographic Lagoon Contours inside empty 3x3
 * clearings of the crossword grid (STYLE_31 + STYLE_11 + STYLE_05).
 */
function hashGridCell(x: number, y: number): number {
  let h = (Math.imul(x + 509, 0x9e3779b1) ^ Math.imul(y + 1021, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function getPocketScore(engine: CrosswordEngine, bx: number, by: number): { score: number; is3x3: boolean; h: number } | null {
  if (
    engine.getCell(bx, by) ||
    engine.getCell(bx + 1, by) ||
    engine.getCell(bx, by + 1) ||
    engine.getCell(bx + 1, by + 1)
  ) {
    return null;
  }
  const h = hashGridCell(bx, by);
  if ((h % 100) >= 82) return null;

  let is3x3 = true;
  for (let dy = 0; dy <= 2 && is3x3; dy++) {
    for (let dx = 0; dx <= 2; dx++) {
      if (engine.getCell(bx + dx, by + dy)) {
        is3x3 = false;
        break;
      }
    }
  }
  // Prefer full 3x3 clearings over 2x2 pockets so ornaments center in the widest open space
  const score = (is3x3 ? 0x40000000 : 0) + (h & 0x3fffffff);
  return { score, is3x3, h };
}

function drawBotanicalDioramaClearings(
  ctx: CanvasRenderingContext2D,
  engine: CrosswordEngine,
  minVisX: number,
  maxVisX: number,
  minVisY: number,
  maxVisY: number,
  zoom: number,
  isDark: boolean,
  biomeOrnament?: string
): void {
  if (zoom < 0.42) return;
  const cellSize = 48;
  const startBx = Math.floor(minVisX) - 2;
  const endBx = Math.ceil(maxVisX) + 1;
  const startBy = Math.floor(minVisY) - 2;
  const endBy = Math.ceil(maxVisY) + 1;

  ctx.save();
  for (let by = startBy; by <= endBy; by++) {
    for (let bx = startBx; bx <= endBx; bx++) {
      const pocket = getPocketScore(engine, bx, by);
      if (!pocket) continue;

      // Translation-invariant local maximum check within 1-cell Chebyshev radius (zero pan flicker!)
      let isLocalMax = true;
      const rad = pocket.is3x3 ? 2 : 1;
      for (let ny = by - rad; ny <= by + rad && isLocalMax; ny++) {
        for (let nx = bx - rad; nx <= bx + rad; nx++) {
          if (nx === bx && ny === by) continue;
          const neighbor = getPocketScore(engine, nx, ny);
          if (neighbor && (neighbor.score > pocket.score || (neighbor.score === pocket.score && (ny < by || (ny === by && nx < bx))))) {
            isLocalMax = false;
            break;
          }
        }
      }
      if (!isLocalMax) continue;

      const { is3x3, h } = pocket;
      const span = is3x3 ? 3 : 2;
      let hasTopNeighbor = false;
      for (let dx = 0; dx < span; dx++) {
        if (engine.getCell(bx + dx, by - 1)) {
          hasTopNeighbor = true;
          break;
        }
      }

      const cx = (bx + (is3x3 ? 1.5 : 1.0)) * cellSize;
      const cy = (by + (is3x3 ? 1.5 : 1.0)) * cellSize + (hasTopNeighbor ? 3.2 : 0);
      const scale = is3x3 ? 0.88 : 0.62;
      const kind = h & 3;
      const tilt = (((h >>> 8) % 13) - 6) * (Math.PI / 180);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.scale(scale, scale);

      if (biomeOrnament) {
        drawBiomeOrnament(ctx, biomeOrnament, h >>> 4);
        ctx.restore();
        continue;
      }

      if (kind === 0) {
        // VIGNETTE 0: Pressed Botanical Herbarium Specimen Card + Wildflowers
        const cw = 76;
        const ch = 88;
        // Tabletop contact shadow
        ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(28, 18, 10, 0.30)';
        ctx.beginPath();
        ctx.roundRect(-cw / 2 + 2.8, -ch / 2 + 3.8, cw, ch, 5);
        ctx.fill();

        // 3D Cardstock Lip
        ctx.fillStyle = isDark ? '#120D09' : '#5A412A';
        ctx.beginPath();
        ctx.roundRect(-cw / 2, -ch / 2 + 2.0, cw, ch, 5);
        ctx.fill();

        // Warm Vellum Specimen Card
        ctx.fillStyle = isDark ? '#2B221A' : '#EFE0C4';
        ctx.strokeStyle = isDark ? '#634E3B' : '#4E3723';
        ctx.lineWidth = 1.4 / zoom;
        ctx.beginPath();
        ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 5);
        ctx.fill();
        ctx.stroke();

        // Inner double-ruled sepia border
        ctx.strokeStyle = isDark ? 'rgba(218, 175, 118, 0.28)' : 'rgba(92, 64, 38, 0.42)';
        ctx.lineWidth = 0.8 / zoom;
        ctx.strokeRect(-cw / 2 + 4.5, -ch / 2 + 4.5, cw - 9, ch - 9);

        // Masking-tape strip across top
        ctx.fillStyle = isDark ? '#4A3B2C' : '#F6EBD2';
        ctx.strokeStyle = isDark ? '#786048' : '#7A5B3E';
        ctx.lineWidth = 0.9 / zoom;
        ctx.fillRect(-15, -ch / 2 - 3, 30, 8);
        ctx.strokeRect(-15, -ch / 2 - 3, 30, 8);

        // Curved botanical stem
        ctx.strokeStyle = isDark ? '#8AB892' : '#244A30';
        ctx.lineWidth = 2.0 / zoom;
        ctx.beginPath();
        ctx.moveTo(-4, ch / 2 - 11);
        ctx.quadraticCurveTo(-6, 0, 4, -ch / 2 + 16);
        ctx.stroke();

        // 6 Pressed Emerald/Sage Leaves with central veins
        const leaves = [
          { x: -4, y: 18, a: -0.75, s: 12, c: isDark ? '#386B48' : '#2E5E3E' },
          { x: -2, y: 10, a: 0.68, s: 12.5, c: isDark ? '#4A825B' : '#3E7550' },
          { x: -2, y: -1, a: -0.65, s: 11.5, c: isDark ? '#5C986E' : '#4D885F' },
          { x: 0, y: -9, a: 0.62, s: 11, c: isDark ? '#386B48' : '#295437' },
          { x: 2, y: -18, a: -0.55, s: 9.5, c: isDark ? '#68A67A' : '#5E986D' },
        ];
        for (let l = 0; l < leaves.length; l++) {
          const lf = leaves[l];
          ctx.save();
          ctx.translate(lf.x, lf.y);
          ctx.rotate(lf.a);
          ctx.fillStyle = lf.c;
          ctx.strokeStyle = isDark ? '#1A3322' : '#1B3824';
          ctx.lineWidth = 0.9 / zoom;
          ctx.beginPath();
          ctx.ellipse(lf.s * 0.55, 0, lf.s * 0.65, lf.s * 0.32, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Central vein
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(lf.s * 1.05, 0);
          ctx.stroke();
          ctx.restore();
        }

        // 3 Pressed Terracotta-Coral & Golden Wildflower Blossoms
        const blooms = [
          { x: 4, y: -25, r: 6.2, c: '#C84428', core: '#F4C44E' },
          { x: -10, y: -13, r: 4.8, c: '#DE643A', core: '#F5D062' },
          { x: 11, y: -12, r: 4.5, c: '#D88C28', core: '#2A1B10' },
        ];
        for (let b = 0; b < blooms.length; b++) {
          const bl = blooms[b];
          ctx.fillStyle = bl.c;
          ctx.strokeStyle = '#2B1B10';
          ctx.lineWidth = 0.9 / zoom;
          for (let p = 0; p < 5; p++) {
            const pa = (p * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(bl.x + Math.cos(pa) * (bl.r * 0.52), bl.y + Math.sin(pa) * (bl.r * 0.52), bl.r * 0.48, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.fillStyle = bl.core;
          ctx.beginPath();
          ctx.arc(bl.x, bl.y, bl.r * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
        // Crimson Wax Herbarium Museum Stamp in bottom-right corner of card
        ctx.fillStyle = '#B82D1E';
        ctx.strokeStyle = '#38120A';
        ctx.lineWidth = 1.0 / zoom;
        ctx.beginPath();
        ctx.arc(cw / 2 - 14, ch / 2 - 14, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#E8B858';
        ctx.beginPath();
        ctx.arc(cw / 2 - 14, ch / 2 - 14, 3.0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 1) {
        // VIGNETTE 1: Engraved Brass & Verdigris Nautical Compass Rose
        const rOuter = 38;
        const rMid = 27;
        // Verdigris lagoon wash disc + Warm Terracotta Degree Ring
        ctx.fillStyle = isDark ? 'rgba(54, 114, 102, 0.28)' : 'rgba(54, 128, 112, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#B83C20';
        ctx.lineWidth = 5.5 / zoom;
        ctx.beginPath();
        ctx.arc(0, 0, (rOuter + rMid) * 0.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = isDark ? '#C89852' : '#2E1E10';
        ctx.lineWidth = 1.4 / zoom;
        ctx.beginPath();
        ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
        ctx.arc(0, 0, rMid, 0, Math.PI * 2);
        ctx.stroke();

        // 16 degree ticks around ring
        ctx.lineWidth = 1.0 / zoom;
        ctx.beginPath();
        for (let t = 0; t < 16; t++) {
          const a = (t * Math.PI) / 8;
          const r0 = t % 2 === 0 ? rMid : rMid + 4;
          ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
          ctx.lineTo(Math.cos(a) * rOuter, Math.sin(a) * rOuter);
        }
        ctx.stroke();

        // 8-point Compass Star
        for (let p = 0; p < 8; p++) {
          const a = (p * Math.PI) / 4;
          const len = p % 2 === 0 ? rMid - 2 : rMid * 0.66;
          const w = p % 2 === 0 ? 5.2 : 3.6;
          ctx.save();
          ctx.rotate(a);
          // Left facet (terracotta / burnished gold)
          ctx.fillStyle = p === 0 ? '#C83E24' : p % 2 === 0 ? '#D48C32' : '#4E8275';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(w, w);
          ctx.lineTo(0, -len);
          ctx.closePath();
          ctx.fill();
          // Right facet (deep iron-gall walnut)
          ctx.fillStyle = isDark ? '#1A130D' : '#261910';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-w, w);
          ctx.lineTo(0, -len);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Center brass rivet
        ctx.fillStyle = '#E5A845';
        ctx.strokeStyle = '#261910';
        ctx.lineWidth = 1.1 / zoom;
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (kind === 2) {
        // VIGNETTE 2: Sculpted Crimson Wax Guild Seal & Emerald Silk Ribbons
        // Fluttering emerald & gold ribbons
        ctx.fillStyle = isDark ? 'rgba(0,0,0,0.48)' : 'rgba(28, 18, 10, 0.28)';
        ctx.beginPath();
        ctx.arc(2.5, 3.5, 25, 0, Math.PI * 2);
        ctx.fill();

        // Ribbon 1 (Botanical Emerald)
        ctx.fillStyle = '#285A3C';
        ctx.strokeStyle = '#163623';
        ctx.lineWidth = 1.1 / zoom;
        ctx.beginPath();
        ctx.moveTo(-6, 8);
        ctx.lineTo(-26, 38);
        ctx.lineTo(-16, 33);
        ctx.lineTo(-11, 41);
        ctx.lineTo(4, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Ribbon 2 (Burnished Gold-Ochre)
        ctx.fillStyle = '#D48E32';
        ctx.strokeStyle = '#6E4414';
        ctx.beginPath();
        ctx.moveTo(5, 8);
        ctx.lineTo(25, 36);
        ctx.lineTo(16, 32);
        ctx.lineTo(11, 40);
        ctx.lineTo(-3, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Outer Crimson Wax Ridge
        ctx.fillStyle = '#8E2418';
        ctx.beginPath();
        ctx.arc(0, 1.8, 24, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#B83826';
        ctx.strokeStyle = '#58140C';
        ctx.lineWidth = 1.4 / zoom;
        ctx.beginPath();
        ctx.arc(0, 0, 23.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner Recessed Wax Stamp
        ctx.fillStyle = '#9E2C1D';
        ctx.strokeStyle = '#E59A5C';
        ctx.lineWidth = 1.2 / zoom;
        ctx.beginPath();
        ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Embossed Gold Star Emblem
        ctx.fillStyle = '#F2C66D';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const r = i % 2 === 0 ? 10.5 : 4.5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        // VIGNETTE 3: Cartographic Topographic Island, Lagoon Wash & Pine Grove
        // Outer Verdigris Lagoon Wash
        ctx.fillStyle = isDark ? 'rgba(52, 118, 112, 0.24)' : 'rgba(66, 142, 132, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 40, 31, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isDark ? '#4E988E' : '#2E685E';
        ctx.lineWidth = 1.1 / zoom;
        ctx.stroke();

        // Mid Parchment Island Contour
        ctx.fillStyle = isDark ? '#2E251C' : '#E5D1AF';
        ctx.strokeStyle = isDark ? '#8C7052' : '#4A3420';
        ctx.lineWidth = 1.3 / zoom;
        ctx.beginPath();
        ctx.ellipse(-2, -1, 27, 20, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner Elevation Hill + Pine Trees + Terracotta Pennon Flag
        const trees = [
          { x: -11, y: 2, h: 15, c: '#234E34' },
          { x: -2, y: -3, h: 18, c: '#356B48' },
          { x: 8, y: 3, h: 14, c: '#2A5A3C' },
        ];
        for (let t = 0; t < trees.length; t++) {
          const tr = trees[t];
          ctx.fillStyle = tr.c;
          ctx.strokeStyle = '#163020';
          ctx.lineWidth = 0.9 / zoom;
          ctx.beginPath();
          ctx.moveTo(tr.x, tr.y - tr.h);
          ctx.lineTo(tr.x + 6.5, tr.y);
          ctx.lineTo(tr.x - 6.5, tr.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // Beacon Flagpole
        ctx.strokeStyle = '#24160E';
        ctx.lineWidth = 1.3 / zoom;
        ctx.beginPath();
        ctx.moveTo(11, 2);
        ctx.lineTo(11, -18);
        ctx.stroke();
        ctx.fillStyle = '#C84226';
        ctx.beginPath();
        ctx.moveTo(11, -18);
        ctx.lineTo(23, -14);
        ctx.lineTo(11, -10);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Renders the screen-space Carved Mahogany Study Desk Frame, Burnished Brass
 * Astrolabe Degree Rule, and Corner Vignette around the solving viewport.
 */
function drawCartographerDeskFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isDark: boolean
): void {
  const frameW = width >= 768 ? 18 : 8;
  ctx.save();

  // 1. Subtle warm mahogany corner vignette so the central tabletop pops
  const radGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.32,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  radGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  radGrad.addColorStop(0.72, isDark ? 'rgba(10, 7, 5, 0.18)' : 'rgba(52, 34, 18, 0.12)');
  radGrad.addColorStop(1, isDark ? 'rgba(6, 4, 3, 0.55)' : 'rgba(36, 22, 11, 0.42)');
  ctx.fillStyle = radGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Carved Mahogany Outer Wood Frame along all 4 viewport edges
  ctx.fillStyle = isDark ? '#140E09' : '#26180E';
  // Left & Right wooden rails
  ctx.fillRect(0, 0, frameW, height);
  ctx.fillRect(width - frameW, 0, frameW, height);
  // Top & Bottom wooden rails
  ctx.fillRect(0, 0, width, frameW * 0.65);
  ctx.fillRect(0, height - frameW * 0.65, width, frameW * 0.65);

  // 3. Alternating Cartographic Degree Neatline Strip & Burnished Brass Inner Rule
  const neatW = width >= 768 ? 4 : 2.5;
  const topH = frameW * 0.65;
  const segLen = 48;
  for (let x = frameW; x < width - frameW; x += segLen) {
    const isOdd = (((x - frameW) / segLen) | 0) % 2 === 1;
    ctx.fillStyle = isOdd
      ? (isDark ? '#3D2E1E' : '#EFE3CC')
      : (isDark ? '#140E09' : '#2E1D10');
    const w = Math.min(segLen, width - frameW - x);
    ctx.fillRect(x, topH, w, neatW);
  }
  for (let y = topH; y < height - topH; y += segLen) {
    const isOdd = (((y - topH) / segLen) | 0) % 2 === 1;
    ctx.fillStyle = isOdd
      ? (isDark ? '#3D2E1E' : '#EFE3CC')
      : (isDark ? '#140E09' : '#2E1D10');
    const h = Math.min(segLen, height - topH - y);
    ctx.fillRect(frameW, y, neatW, h);
    ctx.fillRect(width - frameW - neatW, y, neatW, h);
  }

  ctx.strokeStyle = isDark ? '#9E7338' : '#C88E3A';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(frameW, topH, width - frameW * 2, height - topH * 2);
  ctx.lineWidth = 1.0;
  ctx.strokeRect(frameW + neatW, topH + neatW, width - (frameW + neatW) * 2, height - (topH + neatW) * 2);

  // 4. Ornate Brass Astrolabe Corner Quadrants (top-left & top-right)
  if (width >= 600) {
    const cR = 26;
    const corners = [
      { cx: frameW + neatW, cy: topH + neatW, a0: 0, a1: Math.PI / 2 },
      { cx: width - frameW - neatW, cy: topH + neatW, a0: Math.PI / 2, a1: Math.PI },
    ];
    ctx.strokeStyle = isDark ? '#C89246' : '#8A561E';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, cR, c.a0, c.a1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, cR * 0.65, c.a0, c.a1);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = isDark ? 'rgba(218, 168, 92, 0.45)' : 'rgba(232, 182, 102, 0.65)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  const step = 32;
  for (let y = frameW + step; y < height - frameW; y += step) {
    const tickLen = ((y / step) | 0) % 2 === 0 ? 6 : 3.5;
    ctx.moveTo(frameW - tickLen, y);
    ctx.lineTo(frameW, y);
    ctx.moveTo(width - frameW, y);
    ctx.lineTo(width - frameW + tickLen, y);
  }
  for (let x = frameW + step; x < width - frameW; x += step) {
    const tickLen = ((x / step) | 0) % 2 === 0 ? 5 : 3;
    ctx.moveTo(x, topH - tickLen);
    ctx.lineTo(x, topH);
  }
  ctx.stroke();

  ctx.restore();
}

export interface ActiveFloatingEmoji {
  id: string;
  emoji: string;
  worldX: number;
  worldY: number;
  pixelOffsetY: number;
  startTime: number;
  durationMs: number;
}

export interface InkSettlingPulse {
  id: string;
  worldX: number;
  worldY: number;
  direction: 'H' | 'V';
  length: number;
  timestamp: number;
  durationMs: number;
}

// --- EXPORTED PURE CANVAS UTILITIES FOR RIGOROUS E2E VERIFICATION ---
export const MIN_ZOOM = 0.30;
export const MAX_ZOOM = 1.80;
export const LETTER_RETENTION_ZOOM_THRESHOLD = 0.28;
export const LETTER_RETENTION_MIN_ZOOM = LETTER_RETENTION_ZOOM_THRESHOLD;

export function clampZoom(zoom: number, minZoom: number = MIN_ZOOM, maxZoom: number = MAX_ZOOM): number {
  return Math.min(maxZoom, Math.max(minZoom, zoom));
}

export function shouldRetainSolvedLetters(zoom: number): boolean {
  return zoom >= LETTER_RETENTION_ZOOM_THRESHOLD;
}
export const isLetterRetained = shouldRetainSolvedLetters;

export interface FloatingEmojiPhysicsState {
  pixelOffsetY: number;
  alpha: number;
  sway: number;
  isExpired: boolean;
}
export type FloatingEmojiStepResult = FloatingEmojiPhysicsState;

export function calculateFloatingEmojiPhysics(
  dtSec: number,
  elapsedSec: number,
  currentOffsetY: number,
  zoom: number = 1.0,
  durationSec: number = 2.5,
  ascentSpeed: number = 40
): FloatingEmojiPhysicsState {
  const nextOffsetY = currentOffsetY + ascentSpeed * dtSec;
  const alpha = Math.max(0, Math.min(1, 1.0 - elapsedSec / durationSec));
  const sway = (Math.sin(elapsedSec * 4) * 6) / zoom;
  const isExpired = elapsedSec >= durationSec;
  return { pixelOffsetY: nextOffsetY, alpha, sway, isExpired };
}
export const calculateFloatingEmojiStep = calculateFloatingEmojiPhysics;

const BASE_CELL_SIZE = 48; // base cell size in px (fixed world unit)

export const InfiniteCanvas: React.FC<InfiniteCanvasProps> = ({
  engine,
  activeWord,
  onSelectWord,
  cameraRef,
  typedLetters,
  activeCellIndex,
  theme,
  suppressClickUntil,
  currentCampaignLevel = 1,
  insetsRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasBoundsRef = useRef<DOMRect | null>(null);
  const hudCoordRef = useRef<HTMLSpanElement | null>(null);
  const hudZoomRef = useRef<HTMLSpanElement | null>(null);

  // CSS (layout) size of the canvas and the device pixel ratio of its backing store.
  // All camera / hit-test math uses CSS pixels; only the backing store is scaled by DPR.
  const cssSizeRef = useRef<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 375,
    h: typeof window !== 'undefined' ? window.innerHeight : 667,
  });
  const dprRef = useRef<number>(1);
  const insetsPropRef = useRef(insetsRef);
  insetsPropRef.current = insetsRef;

  // Dark mode: explicit `.dark` class or OS-level preference (Tailwind v4 default `dark:` variant)
  const isDarkRef = useRef<boolean>(false);

  // Camera state
  const camera = useRef<CameraState>({ x: 0, y: 0, zoom: 0.85 });
  const isDragging = useRef<boolean>(false);
  const dragStart = useRef<{ x: number; y: number; camX: number; camY: number }>({ x: 0, y: 0, camX: 0, camY: 0 });

  // Unified Pointer Tracking & Kinetic Inertia
  const pointersRef = useRef<Map<number, { x: number; y: number; time: number }>>(new Map());
  const velocityRef = useRef<{ vx: number; vy: number; lastTime: number; lastX: number; lastY: number }>({
    vx: 0,
    vy: 0,
    lastTime: 0,
    lastX: 0,
    lastY: 0,
  });
  const inertiaActiveRef = useRef<boolean>(false);
  const pinchInitialDistRef = useRef<number | null>(null);
  const pinchInitialZoomRef = useRef<number>(0.85);
  const pinchWorldAnchorRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Flight animation with parabolic arc-zoom
  const flightAnim = useRef<{
    startX: number;
    startY: number;
    startZoom: number;
    targetX: number;
    targetY: number;
    targetZoom: number;
    startTime: number;
    duration: number;
    onComplete?: () => void;
    isArc?: boolean;
    distance?: number;
  } | null>(null);

  // Dirty flag: triggers repaint on next RAF
  const isDirty = useRef<boolean>(true);

  // Pool of celebration fireworks bursts triggered directly
  const fireworksBurstsRef = useRef<Array<{ id: string; worldX: number; worldY: number; timestamp: number }>>([]);
  // Pool of capillary ink settling pulses on word solve (300-400ms decay)
  const inkPulsesRef = useRef<InkSettlingPulse[]>([]);
  // Pool of fog dissipation radial particles
  const fogParticlesRef = useRef<FogDissipationParticle[]>([]);
  // Numerals for cells where words start
  const startCellNumbersRef = useRef<Map<string, number>>(new Map());

  // Compute start cell numerals for all words
  useEffect(() => {
    const map = new Map<string, number>();
    const words = engine.getAllWords();
    const sorted = [...words].sort((a, b) => (a.startY === b.startY ? a.startX - b.startX : a.startY - b.startY));
    let curNum = 1;
    for (const w of sorted) {
      const key = `${w.startX},${w.startY}`;
      if (!map.has(key)) {
        map.set(key, curNum++);
      }
    }
    startCellNumbersRef.current = map;
    isDirty.current = true;
  }, [engine]);

  // Update HUD directly (0 React overhead)
  const updateHud = useCallback(() => {
    const cx = Number.isFinite(camera.current.x) ? Math.round(camera.current.x) : 0;
    const cy = Number.isFinite(camera.current.y) ? Math.round(camera.current.y) : 0;
    const cz = Number.isFinite(camera.current.zoom) ? Math.round(camera.current.zoom * 100) : 85;
    if (hudCoordRef.current) {
      hudCoordRef.current.textContent = `СЕКТОР [${cx}, ${cy}]`;
    }
    if (hudZoomRef.current) {
      hudZoomRef.current.textContent = `МАСШТАБ: ${cz}%`;
    }
  }, []);

  // Convert screen coordinates to world coordinates
  const screenToWorld = useCallback((screenX: number, screenY: number, width: number, height: number) => {
    const zoom = camera.current.zoom;
    const worldX = (screenX - width / 2) / (BASE_CELL_SIZE * zoom) + camera.current.x;
    const worldY = (screenY - height / 2) / (BASE_CELL_SIZE * zoom) + camera.current.y;
    return { x: worldX, y: worldY };
  }, []);

  // Expose camera methods via cameraRef
  useEffect(() => {
    cameraRef.current = {
      getCamera: () => ({ ...camera.current }),
      setCamera: (c: CameraState) => {
        camera.current = { ...c };
        isDirty.current = true;
      },
      requestRender: () => {
        isDirty.current = true;
      },
      spawnFloatingEmoji: () => {},
      triggerFireworks: (worldX: number, worldY: number) => {
        const nowPerf = performance.now();
        const cell = engine.getCell(worldX, worldY);
        let wordLen = 4;
        let wordDir: 'H' | 'V' = 'H';
        if (cell && cell.wordIds.length > 0) {
          const w = engine.getWord(cell.wordIds[0]);
          if (w) {
            wordLen = w.answer.length;
            wordDir = w.direction;
          }
        }
        inkPulsesRef.current.push({
          id: `ink_${Math.random().toString(36).slice(2, 8)}`,
          worldX: Number.isFinite(worldX) ? worldX : camera.current.x,
          worldY: Number.isFinite(worldY) ? worldY : camera.current.y,
          direction: wordDir,
          length: wordLen,
          timestamp: nowPerf,
          durationMs: 380, // 300-400ms capillary decay
        });

        while (fireworksBurstsRef.current.length >= 20) {
          fireworksBurstsRef.current.shift();
        }
        fireworksBurstsRef.current.push({
          id: `fw_${Math.random().toString(36).slice(2, 8)}`,
          worldX: Number.isFinite(worldX) ? worldX : camera.current.x,
          worldY: Number.isFinite(worldY) ? worldY : camera.current.y,
          timestamp: Date.now(),
        });
        isDirty.current = true;
      },
      triggerFogDissipation: (sectorOriginX: number, sectorOriginY: number) => {
        const newParticles = createFogDissipationParticles(sectorOriginX, sectorOriginY, 28, performance.now());
        fogParticlesRef.current.push(...newParticles);
        isDirty.current = true;
      },
      flyTo: (targetWorldX: number, targetWorldY: number, targetZoom = 1.05, duration?: number, onComplete?: () => void) => {
        if (duration !== undefined && duration <= 0) {
          camera.current.x = Number.isFinite(targetWorldX) ? targetWorldX : 0;
          camera.current.y = Number.isFinite(targetWorldY) ? targetWorldY : 0;
          camera.current.zoom = Number.isFinite(targetZoom) ? targetZoom : 1.05;
          flightAnim.current = null;
          updateHud();
          isDirty.current = true;
          if (onComplete) onComplete();
          return;
        }
        const dist = Math.hypot(targetWorldX - camera.current.x, targetWorldY - camera.current.y);
        const useArc = dist > 20;
        const animDuration = duration ?? (useArc ? Math.min(1400, Math.max(800, 750 + dist * 8)) : 750);
        flightAnim.current = {
          startX: Number.isFinite(camera.current.x) ? camera.current.x : 0,
          startY: Number.isFinite(camera.current.y) ? camera.current.y : 0,
          startZoom: Number.isFinite(camera.current.zoom) ? camera.current.zoom : 0.85,
          targetX: Number.isFinite(targetWorldX) ? targetWorldX : 0,
          targetY: Number.isFinite(targetWorldY) ? targetWorldY : 0,
          targetZoom: targetZoom,
          startTime: performance.now(),
          duration: Math.max(1, animDuration),
          onComplete,
          isArc: useArc,
          distance: dist,
        };
        isDirty.current = true;
      },
      flyToArc: (targetWorldX: number, targetWorldY: number, targetZoom = 1.05, duration?: number, onComplete?: () => void) => {
        if (duration !== undefined && duration <= 0) {
          camera.current.x = Number.isFinite(targetWorldX) ? targetWorldX : 0;
          camera.current.y = Number.isFinite(targetWorldY) ? targetWorldY : 0;
          camera.current.zoom = Number.isFinite(targetZoom) ? targetZoom : 1.05;
          flightAnim.current = null;
          updateHud();
          isDirty.current = true;
          if (onComplete) onComplete();
          return;
        }
        const dist = Math.hypot(targetWorldX - camera.current.x, targetWorldY - camera.current.y);
        const animDuration = duration ?? Math.min(1400, Math.max(800, 750 + dist * 8));
        flightAnim.current = {
          startX: Number.isFinite(camera.current.x) ? camera.current.x : 0,
          startY: Number.isFinite(camera.current.y) ? camera.current.y : 0,
          startZoom: Number.isFinite(camera.current.zoom) ? camera.current.zoom : 0.85,
          targetX: Number.isFinite(targetWorldX) ? targetWorldX : 0,
          targetY: Number.isFinite(targetWorldY) ? targetWorldY : 0,
          targetZoom: targetZoom,
          startTime: performance.now(),
          duration: Math.max(1, animDuration),
          onComplete,
          isArc: true,
          distance: dist,
        };
        isDirty.current = true;
      },
      flyToWordVisible: (word: CrosswordWord, targetZoom?: number, duration?: number, onComplete?: () => void) => {
        const isHorizontal = word.direction === 'H';
        const len = word.answer?.length || 1;
        const wordCellsW = isHorizontal ? len : 1;
        const wordCellsH = isHorizontal ? 1 : len;
        // Cells occupy [x, x + 1] in world-cell units, so the geometric center is start + size / 2
        const wordCenterCellX = word.startX + wordCellsW / 2;
        const wordCenterCellY = word.startY + wordCellsH / 2;

        const cssW = cssSizeRef.current.w || (typeof window !== 'undefined' ? window.innerWidth : 375);
        const cssH = cssSizeRef.current.h || (typeof window !== 'undefined' ? window.innerHeight : 667);

        // Visible region = [topInset, cssH - bottomInset], measured live by the parent when available.
        const measured = insetsPropRef.current?.current;
        const topInset = measured && Number.isFinite(measured.top) ? measured.top : DEFAULT_TOP_INSET;
        const bottomInset = measured && Number.isFinite(measured.bottom)
          ? measured.bottom
          : (cssW <= 768 ? DEFAULT_BOTTOM_INSET_MOBILE : DEFAULT_BOTTOM_INSET_DESKTOP);
        const visibleH = Math.max(120, cssH - topInset - bottomInset);

        // Fit the whole word horizontally (>= 24px side padding) and vertically (16px top/bottom).
        // Letters only render at zoom > 0.52, so never go below 0.55.
        const wordWpx = wordCellsW * BASE_CELL_SIZE;
        const wordHpx = wordCellsH * BASE_CELL_SIZE;
        const zoomX = (cssW - 48) / wordWpx;
        const zoomY = (visibleH - 32) / wordHpx;
        // `targetZoom` is accepted for API compatibility but intentionally ignored: the zoom is
        // derived purely from the fit so repeated fits of the same word never jitter.
        void targetZoom;
        const fitZoom = Math.min(1.10, Math.max(0.55, Math.min(zoomX, zoomY, 1.10)));
        const defaultZoom = Number.isFinite(fitZoom) ? fitZoom : 1.0;

        // Center the word inside the visible region (not the full canvas)
        const targetScreenY = topInset + visibleH / 2;
        const offsetCells = (targetScreenY - cssH / 2) / (BASE_CELL_SIZE * defaultZoom);

        const targetWorldX = wordCenterCellX;
        const targetWorldY = wordCenterCellY - offsetCells;

        if (duration !== undefined && duration <= 0) {
          camera.current.x = Number.isFinite(targetWorldX) ? targetWorldX : 0;
          camera.current.y = Number.isFinite(targetWorldY) ? targetWorldY : 0;
          camera.current.zoom = Number.isFinite(defaultZoom) ? defaultZoom : 1.05;
          flightAnim.current = null;
          updateHud();
          isDirty.current = true;
          if (onComplete) onComplete();
          return;
        }

        const dist = Math.hypot(targetWorldX - camera.current.x, targetWorldY - camera.current.y);
        const useArc = dist > 20;
        const animDuration = duration ?? (useArc ? Math.min(1200, Math.max(600, 500 + dist * 8)) : 450);

        flightAnim.current = {
          startX: Number.isFinite(camera.current.x) ? camera.current.x : 0,
          startY: Number.isFinite(camera.current.y) ? camera.current.y : 0,
          startZoom: Number.isFinite(camera.current.zoom) ? camera.current.zoom : 0.85,
          targetX: Number.isFinite(targetWorldX) ? targetWorldX : 0,
          targetY: Number.isFinite(targetWorldY) ? targetWorldY : 0,
          targetZoom: defaultZoom,
          startTime: performance.now(),
          duration: Math.max(1, animDuration),
          onComplete,
          isArc: useArc,
          distance: dist,
        };
        isDirty.current = true;
      },
    };
  }, [cameraRef]);

  // Size the canvas to its container (CSS px) with a devicePixelRatio-scaled backing store
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const container = containerRef.current || canvas.parentElement;

    const applySize = (cssW: number, cssH: number) => {
      const w = Math.max(1, Math.round(cssW));
      const h = Math.max(1, Math.round(cssH));
      const dpr = Math.min(2, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
      const backingW = Math.round(w * dpr);
      const backingH = Math.round(h * dpr);
      if (canvas.width !== backingW) canvas.width = backingW;
      if (canvas.height !== backingH) canvas.height = backingH;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      cssSizeRef.current = { w, h };
      dprRef.current = dpr;
      canvasBoundsRef.current = canvas.getBoundingClientRect();
      isDirty.current = true;
    };

    const measure = () => {
      const rect = container ? container.getBoundingClientRect() : null;
      const w = rect && rect.width > 0 ? rect.width : window.innerWidth;
      const h = rect && rect.height > 0 ? rect.height : window.innerHeight;
      applySize(w, h);
    };

    measure();

    let ro: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measure());
      ro.observe(container);
    }
    // DPR changes (browser zoom, moving between monitors) also fire window resize
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Track dark mode (class-based or OS preference) and repaint on change
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const update = () => {
      const next = document.documentElement.classList.contains('dark') || !!mq?.matches;
      if (next !== isDarkRef.current) {
        isDarkRef.current = next;
        isDirty.current = true;
      }
    };
    update();
    mq?.addEventListener?.('change', update);
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(update) : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      mq?.removeEventListener?.('change', update);
      mo?.disconnect();
    };
  }, []);
  // Stable theme reference for 120 FPS zero-DOM-read access
  const themeRef = useRef<ThemeDefinition>(theme || themeManager.getActiveTheme());
  useEffect(() => {
    themeRef.current = theme || themeManager.getActiveTheme();
    isDirty.current = true;
  }, [theme]);

  // Stable typedLetters & activeCellIndex refs to ensure drawScene always reads freshest values
  const typedLettersRef = useRef<Record<string, string> | undefined>(typedLetters);
  typedLettersRef.current = typedLetters;
  const activeCellIndexRef = useRef<number | undefined>(activeCellIndex);
  activeCellIndexRef.current = activeCellIndex;
  const paperPatternCacheRef = useRef<{ key: string; pattern: CanvasPattern | null }>({ key: '', pattern: null });

  // Trigger immediate render whenever activeWord, typedLetters, or activeCellIndex changes
  useEffect(() => {
    isDirty.current = true;
  }, [activeWord, typedLetters, activeCellIndex]);

  // --- HARDWARE-ACCELERATED DRAW SCENE ---
  const drawScene = useCallback((ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
    // Work in CSS pixels; the backing store is scaled by devicePixelRatio for crisp output.
    const dpr = dprRef.current || 1;
    const width = cssSizeRef.current.w || canvas.width / dpr;
    const height = cssSizeRef.current.h || canvas.height / dpr;
    const isDark = isDarkRef.current && !themeRef.current.fixedPalette;
    const baseTheme = themeRef.current;
    const currentTheme: ThemeDefinition = baseTheme.id === 'cozy' && isDark && !baseTheme.fixedPalette
      ? { ...baseTheme, canvas: { ...baseTheme.canvas, ...COZY_DARK_CANVAS } }
      : baseTheme;

    // Reset transform (DPR-scaled) and clear screen with cold-press cotton paper texture + golden-hour sunlight
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const isPaperTheme = currentTheme.id === 'cozy' || currentTheme.id === 'slavic';
    if (isPaperTheme) {
      const patternKey = `${currentTheme.id}_${isDark ? 'dark' : 'light'}_${currentTheme.canvas.background}`;
      if (paperPatternCacheRef.current.key !== patternKey) {
        paperPatternCacheRef.current = {
          key: patternKey,
          pattern: createColdPressPaperPattern(ctx, currentTheme.canvas.background, isDark),
        };
      }
      ctx.fillStyle = paperPatternCacheRef.current.pattern || currentTheme.canvas.background;
      ctx.fillRect(0, 0, width, height);

      // Warm golden-hour diagonal sunbeam wash + soft edge vignette
      const sunGrad = ctx.createLinearGradient(0, 0, width * 0.85, height);
      if (isDark) {
        sunGrad.addColorStop(0, 'rgba(212, 154, 89, 0.055)');
        sunGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
        sunGrad.addColorStop(1, 'rgba(8, 6, 4, 0.26)');
      } else {
        sunGrad.addColorStop(0, 'rgba(248, 224, 176, 0.24)');
        sunGrad.addColorStop(0.55, 'rgba(244, 237, 224, 0)');
        sunGrad.addColorStop(1, 'rgba(195, 170, 136, 0.15)');
      }
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = currentTheme.canvas.background;
      ctx.fillRect(0, 0, width, height);
    }

    const zoom = camera.current.zoom;
    const centerX = width / 2;
    const centerY = height / 2;

    // Apply GPU 2D Matrix Transform:
    // Transforms all drawing directly from world coords (pixels) to device pixels!
    ctx.setTransform(
      zoom * dpr,
      0,
      0,
      zoom * dpr,
      (centerX - camera.current.x * BASE_CELL_SIZE * zoom) * dpr,
      (centerY - camera.current.y * BASE_CELL_SIZE * zoom) * dpr
    );

    // Compute visible bounds in world cell units
    const viewHalfW = (centerX / zoom) / BASE_CELL_SIZE + 2;
    const viewHalfH = (centerY / zoom) / BASE_CELL_SIZE + 2;
    const minVisX = camera.current.x - viewHalfW;
    const maxVisX = camera.current.x + viewHalfW;
    const minVisY = camera.current.y - viewHalfH;
    const maxVisY = camera.current.y + viewHalfH;

    // Optional background grid lines/dots when zoomed in
    if (currentTheme.canvas.gridLines && zoom > 0.45) {
      ctx.strokeStyle = currentTheme.canvas.gridLines;
      ctx.lineWidth = 0.5 / zoom;
      const startGridX = Math.floor(minVisX);
      const endGridX = Math.ceil(maxVisX);
      const startGridY = Math.floor(minVisY);
      const endGridY = Math.ceil(maxVisY);

      ctx.beginPath();
      for (let gx = startGridX; gx <= endGridX; gx += 2) {
        ctx.moveTo(gx * BASE_CELL_SIZE, startGridY * BASE_CELL_SIZE);
        ctx.lineTo(gx * BASE_CELL_SIZE, endGridY * BASE_CELL_SIZE);
      }
      for (let gy = startGridY; gy <= endGridY; gy += 2) {
        ctx.moveTo(startGridX * BASE_CELL_SIZE, gy * BASE_CELL_SIZE);
        ctx.lineTo(endGridX * BASE_CELL_SIZE, gy * BASE_CELL_SIZE);
      }
      ctx.stroke();
    }

    // Botanical Herbarium & Cartographer's Desk Specimens in 3x3 Empty Clearings
    if (isPaperTheme) {
      drawBotanicalDioramaClearings(ctx, engine, minVisX, maxVisX, minVisY, maxVisY, zoom, isDark, currentTheme.canvas.biomeOrnament);
    }

    // Celestial Golden Glow behind Solved Campaign Sectors (level < currentCampaignLevel)
    if (currentCampaignLevel > 1) {
      const campaignLevels = engine.getCampaignLevels();
      for (const lvl of campaignLevels) {
        if (lvl < currentCampaignLevel) {
          const words = engine.getLevelWords(lvl);
          if (words.length === 0) continue;
          let lMinX = Infinity, lMaxX = -Infinity, lMinY = Infinity, lMaxY = -Infinity;
          for (const w of words) {
            const endX = w.startX + (w.direction === 'H' ? w.answer.length : 1);
            const endY = w.startY + (w.direction === 'V' ? w.answer.length : 1);
            if (w.startX < lMinX) lMinX = w.startX;
            if (endX > lMaxX) lMaxX = endX;
            if (w.startY < lMinY) lMinY = w.startY;
            if (endY > lMaxY) lMaxY = endY;
          }
          if (lMaxX >= minVisX && lMinX <= maxVisX && lMaxY >= minVisY && lMinY <= maxVisY) {
            const auraPad = 1.4;
            const ax = (lMinX - auraPad) * BASE_CELL_SIZE;
            const ay = (lMinY - auraPad) * BASE_CELL_SIZE;
            const aw = (lMaxX - lMinX + auraPad * 2) * BASE_CELL_SIZE;
            const ah = (lMaxY - lMinY + auraPad * 2) * BASE_CELL_SIZE;

            ctx.save();
            ctx.fillStyle = 'rgba(245, 158, 11, 0.08)'; // Golden ambient aura
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
            ctx.lineWidth = 1.5 / zoom;
            if (typeof ctx.roundRect === 'function') {
              ctx.beginPath();
              ctx.roundRect(ax, ay, aw, ah, 16 / zoom);
              ctx.fill();
              ctx.stroke();
            } else {
              ctx.fillRect(ax, ay, aw, ah);
              ctx.strokeRect(ax, ay, aw, ah);
            }
            ctx.restore();
          }
        }
      }
    }

    // Filter visible cells
    const cellsList = engine.cellsList;
    const visibleCells = [];
    for (let i = 0; i < cellsList.length; i++) {
      const c = cellsList[i];
      if (c.x >= minVisX && c.x <= maxVisX && c.y >= minVisY && c.y <= maxVisY) {
        visibleCells.push(c);
      }
    }

    const boxSize = BASE_CELL_SIZE - 2.5;
    const offset = 1.25;
    const cellRadius = 3.5 / zoom;

    // Current cursor cell (world cell coords) — filled + ringed after the cell passes
    let cursorCell: { x: number; y: number } | null = null;

    // 1. Pastel Watercolor Highlighter Word Capsule Embracing Selected Word
    if (activeWord) {
      const dx = activeWord.direction === 'H' ? 1 : 0;
      const dy = activeWord.direction === 'V' ? 1 : 0;
      const len = activeWord.answer.length;

      const pad = 2.5;
      const wx = activeWord.startX * BASE_CELL_SIZE + offset - pad;
      const wy = activeWord.startY * BASE_CELL_SIZE + offset - pad;
      const ww = (dx * (len - 1) + 1) * BASE_CELL_SIZE - 2.5 + pad * 2;
      const wh = (dy * (len - 1) + 1) * BASE_CELL_SIZE - 2.5 + pad * 2;
      const capsuleRadius = Math.max(6, 8 / zoom);

      ctx.save();
      // Soft amber wash + subtle perimeter (theme-driven; legacy terracotta fallback)
      ctx.fillStyle = currentTheme.canvas.activeWordBeamFill
        || (isDark ? 'rgba(226, 160, 83, 0.20)' : 'rgba(212, 163, 89, 0.22)');
      const beamStroke = currentTheme.canvas.activeWordBeamStroke;
      const strokeIsSolidHex = !!beamStroke && beamStroke.startsWith('#');
      ctx.strokeStyle = beamStroke || (isDark ? 'rgba(226, 160, 83, 0.45)' : 'rgba(184, 135, 72, 0.55)');
      ctx.lineWidth = Math.max(1.2, 1.5 / zoom);

      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(wx, wy, ww, wh, capsuleRadius);
        ctx.fill();
        if (strokeIsSolidHex) ctx.globalAlpha = 0.45; // keep solid theme strokes subtle
        ctx.stroke();
      } else {
        ctx.fillRect(wx, wy, ww, wh);
        if (strokeIsSolidHex) ctx.globalAlpha = 0.45;
        ctx.strokeRect(wx, wy, ww, wh);
      }
      ctx.restore();

      const curCellIdx = activeCellIndexRef.current ?? activeCellIndex;
      if (curCellIdx !== undefined && curCellIdx >= 0 && curCellIdx < len) {
        cursorCell = { x: activeWord.startX + curCellIdx * dx, y: activeWord.startY + curCellIdx * dy };
      }
    }

    // Capillary Ink Settling Pulse on Word Solve (300-400ms duration)
    const nowPerf = performance.now();
    const inkPulses = inkPulsesRef.current;
    if (inkPulses && inkPulses.length > 0) {
      ctx.save();
      for (let i = 0; i < inkPulses.length; i++) {
        const pulse = inkPulses[i];
        const elapsed = nowPerf - pulse.timestamp;
        if (elapsed > pulse.durationMs) continue;

        const progress = Math.min(1, elapsed / pulse.durationMs);
        const easeExpand = 1 - Math.pow(1 - progress, 3);
        const opacityDecay = Math.max(0, 1 - progress);

        const dx = pulse.direction === 'H' ? 1 : 0;
        const dy = pulse.direction === 'V' ? 1 : 0;
        const len = pulse.length || 4;

        const pad = 2 + easeExpand * 6;
        const px = pulse.worldX * BASE_CELL_SIZE + offset - pad;
        const py = pulse.worldY * BASE_CELL_SIZE + offset - pad;
        const pw = (dx * (len - 1) + 1) * BASE_CELL_SIZE - 2.5 + pad * 2;
        const ph = (dy * (len - 1) + 1) * BASE_CELL_SIZE - 2.5 + pad * 2;
        const pr = Math.max(6, 8 / zoom);

        ctx.fillStyle = `rgba(74, 107, 83, ${(0.28 * opacityDecay).toFixed(3)})`;
        ctx.strokeStyle = `rgba(74, 107, 83, ${(0.45 * opacityDecay).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, 1.5 / zoom);

        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, pr);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(px, py, pw, ph);
          ctx.strokeRect(px, py, pw, ph);
        }
      }
      ctx.restore();
    }

    // 2. High LOD rendering (Batched Cells, Borders, Letters — zero per-cell draw call storm)
    if (zoom > 0.35) {
      const solvedBaseBg = currentTheme.canvas.cellSolvedBg || '#EAF1EB';
      const solvedActiveBg = currentTheme.canvas.cellSolvedActiveBg || solvedBaseBg;
      const unsolvedBaseBg = currentTheme.canvas.cellUnsolvedBg || (isDark ? '#25201C' : '#FFFFFF');
      const unsolvedActiveBg = currentTheme.canvas.cellUnsolvedActiveBg || (isDark ? '#2E2722' : '#FDF1ED');

      const defaultBorder = isDark ? '#3A322C' : '#E4DDD0';
      const solvedBaseBorder = currentTheme.canvas.cellSolvedBorder || '#4A6B53';
      const solvedActiveBorder = currentTheme.canvas.cellSolvedActiveBorder || solvedBaseBorder;
      const unsolvedBaseBorder = currentTheme.canvas.cellUnsolvedBorder || defaultBorder;
      const unsolvedActiveBorder = currentTheme.canvas.cellUnsolvedActiveBorder || (isDark ? '#E2A053' : '#BD6346');

      const hasRoundRect = typeof ctx.roundRect === 'function';
      const activeWordId = activeWord ? activeWord.id : null;
      const activeCells: typeof visibleCells = [];
      const isCozyStyle = currentTheme.id === 'cozy' || currentTheme.id === 'slavic';

      // Batch 0: Tactile 3D Tabletop Contact Shadow & Carved Wood Block Extrusion (STYLE_31_MINIATURE_TABLETOP_DIORAMA)
      if (hasRoundRect && isCozyStyle) {
        const shadowOffsetY = 4.2 / zoom;
        const shadowOffsetX = 1.0 / zoom;
        ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(28, 16, 8, 0.34)';
        ctx.beginPath();
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          ctx.roundRect(
            cell.x * BASE_CELL_SIZE + offset + shadowOffsetX,
            cell.y * BASE_CELL_SIZE + offset + shadowOffsetY,
            boxSize,
            boxSize,
            cellRadius
          );
        }
        ctx.fill();

        // 3D Carved Mahogany & Forest Wood Block Extrusion Lip
        const bevelOffsetY = 2.6 / zoom;
        ctx.fillStyle = currentTheme.canvas.tileBevel || (isDark ? '#0D0906' : '#382516');
        ctx.beginPath();
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (!cell.solved) {
            ctx.roundRect(
              cell.x * BASE_CELL_SIZE + offset,
              cell.y * BASE_CELL_SIZE + offset + bevelOffsetY,
              boxSize,
              boxSize,
              cellRadius
            );
          }
        }
        ctx.fill();

        ctx.fillStyle = currentTheme.canvas.tileBevelSolved || (isDark ? '#0E1F14' : '#183623');
        ctx.beginPath();
        let solvedBevelCount = 0;
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (cell.solved) {
            ctx.roundRect(
              cell.x * BASE_CELL_SIZE + offset,
              cell.y * BASE_CELL_SIZE + offset + bevelOffsetY,
              boxSize,
              boxSize,
              cellRadius
            );
            solvedBevelCount++;
          }
        }
        if (solvedBevelCount > 0) ctx.fill();
      }

      ctx.lineWidth = (isCozyStyle ? 1.55 : 1) / zoom;

      // Batch 1: All inactive unsolved cells (1 beginPath + 1 fill + 1 stroke)
      ctx.fillStyle = unsolvedBaseBg;
      ctx.strokeStyle = unsolvedBaseBorder;
      if (hasRoundRect) {
        ctx.beginPath();
        let count = 0;
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (activeWordId && cell.wordIds.includes(activeWordId)) {
            activeCells.push(cell);
            continue;
          }
          if (!cell.solved) {
            ctx.roundRect(cell.x * BASE_CELL_SIZE + offset, cell.y * BASE_CELL_SIZE + offset, boxSize, boxSize, cellRadius);
            count++;
          }
        }
        if (count > 0) {
          ctx.fill();
          ctx.stroke();
        }

        // Per-Tile Organic Pastel Warmth Variation (every 3rd tile gets a warm honey-ochre glaze)
        if (isCozyStyle && count > 0) {
          ctx.fillStyle = currentTheme.canvas.tileGlaze || (isDark ? 'rgba(255, 224, 180, 0.04)' : 'rgba(220, 188, 138, 0.38)');
          ctx.beginPath();
          let altCount = 0;
          for (let i = 0; i < visibleCells.length; i++) {
            const cell = visibleCells[i];
            if (!cell.solved && !(activeWordId && cell.wordIds.includes(activeWordId))) {
              if (((cell.x * 3 + cell.y * 5) & 3) === 0) {
                ctx.roundRect(cell.x * BASE_CELL_SIZE + offset + 0.5, cell.y * BASE_CELL_SIZE + offset + 0.5, boxSize - 1, boxSize - 1, cellRadius);
                altCount++;
              }
            }
          }
          if (altCount > 0) ctx.fill();
        }
      } else {
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (activeWordId && cell.wordIds.includes(activeWordId)) {
            activeCells.push(cell);
            continue;
          }
          if (!cell.solved) {
            const wx = cell.x * BASE_CELL_SIZE + offset;
            const wy = cell.y * BASE_CELL_SIZE + offset;
            ctx.fillRect(wx, wy, boxSize, boxSize);
            ctx.strokeRect(wx, wy, boxSize, boxSize);
          }
        }
      }

      // Batch 2: All inactive solved cells (1 beginPath + 1 fill + 1 stroke)
      ctx.fillStyle = solvedBaseBg;
      ctx.strokeStyle = solvedBaseBorder;
      if (hasRoundRect) {
        ctx.beginPath();
        let count = 0;
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (cell.solved && !(activeWordId && cell.wordIds.includes(activeWordId))) {
            ctx.roundRect(cell.x * BASE_CELL_SIZE + offset, cell.y * BASE_CELL_SIZE + offset, boxSize, boxSize, cellRadius);
            count++;
          }
        }
        if (count > 0) {
          ctx.fill();
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (cell.solved && !(activeWordId && cell.wordIds.includes(activeWordId))) {
            const wx = cell.x * BASE_CELL_SIZE + offset;
            const wy = cell.y * BASE_CELL_SIZE + offset;
            ctx.fillRect(wx, wy, boxSize, boxSize);
            ctx.strokeRect(wx, wy, boxSize, boxSize);
          }
        }
      }

      // Batch 3: Active word cells (typically 4-12 cells) + Cursor cell fill + Terracotta 3D Extrusion
      for (let i = 0; i < activeCells.length; i++) {
        const cell = activeCells[i];
        const wx = cell.x * BASE_CELL_SIZE + offset;
        const wy = cell.y * BASE_CELL_SIZE + offset;
        const isCursor = cursorCell && cursorCell.x === cell.x && cursorCell.y === cell.y;
        const cursorFill = isCursor ? CURSOR_CELL_FILL[currentTheme.id] : undefined;

        if (hasRoundRect && isCozyStyle) {
          ctx.fillStyle = cell.solved
            ? (currentTheme.canvas.tileBevelSolved || (isDark ? '#0D2618' : '#163D26'))
            : (isDark ? '#5C3812' : '#7A2C16');
          ctx.beginPath();
          ctx.roundRect(wx, wy + 2.6 / zoom, boxSize, boxSize, cellRadius);
          ctx.fill();
        }

        ctx.fillStyle = cursorFill
          ? (isDark ? cursorFill.dark : cursorFill.light)
          : (cell.solved ? solvedActiveBg : unsolvedActiveBg);
        ctx.strokeStyle = cell.solved ? solvedActiveBorder : unsolvedActiveBorder;

        if (hasRoundRect) {
          ctx.beginPath();
          ctx.roundRect(wx, wy, boxSize, boxSize, cellRadius);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(wx, wy, boxSize, boxSize);
          ctx.strokeRect(wx, wy, boxSize, boxSize);
        }
      }

      // Batch 4: Crisp Inner Filigree Bevel, Ivory Top Highlight & Four Brass Corner Rivets on Solved Tiles
      if (hasRoundRect && isCozyStyle && zoom > 0.55) {
        // Inner carved wood inset frame on every tile for rich tactile sharpness
        ctx.strokeStyle = isDark ? 'rgba(218, 186, 142, 0.14)' : 'rgba(74, 52, 34, 0.22)';
        ctx.lineWidth = 0.85 / zoom;
        ctx.beginPath();
        const insetPad = 2.8;
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          const wx = cell.x * BASE_CELL_SIZE + offset + insetPad;
          const wy = cell.y * BASE_CELL_SIZE + offset + insetPad;
          ctx.roundRect(wx, wy, boxSize - insetPad * 2, boxSize - insetPad * 2, Math.max(1.5, cellRadius - 1.2));
        }
        ctx.stroke();

        // Top bone-ivory specular edge line (clamped <= 240 RGB)
        ctx.strokeStyle = isDark ? 'rgba(240, 224, 198, 0.18)' : 'rgba(242, 234, 218, 0.82)';
        ctx.lineWidth = 1.1 / zoom;
        ctx.beginPath();
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          const wx = cell.x * BASE_CELL_SIZE + offset;
          const wy = cell.y * BASE_CELL_SIZE + offset;
          ctx.moveTo(wx + 4.5, wy + 1.3);
          ctx.lineTo(wx + boxSize - 4.5, wy + 1.3);
        }
        ctx.stroke();

        if (zoom > 0.62) {
          // 4 Burnished Brass Corner Rivets on Solved Tiles
          ctx.fillStyle = isDark ? '#D49A42' : '#B87B28';
          ctx.strokeStyle = isDark ? '#0E1C12' : '#1E3F2B';
          ctx.lineWidth = 0.7 / zoom;
          ctx.beginPath();
          let dotCount = 0;
          for (let i = 0; i < visibleCells.length; i++) {
            const cell = visibleCells[i];
            if (cell.solved) {
              const wx = cell.x * BASE_CELL_SIZE + offset;
              const wy = cell.y * BASE_CELL_SIZE + offset;
              const rOff = 4.2;
              const corners = [
                [wx + rOff, wy + rOff],
                [wx + boxSize - rOff, wy + rOff],
                [wx + rOff, wy + boxSize - rOff],
                [wx + boxSize - rOff, wy + boxSize - rOff],
              ];
              for (let cIdx = 0; cIdx < corners.length; cIdx++) {
                const [cx, cy] = corners[cIdx];
                ctx.moveTo(cx + 1.25, cy);
                ctx.arc(cx, cy, 1.25, 0, Math.PI * 2);
              }
              dotCount++;
            }
          }
          if (dotCount > 0) {
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      // Pass B2: Start-cell numerals with Illuminated Manuscript Terracotta Corner Rubric
      if (zoom > 0.62) {
        if (startCellNumbersRef.current.size === 0 && engine.words.size > 0) {
          const map = new Map<string, number>();
          const sorted = engine.getAllWords().sort((a, b) => (a.startY === b.startY ? a.startX - b.startX : a.startY - b.startY));
          let curNum = 1;
          for (let i = 0; i < sorted.length; i++) {
            const w = sorted[i];
            const key = `${w.startX},${w.startY}`;
            if (!map.has(key)) map.set(key, curNum++);
          }
          startCellNumbersRef.current = map;
        }
        const startCellNums = startCellNumbersRef.current;
        if (startCellNums.size > 0) {
          ctx.save();
          if (isCozyStyle) {
            ctx.fillStyle = isDark ? 'rgba(196, 72, 38, 0.78)' : 'rgba(200, 62, 28, 0.90)';
            ctx.beginPath();
            for (let i = 0; i < visibleCells.length; i++) {
              const cell = visibleCells[i];
              if (startCellNums.has(`${cell.x},${cell.y}`)) {
                const wx = cell.x * BASE_CELL_SIZE + offset + 1.0;
                const wy = cell.y * BASE_CELL_SIZE + offset + 1.0;
                ctx.moveTo(wx, wy);
                ctx.lineTo(wx + 21.5, wy);
                ctx.lineTo(wx, wy + 21.5);
                ctx.closePath();
              }
            }
            ctx.fill();
          }

          ctx.font = `800 ${Math.max(7.5, Math.min(10.0, 8.2 / zoom))}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isCozyStyle ? '#F4ECDC' : (isDark ? '#E8C594' : '#3E2414');
          for (let i = 0; i < visibleCells.length; i++) {
            const cell = visibleCells[i];
            const num = startCellNums.get(`${cell.x},${cell.y}`);
            if (num !== undefined) {
              ctx.fillText(String(num), cell.x * BASE_CELL_SIZE + offset + 2.2, cell.y * BASE_CELL_SIZE + offset + 1.6);
            }
          }
          ctx.restore();
        }
      }

      // Pass B2: Cursor cell focus ring (2.5px screen width, amber for cozy)
      if (cursorCell) {
        const acWx = cursorCell.x * BASE_CELL_SIZE + offset;
        const acWy = cursorCell.y * BASE_CELL_SIZE + offset;
        ctx.save();
        ctx.strokeStyle = currentTheme.canvas.cellIntersectionGlow || (isDark ? '#E2A053' : '#B07A2E');
        ctx.lineWidth = 2.5 / zoom;
        const ringRadius = 4 / zoom;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(acWx, acWy, boxSize, boxSize, ringRadius);
          ctx.stroke();
        } else {
          ctx.strokeRect(acWx, acWy, boxSize, boxSize);
        }
        ctx.restore();
      }

      // Pass C: Letters (Solved & In-Progress Typed Letters in rich walnut ink)
      if (zoom > 0.52) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 1. Solved letters in rich walnut ink (#2D2620 light / #F2ECE4 dark)
        ctx.fillStyle = currentTheme.canvas.cellLetterColor || (isDark ? '#F2ECE4' : '#2D2620');
        ctx.font = currentTheme.canvas.cellLetterFont || 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (cell.solved) {
            ctx.fillText(cell.char, cell.x * BASE_CELL_SIZE + BASE_CELL_SIZE / 2, cell.y * BASE_CELL_SIZE + BASE_CELL_SIZE / 2 + 1);
          }
        }

        // 2. In-progress typed letters from user solving state
        const curTyped = typedLettersRef.current ?? typedLetters;
        if (curTyped) {
          ctx.fillStyle = currentTheme.canvas.cellLetterColor || (isDark ? '#F2ECE4' : '#2D2620');
          ctx.font = currentTheme.canvas.cellLetterFont || 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
          for (let i = 0; i < visibleCells.length; i++) {
            const cell = visibleCells[i];
            if (!cell.solved) {
              const char = curTyped[`${cell.x},${cell.y}`];
              if (char) {
                ctx.fillText(char, cell.x * BASE_CELL_SIZE + BASE_CELL_SIZE / 2, cell.y * BASE_CELL_SIZE + BASE_CELL_SIZE / 2 + 1);
              }
            }
          }
        }
      } else if (shouldRetainSolvedLetters(zoom)) {
        // Solved level letter retention at distance: retain bold letters down to zoom >= 0.28!
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = currentTheme.canvas.cellLetterColor || (isDark ? '#F2ECE4' : '#2D2620');
        ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        const curTyped = typedLettersRef.current ?? typedLetters;
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (cell.solved) {
            ctx.fillText(cell.char, cell.x * BASE_CELL_SIZE + BASE_CELL_SIZE / 2, cell.y * BASE_CELL_SIZE + BASE_CELL_SIZE / 2 + 1);
          } else if (curTyped && curTyped[`${cell.x},${cell.y}`]) {
            ctx.fillText(curTyped[`${cell.x},${cell.y}`], cell.x * BASE_CELL_SIZE + BASE_CELL_SIZE / 2, cell.y * BASE_CELL_SIZE + BASE_CELL_SIZE / 2 + 1);
          }
        }
      }
    } else {
      // Low LOD (Galaxy Heatmap) with Solved Letter Retention
      for (let i = 0; i < visibleCells.length; i++) {
        const cell = visibleCells[i];
        ctx.fillStyle = cell.solved
          ? (currentTheme.canvas.heatmapSolved || currentTheme.canvas.cellSolvedBorder)
          : (currentTheme.canvas.heatmapUnsolved || currentTheme.canvas.cellUnsolvedBorder);
        ctx.fillRect(cell.x * BASE_CELL_SIZE, cell.y * BASE_CELL_SIZE, BASE_CELL_SIZE, BASE_CELL_SIZE);
      }

      // If zoom >= 0.28, retain bold letters for solved cells even in low-LOD view!
      if (shouldRetainSolvedLetters(zoom)) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = currentTheme.canvas.cellLetterColor || '#1C3B2B';
        ctx.font = 'bold 18px monospace';
        const curTyped = typedLettersRef.current ?? typedLetters;
        for (let i = 0; i < visibleCells.length; i++) {
          const cell = visibleCells[i];
          if (cell.solved) {
            ctx.fillText(cell.char, cell.x * BASE_CELL_SIZE + BASE_CELL_SIZE / 2, cell.y * BASE_CELL_SIZE + BASE_CELL_SIZE / 2 + 1);
          } else if (curTyped && curTyped[`${cell.x},${cell.y}`]) {
            ctx.fillText(curTyped[`${cell.x},${cell.y}`], cell.x * BASE_CELL_SIZE + BASE_CELL_SIZE / 2, cell.y * BASE_CELL_SIZE + BASE_CELL_SIZE / 2 + 1);
          }
        }
      }
    }

    const nowTime = Date.now();

    // Direct Fireworks Bursts (triggered via cameraRef.triggerFireworks)
    const directBursts = fireworksBurstsRef.current;
    if (directBursts && directBursts.length > 0) {
      const sparkColors = currentTheme.canvas.celebrationSparkColors || [
        '#fbbf24',
        '#34d399',
        '#38bdf8',
        '#c084fc',
        '#f43f5e',
      ];
      const NUM_PARTICLES = 16;
      for (let b = 0; b < directBursts.length; b++) {
        const burst = directBursts[b];
        const age = nowTime - burst.timestamp;
        if (age > 2000) continue;

        const tau = age / 2000;
        const px = (burst.worldX + 0.5) * BASE_CELL_SIZE;
        const py = (burst.worldY + 0.5) * BASE_CELL_SIZE;

        ctx.save();
        for (let s = 0; s < NUM_PARTICLES; s++) {
          const baseAngle = (s * Math.PI * 2) / NUM_PARTICLES;
          const jitter = Math.sin(s * 7.91 + burst.timestamp) * 0.12;
          const angle = baseAngle + jitter;
          const speed = 110 + ((s * 37) % 110);
          const dragProgress = tau * (1 - 0.35 * tau);
          const dist = speed * dragProgress;
          const sx = px + Math.cos(angle) * dist;
          const sy = py + Math.sin(angle) * dist + 45 * tau * tau;
          const alphaBase = Math.pow(1 - tau, 2);
          const sparkle = 0.75 + 0.25 * Math.sin(tau * 24 + s * 1.5);
          const pAlpha = Math.max(0, Math.min(1, alphaBase * sparkle));
          const pColor = sparkColors[s % sparkColors.length];

          ctx.fillStyle = pColor;
          ctx.globalAlpha = pAlpha;

          if (s % 2 === 0) {
            const pRadius = Math.max(1, (4.5 - 3.2 * tau) / zoom);
            ctx.beginPath();
            ctx.arc(sx, sy, pRadius, 0, Math.PI * 2);
            ctx.fill();
          } else {
            const pSize = Math.max(1.2, (5.5 - 3.8 * tau) / zoom);
            const rot = tau * 8 + s;
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(rot);
            ctx.beginPath();
            ctx.moveTo(0, -pSize);
            ctx.lineTo(pSize * 0.4, 0);
            ctx.lineTo(0, pSize);
            ctx.lineTo(-pSize * 0.4, 0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }

    // 6. Sector Fog Dissipation 28-Particle Radial Burst
    const fogParticles = fogParticlesRef.current;
    if (fogParticles && fogParticles.length > 0) {
      const nowPerf = performance.now();
      ctx.save();
      for (let i = 0; i < fogParticles.length; i++) {
        const p = fogParticles[i];
        const elapsed = nowPerf - p.startTime;
        if (elapsed >= p.durationMs) continue;
        const tau = elapsed / p.durationMs; // 0 to 1
        const alpha = Math.max(0, Math.min(1, Math.pow(1 - tau, 2))); // quadratic decay over 1.6s

        const dist = (p.speed * (elapsed / 1000)) * (1 - 0.25 * tau);
        const px = (p.originX + 0.5) * BASE_CELL_SIZE;
        const py = (p.originY + 0.5) * BASE_CELL_SIZE;
        const sx = px + Math.cos(p.angle) * dist;
        const sy = py + Math.sin(p.angle) * dist;

        const pRadius = Math.max(1.2, (p.size * (1 - 0.35 * tau)) / zoom);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, pRadius, 0, Math.PI * 2);
        ctx.fill();

        // Starlight glow halo (clamped warm ivory)
        ctx.strokeStyle = '#F4ECDC';
        ctx.lineWidth = 1 / zoom;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Screen-space Cartographer's Mahogany Desk Frame & Brass Degree Rule
    if (isPaperTheme) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCartographerDeskFrame(ctx, width, height, isDark);
    }
  }, [engine, activeWord, typedLetters, activeCellIndex, currentCampaignLevel]);

  // Stable refs to eliminate animation loop teardown/rebuild
  const activeWordRef = useRef(activeWord);
  activeWordRef.current = activeWord;
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const drawSceneRef = useRef(drawScene);
  drawSceneRef.current = drawScene;

  // Main 60-120 FPS Framerate-Independent Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let animId: number;
    let lastFrameTime = performance.now();

    const render = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastFrameTime) / 1000);
      lastFrameTime = now;

      // Handle kinetic inertia momentum with friction decay 0.92^(dtSec * 60)
      if (inertiaActiveRef.current && !isDragging.current) {
        isDirty.current = true;
        const currentZoom = camera.current.zoom;
        const cellSize = BASE_CELL_SIZE * currentZoom;
        camera.current.x -= (velocityRef.current.vx * dtSec) / cellSize;
        camera.current.y -= (velocityRef.current.vy * dtSec) / cellSize;

        // Friction decay: 0.92^(dtSec * 60)
        velocityRef.current.vx = calculateKineticVelocityDecay(velocityRef.current.vx, dtSec);
        velocityRef.current.vy = calculateKineticVelocityDecay(velocityRef.current.vy, dtSec);

        // Soft boundary clamping & spring-back to prevent camera from drifting into infinite void
        const eng = engineRef.current;
        const bounds = eng.cellsList.length > 0
          ? { minX: eng.minX, maxX: eng.maxX, minY: eng.minY, maxY: eng.maxY }
          : computeWorldEnvelope(eng.words.values(), 15, 12);
        const minX = bounds.minX - 15;
        const maxX = bounds.maxX + 15;
        const minY = bounds.minY - 15;
        const maxY = bounds.maxY + 15;

        if (camera.current.x < minX) {
          camera.current.x += (minX - camera.current.x) * Math.min(1, dtSec * 10);
          velocityRef.current.vx = 0;
        } else if (camera.current.x > maxX) {
          camera.current.x += (maxX - camera.current.x) * Math.min(1, dtSec * 10);
          velocityRef.current.vx = 0;
        }

        if (camera.current.y < minY) {
          camera.current.y += (minY - camera.current.y) * Math.min(1, dtSec * 10);
          velocityRef.current.vy = 0;
        } else if (camera.current.y > maxY) {
          camera.current.y += (maxY - camera.current.y) * Math.min(1, dtSec * 10);
          velocityRef.current.vy = 0;
        }

        if (Math.hypot(velocityRef.current.vx, velocityRef.current.vy) < 5) {
          inertiaActiveRef.current = false;
          velocityRef.current.vx = 0;
          velocityRef.current.vy = 0;
        }
        updateHud();
      }

      // Handle camera flight animation if active
      if (flightAnim.current) {
        isDirty.current = true;
        const anim = flightAnim.current;
        if (!anim.duration || anim.duration <= 0) {
          camera.current.x = Number.isFinite(anim.targetX) ? anim.targetX : 0;
          camera.current.y = Number.isFinite(anim.targetY) ? anim.targetY : 0;
          camera.current.zoom = Number.isFinite(anim.targetZoom) ? anim.targetZoom : 0.85;
          flightAnim.current = null;
          updateHud();
          if (anim.onComplete) {
            anim.onComplete();
          }
        } else {
          const elapsed = now - anim.startTime;
          const progress = Math.min(1, Math.max(0, elapsed / anim.duration));

          // Smooth cubic ease
          const ease = progress < 0.5
            ? 4 * progress * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 3) / 2;

          camera.current.x = anim.startX + (anim.targetX - anim.startX) * ease;
          camera.current.y = anim.startY + (anim.targetY - anim.startY) * ease;

          if (anim.isArc) {
            camera.current.zoom = calculateArcZoom(progress, anim.startZoom, anim.targetZoom, anim.distance || 25);
          } else {
            camera.current.zoom = anim.startZoom + (anim.targetZoom - anim.startZoom) * ease;
          }

          if (progress >= 1) {
            camera.current.zoom = anim.targetZoom;
            flightAnim.current = null;
            updateHud();
            if (anim.onComplete) {
              anim.onComplete();
            }
          }
        }
      }

      if (!Number.isFinite(camera.current.x)) camera.current.x = 0;
      if (!Number.isFinite(camera.current.y)) camera.current.y = 0;
      if (!Number.isFinite(camera.current.zoom) || camera.current.zoom <= 0) camera.current.zoom = 0.85;

      // Update and prune direct fireworks celebration bursts
      if (fireworksBurstsRef.current.length > 0) {
        isDirty.current = true;
        const nowMs = Date.now();
        fireworksBurstsRef.current = fireworksBurstsRef.current.filter((b) => nowMs - b.timestamp < 2500);
      }

      // Update and prune capillary ink settling pulses
      if (inkPulsesRef.current.length > 0) {
        isDirty.current = true;
        const nowPerf = performance.now();
        inkPulsesRef.current = inkPulsesRef.current.filter((p) => nowPerf - p.timestamp < p.durationMs);
      }

      // Update and prune fog dissipation particles
      if (fogParticlesRef.current.length > 0) {
        isDirty.current = true;
        const nowPerf = performance.now();
        fogParticlesRef.current = fogParticlesRef.current.filter((p) => nowPerf - p.startTime < p.durationMs);
      }

      // Redraw if dirty, dragging, or inertia active
      if (isDirty.current || isDragging.current || inertiaActiveRef.current) {
        isDirty.current = false;
        drawSceneRef.current(ctx, canvas);
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [updateHud]);

  // --- NATIVE WHEEL LISTENER (ZOOM CLAMPED TO [0.30, 1.80]) ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const oldZoom = camera.current.zoom;
      const cellSizeOld = BASE_CELL_SIZE * oldZoom;
      // CSS-pixel size (the backing store is DPR-scaled, so canvas.width/height must not be used here)
      const cssW = rect.width || cssSizeRef.current.w;
      const cssH = rect.height || cssSizeRef.current.h;

      const worldX = (mouseX - cssW / 2) / cellSizeOld + camera.current.x;
      const worldY = (mouseY - cssH / 2) / cellSizeOld + camera.current.y;

      const zoomFactor = e.deltaY < 0 ? 1.12 : 0.88;
      // Clamps zoom to [0.30, 1.80]: Math.max(0.30, Math.min(1.80, oldZoom * zoomFactor))
      const newZoom = clampZoom(oldZoom * zoomFactor);
      camera.current.zoom = newZoom;

      const cellSizeNew = BASE_CELL_SIZE * newZoom;
      camera.current.x = worldX - (mouseX - cssW / 2) / cellSizeNew;
      camera.current.y = worldY - (mouseY - cssH / 2) / cellSizeNew;

      updateHud();
      isDirty.current = true;
    };

    canvas.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleNativeWheel);
  }, [updateHud]);

  // --- UNIFIED POINTER TRACKING (ZERO POINTER/TOUCH COLLISIONS) ---
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Halt active inertia immediately on new touch/pointer contact
    inertiaActiveRef.current = false;
    velocityRef.current.vx = 0;
    velocityRef.current.vy = 0;

    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}

    if (canvasRef.current) {
      canvasBoundsRef.current = canvasRef.current.getBoundingClientRect();
    }

    const now = performance.now();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, time: now });
    velocityRef.current.lastTime = now;
    velocityRef.current.lastX = e.clientX;
    velocityRef.current.lastY = e.clientY;

    if (pointersRef.current.size === 1) {
      isDragging.current = true;
      dragStart.current = {
        x: e.clientX,
        y: e.clientY,
        camX: camera.current.x,
        camY: camera.current.y,
      };
    } else if (pointersRef.current.size >= 2) {
      // Switch cleanly to two-finger pinch-to-zoom without drag interference
      isDragging.current = false;
      const pts = Array.from(pointersRef.current.values());
      const p1 = pts[0], p2 = pts[1];
      pinchInitialDistRef.current = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      pinchInitialZoomRef.current = camera.current.zoom;

      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const rect = canvasBoundsRef.current || canvasRef.current?.getBoundingClientRect();
      if (rect) {
        pinchWorldAnchorRef.current = screenToWorld(midX - rect.left, midY - rect.top, rect.width, rect.height);
      }
    }

    isDirty.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const now = performance.now();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, time: now });

    if (pointersRef.current.size === 1 && isDragging.current) {
      // Rolling velocity calculation with exponential smoothing
      const dt = (now - velocityRef.current.lastTime) / 1000;
      if (dt > 0.005) {
        const instVx = (e.clientX - velocityRef.current.lastX) / dt;
        const instVy = (e.clientY - velocityRef.current.lastY) / dt;
        velocityRef.current.vx = velocityRef.current.vx * 0.4 + instVx * 0.6;
        velocityRef.current.vy = velocityRef.current.vy * 0.4 + instVy * 0.6;
        velocityRef.current.lastTime = now;
        velocityRef.current.lastX = e.clientX;
        velocityRef.current.lastY = e.clientY;
      }

      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      const cellSize = BASE_CELL_SIZE * camera.current.zoom;

      const targetX = dragStart.current.camX - dx / cellSize;
      const targetY = dragStart.current.camY - dy / cellSize;

      // Soft boundary clamping during single finger drag (O(1) via precomputed engine bounds)
      const bounds = engine.cellsList.length > 0
        ? {
            minX: engine.minX,
            maxX: engine.maxX,
            minY: engine.minY,
            maxY: engine.maxY,
            width: Math.max(1, engine.maxX - engine.minX + 1),
            height: Math.max(1, engine.maxY - engine.minY + 1),
          }
        : computeWorldEnvelope(engine.words.values(), 20, 15);
      const clamped = clampCameraToBounds(targetX, targetY, bounds, 25);
      camera.current.x = clamped.x;
      camera.current.y = clamped.y;

      updateHud();
      isDirty.current = true;
    } else if (pointersRef.current.size >= 2 && pinchInitialDistRef.current && canvasRef.current) {
      // Smooth two-finger pinch-to-zoom anchored at midpoint
      const pts = Array.from(pointersRef.current.values());
      const p1 = pts[0], p2 = pts[1];
      const curDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const ratio = curDist / pinchInitialDistRef.current;
      // Clamps zoom to [0.30, 1.80]: Math.max(0.30, Math.min(1.80, pinchInitialZoomRef.current * ratio))
      const newZoom = clampZoom(pinchInitialZoomRef.current * ratio);
      camera.current.zoom = newZoom;

      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const rect = canvasBoundsRef.current || canvasRef.current.getBoundingClientRect();
      const cellSizeNew = BASE_CELL_SIZE * newZoom;
      const screenMidX = midX - rect.left;
      const screenMidY = midY - rect.top;

      camera.current.x = pinchWorldAnchorRef.current.x - (screenMidX - rect.width / 2) / cellSizeNew;
      camera.current.y = pinchWorldAnchorRef.current.y - (screenMidY - rect.height / 2) / cellSizeNew;

      const bounds = engine.cellsList.length > 0
        ? {
            minX: engine.minX,
            maxX: engine.maxX,
            minY: engine.minY,
            maxY: engine.maxY,
            width: Math.max(1, engine.maxX - engine.minX + 1),
            height: Math.max(1, engine.maxY - engine.minY + 1),
          }
        : computeWorldEnvelope(engine.words.values(), 20, 15);
      const clamped = clampCameraToBounds(camera.current.x, camera.current.y, bounds, 25);
      camera.current.x = clamped.x;
      camera.current.y = clamped.y;

      updateHud();
      isDirty.current = true;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}

    pointersRef.current.delete(e.pointerId);

    if (pointersRef.current.size === 0) {
      const wasMoving = Math.hypot(e.clientX - dragStart.current.x, e.clientY - dragStart.current.y) > 6;
      isDragging.current = false;
      pinchInitialDistRef.current = null;

      if (wasMoving) {
        // Engage kinetic momentum if released with speed
        const speed = Math.hypot(velocityRef.current.vx, velocityRef.current.vy);
        if (speed > 80) {
          const maxSpeed = 2500;
          if (speed > maxSpeed) {
            velocityRef.current.vx = (velocityRef.current.vx / speed) * maxSpeed;
            velocityRef.current.vy = (velocityRef.current.vy / speed) * maxSpeed;
          }
          inertiaActiveRef.current = true;
        }
      } else {
        // Tap/click on cell/word
        if (canvasRef.current && (!suppressClickUntil || Date.now() > suppressClickUntil)) {
          const rect = canvasRef.current.getBoundingClientRect();
          const clickX = e.clientX - rect.left;
          const clickY = e.clientY - rect.top;
          const world = screenToWorld(clickX, clickY, rect.width, rect.height);
          const gridX = Math.floor(world.x);
          const gridY = Math.floor(world.y);

          const cell = engine.getCell(gridX, gridY);
          if (cell && cell.wordIds.length > 0) {
            let selectedWordId = cell.wordIds[0];
            if (cell.wordIds.length > 1) {
              if (activeWord && cell.wordIds.includes(activeWord.id)) {
                // Current word is already one of the crossing words -> toggle to the other word!
                const otherWordId = cell.wordIds.find((id) => id !== activeWord.id);
                if (otherWordId) selectedWordId = otherWordId;
              } else {
                // Pick word matching active direction if possible
                const sameDirWord = cell.wordIds.find((id) => {
                  const w = engine.getWord(id);
                  return w && w.direction === (activeWord?.direction || 'H');
                });
                if (sameDirWord) selectedWordId = sameDirWord;
              }
            }
            const word = engine.getWord(selectedWordId);
            if (word) {
              const cellIdx = word.direction === 'H' ? (gridX - word.startX) : (gridY - word.startY);
              onSelectWord(word, cellIdx);
            }
          }
        }
      }
    } else if (pointersRef.current.size === 1) {
      // Smoothly transition remaining pointer to drag
      pinchInitialDistRef.current = null;
      const remaining = Array.from(pointersRef.current.values())[0];
      isDragging.current = true;
      dragStart.current = {
        x: remaining.x,
        y: remaining.y,
        camX: camera.current.x,
        camY: camera.current.y,
      };
      velocityRef.current.lastTime = performance.now();
      velocityRef.current.lastX = remaining.x;
      velocityRef.current.lastY = remaining.y;
      velocityRef.current.vx = 0;
      velocityRef.current.vy = 0;
    }

    isDirty.current = true;
  };

  return (
    <div ref={containerRef} className="relative w-full h-full select-none overflow-hidden touch-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="absolute top-0 left-0 w-full h-full cursor-grab active:cursor-grabbing block touch-none"
      />

      {/* Non-blocking layer for floating emoji reactions (pointer-events: none) */}
      <div
        className="absolute inset-0 pointer-events-none overflow-hidden"
        style={{ pointerEvents: 'none' }}
        aria-hidden="true"
      />

    </div>
  );
};

/**
 * BiomeFxLayer — lightweight 2D canvas overlay for biome-skinned crosswords.
 *  • Ambient particles (dust, petals, sand, fireflies, snow…) drifting softly over the board.
 *  • Edge vignette tinted with the biome color.
 *  • A signature burst when a word is solved (birds, mosaic wave, ink ensō, aurora, frost…).
 * Pointer-events: none — never interferes with solving. Honors prefers-reduced-motion.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { BiomeDef, AmbientParticle, SolveBurst } from '../world/biomes';

export interface BiomeFxHandle {
  burst: () => void;
}

interface Ambient {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  ph: number;
  c: string;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  ph: number;
  c: string;
  rot: number;
}

interface Burst {
  kind: SolveBurst;
  t: number;
  dur: number;
  cx: number;
  cy: number;
  bits: Bit[];
  seed: number;
}

const AMBIENT_COUNT = 28;

function ambientMotion(kind: AmbientParticle): { vx: number; vy: number; r: [number, number]; alpha: number; glow?: boolean } {
  switch (kind) {
    case 'dust': return { vx: 8, vy: -3, r: [1, 2.4], alpha: 0.45, glow: true };
    case 'petals': return { vx: 14, vy: 18, r: [2.5, 4.5], alpha: 0.55 };
    case 'sand': return { vx: 70, vy: 4, r: [0.8, 1.6], alpha: 0.4 };
    case 'pollen': return { vx: 6, vy: -6, r: [1.2, 2.2], alpha: 0.5, glow: true };
    case 'mist': return { vx: 9, vy: 0, r: [40, 80], alpha: 0.07 };
    case 'fireflies': return { vx: 3, vy: -2, r: [1.6, 2.8], alpha: 0.85, glow: true };
    case 'spray': return { vx: 18, vy: -10, r: [1, 2], alpha: 0.45 };
    case 'stars': return { vx: 0, vy: 0, r: [0.8, 1.8], alpha: 0.7, glow: true };
    case 'steam': return { vx: 4, vy: -14, r: [18, 34], alpha: 0.08 };
    case 'needles': return { vx: 10, vy: 22, r: [1, 1.8], alpha: 0.5 };
    case 'clouds': return { vx: 10, vy: 0, r: [50, 90], alpha: 0.08 };
    case 'snow': return { vx: 6, vy: 26, r: [1.4, 3], alpha: 0.75 };
  }
}

export const BiomeFxLayer = forwardRef<BiomeFxHandle, { biome: BiomeDef; bottomInset?: number }>(({ biome, bottomInset = 280 }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bursts = useRef<Burst[]>([]);
  const ambient = useRef<Ambient[]>([]);
  const insetRef = useRef(bottomInset);
  insetRef.current = bottomInset;
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useImperativeHandle(ref, () => ({
    burst: () => {
      const c = canvasRef.current;
      if (!c) return;
      const w = c.clientWidth;
      const h = c.clientHeight;
      const cy = Math.max(120, (h - insetRef.current) * 0.5 + 30);
      bursts.current.push(makeBurst(biome.skin.burst, w / 2, cy, w, h, biome.skin.fxColors, reduced));
    },
  }), [biome, reduced]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    const motion = ambientMotion(biome.skin.particle);
    const colors = biome.skin.fxColors;

    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      c.width = Math.floor(c.clientWidth * dpr);
      c.height = Math.floor(c.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);

    const W = () => c.clientWidth;
    const H = () => c.clientHeight;
    ambient.current = reduced
      ? []
      : Array.from({ length: AMBIENT_COUNT }, (_, i) => ({
          x: Math.random() * W(),
          y: Math.random() * H(),
          vx: motion.vx * (0.6 + Math.random() * 0.8),
          vy: motion.vy * (0.6 + Math.random() * 0.8),
          r: motion.r[0] + Math.random() * (motion.r[1] - motion.r[0]),
          ph: Math.random() * Math.PI * 2,
          c: colors[i % colors.length],
        }));

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = W();
      const h = H();
      ctx.clearRect(0, 0, w, h);

      // Ambient
      const t = now / 1000;
      for (const p of ambient.current) {
        p.x += (p.vx + Math.sin(t * 0.8 + p.ph) * 6) * dt;
        p.y += (p.vy + Math.cos(t * 0.6 + p.ph) * 4) * dt;
        if (p.x > w + 60) p.x = -50;
        if (p.x < -60) p.x = w + 50;
        if (p.y > h + 60) p.y = -50;
        if (p.y < -60) p.y = h + 50;
        let a = motion.alpha;
        if (biome.skin.particle === 'fireflies' || biome.skin.particle === 'stars') a *= 0.3 + 0.7 * Math.max(0, Math.sin(t * 2 + p.ph * 3));
        ctx.globalAlpha = a;
        if (motion.glow || p.r > 10) {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * (p.r > 10 ? 1 : 3));
          g.addColorStop(0, p.r > 10 ? '#FFFFFF' : p.c);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (p.r > 10 ? 1 : 3), 0, Math.PI * 2);
          ctx.fill();
        } else if (biome.skin.particle === 'petals' || biome.skin.particle === 'needles') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(t * 1.5 + p.ph);
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * (biome.skin.particle === 'needles' ? 0.25 : 0.55), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = biome.skin.particle === 'snow' ? '#FFFFFF' : p.c;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Bursts
      bursts.current = bursts.current.filter((b) => {
        b.t += dt;
        drawBurst(ctx, b, dt, w, h);
        return b.t < b.dur;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [biome, reduced]);

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[8]"
        style={{ background: `radial-gradient(ellipse 80% 70% at 50% 42%, rgba(0,0,0,0) 38%, ${biome.skin.vignette} 100%)` }}
      />
      <canvas ref={canvasRef} aria-hidden data-testid="biome-fx-layer" className="pointer-events-none absolute inset-0 z-[9] w-full h-full" />
    </>
  );
});
BiomeFxLayer.displayName = 'BiomeFxLayer';

// ---------------------------------------------------------------------------

function makeBurst(kind: SolveBurst, cx: number, cy: number, w: number, h: number, colors: string[], reduced: boolean): Burst {
  const bits: Bit[] = [];
  const pick = (i: number) => colors[i % colors.length];
  const R = Math.random;
  const n = reduced ? 6 : 1;
  const add = (b: Partial<Bit>) => bits.push({ x: cx, y: cy, vx: 0, vy: 0, r: 3, life: 0, max: 1.6, ph: R() * 6.28, c: pick(bits.length), rot: 0, ...b });
  switch (kind) {
    case 'birds':
      for (let i = 0; i < 9 / n; i++) add({ x: cx + (R() - 0.5) * 140, y: cy + 20 + R() * 30, vx: (R() < 0.5 ? -1 : 1) * (60 + R() * 80), vy: -(90 + R() * 70), r: 6 + R() * 5, max: 2.2, c: colors[0] });
      break;
    case 'mosaic':
      for (let i = 0; i < 60 / n; i++) {
        const a = (i / 60) * Math.PI * 2 * 3;
        const d = 10 + (i / 60) * 160;
        add({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.6, r: 5 + R() * 4, max: 1.4, ph: i / 60, rot: R() });
      }
      break;
    case 'sand':
      for (let i = 0; i < 90 / n; i++) add({ x: cx + (R() - 0.5) * 220, y: cy - 30 + (R() - 0.5) * 20, vx: 20 + R() * 40, vy: 20 + R() * 60, r: 1 + R() * 1.8, max: 1.8 });
      break;
    case 'silk':
      for (let i = 0; i < 2; i++) add({ ph: i * Math.PI, c: pick(i), max: 1.8 });
      break;
    case 'ink':
      add({ max: 1.6, c: colors[0], r: 70 });
      for (let i = 0; i < 12 / n; i++) add({ x: cx + (R() - 0.5) * 200, y: cy - 80 - R() * 40, vx: 10 + R() * 20, vy: 30 + R() * 30, r: 3 + R() * 2, max: 2, c: colors[2] ?? colors[0] });
      break;
    case 'butterflies':
      for (let i = 0; i < 7 / n; i++) add({ x: cx + (R() - 0.5) * 160, y: cy + R() * 30, vx: (R() - 0.5) * 80, vy: -(40 + R() * 50), r: 6 + R() * 4, max: 2.4, c: pick(i + 1) });
      break;
    case 'beam':
      add({ max: 1.3 });
      break;
    case 'dots':
      for (let ring = 0; ring < 4; ring++) {
        const count = 10 + ring * 7;
        for (let i = 0; i < count / n; i++) {
          const a = (i / count) * Math.PI * 2;
          add({ x: cx + Math.cos(a) * (24 + ring * 22), y: cy + Math.sin(a) * (24 + ring * 22) * 0.7, r: 3.4 - ring * 0.4, ph: ring * 0.12, c: pick(ring), max: 1.6 });
        }
      }
      break;
    case 'steam':
      for (let i = 0; i < 10 / n; i++) add({ x: cx + (R() - 0.5) * 120, y: cy, vx: (R() - 0.5) * 20, vy: -(50 + R() * 50), r: 14 + R() * 14, max: 1.8, c: '#FFFFFF' });
      break;
    case 'aurora':
      for (let i = 0; i < 3; i++) add({ ph: i * 1.3, c: pick(i), max: 2.2 });
      break;
    case 'condor':
      add({ x: -80, y: cy - 60, vx: (w + 160) / 2.2, vy: -10, r: 22, max: 2.2, c: colors[0] });
      break;
    case 'frost':
      add({ max: 1.8, r: 80, c: colors[1] ?? '#AEE6FF' });
      for (let i = 0; i < 24 / n; i++) add({ x: cx + (R() - 0.5) * 220, y: cy + (R() - 0.5) * 120, r: 1 + R() * 2, max: 1.6, ph: R(), c: '#FFFFFF' });
      break;
  }
  void h;
  return { kind, t: 0, dur: Math.max(...bits.map((b) => b.max), 1), cx, cy, bits, seed: R() };
}

function drawBurst(ctx: CanvasRenderingContext2D, b: Burst, dt: number, w: number, h: number) {
  const k = b.t / b.dur;
  const fadeOut = 1 - Math.max(0, (k - 0.6) / 0.4);
  for (const p of b.bits) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  ctx.save();
  switch (b.kind) {
    case 'birds':
      ctx.strokeStyle = b.bits[0]?.c ?? '#333';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      for (const p of b.bits) {
        const flap = Math.sin(p.life * 14 + p.ph) * 0.6;
        ctx.globalAlpha = fadeOut;
        ctx.beginPath();
        ctx.moveTo(p.x - p.r, p.y - p.r * flap);
        ctx.quadraticCurveTo(p.x - p.r * 0.4, p.y - p.r * 0.2, p.x, p.y);
        ctx.quadraticCurveTo(p.x + p.r * 0.4, p.y - p.r * 0.2, p.x + p.r, p.y - p.r * flap);
        ctx.stroke();
      }
      break;
    case 'mosaic':
      for (const p of b.bits) {
        const local = Math.max(0, Math.min(1, (b.t - p.ph * 0.5) / 0.5));
        const a = Math.sin(local * Math.PI) * 0.85;
        if (a <= 0) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = p.c;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r);
        ctx.restore();
      }
      break;
    case 'sand':
      for (const p of b.bits) {
        ctx.globalAlpha = fadeOut * 0.85;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'silk':
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (const p of b.bits) {
        ctx.globalAlpha = fadeOut * 0.7;
        ctx.strokeStyle = p.c;
        ctx.beginPath();
        const len = Math.min(1, k * 1.6);
        for (let i = 0; i <= 40 * len; i++) {
          const u = i / 40;
          const x = -40 + u * (w + 80);
          const y = b.cy + Math.sin(u * 7 + p.ph + b.t * 3) * 34 * (1 - u * 0.3) + (p.ph ? 14 : -14);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      break;
    case 'ink': {
      const ens = b.bits[0];
      const sweep = Math.min(1, b.t / 0.7) * Math.PI * 1.85;
      ctx.globalAlpha = fadeOut * 0.55;
      ctx.strokeStyle = ens.c;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        ctx.lineWidth = 9 - i * 3;
        ctx.beginPath();
        ctx.arc(b.cx + i, b.cy + i * 0.5, ens.r + i * 2, -Math.PI / 2, -Math.PI / 2 + sweep);
        ctx.stroke();
      }
      for (const p of b.bits.slice(1)) {
        ctx.globalAlpha = fadeOut * 0.8;
        ctx.fillStyle = p.c;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 2 + p.ph);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'butterflies':
      for (const p of b.bits) {
        p.vx += Math.sin(p.life * 3 + p.ph) * 40 * dt;
        const flap = Math.abs(Math.sin(p.life * 16 + p.ph));
        ctx.globalAlpha = fadeOut;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.ellipse(p.x - p.r * 0.5 * flap, p.y, p.r * flap * 0.7 + 0.5, p.r * 0.8, -0.4, 0, Math.PI * 2);
        ctx.ellipse(p.x + p.r * 0.5 * flap, p.y, p.r * flap * 0.7 + 0.5, p.r * 0.8, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'beam': {
      const ang = -0.9 + k * 1.8;
      const ox = w * 1.05;
      const oy = b.cy - 160;
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, w * 1.2);
      g.addColorStop(0, 'rgba(255, 244, 200, 0.55)');
      g.addColorStop(1, 'rgba(255, 244, 200, 0)');
      ctx.globalAlpha = Math.sin(k * Math.PI);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, w * 1.3, Math.PI + ang - 0.12, Math.PI + ang + 0.12);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'dots':
      for (const p of b.bits) {
        const local = Math.max(0, Math.min(1, (b.t - p.ph) / 0.35));
        ctx.globalAlpha = fadeOut * local;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * local, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'steam':
      for (const p of b.bits) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * (1 + p.life));
        g.addColorStop(0, 'rgba(255,255,255,0.5)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = fadeOut;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + p.life), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'aurora':
      for (const p of b.bits) {
        const g = ctx.createLinearGradient(0, 0, 0, h * 0.45);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, p.c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.28;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 0; i <= 24; i++) {
          const x = (i / 24) * w;
          const y = h * 0.12 + Math.sin(i * 0.5 + b.t * 1.6 + p.ph) * 26 + p.ph * 20;
          ctx.lineTo(x, y + 90);
        }
        for (let i = 24; i >= 0; i--) {
          const x = (i / 24) * w;
          const y = h * 0.12 + Math.sin(i * 0.5 + b.t * 1.6 + p.ph) * 26 + p.ph * 20;
          ctx.lineTo(x, y - 30);
        }
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'condor': {
      const p = b.bits[0];
      const glide = Math.sin(p.life * 2) * 0.15;
      ctx.globalAlpha = 0.18 * fadeOut;
      ctx.fillStyle = '#000';
      drawCondor(ctx, p.x + 30, p.y + 120, p.r * 1.1, glide);
      ctx.globalAlpha = 0.85 * fadeOut;
      ctx.fillStyle = p.c;
      drawCondor(ctx, p.x, p.y, p.r, glide);
      break;
    }
    case 'frost': {
      const root = b.bits[0];
      const grow = Math.min(1, b.t / 0.8);
      ctx.globalAlpha = fadeOut * 0.75;
      ctx.strokeStyle = root.c;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let arm = 0; arm < 6; arm++) {
        const a = (arm / 6) * Math.PI * 2;
        const L = root.r * grow;
        const ex = b.cx + Math.cos(a) * L;
        const ey = b.cy + Math.sin(a) * L;
        ctx.beginPath();
        ctx.moveTo(b.cx, b.cy);
        ctx.lineTo(ex, ey);
        for (let br = 1; br <= 3; br++) {
          const t = br / 4;
          const bx = b.cx + Math.cos(a) * L * t;
          const by = b.cy + Math.sin(a) * L * t;
          const bl = L * 0.28 * (1 - t * 0.5);
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a + 0.6) * bl, by + Math.sin(a + 0.6) * bl);
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(a - 0.6) * bl, by + Math.sin(a - 0.6) * bl);
        }
        ctx.stroke();
      }
      for (const p of b.bits.slice(1)) {
        ctx.globalAlpha = fadeOut * Math.max(0, Math.sin(b.t * 8 + p.ph * 6));
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

function drawCondor(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, glide: number) {
  ctx.beginPath();
  ctx.moveTo(x - s * 2.2, y - s * (0.2 + glide));
  ctx.quadraticCurveTo(x - s, y - s * 0.5, x - s * 0.2, y);
  ctx.lineTo(x + s * 0.5, y - s * 0.05);
  ctx.quadraticCurveTo(x + s, y - s * 0.5, x + s * 2.2, y - s * (0.2 + glide));
  ctx.quadraticCurveTo(x + s * 0.8, y + s * 0.2, x + s * 0.2, y + s * 0.25);
  ctx.lineTo(x - s * 0.2, y + s * 0.25);
  ctx.quadraticCurveTo(x - s * 0.8, y + s * 0.2, x - s * 2.2, y - s * (0.2 + glide));
  ctx.fill();
}

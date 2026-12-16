/**
 * tinyrjSurf.ts — Exact implementation of @xthomasms (tinyrj.com / Tweet 2116965502232748314)
 * subtle refracting coastline wave sets, peeling whitewater surf, wet-sand swash, and autonomous surfers.
 *
 * Reference architecture:
 *  • tinyrj.com/surf.js: SURF kinematics, wave(k) 8-wave set cycle (3 big + 5 small),
 *    two-stage shoaling speed pOf(k, t), localized hash peaks peakOf(bch, k, j), breakAt(bch, w, s).
 *  • tinyrj.com/life.js (lines 630–890):
 *    - Multi-row coastline ribbon mesh `ROWS = [-SURF.RUN, 0, 30, 70, 120, 180, 260, 360, 480, out]`
 *      where each outer row is smoothed over `w = Math.round(Math.max(0, d) / SURF.STEP)` points
 *      via prefix sums so offshore swells run straight and refract into the beach contour as they shoal.
 *    - 3-regime pixel-quantized GLSL shader (`surfProg`):
 *      1. Shoaling swell (`p > db`): lit crest (`LIT`), shaded trough face (`SHADE`), translucent turquoise back (`BACK`).
 *      2. Broken peeling bore (`0 <= p <= db`): tumbling whitewater (`FOAM`), pitching lip spray drops (`hash > 0.62`),
 *         and cellular foam lace left behind on the water.
 *      3. Beach swash (`p < 0`): scalloped run-up lip and darkened wet-sand glaze (`WET`) as the swash recedes.
 *    - Autonomous surfers (`stepSurfers`): waiting in the lineup, paddling for peak set waves, riding/carving
 *      ahead of the peeling whitewater pocket, kicking up pixel board spray, wiping out, and paddling back out.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD, PONDS, heightAt } from './terrain';
import { ensureNonIndexed } from './props';
import { type WorldEffect } from './effects';

// ---------------------------------------------------------------------------
// 1. Exact surf.js constants & kinematics
// ---------------------------------------------------------------------------

export const SURF = {
  T: 7,
  D0: 620,
  C: 17,
  P1: 300,
  C2: 8,
  LV: 420,
  SP: 900,
  STEP: 16,
  RUN: 30,
  MAX: 12,
} as const;

/** World units per tinyrj canvas pixel along/across the shore */
export const PX_TO_WORLD = 0.0112;

export const unit = (h: number): number => {
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export interface SurfWave {
  k: number;
  a: number;
  A: number;
  p?: number;
}

/** Wave k: how big (0-1) and how far past the drawn surf it breaks at its peaks (px); sets of 3 big, then 5 small */
export const wave = (k: number): SurfWave => {
  const m = ((k % 8) + 8) % 8;
  const a = m < 3 ? [1, 0.9, 0.8][m] : 0.35 + 0.15 * unit(Math.imul(k, 2654435761) >>> 0);
  return { k, a, A: m < 3 ? 80 + 50 * a : 20 };
};

/** How far out wave k is at time t (s, wall clock a day on), in tinyrj px */
export const pOf = (k: number, t: number): number => {
  const tau = t - k * SURF.T;
  const t1 = (SURF.D0 - SURF.P1) / SURF.C;
  return tau < t1 ? SURF.D0 - SURF.C * tau : SURF.P1 - SURF.C2 * (tau - t1);
};

export interface BeachRibbon {
  i: number;
  n: number;
  g: [number, number][];
  rows: [number, number, number, number][][];
  ROWS: number[];
  e: Float32Array;
  b: Float32Array;
  L: number;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  surfers: SurferAgent[];
}

export const onBeach = (bch: BeachRibbon, s: number, arr: Float32Array): number => {
  const x = Math.max(0, Math.min(bch.n - 1.001, s / SURF.STEP));
  const j = Math.floor(x);
  return arr[j] + (arr[j + 1] - arr[j]) * (x - j);
};

export const peakOf = (bch: BeachRibbon, k: number, j: number): [number, number] => {
  const seed = (Math.imul(j + 1024, 73856093) ^ Math.imul(k, 19349663) ^ Math.imul(bch.i, 83492791)) >>> 0;
  return [(j + 0.2 + 0.6 * unit(seed)) * SURF.SP, 0.55 + 0.45 * unit((seed ^ 2654435769) >>> 0)];
};

export const breakAt = (bch: BeachRibbon, w: SurfWave, s: number): number => {
  let most = 0;
  const j0 = Math.floor(s / SURF.SP);
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    const [at, f] = peakOf(bch, w.k, j);
    most = Math.max(most, w.A * f * Math.max(0, 1 - Math.abs(s - at) / SURF.LV));
  }
  return onBeach(bch, s, bch.b) + most;
};

export const surfClock = (): number => ((Date.now() / 1000) % 86400) + 86400;

// ---------------------------------------------------------------------------
// 2. Surfer state & spray particles (life.js lines 750–890)
// ---------------------------------------------------------------------------

export type SurferState = 'wait' | 'go' | 'paddle' | 'ride' | 'wipe' | 'back';

export interface SurferAgent {
  s: number;
  home: number;
  d: number;
  st: SurferState;
  col: number;
  bob: number;
  seen: number;
  w?: SurfWave | null;
  peak?: number;
  base?: number;
  size?: number;
  side?: number;
  catchD?: number;
  dir?: number;
  t0?: number;
  fo?: number;
  doom?: boolean;
  until?: number;
}

interface SprayDrop {
  bch: BeachRibbon;
  s: number;
  d: number;
  vs: number;
  vd: number;
  life: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Interpolate world (x, z, tx, tz) of (s, d) on a beach ribbon */
export function surfAt(bch: BeachRibbon, s: number, d: number): [number, number, number, number] {
  const x = Math.max(0, Math.min(bch.n - 1.001, s / SURF.STEP));
  const j = Math.floor(x);
  const f = x - j;
  const R = bch.ROWS;
  let r = 0;
  while (r < R.length - 2 && d > R[r + 1]) r++;
  const h = Math.max(0, Math.min(1, (d - R[r]) / (R[r + 1] - R[r])));
  const at = (q: number, k: number) => {
    const a = bch.rows[q][j];
    const c = bch.rows[q][j + 1];
    return a[k] + (c[k] - a[k]) * f;
  };
  const lerpVal = (k: number) => at(r, k) + (at(r + 1, k) - at(r, k)) * h;
  return [lerpVal(0), lerpVal(1), lerpVal(2), lerpVal(3)];
}

// ---------------------------------------------------------------------------
// 3. GLSL Shader — Exact port of @xthomasms surfProg (life.js lines 673–748)
// ---------------------------------------------------------------------------

const SURF_VERT = /* glsl */ `
  attribute vec2 aSD;
  attribute vec2 aEB;
  attribute vec2 aT;
  attribute float aF;

  varying vec2 vPos;
  varying vec2 vSD;
  varying vec2 vEB;
  varying vec2 vT;
  varying float vF;

  void main() {
    // Convert world XZ into tinyrj pixel space for exact wave grid math
    vPos = position.xz / ${PX_TO_WORLD.toFixed(6)};
    vSD = aSD;
    vEB = aEB;
    vT = aT;
    vF = aF;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SURF_FRAG = /* glsl */ `
  precision highp float;
  precision highp int;

  uniform vec4 uWave[${SURF.MAX}]; // each wave: px out (p), how big (a: 0-1), peak break (A), wave index (k)
  uniform int uN;
  uniform int uBeach;
  uniform float uTick;
  uniform float uAlpha;
  uniform float uPx;

  varying vec2 vPos;
  varying vec2 vSD;
  varying vec2 vEB;
  varying vec2 vT;
  varying float vF;

  uint mix32(uint x) {
    x = ((x >> 16u) ^ x) * 0x45d9f3bu;
    x = ((x >> 16u) ^ x) * 0x45d9f3bu;
    return (x >> 16u) ^ x;
  }

  float hash(vec3 p) {
    uvec3 q = uvec3(ivec3(floor(p)) + 32768);
    return float(mix32(q.x + mix32(q.y + mix32(q.z)))) / 4294967296.0;
  }

  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(vec3(i, 0.0)), hash(vec3(i + vec2(1.0, 0.0), 0.0)), u.x),
      mix(hash(vec3(i + vec2(0.0, 1.0), 0.0)), hash(vec3(i + vec2(1.0, 1.0), 0.0)), u.x),
      u.y
    );
  }

  float h01(uint x) {
    return float(mix32(x)) / 4294967296.0;
  }

  float vn(float x, float y, float seed) {
    return noise(vec2(x, y) + seed * vec2(57.0, 23.0));
  }

  // How much further out than the drawn surf the wave breaks here (wraps periodically around the 360° island loop)
  float peaks(float s, float A, float k) {
    int j0 = int(floor(s / ${SURF.SP.toFixed(1)}));
    float most = 0.0;
    for (int j = -1; j <= 1; j++) {
      int jjRaw = j0 + j;
      int jj = ((jjRaw % 24) + 24) % 24;
      uint seed = uint(jj + 1024) * 73856093u ^ uint(k) * 19349663u ^ uint(uBeach) * 83492791u;
      float at = (float(jjRaw) + 0.2 + 0.6 * h01(seed)) * ${SURF.SP.toFixed(1)};
      most = max(most, A * (0.55 + 0.45 * h01(seed ^ 2654435769u)) * max(0.0, 1.0 - abs(s - at) / ${SURF.LV.toFixed(1)}));
    }
    return most;
  }

  vec4 acc;
  void over(vec3 c, float a) {
    a = clamp(a, 0.0, 1.0);
    acc = vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a));
  }

  const vec3 LIT   = vec3(0.86, 0.96, 0.98);
  const vec3 BACK  = vec3(0.42, 0.82, 0.86);
  const vec3 SHADE = vec3(0.02, 0.11, 0.22);
  const vec3 FOAM  = vec3(0.97, 0.99, 1.00);
  const vec3 WET   = vec3(0.05, 0.06, 0.10);

  void main() {
    // Quantize onto the map's pixel grid: (s, d) at the middle of the canvas px this fragment lies in
    vec2 nrm = vec2(-vT.y, vT.x);
    vec2 mid = (floor(vPos / uPx) + 0.5) * uPx - vPos;
    float s = vSD.x + dot(mid, vT);
    float d = vSD.y + dot(mid, nrm);
    float row = floor(d / uPx) * uPx;

    acc = vec4(0.0);

    for (int i = 0; i < ${SURF.MAX}; i++) {
      if (i >= uN) break;
      float p = uWave[i].x;
      float a = uWave[i].y;
      float A = uWave[i].z;
      float k = uWave[i].w;
      float seed = mod(k, 64.0);

      if (p >= 0.0 && (d < p - 32.0 || d > p + 120.0)) continue;

      float db = vEB.y + peaks(s, A, k);

      if (p > db) {
        // 1. Unbroken shoaling swell: lit crest, shaded face ahead, translucent turquoise back
        float st = clamp(1.0 - (p - db) / 420.0, 0.0, 1.0) * (0.45 + 0.55 * a) * vF;
        if (st < 0.04) continue;
        float sw = clamp(1.0 - (p - ${(SURF.P1 - 120).toFixed(1)}) / 420.0, 0.0, 1.0) * (0.45 + 0.55 * a);
        float r = row - floor((p - floor(4.0 * sw + 0.5)) / uPx) * uPx;
        float top = max(sw > 0.5 ? 6.5 : 4.2, uPx * 2.0);
        float back = max(9.5 + floor(28.0 * sw + 0.5), uPx * 3.0);

        if (r <= 0.0 && r > -top) {
          if (vn(s / 9.0, -r * 0.4, seed + 3.0) > 0.22 - 0.3 * st) over(LIT, 0.58 + 0.42 * st);
        } else if (r <= -top && r > -top - max(5.5, uPx * 2.0)) {
          over(SHADE, 0.42 * st);
        } else if (r >= 0.5 && r <= back) {
          over(BACK, (0.28 + 0.48 * st) * (1.0 - r / (back + uPx)));
        } else if (r > back && r <= back + max(7.0, uPx * 2.0)) {
          over(SHADE, 0.18 * st);
        }
      } else if (p >= 0.0) {
        // 2. Broken wave: tumbling whitewater bore, pitching lip spray, and cellular foam lace trail
        float tb = (db - p) / ${SURF.C2.toFixed(1)};
        float fade = clamp(1.8 - tb / 14.0, 0.0, 1.0) * (0.45 + 0.55 * a) * vF;
        float th = max(floor((6.5 + min(14.0, tb * 16.0)) * (0.5 + 0.5 * a) + 0.5), uPx * 2.5);
        float r = row - floor(p / uPx) * uPx;

        if (r >= 0.0 && r < th) {
          if (vn(s / 4.5, row / 3.5, seed) > (r / th) * 0.64 - 0.08) over(FOAM, min(1.0, fade * 1.15));
        } else if (r < 0.0) {
          if (tb < 0.95 && A > 30.0 && -r < 18.0 * (0.95 - tb) && hash(vec3(floor(s * 0.5), floor(r * 0.5), uTick + seed)) > 0.58) {
            over(FOAM, 0.95 * vF);
          }
        } else {
          float trail = min(84.0, 14.0 + tb * 22.0) * a;
          float q = r - th;
          if (q < trail && abs(vn(s / 7.0, row / 4.0 + seed * 13.0, 9.0) - 0.5) < 0.115) {
            over(FOAM, 0.85 * fade * (1.0 - q / trail));
          }
        }
      } else {
        // 3. Up the sand and back: the scalloped swash edge & wet sand glaze left behind
        float ts = -p / ${SURF.C2.toFixed(1)};
        if (ts > 3.6) continue;
        float reach = (12.0 + 22.0 * a) * (0.8 + 0.4 * vn(s / 40.0, seed, 5.0)) * sin(3.14159 * pow(min(1.0, ts / 3.6), 0.7));
        float front = floor((vEB.x - reach) / uPx) * uPx;
        if (abs(row - front) < max(3.2, uPx * 1.6)) {
          over(FOAM, 0.95 * (1.0 - ts / 3.6) * vF);
        } else if (abs(row - (front + max(3.2, uPx * 1.6))) < max(2.8, uPx * 1.4) && ts < 1.8) {
          over(FOAM, 0.62 * vF);
        } else if (row > front && row <= vEB.x + 5.0) {
          over(WET, 0.28 * vF);
        }
      }
    }

    if (acc.a < 0.004) discard;
    // Un-premultiply for Three.js NormalBlending and output linear RGB to EffectComposer
    vec3 rgb = acc.rgb / max(acc.a, 0.0001);
    vec3 linRgb = pow(max(rgb, vec3(0.0)), vec3(2.2));
    gl_FragColor = vec4(linRgb, acc.a * uAlpha);
  }
`;

// ---------------------------------------------------------------------------
// 4. Coastline contour extraction & multi-row smoothed ribbon builder
// ---------------------------------------------------------------------------

/** Find exact shoreline radius where heightAt(x, z) == WORLD.SEA_LEVEL along angle theta */
function findShoreRadius(theta: number): number {
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  let lo = 29.0;
  let hi = 43.2;
  for (let iter = 0; iter < 16; iter++) {
    const mid = 0.5 * (lo + hi);
    const h = heightAt(cos * mid, sin * mid);
    if (h > WORLD.SEA_LEVEL) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

const CLOSED_LOOP_SEGS = 1350; // 1350 * 16 = 21600 px = 24 * SURF.SP exact periodic wrap!

/**
 * Trace ONE single seamless closed 360° coastal perimeter around the entire island
 * (clockwise in XZ so right-hand normal (-tz, tx) always points seaward), eliminating sector seams!
 */
function buildBeachDefinitions(): { e: Float32Array; b: Float32Array; f: Float32Array; g: [number, number][] }[] {
  const nSeg = CLOSED_LOOP_SEGS;
  const nVert = nSeg + 1; // index nSeg duplicates index 0 for exact periodic UV/attribute seam-free closure
  const g: [number, number][] = [];
  const e = new Float32Array(nVert);
  const b = new Float32Array(nVert);
  const f = new Float32Array(nVert);

  for (let j = 0; j < nSeg; j++) {
    // Clockwise angular sweep (theta decreasing so right-hand normal (-tz, tx) points seaward)
    const theta = (1 - j / nSeg) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const r = findShoreRadius(theta);
    const wx = cos * r;
    const wz = sin * r;
    g.push([wx / PX_TO_WORLD, wz / PX_TO_WORLD]);

    // Attenuate wide sandy surf into gentler rock-cove splash on steep coastal bluffs
    const innerH = heightAt(cos * (r - 2.6), sin * (r - 2.6)) - WORLD.SEA_LEVEL;
    const gentleBeach = 1 - Math.max(0, Math.min(1, (innerH - 0.65) / 0.85));
    e[j] = 0;
    b[j] = 28 + (24 + 18 * Math.sin(theta * 3 + 0.4) + 10 * Math.cos(theta * 7)) * (0.25 + 0.75 * gentleBeach);
    f[j] = 0.42 + 0.58 * gentleBeach;
  }

  g.push([g[0][0], g[0][1]]);
  e[nSeg] = e[0];
  b[nSeg] = b[0];
  f[nSeg] = f[0];

  return [{ e, b, f, g }];
}

// ---------------------------------------------------------------------------
// 4b. Inland Pond / Lagoon / Tarn Pixel-Quantized Wavelet & Shore-Lap Shader
// ---------------------------------------------------------------------------

const POND_LAP_VERT = /* glsl */ `
  varying vec2 vLocalXZ;
  varying vec2 vWorldPx;

  void main() {
    vLocalXZ = position.xz;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPx = wp.xz / ${PX_TO_WORLD.toFixed(6)};
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const POND_LAP_FRAG = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uRadius;
  uniform float uPx;
  uniform float uSeed;

  varying vec2 vLocalXZ;
  varying vec2 vWorldPx;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    // Quantize onto the @xthomasms pixel grid
    float qWorld = uPx * ${PX_TO_WORLD.toFixed(6)} * 3.2;
    vec2 qXZ = (floor(vLocalXZ / qWorld) + 0.5) * qWorld;
    float r = length(qXZ);
    float u = r / max(0.2, uRadius);
    if (u > 1.04) discard;

    float ang = atan(qXZ.y, qXZ.x);
    // 6-FPS stepped water clock (tinyrj WATER_FPS = 6)
    float tw = floor(uTime * 6.0) / 6.0;

    // Organic shoreline contour wobble
    float wobble = 0.035 * sin(ang * 5.0 + uSeed) + 0.02 * cos(ang * 9.0 - uSeed * 1.7);
    float uEff = u + wobble;

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    // 3 concentric wavelet rings traveling outward toward the pond bank
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float phase = fract(tw * 0.22 + fk * 0.333 + uSeed * 0.17);
      float ringU = 0.32 + phase * 0.64; // travels from 0.32 to 0.96
      float dist = abs(uEff - ringU);
      float fade = smoothstep(0.32, 0.52, ringU) * (1.0 - smoothstep(0.88, 0.98, ringU));
      // Broken pixel segments along the wavelet circumference
      float segHash = hash21(vec2(floor(ang * 7.0 + fk * 13.0), floor(tw * 2.0 + fk)));
      if (dist < 0.028 && segHash > 0.28) {
        col = vec3(0.86, 0.96, 0.98); // LIT crest
        alpha = max(alpha, 0.72 * fade);
      } else if (uEff < ringU && ringU - uEff < 0.065 && segHash > 0.22) {
        col = mix(col, vec3(0.42, 0.82, 0.86), 0.7); // BACK turquoise trough
        alpha = max(alpha, 0.38 * fade);
      }
    }

    // Shoreline whitewater lap & foam lace at uEff in [0.89..0.98]
    float lapReach = 0.93 + 0.03 * sin(tw * 2.4 + ang * 4.0 + uSeed);
    if (abs(uEff - lapReach) < 0.032) {
      float foamHash = hash21(floor(vWorldPx / (uPx * 2.0)) + vec2(uSeed, floor(tw * 3.0)));
      if (foamHash > 0.22) {
        col = vec3(0.97, 0.99, 1.00);
        alpha = max(alpha, 0.86);
      }
    } else if (uEff > lapReach && uEff <= 1.02) {
      // Darkened wet-bank swash glaze
      col = vec3(0.05, 0.08, 0.12);
      alpha = max(alpha, 0.24 * (1.0 - (uEff - lapReach) / 0.09));
    }

    // Stochastic 6-FPS pixel sun-glints in the pond interior
    if (uEff < 0.84) {
      vec2 cell = floor(vWorldPx / (uPx * 3.5));
      float glint = hash21(cell + vec2(tw * 11.3, uSeed * 7.1));
      if (glint > 0.986) {
        col = vec3(0.98, 1.0, 1.0);
        alpha = max(alpha, 0.88);
      }
    }

    if (alpha < 0.01) discard;
    vec3 linCol = pow(max(col, vec3(0.0)), vec3(2.2));
    gl_FragColor = vec4(linCol, alpha);
  }
`;

// ---------------------------------------------------------------------------
// 5. TinyRjSurfSystem — Main WorldEffect
// ---------------------------------------------------------------------------

export class TinyRjSurfSystem implements WorldEffect {
  object = new THREE.Group();
  private beaches: BeachRibbon[] = [];
  private pondMeshes: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private claimed = new Set<string>();
  private spray: SprayDrop[] = [];
  private surfAt0 = 0;

  // Instanced surfer meshes (board + surfer silhouette + dark pixel outline)
  private surferMesh!: THREE.InstancedMesh;
  private surferBoardMesh!: THREE.InstancedMesh;
  private maxSurfers = 64;

  // Dynamic spray droplet points
  private sprayPoints!: THREE.Points;
  private sprayGeo!: THREE.BufferGeometry;
  private sprayMat!: THREE.PointsMaterial;
  private maxSpray = 320;

  // Pixel quantization size (1.5 px default, adjustable from HUD)
  public pixelScale = 1.5;

  constructor() {
    const rawBeaches = buildBeachDefinitions();
    const out = SURF.D0 + 20;
    const ROWS = [-SURF.RUN, 0, 30, 70, 120, 180, 260, 360, 480, out];
    const m = ROWS.length;

    rawBeaches.forEach((b, i) => {
      const n = b.e.length;
      const nSeg = n - 1;
      const g = b.g;
      const L = nSeg * SURF.STEP;

      // Triple-replicated prefix sums for O(1) exact periodic smoothing around the closed island loop
      const g3 = [...g.slice(0, nSeg), ...g.slice(0, nSeg), ...g.slice(0, nSeg)];
      const sums: [number, number][] = [[0, 0]];
      for (const p of g3) {
        const last = sums[sums.length - 1];
        sums.push([last[0] + p[0], last[1] + p[1]]);
      }
      const smooth = (w: number): [number, number][] => {
        const k = w * 2 + 1;
        const pts: [number, number][] = [];
        for (let j = 0; j < nSeg; j++) {
          const jc = j + nSeg;
          pts.push([(sums[jc + w + 1][0] - sums[jc - w][0]) / k, (sums[jc + w + 1][1] - sums[jc - w][1]) / k]);
        }
        pts.push([pts[0][0], pts[0][1]]);
        return pts;
      };

      const rows: [number, number, number, number][][] = ROWS.map((d) => {
        const line = smooth(Math.round(Math.max(0, d) / SURF.STEP));
        const res = new Array<[number, number, number, number]>(n);
        for (let j = 0; j < nSeg; j++) {
          const p = line[j];
          const q0 = line[(j - 1 + nSeg) % nSeg];
          const q1 = line[(j + 1) % nSeg];
          const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
          const tx = (q1[0] - q0[0]) / l;
          const ty = (q1[1] - q0[1]) / l; // sea is on the line's right: (-ty, tx)
          res[j] = [p[0] - ty * d, p[1] + tx * d, tx, ty];
        }
        res[nSeg] = [...res[0]];
        return res;
      });

      const vertCount = n * m;
      const posArr = new Float32Array(vertCount * 3);
      const sdArr = new Float32Array(vertCount * 2);
      const ebArr = new Float32Array(vertCount * 2);
      const tArr = new Float32Array(vertCount * 2);
      const fArr = new Float32Array(vertCount);

      let vIdx = 0;
      for (let j = 0; j < n; j++) {
        const s = j * SURF.STEP;
        const fade = b.f[j];
        for (let r = 0; r < m; r++) {
          const d = ROWS[r];
          const [px, pz, tx, tz] = rows[r][j];
          const wx = px * PX_TO_WORLD;
          const wz = pz * PX_TO_WORLD;
          const wy =
            d < 0
              ? Math.max(WORLD.SEA_LEVEL + 0.052, heightAt(wx, wz) + 0.032)
              : WORLD.SEA_LEVEL + 0.048 + (1 - d / out) * 0.014;

          posArr[vIdx * 3] = wx;
          posArr[vIdx * 3 + 1] = wy;
          posArr[vIdx * 3 + 2] = wz;

          sdArr[vIdx * 2] = s;
          sdArr[vIdx * 2 + 1] = d;

          ebArr[vIdx * 2] = b.e[j];
          ebArr[vIdx * 2 + 1] = b.b[j];

          tArr[vIdx * 2] = tx;
          tArr[vIdx * 2 + 1] = tz;

          fArr[vIdx] = fade;
          vIdx++;
        }
      }

      const idx: number[] = [];
      for (let j = 0; j < nSeg; j++) {
        for (let r = 0; r < m - 1; r++) {
          const a = j * m + r;
          const c = a + m;
          idx.push(a, c, a + 1, a + 1, c, c + 1);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      geo.setAttribute('aSD', new THREE.BufferAttribute(sdArr, 2));
      geo.setAttribute('aEB', new THREE.BufferAttribute(ebArr, 2));
      geo.setAttribute('aT', new THREE.BufferAttribute(tArr, 2));
      geo.setAttribute('aF', new THREE.BufferAttribute(fArr, 1));
      geo.setIndex(idx);
      geo.computeBoundingSphere();

      const waveVecs: THREE.Vector4[] = [];
      for (let k = 0; k < SURF.MAX; k++) waveVecs.push(new THREE.Vector4());

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uWave: { value: waveVecs },
          uN: { value: 0 },
          uBeach: { value: i },
          uTick: { value: 0 },
          uAlpha: { value: 0.96 },
          uPx: { value: this.pixelScale },
        },
        vertexShader: SURF_VERT,
        fragmentShader: SURF_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 3.2;
      mesh.frustumCulled = false;
      this.object.add(mesh);

      const bch: BeachRibbon = {
        i,
        n,
        g,
        rows,
        ROWS,
        e: b.e,
        b: b.b,
        L,
        mesh,
        mat,
        surfers: [],
      };

      // Populate surfers around the closed shoreline perimeter (concentrated on sandy breaks)
      const surferCount = 24;
      for (let q = 0; q < surferCount; q++) {
        const home = (L * (q + 0.5)) / surferCount + rnd(-120, 120);
        const lineupD = onBeach(bch, home, bch.b) + 115;
        bch.surfers.push({
          s: home,
          home,
          d: lineupD,
          st: 'wait',
          col: (i + q) % 3,
          bob: rnd(0, 6.28),
          seen: -1,
        });
      }

      this.beaches.push(bch);
    });

    this.buildPondWaveRings();
    this.buildSurferMeshes();
    this.buildSprayPoints();
  }

  /** Build @xthomasms pixel-quantized shore-lap & wavelet rings on all inland ponds across all biomes */
  private buildPondWaveRings() {
    PONDS.forEach((p, idx) => {
      let level = p.level;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        level = Math.min(level, heightAt(p.x + Math.cos(a) * p.radius * 1.02, p.z + Math.sin(a) * p.radius * 1.02) - 0.06);
      }

      const geo = new THREE.CircleGeometry(p.radius * 1.04, 48);
      geo.rotateX(-Math.PI / 2);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uRadius: { value: p.radius },
          uPx: { value: this.pixelScale },
          uSeed: { value: idx * 3.7 + 1.1 },
        },
        vertexShader: POND_LAP_VERT,
        fragmentShader: POND_LAP_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.x, level + 0.022, p.z);
      mesh.renderOrder = 3.2;
      mesh.frustumCulled = false;
      this.object.add(mesh);
      this.pondMeshes.push({ mesh, mat });
    });
  }

  private buildSurferMeshes() {
    // Tapered shortboard geometry (pointed nose + squash tail + central skeg fin)
    const deckMid = ensureNonIndexed(new THREE.CylinderGeometry(0.062, 0.062, 0.24, 8));
    deckMid.rotateZ(Math.PI / 2);
    deckMid.scale(1, 0.24, 1);
    const nose = ensureNonIndexed(new THREE.ConeGeometry(0.062, 0.14, 8));
    nose.rotateZ(-Math.PI / 2);
    nose.scale(1, 0.22, 1);
    nose.translate(0.19, 0, 0);
    const tail = ensureNonIndexed(new THREE.ConeGeometry(0.056, 0.08, 8));
    tail.rotateZ(Math.PI / 2);
    tail.scale(1, 0.22, 1);
    tail.translate(-0.16, 0, 0);
    const boardGeo = mergeGeometries([deckMid, nose, tail], false)!;
    deckMid.dispose();
    nose.dispose();
    tail.dispose();
    boardGeo.computeVertexNormals();

    const boardMat = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.05,
    });
    this.surferBoardMesh = new THREE.InstancedMesh(boardGeo, boardMat, this.maxSurfers);
    this.surferBoardMesh.frustumCulled = false;
    this.surferBoardMesh.castShadow = true;
    this.surferBoardMesh.renderOrder = 4;

    // Sculpted surfer figure (wetsuit legs/torso + balance arms + head)
    const torso = ensureNonIndexed(new THREE.CylinderGeometry(0.036, 0.042, 0.13, 7));
    torso.translate(0, 0.085, 0);
    const head = ensureNonIndexed(new THREE.SphereGeometry(0.032, 7, 6));
    head.translate(0.01, 0.175, 0);
    const armL = ensureNonIndexed(new THREE.BoxGeometry(0.024, 0.022, 0.13));
    armL.rotateX(0.32);
    armL.translate(0.02, 0.13, 0.065);
    const armR = ensureNonIndexed(new THREE.BoxGeometry(0.024, 0.022, 0.13));
    armR.rotateX(-0.32);
    armR.translate(-0.02, 0.13, -0.065);
    const bodyGeo = mergeGeometries([torso, head, armL, armR], false)!;
    torso.dispose();
    head.dispose();
    armL.dispose();
    armR.dispose();
    bodyGeo.computeVertexNormals();

    const bodyMat = new THREE.MeshStandardMaterial({
      roughness: 0.6,
      metalness: 0.05,
    });
    this.surferMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, this.maxSurfers);
    this.surferMesh.frustumCulled = false;
    this.surferMesh.castShadow = true;
    this.surferMesh.renderOrder = 4;

    const boardColors = [new THREE.Color('#FAF6E8'), new THREE.Color('#FFD15C'), new THREE.Color('#64DFDF')];
    const suitColors = [new THREE.Color('#E84855'), new THREE.Color('#2563EB'), new THREE.Color('#10B981')];

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxSurfers; i++) {
      this.surferBoardMesh.setMatrixAt(i, zero);
      this.surferMesh.setMatrixAt(i, zero);
      this.surferBoardMesh.setColorAt(i, boardColors[i % 3]);
      this.surferMesh.setColorAt(i, suitColors[i % 3]);
    }
    this.surferBoardMesh.instanceMatrix.needsUpdate = true;
    this.surferMesh.instanceMatrix.needsUpdate = true;
    if (this.surferBoardMesh.instanceColor) this.surferBoardMesh.instanceColor.needsUpdate = true;
    if (this.surferMesh.instanceColor) this.surferMesh.instanceColor.needsUpdate = true;

    this.object.add(this.surferBoardMesh, this.surferMesh);
  }

  private buildSprayPoints() {
    this.sprayGeo = new THREE.BufferGeometry();
    this.sprayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxSpray * 3), 3));
    this.sprayMat = new THREE.PointsMaterial({
      color: '#F8FEFF',
      size: 0.12,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(this.sprayGeo, this.sprayMat);
    this.sprayPoints.frustumCulled = false;
    this.sprayPoints.renderOrder = 4.2;
    this.object.add(this.sprayPoints);
  }

  private lineup(bch: BeachRibbon, s: number): number {
    return onBeach(bch, s, bch.b) + 115;
  }

  /** Step surfers along a beach — exact port of @xthomasms stepSurfers (life.js lines 775–831) */
  private stepSurfers(bch: BeachRibbon, t: number, dt: number, big: SurfWave[]) {
    for (const f of bch.surfers) {
      const w = f.w;
      const p = w ? pOf(w.k, t) : 0;
      if (f.st === 'wait') {
        f.d += (this.lineup(bch, f.s) - f.d) * Math.min(1, dt);
        f.s += Math.max(-4 * dt, Math.min(4 * dt, f.home - f.s));
        for (const v of big) {
          const pv = pOf(v.k, t);
          if (v.k <= f.seen || pv > f.d + 160 || pv < f.d + 60) continue;
          f.seen = v.k;
          let peak = Infinity;
          let jj = 0;
          let size = 0;
          const jCenter = Math.floor(f.s / SURF.SP);
          for (let j = jCenter - 1; j <= jCenter + 1; j++) {
            const [at, fj] = peakOf(bch, v.k, j);
            if (Math.abs(at - f.s) < Math.abs(peak - f.s)) {
              peak = at;
              jj = j;
              size = v.A * fj;
            }
          }
          const key = `${bch.i}:${v.k}:${jj}`;
          if (Math.abs(peak - f.s) > (35 * (pv - f.d)) / SURF.C || this.claimed.has(key) || Math.random() > 0.68) continue;
          this.claimed.add(key);
          if (this.claimed.size > 400) this.claimed.clear();
          const base = onBeach(bch, peak, bch.b);
          f.st = 'go';
          f.w = v;
          f.peak = peak;
          f.base = base;
          f.size = size;
          f.side = Math.random() < 0.5 ? -1 : 1;
          f.catchD = base + size + 4;
          break;
        }
      } else if (f.st === 'go') {
        f.s += Math.max(-35 * dt, Math.min(35 * dt, (f.peak ?? f.s) + 14 * (f.side ?? 1) - f.s));
        f.d += Math.max(-12 * dt, Math.min(12 * dt, (f.catchD ?? f.d) - f.d));
        if (p - f.d < 30) f.st = 'paddle';
      } else if (f.st === 'paddle') {
        const peak = f.peak ?? f.s;
        const side = f.side ?? 1;
        const base = f.base ?? 50;
        const size = f.size ?? 80;
        f.s += Math.max(-35 * dt, Math.min(35 * dt, peak + 14 * side - f.s));
        f.d -= 2 * dt;
        if (p <= f.d + 2) {
          if (Math.abs(f.s - peak) > 60) {
            f.st = 'back';
          } else {
            const edge = peak + side * SURF.LV * Math.max(0, Math.min(1, 1 - (p - base) / size));
            f.s = edge + side * Math.max(14, (f.s - edge) * side);
            f.st = 'ride';
            f.dir = side;
            f.t0 = t;
            f.fo = 3;
            f.doom = Math.random() < 0.22;
          }
        }
      } else if (f.st === 'ride' && w) {
        const peak = f.peak ?? f.s;
        const dir = f.dir ?? 1;
        const base = f.base ?? 50;
        const size = f.size ?? 80;
        const r = t - (f.t0 ?? t);
        const edge = peak + dir * SURF.LV * Math.max(0, Math.min(1, 1 - (p - base) / size));
        const gap = (f.s - edge) * dir;
        f.fo = 3.5 + 3.4 * Math.sin(r * 2.4);
        const want = f.doom && r > 4 ? -10 : 22 + 8 * Math.sin(r * 1.1);
        f.s += dir * Math.max(0, (want - gap) * 3) * dt;
        f.d = p - f.fo;
        if (Math.random() < dt * 22 && this.spray.length < this.maxSpray) {
          this.spray.push({
            bch,
            s: f.s - dir * 6,
            d: f.d - 1,
            vs: -dir * (6 + 8 * Math.random()),
            vd: -4 - 6 * Math.random(),
            life: 0.4 + 0.3 * Math.random(),
          });
        }
        if (f.fo > 6.5 && gap < 30 && Math.random() < dt * 2.2) {
          for (let q = 0; q < 10 && this.spray.length < this.maxSpray; q++) {
            this.spray.push({
              bch,
              s: f.s - dir * 2,
              d: f.d - 4,
              vs: -dir * (10 + 28 * Math.random()),
              vd: -16 - 26 * Math.random(),
              life: 0.55 + 0.35 * Math.random(),
            });
          }
        }
        if (gap < -2) {
          f.st = 'wipe';
          f.until = t + 2.5;
        } else if (
          p < base + 4 ||
          (gap > 20 && p <= breakAt(bch, w, f.s + dir * 14)) ||
          gap > 150 ||
          f.s < 20 ||
          f.s > bch.L - 20
        ) {
          f.st = 'back';
        }
      } else if (f.st === 'wipe') {
        f.d = p + 3;
        if (t > (f.until ?? 0)) f.st = 'back';
      } else if (f.st === 'back') {
        f.d += 7 * dt;
        f.s += Math.max(-6 * dt, Math.min(6 * dt, f.home - f.s));
        if (f.d >= this.lineup(bch, f.s)) {
          f.st = 'wait';
          f.w = null;
        }
      }
    }
  }

  update(dt: number, _time: number) {
    const t = surfClock();
    const gone = t - (this.surfAt0 || t);
    if (gone > 3) {
      for (const bch of this.beaches) {
        for (const f of bch.surfers) {
          if (f.st !== 'wait') {
            f.st = 'back';
            f.w = null;
          }
        }
      }
    }

    // Active wave sets on the wall clock (life.js lines 838–840)
    const live: SurfWave[] = [];
    const nWave = Math.floor(t / SURF.T);
    for (let q = nWave - SURF.MAX + 1; q <= nWave; q++) {
      const p = pOf(q, t);
      if (p > -60 && p < SURF.D0) {
        live.push({ ...wave(q), p });
      }
    }
    const big = live.filter((w) => w.A > 30);

    if (gone > 0 && gone <= 3) {
      const steps = Math.max(1, Math.ceil(gone / 0.05));
      for (let q = 1; q <= steps; q++) {
        for (const bch of this.beaches) {
          this.stepSurfers(bch, this.surfAt0 + (gone * q) / steps, gone / steps, big);
        }
      }
    }
    this.surfAt0 = t;

    const stepDt = Math.min(dt, 0.1);
    for (const q of this.spray) {
      q.s += q.vs * stepDt;
      q.d += q.vd * stepDt;
      q.vd += 40 * stepDt;
      q.life -= stepDt;
    }
    for (let i = this.spray.length - 1; i >= 0; i--) {
      if (this.spray[i].life <= 0) this.spray.splice(i, 1);
    }

    // Update shader uniforms on each beach ribbon
    const tick = Math.floor(t * 8) % 4096;
    for (const bch of this.beaches) {
      const uWaveArr = bch.mat.uniforms.uWave.value as THREE.Vector4[];
      for (let i = 0; i < SURF.MAX; i++) {
        if (i < live.length) {
          const w = live[i];
          uWaveArr[i].set(w.p ?? 0, w.a, w.A, w.k);
        } else {
          uWaveArr[i].set(-999, 0, 0, 0);
        }
      }
      bch.mat.uniforms.uN.value = live.length;
      bch.mat.uniforms.uTick.value = tick;
      bch.mat.uniforms.uPx.value = this.pixelScale;
    }

    for (const pm of this.pondMeshes) {
      pm.mat.uniforms.uTime.value = t;
      pm.mat.uniforms.uPx.value = this.pixelScale;
    }

    // Update instanced surfer transforms
    const dummy = new THREE.Object3D();
    const bodyDummy = new THREE.Object3D();
    let idx = 0;
    for (const bch of this.beaches) {
      for (const f of bch.surfers) {
        if (idx >= this.maxSurfers) break;
        const dEff = f.st === 'wait' ? f.d + Math.round(Math.sin(t * 1.5 + f.bob) * 1.2) : f.d;
        const [px, pz, tx, tz] = surfAt(bch, f.s, dEff);
        const wx = px * PX_TO_WORLD;
        const wz = pz * PX_TO_WORLD;
        const wy = WORLD.SEA_LEVEL + (f.st === 'ride' ? 0.072 : 0.056);

        // Heading: riding along wave face, or facing seaward/shoreward
        let yaw = Math.atan2(-tz, tx);
        if (f.st === 'ride') {
          const dir = f.dir ?? 1;
          yaw = Math.atan2(tz * dir - tx * 0.35, tx * dir + tz * 0.35);
        } else if (f.st === 'paddle' || f.st === 'go') {
          yaw = Math.atan2(tx, -tz); // toward shore
        }

        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(0, yaw, f.st === 'ride' && (f.fo ?? 3) > 3.5 ? 0.28 : 0);
        dummy.scale.setScalar(f.st === 'wipe' ? 0.6 : 1.0);
        dummy.updateMatrix();
        this.surferBoardMesh.setMatrixAt(idx, dummy.matrix);

        bodyDummy.position.set(wx, wy + 0.015, wz);
        bodyDummy.rotation.set(0, yaw, 0);
        // Standing when riding, prone/sitting when paddling/waiting
        if (f.st === 'ride') {
          bodyDummy.scale.set(1.0, (f.fo ?? 3) > 3.5 ? 0.85 : 1.1, 1.0);
        } else if (f.st === 'wipe') {
          bodyDummy.scale.set(0.5, 0.3, 0.5);
        } else {
          bodyDummy.scale.set(0.85, 0.52, 0.85);
        }
        bodyDummy.updateMatrix();
        this.surferMesh.setMatrixAt(idx, bodyDummy.matrix);
        idx++;
      }
    }
    this.surferBoardMesh.instanceMatrix.needsUpdate = true;
    this.surferMesh.instanceMatrix.needsUpdate = true;

    // Update spray droplets
    const sprayPos = this.sprayGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.maxSpray; i++) {
      if (i < this.spray.length) {
        const d = this.spray[i];
        const [px, pz] = surfAt(d.bch, d.s, d.d);
        sprayPos.setXYZ(i, px * PX_TO_WORLD, WORLD.SEA_LEVEL + 0.065 + d.life * 0.14, pz * PX_TO_WORLD);
      } else {
        sprayPos.setXYZ(i, 0, -100, 0);
      }
    }
    sprayPos.needsUpdate = true;
  }

  dispose() {
    for (const bch of this.beaches) {
      bch.mesh.geometry.dispose();
      bch.mat.dispose();
    }
    for (const pm of this.pondMeshes) {
      pm.mesh.geometry.dispose();
      pm.mat.dispose();
    }
    this.surferBoardMesh.geometry.dispose();
    (this.surferBoardMesh.material as THREE.Material).dispose();
    this.surferMesh.geometry.dispose();
    (this.surferMesh.material as THREE.Material).dispose();
    this.sprayGeo.dispose();
    this.sprayMat.dispose();
  }
}

/**
 * Procedural diorama terrain: an island-mountain with a single spiral path that climbs
 * from the warm coast (s = 0) to the icy summit (s = 1). Biomes are laid out along the path
 * parameter `s`, with smooth ecotones between neighbours and between stacked path turns.
 *
 * Pure math only (no three.js) so it can be unit-tested and reused for prop scattering.
 */
import { BIOMES, BIOME_COUNT, type TerrainFeature } from './biomes';
import { Simplex2, smoothstep, lerp, clamp01 } from './noise';

export const WORLD = {
  /** Terrain disc radius (diorama edge) */
  R_TERRAIN: 46,
  SEA_LEVEL: 0.35,
  SEABED: -2.0,
  PATH_R0: 35,
  PATH_R1: 4.5,
  TURNS: 2.5,
  THETA0: Math.PI * 0.62,
  PATH_HALF_WIDTH: 0.62,
};

const K = WORLD.TURNS * Math.PI * 2;
const TURN_S = (Math.PI * 2) / K; // s distance between stacked turns

export const noise = new Simplex2(20261028);

export function pathRadius(s: number): number {
  return WORLD.PATH_R0 - (WORLD.PATH_R0 - WORLD.PATH_R1) * s;
}

/** θ decreases with s so that forward progress moves to screen-right when viewed from outside. */
export function pathTheta(s: number): number {
  return WORLD.THETA0 - s * K;
}

export function pathXZ(s: number): { x: number; z: number } {
  const r = pathRadius(s);
  const t = pathTheta(s);
  return { x: Math.cos(t) * r, z: Math.sin(t) * r };
}

/** Base stepped-isometric island mountain profile by radius (coastline at r~39.5m up to Antarctica summit at r=0). */
export function baseProfile(r: number): number {
  const t = Math.max(0, 1 - r / 38.6);
  const smoothRise = 0.92 + 9.6 * Math.pow(t, 1.32);
  const stepH = 1.15;
  const q = smoothRise / stepH;
  const fl = Math.floor(q);
  const terraced = (fl + smoothstep(0.62, 0.94, q - fl)) * stepH;
  const cone = lerp(smoothRise, terraced, 0.35);
  const coast = smoothstep(37.4, 42.6, r) * 3.3;
  return cone - coast;
}

export function pathHeight(s: number): number {
  const sc = Math.min(1, Math.max(0, s));
  return baseProfile(pathRadius(sc)) + 0.18;
}

export interface SpiralLocation {
  /** nearest path parameter (can be slightly outside [0,1]) */
  s1: number;
  /** signed radial distance to that path turn (+ = outward / downhill) */
  d1: number;
  s2: number;
  d2: number;
}

export function locateOnSpiral(x: number, z: number): SpiralLocation {
  const r = Math.sqrt(x * x + z * z);
  const theta = Math.atan2(z, x);
  let base = (WORLD.THETA0 - theta) / K;
  base = ((base % TURN_S) + TURN_S) % TURN_S;
  let s1 = 0;
  let d1 = Infinity;
  let s2 = 0;
  let d2 = Infinity;
  for (let n = -1; n <= 3; n++) {
    const s = base + n * TURN_S;
    if (s < -0.25 || s > 1.15) continue;
    const pr = pathRadius(s);
    if (pr < 0) continue;
    const d = r - pr;
    const ad = Math.abs(d);
    if (ad < Math.abs(d1)) {
      s2 = s1;
      d2 = d1;
      s1 = s;
      d1 = d;
    } else if (ad < Math.abs(d2)) {
      s2 = s;
      d2 = d;
    }
  }
  if (!isFinite(d2)) {
    s2 = s1;
    d2 = d1 + 99;
  }
  return { s1, d1, s2, d2 };
}

/** Accumulates biome weights for a path parameter into `out` (scaled by `scale`). */
function addBiomeWeightsForS(s: number, scale: number, out: Float32Array) {
  const f = clamp01(s) * BIOME_COUNT;
  const e = 0.22;
  const b = Math.round(f);
  if (b > 0 && b < BIOME_COUNT && Math.abs(f - b) < e) {
    const t = smoothstep(b - e, b + e, f);
    out[b - 1] += (1 - t) * scale;
    out[b] += t * scale;
  } else {
    const i = Math.min(BIOME_COUNT - 1, Math.max(0, Math.floor(f)));
    out[i] += scale;
  }
}

export interface Pond {
  x: number;
  z: number;
  radius: number;
  level: number;
  biome: number;
}

function pondAt(s: number, offset: number, radius: number, biome: number): Pond {
  const p = pathXZ(s);
  const r = pathRadius(s);
  const dirx = p.x / r;
  const dirz = p.z / r;
  const x = p.x + dirx * offset;
  const z = p.z + dirz * offset;
  const rr = Math.sqrt(x * x + z * z);
  return { x, z, radius, level: baseProfile(rr) - 0.15, biome };
}

/** Handcrafted water bodies across the diorama (watering hole, oasis, mirror lakes, billabong, mountain tarns). */
export const PONDS: Pond[] = [
  pondAt(0.05, -4.6, 2.2, 0),    // 0: Savanna watering hole (uphill side)
  pondAt(0.215, -4.4, 2.0, 2),   // 2: Sahara palm oasis
  pondAt(0.31, 3.8, 1.45, 3),    // 3: Silk Road turquoise steppe pool
  pondAt(0.395, -4.8, 2.4, 4),   // 4: Orient lotus pond
  pondAt(0.465, -3.15, 1.05, 5), // 5: Amazon plunge pool under the waterfall
  pondAt(0.555, 3.6, 1.5, 6),    // 6: Cape fynbos lagoon
  pondAt(0.612, 3.6, 1.4, 7),    // 7: Outback billabong
  pondAt(0.722, 3.6, 1.45, 8),   // 8: Pacific redwood mirror lake
  pondAt(0.79, 3.6, 1.8, 9),    // 9: Boreal fjord tarn
  pondAt(0.875, 3.4, 1.35, 10),  // 10: Andes high-altitude glacial laguna
];

/** A radial river: flows outward (downhill) across the path to the sea. */
export interface River {
  s: number;
  from: number;
  to: number;
  width: number;
  depth: number;
}

export const RIVERS: River[] = [{ s: 0.028, from: -7.2, to: 8.5, width: 0.62, depth: 0.6 }];

/** Raised rock shelf with a sharp front edge (waterfall cliff). */
export interface Cliff {
  s: number;
  /** Offset of the front edge (negative = uphill side) */
  edge: number;
  halfWidth: number;
  height: number;
  depth: number;
}

export const CLIFFS: Cliff[] = [{ s: 0.465, edge: -4.3, halfWidth: 2.4, height: 2.8, depth: 3.2 }];

/** World-space description of a river (for building its water ribbon). */
const endpointCache = new Map<River, { a: { x: number; z: number }; b: { x: number; z: number } }>();
export function riverEndpoints(rv: River) {
  let e = endpointCache.get(rv);
  if (!e) {
    e = { a: besidePath(rv.s, rv.from), b: besidePath(rv.s, rv.to) };
    endpointCache.set(rv, e);
  }
  return e;
}

function riverCarve(x: number, z: number, h: number, base: number): number {
  for (const rv of RIVERS) {
    const { a, b } = riverEndpoints(rv);
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let t = ((x - a.x) * abx + (z - a.z) * abz) / len2;
    if (t < -0.05 || t > 1.05) continue;
    t = Math.max(0, Math.min(1, t));
    // Gentle meander
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const len = Math.sqrt(len2);
    const nx = -abz / len;
    const nz = abx / len;
    const meander = Math.sin(t * 9.0) * 0.55 * Math.min(1, t * 4) * (1 - smoothstep(0.85, 1, t));
    const cx = px + nx * meander;
    const cz = pz + nz * meander;
    const d = Math.hypot(x - cx, z - cz);
    if (d > rv.width * 2.2) continue;
    const ramp = smoothstep(0, 0.12, t);
    const bed = Math.min(h, base) - rv.depth * ramp;
    h = Math.min(h, lerp(bed, h, smoothstep(rv.width * 0.55, rv.width * 1.9, d)));
  }
  return h;
}

/** Distance to the nearest river centre line (cached polyline). */
let riverPolyline: { x: number; z: number }[] | null = null;
export function riverDistance(x: number, z: number): number {
  if (!riverPolyline) {
    riverPolyline = [];
    for (const rv of RIVERS) for (let i = 0; i <= 60; i++) riverPolyline.push(riverSample(rv, i / 60));
  }
  let best = Infinity;
  for (const p of riverPolyline) {
    const dx = x - p.x;
    const dz = z - p.z;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

export function riverSample(rv: River, t: number): { x: number; z: number; y: number } {
  const { a, b } = riverEndpoints(rv);
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const len = Math.hypot(abx, abz);
  const nx = -abz / len;
  const nz = abx / len;
  const meander = Math.sin(t * 9.0) * 0.55 * Math.min(1, t * 4) * (1 - smoothstep(0.85, 1, t));
  const x = a.x + abx * t + nx * meander;
  const z = a.z + abz * t + nz * meander;
  const r = Math.hypot(x, z);
  const y = Math.max(WORLD.SEA_LEVEL + 0.02, baseProfile(r) - rv.depth * smoothstep(0, 0.12, t) * 0.55 - 0.1);
  return { x, z, y };
}

function cliffRaise(x: number, z: number): number {
  let add = 0;
  for (const c of CLIFFS) {
    const p = pathXZ(c.s);
    const o = outwardAt(c.s);
    const tg = tangentAt(c.s);
    const ex = p.x + o.x * c.edge;
    const ez = p.z + o.z * c.edge;
    const dx = x - ex;
    const dz = z - ez;
    const u = dx * tg.x + dz * tg.z;
    const v = -(dx * o.x + dz * o.z); // inward positive
    if (Math.abs(u) > c.halfWidth + 1.2 || v < -0.6 || v > c.depth + 2) continue;
    const front = smoothstep(-0.35, 0.2, v);
    const sides = 1 - smoothstep(c.halfWidth - 0.6, c.halfWidth + 1.1, Math.abs(u));
    const back = 1 - smoothstep(c.depth, c.depth + 1.8, v);
    // Stream channel on top feeding the fall
    const channel = (1 - smoothstep(0.18, 0.42, Math.abs(u))) * smoothstep(-0.1, 0.3, v) * (1 - smoothstep(c.depth * 0.7, c.depth, v)) * 0.28;
    add += c.height * front * sides * back - channel;
  }
  return add;
}

/** Top-of-fall point (lip) and pool for a cliff. */
export function cliffWaterfall(c: Cliff) {
  const p = pathXZ(c.s);
  const o = outwardAt(c.s);
  const top = { x: p.x + o.x * (c.edge - 0.15), z: p.z + o.z * (c.edge - 0.15) };
  const bottom = { x: p.x + o.x * (c.edge + 0.9), z: p.z + o.z * (c.edge + 0.9) };
  return { top, bottom, outward: o };
}

export interface WorldSample {
  h: number;
  /** Per-biome weights (sum = 1) */
  w: Float32Array;
  loc: SpiralLocation;
  /** Unsigned distance to the walkable path (Infinity off-path) */
  pathDist: number;
  /** Path parameter of the nearest walkable path point */
  pathS: number;
}

function featureHeight(feature: TerrainFeature, rough: number, x: number, z: number, base: number, r: number): number {
  const n = noise;
  switch (feature) {
    case 'gentle':
      return base + rough * n.fbm(x * 0.07, z * 0.07, 3) + 0.25 * n.noise(x * 0.3, z * 0.3);
    case 'terraces': {
      const hb = base + rough * n.fbm(x * 0.06 + 11, z * 0.06, 3);
      const step = 0.7;
      const q = hb / step;
      const fl = Math.floor(q);
      return (fl + smoothstep(0.72, 1, q - fl)) * step;
    }
    case 'dunes': {
      const warp = 2.6 * n.fbm(x * 0.05 + 3, z * 0.05 - 7, 2);
      const u = x * 0.46 + z * 0.21 + warp;
      const crest = Math.pow(0.5 + 0.5 * Math.sin(u), 2.2);
      return base + 1.25 * crest + rough * n.fbm(x * 0.12, z * 0.12, 2) - 0.3;
    }
    case 'steppe':
      return base + rough * n.fbm(x * 0.05 + 21, z * 0.05, 3);
    case 'rice': {
      const hb = base + rough * n.fbm(x * 0.07 - 5, z * 0.07 + 9, 3);
      const step = 0.5;
      const q = hb / step;
      const fl = Math.floor(q);
      return (fl + smoothstep(0.8, 1, q - fl)) * step;
    }
    case 'jungle':
      return base + rough * (0.4 + n.fbm(x * 0.1 + 40, z * 0.1, 4));
    case 'cliffs':
      return base + rough * (n.ridged(x * 0.06, z * 0.06, 4) - 0.25);
    case 'mesa': {
      const m = n.fbm(x * 0.06 - 30, z * 0.06 + 12, 3);
      const plateau = smoothstep(0.14, 0.26, m) * 1.9;
      return base + rough * 0.5 * n.fbm(x * 0.15, z * 0.15, 2) + plateau;
    }
    case 'forest':
      return base + rough * n.fbm(x * 0.08 + 70, z * 0.08, 4);
    case 'taiga':
      return base + rough * (0.6 * n.fbm(x * 0.08, z * 0.08 + 55, 4) + 0.5 * n.ridged(x * 0.05, z * 0.05, 3));
    case 'peaks':
      return base + rough * (n.ridged(x * 0.055 + 9, z * 0.055, 5) - 0.32);
    case 'glacier': {
      const summit = Math.pow(Math.max(0, 1 - r / 7), 1.6) * 2.8;
      return base + rough * 0.45 * n.fbm(x * 0.07, z * 0.07, 3) + summit;
    }
  }
}

/** Organic coastal headland/cove radius modulation (meters) around the outer island perimeter. */
export function coastRadiusOffset(theta: number): number {
  return (
    Math.sin(theta * 3 + 0.5) * 1.25 +
    Math.cos(theta * 5 - 1.2) * 0.78 +
    Math.sin(theta * 7 + 2.1) * 0.42
  );
}

/** Full terrain sample: height, biome weights and path proximity. */
export function sampleWorld(x: number, z: number, out?: Float32Array): WorldSample {
  const w = out ?? new Float32Array(BIOME_COUNT);
  w.fill(0);
  const r = Math.sqrt(x * x + z * z);
  const theta = Math.atan2(z, x);
  const loc = locateOnSpiral(x, z);

  // Blend between the two stacked turns near their radial midline
  const a1 = Math.abs(loc.d1);
  const a2 = Math.abs(loc.d2);
  const t2 = 0.5 * (1 - smoothstep(0, 2.6, a2 - a1));
  addBiomeWeightsForS(loc.s1, 1 - t2, w);
  if (t2 > 0.001) addBiomeWeightsForS(loc.s2, t2, w);

  const coastMix = smoothstep(35.8, 39.2, r);
  const rCoast = r - coastRadiusOffset(theta) * coastMix;
  const base = baseProfile(rCoast);
  let h = 0;
  for (let i = 0; i < BIOME_COUNT; i++) {
    const wi = w[i];
    if (wi < 0.0005) continue;
    const b = BIOMES[i];
    h += wi * featureHeight(b.feature, b.roughness * 0.68, x, z, base, r);
  }

  // Keep Silk Road & Orient outer headlands elevated above beach sand level as lush coastal bluffs
  const bluffW = Math.min(1, w[3] + w[4]);
  if (bluffW > 0.02 && r > 33.0) {
    const bluffShelf = smoothstep(33.2, 35.4, r) * (1 - smoothstep(37.6, 39.6, rCoast));
    h += bluffW * bluffShelf * 0.68;
  }

  // Flatten the outer seabed so the diorama rim is clean
  h = lerp(h, WORLD.SEABED, smoothstep(41.5, 45.5, rCoast));

  // Waterfall cliffs
  h += cliffRaise(x, z);

  // Carve the walkable shelf along the 12-biome spiral trail
  let pathDist = Infinity;
  let pathS = loc.s1;
  if (loc.s1 >= -0.01 && loc.s1 <= 1.01) {
    pathDist = a1;
    const ph = pathHeight(loc.s1) + loc.d1 * 0.025;
    const k = smoothstep(1.35, 3.1, a1);
    h = lerp(ph, h, k);
  }

  // Rivers cut through everything (bridges span them)
  h = riverCarve(x, z, h, base);

  // @xthomasms (tinyrj.com) Coastal Crescent Bays along Savanna & Mediterranean Riviera (sOuter in [0.002..0.225])
  // Uses direct outer-turn angle sOuter so the bay extends monotonically out to the open sea (r = 46)
  // without any Voronoi jump to ghost turn n = -1.
  const sOuter = (WORLD.THETA0 - theta) / K;
  if (sOuter >= 0.002 && sOuter <= 0.225 && r > 28.5) {
    const bayMix = smoothstep(0.002, 0.042, sOuter) * (1 - smoothstep(0.168, 0.222, sOuter));
    if (bayMix > 0.001) {
      const prOuter = pathRadius(sOuter);
      const beachStartR = Math.max(32.8, lerp(36.2, prOuter + 1.55, bayMix));
      const shoreR = lerp(
        39.0,
        prOuter + 5.35 + Math.sin(sOuter * 44.0) * 0.20 + Math.cos(sOuter * 88.0) * 0.08,
        bayMix,
      );
      if (r > beachStartR) {
        if (r <= shoreR) {
          const tBeach = clamp01((r - beachStartR) / Math.max(0.2, shoreR - beachStartR));
          const sBeach = smoothstep(0, 1, tBeach);
          const beachH = lerp(h, WORLD.SEA_LEVEL, sBeach);
          h = lerp(h, beachH, bayMix);
        } else {
          const tSea = clamp01((r - shoreR) / 3.8);
          const seaH = lerp(WORLD.SEA_LEVEL, WORLD.SEABED, smoothstep(0, 1, tSea));
          h = lerp(h, Math.min(h, seaH), bayMix);
        }
      }
    }
  }

  // Ponds
  for (const p of PONDS) {
    const dx = x - p.x;
    const dz = z - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < p.radius * 1.6) {
      const bowl = p.level - 0.55 + (d / p.radius) * 0.4;
      h = Math.min(h, lerp(bowl, h, smoothstep(p.radius * 0.7, p.radius * 1.55, d)));
    }
  }

  return { h, w, loc, pathDist, pathS };
}

export function heightAt(x: number, z: number): number {
  return sampleWorld(x, z, scratchW).h;
}
const scratchW = new Float32Array(BIOME_COUNT);

/** Dominant biome index at a world point. */
export function biomeAt(x: number, z: number): number {
  const { w } = sampleWorld(x, z, scratchW);
  let best = 0;
  for (let i = 1; i < BIOME_COUNT; i++) if (w[i] > w[best]) best = i;
  return best;
}

/** Path parameter range of biome i. */
export function biomeRange(i: number): { s0: number; s1: number; mid: number } {
  const s0 = i / BIOME_COUNT;
  const s1 = (i + 1) / BIOME_COUNT;
  return { s0, s1, mid: (s0 + s1) / 2 };
}

/** Outward unit vector at path parameter s (towards the diorama edge). */
export function outwardAt(s: number): { x: number; z: number } {
  const t = pathTheta(s);
  return { x: Math.cos(t), z: Math.sin(t) };
}

/** Tangent (direction of forward progress) at s. */
export function tangentAt(s: number): { x: number; z: number } {
  const a = pathXZ(s - 0.002);
  const b = pathXZ(s + 0.002);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

/** Point beside the path at distance `offset` (+ outward / downhill, − inward / uphill). */
export function besidePath(s: number, offset: number): { x: number; z: number } {
  const p = pathXZ(s);
  const o = outwardAt(s);
  return { x: p.x + o.x * offset, z: p.z + o.z * offset };
}

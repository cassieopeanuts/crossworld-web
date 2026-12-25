/**
 * Creatures of the diorama: grazing / walking animals (CPU-animated instanced loops)
 * and bird flocks (fully GPU-animated: orbit + wing flap in the vertex shader).
 *
 * All geometry faces +X (forward). Animals only appear once their biome is unlocked —
 * the world "comes alive" as the player progresses.
 */
import * as THREE from 'three';
import { geo } from './props';

const { mat, part, blob, merge, cyl, box } = geo;
type V3 = [number, number, number];

// ---------------------------------------------------------------------------
// Quadruped kit
// ---------------------------------------------------------------------------

interface QuadOpts {
  body: string;
  belly?: string;
  len: number;
  height: number;
  girth: number;
  legLen: number;
  legR?: number;
  neckLen?: number;
  neckAngle?: number;
  head: [number, number, number];
  headColor?: string;
  tail?: number;
  hoof?: string;
  extras?: THREE.BufferGeometry[];
}

function quadruped(o: QuadOpts): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bodyY = o.legLen + o.height / 2;
  parts.push(blob(o.body, mat([0, bodyY, 0], [o.len / 2, o.height / 2, o.girth / 2]), 3, 1, 0.08));
  if (o.belly) parts.push(blob(o.belly, mat([0, bodyY - o.height * 0.22, 0], [o.len * 0.4, o.height * 0.3, o.girth * 0.42]), 4, 1, 0.05));
  const lr = o.legR ?? 0.025;
  const lx = o.len * 0.34;
  const lz = o.girth * 0.3;
  for (const [x, z] of [[lx, lz], [lx, -lz], [-lx, lz], [-lx, -lz]] as [number, number][]) {
    parts.push(part(cyl(lr * 0.8, lr, o.legLen + 0.02, 5), o.body, mat([x, o.legLen / 2, z])));
    if (o.hoof) parts.push(part(cyl(lr * 1.05, lr * 1.1, 0.03, 5), o.hoof, mat([x, 0.015, z])));
  }
  const nl = o.neckLen ?? 0;
  const na = o.neckAngle ?? 0.7;
  let hx = o.len / 2;
  let hy = bodyY + o.height * 0.15;
  if (nl > 0) {
    const cx = hx + Math.cos(na) * nl * 0.5 - 0.02;
    const cy = hy + Math.sin(na) * nl * 0.5;
    parts.push(part(cyl(o.girth * 0.16, o.girth * 0.24, nl, 6), o.body, mat([cx, cy, 0], [1, 1, 1], [0, 0, -(Math.PI / 2 - na)])));
    hx = hx + Math.cos(na) * nl - 0.02;
    hy = hy + Math.sin(na) * nl;
  }
  parts.push(blob(o.headColor ?? o.body, mat([hx + o.head[0] * 0.35, hy, 0], [o.head[0] / 2, o.head[1] / 2, o.head[2] / 2]), 5, 1, 0.05));
  if (o.tail) parts.push(part(cyl(0.008, 0.015, o.tail, 4), o.body, mat([-o.len / 2 - 0.02, bodyY - 0.02, 0], [1, 1, 1], [0, 0, -0.5])));
  if (o.extras) parts.push(...o.extras);
  return merge(parts);
}

function zebra(): THREE.BufferGeometry {
  const base = quadruped({ body: '#F2EEE6', len: 0.34, height: 0.15, girth: 0.12, legLen: 0.18, neckLen: 0.14, neckAngle: 0.9, head: [0.12, 0.06, 0.06], tail: 0.12, hoof: '#1E1E1E' });
  const stripes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) stripes.push(part(box(0.022, 0.155, 0.125), '#1C1C1C', mat([-0.13 + i * 0.05, 0.255, 0])));
  stripes.push(part(box(0.1, 0.02, 0.02), '#1C1C1C', mat([0.25, 0.39, 0], [1, 1, 1], [0, 0, 0.5])));
  return merge([base, ...stripes]);
}

function elephant(): THREE.BufferGeometry {
  return quadruped({
    body: '#8E8A86', len: 0.62, height: 0.38, girth: 0.34, legLen: 0.26, legR: 0.07, head: [0.24, 0.24, 0.22], tail: 0.18,
    extras: [
      part(cyl(0.03, 0.06, 0.34, 6), '#8E8A86', mat([0.47, 0.42, 0], [1, 1, 1], [0, 0, 0.25])),
      blob('#86827E', mat([0.36, 0.6, 0.16], [0.03, 0.14, 0.12]), 8, 1, 0.05),
      blob('#86827E', mat([0.36, 0.6, -0.16], [0.03, 0.14, 0.12]), 9, 1, 0.05),
      part(cyl(0.01, 0.018, 0.16, 4), '#F2EEE0', mat([0.46, 0.5, 0.07], [1, 1, 1], [0, 0, -1.1])),
      part(cyl(0.01, 0.018, 0.16, 4), '#F2EEE0', mat([0.46, 0.5, -0.07], [1, 1, 1], [0, 0, -1.1])),
    ],
  });
}

function camel(): THREE.BufferGeometry {
  return quadruped({
    body: '#C8995A', len: 0.4, height: 0.16, girth: 0.14, legLen: 0.3, neckLen: 0.24, neckAngle: 0.6, head: [0.12, 0.06, 0.06], tail: 0.1,
    extras: [
      blob('#BE8E50', mat([0.02, 0.54, 0], [0.09, 0.09, 0.07]), 6, 1, 0.08),
      part(box(0.16, 0.03, 0.17), '#B23A2A', mat([0.02, 0.47, 0])),
      part(box(0.12, 0.02, 0.18), '#E8B44A', mat([0.02, 0.485, 0])),
    ],
  });
}

function horse(): THREE.BufferGeometry {
  return quadruped({
    body: '#7A4E2E', len: 0.36, height: 0.15, girth: 0.12, legLen: 0.22, neckLen: 0.16, neckAngle: 0.95, head: [0.13, 0.06, 0.06], tail: 0.15, hoof: '#2A1C12',
    extras: [part(box(0.14, 0.03, 0.015), '#2A1C12', mat([0.24, 0.43, 0], [1, 1, 1], [0, 0, 0.95]))],
  });
}

function sheep(): THREE.BufferGeometry {
  return quadruped({ body: '#F2EEE4', len: 0.2, height: 0.13, girth: 0.14, legLen: 0.08, legR: 0.016, head: [0.07, 0.06, 0.06], headColor: '#3A3430' });
}

function buffalo(): THREE.BufferGeometry {
  return quadruped({
    body: '#4A4A50', len: 0.42, height: 0.2, girth: 0.2, legLen: 0.14, legR: 0.035, head: [0.12, 0.1, 0.1], tail: 0.12,
    extras: [
      part(cyl(0.012, 0.025, 0.2, 4), '#D8D0C0', mat([0.3, 0.36, 0.1], [1, 1, 1], [1.2, 0, 0.6])),
      part(cyl(0.012, 0.025, 0.2, 4), '#D8D0C0', mat([0.3, 0.36, -0.1], [1, 1, 1], [-1.2, 0, 0.6])),
    ],
  });
}

function capybara(): THREE.BufferGeometry {
  return quadruped({ body: '#8A6440', len: 0.22, height: 0.12, girth: 0.12, legLen: 0.05, legR: 0.02, head: [0.09, 0.07, 0.06] });
}

function kangaroo(): THREE.BufferGeometry {
  const c = '#B8714A';
  return merge([
    blob(c, mat([0, 0.24, 0], [0.09, 0.13, 0.07], [0, 0, -0.5]), 2, 1, 0.06),
    blob('#D8A880', mat([0.05, 0.22, 0], [0.05, 0.09, 0.05], [0, 0, -0.5]), 3, 1, 0.05),
    blob(c, mat([0.1, 0.38, 0], [0.05, 0.04, 0.035]), 4, 1, 0.05),
    part(geo.cone(0.015, 0.06, 4), c, mat([0.08, 0.43, 0.02])),
    part(geo.cone(0.015, 0.06, 4), c, mat([0.08, 0.43, -0.02])),
    part(cyl(0.012, 0.025, 0.3, 5), c, mat([-0.16, 0.1, 0], [1, 1, 1], [0, 0, 1.2])),
    part(box(0.14, 0.03, 0.04), c, mat([0.02, 0.02, 0.04])),
    part(box(0.14, 0.03, 0.04), c, mat([0.02, 0.02, -0.04])),
    part(cyl(0.012, 0.018, 0.12, 5), c, mat([0.0, 0.08, 0.04], [1, 1, 1], [0, 0, 0.6])),
    part(cyl(0.012, 0.018, 0.12, 5), c, mat([0.0, 0.08, -0.04], [1, 1, 1], [0, 0, 0.6])),
  ]);
}

function penguin(): THREE.BufferGeometry {
  return merge([
    blob('#1E2228', mat([0, 0.12, 0], [0.06, 0.12, 0.06]), 2, 1, 0.04),
    blob('#F4F4F0', mat([0.03, 0.11, 0], [0.04, 0.09, 0.045]), 3, 1, 0.03),
    blob('#1E2228', mat([0.005, 0.25, 0], [0.04, 0.04, 0.04]), 4, 1, 0.03),
    part(geo.cone(0.012, 0.04, 4), '#E8A030', mat([0.05, 0.25, 0], [1, 1, 1], [0, 0, -Math.PI / 2])),
    part(box(0.05, 0.012, 0.03), '#E8A030', mat([0.02, 0.005, 0.025])),
    part(box(0.05, 0.012, 0.03), '#E8A030', mat([0.02, 0.005, -0.025])),
    part(box(0.02, 0.1, 0.012), '#1E2228', mat([0, 0.13, 0.06], [1, 1, 1], [0.3, 0, 0])),
    part(box(0.02, 0.1, 0.012), '#1E2228', mat([0, 0.13, -0.06], [1, 1, 1], [-0.3, 0, 0])),
  ]);
}

function deer(): THREE.BufferGeometry {
  const antler = '#D8C8A8';
  return quadruped({
    body: '#9A6A44', belly: '#D8B890', len: 0.3, height: 0.13, girth: 0.1, legLen: 0.2, legR: 0.015, neckLen: 0.12, neckAngle: 1.0, head: [0.1, 0.05, 0.05], tail: 0.04,
    extras: [
      part(cyl(0.006, 0.008, 0.12, 3), antler, mat([0.22, 0.5, 0.03], [1, 1, 1], [0.4, 0, -0.2])),
      part(cyl(0.006, 0.008, 0.12, 3), antler, mat([0.22, 0.5, -0.03], [1, 1, 1], [-0.4, 0, -0.2])),
    ],
  });
}

function bear(): THREE.BufferGeometry {
  return quadruped({ body: '#4A3426', len: 0.4, height: 0.22, girth: 0.22, legLen: 0.1, legR: 0.045, head: [0.13, 0.11, 0.11] });
}

function moose(): THREE.BufferGeometry {
  const antler = '#C8B48E';
  return quadruped({
    body: '#4A3628', len: 0.44, height: 0.2, girth: 0.16, legLen: 0.3, legR: 0.025, neckLen: 0.1, neckAngle: 0.5, head: [0.18, 0.08, 0.07], tail: 0.04,
    extras: [
      part(box(0.04, 0.02, 0.2), antler, mat([0.48, 0.66, 0.1], [1, 1, 1], [0.5, 0, 0])),
      part(box(0.04, 0.02, 0.2), antler, mat([0.48, 0.66, -0.1], [1, 1, 1], [-0.5, 0, 0])),
    ],
  });
}

function llama(): THREE.BufferGeometry {
  return quadruped({
    body: '#EEE4D2', len: 0.28, height: 0.14, girth: 0.12, legLen: 0.2, legR: 0.02, neckLen: 0.24, neckAngle: 1.3, head: [0.09, 0.06, 0.05], tail: 0.05,
    extras: [part(box(0.12, 0.03, 0.13), '#C2362E', mat([0, 0.36, 0])), part(box(0.1, 0.012, 0.135), '#2FA3A3', mat([0, 0.38, 0]))],
  });
}

function goat(): THREE.BufferGeometry {
  return quadruped({
    body: '#D8CDB8', len: 0.2, height: 0.1, girth: 0.08, legLen: 0.12, legR: 0.014, neckLen: 0.06, neckAngle: 1.0, head: [0.07, 0.04, 0.04], tail: 0.03,
    extras: [part(cyl(0.005, 0.01, 0.07, 3), '#5A4A3A', mat([0.16, 0.33, 0], [1, 1, 1], [0, 0, 0.7]))],
  });
}

function reindeer(): THREE.BufferGeometry {
  return deer();
}

function flamingo(): THREE.BufferGeometry {
  const pink = '#F47A9A';
  const coral = '#E65A7E';
  return merge([
    part(cyl(0.006, 0.006, 0.2, 4), '#D86A84', mat([0, 0.1, 0.018])),
    part(cyl(0.006, 0.006, 0.2, 4), '#D86A84', mat([0, 0.1, -0.018])),
    blob(pink, mat([0, 0.22, 0], [0.09, 0.055, 0.05]), 12, 1, 0.05),
    blob(coral, mat([-0.01, 0.23, 0], [0.06, 0.04, 0.055]), 13, 1, 0.05),
    part(cyl(0.01, 0.014, 0.18, 5), pink, mat([0.08, 0.31, 0], [1, 1, 1], [0, 0, -0.25])),
    blob(pink, mat([0.11, 0.4, 0], [0.03, 0.025, 0.025]), 14, 0, 0.03),
    part(geo.cone(0.012, 0.045, 4), '#222222', mat([0.14, 0.39, 0], [1, 1, 1], [0, 0, -Math.PI * 0.65])),
  ]);
}

function panda(): THREE.BufferGeometry {
  return quadruped({
    body: '#F4F2EC', len: 0.3, height: 0.18, girth: 0.18, legLen: 0.09, legR: 0.04, head: [0.12, 0.11, 0.11], headColor: '#F4F2EC',
    extras: [
      part(box(0.11, 0.17, 0.19), '#1E2022', mat([0.08, 0.18, 0])), // black shoulder band
      blob('#1E2022', mat([0.16, 0.31, 0.045], [0.022, 0.022, 0.015]), 15, 0, 0.02),
      blob('#1E2022', mat([0.16, 0.31, -0.045], [0.022, 0.022, 0.015]), 16, 0, 0.02),
    ],
  });
}

function seal(): THREE.BufferGeometry {
  return merge([
    blob('#525860', mat([0, 0.07, 0], [0.16, 0.065, 0.075]), 17, 1, 0.06),
    blob('#60666E', mat([0.14, 0.12, 0], [0.055, 0.05, 0.045]), 18, 1, 0.04),
    part(box(0.08, 0.015, 0.05), '#3E444C', mat([0.04, 0.02, 0.08], [1, 1, 1], [0, -0.4, 0])),
    part(box(0.08, 0.015, 0.05), '#3E444C', mat([0.04, 0.02, -0.08], [1, 1, 1], [0, 0.4, 0])),
    part(box(0.08, 0.015, 0.06), '#3E444C', mat([-0.16, 0.03, 0])),
  ]);
}

function husky(): THREE.BufferGeometry {
  return quadruped({
    body: '#6E7680', belly: '#F2F4F8', len: 0.24, height: 0.11, girth: 0.09, legLen: 0.11, legR: 0.015, neckLen: 0.06, neckAngle: 0.9, head: [0.08, 0.055, 0.05], tail: 0.08,
    extras: [
      part(geo.cone(0.014, 0.04, 3), '#4A5058', mat([0.16, 0.28, 0.02])),
      part(geo.cone(0.014, 0.04, 3), '#4A5058', mat([0.16, 0.28, -0.02])),
    ],
  });
}

export type WalkerKind =
  | 'giraffe' | 'zebra' | 'elephant' | 'goat' | 'camel' | 'horse' | 'sheep' | 'buffalo' | 'capybara'
  | 'penguin' | 'kangaroo' | 'deer' | 'bear' | 'moose' | 'reindeer' | 'llama'
  | 'flamingo' | 'panda' | 'seal' | 'husky';

function giraffeGeo(): THREE.BufferGeometry {
  const fur = '#D9A65A';
  const spot = '#8A5428';
  const base = quadruped({ body: fur, len: 0.3, height: 0.16, girth: 0.12, legLen: 0.34, legR: 0.018, neckLen: 0.42, neckAngle: 1.2, head: [0.11, 0.05, 0.05], tail: 0.12, hoof: '#3A2618' });
  const spots: THREE.BufferGeometry[] = [];
  const P: V3[] = [[0.05, 0.47, 0.06], [-0.06, 0.45, 0.06], [0.0, 0.52, -0.06], [-0.09, 0.5, -0.06], [0.08, 0.5, -0.05]];
  for (const p of P) spots.push(part(box(0.05, 0.04, 0.01), spot, mat(p)));
  return merge([base, ...spots]);
}

export const WALKER_BUILDERS: Record<WalkerKind, () => THREE.BufferGeometry> = {
  giraffe: giraffeGeo, zebra, elephant, goat, camel, horse, sheep, buffalo, capybara, penguin, kangaroo, deer, bear, moose, reindeer, llama,
  flamingo, panda, seal, husky,
};

export interface WalkerHerd {
  kind: WalkerKind;
  biome: number;
  /** Path parameter + offset of the herd's home */
  s: number;
  offset: number;
  count: number;
  /** Loop radius */
  radius: number;
  /** Angular speed (rad/s); small = grazing */
  speed: number;
  scale?: number;
  /** Hop height (kangaroos, penguins waddle) */
  hop?: number;
  /** Follow-the-leader caravan instead of a scattered herd */
  caravan?: boolean;
}

export const HERDS: WalkerHerd[] = [
  { kind: 'giraffe', biome: 0, s: 0.032, offset: -5.4, count: 2, radius: 1.3, speed: 0.07, scale: 1.8 },
  { kind: 'zebra', biome: 0, s: 0.056, offset: -5.6, count: 2, radius: 1.3, speed: 0.1, scale: 1.75 },
  { kind: 'elephant', biome: 0, s: 0.07, offset: -4.8, count: 2, radius: 1.5, speed: 0.06, scale: 1.65, caravan: true },
  { kind: 'flamingo', biome: 0, s: 0.05, offset: -5.0, count: 3, radius: 1.0, speed: 0.05, scale: 1.85 },
  { kind: 'goat', biome: 1, s: 0.148, offset: -2.6, count: 2, radius: 1.3, speed: 0.08, scale: 1.85 },
  { kind: 'camel', biome: 2, s: 0.198, offset: 2.2, count: 3, radius: 2.3, speed: 0.11, scale: 1.75, caravan: true },
  { kind: 'flamingo', biome: 2, s: 0.215, offset: -4.0, count: 2, radius: 0.9, speed: 0.05, scale: 1.8 },
  { kind: 'horse', biome: 3, s: 0.272, offset: -3.0, count: 3, radius: 1.9, speed: 0.18, scale: 1.75 },
  { kind: 'sheep', biome: 3, s: 0.31, offset: 2.2, count: 3, radius: 1.3, speed: 0.05, scale: 1.9 },
  { kind: 'buffalo', biome: 4, s: 0.355, offset: 2.2, count: 1, radius: 1.0, speed: 0.05, scale: 1.65 },
  { kind: 'panda', biome: 4, s: 0.386, offset: -2.2, count: 2, radius: 1.0, speed: 0.05, scale: 1.85 },
  { kind: 'capybara', biome: 5, s: 0.44, offset: -2.6, count: 2, radius: 1.0, speed: 0.06, scale: 1.95 },
  { kind: 'penguin', biome: 6, s: 0.558, offset: 2.8, count: 3, radius: 1.0, speed: 0.14, scale: 1.95, hop: 0.03 },
  { kind: 'seal', biome: 6, s: 0.538, offset: 2.6, count: 2, radius: 0.8, speed: 0.05, scale: 1.9 },
  { kind: 'kangaroo', biome: 7, s: 0.612, offset: -2.6, count: 2, radius: 1.8, speed: 0.3, scale: 1.9, hop: 0.22 },
  { kind: 'deer', biome: 8, s: 0.695, offset: -2.2, count: 2, radius: 1.3, speed: 0.07, scale: 1.85 },
  { kind: 'bear', biome: 8, s: 0.735, offset: -2.6, count: 1, radius: 1.1, speed: 0.08, scale: 1.75 },
  { kind: 'moose', biome: 9, s: 0.775, offset: 2.2, count: 1, radius: 1.2, speed: 0.06, scale: 1.65 },
  { kind: 'reindeer', biome: 9, s: 0.81, offset: -2.4, count: 2, radius: 1.4, speed: 0.1, scale: 1.7 },
  { kind: 'llama', biome: 10, s: 0.865, offset: -2.6, count: 2, radius: 1.3, speed: 0.08, scale: 1.9 },
  { kind: 'penguin', biome: 11, s: 0.94, offset: -2.4, count: 3, radius: 1.1, speed: 0.12, scale: 1.95, hop: 0.03 },
  { kind: 'husky', biome: 11, s: 0.952, offset: -1.6, count: 2, radius: 0.9, speed: 0.16, scale: 1.85 },
];

// ---------------------------------------------------------------------------
// Birds (GPU flocks)
// ---------------------------------------------------------------------------

export function birdGeometry(span = 1): THREE.BufferGeometry {
  // Wings along ±Z so the shader can flap them by |z|
  return merge([
    blob('#FFFFFF', mat([0, 0, 0], [0.08 * span, 0.03 * span, 0.03 * span]), 2, 0, 0.02),
    part(box(0.06 * span, 0.008 * span, 0.16 * span), '#FFFFFF', mat([0, 0, 0.09 * span])),
    part(box(0.06 * span, 0.008 * span, 0.16 * span), '#FFFFFF', mat([0, 0, -0.09 * span])),
    part(box(0.04 * span, 0.006 * span, 0.05 * span), '#FFFFFF', mat([-0.08 * span, 0, 0])),
  ]);
}

export interface Flock {
  biome: number;
  s: number;
  offset: number;
  count: number;
  /** Height above the path */
  altitude: number;
  radius: number;
  speed: number;
  span: number;
  colors: string[];
  flap: number;
}

export const FLOCKS: Flock[] = [
  { biome: 0, s: 0.045, offset: 1.5, count: 3, altitude: 4.5, radius: 3.2, speed: 0.32, span: 1.65, colors: ['#2A2420', '#3A3028'], flap: 8 },
  { biome: 1, s: 0.125, offset: 7, count: 3, altitude: 3.6, radius: 3.5, speed: 0.25, span: 1.85, colors: ['#F6F6F2', '#E8E8E4'], flap: 5 },
  { biome: 2, s: 0.22, offset: 0, count: 2, altitude: 6.8, radius: 4, speed: 0.11, span: 2.6, colors: ['#3A2E26'], flap: 2.5 },
  { biome: 4, s: 0.385, offset: 2, count: 2, altitude: 4, radius: 2.8, speed: 0.2, span: 2.2, colors: ['#FAFAF6'], flap: 3.2 },
  { biome: 5, s: 0.455, offset: 0, count: 4, altitude: 4.2, radius: 2.6, speed: 0.48, span: 1.5, colors: ['#D22A2A', '#2A6AD2', '#F2C22A', '#2AA24A'], flap: 10 },
  { biome: 6, s: 0.55, offset: 5, count: 3, altitude: 4, radius: 3.4, speed: 0.28, span: 1.85, colors: ['#F6F6F2'], flap: 5 },
  { biome: 8, s: 0.72, offset: 0, count: 1, altitude: 6.8, radius: 3.5, speed: 0.14, span: 2.7, colors: ['#3A2A1E'], flap: 2 },
  { biome: 9, s: 0.8, offset: 2, count: 3, altitude: 4.5, radius: 3, speed: 0.34, span: 1.65, colors: ['#2A2A2A'], flap: 7 },
  { biome: 10, s: 0.875, offset: 0, count: 2, altitude: 6.2, radius: 4.5, speed: 0.1, span: 3.5, colors: ['#1E1A16'], flap: 1.4 },
  { biome: 11, s: 0.955, offset: 1, count: 2, altitude: 4, radius: 2.8, speed: 0.28, span: 1.75, colors: ['#F2F4F6', '#5A6068'], flap: 5.5 },
];

/**
 * Procedural low-poly "stylized realism" props for the diorama.
 * Every prop is a single merged BufferGeometry with baked vertex colors so it can be
 * drawn as one InstancedMesh (one draw call per prop kind for the whole island).
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise';

type V3 = [number, number, number];

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

function mat(pos: V3 = [0, 0, 0], scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]): THREE.Matrix4 {
  tmpE.set(rot[0], rot[1], rot[2]);
  tmpQ.setFromEuler(tmpE);
  return tmpM.clone().compose(new THREE.Vector3(...pos), tmpQ, new THREE.Vector3(...scale));
}

/** Converts to non-indexed, strips uv, applies transform and paints a solid vertex color. */
function part(geo: THREE.BufferGeometry, color: string, m?: THREE.Matrix4, jitter = 0, seed = 1): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  if (g.getAttribute('uv1')) g.deleteAttribute('uv1');
  if (jitter > 0) {
    // Hash-by-position so shared corners move together (keeps the mesh watertight)
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const rnd = (x: number, y: number, z: number) => {
      const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.3) * 43758.5453;
      return h - Math.floor(h) - 0.5;
    };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const k = 1 + rnd(x, y, z) * jitter;
      pos.setXYZ(i, x * k, y * (1 + rnd(y, z, x) * jitter * 0.6), z * (1 + rnd(z, x, y) * jitter));
    }
    g.computeVertexNormals();
  }
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Smooth organic blob (foliage & sculpted boulders) with baked hemisphere self-shading & leaf-clump mottling. */
function blob(color: string, m: THREE.Matrix4, seed = 1, detail = 2, jitter = 0.24): THREE.BufferGeometry {
  const subdiv = Math.max(2, detail);
  const g = new THREE.IcosahedronGeometry(1, subdiv);
  const p = part(g, color, undefined, jitter, seed);
  // Smooth normals for soft canopies
  const merged = mergeVertices(p, 1e-4);
  merged.computeVertexNormals();
  merged.applyMatrix4(m);
  const out = merged.index ? merged.toNonIndexed() : merged;
  out.computeVertexNormals();
  const pos = out.getAttribute('position') as THREE.BufferAttribute;
  const nrm = out.getAttribute('normal') as THREE.BufferAttribute;
  const col = out.getAttribute('color') as THREE.BufferAttribute;
  if (nrm && col && pos) {
    for (let i = 0; i < col.count; i++) {
      const ny = nrm.getY(i);
      const nx = nrm.getX(i);
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      // Organic botanical leaf-cluster / mineral mottling
      const mottle = Math.sin(px * 18.7 + py * 23.1 + pz * 16.3 + seed * 7.1) * 0.045;
      // Sun-kissed top crown (+11%) and cool-tinted underside self-shadow (-24%)
      const sun = (ny >= 0 ? 1.0 + ny * 0.1 + Math.max(0, nx) * 0.035 : 1.0 + ny * 0.24) + mottle;
      const cool = ny < 0 ? -ny * 0.045 : 0;
      col.setXYZ(
        i,
        Math.max(0, Math.min(1, col.getX(i) * (sun - cool * 0.5))),
        Math.max(0, Math.min(1, col.getY(i) * sun)),
        Math.max(0, Math.min(1, col.getZ(i) * (sun + cool * 0.6))),
      );
    }
  }
  return out;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('mergeGeometries failed');
  g.computeBoundingBox();
  g.computeBoundingSphere();
  const bb = g.boundingBox;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (bb && pos && col) {
    const minY = bb.min.y;
    const spanY = Math.max(0.15, bb.max.y - minY);
    const aoBand = Math.min(0.42, spanY * 0.6);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = nrm ? nrm.getY(i) : 0.5;
      const hAo = Math.max(0, Math.min(1, (y - minY) / aoBand));
      // Smooth ground-contact AO at base + subtle vertical light gradient + overhang darkening
      const ao = 0.8 + 0.2 * (hAo * (2 - hAo));
      const vGrad = 0.95 + 0.09 * Math.max(0, Math.min(1, (y - minY) / spanY));
      const nShade = ny < 0 ? 1.0 + ny * 0.1 : 1.0 + ny * 0.03;
      const k = ao * vGrad * nShade;
      col.setXYZ(i, Math.min(1, col.getX(i) * k), Math.min(1, col.getY(i) * k), Math.min(1, col.getZ(i) * k));
    }
  }
  return g;
}

const cyl = (rt: number, rb: number, h: number, seg = 9) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);
const cone = (r: number, h: number, seg = 9) => new THREE.ConeGeometry(r, h, seg, 1);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** Shared low-level builders for other world modules (creatures, effects). */
export const geo = { mat, part, blob, merge, cyl, cone, box };

/** Safely converts indexed geometries to non-indexed without triggering Three.js warnings on already non-indexed buffers. */
export function ensureNonIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return g.index ? g.toNonIndexed() : g;
}

// ---------------------------------------------------------------------------
// Prop builders (unit scale: path width ≈ 1.25, a tree ≈ 1–2.5 tall)
// ---------------------------------------------------------------------------

function grass(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(7);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
    const r = 0.02 + rnd() * 0.12;
    const h = 0.2 + rnd() * 0.24;
    const tilt = 0.22 + rnd() * 0.35;
    parts.push(
      part(
        cone(0.028, h, 4),
        i % 3 === 0 ? '#F4EBC4' : i % 2 ? '#E4D69E' : '#C8BA7E',
        mat([Math.cos(a) * r, h * 0.46, Math.sin(a) * r], [1, 1, 0.55], [Math.sin(a) * tilt, -a, -Math.cos(a) * tilt]),
      ),
    );
  }
  return merge(parts);
}

function acacia(): THREE.BufferGeometry {
  const trunk = '#5C4330';
  const barkDark = '#483322';
  return merge([
    part(cyl(0.065, 0.125, 0.3, 8), barkDark, mat([0, 0.15, 0]), 0.1, 1),
    part(cyl(0.05, 0.085, 0.96, 8), trunk, mat([0, 0.52, 0], [1, 1, 1], [0, 0, 0.12]), 0.08, 2),
    // Forked umbrella limbs reaching into each canopy tier
    part(cyl(0.028, 0.05, 0.68, 7), trunk, mat([0.24, 0.96, 0], [1, 1, 1], [0, 0, -0.88])),
    part(cyl(0.028, 0.05, 0.6, 7), trunk, mat([-0.16, 0.98, 0.1], [1, 1, 1], [0.48, 0, 0.78])),
    part(cyl(0.022, 0.04, 0.52, 6), trunk, mat([0.04, 1.02, -0.18], [1, 1, 1], [-0.65, 0, -0.2])),
    part(cyl(0.02, 0.035, 0.46, 6), trunk, mat([-0.18, 0.94, -0.16], [1, 1, 1], [-0.52, 0, 0.62])),
    // Multi-layered flat-topped umbrella thorn pads with varied chlorophyll tones
    blob('#6F7E2E', mat([0.04, 1.22, 0], [0.76, 0.14, 0.68]), 2),
    blob('#7E8E38', mat([0.48, 1.14, 0.14], [0.5, 0.11, 0.44]), 3),
    blob('#647428', mat([-0.38, 1.16, 0.2], [0.48, 0.11, 0.42]), 4),
    blob('#768634', mat([0.1, 1.28, -0.28], [0.46, 0.1, 0.42]), 5),
    blob('#86963E', mat([-0.24, 1.09, -0.24], [0.4, 0.1, 0.36]), 6),
    blob('#5C6C24', mat([0.22, 1.06, -0.08], [0.42, 0.09, 0.38]), 7),
  ]);
}

function baobab(): THREE.BufferGeometry {
  const bark = '#9A8670';
  const barkDark = '#82705C';
  const parts = [
    part(cyl(0.25, 0.46, 1.28, 11), bark, mat([0, 0.64, 0]), 0.13, 5),
    part(cyl(0.3, 0.38, 0.76, 10), barkDark, mat([0, 0.46, 0]), 0.15, 6),
  ];
  // Flaring root buttresses
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    parts.push(part(cone(0.13, 0.48, 6), barkDark, mat([Math.cos(a) * 0.35, 0.19, Math.sin(a) * 0.35], [1, 1, 1], [-Math.sin(a) * 0.52, 0, Math.cos(a) * 0.52])));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(part(cyl(0.038, 0.085, 0.64, 7), bark, mat([Math.cos(a) * 0.19, 1.38, Math.sin(a) * 0.19], [1, 1, 1], [Math.sin(a) * 0.72, 0, -Math.cos(a) * 0.72])));
    parts.push(blob(i % 2 ? '#6E7F3A' : '#7C8E42', mat([Math.cos(a) * 0.46, 1.66, Math.sin(a) * 0.46], [0.28, 0.14, 0.28]), 10 + i));
  }
  parts.push(blob('#74863E', mat([0, 1.74, 0], [0.36, 0.14, 0.36]), 19));
  parts.push(blob('#849646', mat([0.14, 1.8, -0.08], [0.24, 0.11, 0.24]), 20));
  return merge(parts);
}

function hut(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.39, 0.41, 0.07, 12), '#7E705C', mat([0, 0.035, 0])), // stone plinth ring
    part(cyl(0.34, 0.36, 0.34, 12), '#A87A54', mat([0, 0.2, 0])), // mudbrick wall
    part(cyl(0.35, 0.35, 0.04, 12), '#845838', mat([0, 0.32, 0])), // timber ring beam
    // 3-tier thatched conical roof with eave overhang & clay finial pot
    part(cone(0.5, 0.22, 12), '#C4A05A', mat([0, 0.44, 0]), 0.04, 3),
    part(cone(0.39, 0.22, 12), '#CEAC64', mat([0, 0.56, 0]), 0.04, 4),
    part(cone(0.24, 0.18, 10), '#D6B66E', mat([0, 0.68, 0]), 0.03, 5),
    part(cyl(0.04, 0.055, 0.07, 8), '#8A482A', mat([0, 0.78, 0])),
    // Framed doorway + threshold step + warm interior glow
    part(box(0.18, 0.24, 0.06), '#5C3C24', mat([0, 0.15, 0.33])),
    part(box(0.13, 0.21, 0.065), '#2C1B10', mat([0, 0.14, 0.335])),
    part(box(0.22, 0.04, 0.1), '#8A7C68', mat([0, 0.02, 0.38])),
  ];
  return merge(parts);
}

function bush(): THREE.BufferGeometry {
  return merge([
    blob('#6A7A3A', mat([0, 0.17, 0], [0.25, 0.21, 0.25]), 21),
    blob('#5E6E32', mat([0.19, 0.13, 0.06], [0.18, 0.15, 0.18]), 22),
    blob('#76863E', mat([-0.14, 0.14, -0.09], [0.17, 0.14, 0.17]), 23),
    blob('#829246', mat([0.04, 0.24, 0.08], [0.14, 0.12, 0.14]), 24),
  ]);
}

function rock(): THREE.BufferGeometry {
  return merge([
    part(new THREE.IcosahedronGeometry(0.3, 1), '#B4ADA2', mat([0, 0.14, 0], [1.05, 0.72, 0.88]), 0.28, 9),
    part(new THREE.IcosahedronGeometry(0.18, 1), '#9E978C', mat([0.2, 0.09, 0.1], [1.0, 0.65, 0.85], [0.2, 0.5, -0.15]), 0.25, 10),
    part(new THREE.DodecahedronGeometry(0.12, 0), '#C2BBB0', mat([-0.18, 0.06, 0.14], [1.1, 0.6, 0.9]), 0.22, 11),
  ]);
}

function olive(): THREE.BufferGeometry {
  const bark = '#6B5E4C';
  const barkDark = '#564A3B';
  return merge([
    part(cyl(0.07, 0.13, 0.22, 8), barkDark, mat([0, 0.11, 0]), 0.16, 3),
    part(cyl(0.055, 0.095, 0.55, 8), bark, mat([0, 0.29, 0], [1, 1, 1], [0, 0, 0.2]), 0.18, 4),
    part(cyl(0.035, 0.055, 0.42, 7), bark, mat([0.12, 0.6, 0], [1, 1, 1], [0, 0, -0.52])),
    part(cyl(0.032, 0.05, 0.38, 7), bark, mat([-0.1, 0.58, 0.06], [1, 1, 1], [0.3, 0, 0.48])),
    blob('#8C9A6C', mat([0.05, 0.86, 0], [0.44, 0.28, 0.42]), 31),
    blob('#7E8E62', mat([0.3, 0.76, 0.1], [0.28, 0.2, 0.28]), 32),
    blob('#96A276', mat([-0.22, 0.79, -0.08], [0.27, 0.2, 0.27]), 33),
    blob('#A2AE84', mat([0.02, 0.98, 0.06], [0.26, 0.16, 0.25]), 34),
  ]);
}

function cypress(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.04, 0.065, 0.32, 8), '#5A4632', mat([0, 0.16, 0])),
    blob('#2A4428', mat([0, 0.68, 0], [0.24, 0.46, 0.24]), 41, 2, 0.15),
    blob('#335030', mat([0, 1.12, 0], [0.19, 0.48, 0.19]), 42, 2, 0.14),
    blob('#3A5A36', mat([0, 1.52, 0], [0.11, 0.32, 0.11]), 43, 2, 0.12),
  ]);
}

function house(): THREE.BufferGeometry {
  return merge([
    part(box(0.68, 0.08, 0.58), '#C8BFA8', mat([0, 0.04, 0])), // stone plinth
    part(box(0.62, 0.46, 0.52), '#F4F0E6', mat([0, 0.27, 0])),
    part(box(0.66, 0.05, 0.56), '#E6DFD0', mat([0, 0.51, 0])),
    part(cone(0.52, 0.28, 4), '#C2603C', mat([0.0, 0.67, 0], [1, 1, 0.84], [0, Math.PI / 4, 0])),
    part(box(0.1, 0.18, 0.1), '#E6DFD0', mat([-0.18, 0.68, -0.08])), // chimney
    part(box(0.12, 0.04, 0.12), '#C2603C', mat([-0.18, 0.78, -0.08])),
    part(box(0.13, 0.24, 0.03), '#2E6EA0', mat([0.12, 0.16, 0.265])), // door
    part(box(0.18, 0.04, 0.1), '#D8CEBC', mat([0.12, 0.02, 0.31])), // doorstep
    part(box(0.12, 0.12, 0.03), '#FFE29A', mat([-0.15, 0.32, 0.265])), // lit window
    part(box(0.04, 0.13, 0.035), '#2E6EA0', mat([-0.23, 0.32, 0.265])), // shutters
    part(box(0.04, 0.13, 0.035), '#2E6EA0', mat([-0.07, 0.32, 0.265])),
    part(box(0.03, 0.11, 0.12), '#2E6EA0', mat([0.315, 0.31, 0])),
    // Climbing bougainvillea bush at corner
    blob('#4E6E3A', mat([-0.28, 0.22, 0.26], [0.1, 0.16, 0.08]), 42),
    blob('#D84A7E', mat([-0.28, 0.32, 0.28], [0.09, 0.1, 0.07]), 43),
  ]);
}

function flatHouse(): THREE.BufferGeometry {
  return merge([
    part(box(0.56, 0.07, 0.54), '#C8BFA8', mat([0, 0.035, 0])),
    part(box(0.52, 0.4, 0.5), '#F6F2EA', mat([0, 0.24, 0])),
    part(box(0.56, 0.05, 0.54), '#E8E2D4', mat([0, 0.45, 0])),
    part(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#2F7EC0', mat([0.06, 0.47, 0])),
    part(cyl(0.015, 0.015, 0.09, 4), '#E8B84A', mat([0.06, 0.66, 0])),
    part(box(0.12, 0.22, 0.03), '#2F7EC0', mat([-0.1, 0.15, 0.255])),
    part(box(0.1, 0.1, 0.03), '#FFE29A', mat([0.12, 0.3, 0.255])),
    // Side terrace arch
    part(box(0.24, 0.26, 0.36), '#F2ECE0', mat([0.36, 0.17, -0.04])),
    part(box(0.26, 0.04, 0.38), '#2F7EC0', mat([0.36, 0.31, -0.04])),
  ]);
}

function palm(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < 6; i++) {
    const h = 0.28;
    const tilt = 0.065 * i;
    parts.push(part(cyl(0.042 - i * 0.003, 0.058 - i * 0.003, h, 7), i % 2 ? '#8A6A48' : '#7A5C3E', mat([x, y + h / 2, 0], [1, 1, 1], [0, 0, -tilt])));
    x += Math.sin(tilt) * h;
    y += Math.cos(tilt) * h * 0.97;
  }
  // Clustered coconuts under crown
  for (let c = 0; c < 3; c++) {
    const ca = (c / 3) * Math.PI * 2 + 0.4;
    parts.push(part(new THREE.SphereGeometry(0.052, 6, 5), '#5E4024', mat([x + Math.cos(ca) * 0.06, y - 0.05, Math.sin(ca) * 0.06])));
  }
  // Gracefully arching 2-segment tropical palm fronds
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.14;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const shadeA = i % 2 ? '#4D7E2E' : '#5E9036';
    const shadeB = i % 2 ? '#689C3E' : '#76AA48';
    // Inner rising arc
    parts.push(
      part(cone(0.10, 0.46, 3), shadeA, mat([x + ca * 0.19, y + 0.07, sa * 0.19], [1, 1, 0.22], [sa * 1.15, -a, -ca * 1.15]))
    );
    // Outer drooping tip
    parts.push(
      part(cone(0.085, 0.46, 3), shadeB, mat([x + ca * 0.50, y - 0.04, sa * 0.50], [1, 1, 0.2], [sa * 2.15, -a, -ca * 2.15]))
    );
  }
  return merge(parts);
}

function yurt(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.46, 0.46, 0.32, 14), '#EEE6D4', mat([0, 0.16, 0])),
    part(cone(0.52, 0.3, 14), '#E2D6BE', mat([0, 0.47, 0])),
    part(cyl(0.47, 0.47, 0.05, 14), '#B23A2A', mat([0, 0.28, 0])),
    part(box(0.16, 0.22, 0.04), '#C2563A', mat([0, 0.11, 0.46])),
  ]);
}

function dome(): THREE.BufferGeometry {
  // Samarkand / Registan-style madrasa & caravanserai with high pishtaq portal, turquoise mosaic trim, and twin minarets
  const parts: THREE.BufferGeometry[] = [
    part(box(1.5, 0.1, 1.45), '#B89E74', mat([0, 0.05, 0])), // plinth
    part(box(1.36, 0.58, 1.32), '#D9C29A', mat([0, 0.36, 0])),
    part(box(1.42, 0.07, 1.38), '#2FA3A3', mat([0, 0.66, 0])), // mosaic frieze
    // High iwan portal (pishtaq) on front (+Z)
    part(box(0.68, 0.88, 0.18), '#DEC8A0', mat([0, 0.48, 0.66])),
    part(box(0.58, 0.78, 0.2), '#247A84', mat([0, 0.46, 0.66])), // turquoise tile frame
    part(box(0.46, 0.06, 0.21), '#E8B84A', mat([0, 0.82, 0.66])), // gold calligraphy band
    part(box(0.36, 0.52, 0.22), '#4A2E1B', mat([0, 0.28, 0.67])), // deep arched niche
    // Tiled drum + ribbed azure dome
    part(cyl(0.42, 0.44, 0.28, 16), '#247A84', mat([0, 0.8, -0.05])),
    part(cyl(0.43, 0.43, 0.05, 16), '#E8B84A', mat([0, 0.91, -0.05])),
    part(new THREE.SphereGeometry(0.44, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), '#2FA3A3', mat([0, 0.94, -0.05], [1, 1.28, 1])),
    part(cyl(0.02, 0.03, 0.22, 6), '#E8B84A', mat([0, 1.56, -0.05])),
  ];
  // Twin corner minarets with muqarnas balconies
  for (const sgn of [-1, 1]) {
    const mx = sgn * 0.66;
    const mz = 0.64;
    parts.push(part(cyl(0.11, 0.15, 1.35, 10), '#D9C29A', mat([mx, 0.72, mz])));
    parts.push(part(cyl(0.13, 0.13, 0.07, 10), '#2FA3A3', mat([mx, 1.15, mz])));
    parts.push(part(cyl(0.16, 0.13, 0.09, 10), '#C8AE84', mat([mx, 1.4, mz])));
    parts.push(part(cyl(0.09, 0.1, 0.22, 8), '#D9C29A', mat([mx, 1.54, mz])));
    parts.push(part(new THREE.SphereGeometry(0.11, 10, 6), '#2FA3A3', mat([mx, 1.68, mz], [1, 1.2, 1])));
  }
  return merge(parts);
}

function bamboo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(55);
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.22;
    const h = 1.3 + rnd() * 0.8;
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;
    parts.push(part(cyl(0.025, 0.03, h, 5), i % 2 ? '#7EA04C' : '#6E9442', mat([px, h / 2, pz], [1, 1, 1], [(rnd() - 0.5) * 0.15, 0, (rnd() - 0.5) * 0.15])));
    parts.push(blob('#5E8E3A', mat([px, h, pz], [0.16, 0.24, 0.16]), 60 + i, 0, 0.3));
  }
  return merge(parts);
}

function pagoda(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Stepped stone foundation platform + front stairs
    part(box(1.26, 0.14, 1.26), '#8E8678', mat([0, 0.07, 0])),
    part(box(1.12, 0.08, 1.12), '#A29A8C', mat([0, 0.18, 0])),
    part(box(0.32, 0.16, 0.22), '#9A9284', mat([0, 0.08, 0.66])),
  ];
  let y = 0.22;
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const w = 0.88 - i * 0.14;
    const h = 0.38;
    // White plaster core + vermilion timber frame + balcony railing
    parts.push(part(box(w * 0.92, h, w * 0.92), '#F2ECE0', mat([0, y + h / 2, 0])));
    parts.push(part(box(w, h * 0.16, w), '#B8322A', mat([0, y + h * 0.88, 0])));
    parts.push(part(box(w * 1.08, 0.05, w * 1.08), '#B8322A', mat([0, y + 0.03, 0])));
    // Corner red pillars
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
      parts.push(part(box(0.05, h, 0.05), '#B8322A', mat([sx * w * 0.46, y + h / 2, sz * w * 0.46])));
    }
    // Swept two-stage dark slate roof with upturned corner eaves
    const rw = w * 1.06;
    parts.push(part(cone(rw * 0.92, 0.12, 4), '#2A3034', mat([0, y + h + 0.05, 0], [1, 1, 1], [0, Math.PI / 4, 0])));
    parts.push(part(cone(rw * 0.72, 0.16, 4), '#343C40', mat([0, y + h + 0.14, 0], [1, 1, 1], [0, Math.PI / 4, 0])));
    // Golden corner eave tips
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + Math.PI / 4;
      parts.push(part(box(0.08, 0.03, 0.04), '#D4A030', mat([Math.cos(a) * rw * 0.85, y + h + 0.02, Math.sin(a) * rw * 0.85], [1, 1, 1], [0, -a, 0.35])));
    }
    y += h + 0.18;
  }
  // Golden sorin spire with rings
  parts.push(part(cyl(0.025, 0.04, 0.55, 6), '#D4A030', mat([0, y + 0.26, 0])));
  for (let r = 0; r < 4; r++) {
    parts.push(part(cyl(0.06 - r * 0.008, 0.06 - r * 0.008, 0.02, 8), '#E8B84A', mat([0, y + 0.14 + r * 0.09, 0])));
  }
  return merge(parts);
}

function jungleTree(): THREE.BufferGeometry {
  const bark = '#5E4C3A';
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.08, 0.16, 2.2, 7), bark, mat([0, 1.1, 0]), 0.1, 3),
    part(cyl(0.04, 0.07, 0.65), bark, mat([0.22, 1.85, 0.05], [1, 1, 1], [0.2, 0, -0.75])),
    part(cyl(0.04, 0.07, 0.6), bark, mat([-0.2, 1.9, -0.08], [1, 1, 1], [-0.25, 0, 0.7])),
  ];
  // Flaring buttress roots at base
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    parts.push(part(box(0.05, 0.55, 0.28), '#4E3E2E', mat([Math.cos(a) * 0.18, 0.24, Math.sin(a) * 0.18], [1, 1, 1], [0, -a, Math.sin(a) * 0.25])));
  }
  // Hanging lianas
  for (const [lx, lz, lh] of [[0.32, 0.12, 1.1], [-0.28, -0.15, 0.95], [0.1, -0.3, 1.0]] as [number, number, number][]) {
    parts.push(part(cyl(0.01, 0.012, lh, 4), '#4A6E2E', mat([lx, 2.0 - lh / 2, lz])));
  }
  parts.push(
    blob('#2E6A2A', mat([0, 2.25, 0], [0.75, 0.4, 0.75]), 71),
    blob('#3A7A30', mat([0.48, 2.08, 0.2], [0.48, 0.3, 0.48]), 72),
    blob('#265E24', mat([-0.42, 2.12, -0.25], [0.52, 0.32, 0.52]), 73),
    blob('#347232', mat([0.1, 2.55, -0.15], [0.45, 0.28, 0.45]), 74),
  );
  return merge(parts);
}

function fern(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(part(cone(0.07, 0.55, 3), i % 2 ? '#3E7A2E' : '#4A8A34', mat([Math.cos(a) * 0.18, 0.12, Math.sin(a) * 0.18], [1, 1, 0.2], [Math.sin(a) * 1.2, -a, -Math.cos(a) * 1.2])));
  }
  return merge(parts);
}

function fynbos(): THREE.BufferGeometry {
  return merge([
    blob('#6E8A4A', mat([0, 0.15, 0], [0.24, 0.18, 0.24]), 81),
    blob('#7E9450', mat([0.16, 0.12, 0.1], [0.15, 0.13, 0.15]), 82),
    part(new THREE.SphereGeometry(0.06, 6, 4), '#E86A8A', mat([0.05, 0.32, 0.05])),
    part(new THREE.SphereGeometry(0.05, 6, 4), '#F2A23A', mat([-0.12, 0.27, 0.04])),
    part(new THREE.SphereGeometry(0.05, 6, 4), '#E86A8A', mat([0.18, 0.24, -0.08])),
  ]);
}

function lighthouse(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const r0 = 0.32 - i * 0.035;
    parts.push(part(cyl(r0 - 0.035, r0, 0.42, 12), i % 2 ? '#C2362E' : '#F4F0E8', mat([0, 0.21 + i * 0.42, 0])));
  }
  const top = bands * 0.42;
  parts.push(part(cyl(0.24, 0.24, 0.06, 12), '#2E3434', mat([0, top + 0.03, 0])));
  parts.push(part(cyl(0.14, 0.14, 0.24, 8), '#FFE9A0', mat([0, top + 0.18, 0])));
  parts.push(part(cone(0.2, 0.2, 12), '#2E3434', mat([0, top + 0.4, 0])));
  parts.push(part(box(0.7, 0.36, 0.5), '#F4F0E8', mat([0.45, 0.18, 0])));
  parts.push(part(box(0.74, 0.06, 0.54), '#C2362E', mat([0.45, 0.38, 0])));
  return merge(parts);
}

function eucalyptus(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.05, 0.09, 1.5, 6), '#DCD4C6', mat([0, 0.75, 0], [1, 1, 1], [0, 0, 0.08]), 0.08, 2),
    part(cyl(0.03, 0.05, 0.6), '#DCD4C6', mat([0.18, 1.2, 0], [1, 1, 1], [0, 0, -0.7])),
    blob('#8A9A7A', mat([0.05, 1.6, 0], [0.42, 0.3, 0.42]), 91),
    blob('#7E8E6E', mat([0.4, 1.4, 0.1], [0.28, 0.22, 0.28]), 92),
  ]);
}

function monolith(): THREE.BufferGeometry {
  // Uluru-like inselberg: long loaf with a flat-ish crown, steep flanks, vertical gullies and caves
  const profileTop = [
    [0, 1.42], [0.45, 1.4], [0.72, 1.33], [0.86, 1.18], [0.94, 0.9], [0.98, 0.5], [1.02, 0.12], [1.06, -0.1],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  // Reverse profile (bottom-to-top) so LatheGeometry winds triangles with outward-facing normals
  const profile = [...profileTop].reverse();
  const capProfile = profileTop.slice(0, 4).reverse();
  const body = new THREE.LatheGeometry(profile, 20);
  const parts = [part(body, '#B4502A', mat([0, 0, 0], [3.2, 1, 1.55]), 0.06, 17)];
  // Crown weathering (darker cap streaks)
  parts.push(part(new THREE.LatheGeometry(capProfile, 20), '#9A4222', mat([0, 0.015, 0], [3.0, 1, 1.42]), 0.05, 18));
  // Vertical gullies down both long flanks
  for (let i = 0; i < 7; i++) {
    const x = -2.1 + i * 0.7;
    const zEdge = 1.52 * Math.sqrt(Math.max(0.08, 1 - (x / 3.15) ** 2)) - 0.06;
    for (const sgn of [1, -1]) {
      parts.push(part(box(0.08, 0.96, 0.12), '#7E3016', mat([x, 0.54, sgn * zEdge], [1, 1, 1], [sgn * 0.18, 0, 0])));
    }
  }
  // Shallow caves at the base
  for (const [x, z] of [[-1.6, 1.38], [0.9, 1.45], [2.2, -1.05]]) {
    parts.push(blob('#5A2410', mat([x, 0.22, z], [0.32, 0.2, 0.12]), 19 + x, 1, 0.2));
  }
  // Fallen boulders around the skirt
  for (let i = 0; i < 6; i++) {
    const a = i * 1.07 + 0.3;
    parts.push(blob('#A84A26', mat([Math.cos(a) * 3.5, 0.08, Math.sin(a) * 1.85], [0.24, 0.18, 0.22]), 30 + i));
  }
  return merge(parts);
}

function redwood(): THREE.BufferGeometry {
  const parts = [
    part(cyl(0.14, 0.24, 0.45, 10), '#68321C', mat([0, 0.22, 0]), 0.08, 29),
    part(cyl(0.09, 0.17, 2.8, 10), '#7A3E26', mat([0, 1.4, 0]), 0.05, 30),
  ];
  for (let i = 0; i < 6; i++) {
    const y = 1.2 + i * 0.36;
    const r = 0.64 - i * 0.085;
    parts.push(part(cone(r, 0.56, 12), i % 2 ? '#2B482C' : '#355638', mat([0, y, 0]), 0.09, 31 + i));
    parts.push(part(cone(r * 0.92, 0.42, 10), '#3E6240', mat([0, y + 0.12, 0], [1, 1, 1], [0, 0.3, 0]), 0.08, 41 + i));
  }
  return merge(parts);
}

function spruce(): THREE.BufferGeometry {
  const parts = [part(cyl(0.04, 0.08, 0.42, 8), '#4A3626', mat([0, 0.21, 0]))];
  for (let i = 0; i < 5; i++) {
    const r = 0.44 - i * 0.072;
    const y = 0.42 + i * 0.25;
    parts.push(part(cone(r, 0.5, 11), i % 2 ? '#24443A' : '#2C4E40', mat([0, y, 0]), 0.1, 40 + i));
    parts.push(part(cone(r * 0.88, 0.36, 9), '#325848', mat([0, y + 0.09, 0], [1, 1, 1], [0, 0.35, 0]), 0.08, 60 + i));
  }
  return merge(parts);
}

function snowSpruce(): THREE.BufferGeometry {
  const parts = [part(cyl(0.04, 0.08, 0.42, 8), '#4A3626', mat([0, 0.21, 0]))];
  for (let i = 0; i < 5; i++) {
    const r = 0.44 - i * 0.072;
    const y = 0.42 + i * 0.25;
    parts.push(part(cone(r, 0.5, 11), '#2C4E40', mat([0, y, 0]), 0.1, 50 + i));
    parts.push(part(cone(r * 0.78, 0.22, 11), '#F2F6FA', mat([0, y + 0.15, 0]), 0.06, 70 + i));
  }
  return merge(parts);
}

function ruins(): THREE.BufferGeometry {
  // Machu Picchu-style terraced Incan stone sanctuary with trapezoidal doorway, stepped retaining walls & Intihuatana sundial
  const parts: THREE.BufferGeometry[] = [
    part(box(2.2, 0.22, 1.3), '#6E685C', mat([0, 0.06, 0.1])),
    part(box(1.85, 0.18, 1.0), '#7E7668', mat([0, 0.24, 0.05])),
    part(box(1.82, 0.05, 0.96), '#6A7E4A', mat([0, 0.34, 0.05])), // grassy terrace top
    // Central stone stairway
    part(box(0.38, 0.24, 0.36), '#948C7C', mat([0, 0.12, 0.62])),
    part(box(0.34, 0.18, 0.24), '#9E9686', mat([0, 0.26, 0.48])),
  ];
  const rnd = mulberry32(99);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3 - (i % 2); j++) {
      parts.push(
        part(
          box(0.32, 0.18, 0.24),
          (i + j) % 2 ? '#8E8676' : '#A29A88',
          mat([i * 0.33 - 0.82, 0.42 + j * 0.19, -0.22 + (rnd() - 0.5) * 0.04], [1, 1, 1], [0, (rnd() - 0.5) * 0.06, 0]),
        ),
      );
    }
  }
  // Trapezoidal Incan temple gateway on the front right
  parts.push(part(box(0.26, 0.78, 0.24), '#9E9684', mat([0.52, 0.72, 0.28], [1, 1, 1], [0, 0, 0.08])));
  parts.push(part(box(0.26, 0.78, 0.24), '#9E9684', mat([-0.12, 0.72, 0.28], [1, 1, 1], [0, 0, -0.08])));
  parts.push(part(box(0.96, 0.2, 0.28), '#888072', mat([0.2, 1.16, 0.28])));
  // Intihuatana carved sundial monolith on left terrace
  parts.push(part(box(0.36, 0.18, 0.36), '#8A8274', mat([-0.58, 0.42, 0.18])));
  parts.push(part(box(0.16, 0.28, 0.14), '#A8A090', mat([-0.58, 0.62, 0.18], [1, 1, 1], [0, 0.3, 0])));
  return merge(parts);
}

function iceShard(): THREE.BufferGeometry {
  return merge([
    part(new THREE.OctahedronGeometry(0.3, 0), '#D6ECF8', mat([0, 0.4, 0], [0.7, 1.6, 0.6], [0.1, 0, 0.1]), 0.2, 3),
    part(new THREE.OctahedronGeometry(0.2, 0), '#BFE0F2', mat([0.22, 0.22, 0.1], [0.7, 1.4, 0.6], [0, 0, -0.4]), 0.2, 4),
  ]);
}

function cabin(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) parts.push(part(cyl(0.06, 0.06, 0.95, 6), i % 2 ? '#6A4A30' : '#5E4028', mat([0, 0.07 + i * 0.12, 0.3], [1, 1, 1], [0, 0, Math.PI / 2])));
  for (let i = 0; i < 4; i++) parts.push(part(cyl(0.06, 0.06, 0.95, 6), i % 2 ? '#6A4A30' : '#5E4028', mat([0, 0.07 + i * 0.12, -0.3], [1, 1, 1], [0, 0, Math.PI / 2])));
  parts.push(part(box(0.9, 0.48, 0.6), '#5E4028', mat([0, 0.24, 0])));
  parts.push(part(box(1.05, 0.05, 0.42), '#3A3A3A', mat([0, 0.6, 0.17], [1, 1, 1], [0.6, 0, 0])));
  parts.push(part(box(1.05, 0.05, 0.42), '#3A3A3A', mat([0, 0.6, -0.17], [1, 1, 1], [-0.6, 0, 0])));
  parts.push(part(box(0.12, 0.3, 0.12), '#6E6E6E', mat([0.3, 0.75, 0])));
  parts.push(part(box(0.14, 0.12, 0.03), '#FFD27A', mat([0.2, 0.28, 0.305])));
  return merge(parts);
}

function station(): THREE.BufferGeometry {
  // Polar science station: elevated main module on stilts, radome, solar array, fuel tank & communications mast
  const parts: THREE.BufferGeometry[] = [
    part(box(1.08, 0.44, 0.64), '#E0602A', mat([0, 0.38, 0])),
    part(box(1.12, 0.05, 0.68), '#F0F4F8', mat([0, 0.62, 0])), // snow-capped roof
    part(box(0.72, 0.12, 0.03), '#FFE29A', mat([0, 0.42, 0.325])), // warm lit panoramic window
    part(box(0.18, 0.26, 0.04), '#3A4652', mat([-0.36, 0.32, 0.325])),
    // Steel hydraulic legs
    part(box(0.08, 0.22, 0.08), '#4A525A', mat([-0.44, 0.09, 0.24])),
    part(box(0.08, 0.22, 0.08), '#4A525A', mat([0.44, 0.09, 0.24])),
    part(box(0.08, 0.22, 0.08), '#4A525A', mat([-0.44, 0.09, -0.24])),
    part(box(0.08, 0.22, 0.08), '#4A525A', mat([0.44, 0.09, -0.24])),
    // Geodesic radome on a base ring + corridor link
    part(box(0.3, 0.2, 0.22), '#C8D0D8', mat([0.62, 0.28, 0])),
    part(cyl(0.36, 0.38, 0.12, 14), '#8A949E', mat([0.95, 0.06, 0])),
    part(new THREE.SphereGeometry(0.35, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), '#F4F8FC', mat([0.95, 0.12, 0])),
    // Communications mast + radar dish
    part(cyl(0.018, 0.022, 0.92, 5), '#D0D6DC', mat([-0.3, 1.02, 0])),
    part(box(0.06, 0.06, 0.42), '#E0602A', mat([-0.3, 1.32, 0])),
    // Solar panel wing on the left (-X)
    part(cyl(0.02, 0.02, 0.28, 5), '#5A626A', mat([-0.78, 0.14, 0.12])),
    part(box(0.42, 0.025, 0.32), '#1E3F66', mat([-0.78, 0.28, 0.12], [1, 1, 1], [0.45, 0, 0])),
    // Silver fuel tank behind
    part(cyl(0.14, 0.14, 0.48, 10), '#C8D0D6', mat([-0.75, 0.18, -0.22], [1, 1, 1], [0, 0, Math.PI / 2])),
  ];
  return merge(parts);
}

function geyser(): THREE.BufferGeometry {
  // Multi-tiered travertine hot-spring pools (turquoise, emerald & ochre mineral rims)
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.92, 1.08, 0.1, 16), '#C9A874', mat([0, 0.03, 0]), 0.06, 1),
    part(cyl(0.72, 0.85, 0.12, 16), '#D8BE8E', mat([0, 0.08, 0]), 0.05, 2),
    part(cyl(0.54, 0.54, 0.03, 16), '#3AB8C8', mat([0, 0.15, 0])),
    // Second lower terrace pool
    part(cyl(0.5, 0.6, 0.09, 14), '#C49A62', mat([0.62, 0.02, 0.32]), 0.06, 3),
    part(cyl(0.38, 0.38, 0.03, 14), '#54C8B4', mat([0.62, 0.07, 0.32])),
    // Third upper pool
    part(cyl(0.38, 0.46, 0.14, 12), '#DEC698', mat([-0.48, 0.09, -0.28]), 0.05, 4),
    part(cyl(0.28, 0.28, 0.03, 12), '#2E9EB8', mat([-0.48, 0.17, -0.28])),
  ];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    parts.push(part(new THREE.DodecahedronGeometry(0.13, 0), i % 2 ? '#9A8E80' : '#B89E7A', mat([Math.cos(a) * 0.78, 0.1, Math.sin(a) * 0.78]), 0.3, i));
  }
  return merge(parts);
}

function giraffe(): THREE.BufferGeometry {
  const fur = '#D9A65A';
  return merge([
    part(box(0.34, 0.2, 0.14), fur, mat([0, 0.5, 0])),
    part(cyl(0.025, 0.025, 0.4, 4), fur, mat([0.13, 0.22, 0.05])),
    part(cyl(0.025, 0.025, 0.4, 4), fur, mat([0.13, 0.22, -0.05])),
    part(cyl(0.025, 0.025, 0.4, 4), fur, mat([-0.13, 0.22, 0.05])),
    part(cyl(0.025, 0.025, 0.4, 4), fur, mat([-0.13, 0.22, -0.05])),
    part(cyl(0.035, 0.05, 0.5, 5), fur, mat([0.2, 0.78, 0], [1, 1, 1], [0, 0, -0.4])),
    part(box(0.14, 0.07, 0.07), '#C08A44', mat([0.33, 1.02, 0])),
  ]);
}

function boat(): THREE.BufferGeometry {
  return merge([
    part(box(0.7, 0.12, 0.24), '#F2EEE4', mat([0, 0.06, 0])),
    part(box(0.72, 0.04, 0.26), '#2E6EA0', mat([0, 0.12, 0])),
    part(cyl(0.012, 0.012, 0.6, 4), '#5A4632', mat([0, 0.42, 0])),
    part(cone(0.2, 0.46, 3), '#F4EBD8', mat([0.08, 0.42, 0], [1, 1, 0.05], [0, 0, 0])),
  ]);
}

// --- Day-2 detail props ------------------------------------------------------

function boma(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === 1) continue; // gate gap
    const a = (i / n) * Math.PI * 2;
    parts.push(blob(i % 2 ? '#7A6A44' : '#6E5E3A', mat([Math.cos(a) * 1.1, 0.12, Math.sin(a) * 1.1], [0.16, 0.13, 0.12]), 100 + i, 0, 0.35));
  }
  return merge(parts);
}

function termiteMound(): THREE.BufferGeometry {
  return merge([
    part(cone(0.18, 0.7, 7), '#B07A4A', mat([0, 0.35, 0]), 0.18, 3),
    part(cone(0.08, 0.35, 6), '#A06A3E', mat([0.12, 0.17, 0.05]), 0.2, 4),
  ]);
}

function well(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.22, 0.24, 0.26, 10), '#B8A07A', mat([0, 0.13, 0]), 0.05, 2),
    part(cyl(0.17, 0.17, 0.02, 10), '#2E5A6A', mat([0, 0.25, 0])),
    part(cyl(0.015, 0.015, 0.5, 4), '#5A4028', mat([0.2, 0.45, 0])),
    part(cyl(0.015, 0.015, 0.5, 4), '#5A4028', mat([-0.2, 0.45, 0])),
    part(cone(0.32, 0.18, 4), '#8A4A2A', mat([0, 0.76, 0], [1, 1, 0.6], [0, Math.PI / 4, 0])),
  ]);
}

function bedouinTent(): THREE.BufferGeometry {
  return merge([
    part(box(1.0, 0.04, 0.7), '#3A2A22', mat([0, 0.42, 0], [1, 1, 1], [0, 0, 0])),
    part(box(1.0, 0.36, 0.03), '#4A3426', mat([0, 0.24, -0.34], [1, 1, 1], [0.15, 0, 0])),
    part(box(0.03, 0.4, 0.7), '#4A3426', mat([-0.5, 0.2, 0])),
    part(cyl(0.015, 0.015, 0.46, 4), '#7A5A3A', mat([0.48, 0.23, 0.33])),
    part(cyl(0.015, 0.015, 0.46, 4), '#7A5A3A', mat([-0.1, 0.23, 0.33])),
    part(box(0.7, 0.02, 0.5), '#B23A2A', mat([0.05, 0.01, 0.05])),
  ]);
}

function marketStall(): THREE.BufferGeometry {
  const parts = [
    part(box(0.6, 0.24, 0.32), '#8A6A44', mat([0, 0.12, 0])),
    part(cyl(0.012, 0.012, 0.6, 4), '#5A4028', mat([0.28, 0.3, 0.15])),
    part(cyl(0.012, 0.012, 0.6, 4), '#5A4028', mat([-0.28, 0.3, 0.15])),
    part(cyl(0.012, 0.012, 0.6, 4), '#5A4028', mat([0.28, 0.3, -0.15])),
    part(cyl(0.012, 0.012, 0.6, 4), '#5A4028', mat([-0.28, 0.3, -0.15])),
  ];
  for (let i = 0; i < 5; i++) parts.push(part(box(0.13, 0.02, 0.4), i % 2 ? '#F2E6CC' : '#C2362E', mat([-0.26 + i * 0.13, 0.62, 0], [1, 1, 1], [0.15, 0, 0])));
  const goods = ['#E8A030', '#C2362E', '#6E8A3A', '#E8C24A'];
  for (let i = 0; i < 4; i++) parts.push(part(new THREE.SphereGeometry(0.06, 6, 4), goods[i], mat([-0.2 + i * 0.13, 0.27, 0.02])));
  return merge(parts);
}

function kite(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.01, 0.012, 0.3, 4), '#5A4028', mat([0, 0.15, 0])),
    part(cyl(0.003, 0.003, 2.2, 3), '#F2EEE4', mat([0.55, 1.2, 0], [1, 1, 1], [0, 0, -0.45])),
    part(new THREE.OctahedronGeometry(0.2, 0), '#C2362E', mat([1.05, 2.25, 0], [1, 1.4, 0.06])),
    part(box(0.01, 0.5, 0.01), '#2FA3A3', mat([1.05, 1.9, 0])),
  ]);
}

function watchtower(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.3, 0.38, 1.4, 8), '#C8AE84', mat([0, 0.7, 0]), 0.05, 6),
    part(cyl(0.36, 0.36, 0.14, 8), '#B89A70', mat([0, 1.46, 0])),
    part(cone(0.42, 0.5, 8), '#2FA3A3', mat([0, 1.78, 0])),
    part(box(0.12, 0.2, 0.04), '#3A2618', mat([0, 1.1, 0.34])),
  ]);
}

function stoneLantern(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.07, 0.09, 0.06, 6), '#8E8E86', mat([0, 0.03, 0])),
    part(cyl(0.035, 0.035, 0.22, 6), '#8E8E86', mat([0, 0.17, 0])),
    part(box(0.14, 0.1, 0.14), '#9A9A90', mat([0, 0.33, 0])),
    part(box(0.08, 0.06, 0.15), '#FFD27A', mat([0, 0.33, 0])),
    part(cone(0.14, 0.1, 4), '#7E7E76', mat([0, 0.43, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
  ]);
}

function archBridge(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = -0.9 + t * 1.8;
    const y = Math.sin(t * Math.PI) * 0.32;
    parts.push(part(box(0.22, 0.05, 0.4), '#B8322A', mat([x, y + 0.05, 0], [1, 1, 1], [0, 0, -Math.cos(t * Math.PI) * 0.5])));
    if (i % 2 === 0) {
      parts.push(part(cyl(0.012, 0.012, 0.2, 4), '#B8322A', mat([x, y + 0.15, 0.19])));
      parts.push(part(cyl(0.012, 0.012, 0.2, 4), '#B8322A', mat([x, y + 0.15, -0.19])));
    }
  }
  return merge(parts);
}

function torii(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.05, 0.06, 1.1, 8), '#C2362E', mat([-0.45, 0.55, 0])),
    part(cyl(0.05, 0.06, 1.1, 8), '#C2362E', mat([0.45, 0.55, 0])),
    part(box(1.3, 0.08, 0.12), '#2A2A2A', mat([0, 1.14, 0])),
    part(box(1.1, 0.06, 0.08), '#C2362E', mat([0, 0.95, 0])),
  ]);
}

function pier(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) parts.push(part(box(0.18, 0.03, 0.5), i % 2 ? '#8A6A48' : '#7A5C3E', mat([i * 0.19, 0.25, 0])));
  for (let i = 0; i < 4; i++) {
    parts.push(part(cyl(0.025, 0.025, 0.7, 5), '#5A4028', mat([i * 0.5, -0.05, 0.22])));
    parts.push(part(cyl(0.025, 0.025, 0.7, 5), '#5A4028', mat([i * 0.5, -0.05, -0.22])));
  }
  return merge(parts);
}

function vine(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.012, 0.012, 0.36, 4), '#6A5238', mat([0, 0.18, 0])),
    blob('#5E7E32', mat([0, 0.3, 0], [0.13, 0.12, 0.08]), 210, 1, 0.3),
    part(new THREE.SphereGeometry(0.03, 5, 3), '#5A2A4A', mat([0.05, 0.22, 0.06])),
  ]);
}

function lavender(): THREE.BufferGeometry {
  return merge([
    blob('#7A8A6A', mat([0, 0.07, 0], [0.13, 0.07, 0.13]), 220, 0, 0.2),
    blob('#8A6AC2', mat([0, 0.15, 0], [0.11, 0.06, 0.11]), 221, 0, 0.3),
  ]);
}

function teaBush(): THREE.BufferGeometry {
  return merge([blob('#4E7E3A', mat([0, 0.1, 0], [0.16, 0.1, 0.16]), 230, 1, 0.15)]);
}

function windmillTower(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.26, 0.32, 1.0, 12), '#F6F2EA', mat([0, 0.5, 0])),
    part(cone(0.32, 0.3, 12), '#A8562E', mat([0, 1.15, 0])),
    part(box(0.14, 0.24, 0.04), '#2E6EA0', mat([0, 0.12, 0.3])),
  ]);
}

/** Windmill sails (rotor). Rotates around local X. */
export function windmillSails(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [part(cyl(0.04, 0.04, 0.1, 6), '#5A4028', mat([0, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]))];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    parts.push(part(box(0.02, 0.7, 0.02), '#5A4028', mat([0.04, Math.cos(a) * 0.35, Math.sin(a) * 0.35], [1, 1, 1], [a, 0, 0])));
    parts.push(part(box(0.01, 0.55, 0.16), '#F4EBD8', mat([0.05, Math.cos(a) * 0.42, Math.sin(a) * 0.42], [1, 1, 1], [a, 0, 0])));
  }
  return merge(parts);
}

function windpumpTower(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[0.18, 0.18], [-0.18, 0.18], [0.18, -0.18], [-0.18, -0.18]] as [number, number][]) {
    parts.push(part(cyl(0.012, 0.012, 1.7, 4), '#8A8A86', mat([x * 0.55, 0.85, z * 0.55], [1, 1, 1], [z * 0.12, 0, -x * 0.12])));
  }
  parts.push(part(box(0.1, 0.06, 0.1), '#6A6A66', mat([0, 1.72, 0])));
  parts.push(part(cyl(0.3, 0.3, 0.3, 10), '#7A7A76', mat([0.6, 0.15, 0])));
  parts.push(part(box(0.3, 0.12, 0.02), '#B8714A', mat([-0.2, 1.75, 0])));
  return merge(parts);
}

/** Aussie windpump fan. Rotates around local X. */
export function windpumpFan(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.push(part(box(0.01, 0.26, 0.07), '#C8C8C4', mat([0, Math.cos(a) * 0.18, Math.sin(a) * 0.18], [1, 1, 1], [a, 0.3, 0])));
  }
  return merge(parts);
}

function totemPole(): THREE.BufferGeometry {
  const cols = ['#B8322A', '#2E6A5A', '#E8B44A', '#2A2A2A'];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    parts.push(part(cyl(0.11, 0.12, 0.3, 8), i % 2 ? '#8A5A3A' : '#7A4A2E', mat([0, 0.15 + i * 0.3, 0])));
    parts.push(part(box(0.1, 0.06, 0.03), cols[i % 4], mat([0, 0.2 + i * 0.3, 0.11])));
  }
  parts.push(part(box(0.7, 0.08, 0.1), '#2E6A5A', mat([0, 1.4, 0])));
  return merge(parts);
}

function logPile(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      parts.push(part(cyl(0.06, 0.06, 0.6, 7), '#7A5232', mat([0, 0.06 + row * 0.1, (i - (2 - row) / 2) * 0.12], [1, 1, 1], [0, 0, Math.PI / 2])));
    }
  }
  return merge(parts);
}

function canoe(): THREE.BufferGeometry {
  return merge([blob('#B8714A', mat([0, 0.04, 0], [0.4, 0.06, 0.09]), 240, 1, 0.02), part(box(0.02, 0.02, 0.4), '#5A4028', mat([0.1, 0.1, 0], [1, 1, 1], [0.3, 0, 0]))]);
}

function staveChurch(): THREE.BufferGeometry {
  // Borgund-style Norwegian stave church with multi-tiered shingle roofs, dragon-head gables & glowing windows
  const wood = '#5A3E28';
  const darkWood = '#3E2A1B';
  const roof = '#262A2E';
  const parts: THREE.BufferGeometry[] = [
    part(box(1.06, 0.1, 0.84), '#7A7670', mat([0, 0.05, 0])), // stone foundation
    part(box(0.96, 0.32, 0.74), darkWood, mat([0, 0.24, 0])), // outer gallery (svalgang)
    part(cone(0.76, 0.28, 4), roof, mat([0, 0.52, 0], [1, 1, 0.8], [0, Math.PI / 4, 0])),
    part(box(0.68, 0.46, 0.52), wood, mat([0, 0.58, 0])), // raised nave
    part(cone(0.56, 0.42, 4), roof, mat([0, 0.98, 0], [1, 1, 0.8], [0, Math.PI / 4, 0])),
    part(box(0.38, 0.32, 0.38), wood, mat([0, 1.18, 0])), // bell turret
    part(cone(0.32, 0.58, 4), roof, mat([0, 1.6, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
    // Carved portal + warm glowing windows
    part(box(0.22, 0.3, 0.08), darkWood, mat([0, 0.22, 0.38])),
    part(cone(0.2, 0.18, 4), roof, mat([0, 0.44, 0.4], [1, 1, 0.6], [0, Math.PI / 4, 0])),
    part(box(0.14, 0.24, 0.03), '#24160E', mat([0, 0.19, 0.425])),
    part(box(0.09, 0.1, 0.03), '#FFD07A', mat([-0.24, 0.28, 0.375])),
    part(box(0.09, 0.1, 0.03), '#FFD07A', mat([0.24, 0.28, 0.375])),
  ];
  // Dragon-head finials projecting from roof peaks
  for (const sgn of [-1, 1]) {
    parts.push(part(box(0.18, 0.04, 0.03), '#D4A030', mat([sgn * 0.44, 1.12, 0], [1, 1, 1], [0, 0, sgn * 0.55])));
    parts.push(part(box(0.14, 0.035, 0.03), '#D4A030', mat([sgn * 0.26, 1.82, 0], [1, 1, 1], [0, 0, sgn * 0.6])));
  }
  return merge(parts);
}

function stoneWall(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(17);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) parts.push(part(box(0.2, 0.12, 0.16), (i + j) % 2 ? '#8E8676' : '#9E9684', mat([i * 0.19 - 0.6 + (j ? 0.09 : 0), 0.06 + j * 0.12, (rnd() - 0.5) * 0.03])));
  return merge(parts);
}

function ropeBridge(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Two sturdy stone cliff abutments/crags at each end so the bridge never floats in mid-air
  for (const sgn of [-1, 1]) {
    parts.push(
      blob('#7A7468', mat([sgn * 1.55, -0.05, 0], [0.46, 0.52, 0.42]), 300 + sgn, 1, 0.25),
      part(box(0.42, 0.36, 0.52), '#8E8676', mat([sgn * 1.46, 0.22, 0])),
    );
  }
  const n = 14;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = -1.35 + t * 2.7;
    const y = 0.36 - Math.sin(t * Math.PI) * 0.22;
    parts.push(part(box(0.14, 0.03, 0.38), i % 2 ? '#8A6A44' : '#765836', mat([x, y, 0])));
  }
  for (const z of [0.2, -0.2]) {
    for (let i = 0; i < n - 1; i++) {
      const t = (i + 0.5) / (n - 1);
      parts.push(part(box(0.22, 0.012, 0.012), '#C8B48E', mat([-1.35 + t * 2.7, 0.62 - Math.sin(t * Math.PI) * 0.22, z])));
    }
    parts.push(part(cyl(0.035, 0.04, 0.55, 6), '#5A4028', mat([-1.4, 0.55, z])));
    parts.push(part(cyl(0.035, 0.04, 0.55, 6), '#5A4028', mat([1.4, 0.55, z])));
  }
  return merge(parts);
}

function igloo(): THREE.BufferGeometry {
  return merge([
    part(new THREE.SphereGeometry(0.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#F4F8FC', mat([0, 0, 0])),
    part(cyl(0.14, 0.14, 0.3, 10, ), '#E8F0F6', mat([0.38, 0.1, 0], [1, 1, 1], [0, 0, Math.PI / 2])),
    part(cyl(0.1, 0.1, 0.02, 10), '#5A6A7A', mat([0.53, 0.1, 0], [1, 1, 1], [0, 0, Math.PI / 2])),
  ]);
}

function summitFlag(): THREE.BufferGeometry {
  // Grand summit monument: carved stone & ice cairn plinth, brass compass ring, flag, and orange polar expedition tent
  return merge([
    part(cyl(0.58, 0.68, 0.14, 12), '#7E8A96', mat([0, 0.07, 0]), 0.06, 1),
    part(cyl(0.48, 0.52, 0.04, 12), '#D4A030', mat([0, 0.15, 0])), // brass compass ring
    part(new THREE.DodecahedronGeometry(0.36, 0), '#8E9AA6', mat([0, 0.28, 0], [1, 0.65, 1]), 0.28, 4),
    part(cyl(0.022, 0.028, 1.7, 6), '#D8DEE4', mat([0, 1.08, 0])),
    part(new THREE.SphereGeometry(0.055, 8, 6), '#FFD060', mat([0, 1.95, 0])),
    part(box(0.56, 0.34, 0.014), '#C2362E', mat([0.29, 1.68, 0])),
    part(box(0.56, 0.07, 0.016), '#F4EBD8', mat([0.29, 1.68, 0])),
    // Small basecamp dome tent beside the cairn
    part(new THREE.SphereGeometry(0.28, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), '#E87A2E', mat([-0.68, 0.02, 0.25], [1.2, 0.9, 1])),
    part(box(0.18, 0.12, 0.14), '#5A4632', mat([0.52, 0.08, 0.32])), // expedition crate
  ]);
}

function stiltHut(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[0.25, 0.2], [-0.25, 0.2], [0.25, -0.2], [-0.25, -0.2]] as [number, number][]) parts.push(part(cyl(0.025, 0.025, 0.5, 5), '#5A4028', mat([x, 0.25, z])));
  parts.push(part(box(0.66, 0.05, 0.54), '#8A6A44', mat([0, 0.5, 0])));
  parts.push(part(box(0.5, 0.34, 0.4), '#A8885A', mat([0, 0.7, 0])));
  parts.push(part(cone(0.5, 0.42, 4), '#C8A863', mat([0, 1.08, 0], [1.2, 1, 1], [0, Math.PI / 4, 0]), 0.05, 7));
  return merge(parts);
}

function hayStack(): THREE.BufferGeometry {
  return merge([part(cone(0.24, 0.42, 9), '#D8B860', mat([0, 0.21, 0]), 0.08, 3), part(cyl(0.24, 0.26, 0.12, 9), '#C8A850', mat([0, 0.06, 0]))]);
}

function amphorae(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    parts.push(blob('#B8623A', mat([i * 0.12 - 0.12, 0.1, (i % 2) * 0.08], [0.05, 0.1, 0.05]), 250 + i, 1, 0.02));
    parts.push(part(cyl(0.02, 0.025, 0.05, 6), '#A8522E', mat([i * 0.12 - 0.12, 0.21, (i % 2) * 0.08])));
  }
  return merge(parts);
}

function scarecrow(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.012, 0.012, 0.6, 4), '#5A4028', mat([0, 0.3, 0])),
    part(cyl(0.01, 0.01, 0.4, 4), '#5A4028', mat([0, 0.45, 0], [1, 1, 1], [Math.PI / 2, 0, 0])),
    part(cone(0.12, 0.08, 8), '#D8B860', mat([0, 0.66, 0])),
    part(box(0.1, 0.16, 0.08), '#2E6EA0', mat([0, 0.42, 0])),
  ]);
}

function ger(): THREE.BufferGeometry {
  return yurt();
}

function agave(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(part(cone(0.03, 0.3, 3), '#7A9A8A', mat([Math.cos(a) * 0.06, 0.12, Math.sin(a) * 0.06], [1, 1, 0.4], [Math.sin(a) * 0.6, -a, -Math.cos(a) * 0.6])));
  }
  return merge(parts);
}

function serac(): THREE.BufferGeometry {
  return merge([
    part(box(0.5, 0.7, 0.4), '#D6ECF8', mat([0, 0.3, 0], [1, 1, 1], [0.1, 0.3, 0.12]), 0.25, 6),
    part(box(0.35, 0.5, 0.3), '#BFE0F2', mat([0.35, 0.2, 0.15], [1, 1, 1], [-0.1, 0.8, -0.1]), 0.25, 7),
  ]);
}

function lotus(): THREE.BufferGeometry {
  return merge([part(cyl(0.12, 0.12, 0.01, 8), '#4E8A3A', mat([0, 0, 0])), part(cone(0.05, 0.06, 6), '#F6B8C8', mat([0.03, 0.03, 0.02]))]);
}

// --- Day-2 Part 2: Master handcrafted biome props ----------------------------

function safariTent(): THREE.BufferGeometry {
  // Explorer canvas tent on timber platform with guy-ropes, supply crate & brass lantern post
  return merge([
    part(box(0.88, 0.06, 0.68), '#7A5838', mat([0, 0.03, 0])),
    part(box(0.68, 0.34, 0.52), '#E8DEC4', mat([0, 0.23, 0])),
    part(cone(0.56, 0.28, 4), '#D8CAAB', mat([0, 0.52, 0], [1.1, 1, 0.9], [0, Math.PI / 4, 0])),
    part(box(0.76, 0.03, 0.24), '#C8B896', mat([0, 0.42, 0.34], [1, 1, 1], [0.22, 0, 0])), // awning
    part(cyl(0.015, 0.015, 0.42, 4), '#5A4028', mat([0.34, 0.22, 0.42])),
    part(cyl(0.015, 0.015, 0.42, 4), '#5A4028', mat([-0.34, 0.22, 0.42])),
    part(box(0.18, 0.28, 0.03), '#4A3622', mat([0, 0.2, 0.265])),
    part(box(0.2, 0.14, 0.16), '#8A643E', mat([0.32, 0.13, 0.34])), // supply crate
    part(cyl(0.012, 0.012, 0.52, 4), '#4A3622', mat([-0.38, 0.28, 0.38])),
    part(new THREE.SphereGeometry(0.045, 6, 4), '#FFD27A', mat([-0.38, 0.52, 0.38])), // lantern
  ]);
}

function waterholeRocks(): THREE.BufferGeometry {
  // Sun-baked flat basking slabs, driftwood & papyrus reed clusters at waterhole edge
  const parts: THREE.BufferGeometry[] = [
    blob('#A88864', mat([0, 0.08, 0], [0.46, 0.12, 0.32]), 310, 1, 0.2),
    blob('#967856', mat([0.42, 0.06, 0.14], [0.32, 0.1, 0.24]), 311, 1, 0.22),
    blob('#B4946E', mat([-0.38, 0.07, -0.1], [0.28, 0.11, 0.22]), 312, 1, 0.2),
    part(cyl(0.035, 0.05, 0.65, 5), '#7A644C', mat([-0.15, 0.08, 0.25], [1, 1, 1], [0.1, 0.5, 1.45])), // driftwood
  ];
  for (let i = 0; i < 6; i++) {
    const x = 0.25 + (i - 2.5) * 0.07;
    const z = -0.18 + (i % 2) * 0.06;
    parts.push(part(cyl(0.01, 0.014, 0.48, 4), '#5E7E36', mat([x, 0.24, z], [1, 1, 1], [0, 0, (i - 2.5) * 0.06])));
    parts.push(blob('#789A44', mat([x, 0.5, z], [0.07, 0.04, 0.07]), 315 + i, 0, 0.25));
  }
  return merge(parts);
}

function aqueduct(): THREE.BufferGeometry {
  // Roman multi-arch stone aqueduct with upper water channel & cornice
  const stone = '#DDD2BC';
  const stoneDark = '#C6BA9E';
  const parts: THREE.BufferGeometry[] = [];
  const piers = 4;
  const span = 0.68;
  const totalW = (piers - 1) * span;
  for (let i = 0; i < piers; i++) {
    const x = -totalW / 2 + i * span;
    parts.push(part(box(0.2, 0.92, 0.26), stone, mat([x, 0.46, 0])));
    parts.push(part(box(0.24, 0.06, 0.3), stoneDark, mat([x, 0.62, 0])));
    if (i < piers - 1) {
      const cx = x + span / 2;
      parts.push(part(box(span - 0.16, 0.16, 0.22), stoneDark, mat([cx, 0.82, 0])));
      parts.push(part(box(0.16, 0.12, 0.24), stone, mat([cx - 0.14, 0.72, 0], [1, 1, 1], [0, 0, 0.45])));
      parts.push(part(box(0.16, 0.12, 0.24), stone, mat([cx + 0.14, 0.72, 0], [1, 1, 1], [0, 0, -0.45])));
    }
  }
  parts.push(part(box(totalW + 0.36, 0.14, 0.3), stone, mat([0, 0.98, 0])));
  parts.push(part(box(totalW + 0.32, 0.04, 0.16), '#3E8CA8', mat([0, 1.06, 0]))); // water channel
  return merge(parts);
}

function colonnade(): THREE.BufferGeometry {
  // Classical marble temple ruin: stylobate steps, Doric columns, partial entablature & triangular pediment
  const marble = '#F2ECE0';
  const aged = '#DED5C4';
  const parts: THREE.BufferGeometry[] = [
    part(box(1.36, 0.08, 0.86), aged, mat([0, 0.04, 0])),
    part(box(1.24, 0.08, 0.74), marble, mat([0, 0.12, 0])),
    part(box(0.56, 0.02, 0.42), '#C2603C', mat([0, 0.165, 0])), // terracotta mosaic center
  ];
  const cols: [number, number, number][] = [
    [-0.5, 0.26, 0.72], [-0.17, 0.26, 0.72], [0.17, 0.26, 0.72], [0.5, 0.26, 0.45],
    [-0.5, -0.26, 0.72], [0.5, -0.26, 0.32],
  ];
  for (const [x, z, h] of cols) {
    parts.push(part(cyl(0.055, 0.068, h, 8), marble, mat([x, 0.16 + h / 2, z])));
    parts.push(part(box(0.15, 0.045, 0.15), aged, mat([x, 0.16 + h + 0.02, z])));
  }
  // Entablature + pediment over the left 3 front columns
  parts.push(part(box(0.86, 0.1, 0.18), aged, mat([-0.16, 0.96, 0.26])));
  parts.push(part(cone(0.48, 0.22, 4), marble, mat([-0.16, 1.12, 0.26], [1.25, 1, 0.32], [0, Math.PI / 4, 0])));
  // Fallen column drum on the ground
  parts.push(part(cyl(0.06, 0.06, 0.28, 8), aged, mat([0.42, 0.21, 0.02], [1, 1, 1], [0.2, 0.4, Math.PI / 2])));
  return merge(parts);
}

function pergola(): THREE.BufferGeometry {
  // Stone-and-timber vineyard pergola draped with grapevines & flowers
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-0.42, 0.24], [0.42, 0.24], [-0.42, -0.24], [0.42, -0.24]] as [number, number][]) {
    parts.push(part(box(0.08, 0.56, 0.08), '#EAE2D2', mat([x, 0.28, z])));
  }
  parts.push(part(box(1.04, 0.05, 0.06), '#6A4E34', mat([0, 0.58, 0.24])));
  parts.push(part(box(1.04, 0.05, 0.06), '#6A4E34', mat([0, 0.58, -0.24])));
  for (let i = 0; i < 6; i++) {
    parts.push(part(box(0.04, 0.04, 0.62), '#7A5A3C', mat([-0.45 + i * 0.18, 0.62, 0])));
  }
  parts.push(
    blob('#4E7A2E', mat([-0.15, 0.66, 0.05], [0.34, 0.08, 0.26]), 320),
    blob('#5E8A38', mat([0.22, 0.65, -0.04], [0.28, 0.07, 0.22]), 321),
    blob('#D84A7E', mat([-0.28, 0.68, 0.18], [0.12, 0.06, 0.1]), 322),
  );
  return merge(parts);
}

function obelisk(): THREE.BufferGeometry {
  // Half-buried sandstone obelisk with golden pyramidion + broken carved ruin blocks
  return merge([
    part(box(0.46, 0.14, 0.46), '#C8A674', mat([0, 0.07, 0])),
    part(cyl(0.11, 0.18, 1.35, 4), '#D8B684', mat([0, 0.78, 0], [1, 1, 1], [0, Math.PI / 4, 0.05])),
    part(cone(0.155, 0.24, 4), '#E8B84A', mat([-0.03, 1.56, 0], [1, 1, 1], [0, Math.PI / 4, 0.05])),
    part(box(0.28, 0.2, 0.24), '#C29E6C', mat([0.46, 0.08, 0.16], [1, 1, 1], [0.12, 0.4, -0.18])),
    part(cyl(0.09, 0.1, 0.36, 4), '#CEAC7A', mat([-0.42, 0.09, 0.2], [1, 1, 1], [0.1, 0.3, 1.35])),
  ]);
}

function kasbah(): THREE.BufferGeometry {
  // Moroccan/Saharan mud-brick ksar fortress with four tapered corner towers & crenellations
  const clay = '#C88A58';
  const clayDark = '#AC7042';
  const parts: THREE.BufferGeometry[] = [
    part(box(1.1, 0.56, 0.9), clay, mat([0, 0.28, 0])),
    part(box(0.26, 0.34, 0.12), clayDark, mat([0, 0.17, 0.46])),
    part(box(0.16, 0.24, 0.14), '#3A2214', mat([0, 0.12, 0.47])),
  ];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
    const tx = sx * 0.52;
    const tz = sz * 0.42;
    parts.push(part(cyl(0.16, 0.21, 0.82, 4), clayDark, mat([tx, 0.41, tz], [1, 1, 1], [0, Math.PI / 4, 0])));
    parts.push(part(box(0.26, 0.06, 0.26), '#E6D8C0', mat([tx, 0.84, tz])));
    parts.push(part(box(0.06, 0.07, 0.06), clayDark, mat([tx + 0.08, 0.9, tz + 0.08])));
    parts.push(part(box(0.06, 0.07, 0.06), clayDark, mat([tx - 0.08, 0.9, tz + 0.08])));
    parts.push(part(box(0.06, 0.07, 0.06), clayDark, mat([tx + 0.08, 0.9, tz - 0.08])));
    parts.push(part(box(0.06, 0.07, 0.06), clayDark, mat([tx - 0.08, 0.9, tz - 0.08])));
  }
  return merge(parts);
}

function carpetCamp(): THREE.BufferGeometry {
  // Berber woven rugs, floor cushions & brass tea service beside bedouin camp
  return merge([
    part(box(0.76, 0.02, 0.52), '#B2362A', mat([0, 0.01, 0])),
    part(box(0.62, 0.024, 0.38), '#E8B84A', mat([0, 0.012, 0])),
    part(box(0.46, 0.028, 0.24), '#246A78', mat([0, 0.014, 0])),
    blob('#C23E2E', mat([-0.24, 0.06, -0.14], [0.11, 0.05, 0.09]), 330),
    blob('#2E7A88', mat([0.24, 0.06, -0.14], [0.11, 0.05, 0.09]), 331),
    blob('#D89A34', mat([0, 0.06, -0.18], [0.12, 0.05, 0.09]), 332),
    part(cyl(0.12, 0.12, 0.04, 10), '#D4A030', mat([0.04, 0.04, 0.04])), // brass tray
    part(cone(0.045, 0.11, 8), '#E8B84A', mat([0.04, 0.1, 0.04])), // teapot
  ]);
}

function bazaarGate(): THREE.BufferGeometry {
  // Silk-road arched bazaar gate with colorful awnings, spice sacks & rolled carpets
  return merge([
    part(box(0.24, 0.88, 0.24), '#D4BC94', mat([-0.46, 0.44, 0])),
    part(box(0.24, 0.88, 0.24), '#D4BC94', mat([0.46, 0.44, 0])),
    part(box(1.18, 0.22, 0.26), '#2FA3A3', mat([0, 0.96, 0])),
    part(box(1.24, 0.06, 0.3), '#E8B84A', mat([0, 1.09, 0])),
    part(box(0.7, 0.04, 0.36), '#C2362E', mat([0, 0.78, 0.18], [1, 1, 1], [0.25, 0, 0])),
    // Spice sacks & rolled rugs at base
    blob('#C89A58', mat([-0.26, 0.1, 0.18], [0.09, 0.11, 0.09]), 340),
    blob('#D8A864', mat([-0.12, 0.09, 0.2], [0.08, 0.1, 0.08]), 341),
    part(cyl(0.04, 0.04, 0.32, 8), '#B2362A', mat([0.28, 0.16, 0.18], [1, 1, 1], [0.2, 0, 0.15])),
    part(cyl(0.04, 0.04, 0.3, 8), '#2E7A88', mat([0.35, 0.15, 0.16], [1, 1, 1], [-0.15, 0, -0.2])),
  ]);
}

function caravanBales(): THREE.BufferGeometry {
  // Stacked silk bales, wooden tea chests & hitching post
  return merge([
    part(box(0.32, 0.2, 0.22), '#7A5434', mat([-0.16, 0.1, 0])),
    part(box(0.28, 0.18, 0.2), '#8A6240', mat([0.16, 0.09, 0.04], [1, 1, 1], [0, 0.25, 0])),
    part(cyl(0.09, 0.09, 0.34, 8), '#C2362E', mat([-0.14, 0.28, 0], [1, 1, 1], [0, 0.1, Math.PI / 2])),
    part(cyl(0.085, 0.085, 0.32, 8), '#2FA3A3', mat([0.12, 0.26, 0.02], [1, 1, 1], [0, -0.2, Math.PI / 2])),
    part(cyl(0.02, 0.025, 0.56, 5), '#5A3E26', mat([0.38, 0.28, -0.06])),
    part(new THREE.SphereGeometry(0.045, 6, 4), '#FFD07A', mat([0.38, 0.56, -0.06])),
  ]);
}

function prayerFlags(): THREE.BufferGeometry {
  // Two tall wooden poles with colourful prayer flags strung between them & a stone mani cairn
  const parts: THREE.BufferGeometry[] = [
    blob('#8E8678', mat([-0.7, 0.1, 0], [0.22, 0.12, 0.22]), 350),
    blob('#8E8678', mat([0.7, 0.1, 0], [0.22, 0.12, 0.22]), 351),
    part(cyl(0.02, 0.028, 1.35, 5), '#6A4C32', mat([-0.7, 0.68, 0], [1, 1, 1], [0, 0, 0.05])),
    part(cyl(0.02, 0.028, 1.35, 5), '#6A4C32', mat([0.7, 0.68, 0], [1, 1, 1], [0, 0, -0.05])),
  ];
  const flagCols = ['#2E7EC0', '#F4F0E4', '#C2362E', '#4E9A4A', '#E8B84A'];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = -0.65 + t * 1.3;
    const y = 1.24 - Math.sin(t * Math.PI) * 0.18;
    parts.push(part(box(0.09, 0.11, 0.012), flagCols[i % flagCols.length], mat([x, y, 0], [1, 1, 1], [0.15, 0, 0])));
  }
  return merge(parts);
}

function teaHouse(): THREE.BufferGeometry {
  // Traditional wooden chashitsu tea pavilion with engawa veranda, glowing shoji screens & red lanterns
  return merge([
    part(box(1.18, 0.1, 0.88), '#7E786E', mat([0, 0.05, 0])),
    part(box(1.12, 0.05, 0.84), '#8A623E', mat([0, 0.12, 0])), // wooden engawa deck
    part(box(0.84, 0.42, 0.6), '#F4EEE0', mat([0, 0.35, -0.04])),
    // Glowing shoji screen panels on front
    part(box(0.28, 0.32, 0.02), '#FFE4A0', mat([-0.18, 0.34, 0.265])),
    part(box(0.28, 0.32, 0.02), '#FFE4A0', mat([0.18, 0.34, 0.265])),
    part(box(0.04, 0.36, 0.03), '#4A3220', mat([0, 0.34, 0.268])),
    // Swept tiled roof
    part(cone(0.84, 0.28, 4), '#2A3034', mat([0, 0.68, 0], [1.18, 1, 0.92], [0, Math.PI / 4, 0])),
    part(box(0.56, 0.06, 0.08), '#D4A030', mat([0, 0.81, 0])),
    // Red paper lanterns hanging under front eaves
    part(new THREE.SphereGeometry(0.055, 8, 6), '#D83A2E', mat([-0.42, 0.48, 0.32], [1, 1.3, 1])),
    part(new THREE.SphereGeometry(0.055, 8, 6), '#D83A2E', mat([0.42, 0.48, 0.32], [1, 1.3, 1])),
  ]);
}

function cherryTree(): THREE.BufferGeometry {
  // Blooming sakura tree with dark gnarled trunk & soft pink blossom clouds + fallen petals
  const bark = '#4A3228';
  return merge([
    part(cyl(0.055, 0.1, 0.72, 6), bark, mat([0, 0.36, 0], [1, 1, 1], [0, 0, 0.14]), 0.12, 8),
    part(cyl(0.035, 0.055, 0.48, 5), bark, mat([0.14, 0.82, 0.04], [1, 1, 1], [0.15, 0, -0.6])),
    part(cyl(0.035, 0.05, 0.44, 5), bark, mat([-0.14, 0.8, -0.04], [1, 1, 1], [-0.15, 0, 0.65])),
    blob('#F6B8CC', mat([0, 1.08, 0], [0.48, 0.3, 0.46]), 360),
    blob('#FAD0DE', mat([0.32, 0.96, 0.12], [0.34, 0.24, 0.32]), 361),
    blob('#EE9EB8', mat([-0.28, 0.98, -0.1], [0.32, 0.22, 0.3]), 362),
    blob('#FCE0EA', mat([0.06, 1.26, -0.06], [0.28, 0.18, 0.28]), 363),
  ]);
}

function bambooWater(): THREE.BufferGeometry {
  // Japanese tsukubai stone water basin with bamboo spout & mossy rocks
  return merge([
    blob('#6E746C', mat([0, 0.1, 0], [0.22, 0.12, 0.22]), 370),
    part(cyl(0.16, 0.18, 0.22, 8), '#8A8E86', mat([0, 0.14, 0])),
    part(cyl(0.12, 0.12, 0.02, 8), '#4FB8C9', mat([0, 0.25, 0])),
    part(cyl(0.02, 0.022, 0.46, 5), '#7EA04C', mat([-0.18, 0.23, 0], [1, 1, 1], [0, 0, -0.15])),
    part(cyl(0.015, 0.015, 0.28, 5), '#8EB058', mat([-0.06, 0.34, 0], [1, 1, 1], [0, 0, 1.25])),
    blob('#4E7A34', mat([0.18, 0.08, 0.14], [0.12, 0.08, 0.1]), 371),
  ]);
}

function stepPyramid(): THREE.BufferGeometry {
  // Moss-draped ancient jungle stepped temple pyramid with central stairway & summit sanctuary
  const stone = '#7E8274';
  const moss = '#4A6E38';
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const w = 1.48 - i * 0.28;
    const y = i * 0.22;
    parts.push(part(box(w, 0.22, w), i % 2 ? stone : '#8C9080', mat([0, y + 0.11, 0]), 0.04, 380 + i));
    parts.push(part(box(w * 0.96, 0.03, w * 0.96), moss, mat([0, y + 0.225, 0])));
  }
  // Central stone staircase with balustrades on +Z
  parts.push(part(box(0.34, 0.9, 0.56), '#949888', mat([0, 0.42, 0.52], [1, 1, 1], [-0.52, 0, 0])));
  // Summit sanctuary shrine
  parts.push(part(box(0.48, 0.28, 0.42), '#8A8E7E', mat([0, 1.02, -0.04])));
  parts.push(part(box(0.54, 0.08, 0.48), moss, mat([0, 1.18, -0.04])));
  parts.push(part(box(0.16, 0.2, 0.06), '#2A2E26', mat([0, 0.98, 0.18])));
  return merge(parts);
}

function giantLily(): THREE.BufferGeometry {
  // Victoria amazonica giant circular water-lily pads with upturned rims & pink lotus blossom
  return merge([
    part(cyl(0.28, 0.28, 0.02, 12), '#3E7E34', mat([0, 0.01, 0])),
    part(cyl(0.22, 0.22, 0.02, 12), '#529442', mat([0.38, 0.01, 0.22])),
    part(cyl(0.18, 0.18, 0.02, 10), '#46883A', mat([-0.28, 0.01, 0.26])),
    blob('#F6B8C8', mat([0.04, 0.05, 0.02], [0.07, 0.05, 0.07]), 390),
  ]);
}

function fallenLog(): THREE.BufferGeometry {
  // Mossy hollow jungle/forest log with shelf fungi & bright bromeliad
  return merge([
    part(cyl(0.14, 0.16, 1.1, 8), '#5A422E', mat([0, 0.13, 0], [1, 1, 1], [0, 0, Math.PI / 2]), 0.08, 395),
    blob('#4A7A32', mat([-0.1, 0.24, 0], [0.36, 0.06, 0.12]), 396),
    blob('#E8523A', mat([0.18, 0.28, 0.02], [0.08, 0.09, 0.08]), 397),
    part(cyl(0.05, 0.05, 0.02, 6), '#E8C27A', mat([-0.32, 0.16, 0.14])),
    part(cyl(0.04, 0.04, 0.02, 6), '#D8AE64', mat([-0.24, 0.19, 0.14])),
  ]);
}

function capeDutch(): THREE.BufferGeometry {
  // Iconic Cape Dutch whitewashed manor with curved central Holbol gable, dark thatched roof & green shutters
  return merge([
    part(box(0.96, 0.08, 0.58), '#B8AFA0', mat([0, 0.04, 0])),
    part(box(0.88, 0.42, 0.52), '#FAF6EE', mat([0, 0.27, 0])),
    part(cone(0.68, 0.34, 4), '#5C4A38', mat([0, 0.64, 0], [1.1, 1, 0.68], [0, Math.PI / 4, 0])),
    // Ornate central curved white gable on front (+Z)
    part(box(0.28, 0.48, 0.12), '#FAF6EE', mat([0, 0.32, 0.24])),
    part(new THREE.SphereGeometry(0.14, 10, 6), '#FAF6EE', mat([0, 0.58, 0.24], [1, 1.1, 0.45])),
    part(box(0.12, 0.24, 0.03), '#2E5E42', mat([0, 0.18, 0.305])),
    part(box(0.1, 0.12, 0.03), '#FFE29A', mat([-0.26, 0.28, 0.265])),
    part(box(0.1, 0.12, 0.03), '#FFE29A', mat([0.26, 0.28, 0.265])),
  ]);
}

function protea(): THREE.BufferGeometry {
  // King Protea shrub with large crimson-pink crown flower heads
  return merge([
    blob('#5E7A42', mat([0, 0.18, 0], [0.28, 0.2, 0.28]), 401),
    blob('#6E8A4E', mat([0.18, 0.14, 0.1], [0.18, 0.15, 0.18]), 402),
    part(cone(0.09, 0.12, 7), '#E85A7E', mat([0.02, 0.36, 0.02], [1, -1, 1])),
    part( new THREE.SphereGeometry(0.055, 6, 4), '#FAF0E4', mat([0.02, 0.38, 0.02])),
    part(cone(0.075, 0.1, 7), '#E85A7E', mat([-0.14, 0.3, 0.06], [1, -1, 1])),
    part(cone(0.07, 0.1, 7), '#F28A3A', mat([0.18, 0.28, -0.06], [1, -1, 1])),
  ]);
}

function outbackShed(): THREE.BufferGeometry {
  // Corrugated-iron bush homestead with veranda, red roof, timber posts & corrugated rainwater tank
  return merge([
    part(box(0.84, 0.38, 0.54), '#C8B89E', mat([0, 0.22, 0])),
    part(cone(0.66, 0.24, 4), '#A8442A', mat([0, 0.52, 0], [1.1, 1, 0.76], [0, Math.PI / 4, 0])),
    part(box(0.88, 0.03, 0.26), '#963A22', mat([0, 0.36, 0.36], [1, 1, 1], [0.2, 0, 0])), // tin veranda
    part(cyl(0.015, 0.015, 0.34, 4), '#5A4028', mat([-0.38, 0.17, 0.45])),
    part(cyl(0.015, 0.015, 0.34, 4), '#5A4028', mat([0.38, 0.17, 0.45])),
    part(box(0.14, 0.24, 0.03), '#4A3220', mat([0, 0.15, 0.275])),
    // Raised corrugated water tank beside the shed
    part(box(0.28, 0.22, 0.28), '#5A4028', mat([0.62, 0.11, -0.06])),
    part(cyl(0.18, 0.18, 0.32, 10), '#9EA4A8', mat([0.62, 0.38, -0.06])),
  ]);
}

function rockShelter(): THREE.BufferGeometry {
  // Overhanging red sandstone rock shelter with ochre rock-art panel & campfire stones
  return merge([
    blob('#B4502A', mat([0, 0.36, -0.12], [0.68, 0.42, 0.44]), 410, 1, 0.22),
    blob('#9E4220', mat([0.08, 0.62, 0.12], [0.62, 0.22, 0.46]), 411, 1, 0.2), // overhang lip
    part(box(0.46, 0.24, 0.04), '#823216', mat([0, 0.3, 0.18])),
    part(new THREE.SphereGeometry(0.045, 6, 4), '#F2E6CC', mat([-0.1, 0.32, 0.2])),
    part(new THREE.SphereGeometry(0.04, 6, 4), '#E8A838', mat([0.08, 0.3, 0.2])),
  ]);
}

function longhouse(): THREE.BufferGeometry {
  // Pacific Northwest cedar plank longhouse with painted crest facade & carved totem entrance post
  return merge([
    part(box(1.12, 0.08, 0.86), '#6A4C32', mat([0, 0.04, 0])),
    part(box(1.0, 0.46, 0.76), '#8A5E3B', mat([0, 0.28, 0])),
    part(cone(0.82, 0.26, 4), '#4E3622', mat([0, 0.62, 0], [1.1, 1, 0.88], [0, Math.PI / 4, 0])),
    // Painted Northwest Coast crest bands on front facade
    part(box(0.84, 0.1, 0.02), '#B8322A', mat([0, 0.38, 0.385])),
    part(box(0.64, 0.08, 0.025), '#2E6A5A', mat([0, 0.26, 0.385])),
    part(cyl(0.09, 0.1, 0.72, 8), '#7A4A2E', mat([0, 0.38, 0.42])),
    part(box(0.14, 0.22, 0.14), '#1E1E1E', mat([0, 0.15, 0.42])), // oval doorway through pole
  ]);
}

function hollowLog(): THREE.BufferGeometry {
  // Giant fallen redwood log with mossy top & ferns
  return merge([
    part(cyl(0.24, 0.28, 1.45, 10), '#7A3E26', mat([0, 0.22, 0], [1, 1, 1], [0, 0, Math.PI / 2]), 0.06, 420),
    part(cyl(0.16, 0.18, 1.48, 8), '#3A2014', mat([0, 0.22, 0], [1, 1, 1], [0, 0, Math.PI / 2])),
    blob('#3E6E32', mat([-0.15, 0.44, 0], [0.48, 0.08, 0.18]), 421),
    blob('#4E823C', mat([0.28, 0.42, 0.04], [0.28, 0.07, 0.15]), 422),
  ]);
}

function longship(): THREE.BufferGeometry {
  // Nordic clinker-built wooden longship on timber slipway rollers, with curved dragon prow, round shields & red-white striped sail
  const parts: THREE.BufferGeometry[] = [
    blob('#6A482C', mat([0, 0.1, 0], [0.62, 0.1, 0.16]), 430, 1, 0.04),
    part(cyl(0.025, 0.045, 0.38, 5), '#5A3C22', mat([0.58, 0.26, 0], [1, 1, 1], [0, 0, -0.45])), // dragon prow
    part(cyl(0.025, 0.04, 0.32, 5), '#5A3C22', mat([-0.56, 0.24, 0], [1, 1, 1], [0, 0, 0.45])), // stern post
    part(cyl(0.018, 0.022, 0.72, 5), '#7A5636', mat([0, 0.44, 0])), // mast
  ];
  // Timber slipway rollers under the keel
  for (let i = -2; i <= 2; i++) {
    parts.push(part(cyl(0.022, 0.022, 0.38, 6), '#4E3620', mat([i * 0.22, 0.022, 0], [1, 1, 1], [Math.PI / 2, 0, 0])));
  }
  for (let i = 0; i < 5; i++) {
    const z = -0.2 + i * 0.1;
    parts.push(part(box(0.06, 0.42, 0.095), i % 2 ? '#C2362E' : '#F2ECE0', mat([0.04, 0.46, z], [1, 1, 1], [0, 0, -0.1])));
  }
  for (let i = 0; i < 4; i++) {
    const x = -0.3 + i * 0.2;
    parts.push(part(cyl(0.055, 0.055, 0.02, 8), i % 2 ? '#E8B84A' : '#C2362E', mat([x, 0.16, 0.16], [1, 1, 1], [Math.PI / 2, 0, 0])));
    parts.push(part(cyl(0.055, 0.055, 0.02, 8), i % 2 ? '#C2362E' : '#E8B84A', mat([x, 0.16, -0.16], [1, 1, 1], [Math.PI / 2, 0, 0])));
  }
  return merge(parts);
}

function fishRack(): THREE.BufferGeometry {
  // Nordic wooden A-frame stockfish drying rack (hjell) beside fjord
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.02, 0.025, 0.62, 4), '#6A4E34', mat([-0.38, 0.28, 0.16], [1, 1, 1], [-0.28, 0, 0])),
    part(cyl(0.02, 0.025, 0.62, 4), '#6A4E34', mat([-0.38, 0.28, -0.16], [1, 1, 1], [0.28, 0, 0])),
    part(cyl(0.02, 0.025, 0.62, 4), '#6A4E34', mat([0.38, 0.28, 0.16], [1, 1, 1], [-0.28, 0, 0])),
    part(cyl(0.02, 0.025, 0.62, 4), '#6A4E34', mat([0.38, 0.28, -0.16], [1, 1, 1], [0.28, 0, 0])),
    part(cyl(0.018, 0.018, 0.88, 4), '#7A5A3C', mat([0, 0.54, 0], [1, 1, 1], [0, 0, Math.PI / 2])),
  ];
  for (let i = 0; i < 6; i++) {
    parts.push(part(cone(0.035, 0.2, 4), '#C8BFA8', mat([-0.28 + i * 0.11, 0.38, (i % 2 ? 1 : -1) * 0.03])));
  }
  return merge(parts);
}

function runestone(): THREE.BufferGeometry {
  // Upright carved Nordic granite runestone with glowing rune bands
  return merge([
    blob('#6E7478', mat([0, 0.08, 0], [0.28, 0.1, 0.22]), 440),
    part(box(0.32, 0.72, 0.14), '#7E868C', mat([0, 0.38, 0], [1, 1, 1], [0, 0, 0.04]), 0.08, 441),
    part(box(0.18, 0.46, 0.02), '#5AE0D0', mat([0, 0.4, 0.075])),
    part(box(0.12, 0.38, 0.025), '#7E868C', mat([0, 0.4, 0.078])),
  ]);
}

function incaGate(): THREE.BufferGeometry {
  // Trapezoidal Incan stone Sun Gate (Intipunku) spanning the path with golden sun disc
  const stone = '#9A9282';
  const dark = '#7E7668';
  return merge([
    part(box(0.38, 1.28, 0.34), stone, mat([-0.92, 0.64, 0], [1, 1, 1], [0, 0, -0.06])),
    part(box(0.38, 1.28, 0.34), stone, mat([0.92, 0.64, 0], [1, 1, 1], [0, 0, 0.06])),
    part(box(2.38, 0.24, 0.38), dark, mat([0, 1.32, 0])),
    part(box(1.9, 0.14, 0.32), stone, mat([0, 1.5, 0])),
    part(cyl(0.16, 0.16, 0.05, 10), '#E8B84A', mat([0, 1.36, 0.18], [1, 1, 1], [Math.PI / 2, 0, 0])),
  ]);
}

function terraceWall(): THREE.BufferGeometry {
  // Multi-tiered Andean stone agricultural terrace (andenes) with green crop benches
  const parts: THREE.BufferGeometry[] = [];
  for (let tier = 0; tier < 3; tier++) {
    const w = 1.6 - tier * 0.22;
    const y = tier * 0.22;
    const z = -tier * 0.28;
    parts.push(part(box(w, 0.22, 0.32), tier % 2 ? '#8E8676' : '#9E9684', mat([0, y + 0.11, z]), 0.04, 450 + tier));
    parts.push(part(box(w * 0.96, 0.04, 0.28), '#6E8E44', mat([0, y + 0.225, z - 0.02])));
  }
  return merge(parts);
}

function snowcat(): THREE.BufferGeometry {
  // Tracked orange Antarctic expedition snowcat crawler with black rubber tracks & roof lights
  return merge([
    part(box(0.54, 0.12, 0.1), '#22262A', mat([0, 0.06, 0.18])), // right track
    part(box(0.54, 0.12, 0.1), '#22262A', mat([0, 0.06, -0.18])), // left track
    part(box(0.56, 0.22, 0.34), '#E86428', mat([0, 0.2, 0])),
    part(box(0.32, 0.16, 0.32), '#E86428', mat([0.08, 0.36, 0])),
    part(box(0.04, 0.12, 0.28), '#2E4A62', mat([0.245, 0.36, 0])), // windshield
    part(box(0.06, 0.04, 0.22), '#FFE89A', mat([0.22, 0.45, 0])), // roof lightbar
  ]);
}

function iceberg(): THREE.BufferGeometry {
  // Sculpted tabular & pinnacled blue-white Antarctic iceberg floating in the sea
  return merge([
    part(cyl(0.85, 1.05, 0.36, 7), '#EBF6FC', mat([0, 0.14, 0]), 0.18, 460),
    part(cone(0.46, 0.68, 6), '#D4ECF8', mat([-0.18, 0.52, 0.08]), 0.2, 461),
    part(cone(0.34, 0.48, 6), '#BCE0F2', mat([0.28, 0.42, -0.12]), 0.2, 462),
  ]);
}

// ---------------------------------------------------------------------------
// @xthomasms (tinyrj.com) Miniature Architectural & Coastal Diorama Builders
// ---------------------------------------------------------------------------

function beachUmbrella(): THREE.BufferGeometry {
  // Iconic Rio guarda-sol beach umbrella with alternating colored panels, 2 loungers & beach towel
  const parts: THREE.BufferGeometry[] = [
    // Woven beach towel + 2 striped sun loungers
    part(box(0.36, 0.015, 0.22), '#2FA3A3', mat([-0.14, 0.008, 0.06], [1, 1, 1], [0, 0.18, 0])),
    part(box(0.32, 0.03, 0.14), '#F4EFE6', mat([0.16, 0.025, 0.04], [1, 1, 1], [0, -0.12, 0])),
    part(box(0.12, 0.08, 0.14), '#E05A3A', mat([0.04, 0.055, 0.04], [1, 1, 1], [0, -0.12, 0.45])),
    part(box(0.32, 0.03, 0.14), '#F4EFE6', mat([0.16, 0.025, -0.16], [1, 1, 1], [0, -0.05, 0])),
    part(box(0.12, 0.08, 0.14), '#2E7DB5', mat([0.04, 0.055, -0.16], [1, 1, 1], [0, -0.05, 0.45])),
    // Tilted wooden pole
    part(cyl(0.016, 0.02, 0.52, 6), '#8A623E', mat([0, 0.25, 0], [1, 1, 1], [0.08, 0, -0.12])),
    // Multi-panel umbrella dome + contrasting valance rim
    part(cone(0.34, 0.14, 8), '#E04832', mat([-0.03, 0.50, 0.02], [1, 1, 1], [0.08, 0, -0.12])),
    part(cone(0.24, 0.12, 8), '#F6D04E', mat([-0.035, 0.53, 0.022], [1, 1, 1], [0.08, Math.PI / 8, -0.12])),
    part(cyl(0.34, 0.35, 0.035, 8), '#F8F6F0', mat([-0.03, 0.43, 0.02], [1, 1, 1], [0.08, 0, -0.12])),
  ];
  return merge(parts);
}

function beachKiosk(): THREE.BufferGeometry {
  // Coastal barraca de praia / boardwalk kiosk with octagonal counter, striped roof & surfboard rack
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.46, 0.48, 0.06, 8), '#D6CEBE', mat([0, 0.03, 0])),
    part(cyl(0.32, 0.34, 0.28, 8), '#8A5A36', mat([0, 0.17, 0])),
    part(cyl(0.38, 0.36, 0.04, 8), '#F4EFE4', mat([0, 0.31, 0])), // bar counter top
    part(cyl(0.05, 0.06, 0.56, 6), '#5C3C22', mat([0, 0.34, 0])),
    part(cone(0.54, 0.26, 8), '#D84A32', mat([0, 0.66, 0])),
    part(cone(0.42, 0.22, 8), '#F4EFE4', mat([0, 0.71, 0], [1, 1, 1], [0, Math.PI / 8, 0])),
    // Standing surfboards beside kiosk
    part(box(0.07, 0.48, 0.02), '#F2C12E', mat([0.42, 0.24, 0.12], [1, 1, 1], [0, 0.3, 0.18])),
    part(box(0.07, 0.44, 0.02), '#2FA3A3', mat([0.46, 0.22, -0.04], [1, 1, 1], [0, -0.2, 0.22])),
  ];
  return merge(parts);
}

function promenadeTile(): THREE.BufferGeometry {
  // Copacabana black-and-white wave-mosaic boardwalk section with sea-wall curb, bench & twin-globe lamp
  const parts: THREE.BufferGeometry[] = [
    part(box(1.15, 0.05, 0.48), '#F2EFE8', mat([0, 0.025, 0])),
    part(box(1.15, 0.09, 0.08), '#C8BFA8', mat([0, 0.045, 0.22])), // sea-wall parapet curb
  ];
  // Black basalt wave-crest mosaic inlay bands
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.21;
    parts.push(part(box(0.14, 0.054, 0.06), '#222428', mat([x, 0.026, -0.06], [1, 1, 1], [0, 0.35, 0])));
    parts.push(part(box(0.14, 0.054, 0.06), '#222428', mat([x + 0.08, 0.026, 0.06], [1, 1, 1], [0, -0.35, 0])));
  }
  // Promenade bench + cast-iron twin-globe streetlamp
  parts.push(
    part(box(0.32, 0.06, 0.10), '#8A5834', mat([-0.26, 0.08, 0.14])),
    part(cyl(0.02, 0.03, 0.56, 6), '#262A2E', mat([0.36, 0.30, 0.14])),
    part(box(0.18, 0.025, 0.025), '#262A2E', mat([0.36, 0.56, 0.14])),
    part(new THREE.SphereGeometry(0.048, 8, 6), '#FFE89A', mat([0.28, 0.60, 0.14])),
    part(new THREE.SphereGeometry(0.048, 8, 6), '#FFE89A', mat([0.44, 0.60, 0.14])),
  );
  return merge(parts);
}

function villa(): THREE.BufferGeometry {
  // Multi-story Carioca / Mediterranean stucco villa with loggia arches, balconies, shutters & blue rooftop water tank
  const parts: THREE.BufferGeometry[] = [
    part(box(0.82, 0.10, 0.68), '#B8AFA0', mat([0, 0.05, 0])), // stone plinth
    part(box(0.76, 0.78, 0.62), '#F6EFE2', mat([0, 0.48, 0])), // main 2-story facade
    part(box(0.80, 0.05, 0.66), '#E2D8C4', mat([0, 0.46, 0])), // mid-floor belt cornice
    part(box(0.82, 0.06, 0.68), '#DEC8A8', mat([0, 0.88, 0])), // eave cornice
    // Terracotta hipped roof + side wing flat roof terrace
    part(cone(0.58, 0.30, 4), '#C45634', mat([-0.08, 1.05, 0], [1.08, 1, 0.92], [0, Math.PI / 4, 0])),
    // Signature Rio blue cylindrical rooftop water tank (caixa d'água)
    part(cyl(0.09, 0.09, 0.14, 8), '#2A7EC8', mat([0.22, 0.96, -0.14])),
    part(cyl(0.095, 0.095, 0.025, 8), '#1F629E', mat([0.22, 1.03, -0.14])),
    // Juliet balconies + shutters + warm lit windows + striped awning
    part(box(0.56, 0.04, 0.14), '#D8CEBC', mat([0, 0.48, 0.34])),
    part(box(0.56, 0.10, 0.02), '#2C3238', mat([0, 0.54, 0.40])),
    part(box(0.14, 0.26, 0.03), '#3A281C', mat([0, 0.22, 0.315])),
    part(box(0.46, 0.08, 0.18), '#D84832', mat([0, 0.38, 0.36], [1, 1, 1], [0.35, 0, 0])),
  ];
  for (const sx of [-0.22, 0.22]) {
    parts.push(
      part(box(0.12, 0.16, 0.03), '#FFE29A', mat([sx, 0.66, 0.315])),
      part(box(0.04, 0.17, 0.035), '#2E6EA0', mat([sx - 0.08, 0.66, 0.315])),
      part(box(0.04, 0.17, 0.035), '#2E6EA0', mat([sx + 0.08, 0.66, 0.315])),
    );
  }
  return merge(parts);
}

function favelaCluster(): THREE.BufferGeometry {
  // Iconic hillside cluster of 4 stepped colorful miniature houses with stairs, rooftop awnings & blue water tanks
  const parts: THREE.BufferGeometry[] = [
    // Lower left terracotta brick house
    part(box(0.42, 0.44, 0.40), '#D46A42', mat([-0.22, 0.22, 0.12])),
    part(box(0.45, 0.04, 0.43), '#B8ACA0', mat([-0.22, 0.45, 0.12])),
    part(cyl(0.065, 0.065, 0.10, 8), '#2A7EC8', mat([-0.30, 0.51, 0.06])),
    // Lower right ochre stucco house
    part(box(0.40, 0.48, 0.38), '#E8B852', mat([0.20, 0.24, 0.14])),
    part(box(0.43, 0.04, 0.41), '#C8BEB0', mat([0.20, 0.49, 0.14])),
    // Upper left turquoise hillside house
    part(box(0.42, 0.58, 0.40), '#3898A8', mat([-0.16, 0.44, -0.22])),
    part(box(0.46, 0.04, 0.44), '#D4CCC0', mat([-0.16, 0.74, -0.22], [1, 1, 1], [0.08, 0, 0])),
    // Upper right coral-pink & whitewashed house with tin gable roof
    part(box(0.40, 0.64, 0.38), '#E67A72', mat([0.22, 0.48, -0.20])),
    part(box(0.44, 0.04, 0.42), '#9EA6AC', mat([0.22, 0.81, -0.20], [1, 1, 1], [-0.08, 0, 0.06])),
    part(cyl(0.065, 0.065, 0.10, 8), '#2A7EC8', mat([0.28, 0.87, -0.24])),
    // Central stepped concrete alleyway stairs & lit windows
    part(box(0.12, 0.36, 0.56), '#B8B0A4', mat([0.01, 0.20, -0.02], [1, 1, 1], [0.45, 0, 0])),
    part(box(0.09, 0.10, 0.03), '#FFE29A', mat([-0.22, 0.28, 0.325])),
    part(box(0.09, 0.10, 0.03), '#FFE29A', mat([0.20, 0.32, 0.335])),
    part(box(0.09, 0.10, 0.03), '#FFE29A', mat([-0.16, 0.58, -0.015])),
    part(box(0.09, 0.10, 0.03), '#FFE29A', mat([0.22, 0.62, -0.005])),
  ];
  return merge(parts);
}

function cableStation(): THREE.BufferGeometry {
  // Bondinho / Aerial Cableway terminal station with concrete piers, glass-and-steel vaulted roof & bullwheel gantry
  return merge([
    part(box(0.92, 0.14, 0.74), '#9A948A', mat([0, 0.07, 0])),
    part(box(0.84, 0.34, 0.66), '#EAE4D8', mat([0, 0.30, 0])),
    part(box(0.76, 0.22, 0.58), '#7CC7DC', mat([0, 0.54, 0])), // panoramic glass boarding hall
    // Vaulted roof + red accent trim
    part(cyl(0.34, 0.34, 0.90, 10), '#D84832', mat([0, 0.68, 0], [1, 0.45, 1], [0, 0, Math.PI / 2])),
    // Front steel cable gantry & twin bullwheels
    part(box(0.08, 0.46, 0.08), '#3A4046', mat([-0.26, 0.52, 0.42])),
    part(box(0.08, 0.46, 0.08), '#3A4046', mat([0.26, 0.52, 0.42])),
    part(box(0.64, 0.07, 0.09), '#D84832', mat([0, 0.74, 0.42])),
    part(cyl(0.14, 0.14, 0.04, 10), '#262A2E', mat([-0.18, 0.70, 0.36])),
    part(cyl(0.14, 0.14, 0.04, 10), '#262A2E', mat([0.18, 0.70, 0.36])),
  ]);
}

function riad(): THREE.BufferGeometry {
  // Sahara mudbrick & zellige courtyard house with windcatcher tower (malqaf), mashrabiya & sun awning
  return merge([
    part(box(0.76, 0.08, 0.72), '#A8784A', mat([0, 0.04, 0])),
    part(box(0.70, 0.52, 0.66), '#D89E64', mat([0, 0.32, 0])),
    part(box(0.74, 0.07, 0.70), '#C48850', mat([0, 0.60, 0])),
    // Windcatcher tower (malqaf) on corner
    part(box(0.24, 0.38, 0.24), '#CE945A', mat([-0.18, 0.78, -0.14])),
    part(box(0.28, 0.05, 0.28), '#2FA3A3', mat([-0.18, 0.98, -0.14])),
    // Carved wooden mashrabiya oriel window + horseshoe arch doorway + awning
    part(box(0.22, 0.20, 0.08), '#6A4224', mat([0.14, 0.38, 0.35])),
    part(box(0.16, 0.26, 0.04), '#247A84', mat([-0.14, 0.18, 0.335])),
    part(box(0.34, 0.04, 0.22), '#E06A2E', mat([0.12, 0.62, 0.10], [1, 1, 1], [0.22, 0, 0])),
  ]);
}

function minaret(): THREE.BufferGeometry {
  // Tall slender Silk Road Kalyan-style brick & turquoise mosaic minaret with muqarnas lantern crown
  return merge([
    part(box(0.42, 0.14, 0.42), '#B89E74', mat([0, 0.07, 0])),
    part(cyl(0.13, 0.19, 1.48, 12), '#D8BE94', mat([0, 0.86, 0])),
    // Ornamental glazed tile bands
    part(cyl(0.175, 0.18, 0.08, 12), '#2FA3A3', mat([0, 0.48, 0])),
    part(cyl(0.155, 0.16, 0.08, 12), '#247A84', mat([0, 0.92, 0])),
    part(cyl(0.14, 0.145, 0.08, 12), '#E8B84A', mat([0, 1.32, 0])),
    // Muqarnas balcony & arched lantern pavilion
    part(cyl(0.22, 0.14, 0.12, 12), '#C8AE84', mat([0, 1.62, 0])),
    part(cyl(0.12, 0.13, 0.26, 10), '#247A84', mat([0, 1.80, 0])),
    part(new THREE.SphereGeometry(0.14, 12, 8), '#2FA3A3', mat([0, 1.98, 0], [1, 1.25, 1])),
    part(cyl(0.015, 0.025, 0.20, 6), '#E8B84A', mat([0, 2.22, 0])),
  ]);
}

function moonBridge(): THREE.BufferGeometry {
  // High semicircular vermilion-lacquered Oriental moon bridge with stone steps & golden finials
  const parts: THREE.BufferGeometry[] = [];
  const N = 13;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const x = (u - 0.5) * 1.65;
    const archY = Math.sin(u * Math.PI) * 0.48;
    const pitch = -Math.cos(u * Math.PI) * 0.52;
    parts.push(part(box(0.16, 0.05, 0.56), i % 2 ? '#C2362E' : '#A62820', mat([x, archY + 0.04, 0], [1, 1, 1], [0, 0, pitch])));
    if (i % 2 === 0) {
      for (const sz of [-0.25, 0.25]) {
        parts.push(part(cyl(0.02, 0.022, 0.22, 6), '#C2362E', mat([x, archY + 0.16, sz])));
        parts.push(part(new THREE.SphereGeometry(0.032, 6, 5), '#E8B84A', mat([x, archY + 0.28, sz])));
      }
    }
  }
  return merge(parts);
}

function pagodaPavilion(): THREE.BufferGeometry {
  // Hexagonal Oriental garden & waterside pavilion with upturned vermilion eaves & golden finial
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.54, 0.58, 0.12, 6), '#8E8678', mat([0, 0.06, 0])),
    part(cyl(0.48, 0.50, 0.06, 6), '#B8322A', mat([0, 0.15, 0])),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(part(cyl(0.032, 0.036, 0.48, 6), '#B8322A', mat([Math.cos(a) * 0.40, 0.38, Math.sin(a) * 0.40])));
  }
  parts.push(
    part(cone(0.68, 0.22, 6), '#2A3034', mat([0, 0.70, 0])),
    part(cone(0.50, 0.24, 6), '#343C40', mat([0, 0.84, 0])),
    part(cyl(0.025, 0.04, 0.22, 6), '#E8B84A', mat([0, 1.04, 0])),
  );
  return merge(parts);
}

function treehouse(): THREE.BufferGeometry {
  // Multi-platform Amazon canopy observation treehouse wrapped around a giant ceiba trunk
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.12, 0.22, 2.35, 8), '#5A4634', mat([0, 1.15, 0]), 0.08, 12),
    // Lower platform + thatched hut at y = 1.05
    part(cyl(0.52, 0.48, 0.06, 8), '#7A5636', mat([0, 1.02, 0])),
    part(cyl(0.36, 0.36, 0.34, 8), '#9E744A', mat([0, 1.22, 0])),
    part(cone(0.54, 0.30, 8), '#C8A258', mat([0, 1.52, 0])),
    // Upper lookout deck at y = 1.85 + canopy crown
    part(cyl(0.38, 0.35, 0.05, 8), '#7A5636', mat([0.18, 1.78, 0.08])),
    part(cone(0.42, 0.24, 8), '#D2AE62', mat([0.18, 2.12, 0.08])),
    blob('#2E6A2A', mat([0, 2.42, 0], [0.78, 0.38, 0.78]), 91),
    blob('#3A7A30', mat([-0.38, 2.22, -0.18], [0.48, 0.28, 0.48]), 92),
  ];
  return merge(parts);
}

function boKaapHouse(): THREE.BufferGeometry {
  // Colorful Cape Town Bo-Kaap Georgian terraced house pair (bright cobalt & coral with white parapet cornices)
  return merge([
    // Left house: bright cobalt blue with white quoins & parapet
    part(box(0.44, 0.52, 0.54), '#2868B8', mat([-0.22, 0.28, 0])),
    part(box(0.46, 0.06, 0.56), '#F8F6F0', mat([-0.22, 0.56, 0])),
    part(box(0.24, 0.10, 0.06), '#F8F6F0', mat([-0.22, 0.62, 0.25])),
    // Right house: vibrant coral-rose with canary-yellow trim
    part(box(0.44, 0.46, 0.52), '#E25848', mat([0.22, 0.25, 0])),
    part(box(0.46, 0.06, 0.54), '#F8F6F0', mat([0.22, 0.50, 0])),
    part(box(0.22, 0.08, 0.06), '#F4C438', mat([0.22, 0.55, 0.24])),
    // Front stoep verandas & windows
    part(box(0.90, 0.06, 0.16), '#9A9288', mat([0, 0.03, 0.32])),
    part(box(0.11, 0.22, 0.03), '#F8F6F0', mat([-0.22, 0.17, 0.275])),
    part(box(0.11, 0.22, 0.03), '#F4C438', mat([0.22, 0.17, 0.265])),
    part(box(0.10, 0.12, 0.03), '#FFE29A', mat([-0.22, 0.38, 0.275])),
    part(box(0.10, 0.12, 0.03), '#FFE29A', mat([0.22, 0.35, 0.265])),
  ]);
}

function waterTank(): THREE.BufferGeometry {
  // Classic Outback / Pacific timber-trestle corrugated water tank tower
  const parts: THREE.BufferGeometry[] = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
    parts.push(part(cyl(0.03, 0.04, 0.78, 6), '#6A4A2E', mat([sx * 0.18, 0.39, sz * 0.18], [1, 1, 1], [sz * 0.08, 0, -sx * 0.08])));
  }
  parts.push(
    part(box(0.48, 0.04, 0.48), '#5C3E24', mat([0, 0.38, 0])),
    part(box(0.52, 0.05, 0.52), '#7A5636', mat([0, 0.78, 0])),
    part(cyl(0.28, 0.28, 0.44, 12), '#B8683C', mat([0, 1.02, 0])),
    part(cyl(0.29, 0.29, 0.03, 12), '#52585E', mat([0, 0.90, 0])),
    part(cyl(0.29, 0.29, 0.03, 12), '#52585E', mat([0, 1.12, 0])),
    part(cone(0.32, 0.16, 12), '#8E969C', mat([0, 1.32, 0])),
  );
  return merge(parts);
}

function rangerTower(): THREE.BufferGeometry {
  // Tall Pacific Northwest timber fire-lookout tower on cross-braced stilts with wraparound catwalk
  const parts: THREE.BufferGeometry[] = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
    parts.push(part(cyl(0.035, 0.05, 1.18, 6), '#5C4028', mat([sx * 0.22, 0.59, sz * 0.22], [1, 1, 1], [sz * 0.09, 0, -sx * 0.09])));
  }
  parts.push(
    part(box(0.56, 0.04, 0.56), '#6A4C30', mat([0, 0.56, 0])),
    part(box(0.68, 0.05, 0.68), '#8A6440', mat([0, 1.18, 0])), // wraparound catwalk deck
    part(box(0.70, 0.10, 0.70), '#5C4028', mat([0, 1.25, 0])), // railing band
    part(box(0.46, 0.36, 0.46), '#F2ECE0', mat([0, 1.38, 0])), // lookout cabin
    part(box(0.48, 0.14, 0.48), '#FFE29A', mat([0, 1.42, 0])), // 360-degree windows
    part(cone(0.46, 0.24, 4), '#2E5A38', mat([0, 1.68, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
  );
  return merge(parts);
}

function rorbu(): THREE.BufferGeometry {
  // Iconic Norwegian Lofoten red-ochre (#B83228) fisherman's cabin on wooden pilings with white trim & dock
  const parts: THREE.BufferGeometry[] = [
    // Timber deck on pilings
    part(box(0.76, 0.05, 0.68), '#7A5A3C', mat([0, 0.14, 0.06])),
    part(cyl(0.03, 0.035, 0.18, 6), '#4E3822', mat([-0.30, 0.07, 0.32])),
    part(cyl(0.03, 0.035, 0.18, 6), '#4E3822', mat([0.30, 0.07, 0.32])),
    part(cyl(0.03, 0.035, 0.18, 6), '#4E3822', mat([-0.30, 0.07, -0.22])),
    part(cyl(0.03, 0.035, 0.18, 6), '#4E3822', mat([0.30, 0.07, -0.22])),
    // Red-ochre timber cabin + crisp white corner boards & windows
    part(box(0.62, 0.44, 0.52), '#B83228', mat([0, 0.38, -0.02])),
    part(box(0.64, 0.04, 0.54), '#F6F4EE', mat([0, 0.59, -0.02])),
    part(cone(0.50, 0.32, 4), '#2A3036', mat([0, 0.76, -0.02], [1.05, 1, 0.9], [0, Math.PI / 4, 0])),
    part(box(0.12, 0.14, 0.03), '#FFE29A', mat([-0.14, 0.38, 0.245])),
    part(box(0.14, 0.16, 0.025), '#F6F4EE', mat([-0.14, 0.38, 0.242])),
    part(box(0.12, 0.24, 0.03), '#F6F4EE', mat([0.16, 0.30, 0.245])),
  ];
  return merge(parts);
}

function observatory(): THREE.BufferGeometry {
  // High-altitude Andean / Polar astronomical observatory dome with solar array & telemetry dish
  return merge([
    part(cyl(0.52, 0.56, 0.12, 14), '#7E868E', mat([0, 0.06, 0])),
    part(cyl(0.44, 0.46, 0.38, 14), '#F2F6FA', mat([0, 0.30, 0])),
    part(cyl(0.46, 0.46, 0.05, 14), '#3A6EA5', mat([0, 0.48, 0])),
    // Hemispherical silver dome + observing slit shutter
    part(new THREE.SphereGeometry(0.44, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), '#DCE6F0', mat([0, 0.50, 0])),
    part(box(0.10, 0.42, 0.48), '#2E3842', mat([0, 0.72, 0.04])),
    // Side control annex + solar panel wing + dish
    part(box(0.36, 0.26, 0.32), '#E6EEF4', mat([0.48, 0.22, 0])),
    part(box(0.38, 0.04, 0.34), '#D85A28', mat([0.48, 0.36, 0])),
    part(box(0.32, 0.02, 0.22), '#1F487E', mat([-0.54, 0.26, 0.12], [1, 1, 1], [0.35, 0, 0])),
  ]);
}

function machiya(): THREE.BufferGeometry {
  // Traditional Kyoto wooden townhouse: dark tile eaves, cedar lattice, glowing shoji screens & red chouchin lantern
  return merge([
    part(box(1.02, 0.08, 0.88), '#8A847A', mat([0, 0.04, 0])), // granite foundation plinth
    part(box(0.92, 0.48, 0.78), '#5E4028', mat([0, 0.32, 0])), // dark cedar ground story
    // Glowing warm shoji sliding doors
    part(box(0.56, 0.34, 0.03), '#FFE698', mat([-0.08, 0.28, 0.395])),
    part(box(0.58, 0.03, 0.04), '#4A301C', mat([-0.08, 0.32, 0.40])),
    part(box(0.03, 0.34, 0.04), '#4A301C', mat([-0.08, 0.28, 0.40])),
    part(box(0.03, 0.34, 0.04), '#4A301C', mat([-0.24, 0.28, 0.40])),
    part(box(0.03, 0.34, 0.04), '#4A301C', mat([0.08, 0.28, 0.40])),
    // Ground-story overhanging entrance canopy (hisashi)
    part(box(1.06, 0.06, 0.28), '#2E343C', mat([0, 0.56, 0.44], [1, 1, 1], [0.22, 0, 0])),
    // Hanging red chouchin lantern under eave
    part(cyl(0.055, 0.055, 0.13, 8), '#D8382C', mat([0.32, 0.44, 0.48])),
    // Plastered second story with latticed mushiko-mado windows
    part(box(0.86, 0.34, 0.72), '#EFE7D6', mat([0, 0.72, 0])),
    part(box(0.54, 0.18, 0.03), '#4A3220', mat([0, 0.73, 0.365])),
    part(box(0.46, 0.12, 0.035), '#FFE290', mat([0, 0.73, 0.368])),
    // Pitched dark kawara ceramic roof + white plaster ridge
    part(cone(0.76, 0.38, 4), '#2A3038', mat([0, 1.07, 0], [1.14, 1, 0.96], [0, Math.PI / 4, 0])),
    part(box(0.96, 0.05, 0.08), '#E6E0D2', mat([0, 1.24, 0])),
  ]);
}

function victorianRowhouse(): THREE.BufferGeometry {
  // San Francisco Painted Lady townhouse: pastel clapboard, 3-facet bay window, ornate gable & front stoop
  return merge([
    part(box(0.76, 0.16, 0.92), '#A49E94', mat([0, 0.08, 0])), // stone foundation
    part(box(0.30, 0.14, 0.22), '#BEB8AE', mat([-0.20, 0.07, 0.54])), // front stoop stairs
    part(box(0.72, 0.94, 0.84), '#98D4C6', mat([0, 0.63, 0])), // pastel main facade
    // Projecting 2-story bay window
    part(box(0.36, 0.86, 0.20), '#B6E6DA', mat([0.16, 0.62, 0.44])),
    // Crisp white cornices & horizontal trim bands
    part(box(0.76, 0.06, 0.90), '#F8F5EE', mat([0, 0.62, 0])),
    part(box(0.78, 0.08, 0.92), '#F8F5EE', mat([0, 1.12, 0])),
    // Warm lit bay & upper windows + dark recessed door
    part(box(0.24, 0.22, 0.04), '#FFE694', mat([0.16, 0.42, 0.54])),
    part(box(0.24, 0.24, 0.04), '#FFE694', mat([0.16, 0.84, 0.54])),
    part(box(0.18, 0.24, 0.03), '#FFE694', mat([-0.18, 0.84, 0.425])),
    part(box(0.16, 0.30, 0.04), '#3E2B20', mat([-0.20, 0.30, 0.425])),
    // Steep Victorian gable roof + finial ridge
    part(cone(0.58, 0.46, 4), '#444E5A', mat([0, 1.38, 0], [0.96, 1, 1.1], [0, Math.PI / 4, 0])),
    part(box(0.14, 0.22, 0.14), '#C67460', mat([-0.22, 1.46, -0.20])), // brick chimney
  ]);
}

function transamericaPyramid(): THREE.BufferGeometry {
  // Iconic San Francisco tapering precast-quartz spire with twin elevator wings & beacon tip
  return merge([
    part(box(1.12, 0.16, 1.12), '#5A626C', mat([0, 0.08, 0])), // podium plaza
    part(cyl(0.46, 0.62, 0.34, 4), '#C4CCD4', mat([0, 0.33, 0], [1, 1, 1], [0, Math.PI / 4, 0])), // braced base trusses
    // Slender tapering spire shaft + subtle horizontal window bands
    part(cone(0.60, 2.75, 4), '#ECEFF4', mat([0, 1.85, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
    part(cyl(0.28, 0.38, 0.18, 4), '#6E8CA8', mat([0, 1.25, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
    part(cyl(0.18, 0.28, 0.18, 4), '#6E8CA8', mat([0, 1.85, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
    // Twin cantilevered structural wings
    part(box(0.28, 1.55, 0.32), '#DCE2EA', mat([-0.36, 1.55, 0])),
    part(box(0.28, 1.55, 0.32), '#DCE2EA', mat([0.36, 1.55, 0])),
    // Illuminated glass pinnacle crown
    part(cone(0.12, 0.48, 4), '#FFF0B4', mat([0, 3.04, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
  ]);
}

function goldenGateBridge(): THREE.BufferGeometry {
  // International-Orange suspension bridge span: twin Art-Deco towers, roadway deck, concrete piers & parabolic cables
  const orange = '#C83C26';
  const darkOrange = '#A62F1C';
  const parts: THREE.BufferGeometry[] = [
    // Continuous steel girder roadway deck + lane surface
    part(box(2.90, 0.09, 0.46), orange, mat([0, 0.64, 0])),
    part(box(2.86, 0.03, 0.34), '#4A4E54', mat([0, 0.69, 0])),
  ];
  // Twin Art-Deco towers at x = -0.82 and x = +0.82
  for (const tx of [-0.82, 0.82]) {
    parts.push(part(box(0.24, 0.30, 0.60), '#A8AAA8', mat([tx, 0.15, 0]))); // concrete fender pier
    for (const tz of [-0.21, 0.21]) {
      parts.push(part(box(0.12, 1.48, 0.11), orange, mat([tx, 0.96, tz])));
      parts.push(part(box(0.09, 0.42, 0.08), darkOrange, mat([tx, 1.82, tz])));
    }
    // Horizontal cross-struts between tower legs
    for (const sy of [0.56, 1.05, 1.42, 1.72, 1.98]) {
      parts.push(part(box(0.10, 0.07, 0.46), orange, mat([tx, sy, 0])));
    }
  }
  // Catenary suspension cables + vertical suspender ropes across main and side spans
  const cableZ = [-0.21, 0.21];
  const segs = 12;
  for (const cz of cableZ) {
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const x0 = -0.82 + t0 * 1.64;
      const x1 = -0.82 + t1 * 1.64;
      const y0 = 0.72 + Math.pow(t0 * 2 - 1, 2) * 1.28;
      const y1 = 0.72 + Math.pow(t1 * 2 - 1, 2) * 1.28;
      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      parts.push(part(box(len + 0.02, 0.035, 0.035), orange, mat([mx, my, cz], [1, 1, 1], [0, 0, ang])));
      if (i > 0 && i % 2 === 0) {
        const drop = y0 - 0.66;
        parts.push(part(box(0.016, drop, 0.016), '#D87A64', mat([x0, 0.66 + drop * 0.5, cz])));
      }
    }
    // Side backstay cables down to anchorages
    for (const sgn of [-1, 1]) {
      const len = Math.hypot(0.62, 1.32);
      const ang = Math.atan2(1.32, 0.62) * -sgn;
      parts.push(part(box(len, 0.032, 0.032), orange, mat([sgn * 1.13, 1.34, cz], [1, 1, 1], [0, 0, ang])));
    }
  }
  return merge(parts);
}

function pyramidMonument(): THREE.BufferGeometry {
  // Stepped Sahara limestone pyramid with gold electrum capstone & ceremonial causeway
  const parts: THREE.BufferGeometry[] = [
    part(box(1.52, 0.14, 1.52), '#D8BE94', mat([0, 0.07, 0])),
    part(box(1.24, 0.20, 1.24), '#E2C89C', mat([0, 0.24, 0])),
    part(box(0.96, 0.22, 0.96), '#E6CE9E', mat([0, 0.45, 0])),
    part(box(0.68, 0.22, 0.68), '#EAD4A4', mat([0, 0.67, 0])),
    part(box(0.42, 0.20, 0.42), '#EFE0B4', mat([0, 0.88, 0])),
    // Gleaming golden pyramidion capstone
    part(cone(0.28, 0.30, 4), '#E8BE42', mat([0, 1.12, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
    // Flanked entrance pylon & ceremonial sandstone causeway
    part(box(0.30, 0.10, 0.52), '#D4B686', mat([0, 0.05, 0.94])),
    part(box(0.18, 0.24, 0.12), '#C8A676', mat([-0.14, 0.12, 0.82])),
    part(box(0.18, 0.24, 0.12), '#C8A676', mat([0.14, 0.12, 0.82])),
  ];
  return merge(parts);
}

function harborMarina(): THREE.BufferGeometry {
  // Savanna coastline pier head & ferry ticket kiosk anchoring the spiral start (s = 0.00)
  const parts: THREE.BufferGeometry[] = [
    part(box(1.45, 0.12, 0.95), '#C4B69C', mat([0, 0.06, 0])), // seawall quay stone apron
    // Timber harbor pier extending over water
    part(box(0.68, 0.06, 1.15), '#8A623E', mat([0, 0.08, 0.98])),
    part(cyl(0.04, 0.045, 0.24, 6), '#543A24', mat([-0.28, 0.12, 0.65])),
    part(cyl(0.04, 0.045, 0.24, 6), '#543A24', mat([0.28, 0.12, 0.65])),
    part(cyl(0.04, 0.045, 0.24, 6), '#543A24', mat([-0.28, 0.12, 1.38])),
    part(cyl(0.04, 0.045, 0.24, 6), '#543A24', mat([0.28, 0.12, 1.38])),
    // Striped canvas harbormaster kiosk + lit window
    part(box(0.56, 0.36, 0.48), '#F4EFE4', mat([-0.24, 0.28, -0.06])),
    part(box(0.28, 0.16, 0.03), '#FFE694', mat([-0.24, 0.30, 0.185])),
    part(cone(0.46, 0.22, 4), '#2A6E9E', mat([-0.24, 0.56, -0.06], [1.1, 1, 1.0], [0, Math.PI / 4, 0])),
    // Harbor beacon post with warm lamp
    part(cyl(0.03, 0.04, 0.64, 6), '#2E3438', mat([0.42, 0.34, 0.18])),
    part(new THREE.SphereGeometry(0.075, 8, 6), '#FFE89A', mat([0.42, 0.68, 0.18])),
  ];
  return merge(parts);
}

function promenadeLamp(): THREE.BufferGeometry {
  // Cast-iron twin-globe coastal promenade lamp + teak boardwalk bench
  return merge([
    part(cyl(0.055, 0.07, 0.06, 8), '#262A2E', mat([0, 0.03, 0])),
    part(cyl(0.022, 0.034, 0.68, 6), '#2C3238', mat([0, 0.37, 0])),
    part(box(0.24, 0.026, 0.026), '#2C3238', mat([0, 0.70, 0])),
    part(new THREE.SphereGeometry(0.052, 8, 6), '#FFE89A', mat([-0.10, 0.74, 0])),
    part(new THREE.SphereGeometry(0.052, 8, 6), '#FFE89A', mat([0.10, 0.74, 0])),
    // Slatted wooden bench beside lamp
    part(box(0.40, 0.04, 0.14), '#8E5C38', mat([0.28, 0.12, 0.04])),
    part(box(0.40, 0.10, 0.03), '#7A4C2C', mat([0.28, 0.18, -0.02])),
    part(box(0.04, 0.12, 0.14), '#262A2E', mat([0.12, 0.06, 0.04])),
    part(box(0.04, 0.12, 0.14), '#262A2E', mat([0.44, 0.06, 0.04])),
  ]);
}

function cafeBistro(): THREE.BufferGeometry {
  // Outdoor promenade bistro table with striped market parasol & pair of chairs
  return merge([
    part(cyl(0.16, 0.16, 0.025, 10), '#F4EFE6', mat([0, 0.22, 0])),
    part(cyl(0.016, 0.022, 0.22, 6), '#3E3630', mat([0, 0.11, 0])),
    part(cyl(0.014, 0.016, 0.56, 6), '#8A623E', mat([0, 0.38, 0])),
    part(cone(0.32, 0.14, 8), '#2E7DB5', mat([0, 0.66, 0])),
    part(cone(0.24, 0.12, 8), '#F4EFE4', mat([0, 0.69, 0], [1, 1, 1], [0, Math.PI / 8, 0])),
    part(box(0.11, 0.08, 0.11), '#C85A3A', mat([-0.22, 0.08, 0.04])),
    part(box(0.11, 0.08, 0.11), '#C85A3A', mat([0.22, 0.08, -0.04])),
  ]);
}

/** Biome gate arch spanning the path (local X = across the path). */
export function gateGeometry(color: string, stone: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sgn of [-1, 1]) {
    const px = sgn * 0.95;
    // Stepped stone foundation pedestal + carved collar
    parts.push(part(box(0.28, 0.1, 0.28), stone, mat([px, 0.05, 0])));
    parts.push(part(box(0.22, 0.08, 0.22), '#7A7266', mat([px, 0.14, 0])));
    // Main column + bronze collar bands
    parts.push(part(cyl(0.075, 0.095, 1.24, 9), stone, mat([px, 0.68, 0])));
    parts.push(part(cyl(0.095, 0.095, 0.05, 9), '#C89A3E', mat([px, 0.24, 0])));
    parts.push(part(cyl(0.088, 0.088, 0.05, 9), '#C89A3E', mat([px, 1.16, 0])));
    // Capital bracket & diagonal brace supporting the arch lintel
    parts.push(part(box(0.24, 0.09, 0.22), stone, mat([px, 1.24, 0])));
    parts.push(part(box(0.06, 0.28, 0.07), color, mat([px - sgn * 0.14, 1.12, 0], [1, 1, 1], [0, 0, sgn * 0.62])));
    // Hanging lantern assembly at each side of the gate
    parts.push(part(cyl(0.05, 0.04, 0.12, 6), '#FFE28A', mat([px, 1.05, 0.14])));
    parts.push(part(cone(0.07, 0.05, 6), '#3E3228', mat([px, 1.12, 0.14])));
  }
  // Double-tiered overhanging cross-beams + upturned ridge finials + central emblem tablet
  parts.push(part(box(2.18, 0.08, 0.14), color, mat([0, 1.12, 0])));
  parts.push(part(box(2.42, 0.12, 0.2), color, mat([0, 1.31, 0])));
  parts.push(part(box(2.54, 0.06, 0.24), '#3E342C', mat([0, 1.39, 0])));
  parts.push(part(box(0.42, 0.24, 0.08), '#D4A238', mat([0, 1.22, 0.08])));
  parts.push(part(box(0.36, 0.18, 0.09), '#F4EBD8', mat([0, 1.22, 0.085])));
  return merge(parts);
}

export function waystoneGeometry(): THREE.BufferGeometry {
  // Carved octagonal milestone shrine with stepped plinth, rune band, and 4-pronged lantern cradle
  return merge([
    part(cyl(0.15, 0.17, 0.06, 8), '#6E665C', mat([0, 0.03, 0])),
    part(cyl(0.12, 0.14, 0.05, 8), '#827A6E', mat([0, 0.085, 0])),
    part(cyl(0.075, 0.105, 0.24, 8), '#968E82', mat([0, 0.22, 0]), 0.04, 3),
    part(cyl(0.09, 0.09, 0.035, 8), '#C89A3E', mat([0, 0.21, 0])), // brass rune collar
    part(cyl(0.105, 0.08, 0.05, 8), '#5E564C', mat([0, 0.34, 0])), // lantern capital
    part(cyl(0.045, 0.065, 0.04, 8), '#463E36', mat([0, 0.37, 0])), // crystal socket
  ]);
}

export function flagGeometry(accent: string): THREE.BufferGeometry {
  return merge([
    part(cyl(0.14, 0.16, 0.06, 10), '#6E665A', mat([0, 0.03, 0])),
    part(cyl(0.09, 0.12, 0.05, 10), '#C89A3E', mat([0, 0.075, 0])),
    part(cyl(0.02, 0.026, 1.04, 7), '#5A4028', mat([0, 0.54, 0])),
    part(box(0.04, 0.03, 0.04), '#D4A030', mat([0, 0.92, 0])),
    // Heraldic pennant with golden border trim
    part(cone(0.22, 0.46, 4), accent, mat([0.22, 0.86, 0], [1, 1, 0.08], [0, 0, -Math.PI / 2])),
    part(box(0.42, 0.025, 0.025), '#D4A030', mat([0.21, 0.98, 0])),
    part(new THREE.SphereGeometry(0.048, 8, 6), '#E2B038', mat([0, 1.07, 0])),
  ]);
}

export type PropKind =
  | 'grass' | 'acacia' | 'baobab' | 'hut' | 'bush' | 'rock' | 'olive' | 'cypress' | 'house' | 'flatHouse'
  | 'palm' | 'yurt' | 'dome' | 'bamboo' | 'pagoda' | 'jungleTree' | 'fern' | 'fynbos' | 'lighthouse'
  | 'eucalyptus' | 'monolith' | 'redwood' | 'spruce' | 'snowSpruce' | 'ruins' | 'iceShard' | 'cabin'
  | 'station' | 'geyser' | 'giraffe' | 'boat'
  | 'boma' | 'termiteMound' | 'well' | 'bedouinTent' | 'marketStall' | 'kite' | 'watchtower' | 'stoneLantern'
  | 'archBridge' | 'torii' | 'pier' | 'vine' | 'lavender' | 'teaBush' | 'windmillTower' | 'windpumpTower'
  | 'totemPole' | 'logPile' | 'canoe' | 'staveChurch' | 'stoneWall' | 'ropeBridge' | 'igloo' | 'summitFlag'
  | 'stiltHut' | 'hayStack' | 'amphorae' | 'scarecrow' | 'ger' | 'agave' | 'serac' | 'lotus'
  | 'safariTent' | 'waterholeRocks' | 'aqueduct' | 'colonnade' | 'pergola' | 'obelisk' | 'kasbah' | 'carpetCamp'
  | 'bazaarGate' | 'caravanBales' | 'prayerFlags' | 'teaHouse' | 'cherryTree' | 'bambooWater'
  | 'stepPyramid' | 'giantLily' | 'fallenLog' | 'capeDutch' | 'protea' | 'outbackShed' | 'rockShelter'
  | 'longhouse' | 'hollowLog' | 'longship' | 'fishRack' | 'runestone' | 'incaGate' | 'terraceWall'
  | 'snowcat' | 'iceberg'
  | 'beachUmbrella' | 'beachKiosk' | 'promenadeTile' | 'villa' | 'favelaCluster' | 'cableStation'
  | 'riad' | 'minaret' | 'moonBridge' | 'pagodaPavilion' | 'treehouse' | 'boKaapHouse'
  | 'waterTank' | 'rangerTower' | 'rorbu' | 'observatory'
  | 'machiya' | 'victorianRowhouse' | 'transamericaPyramid' | 'goldenGateBridge' | 'pyramidMonument' | 'harborMarina' | 'promenadeLamp' | 'cafeBistro';

export const PROP_BUILDERS: Record<PropKind, () => THREE.BufferGeometry> = {
  grass, acacia, baobab, hut, bush, rock, olive, cypress, house, flatHouse, palm, yurt, dome, bamboo, pagoda,
  jungleTree, fern, fynbos, lighthouse, eucalyptus, monolith, redwood, spruce, snowSpruce, ruins, iceShard,
  cabin, station, geyser, giraffe, boat,
  boma, termiteMound, well, bedouinTent, marketStall, kite, watchtower, stoneLantern, archBridge, torii, pier,
  vine, lavender, teaBush, windmillTower, windpumpTower, totemPole, logPile, canoe, staveChurch, stoneWall,
  ropeBridge, igloo, summitFlag, stiltHut, hayStack, amphorae, scarecrow, ger, agave, serac, lotus,
  safariTent, waterholeRocks, aqueduct, colonnade, pergola, obelisk, kasbah, carpetCamp,
  bazaarGate, caravanBales, prayerFlags, teaHouse, cherryTree, bambooWater,
  stepPyramid, giantLily, fallenLog, capeDutch, protea, outbackShed, rockShelter,
  longhouse, hollowLog, longship, fishRack, runestone, incaGate, terraceWall,
  snowcat, iceberg,
  beachUmbrella, beachKiosk, promenadeTile, villa, favelaCluster, cableStation,
  riad, minaret, moonBridge, pagodaPavilion, treehouse, boKaapHouse,
  waterTank, rangerTower, rorbu, observatory,
  machiya, victorianRowhouse, transamericaPyramid, goldenGateBridge, pyramidMonument, harborMarina, promenadeLamp, cafeBistro,
};

/** Props that should bend in the wind (vertex sway in the shader). */
export const SWAY_KINDS = new Set<PropKind>(['grass', 'acacia', 'olive', 'cypress', 'palm', 'bamboo', 'jungleTree', 'fern', 'fynbos', 'eucalyptus', 'redwood', 'spruce', 'snowSpruce', 'bush', 'vine', 'lavender', 'agave', 'cherryTree', 'protea']);
/** Props too small to bother casting shadows. */
export const NO_SHADOW_KINDS = new Set<PropKind>(['grass', 'fern', 'fynbos', 'bush', 'boat', 'vine', 'lavender', 'teaBush', 'lotus', 'agave', 'giantLily', 'promenadeTile']);

/** Cultivated rows (vineyards, lavender, tea, beach umbrellas) laid along the path tangent. */
export interface FieldSpec {
  kind: PropKind;
  s: number;
  offset: number;
  rows: number;
  perRow: number;
  spacing: number;
  rowGap: number;
  scale?: number;
}

export const FIELDS: FieldSpec[] = [
  // Savanna coastal beach umbrellas (avoiding s=0.028 river mouth) & agricultural rows
  { kind: 'beachUmbrella', s: 0.017, offset: 3.05, rows: 2, perRow: 4, spacing: 0.82, rowGap: 0.65, scale: 0.72 },
  { kind: 'beachUmbrella', s: 0.064, offset: 2.95, rows: 2, perRow: 5, spacing: 0.82, rowGap: 0.65, scale: 0.72 },
  // Mediterranean vineyards, lavender terraces & Copacabana-style beach umbrella rows
  { kind: 'vine', s: 0.098, offset: -3.2, rows: 4, perRow: 9, spacing: 0.36, rowGap: 0.42, scale: 1.1 },
  { kind: 'beachUmbrella', s: 0.114, offset: 3.15, rows: 2, perRow: 6, spacing: 0.80, rowGap: 0.65, scale: 0.74 },
  { kind: 'beachUmbrella', s: 0.136, offset: 3.05, rows: 2, perRow: 6, spacing: 0.80, rowGap: 0.65, scale: 0.74 },
  { kind: 'lavender', s: 0.142, offset: -2.6, rows: 4, perRow: 8, spacing: 0.32, rowGap: 0.38, scale: 1.2 },
  { kind: 'vine', s: 0.158, offset: 2.2, rows: 3, perRow: 8, spacing: 0.36, rowGap: 0.42, scale: 1.1 },
  // Sahara date-palm / oasis garden beds & Red Sea beach umbrellas
  { kind: 'beachUmbrella', s: 0.196, offset: 2.85, rows: 2, perRow: 5, spacing: 0.80, rowGap: 0.65, scale: 0.72 },
  // Silk Road steppe orchard rows
  { kind: 'lavender', s: 0.272, offset: -2.5, rows: 3, perRow: 7, spacing: 0.34, rowGap: 0.4, scale: 1.1 },
  // Orient terraced tea plantations & lotus pond
  { kind: 'teaBush', s: 0.35, offset: -2.8, rows: 5, perRow: 9, spacing: 0.34, rowGap: 0.4, scale: 1.1 },
  { kind: 'teaBush', s: 0.404, offset: 2.2, rows: 4, perRow: 8, spacing: 0.34, rowGap: 0.4, scale: 1.1 },
  { kind: 'lotus', s: 0.395, offset: -4.8, rows: 3, perRow: 4, spacing: 0.6, rowGap: 0.6, scale: 1.2 },
  // Cape Winelands vineyards
  { kind: 'vine', s: 0.518, offset: -3.2, rows: 4, perRow: 8, spacing: 0.36, rowGap: 0.42, scale: 1.1 },
  { kind: 'lavender', s: 0.556, offset: 2.2, rows: 3, perRow: 7, spacing: 0.34, rowGap: 0.38, scale: 1.15 },
  // Andes terraced agave & highland crops
  { kind: 'agave', s: 0.865, offset: -2.2, rows: 3, perRow: 6, spacing: 0.38, rowGap: 0.42, scale: 1.15 },
  { kind: 'agave', s: 0.884, offset: 2.0, rows: 3, perRow: 6, spacing: 0.38, rowGap: 0.42, scale: 1.1 },
];

export interface ScatterEntry {
  kind: PropKind;
  weight: number;
  scale: [number, number];
  /** Optional per-instance tint (multiplied with vertex colors) */
  tint?: string;
}

export interface BiomeScatter {
  density: number;
  entries: ScatterEntry[];
}

/** Scatter tables indexed by biome order — enriched for @xthomasms miniature density across all 12 biomes. */
export const BIOME_SCATTER: BiomeScatter[] = [
  // 0 savanna — golden grass, acacias, baobabs, huts, weaver nests
  { density: 1.22, entries: [
    { kind: 'grass', weight: 10, scale: [0.9, 1.5], tint: '#E2B860' },
    { kind: 'acacia', weight: 1.85, scale: [0.85, 1.32] },
    { kind: 'bush', weight: 1.5, scale: [0.7, 1.15], tint: '#B8B070' },
    { kind: 'rock', weight: 0.75, scale: [0.5, 1.25], tint: '#C49A70' },
    { kind: 'baobab', weight: 0.26, scale: [0.85, 1.18] },
    { kind: 'hut', weight: 0.16, scale: [0.78, 0.98] },
    { kind: 'termiteMound', weight: 0.14, scale: [0.7, 1.05] },
  ] },
  // 1 mediterranean — olives, cypress, villas, houses, coastal pines
  { density: 1.25, entries: [
    { kind: 'grass', weight: 5, scale: [0.8, 1.2], tint: '#B8B878' },
    { kind: 'olive', weight: 3.4, scale: [0.82, 1.22] },
    { kind: 'cypress', weight: 1.85, scale: [0.85, 1.38] },
    { kind: 'bush', weight: 1.2, scale: [0.6, 1.05], tint: '#9AA070' },
    { kind: 'rock', weight: 0.9, scale: [0.5, 1.05], tint: '#E6DCCB' },
    { kind: 'house', weight: 0.22, scale: [0.78, 0.98] },
    { kind: 'flatHouse', weight: 0.18, scale: [0.76, 0.96] },
    { kind: 'villa', weight: 0.12, scale: [0.75, 0.94] },
  ] },
  // 2 sahara — oasis palms, sandstone outcrops, desert scrub, adobe riads
  { density: 0.48, entries: [
    { kind: 'rock', weight: 2.2, scale: [0.55, 1.45], tint: '#D8A066' },
    { kind: 'bush', weight: 1.2, scale: [0.45, 0.78], tint: '#A89A5A' },
    { kind: 'palm', weight: 0.85, scale: [0.82, 1.2] },
    { kind: 'riad', weight: 0.11, scale: [0.76, 0.95] },
    { kind: 'bedouinTent', weight: 0.12, scale: [0.78, 0.98] },
  ] },
  // 3 silk road — steppe grass, rocks, yurts, cypress, caravan bales
  { density: 1.08, entries: [
    { kind: 'grass', weight: 10, scale: [0.8, 1.3], tint: '#C8C47A' },
    { kind: 'rock', weight: 1.0, scale: [0.5, 1.15], tint: '#A89C80' },
    { kind: 'bush', weight: 1.0, scale: [0.5, 0.95], tint: '#9AA060' },
    { kind: 'cypress', weight: 0.55, scale: [0.75, 1.15], tint: '#7A9A68' },
    { kind: 'yurt', weight: 0.22, scale: [0.85, 1.1] },
    { kind: 'minaret', weight: 0.06, scale: [0.78, 0.95] },
  ] },
  // 4 orient — bamboo groves, sakura blossoms, pines, lanterns, pavilions
  { density: 1.25, entries: [
    { kind: 'bamboo', weight: 2.9, scale: [0.75, 1.18] },
    { kind: 'cherryTree', weight: 0.95, scale: [0.8, 1.18] },
    { kind: 'grass', weight: 5, scale: [0.8, 1.2], tint: '#9CC070' },
    { kind: 'spruce', weight: 1.0, scale: [0.65, 0.95], tint: '#9AC08A' },
    { kind: 'rock', weight: 0.75, scale: [0.5, 1.05], tint: '#9EA4A0' },
    { kind: 'stoneLantern', weight: 0.18, scale: [0.8, 1.05] },
    { kind: 'pagodaPavilion', weight: 0.09, scale: [0.78, 0.95] },
  ] },
  // 5 amazon — dense multi-tier rainforest canopy, ferns, palms, canopy treehouses
  { density: 1.48, entries: [
    { kind: 'jungleTree', weight: 3.6, scale: [0.85, 1.38] },
    { kind: 'fern', weight: 4.4, scale: [0.75, 1.35] },
    { kind: 'bush', weight: 2.3, scale: [0.8, 1.35], tint: '#7AB070' },
    { kind: 'palm', weight: 0.85, scale: [0.82, 1.12] },
    { kind: 'treehouse', weight: 0.10, scale: [0.78, 0.96] },
    { kind: 'stiltHut', weight: 0.12, scale: [0.78, 0.98] },
  ] },
  // 6 cape — fynbos, king proteas, sandstone boulders, Bo-Kaap & Cape Dutch cottages
  { density: 1.18, entries: [
    { kind: 'fynbos', weight: 4.8, scale: [0.8, 1.35] },
    { kind: 'protea', weight: 1.5, scale: [0.85, 1.3] },
    { kind: 'rock', weight: 1.7, scale: [0.6, 1.5], tint: '#B4A894' },
    { kind: 'grass', weight: 3.2, scale: [0.8, 1.15], tint: '#B4B880' },
    { kind: 'boKaapHouse', weight: 0.18, scale: [0.78, 0.96] },
    { kind: 'olive', weight: 0.45, scale: [0.75, 1.05] },
  ] },
  // 7 outback — eucalyptus, spinifex, red ironstone rocks, homestead sheds & water tanks
  { density: 0.78, entries: [
    { kind: 'grass', weight: 4.2, scale: [0.9, 1.4], tint: '#D6C070' },
    { kind: 'eucalyptus', weight: 1.45, scale: [0.82, 1.2] },
    { kind: 'rock', weight: 1.75, scale: [0.6, 1.45], tint: '#C46A40' },
    { kind: 'bush', weight: 1.2, scale: [0.5, 0.85], tint: '#A8A070' },
    { kind: 'waterTank', weight: 0.12, scale: [0.78, 0.98] },
    { kind: 'termiteMound', weight: 0.16, scale: [0.75, 1.15] },
  ] },
  // 8 pacific — giant redwoods, sword ferns, Douglas firs, ranger towers & cabins
  { density: 1.32, entries: [
    { kind: 'redwood', weight: 2.6, scale: [0.85, 1.32] },
    { kind: 'fern', weight: 3.4, scale: [0.75, 1.18], tint: '#8AB070' },
    { kind: 'spruce', weight: 1.35, scale: [0.9, 1.25] },
    { kind: 'rock', weight: 0.75, scale: [0.5, 1.05], tint: '#9A928A' },
    { kind: 'cabin', weight: 0.12, scale: [0.78, 0.96] },
    { kind: 'logPile', weight: 0.14, scale: [0.8, 1.05] },
  ] },
  // 9 boreal — dense spruce taiga, snow spruces, Nordic rorbu fishing cabins
  { density: 1.35, entries: [
    { kind: 'spruce', weight: 5.4, scale: [0.82, 1.42] },
    { kind: 'snowSpruce', weight: 1.6, scale: [0.82, 1.25] },
    { kind: 'rock', weight: 0.95, scale: [0.5, 1.25], tint: '#A0A6AA' },
    { kind: 'bush', weight: 0.9, scale: [0.5, 0.85], tint: '#7A8A6A' },
    { kind: 'rorbu', weight: 0.14, scale: [0.76, 0.95] },
  ] },
  // 10 andes — high puna tussock grass, craggy granite, Incan stone terraces & ruins
  { density: 0.82, entries: [
    { kind: 'grass', weight: 5.2, scale: [0.8, 1.25], tint: '#C8BE80' },
    { kind: 'rock', weight: 2.8, scale: [0.6, 1.65], tint: '#A49A8C' },
    { kind: 'bush', weight: 0.85, scale: [0.45, 0.78], tint: '#8A9060' },
    { kind: 'agave', weight: 0.45, scale: [0.75, 1.08] },
    { kind: 'stoneWall', weight: 0.16, scale: [0.8, 1.05] },
  ] },
  // 11 antarctica — crystalline ice shards, blue seracs, snow drifts & polar domes
  { density: 0.65, entries: [
    { kind: 'iceShard', weight: 3.4, scale: [0.65, 1.65] },
    { kind: 'serac', weight: 0.65, scale: [0.65, 1.15] },
    { kind: 'rock', weight: 0.75, scale: [0.5, 1.05], tint: '#8E9AA6' },
    { kind: 'igloo', weight: 0.12, scale: [0.78, 0.98] },
  ] },
];

/** Handcrafted landmarks: { kind, s along path, offset (+out/−in), scale, rot }. */
export interface LandmarkSpec {
  kind: PropKind;
  s: number;
  offset: number;
  scale?: number;
  rot?: number;
  /** Span the path like a gate (local X across the path) */
  across?: boolean;
}

export const LANDMARKS: LandmarkSpec[] = [
  // ============================================================================
  // 0. SAVANNA (s = 0.00..0.083) — Harbor marina start, kraal village, safari lodge, kiosks & boardwalk
  // ============================================================================
  { kind: 'harborMarina', s: 0.002, offset: 3.15, scale: 1.25, rot: Math.PI },
  { kind: 'promenadeLamp', s: 0.011, offset: 1.38, scale: 0.95 },
  { kind: 'promenadeLamp', s: 0.019, offset: 1.38, scale: 0.95 },
  { kind: 'promenadeLamp', s: 0.068, offset: 1.38, scale: 0.95 },
  { kind: 'cafeBistro', s: 0.014, offset: 2.05, scale: 1.05, rot: 0.2 },
  { kind: 'cafeBistro', s: 0.062, offset: 2.08, scale: 1.05, rot: -0.2 },
  { kind: 'baobab', s: 0.015, offset: -2.5, scale: 1.65 },
  { kind: 'baobab', s: 0.038, offset: 2.35, scale: 1.35, rot: 0.7 },
  { kind: 'baobab', s: 0.056, offset: 2.5, scale: 1.4, rot: 1.2 },
  { kind: 'beachKiosk', s: 0.017, offset: 2.5, scale: 1.05, rot: 0.2 },
  { kind: 'beachKiosk', s: 0.066, offset: 2.35, scale: 1.0, rot: -0.3 },
  { kind: 'pier', s: 0.021, offset: 3.55, scale: 1.15 },
  { kind: 'boat', s: 0.021, offset: 5.0, scale: 1.15, rot: 0.4 },
  { kind: 'hut', s: 0.062, offset: -2.4, scale: 1.05 },
  { kind: 'hut', s: 0.068, offset: -3.2, scale: 0.95, rot: 1 },
  { kind: 'hut', s: 0.058, offset: -3.4, scale: 0.9, rot: 2 },
  { kind: 'hut', s: 0.065, offset: -4.1, scale: 0.92, rot: 1.5 },
  { kind: 'hut', s: 0.072, offset: -2.6, scale: 0.96, rot: 0.4 },
  { kind: 'boma', s: 0.063, offset: -2.9, scale: 1.3 },
  { kind: 'safariTent', s: 0.041, offset: 2.0, scale: 1.15, rot: 0.3 },
  { kind: 'safariTent', s: 0.045, offset: 2.6, scale: 1.05, rot: -0.2 },
  { kind: 'rangerTower', s: 0.037, offset: -2.3, scale: 1.05, rot: 0.2 },
  { kind: 'waterholeRocks', s: 0.048, offset: -3.3, scale: 1.2, rot: 0.4 },
  { kind: 'waterholeRocks', s: 0.053, offset: -5.6, scale: 1.3, rot: 2.2 },
  { kind: 'giraffe', s: 0.035, offset: -3.0, scale: 1.2, rot: 0.6 },
  { kind: 'giraffe', s: 0.04, offset: -3.8, scale: 1.0, rot: 2.4 },
  { kind: 'giraffe', s: 0.052, offset: -2.5, scale: 1.1, rot: 1.1 },
  { kind: 'acacia', s: 0.078, offset: -2.4, scale: 1.4 },
  { kind: 'termiteMound', s: 0.012, offset: -2.2, scale: 1.25 },
  { kind: 'termiteMound', s: 0.05, offset: 2.2, scale: 0.95 },
  { kind: 'termiteMound', s: 0.077, offset: -2.5, scale: 1.15 },
  { kind: 'hayStack', s: 0.07, offset: -1.9, scale: 0.85 },

  // ============================================================================
  // 1. MEDITERRANEAN (s = 0.083..0.167) — Copacabana/Amalfi boardwalk, hillside villas,
  //    favela/hill-town clusters, Bondinho cable stations, piers, kiosks & aqueduct
  // ============================================================================
  { kind: 'colonnade', s: 0.104, offset: -2.8, scale: 1.15, rot: 0.15 },
  { kind: 'aqueduct', s: 0.136, offset: -3.4, scale: 1.2, rot: 0.1 },
  { kind: 'pergola', s: 0.122, offset: -1.9, scale: 1.15 },
  { kind: 'windmillTower', s: 0.092, offset: -2.5, scale: 1.15 },
  // Bondinho cableway stations (coastal cliff -> inland aqueduct hill)
  { kind: 'cableStation', s: 0.110, offset: 2.85, scale: 1.05, rot: 0.25 },
  { kind: 'cableStation', s: 0.142, offset: -3.65, scale: 1.05, rot: -0.35 },
  { kind: 'beachKiosk', s: 0.113, offset: 2.65, scale: 1.05, rot: 0.1 },
  { kind: 'beachKiosk', s: 0.131, offset: 2.65, scale: 1.05, rot: -0.15 },
  { kind: 'beachKiosk', s: 0.148, offset: 2.55, scale: 1.0, rot: 0.3 },
  { kind: 'promenadeLamp', s: 0.105, offset: 1.42, scale: 0.95 },
  { kind: 'promenadeLamp', s: 0.119, offset: 1.42, scale: 0.95 },
  { kind: 'promenadeLamp', s: 0.133, offset: 1.42, scale: 0.95 },
  { kind: 'promenadeLamp', s: 0.146, offset: 1.42, scale: 0.95 },
  { kind: 'cafeBistro', s: 0.117, offset: 2.08, scale: 1.05, rot: 0.15 },
  { kind: 'cafeBistro', s: 0.135, offset: 2.08, scale: 1.05, rot: -0.25 },
  // Dense coastal town + hillside favela/hill-town clusters + swimming-pool villas
  { kind: 'villa', s: 0.096, offset: 2.25, scale: 1.05, rot: 0.2 },
  { kind: 'villa', s: 0.106, offset: -2.15, scale: 1.02, rot: -0.15 },
  { kind: 'villa', s: 0.149, offset: -2.4, scale: 1.08, rot: 0.3 },
  { kind: 'favelaCluster', s: 0.115, offset: -3.85, scale: 1.12, rot: 0.15 },
  { kind: 'favelaCluster', s: 0.124, offset: -3.65, scale: 1.08, rot: -0.2 },
  { kind: 'favelaCluster', s: 0.133, offset: -4.15, scale: 1.15, rot: 0.35 },
  { kind: 'favelaCluster', s: 0.154, offset: -3.45, scale: 1.05, rot: -0.1 },
  { kind: 'house', s: 0.112, offset: -2.3, scale: 1.05, rot: 0.2 },
  { kind: 'flatHouse', s: 0.118, offset: -3.1, scale: 1.0, rot: 0.5 },
  { kind: 'house', s: 0.128, offset: -2.4, scale: 1.0, rot: -0.2 },
  { kind: 'flatHouse', s: 0.11, offset: 1.85, scale: 0.95, rot: 0.4 },
  { kind: 'house', s: 0.12, offset: 1.9, scale: 0.95, rot: 1.6 },
  { kind: 'flatHouse', s: 0.132, offset: 1.9, scale: 0.95, rot: 2.8 },
  { kind: 'house', s: 0.144, offset: 1.95, scale: 0.96, rot: 0.5 },
  { kind: 'cypress', s: 0.1, offset: -2.1, scale: 1.3 },
  { kind: 'cypress', s: 0.102, offset: -2.6, scale: 1.2 },
  { kind: 'cypress', s: 0.106, offset: -2.1, scale: 1.35 },
  { kind: 'pier', s: 0.126, offset: 3.15, scale: 1.25 },
  { kind: 'pier', s: 0.152, offset: 3.05, scale: 1.15 },
  { kind: 'amphorae', s: 0.111, offset: 1.5, scale: 1.25 },
  { kind: 'amphorae', s: 0.131, offset: -1.6, scale: 1.15, rot: 1.2 },
  { kind: 'olive', s: 0.145, offset: -2.1, scale: 1.4 },
  { kind: 'boat', s: 0.12, offset: 4.9, scale: 1.25, rot: 0.5 },
  { kind: 'boat', s: 0.138, offset: 5.7, scale: 1.1, rot: 2.0 },
  { kind: 'boat', s: 0.156, offset: 4.7, scale: 1.15, rot: 1.2 },

  // ============================================================================
  // 2. SAHARA (s = 0.167..0.25) — Pyramids, oasis medina riads, kasbahs, minarets & caravan
  // ============================================================================
  { kind: 'pyramidMonument', s: 0.181, offset: -3.25, scale: 1.12, rot: 0.22 },
  { kind: 'pyramidMonument', s: 0.240, offset: -3.05, scale: 1.32, rot: -0.15 },
  { kind: 'kasbah', s: 0.232, offset: -2.8, scale: 1.15, rot: -0.2 },
  { kind: 'kasbah', s: 0.202, offset: -3.5, scale: 1.05, rot: 0.25 },
  { kind: 'riad', s: 0.210, offset: -2.2, scale: 1.1, rot: 0.15 },
  { kind: 'riad', s: 0.218, offset: -2.8, scale: 1.05, rot: -0.3 },
  { kind: 'riad', s: 0.225, offset: 2.15, scale: 1.02, rot: 0.4 },
  { kind: 'minaret', s: 0.215, offset: -3.4, scale: 1.15, rot: 0.1 },
  { kind: 'obelisk', s: 0.198, offset: -2.6, scale: 1.15, rot: 0.3 },
  { kind: 'obelisk', s: 0.176, offset: 2.1, scale: 1.05, rot: -0.2 },
  { kind: 'bedouinTent', s: 0.184, offset: -2.5, scale: 1.15 },
  { kind: 'carpetCamp', s: 0.185, offset: -1.7, scale: 1.15, rot: 0.2 },
  { kind: 'bedouinTent', s: 0.19, offset: 2.1, scale: 1.05, rot: 0.6 },
  { kind: 'beachKiosk', s: 0.195, offset: 2.55, scale: 1.0, rot: 0.2 },
  { kind: 'pier', s: 0.200, offset: 3.15, scale: 1.1 },
  { kind: 'well', s: 0.214, offset: -1.8, scale: 1.05 },
  { kind: 'palm', s: 0.208, offset: -2.4, scale: 1.2 },
  { kind: 'palm', s: 0.222, offset: -2.3, scale: 1.05, rot: 1 },
  { kind: 'palm', s: 0.205, offset: -3.1, scale: 1.15, rot: 2 },
  { kind: 'palm', s: 0.226, offset: -3.3, scale: 1.2, rot: 3 },
  { kind: 'palm', s: 0.212, offset: -5.4, scale: 1.1, rot: 4 },
  { kind: 'palm', s: 0.22, offset: -5.2, scale: 1.15, rot: 5 },

  // ============================================================================
  // 3. SILK ROAD (s = 0.25..0.333) — Samarkand Registan domes, minarets, bazaar & yurt camp
  // ============================================================================
  { kind: 'dome', s: 0.312, offset: -2.9, scale: 1.05, rot: 0.3 },
  { kind: 'dome', s: 0.296, offset: -3.4, scale: 0.92, rot: -0.2 },
  { kind: 'minaret', s: 0.306, offset: -3.2, scale: 1.18, rot: 0.1 },
  { kind: 'minaret', s: 0.318, offset: -3.1, scale: 1.12, rot: -0.1 },
  { kind: 'bazaarGate', s: 0.303, offset: -2.0, scale: 1.1, rot: 0.15 },
  { kind: 'riad', s: 0.309, offset: 2.2, scale: 1.0, rot: -0.25 },
  { kind: 'caravanBales', s: 0.298, offset: 1.6, scale: 1.15, rot: -0.3 },
  { kind: 'caravanBales', s: 0.285, offset: -1.7, scale: 1.05, rot: 0.4 },
  { kind: 'prayerFlags', s: 0.275, offset: -2.1, scale: 1.1, rot: 0.2 },
  { kind: 'prayerFlags', s: 0.324, offset: -2.2, scale: 1.05, rot: -0.25 },
  { kind: 'yurt', s: 0.282, offset: -2.5, scale: 1.05 },
  { kind: 'yurt', s: 0.289, offset: -3.2, scale: 0.95 },
  { kind: 'yurt', s: 0.295, offset: 2.1, scale: 1.05 },
  { kind: 'ger', s: 0.268, offset: 2.2, scale: 1.05, rot: 0.3 },
  { kind: 'ger', s: 0.274, offset: 2.8, scale: 0.96, rot: -0.4 },
  { kind: 'marketStall', s: 0.3, offset: -2.4, scale: 1.1 },
  { kind: 'marketStall', s: 0.306, offset: -2.6, scale: 1.05, rot: 0.3 },
  { kind: 'marketStall', s: 0.301, offset: 1.9, scale: 1.02, rot: -0.2 },
  { kind: 'watchtower', s: 0.262, offset: -2.6, scale: 1.1 },
  { kind: 'kite', s: 0.29, offset: -3.2, scale: 1.05 },
  { kind: 'hayStack', s: 0.318, offset: -2.6, scale: 1.0 },
  { kind: 'hayStack', s: 0.322, offset: -2.1, scale: 0.85 },

  // ============================================================================
  // 4. ORIENT (s = 0.333..0.417) — 4-tier pagoda, moon bridges, hexagonal pavilions,
  //    mountain gondola stations, sakura grove & lantern-lit tea village
  // ============================================================================
  { kind: 'pagoda', s: 0.382, offset: -2.9, scale: 1.15, rot: 0.2 },
  { kind: 'pagodaPavilion', s: 0.358, offset: 2.2, scale: 1.1, rot: 0.15 },
  { kind: 'pagodaPavilion', s: 0.388, offset: 2.35, scale: 1.08, rot: -0.25 },
  { kind: 'pagodaPavilion', s: 0.402, offset: -2.4, scale: 1.05, rot: 0.3 },
  { kind: 'moonBridge', s: 0.374, offset: -2.2, scale: 1.12, rot: 0.35 },
  { kind: 'cableStation', s: 0.355, offset: -3.2, scale: 0.98, rot: 0.2 },
  { kind: 'cableStation', s: 0.398, offset: -3.5, scale: 0.98, rot: -0.2 },
  { kind: 'teaHouse', s: 0.368, offset: -2.4, scale: 1.1, rot: 0.1 },
  { kind: 'teaHouse', s: 0.379, offset: 2.0, scale: 1.02, rot: -0.4 },
  { kind: 'teaHouse', s: 0.408, offset: -2.1, scale: 1.0, rot: 0.25 },
  { kind: 'machiya', s: 0.366, offset: 1.98, scale: 1.08, rot: 0.08 },
  { kind: 'machiya', s: 0.372, offset: 2.05, scale: 1.04, rot: -0.06 },
  { kind: 'machiya', s: 0.384, offset: 2.02, scale: 1.06, rot: 0.12 },
  { kind: 'bambooWater', s: 0.372, offset: -1.5, scale: 1.15 },
  { kind: 'cherryTree', s: 0.362, offset: -1.9, scale: 1.25 },
  { kind: 'cherryTree', s: 0.376, offset: 1.9, scale: 1.2, rot: 1.4 },
  { kind: 'cherryTree', s: 0.39, offset: -2.3, scale: 1.3, rot: 2.5 },
  { kind: 'cherryTree', s: 0.406, offset: 1.85, scale: 1.22, rot: 0.8 },
  { kind: 'torii', s: 0.36, offset: 0, scale: 1.25, across: true },
  { kind: 'archBridge', s: 0.395, offset: -4.8, scale: 1.25, rot: Math.PI / 2 },
  { kind: 'stoneLantern', s: 0.364, offset: -1.1, scale: 1.2 },
  { kind: 'stoneLantern', s: 0.364, offset: 1.1, scale: 1.2 },
  { kind: 'stoneLantern', s: 0.372, offset: -1.1, scale: 1.2 },
  { kind: 'stoneLantern', s: 0.372, offset: 1.1, scale: 1.2 },
  { kind: 'scarecrow', s: 0.352, offset: -2.0, scale: 1.2 },

  // ============================================================================
  // 5. AMAZON (s = 0.417..0.50) — Stepped pyramid, canopy treehouse village,
  //    river piers, canoes, stilt huts & waterfall plunge pool
  // ============================================================================
  { kind: 'stepPyramid', s: 0.442, offset: -3.0, scale: 1.1, rot: 0.2 },
  { kind: 'treehouse', s: 0.428, offset: -2.5, scale: 1.15, rot: 0.15 },
  { kind: 'treehouse', s: 0.454, offset: 2.35, scale: 1.12, rot: -0.3 },
  { kind: 'treehouse', s: 0.472, offset: -2.85, scale: 1.18, rot: 0.4 },
  { kind: 'treehouse', s: 0.486, offset: 2.2, scale: 1.08, rot: -0.15 },
  { kind: 'ropeBridge', s: 0.456, offset: -2.3, scale: 1.05, rot: 0.2 },
  { kind: 'pier', s: 0.463, offset: -2.6, scale: 1.05, rot: 1.4 },
  { kind: 'canoe', s: 0.466, offset: -3.3, scale: 1.15, rot: 0.5 },
  { kind: 'giantLily', s: 0.465, offset: -3.05, scale: 1.25 },
  { kind: 'fallenLog', s: 0.452, offset: -1.7, scale: 1.1, rot: 0.4 },
  { kind: 'fallenLog', s: 0.478, offset: -1.9, scale: 1.0, rot: -0.5 },
  { kind: 'jungleTree', s: 0.45, offset: 2.3, scale: 1.65 },
  { kind: 'jungleTree', s: 0.458, offset: -2.4, scale: 1.6 },
  { kind: 'stiltHut', s: 0.43, offset: 2.1, scale: 1.1 },
  { kind: 'stiltHut', s: 0.436, offset: 2.65, scale: 1.02, rot: -0.4 },
  { kind: 'stiltHut', s: 0.476, offset: -2.4, scale: 1.05, rot: 0.8 },
  { kind: 'stiltHut', s: 0.482, offset: -3.0, scale: 1.0, rot: -0.3 },

  // ============================================================================
  // 6. CAPE (s = 0.50..0.583) — Table Mountain cableway, colorful Bo-Kaap street,
  //    Cape Dutch wine estates, lighthouse & coastal boardwalk
  // ============================================================================
  { kind: 'lighthouse', s: 0.545, offset: 2.4, scale: 1.15 },
  { kind: 'cableStation', s: 0.516, offset: 2.3, scale: 1.02, rot: 0.25 },
  { kind: 'cableStation', s: 0.558, offset: -3.3, scale: 1.05, rot: -0.25 },
  { kind: 'boKaapHouse', s: 0.526, offset: 2.05, scale: 1.08, rot: 0.1 },
  { kind: 'boKaapHouse', s: 0.532, offset: 2.15, scale: 1.05, rot: -0.15 },
  { kind: 'boKaapHouse', s: 0.538, offset: 2.05, scale: 1.08, rot: 0.2 },
  { kind: 'boKaapHouse', s: 0.550, offset: -2.25, scale: 1.05, rot: -0.2 },
  { kind: 'favelaCluster', s: 0.564, offset: -3.2, scale: 1.05, rot: 0.2 },
  { kind: 'capeDutch', s: 0.522, offset: -2.4, scale: 1.15, rot: 0.1 },
  { kind: 'capeDutch', s: 0.534, offset: -2.9, scale: 1.05, rot: -0.25 },
  { kind: 'villa', s: 0.542, offset: -2.35, scale: 1.02, rot: 0.15 },
  { kind: 'protea', s: 0.515, offset: -1.6, scale: 1.3 },
  { kind: 'protea', s: 0.548, offset: -1.8, scale: 1.25, rot: 1.2 },
  { kind: 'stoneWall', s: 0.562, offset: -2.0, scale: 1.25 },
  { kind: 'stoneWall', s: 0.569, offset: -2.0, scale: 1.25 },

  // ============================================================================
  // 7. OUTBACK (s = 0.583..0.667) — Uluru monolith, cattle station homestead cluster,
  //    corrugated water tanks, windpumps, fire lookout tower & rock shelter
  // ============================================================================
  { kind: 'monolith', s: 0.625, offset: -3.5, scale: 0.95, rot: 0.12 },
  { kind: 'outbackShed', s: 0.606, offset: -2.3, scale: 1.15, rot: 0.2 },
  { kind: 'outbackShed', s: 0.614, offset: 2.15, scale: 1.05, rot: -0.35 },
  { kind: 'outbackShed', s: 0.636, offset: 2.25, scale: 1.08, rot: 0.15 },
  { kind: 'waterTank', s: 0.602, offset: -2.85, scale: 1.15 },
  { kind: 'waterTank', s: 0.618, offset: 2.65, scale: 1.05 },
  { kind: 'waterTank', s: 0.643, offset: -2.95, scale: 1.1 },
  { kind: 'rangerTower', s: 0.594, offset: -2.4, scale: 1.1, rot: 0.15 },
  { kind: 'rockShelter', s: 0.648, offset: -2.2, scale: 1.15, rot: -0.2 },
  { kind: 'windpumpTower', s: 0.64, offset: -2.5, scale: 1.1 },
  { kind: 'windpumpTower', s: 0.610, offset: 2.5, scale: 1.05 },
  { kind: 'termiteMound', s: 0.6, offset: 1.9, scale: 1.35 },
  { kind: 'termiteMound', s: 0.652, offset: 2.0, scale: 1.2 },

  // ============================================================================
  // 8. PACIFIC (s = 0.667..0.75) — Painted Ladies Victorian rowhouses, Transamerica spire,
  //    Golden Gate suspension span, redwood ranger stations, geothermal geysers & cedar longhouses
  // ============================================================================
  { kind: 'victorianRowhouse', s: 0.674, offset: -2.18, scale: 1.05, rot: 0.05 },
  { kind: 'victorianRowhouse', s: 0.680, offset: -2.22, scale: 1.08, rot: -0.05 },
  { kind: 'victorianRowhouse', s: 0.686, offset: -2.18, scale: 1.04, rot: 0.08 },
  { kind: 'transamericaPyramid', s: 0.724, offset: 2.42, scale: 1.12, rot: 0.15 },
  { kind: 'goldenGateBridge', s: 0.742, offset: 2.85, scale: 1.14, rot: 0.22 },
  { kind: 'geyser', s: 0.71, offset: -2.8, scale: 1.1 },
  { kind: 'geyser', s: 0.716, offset: -3.4, scale: 0.9, rot: 1.1 },
  { kind: 'rangerTower', s: 0.678, offset: -2.5, scale: 1.15, rot: 0.2 },
  { kind: 'rangerTower', s: 0.736, offset: 2.25, scale: 1.1, rot: -0.25 },
  { kind: 'cableStation', s: 0.704, offset: 2.35, scale: 1.0, rot: 0.2 },
  { kind: 'longhouse', s: 0.69, offset: -2.6, scale: 1.1, rot: 0.15 },
  { kind: 'longhouse', s: 0.698, offset: 2.35, scale: 1.0, rot: -0.3 },
  { kind: 'totemPole', s: 0.684, offset: -1.8, scale: 1.25 },
  { kind: 'totemPole', s: 0.695, offset: -1.9, scale: 1.1 },
  { kind: 'hollowLog', s: 0.725, offset: -1.9, scale: 1.1, rot: 0.3 },
  { kind: 'redwood', s: 0.7, offset: 2.1, scale: 1.55 },
  { kind: 'redwood', s: 0.72, offset: 2.2, scale: 1.45 },
  { kind: 'logPile', s: 0.732, offset: -1.8, scale: 1.2 },
  { kind: 'cabin', s: 0.74, offset: -2.5, scale: 0.95, rot: 0.4 },
  { kind: 'cabin', s: 0.728, offset: 2.1, scale: 0.98, rot: -0.3 },

  // ============================================================================
  // 9. BOREAL (s = 0.75..0.833) — Lofoten red Rorbu fishing village, Borgund stave church,
  //    fjord piers, Nordic longship, fish racks & gondola terminus
  // ============================================================================
  { kind: 'staveChurch', s: 0.812, offset: -2.6, scale: 1.15, rot: 0.15 },
  { kind: 'cableStation', s: 0.782, offset: -3.1, scale: 1.0, rot: -0.2 },
  { kind: 'rorbu', s: 0.762, offset: 2.1, scale: 1.08, rot: 0.15 },
  { kind: 'rorbu', s: 0.772, offset: -2.35, scale: 1.1, rot: -0.2 },
  { kind: 'rorbu', s: 0.790, offset: 2.15, scale: 1.05, rot: 0.3 },
  { kind: 'rorbu', s: 0.805, offset: 2.2, scale: 1.08, rot: -0.15 },
  { kind: 'rorbu', s: 0.820, offset: -2.2, scale: 1.04, rot: 0.25 },
  { kind: 'pier', s: 0.774, offset: -1.85, scale: 1.05, rot: 1.5 },
  { kind: 'cabin', s: 0.786, offset: -2.4, scale: 1.05 },
  { kind: 'fishRack', s: 0.778, offset: -1.9, scale: 1.15, rot: 0.2 },
  { kind: 'fishRack', s: 0.798, offset: 1.85, scale: 1.1, rot: -0.25 },
  { kind: 'runestone', s: 0.802, offset: -1.5, scale: 1.15, rot: 0.2 },
  { kind: 'runestone', s: 0.824, offset: -1.6, scale: 1.1, rot: -0.3 },
  { kind: 'logPile', s: 0.794, offset: -1.8, scale: 1.05 },
  { kind: 'longship', s: 0.768, offset: -2.2, scale: 1.15, rot: 0.25 },

  // ============================================================================
  // 10. ANDES (s = 0.833..0.917) — Incan Sun Gate, Machu Picchu citadel, astrophysical
  //     observatory domes, high-altitude cableway, agricultural terraces & pueblo
  // ============================================================================
  { kind: 'incaGate', s: 0.842, offset: 0, scale: 1.1, across: true },
  { kind: 'observatory', s: 0.862, offset: -2.75, scale: 1.08, rot: 0.2 },
  { kind: 'observatory', s: 0.888, offset: 2.2, scale: 1.0, rot: -0.3 },
  { kind: 'cableStation', s: 0.852, offset: 2.15, scale: 1.0, rot: 0.15 },
  { kind: 'favelaCluster', s: 0.868, offset: 2.25, scale: 1.02, rot: -0.2 },
  { kind: 'ruins', s: 0.874, offset: -2.6, scale: 1.05, rot: 0.1 },
  { kind: 'ruins', s: 0.882, offset: -3.1, scale: 0.98, rot: -0.25 },
  { kind: 'terraceWall', s: 0.856, offset: -2.5, scale: 1.15, rot: 0.1 },
  { kind: 'terraceWall', s: 0.89, offset: -2.4, scale: 1.1, rot: -0.15 },
  { kind: 'terraceWall', s: 0.878, offset: 2.0, scale: 1.08, rot: 0.2 },
  { kind: 'stoneWall', s: 0.848, offset: 1.8, scale: 1.25 },
  { kind: 'ropeBridge', s: 0.898, offset: -2.3, scale: 1.05, rot: 0.15 },

  // ============================================================================
  // 11. ANTARCTICA (s = 0.917..1.00) — Polar research base, South Pole telescope observatory,
  //     glacier cable terminus, snowcats, igloo camp, seracs & summit flag
  // ============================================================================
  { kind: 'station', s: 0.95, offset: -2.2, scale: 1.1, rot: 0.15 },
  { kind: 'station', s: 0.962, offset: 1.95, scale: 0.96, rot: -0.35 },
  { kind: 'observatory', s: 0.938, offset: -2.35, scale: 1.05, rot: 0.1 },
  { kind: 'cableStation', s: 0.924, offset: -2.1, scale: 0.98, rot: -0.15 },
  { kind: 'waterTank', s: 0.955, offset: -2.75, scale: 0.95 },
  { kind: 'snowcat', s: 0.942, offset: -1.5, scale: 1.15, rot: 0.5 },
  { kind: 'snowcat', s: 0.958, offset: 1.45, scale: 1.08, rot: -0.4 },
  { kind: 'igloo', s: 0.93, offset: -2.0, scale: 1.15 },
  { kind: 'igloo', s: 0.936, offset: 1.8, scale: 1.0, rot: 1.2 },
  { kind: 'igloo', s: 0.968, offset: -1.75, scale: 1.05, rot: 0.4 },
  { kind: 'serac', s: 0.964, offset: -2.1, scale: 1.25 },
  { kind: 'serac', s: 0.975, offset: 1.8, scale: 1.05, rot: 1 },
  { kind: 'summitFlag', s: 0.999, offset: 0, scale: 1.15 },
];

/**
 * tinyrjCity.ts — Authentic @xthomasms (tinyrj.com) & @jus10chavez / cannoneyed (Isometric SF)
 * Orthographic Isometric 12-Biome Island Architecture, Villages, Landmarks, Biome Flora,
 * Full-Bleed Turquoise Lagoon & Ocean, Coastal Beach Umbrellas/Kiosks & Road Vehicles.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BIOME_COUNT } from './biomes';
import {
  WORLD,
  PONDS,
  biomeAt,
  heightAt,
  locateOnSpiral,
  pathHeight,
  besidePath,
  outwardAt,
  tangentAt,
  riverDistance,
} from './terrain';
import { mulberry32 } from './noise';
import { ensureNonIndexed } from './props';
import {
  type DioramaSharedUniforms,
  createDioramaBuildingMaterial,
  createDioramaPropMaterial,
} from './dioramaShaders';
import type { WorldEffect } from './effects';

export interface IsoBuildingSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  baseY: number;
  yaw?: number;
  litColor: string;
  shadeColor: string;
  roofColor: string;
  /**
   * 0 = modernist curtain/mullion hotel
   * 1 = masonry/adobe courtyard & arches
   * 2 = SF Victorian bay / Nordic timber / Machiya lattice
   * 3 = sheer teal/slate stairwell side wall
   * 4 = temple stonework / lodge timber
   * 5 = turquoise pool water
   * 6 = ribbed terracotta / crimson pagoda / dark slate roof
   */
  styleId: number;
  floors: number;
  baysX: number;
  baysZ: number;
  hasPool?: boolean;
  terracottaWing?: boolean;
  pitchedRoof?: boolean;
  roofHexOverride?: string;
  plinthColor?: string;
}

/**
 * Pushes a (potentially yaw-rotated or tapered) 3D box with custom attributes for the
 * Isometric Architectural Facade Shader (`createIsoBuildingMaterial`).
 */
function pushIsoBox(
  positions: number[],
  normals: number[],
  colors: number[],
  faceUvs: number[],
  styles: number[],
  shadeCols: number[],
  cx: number,
  by: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  litHex: string,
  shadeHex: string,
  roofHex: string,
  styleId: number,
  floors: number,
  baysX: number,
  baysZ: number,
  yaw = 0,
  topScaleX = 1.0,
  topScaleZ = 1.0
) {
  const lit = new THREE.Color(litHex);
  const shade = new THREE.Color(shadeHex);
  const roof = new THREE.Color(roofHex);

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const rotPt = (lx: number, ly: number, lz: number): [number, number, number] => [
    cx + lx * cosY - lz * sinY,
    by + ly,
    cz + lx * sinY + lz * cosY,
  ];
  const rotN = (nx: number, ny: number, nz: number): [number, number, number] => {
    const rx = nx * cosY - nz * sinY;
    const rz = nx * sinY + nz * cosY;
    const len = Math.hypot(rx, ny, rz) || 1;
    return [rx / len, ny / len, rz / len];
  };

  const hw0 = w * 0.5;
  const hd0 = d * 0.5;
  const hw1 = hw0 * topScaleX;
  const hd1 = hd0 * topScaleZ;

  // Bottom 4 corners (y = 0) and top 4 corners (y = h)
  const b00 = rotPt(-hw0, 0, hd0);
  const b10 = rotPt(hw0, 0, hd0);
  const b11 = rotPt(hw0, 0, -hd0);
  const b01 = rotPt(-hw0, 0, -hd0);

  const t00 = rotPt(-hw1, h, hd1);
  const t10 = rotPt(hw1, h, hd1);
  const t11 = rotPt(hw1, h, -hd1);
  const t01 = rotPt(-hw1, h, -hd1);

  const addQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nx: number,
    ny: number,
    nz: number,
    uSpan: number,
    vSpan: number,
    st: number,
    fl: number,
    byCount: number,
    isRoof: boolean
  ) => {
    const [wnx, wny, wnz] = rotN(nx, ny, nz);
    // Determine sunlit vs cool-shadow wall orientation based on world normal vs sun (0.58, 0.68, 0.45)
    const sunDot = wnx * 0.65 + wnz * 0.52;
    const faceType = isRoof ? 2 : sunDot >= -0.05 ? 0 : 1;
    const c = isRoof ? roof : faceType === 0 ? lit : shade;
    const sc = isRoof ? roof : shade;

    const verts = [p0, p1, p2, p0, p2, p3];
    const uvs: [number, number][] = [
      [0, 0],
      [uSpan, 0],
      [uSpan, vSpan],
      [0, 0],
      [uSpan, vSpan],
      [0, vSpan],
    ];
    for (let i = 0; i < 6; i++) {
      const v = verts[i];
      const uv = uvs[i];
      positions.push(v[0], v[1], v[2]);
      normals.push(wnx, wny, wnz);
      colors.push(c.r, c.g, c.b);
      shadeCols.push(sc.r, sc.g, sc.b);
      faceUvs.push(uv[0], uv[1], uSpan, vSpan);
      styles.push(st, fl, byCount, faceType);
    }
  };

  // Front (+Z), Back (-Z), Left (-X), Right (+X), Top (+Y)
  addQuad(b00, b10, t10, t00, 0, 0, 1, w, h, styleId, floors, baysX, false);
  addQuad(b11, b01, t01, t11, 0, 0, -1, w, h, styleId, floors, baysX, false);
  const leftStyle = styleId === 0 ? 3 : styleId;
  addQuad(b01, b00, t00, t01, -1, 0, 0, d, h, leftStyle, floors, baysZ, false);
  addQuad(b10, b11, t11, t10, 1, 0, 0, d, h, styleId, floors, baysZ, false);
  // Roof top deck & skylight courtyard
  if (topScaleX > 0.02 && topScaleZ > 0.02) {
    addQuad(t00, t10, t11, t01, 0, 1, 0, w * topScaleX, d * topScaleZ, styleId, 0, 0, true);
  }
}

/**
 * Grounds a building on sloped island terrain by computing a stone/terracotta foundation plinth
 * from the lowest corner height up to the highest corner height, then builds the multi-story mass,
 * roof parapet, optional swimming pool, elevator penthouse, water tank, or pitched roof!
 */
function buildCompoundBuilding(
  positions: number[],
  normals: number[],
  colors: number[],
  faceUvs: number[],
  styles: number[],
  shadeCols: number[],
  spec: IsoBuildingSpec,
  rnd: () => number
) {
  const { x, z, w, d, h, litColor, shadeColor, roofColor, styleId, floors, baysX, baysZ } = spec;
  const yaw = spec.yaw ?? 0;

  // Sample terrain around footprint so buildings never float on terraced island slopes
  const rSample = Math.max(w, d) * 0.48;
  const hCenter = heightAt(x, z);
  const h1 = heightAt(x + rSample, z);
  const h2 = heightAt(x - rSample, z);
  const h3 = heightAt(x, z + rSample);
  const h4 = heightAt(x, z - rSample);
  const hMin = Math.min(hCenter, h1, h2, h3, h4) - 0.18;
  const hMax = Math.max(spec.baseY, hCenter, (h1 + h2 + h3 + h4) * 0.25 + 0.04);

  // Foundation plinth embedding into the terrain slope
  const plinthH = Math.max(0.24, hMax - hMin);
  const plinthLit = spec.plinthColor ?? '#C8BBA6';
  const plinthShade = '#6E7A88';
  pushIsoBox(
    positions,
    normals,
    colors,
    faceUvs,
    styles,
    shadeCols,
    x,
    hMin,
    z,
    w + 0.18,
    plinthH,
    d + 0.18,
    plinthLit,
    plinthShade,
    '#DFD5C4',
    4,
    1,
    1,
    1,
    yaw
  );

  const baseY = hMin + plinthH;

  // 1. Main tower/villa volume
  pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, x, baseY, z, w, h, d, litColor, shadeColor, roofColor, styleId, floors, baysX, baysZ, yaw);

  const topY = baseY + h;

  if (spec.pitchedRoof) {
    // Tapered hipped/pitched roof (styleId = 6) for villas, chalets, Machiya, Rorbuer, lodges
    const rCol = spec.roofHexOverride ?? roofColor;
    const rShade = '#584448';
    pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, x, topY, z, w + 0.16, 0.36, d + 0.16, rCol, rShade, rCol, 6, 1, 1, 1, yaw, 0.35, 0.35);
    return;
  }

  // 2. Raised perimeter roof parapet walls (sunken roof deck like tinyrj.com)
  const pThick = Math.min(0.14, w * 0.1);
  const pHeight = 0.18;
  const pLit = '#F4EFE4';
  const pShade = '#7B8D9E';
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const offPt = (lx: number, lz: number): [number, number] => [x + lx * cosY - lz * sinY, z + lx * sinY + lz * cosY];

  const [fx, fz] = offPt(0, d / 2 - pThick / 2);
  const [bx, bz] = offPt(0, -d / 2 + pThick / 2);
  const [lx, lz] = offPt(-w / 2 + pThick / 2, 0);
  const [rx, rz] = offPt(w / 2 - pThick / 2, 0);

  pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, fx, topY, fz, w, pHeight, pThick, pLit, pShade, pLit, 1, 1, 1, 1, yaw);
  pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, bx, topY, bz, w, pHeight, pThick, pLit, pShade, pLit, 1, 1, 1, 1, yaw);
  pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, lx, topY, lz, pThick, pHeight, Math.max(0.1, d - pThick * 2), pLit, pShade, pLit, 1, 1, 1, 1, yaw);
  pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, rx, topY, rz, pThick, pHeight, Math.max(0.1, d - pThick * 2), pLit, pShade, pLit, 1, 1, 1, 1, yaw);

  // 3. Rooftop Swimming Pool (if enabled)
  if (spec.hasPool && w > 1.1 && d > 1.1) {
    const pw = Math.min(1.25, w * 0.48);
    const pd = Math.min(0.95, d * 0.44);
    const [px, pz] = offPt((rnd() - 0.5) * (w - pw - 0.35) * 0.4, (rnd() - 0.5) * (d - pd - 0.35) * 0.4);
    pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, px, topY, pz, pw + 0.16, 0.08, pd + 0.16, '#F7F5F0', '#9AA8B8', '#F7F5F0', 1, 1, 1, 1, yaw);
    pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, px, topY + 0.04, pz, pw, 0.06, pd, '#38BCE0', '#2488A8', '#38BCE0', 5, 1, 1, 1, yaw);
  }

  // 4. Elevator Mechanical Penthouse, Roof Water Tank & HVAC Boxes
  if (w > 1.0 && d > 1.0) {
    const mw = Math.min(0.68, w * 0.32);
    const md = Math.min(0.62, d * 0.30);
    const [mx, mz] = offPt(-w * 0.22, -d * 0.20);
    pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, mx, topY, mz, mw, 0.36, md, litColor, shadeColor, '#E5DCCB', 1, 1, 1, 1, yaw);
    // Blue rooftop water tank (caixa d'água) & rooftop deck parasol
    if (h > 2.2) {
      const [wx, wz] = offPt(-w * 0.22, -d * 0.20);
      pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, wx, topY + 0.36, wz, 0.26, 0.24, 0.26, '#2890C4', '#185A80', '#38A8DC', 1, 1, 1, 1, yaw);
    }
    if (spec.hasPool) {
      const [ux, uz] = offPt(w * 0.26, d * 0.22);
      pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, ux, topY + 0.04, uz, 0.34, 0.14, 0.34, '#E04832', '#9C2E20', '#F6D04E', 6, 1, 1, 1, yaw + 0.3, 0.25, 0.25);
    }
  }

  // 5. Optional Terracotta-Tile Annex Roof Accent (styleId = 6)
  if (spec.terracottaWing && w > 1.1) {
    const tw = Math.min(0.95, w * 0.38);
    const td = Math.min(0.78, d * 0.36);
    const [tx, tz] = offPt(w * 0.22, -d * 0.20);
    pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, tx, topY, tz, tw, 0.26, td, '#EADBC4', '#788696', '#D45634', 6, 1, 1, 1, yaw, 0.5, 0.5);
  }
}

/**
 * Helper to colorize a BufferGeometry in-place for merging into a biome prop/tree archetype.
 */
function colorGeo(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const nonIdx = ensureNonIndexed(g);
  if (nonIdx !== g) g.dispose();
  const n = nonIdx.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return nonIdx;
}

/**
 * Builds 8 distinct Isometric Biome Flora & Serac Archetypes so all 12 biomes have authentic
 * stippled pixel-art botanical silhouettes:
 * 0: Lush Rounded Canopy Tree (Mediterranean / Cape / Amazon understory)
 * 1: Coastal & Oasis Palm Tree (Savanna / Mediterranean / Sahara / Amazon)
 * 2: Savanna Flat-Top Umbrella Acacia & Baobab
 * 3: Columnar Italian Cypress & Steppe Poplar (Mediterranean / Silk Road)
 * 4: Pink Sakura Cherry Blossom Tree (Orient)
 * 5: Tall Tiered Conifer / Coast Redwood (Pacific / Boreal)
 * 6: Snow-Capped Boreal Pine / Andean Polylepis (Boreal / Andes)
 * 7: Crystalline Blue-White Glacier Ice Serac (Antarctica)
 */
function createBiomeFloraArchetypes(): THREE.BufferGeometry[] {
  // 0. Lush multi-puffed canopy tree
  const buildBroadleaf = () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.07, 0.10, 0.48, 6);
    trunk.translate(0, 0.24, 0);
    parts.push(colorGeo(trunk, '#4A3220'));
    const puffs: [number, number, number, number, number, string][] = [
      [0.0, 0.54, 0.0, 0.48, 0.68, '#1A5A1A'],
      [-0.22, 0.62, 0.16, 0.36, 0.78, '#227222'],
      [0.22, 0.62, -0.14, 0.36, 0.78, '#227222'],
      [0.0, 0.74, 0.0, 0.50, 0.80, '#2C8C26'],
      [-0.22, 0.78, -0.12, 0.35, 0.82, '#34982C'],
      [0.22, 0.80, 0.16, 0.36, 0.82, '#3CA432'],
      [0.0, 0.96, 0.0, 0.34, 0.74, '#56C042'],
    ];
    for (const [px, py, pz, r, sy, hex] of puffs) {
      const p = new THREE.IcosahedronGeometry(r, 1);
      p.scale(1, sy, 1);
      p.translate(px, py, pz);
      parts.push(colorGeo(p, hex));
    }
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 1. Coastal & Oasis Palm (Curved Trunk + 2-Segment Arching Fronds + Coconuts)
  const buildPalm = () => {
    const parts: THREE.BufferGeometry[] = [];
    let tx = 0;
    let ty = 0;
    for (let seg = 0; seg < 4; seg++) {
      const h = 0.34;
      const tGeo = new THREE.CylinderGeometry(0.056 - seg * 0.008, 0.072 - seg * 0.008, h, 7);
      tGeo.translate(0, h * 0.5, 0);
      tGeo.rotateZ(-seg * 0.055);
      tGeo.translate(tx, ty, 0);
      parts.push(colorGeo(tGeo, seg % 2 ? '#6E533A' : '#7E6044'));
      tx += Math.sin(seg * 0.055) * h;
      ty += Math.cos(seg * 0.055) * h * 0.98;
    }
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2;
      const nut = new THREE.SphereGeometry(0.055, 6, 5);
      nut.translate(tx + Math.cos(ca) * 0.07, ty - 0.06, Math.sin(ca) * 0.07);
      parts.push(colorGeo(nut, '#583C22'));
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.15;
      // Inner rising leaf arc
      const f1 = new THREE.ConeGeometry(0.11, 0.48, 3);
      f1.scale(1, 1, 0.22);
      f1.rotateZ(-1.12);
      f1.translate(0.20, 0.06, 0);
      f1.rotateY(a);
      f1.translate(tx, ty, 0);
      parts.push(colorGeo(f1, i % 2 === 0 ? '#2C7222' : '#3C8E2E'));
      // Outer drooping tip
      const f2 = new THREE.ConeGeometry(0.095, 0.48, 3);
      f2.scale(1, 1, 0.20);
      f2.rotateZ(-2.05);
      f2.translate(0.50, -0.04, 0);
      f2.rotateY(a);
      f2.translate(tx, ty, 0);
      parts.push(colorGeo(f2, i % 2 === 0 ? '#409432' : '#50A63E'));
    }
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 2. Savanna Flat-Top Umbrella Acacia
  const buildAcacia = () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.06, 0.11, 0.88, 6);
    trunk.translate(0, 0.44, 0);
    parts.push(colorGeo(trunk, '#5C4028'));
    const b1 = new THREE.CylinderGeometry(0.03, 0.05, 0.55, 5);
    b1.rotateZ(0.55);
    b1.translate(-0.18, 0.78, 0);
    parts.push(colorGeo(b1, '#5C4028'));
    const b2 = new THREE.CylinderGeometry(0.03, 0.05, 0.55, 5);
    b2.rotateZ(-0.52);
    b2.translate(0.18, 0.80, 0.06);
    parts.push(colorGeo(b2, '#5C4028'));
    // Flat layered savanna canopy discs
    const c1 = new THREE.CylinderGeometry(0.76, 0.64, 0.22, 9);
    c1.translate(0, 1.02, 0);
    parts.push(colorGeo(c1, '#446E1E'));
    const c2 = new THREE.CylinderGeometry(0.58, 0.48, 0.18, 9);
    c2.translate(0.12, 1.16, -0.06);
    parts.push(colorGeo(c2, '#5A8626'));
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 3. Columnar Mediterranean Cypress
  const buildCypress = () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.05, 0.07, 0.35, 6);
    trunk.translate(0, 0.17, 0);
    parts.push(colorGeo(trunk, '#4E3622'));
    const body = new THREE.ConeGeometry(0.28, 1.45, 7);
    body.translate(0, 0.98, 0);
    parts.push(colorGeo(body, '#245E2C'));
    const tip = new THREE.ConeGeometry(0.22, 0.95, 7);
    tip.translate(0, 1.32, 0);
    parts.push(colorGeo(tip, '#327838'));
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 4. Pink Sakura Cherry Blossom Tree (Orient)
  const buildSakura = () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.07, 0.11, 0.52, 6);
    trunk.translate(0, 0.26, 0);
    parts.push(colorGeo(trunk, '#3E261C'));
    const puffs: [number, number, number, number, number, string][] = [
      [0.0, 0.58, 0.0, 0.50, 0.68, '#D86C94'],
      [-0.24, 0.68, 0.16, 0.38, 0.76, '#E888AC'],
      [0.24, 0.68, -0.14, 0.38, 0.76, '#E888AC'],
      [0.0, 0.82, 0.0, 0.52, 0.78, '#F4A4C2'],
      [-0.16, 0.96, 0.10, 0.36, 0.74, '#F8BDD4'],
      [0.14, 1.00, -0.08, 0.34, 0.72, '#FCD4E4'],
    ];
    for (const [px, py, pz, r, sy, hex] of puffs) {
      const p = new THREE.IcosahedronGeometry(r, 1);
      p.scale(1, sy, 1);
      p.translate(px, py, pz);
      parts.push(colorGeo(p, hex));
    }
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 5. Tall Tiered Coast Redwood / Pine (Pacific / Boreal)
  const buildRedwood = () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.09, 0.15, 0.72, 6);
    trunk.translate(0, 0.36, 0);
    parts.push(colorGeo(trunk, '#6A3422'));
    const tiers: [number, number, number, string][] = [
      [0.58, 0.62, 0.75, '#1B522C'],
      [0.48, 0.56, 1.12, '#236636'],
      [0.38, 0.52, 1.46, '#2D7A40'],
      [0.26, 0.46, 1.78, '#3B904C'],
    ];
    for (const [r, h, y, hex] of tiers) {
      const cone = new THREE.ConeGeometry(r, h, 7);
      cone.translate(0, y, 0);
      parts.push(colorGeo(cone, hex));
    }
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 6. Snow-Dusted Boreal Spruce
  const buildSnowSpruce = () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.07, 0.11, 0.45, 6);
    trunk.translate(0, 0.22, 0);
    parts.push(colorGeo(trunk, '#4A3222'));
    const tiers: [number, number, number, string, string][] = [
      [0.52, 0.52, 0.62, '#1E4E38', '#E8F2F8'],
      [0.40, 0.46, 0.96, '#266044', '#EEF6FA'],
      [0.28, 0.42, 1.28, '#307252', '#F4FAFE'],
    ];
    for (const [r, h, y, greenHex, snowHex] of tiers) {
      const cone = new THREE.ConeGeometry(r, h, 7);
      cone.translate(0, y, 0);
      parts.push(colorGeo(cone, greenHex));
      const snowCap = new THREE.ConeGeometry(r * 0.82, h * 0.45, 7);
      snowCap.translate(0, y + h * 0.22, 0);
      parts.push(colorGeo(snowCap, snowHex));
    }
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  // 7. Crystalline Glacier Ice Serac (Antarctica)
  const buildSerac = () => {
    const parts: THREE.BufferGeometry[] = [];
    const s1 = new THREE.ConeGeometry(0.42, 1.25, 5);
    s1.translate(0, 0.62, 0);
    parts.push(colorGeo(s1, '#BCE6FA'));
    const s2 = new THREE.ConeGeometry(0.32, 0.88, 5);
    s2.rotateZ(0.18);
    s2.translate(0.24, 0.44, 0.14);
    parts.push(colorGeo(s2, '#88CCF0'));
    const s3 = new THREE.ConeGeometry(0.26, 0.72, 5);
    s3.rotateZ(-0.22);
    s3.translate(-0.22, 0.36, -0.12);
    parts.push(colorGeo(s3, '#E8F6FE'));
    const m = mergeGeometries(parts, false)!;
    m.computeVertexNormals();
    return m;
  };

  return [
    buildBroadleaf(),
    buildPalm(),
    buildAcacia(),
    buildCypress(),
    buildSakura(),
    buildRedwood(),
    buildSnowSpruce(),
    buildSerac(),
  ];
}

/**
 * Builds a crisp miniature isometric vehicle geometry with wheels, sloped cabin glass, headlights & taillights.
 */
function createIsoCarGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushGeo = (gRaw: THREE.BufferGeometry, hex: string) => {
    const g = ensureNonIndexed(gRaw);
    if (g !== gRaw) gRaw.dispose();
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    const c = new THREE.Color(hex);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  };

  const addBoxPart = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string, rotZ = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotZ !== 0) g.rotateZ(rotZ);
    g.translate(x, y, z);
    pushGeo(g, hex);
  };

  // Lower body shell (tintable via instanceColor)
  addBoxPart(0.58, 0.11, 0.30, 0, 0.095, 0, '#FFFFFF');
  // Sloped upper cabin + tinted windshield/windows
  addBoxPart(0.32, 0.095, 0.25, -0.02, 0.19, 0, '#2A3644');
  addBoxPart(0.24, 0.025, 0.23, -0.03, 0.245, 0, '#FFFFFF');
  // Headlights (+X front) & ruby taillights (-X rear)
  addBoxPart(0.02, 0.04, 0.06, 0.292, 0.10, 0.09, '#FFE894');
  addBoxPart(0.02, 0.04, 0.06, 0.292, 0.10, -0.09, '#FFE894');
  addBoxPart(0.02, 0.035, 0.06, -0.292, 0.10, 0.09, '#E6382E');
  addBoxPart(0.02, 0.035, 0.06, -0.292, 0.10, -0.09, '#E6382E');
  // Four dark rubber wheels
  for (const wx of [-0.18, 0.18]) {
    for (const wz of [-0.15, 0.15]) {
      const wheel = new THREE.CylinderGeometry(0.055, 0.055, 0.04, 8);
      wheel.rotateX(Math.PI / 2);
      wheel.translate(wx, 0.055, wz);
      pushGeo(wheel, '#22262C');
    }
  }

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

interface SpiralVehicle {
  s: number;
  speedS: number;
  laneOffset: number;
  color: THREE.Color;
}

interface FootprintCircle {
  x: number;
  z: number;
  r: number;
}

export class TinyRjCitySystem implements WorldEffect {
  public readonly object = new THREE.Group();
  private readonly shared: DioramaSharedUniforms;
  private readonly occupied: FootprintCircle[] = [];
  private disposables: { dispose: () => void }[] = [];

  private movingCarsMesh!: THREE.InstancedMesh;
  private movingCarsShadowMesh!: THREE.InstancedMesh;
  private spiralVehicles: SpiralVehicle[] = [];
  private floraBuilt = false;
  private bldgMat: THREE.Material | null = null;
  // Reusable scratch objects to eliminate per-frame GC allocations in update()
  private readonly _carMat = new THREE.Matrix4();
  private readonly _carPos = new THREE.Vector3();
  private readonly _carQuat = new THREE.Quaternion();
  private readonly _carScl = new THREE.Vector3(0.88, 0.88, 0.88);
  private readonly _shadowScl = new THREE.Vector3(1, 1, 1);
  private readonly _up = new THREE.Vector3(0, 1, 0);

  constructor(shared?: DioramaSharedUniforms) {
    this.shared = shared ?? {
      uTime: { value: 0 },
      uLocks: { value: new Array(BIOME_COUNT).fill(0) },
      uSunDir: { value: new THREE.Vector3(58, 68, 45).normalize() },
      uZoom: { value: 0.12 },
    };
    this.object.name = 'TinyRjCitySystem';
    this.buildFullBleedOceanAndCoastalPromenade();
    this.buildTwelveBiomeIslandArchitecture();
  }

  /** Attach a shared terrazzo/brick texture owned and disposed by WorldScene. */
  public setTerrazzoTexture(tex: THREE.Texture) {
    const u = this.bldgMat?.userData?.uniforms;
    if (u?.uTerrazzoTex) {
      u.uTerrazzoTex.value = tex;
      u.uHasTerrazzo.value = 1.0;
    }
  }

  /** Populates biome flora, trees & road vehicles AFTER WorldScene finishes registering landmarks & fields. */
  public populateFloraAndVehicles() {
    if (this.floraBuilt) return;
    this.floraBuilt = true;
    this.buildBiomeFloraAndVehicles();
  }

  /** Registers an occupied building/monument footprint for overlap-free flora & prop placement. */
  public registerFootprint(x: number, z: number, r: number) {
    this.occupied.push({ x, z, r });
  }

  /** Returns true when `(x, z)` is clear of buildings, rivers, and ponds by `clearance` meters. */
  public isClear(x: number, z: number, clearance = 0.85): boolean {
    if (riverDistance(x, z) < clearance + 0.75) return false;
    for (const p of PONDS) {
      if (Math.hypot(x - p.x, z - p.z) < p.radius + clearance * 0.6) return false;
    }
    for (const f of this.occupied) {
      if (Math.hypot(x - f.x, z - f.z) < f.r + clearance) return false;
    }
    return true;
  }

  /**
   * 1. Builds the Infinite Full-Bleed Turquoise-to-Sapphire Ocean Backdrop around the 12-Biome Island
   *    (eliminating any tabletop plinth/void), with shallow lagoon caustics & 6-FPS pixel water glints.
   */
  private buildFullBleedOceanAndCoastalPromenade() {
    const oceanGeo = new THREE.PlaneGeometry(360, 360);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          float r = length(vWorldPos.xz);
          float theta = atan(vWorldPos.z, vWorldPos.x);
          float coastOff = sin(theta * 3.0 + 0.5) * 1.25 + cos(theta * 5.0 - 1.2) * 0.78 + sin(theta * 7.0 + 2.1) * 0.42;
          float shoreR = 38.4 + coastOff;
          float distFromShore = max(0.0, r - shoreR);
          vec3 lagoon = vec3(0.24, 0.78, 0.75);
          vec3 midSea = vec3(0.14, 0.56, 0.68);
          vec3 deepSea = vec3(0.08, 0.37, 0.52);
          vec3 col = mix(lagoon, mix(midSea, deepSea, clamp((distFromShore - 5.5) / 28.0, 0.0, 1.0)), clamp(distFromShore / 8.0, 0.0, 1.0));

          // Shallow reef caustics ring hugging the organic shoreline perimeter
          if (distFromShore < 10.5) {
            float c1 = sin(vWorldPos.x * 3.2 + uTime * 1.5) * cos(vWorldPos.z * 3.2 - uTime * 1.2);
            float c2 = sin(vWorldPos.x * 5.6 - uTime * 1.1) * cos(vWorldPos.z * 5.2 + uTime * 1.4);
            float caust = pow(max(0.0, c1 * 0.6 + c2 * 0.4), 1.6);
            col += vec3(0.08, 0.16, 0.15) * caust * (1.0 - distFromShore / 10.5);
          }

          // Subtle overhead cloud shadow gobo
          vec2 wCloudUv = vWorldPos.xz * 0.042 + vec2(uTime * 0.014, uTime * 0.010);
          float cl = sin(wCloudUv.x * 3.1 + cos(wCloudUv.y * 2.7)) * 0.5 + 0.5;
          col *= mix(1.0, 0.88, smoothstep(0.62, 0.88, cl));

          // Gentle swell ribbons + fine specular sun-glints
          float waveBand = sin(vWorldPos.x * 1.6 + vWorldPos.z * 1.3 - uTime * 0.9) * 0.5 + 0.5;
          col *= (0.97 + 0.05 * waveBand);
          float tw = floor(uTime * 6.0) / 6.0;
          vec2 cell = floor(vWorldPos.xz * 22.0);
          float h = fract(sin(dot(vec3(cell, tw), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          if (h > 0.9968) col = mix(col, vec3(0.95, 0.99, 1.0), 0.65);

          gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.0);
        }
      `,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.y = WORLD.SEA_LEVEL - 0.01;
    this.object.add(oceanMesh);
    this.disposables.push(oceanGeo, oceanMat);
  }

  /**
   * 2. Builds Bespoke Isometric Architecture, Villages, Towns & Monumental Landmarks
   *    across ALL 12 Unique Biomes on the sculpted island!
   */
  private buildTwelveBiomeIslandArchitecture() {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const faceUvs: number[] = [];
    const styles: number[] = [];
    const shadeCols: number[] = [];
    const rnd = mulberry32(20261105);

    const addBldg = (spec: IsoBuildingSpec) => {
      this.registerFootprint(spec.x, spec.z, Math.hypot(spec.w, spec.d) * 0.54);
      buildCompoundBuilding(positions, normals, colors, faceUvs, styles, shadeCols, spec, rnd);
    };

    const addBox = (
      cx: number,
      by: number,
      cz: number,
      w: number,
      h: number,
      d: number,
      litHex: string,
      shadeHex: string,
      roofHex: string,
      styleId = 1,
      floors = 1,
      baysX = 1,
      baysZ = 1,
      yaw = 0,
      topSX = 1.0,
      topSZ = 1.0
    ) => {
      this.registerFootprint(cx, cz, Math.max(w, d) * 0.54);
      pushIsoBox(positions, normals, colors, faceUvs, styles, shadeCols, cx, by, cz, w, h, d, litHex, shadeHex, roofHex, styleId, floors, baysX, baysZ, yaw, topSX, topSZ);
    };

    // Helper to place a structure beside the spiral path at parameter `s` and lateral offset `off`
    const atSpiral = (s: number, off: number) => {
      const p = besidePath(s, off);
      const o = outwardAt(s);
      const sign = off >= 0 ? -1 : 1;
      const yaw = Math.atan2(o.x * sign, o.z * sign);
      const y = heightAt(p.x, p.z);
      return { x: p.x, z: p.z, y, yaw };
    };

    // =========================================================================
    // BIOME 0: SAVANNA COAST & SAFARI BAY (s in [0.000, 0.083], South-East Coast)
    // =========================================================================
    {
      // Landward Waterfront Safari Resort & Modernist Coastal Towers (straddling s=0.028 river canyon cleanly)
      const savannaFront: [number, number, number, number, number, string, string, number, boolean, boolean][] = [
        [0.011, -2.45, 2.7, 2.0, 2.45, '#F2E2C8', '#5E5244', 1, true, true],
        [0.019, -2.55, 2.8, 2.1, 1.85, '#EBD4B0', '#7A5E42', 4, false, true],
        [0.036, -2.55, 2.8, 2.1, 2.85, '#29627D', '#1E4C64', 3, true, false], // Signature Teal-and-White L-Tower!
        [0.046, -2.45, 2.6, 2.0, 2.25, '#F4E6CE', '#586A7C', 0, true, true],
        [0.056, -2.50, 2.5, 1.9, 1.75, '#E8CEA6', '#6E563E', 4, false, true],
        [0.072, -2.45, 2.7, 2.0, 2.65, '#F2EFE8', '#3A6680', 0, true, false],
      ];
      for (const [s, off, w, d, h, lit, shade, st, pool, terra] of savannaFront) {
        const p = atSpiral(s, off);
        addBldg({
          x: p.x,
          z: p.z,
          w,
          d,
          h,
          baseY: p.y,
          yaw: p.yaw,
          litColor: lit,
          shadeColor: shade,
          roofColor: '#EDE2D0',
          styleId: st,
          floors: Math.max(3, Math.round(h * 2.1)),
          baysX: Math.round(w * 2.1),
          baysZ: Math.round(d * 2.1),
          hasPool: pool,
          terracottaWing: terra,
          pitchedRoof: st === 4,
          roofHexOverride: st === 4 ? '#B88240' : undefined,
        });
      }
    }

    // =========================================================================
    // BIOME 1: MEDITERRANEAN RIVIERA & COPACABANA PROMENADE (s in [0.083, 0.167], East Coast)
    // =========================================================================
    {
      // 1. Dense Front-Row Coastal Boulevard Skyline on Landward Side (off = -2.4 .. -2.6)
      //    Leaves the entire seaward side (off > +0.76) open as Calçadão wave-mosaic + palms + beach + surf!
      const rivieraFrontRow: [number, number, number, number, number, string, string, number, boolean, boolean][] = [
        [0.084, -2.45, 3.0, 2.2, 3.25, '#F4F2EC', '#29627D', 0, true, false],
        [0.094, -2.50, 2.9, 2.3, 3.75, '#29627D', '#1E4C64', 3, true, false], // Iconic Teal-and-White L-Shaped Tower!
        [0.104, -2.45, 3.1, 2.2, 3.10, '#F6E6CE', '#52687C', 1, true, true],
        [0.114, -2.50, 2.8, 2.2, 3.45, '#EFE4D2', '#3A6680', 0, true, true],
        [0.124, -2.45, 3.0, 2.3, 3.80, '#29627D', '#1E4C64', 3, true, false], // Second Teal-and-White Modernist Tower!
        [0.134, -2.45, 2.8, 2.1, 2.85, '#F7F5F0', '#2E6480', 1, true, false],
        [0.144, -2.50, 3.0, 2.2, 3.20, '#F2D8B8', '#566C80', 1, false, true],
        [0.154, -2.45, 2.9, 2.1, 2.95, '#F4EFE6', '#34627A', 0, true, true],
        [0.163, -2.45, 2.7, 2.1, 2.60, '#F6E4C8', '#4E667A', 1, true, false],
      ];
      for (const [s, off, w, d, h, lit, shade, st, pool, terra] of rivieraFrontRow) {
        const p = atSpiral(s, off);
        addBldg({
          x: p.x,
          z: p.z,
          w,
          d,
          h,
          baseY: p.y,
          yaw: p.yaw,
          litColor: lit,
          shadeColor: shade,
          roofColor: '#EDE2D0',
          styleId: st,
          floors: Math.max(4, Math.round(h * 2.2)),
          baysX: Math.round(w * 2.2),
          baysZ: Math.round(d * 2.2),
          hasPool: pool,
          terracottaWing: terra,
        });
      }

      // 2. Second-Tier Hillside Villas, Santorini Blue-Domed Chapel & Greco-Roman Temple (off = -4.6)
      for (const [s, w, d, h, lit] of [
        [0.090, 2.4, 1.9, 2.2, '#F6E8D2'],
        [0.120, 2.5, 2.0, 2.4, '#EFE4D0'],
        [0.148, 2.4, 1.9, 2.1, '#F8F4EC'],
      ] as [number, number, number, number, string][]) {
        const hv = atSpiral(s, -4.65);
        addBldg({
          x: hv.x,
          z: hv.z,
          w,
          d,
          h,
          baseY: hv.y,
          yaw: hv.yaw,
          litColor: lit,
          shadeColor: '#4E667C',
          roofColor: '#D45634',
          styleId: 1,
          floors: 4,
          baysX: 5,
          baysZ: 4,
          pitchedRoof: true,
          roofHexOverride: '#D45634',
        });
      }

      // Santorini Blue-Domed Cliffside Chapel (Greco-Roman Colonnade placed via sculpted LANDMARKS)
      const ch = atSpiral(0.128, -4.85);
      addBldg({
        x: ch.x,
        z: ch.z,
        w: 1.85,
        d: 1.85,
        h: 1.55,
        baseY: ch.y,
        yaw: ch.yaw,
        litColor: '#FAF8F5',
        shadeColor: '#587898',
        roofColor: '#FAF8F5',
        styleId: 1,
        floors: 3,
        baysX: 3,
        baysZ: 3,
      });
      addBox(ch.x, ch.y + 1.55, ch.z, 1.15, 0.55, 1.15, '#1E78C8', '#144E88', '#2486DC', 6, 1, 1, 1, ch.yaw, 0.35, 0.35);
    }

    // =========================================================================
    // BIOME 2: SAHARA OASIS MEDINA, KASBAH & PYRAMIDS (s in [0.167, 0.250], North-East)
    // =========================================================================
    {
      // Walled Moroccan Kasbah Fortress, Koutoubia Minaret & Courtyard Riad
      // (Additional sculpted limestone pyramids & riads placed via LANDMARKS)
      const kb = atSpiral(0.184, -2.55);
      addBldg({
        x: kb.x,
        z: kb.z,
        w: 3.1,
        d: 2.5,
        h: 2.15,
        baseY: kb.y,
        yaw: kb.yaw,
        litColor: '#E2AC78',
        shadeColor: '#7A543C',
        roofColor: '#DFB888',
        styleId: 1,
        floors: 4,
        baysX: 6,
        baysZ: 5,
        hasPool: true,
        plinthColor: '#C49060',
      });
      // Tall Koutoubia Minaret Tower with Turquoise Tile Band
      const mn = atSpiral(0.195, -2.5);
      addBldg({
        x: mn.x,
        z: mn.z,
        w: 1.22,
        d: 1.22,
        h: 3.7,
        baseY: mn.y,
        yaw: mn.yaw,
        litColor: '#E6B482',
        shadeColor: '#7E5840',
        roofColor: '#28A8B8',
        styleId: 1,
        floors: 7,
        baysX: 2,
        baysZ: 2,
        plinthColor: '#C49060',
      });
      addBox(mn.x, mn.y + 3.7, mn.z, 0.70, 0.60, 0.70, '#28A8B8', '#186E7C', '#F2C648', 6, 1, 1, 1, mn.yaw, 0.25, 0.25);

      const rd = atSpiral(0.173, -2.5);
      addBldg({
        x: rd.x,
        z: rd.z,
        w: 2.15,
        d: 1.85,
        h: 1.65,
        baseY: rd.y,
        yaw: rd.yaw,
        litColor: '#ECC494',
        shadeColor: '#785642',
        roofColor: '#E2BA8A',
        styleId: 1,
        floors: 3,
        baysX: 4,
        baysZ: 4,
        hasPool: true,
      });
    }

    // =========================================================================
    // BIOME 3: SILK ROAD SAMARKAND REGISTAN (s in [0.250, 0.333], North-West)
    // =========================================================================
    {
      // Central Samarkand Registan Madrasah Courtyard (sculpted domes/minarets/yurts/bazaar in LANDMARKS)
      const sm = atSpiral(0.290, -2.55);
      addBldg({
        x: sm.x,
        z: sm.z,
        w: 3.1,
        d: 2.3,
        h: 2.05,
        baseY: sm.y,
        yaw: sm.yaw,
        litColor: '#EFE0C2',
        shadeColor: '#366878',
        roofColor: '#24A8B8',
        styleId: 1,
        floors: 4,
        baysX: 6,
        baysZ: 5,
        hasPool: true,
      });
    }

    // =========================================================================
    // BIOME 4–11 ARCHITECTURE OVERLAY
    // Sculpted Kyoto Pagoda/Machiya, Amazon Step-Pyramid/Treehouses, Outback Uluru,
    // SF Painted Ladies/Transamerica/Golden Gate, Boreal Rorbu/Stave Church & Polar Base
    // are authored in props.ts LANDMARKS; here we keep compact regional urban clusters
    // (Cape Bo-Kaap pastel row, SF Embarcadero Tower, Andes Citadel) to complement them!
    // =========================================================================
    {
      // BIOME 6: CAPE BO-KAAP PASTEL ROWHOUSES (compact front strip complementary to sculpted landmarks)
      const boKaapColors = ['#E64878', '#F2C230', '#28B8C8', '#58C448', '#F07828'];
      for (let i = 0; i < 4; i++) {
        const s = 0.506 + i * 0.0052;
        const bk = atSpiral(s, -2.25);
        addBldg({
          x: bk.x,
          z: bk.z,
          w: 1.25,
          d: 1.55,
          h: 1.35 + (i % 2) * 0.22,
          baseY: bk.y,
          yaw: bk.yaw,
          litColor: boKaapColors[i],
          shadeColor: '#3A5870',
          roofColor: '#F4EFE6',
          styleId: 1,
          floors: 3,
          baysX: 3,
          baysZ: 3,
          hasPool: i % 2 === 0,
        });
      }

      // BIOME 8: SF Embarcadero Modernist Glass Tower (Painted Ladies, Transamerica & Golden Gate are in LANDMARKS)
      const sfTower = atSpiral(0.710, 2.35);
      addBldg({
        x: sfTower.x,
        z: sfTower.z,
        w: 2.35,
        d: 2.0,
        h: 3.15,
        baseY: sfTower.y,
        yaw: sfTower.yaw,
        litColor: '#EEF2F6',
        shadeColor: '#29627D',
        roofColor: '#EAE0CE',
        styleId: 0,
        floors: 7,
        baysX: 5,
        baysZ: 4,
        hasPool: true,
        terracottaWing: true,
      });

      // BIOME 10: High Andes Machu Picchu Stone Citadel & Pueblo Townhouses
      const ic = atSpiral(0.850, -2.05);
      addBldg({
        x: ic.x,
        z: ic.z,
        w: 2.2,
        d: 1.75,
        h: 1.6,
        baseY: ic.y,
        yaw: ic.yaw,
        litColor: '#D8CEBC',
        shadeColor: '#586472',
        roofColor: '#C88E4B',
        styleId: 4,
        floors: 3,
        baysX: 5,
        baysZ: 4,
        pitchedRoof: true,
        roofHexOverride: '#B87E3C',
      });
      for (const [s, off] of [
        [0.840, 2.05],
        [0.896, 2.0],
      ] as [number, number][]) {
        const ad = atSpiral(s, off);
        addBldg({
          x: ad.x,
          z: ad.z,
          w: 1.65,
          d: 1.5,
          h: 1.45,
          baseY: ad.y,
          yaw: ad.yaw,
          litColor: '#EFE4D0',
          shadeColor: '#5A6878',
          roofColor: '#D45634',
          styleId: 1,
          floors: 3,
          baysX: 4,
          baysZ: 3,
          pitchedRoof: true,
          roofHexOverride: '#D45634',
        });
      }
    }

    const bldgGeo = new THREE.BufferGeometry();
    bldgGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    bldgGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    bldgGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    bldgGeo.setAttribute('aFaceUv', new THREE.Float32BufferAttribute(faceUvs, 4));
    bldgGeo.setAttribute('aStyle', new THREE.Float32BufferAttribute(styles, 4));
    bldgGeo.setAttribute('aShadeCol', new THREE.Float32BufferAttribute(shadeCols, 3));
    bldgGeo.computeBoundingSphere();

    const bldgMat = createDioramaBuildingMaterial(this.shared);
    this.bldgMat = bldgMat;
    const bldgMesh = new THREE.Mesh(bldgGeo, bldgMat);
    bldgMesh.castShadow = true;
    bldgMesh.receiveShadow = true;
    this.object.add(bldgMesh);
    this.disposables.push(bldgGeo, bldgMat);
  }

  /**
   * 3. Scatters 1,200+ Biome-Specific Isometric Stippled Trees/Palms/Seracs across the 12 Biomes,
   *    plus Coastal Beach Kiosks (`Quiosques`), Colorful Beach Umbrellas around the island's sandy beaches,
   *    Parked Curbside Cars, and Animated Vehicles cruising along the Spiral Island Promenade!
   */
  private buildBiomeFloraAndVehicles() {
    const rnd = mulberry32(9091);
    const archetypes = createBiomeFloraArchetypes();
    const foliageMat = createDioramaPropMaterial(this.shared, 0.016);
    const crystalMat = createDioramaPropMaterial(this.shared, 0, { roughness: 0.32 });
    const carMat = createDioramaPropMaterial(this.shared, 0, { roughness: 0.42, inkScale: 0.85 });

    // Map each of the 12 biomes to its primary and secondary flora archetype indices:
    // 0: Broadleaf, 1: Palm, 2: Acacia, 3: Cypress, 4: Sakura, 5: Redwood, 6: SnowSpruce, 7: Serac
    const BIOME_FLORA_MAP: [number, number][] = [
      [2, 1], // 0: Savanna -> Umbrella Acacia + Coastal Palm
      [3, 0], // 1: Mediterranean -> Italian Cypress + Olive Broadleaf
      [1, 2], // 2: Sahara -> Oasis Date Palm + Desert Acacia
      [3, 0], // 3: Silk Road -> Steppe Poplar (Cypress) + Broadleaf
      [4, 0], // 4: Orient -> Pink Sakura Cherry Blossom + Broadleaf
      [0, 1], // 5: Amazon -> Lush Jungle Canopy + Tropical Palm
      [0, 3], // 6: Cape -> Stone Pine / Broadleaf + Cypress
      [2, 0], // 7: Outback -> Ghost Gum / Acacia + Broadleaf
      [5, 0], // 8: Pacific SF -> Giant Coast Redwood + Broadleaf
      [6, 5], // 9: Boreal -> Snow-Dusted Spruce + Conifer
      [6, 3], // 10: Andes -> High-Altitude Polylepis + Conifer
      [7, 6], // 11: Antarctica -> Crystalline Blue Ice Serac + Snow Pine
    ];

    const matricesPerArchetype: THREE.Matrix4[][] = archetypes.map(() => []);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    const tryAddFlora = (
      wx: number,
      wz: number,
      forceArch = -1,
      scaleMul = 1.0,
      minClearance = 0.85,
      roadClearOverride?: number
    ) => {
      const r = Math.hypot(wx, wz);
      if (r > 38.4) return;
      const hy = heightAt(wx, wz);
      if (hy < WORLD.SEA_LEVEL + 0.22) return;

      const b = Math.min(BIOME_COUNT - 1, Math.max(0, biomeAt(wx, wz)));
      const loc = locateOnSpiral(wx, wz);
      const defaultRoadClear = b === 0 || b === 1 ? 1.92 : b === 2 || b === 6 || b === 8 ? 1.68 : 1.42;
      const roadClear = roadClearOverride ?? defaultRoadClear;
      if (loc.s1 >= -0.02 && loc.s1 <= 1.02 && Math.abs(loc.d1) < roadClear) return;

      if (!this.isClear(wx, wz, minClearance)) return;

      const [archA, archB] = BIOME_FLORA_MAP[b];
      const archIdx = forceArch >= 0 ? forceArch : rnd() < 0.72 ? archA : archB;
      const sc = (0.76 + rnd() * 0.36) * scaleMul;

      pos.set(wx, hy - 0.04, wz);
      quat.setFromAxisAngle(up, rnd() * Math.PI * 2);
      scl.set(sc, sc, sc);
      matricesPerArchetype[archIdx].push(new THREE.Matrix4().compose(pos, quat, scl));
      this.registerFootprint(wx, wz, 0.46 * sc);
    };

    // A1. Dedicated Coconut Palm Promenade along the Seaward edge of the Calçadão (s in [0.008, 0.215])
    for (let s = 0.008; s < 0.215; s += 0.0045) {
      const p1 = besidePath(s, 1.66);
      tryAddFlora(p1.x, p1.z, 1, 0.92, 0.48, 1.52);
      if (rnd() > 0.35) {
        const p2 = besidePath(s, 2.02);
        tryAddFlora(p2.x, p2.z, 1, 0.84, 0.48, 1.52);
      }
      if (rnd() > 0.42) {
        const pIn = besidePath(s, -1.68);
        tryAddFlora(pIn.x, pIn.z, 0, 0.70, 0.72, 1.52);
      }
    }

    // A2. Line both sides of the remaining spiral path with biome-authentic trees & palms
    for (let s = 0.218; s < 0.985; s += 0.0028) {
      const b = Math.min(BIOME_COUNT - 1, Math.max(0, Math.floor(s * BIOME_COUNT)));
      const baseOff = b === 2 || b === 6 || b === 8 ? 1.72 : 1.48;
      for (const side of [-1, 1]) {
        if (rnd() < 0.36) continue;
        const off = side * (baseOff + rnd() * 0.55);
        const p = besidePath(s, off);
        tryAddFlora(p.x, p.z, -1, 0.92, 0.58);
      }
    }

    // A3. Coastal Groves along the Sahara, Silk Road & Orient Coastal Slopes (s in [0.225, 0.435])
    for (let s = 0.225; s < 0.435; s += 0.0024) {
      const off = 4.2 + rnd() * 6.0;
      const p = besidePath(s, off);
      const b = biomeAt(p.x, p.z);
      tryAddFlora(p.x, p.z, b === 4 ? (rnd() < 0.68 ? 4 : 0) : -1, 0.96, 0.65);
    }

    // B. Scatter dense biome groves across the island terraces (keeping beaches clear for sculpted umbrellas)
    for (let i = 0; i < 1200; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 37.2;
      const wx = Math.cos(a) * r;
      const wz = Math.sin(a) * r;
      const b = biomeAt(wx, wz);
      if (r > 31.8 && (b === 0 || b === 1)) continue;
      tryAddFlora(wx, wz, -1, b === 5 || b === 8 ? 1.16 : 1.0);
    }

    // Create InstancedMesh for each of the 8 flora archetypes (all casting real directional PCF shadows!)
    archetypes.forEach((geo, idx) => {
      const mats = matricesPerArchetype[idx];
      if (mats.length === 0) return;
      const mat = idx === 7 ? crystalMat : foliageMat;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.object.add(inst);
      this.disposables.push(geo);
    });
    this.disposables.push(foliageMat, crystalMat, carMat);

    // C. Sculpted Parked Miniature Vehicles along the Urban & Coastal Boulevards
    const carGeo = createIsoCarGeometry();
    const parkedPalette = ['#D82E26', '#2056C4', '#ECF0F6', '#F2BE1E', '#2298B0', '#2E3642', '#E06224'];
    const parkedTransforms: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const addParkedSpan = (s0: number, s1: number, step: number, offset: number) => {
      for (let s = s0; s < s1; s += step) {
        if (rnd() < 0.22) continue;
        const cp = besidePath(s, offset);
        if (riverDistance(cp.x, cp.z) < 1.8) continue;
        const cy = heightAt(cp.x, cp.z);
        if (cy < WORLD.SEA_LEVEL + 0.14) continue;
        const tg = tangentAt(s);
        const yaw = Math.atan2(-tg.z, tg.x);
        const pm = new THREE.Matrix4().compose(
          new THREE.Vector3(cp.x, cy + 0.02, cp.z),
          new THREE.Quaternion().setFromAxisAngle(up, yaw),
          new THREE.Vector3(0.84, 0.84, 0.84)
        );
        parkedTransforms.push({ m: pm, c: new THREE.Color(parkedPalette[Math.floor(rnd() * parkedPalette.length)]) });
      }
    };
    addParkedSpan(0.010, 0.195, 0.0056, -0.84);
    addParkedSpan(0.506, 0.558, 0.0070, -0.82);
    addParkedSpan(0.674, 0.728, 0.0070, -0.82);

    if (parkedTransforms.length > 0) {
      const parkedInst = new THREE.InstancedMesh(carGeo, carMat, parkedTransforms.length);
      parkedTransforms.forEach((pt, i) => {
        parkedInst.setMatrixAt(i, pt.m);
        parkedInst.setColorAt(i, pt.c);
      });
      parkedInst.instanceMatrix.needsUpdate = true;
      if (parkedInst.instanceColor) parkedInst.instanceColor.needsUpdate = true;
      parkedInst.castShadow = true;
      parkedInst.receiveShadow = true;
      this.object.add(parkedInst);
    }

    // D. Animated Miniature Isometric Vehicles Cruising Along the 12-Biome Spiral Road
    const vehicleCount = 28;
    this.movingCarsMesh = new THREE.InstancedMesh(carGeo, carMat, vehicleCount);
    this.movingCarsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.movingCarsMesh.castShadow = true;
    this.movingCarsMesh.receiveShadow = true;

    const shGeo = new THREE.PlaneGeometry(0.62, 0.32);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      color: '#18202C',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.movingCarsShadowMesh = new THREE.InstancedMesh(shGeo, shMat, vehicleCount);
    this.movingCarsShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.disposables.push(carGeo, shGeo, shMat);

    const carColors = ['#D82E26', '#2056C4', '#ECF0F6', '#F2BE1E', '#2298B0', '#E06224', '#58A838'].map(
      (c) => new THREE.Color(c)
    );
    for (let i = 0; i < vehicleCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const vCol = carColors[i % carColors.length];
      this.spiralVehicles.push({
        s: (i + 0.5) / vehicleCount,
        speedS: (0.0085 + rnd() * 0.0045) * dir,
        laneOffset: dir > 0 ? 0.34 : -0.34,
        color: vCol,
      });
      this.movingCarsMesh.setColorAt(i, vCol);
    }
    if (this.movingCarsMesh.instanceColor) this.movingCarsMesh.instanceColor.needsUpdate = true;
    this.object.add(this.movingCarsMesh, this.movingCarsShadowMesh);
  }

  update(dt: number, _time: number) {
    if (!this.movingCarsMesh) return;
    const m = this._carMat;
    const pos = this._carPos;
    const quat = this._carQuat;
    const scl = this._carScl;
    const shadowScl = this._shadowScl;
    const up = this._up;

    for (let i = 0; i < this.spiralVehicles.length; i++) {
      const v = this.spiralVehicles[i];
      v.s += v.speedS * dt;
      if (v.s > 0.96) v.s = 0.01;
      if (v.s < 0.01) v.s = 0.96;

      const p = besidePath(v.s, v.laneOffset);
      const tg = tangentAt(v.s);
      const sign = v.speedS >= 0 ? 1 : -1;
      const yaw = Math.atan2(-tg.z * sign, tg.x * sign);
      const y = Math.max(pathHeight(v.s), heightAt(p.x, p.z)) + 0.035;

      pos.set(p.x, y, p.z);
      quat.setFromAxisAngle(up, yaw);
      m.compose(pos, quat, scl);
      this.movingCarsMesh.setMatrixAt(i, m);

      pos.set(p.x - 0.04, y + 0.015, p.z + 0.03);
      m.compose(pos, quat, shadowScl);
      this.movingCarsShadowMesh.setMatrixAt(i, m);
    }
    this.movingCarsMesh.instanceMatrix.needsUpdate = true;
    this.movingCarsShadowMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {}
    });
    this.movingCarsMesh?.dispose();
    this.movingCarsShadowMesh?.dispose();
  }
}

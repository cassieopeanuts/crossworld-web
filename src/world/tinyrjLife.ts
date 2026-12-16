/**
 * tinyrjLife.ts — Comprehensive implementation of @xthomasms (tinyrj.com) living world systems:
 *  1. Coastal Ships, Harbour Vessels, Speedboats & Jet-Skis with pixel-quantized 19.47° Kelvin V-Wakes (ships.js + boat.js)
 *  2. Inland Pond Canoes, Sampans & Kayaks paddling across the 10 biome ponds (boat.js + life.js)
 *  3. Mountain-to-Beach Paragliders with curved parafoils & ground/water shadows (fly.js & tweet video)
 *  4. Banner-Towing Coastal Biplanes with spinning propellers & fluttering towed banners (fly.js)
 *  5. Sightseeing Helicopters with high-speed spinning main & tail rotors (fly.js)
 *  6. Painted Hot-Air Balloons with flickering burner glow across scenic valleys (fly.js)
 *  7. Spiral-Path Cyclists, Kick-Scooters (Patinetes), Safari Buggies & Hikers along the 12-biome road (race.js)
 *  8. Sagging Catenary Cable Cars (Bondinho) with station dwell & ground shadows (life.js)
 *  9. Interactive Scatter-Pigeons (poke-to-scatter), High-Altitude Thermal Raptors (Urubus/Frigatebirds/Condors) & Beach Swimmers (life.js)
 * 10. Parabolic Water Fountains & Geothermal Geysers with mist & pulsing landing foam (life.js)
 */
import * as THREE from 'three';
import { WORLD, PONDS, besidePath, heightAt, pathHeight, tangentAt } from './terrain';
import { geo } from './props';
import { type WorldEffect } from './effects';

const { mat, part, merge, box, cyl, cone } = geo;

// ---------------------------------------------------------------------------
// 1. Kelvin Wake Shader — Exact port of @xthomasms wakeProg (ships.js lines 318–367)
// ---------------------------------------------------------------------------

const KELVIN_VERT = /* glsl */ `
  varying vec2 vUV;
  void main() {
    vUV = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const KELVIN_FRAG = /* glsl */ `
  precision highp float;
  precision highp int;

  uniform float uT;
  uniform float uSeed;
  varying vec2 vUV;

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

  void main() {
    // Quantize wake to a pixel-art grid (ships.js line 326: floor(vUV * vec2(28.0, 9.0)))
    vec2 q = (floor(vUV * vec2(28.0, 11.0)) + 0.5) / vec2(28.0, 11.0);
    float u = q.x;
    float v = q.y * 2.0 - 1.0;
    float fade = pow(max(0.0, 1.0 - u), 0.72);
    float n = noise(vec2(u * 14.0 - uT * 0.45, v * 6.0 + uSeed));
    float n2 = noise(vec2(u * 28.0 - uT * 0.8, v * 13.0 - uSeed));
    float a = 0.0;

    // 1. Turbulent prop-wash center churn behind the stern
    float churnW = 0.16 + 0.24 * pow(u, 0.55);
    if (abs(v) < churnW) {
      float core = 1.0 - abs(v) / churnW;
      float broken = step(0.32 + u * 0.42, core * (0.55 + 0.45 * n) + 0.2 * (n2 - 0.5));
      a = max(a, broken * fade * 0.88);
    }

    // 2. Lord Kelvin's 19.47° (tan ≈ 0.35) V-wake arms with echelon feathering
    float arm = u * 0.36 + 0.10;
    float d = abs(abs(v) - arm);
    float armW = 0.065 + u * 0.085;
    if (d < armW && u > 0.06) {
      float echelon = sin(u * 28.0 - d * 22.0 + uT * 0.9) * 0.5 + 0.5;
      float crest = (1.0 - d / armW) * (0.5 + 0.5 * n) * step(0.34, echelon);
      a = max(a, crest * fade * 0.68);
    }

    // 3. Bow wave foam
    if (u < 0.14 && abs(v) < 0.26) {
      float bow = (1.0 - u / 0.14) * (1.0 - abs(v) / 0.26);
      a = max(a, step(0.28, bow * (0.65 + 0.35 * n)) * 0.92);
    }

    if (a < 0.05) discard;
    vec3 col = a > 0.55 ? vec3(0.95, 0.99, 1.0) : vec3(0.76, 0.91, 0.96);
    gl_FragColor = vec4(col, a * 0.85);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------
// 2. Procedural Vessel Builders (ships.js + boat.js: cargo, tanker, ferry, tug, sailboat, speedboat, jetski)
// ---------------------------------------------------------------------------

type VesselKind = 'cargo' | 'tanker' | 'ferry' | 'tug' | 'sailboat' | 'speedboat' | 'jetski';

function buildVesselGeo(kind: VesselKind): THREE.BufferGeometry {
  switch (kind) {
    case 'cargo': {
      const parts: THREE.BufferGeometry[] = [
        part(box(1.15, 0.12, 0.28), '#8C2D26', mat([0, 0.04, 0])),
        part(box(1.22, 0.14, 0.30), '#1E2832', mat([0.02, 0.14, 0])),
        part(box(0.22, 0.14, 0.22), '#1E2832', mat([0.66, 0.15, 0], [1, 1, 1], [0, Math.PI / 4, 0])),
        part(box(1.14, 0.03, 0.26), '#8A5A42', mat([0, 0.21, 0])),
        part(box(0.22, 0.24, 0.24), '#F2EFE6', mat([-0.38, 0.33, 0])),
        part(box(0.24, 0.05, 0.26), '#263442', mat([-0.38, 0.41, 0])),
        part(box(0.08, 0.16, 0.08), '#D85A28', mat([-0.44, 0.48, 0])),
        part(box(0.22, 0.14, 0.22), '#C44536', mat([-0.08, 0.28, 0])),
        part(box(0.22, 0.14, 0.22), '#286898', mat([0.18, 0.28, 0.02])),
        part(box(0.22, 0.14, 0.22), '#D89A2B', mat([0.42, 0.28, -0.02])),
        part(box(0.20, 0.12, 0.20), '#2E7D5B', mat([0.16, 0.40, 0])),
      ];
      return merge(parts);
    }
    case 'tanker': {
      return merge([
        part(box(1.28, 0.11, 0.30), '#942923', mat([0, 0.04, 0])),
        part(box(1.34, 0.12, 0.32), '#1D2228', mat([0.02, 0.13, 0])),
        part(box(1.18, 0.05, 0.26), '#B83A2E', mat([0.04, 0.20, 0])),
        part(box(0.88, 0.04, 0.05), '#CBD2D9', mat([0.12, 0.24, 0])),
        part(box(0.22, 0.26, 0.24), '#F4F1EA', mat([-0.44, 0.32, 0])),
        part(box(0.08, 0.15, 0.08), '#C83E2B', mat([-0.50, 0.48, 0])),
      ]);
    }
    case 'ferry': {
      return merge([
        part(box(0.76, 0.10, 0.24), '#1D3557', mat([0, 0.05, 0])),
        part(box(0.72, 0.12, 0.22), '#F6F5F0', mat([0.02, 0.15, 0])),
        part(box(0.68, 0.04, 0.23), '#243B53', mat([0.02, 0.17, 0])),
        part(box(0.48, 0.10, 0.18), '#F6F5F0', mat([-0.02, 0.25, 0])),
        part(box(0.14, 0.06, 0.14), '#E63946', mat([-0.14, 0.32, 0])),
      ]);
    }
    case 'tug': {
      return merge([
        part(box(0.46, 0.11, 0.22), '#1C2026', mat([0, 0.05, 0])),
        part(box(0.42, 0.04, 0.20), '#9E2A2B', mat([0, 0.12, 0])),
        part(box(0.20, 0.16, 0.16), '#F4F1EA', mat([0.02, 0.20, 0])),
        part(box(0.06, 0.14, 0.06), '#E09F3E', mat([-0.08, 0.25, 0])),
      ]);
    }
    case 'sailboat': {
      return merge([
        part(box(0.38, 0.07, 0.12), '#F8F7F2', mat([0, 0.035, 0])),
        part(box(0.34, 0.025, 0.10), '#C88A4B', mat([0, 0.075, 0])),
        part(cyl(0.008, 0.01, 0.48, 5), '#E2DCD0', mat([0.03, 0.31, 0])),
        part(box(0.18, 0.38, 0.012), '#FCFBF7', mat([-0.05, 0.29, 0], [1, 1, 1], [0, 0.08, -0.12])),
        part(box(0.12, 0.30, 0.012), '#F4E8C1', mat([0.11, 0.25, 0], [1, 1, 1], [0, -0.06, 0.18])),
      ]);
    }
    case 'speedboat': {
      // Ported from tinyrj_boat.js lines 100-115: white hull, royal blue stripe, teak deck, console & skipper
      return merge([
        part(box(0.44, 0.08, 0.16), '#F4F2EC', mat([0, 0.04, 0])),
        part(box(0.45, 0.03, 0.168), '#2563EB', mat([0, 0.055, 0])),
        part(box(0.36, 0.02, 0.13), '#C8A377', mat([-0.02, 0.085, 0])), // teak deck
        part(box(0.10, 0.06, 0.11), '#E8E6DF', mat([0.05, 0.11, 0])),    // console
        part(box(0.02, 0.05, 0.12), '#26354A', mat([0.10, 0.14, 0], [1, 1, 1], [0, 0, -0.45])), // windscreen
        part(box(0.09, 0.04, 0.13), '#2563EB', mat([-0.14, 0.10, 0])),   // stern seat
        part(box(0.07, 0.08, 0.06), '#1B1D22', mat([-0.24, 0.06, 0])),   // outboard motor
        part(box(0.04, 0.08, 0.04), '#F4F2EC', mat([0, 0.14, 0])),       // skipper torso
        part(new THREE.SphereGeometry(0.024, 6, 5), '#D9A27A', mat([0, 0.195, 0])),
      ]);
    }
    case 'jetski': {
      // Ported from tinyrj_boat.js lines 87-99: yellow hull, dark seat, rider in red life-vest & white helmet
      return merge([
        part(box(0.28, 0.055, 0.11), '#F2C12E', mat([0, 0.03, 0])),
        part(box(0.22, 0.03, 0.09), '#F4F2EC', mat([0, 0.065, 0])),
        part(box(0.12, 0.035, 0.05), '#1B1D22', mat([-0.03, 0.09, 0])), // seat
        part(box(0.05, 0.05, 0.04), '#F2C12E', mat([0.06, 0.10, 0])),   // steering column
        part(box(0.02, 0.015, 0.09), '#1B1D22', mat([0.07, 0.125, 0])), // handlebars
        part(box(0.045, 0.065, 0.05), '#E8452C', mat([-0.03, 0.13, 0])), // red life-vest
        part(new THREE.SphereGeometry(0.026, 6, 5), '#F4F2EC', mat([-0.02, 0.18, 0])), // white helmet
      ]);
    }
  }
}

interface LaneVessel {
  mesh: THREE.Group;
  wakeMat: THREE.ShaderMaterial | null;
  radius: number;
  angle0: number;
  speed: number;
  scale: number;
  seed: number;
  bobPhase: number;
  arcSpan?: number;
  leanFactor?: number;
}

interface PondCraft {
  mesh: THREE.Group;
  cx: number;
  cz: number;
  waterY: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

// ---------------------------------------------------------------------------
// 3. Mountain-to-Beach Paraglider, Banner-Tow Biplane, Helicopter & Hot-Air Balloon (fly.js)
// ---------------------------------------------------------------------------

function buildParagliderGeo(canopyHex: string, stripeHex: string): THREE.BufferGeometry {
  const segs = 7;
  const parts: THREE.BufferGeometry[] = [];
  const span = 0.62;
  for (let i = 0; i < segs; i++) {
    const u = (i / (segs - 1)) * 2 - 1;
    const z = u * (span * 0.5);
    const y = 0.28 - u * u * 0.085;
    const roll = u * 0.42;
    const col = i === 0 || i === segs - 1 || i === Math.floor(segs / 2) ? stripeHex : canopyHex;
    parts.push(part(box(0.16, 0.022, (span / segs) * 1.08), col, mat([0, y, z], [1, 1, 1], [roll, 0, 0])));
  }
  parts.push(part(box(0.06, 0.09, 0.05), '#1E242B', mat([-0.02, 0.04, 0], [1, 1, 1], [0, 0, 0.25])));
  parts.push(part(cyl(0.003, 0.003, 0.22, 3), '#384048', mat([0, 0.15, 0.14], [1, 1, 1], [-0.35, 0, 0])));
  parts.push(part(cyl(0.003, 0.003, 0.22, 3), '#384048', mat([0, 0.15, -0.14], [1, 1, 1], [0.35, 0, 0])));
  return merge(parts);
}

function buildBannerPlaneGeo(bodyHex: string, accentHex: string): THREE.BufferGeometry {
  // Ported from tinyrj_fly.js lines 201-262: teardrop fuselage, engine cowling, high & low wings, struts & tail fin
  return merge([
    part(box(0.46, 0.09, 0.09), bodyHex, mat([0, 0, 0])),
    part(box(0.08, 0.095, 0.095), '#1B1D22', mat([0.24, 0, 0])), // cowling
    part(cone(0.038, 0.06, 6), accentHex, mat([0.30, 0, 0], [1, 1, 1], [0, 0, -Math.PI / 2])), // spinner
    part(box(0.14, 0.06, 0.08), '#26354A', mat([0.05, 0.06, 0])), // cockpit glass
    part(box(0.16, 0.022, 0.72), bodyHex, mat([0.04, 0.09, 0])),  // upper wing
    part(box(0.14, 0.020, 0.62), bodyHex, mat([0.02, -0.03, 0])), // lower wing
    part(box(0.08, 0.024, 0.14), accentHex, mat([0.04, 0.095, 0.26])),
    part(box(0.08, 0.024, 0.14), accentHex, mat([0.04, 0.095, -0.26])),
    part(cyl(0.006, 0.006, 0.12, 4), '#1B1D22', mat([0.03, 0.03, 0.22])),
    part(cyl(0.006, 0.006, 0.12, 4), '#1B1D22', mat([0.03, 0.03, -0.22])),
    part(box(0.09, 0.018, 0.24), bodyHex, mat([-0.22, 0.01, 0])), // tailplane
    part(box(0.09, 0.11, 0.018), accentHex, mat([-0.22, 0.06, 0])), // vertical fin
  ]);
}

function buildHelicopterBodyGeo(bodyHex: string, stripeHex: string): THREE.BufferGeometry {
  return merge([
    part(box(0.32, 0.13, 0.14), bodyHex, mat([0.04, 0, 0])),
    part(box(0.14, 0.11, 0.135), '#386A8C', mat([0.16, 0.01, 0])), // glazed nose cockpit
    part(box(0.34, 0.03, 0.145), stripeHex, mat([0.03, -0.02, 0])),
    part(box(0.34, 0.045, 0.045), bodyHex, mat([-0.24, 0.02, 0])), // tail boom
    part(box(0.06, 0.11, 0.018), stripeHex, mat([-0.40, 0.05, 0])), // tail fin
    part(cyl(0.015, 0.02, 0.08, 6), '#1B1D22', mat([0.04, 0.09, 0])), // rotor mast
    // Landing skids
    part(box(0.30, 0.014, 0.014), '#1B1D22', mat([0.04, -0.11, 0.08])),
    part(box(0.30, 0.014, 0.014), '#1B1D22', mat([0.04, -0.11, -0.08])),
    part(cyl(0.006, 0.006, 0.06, 4), '#1B1D22', mat([0.11, -0.08, 0.08])),
    part(cyl(0.006, 0.006, 0.06, 4), '#1B1D22', mat([-0.04, -0.08, 0.08])),
    part(cyl(0.006, 0.006, 0.06, 4), '#1B1D22', mat([0.11, -0.08, -0.08])),
    part(cyl(0.006, 0.006, 0.06, 4), '#1B1D22', mat([-0.04, -0.08, -0.08])),
  ]);
}

function buildHotAirBalloonGeo(c1: string, c2: string, c3: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Multi-tiered envelope with alternating color bands
    part(cyl(0.16, 0.08, 0.14, 12), c1, mat([0, 0.24, 0])),
    part(cyl(0.26, 0.16, 0.16, 12), c2, mat([0, 0.39, 0])),
    part(cyl(0.30, 0.26, 0.18, 12), c1, mat([0, 0.56, 0])),
    part(cyl(0.26, 0.30, 0.16, 12), c3, mat([0, 0.73, 0])),
    part(new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), c1, mat([0, 0.80, 0], [1, 0.65, 1])),
    // Wicker passenger basket + rigging cords
    part(box(0.09, 0.08, 0.09), '#8A5A36', mat([0, 0.04, 0])),
    part(box(0.10, 0.02, 0.10), '#5C3A20', mat([0, 0.08, 0])),
    part(cyl(0.004, 0.004, 0.12, 3), '#3A322C', mat([0.035, 0.13, 0.035])),
    part(cyl(0.004, 0.004, 0.12, 3), '#3A322C', mat([-0.035, 0.13, 0.035])),
    part(cyl(0.004, 0.004, 0.12, 3), '#3A322C', mat([0.035, 0.13, -0.035])),
    part(cyl(0.004, 0.004, 0.12, 3), '#3A322C', mat([-0.035, 0.13, -0.035])),
  ];
  return merge(parts);
}

interface ParagliderFlight {
  group: THREE.Group;
  shadow: THREE.Mesh;
  center: { x: number; z: number };
  rx: number;
  rz: number;
  baseY: number;
  ampY: number;
  speed: number;
  phase: number;
}

interface BannerPlaneFlight {
  group: THREE.Group;
  propeller: THREE.Mesh;
  bannerSegs: THREE.Mesh[];
  shadow: THREE.Mesh;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface HeliFlight {
  group: THREE.Group;
  mainRotor: THREE.Mesh;
  tailRotor: THREE.Mesh;
  shadow: THREE.Mesh;
  center: { x: number; z: number };
  rx: number;
  rz: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface BalloonFlight {
  group: THREE.Group;
  burnerGlow: THREE.Mesh;
  shadow: THREE.Mesh;
  center: { x: number; z: number };
  rx: number;
  rz: number;
  baseY: number;
  ampY: number;
  speed: number;
  phase: number;
}

// ---------------------------------------------------------------------------
// 4. Spiral-Path Riders & Travelers (tinyrj_race.js: bike, patinete, buggy, hiker)
// ---------------------------------------------------------------------------

type PathRiderKind = 'bike' | 'patinete' | 'buggy' | 'hiker';

function buildPathRiderGeo(kind: PathRiderKind, jerseyHex: string): THREE.BufferGeometry {
  switch (kind) {
    case 'bike': {
      // Ported from tinyrj_race.js lines 138-156: wheels, diamond frame, handlebars, leaning rider in jersey & helmet
      return merge([
        part(cyl(0.045, 0.045, 0.018, 8), '#26282C', mat([-0.07, 0.045, 0], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(cyl(0.045, 0.045, 0.018, 8), '#26282C', mat([0.07, 0.045, 0], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(box(0.14, 0.018, 0.016), jerseyHex, mat([0, 0.075, 0], [1, 1, 1], [0, 0, 0.18])),
        part(box(0.02, 0.065, 0.016), jerseyHex, mat([0.055, 0.09, 0], [1, 1, 1], [0, 0, -0.22])),
        part(box(0.016, 0.016, 0.07), '#1B1D22', mat([0.06, 0.13, 0])), // handlebars
        part(box(0.08, 0.045, 0.048), jerseyHex, mat([0, 0.145, 0], [1, 1, 1], [0, 0, -0.45])), // leaning cyclist torso
        part(box(0.045, 0.038, 0.046), '#1D2B35', mat([-0.03, 0.115, 0])), // shorts
        part(new THREE.SphereGeometry(0.026, 6, 5), '#F3F1EA', mat([0.04, 0.185, 0])), // aero helmet
      ]);
    }
    case 'patinete': {
      // Ported from tinyrj_race.js lines 167-182: kick scooter deck, vertical stem, upright rider
      return merge([
        part(cyl(0.025, 0.025, 0.018, 6), '#26282C', mat([-0.06, 0.025, 0], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(cyl(0.025, 0.025, 0.018, 6), '#26282C', mat([0.06, 0.025, 0], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(box(0.13, 0.016, 0.036), '#1B1D22', mat([0, 0.03, 0])),
        part(box(0.12, 0.01, 0.038), jerseyHex, mat([0, 0.038, 0])),
        part(box(0.016, 0.12, 0.016), jerseyHex, mat([0.055, 0.09, 0], [1, 1, 1], [0, 0, 0.1])), // stem
        part(box(0.016, 0.016, 0.065), '#1B1D22', mat([0.05, 0.145, 0])), // bars
        part(box(0.042, 0.075, 0.044), jerseyHex, mat([-0.01, 0.14, 0])), // upright torso
        part(box(0.038, 0.055, 0.040), '#243447', mat([-0.01, 0.075, 0])), // legs
        part(new THREE.SphereGeometry(0.026, 6, 5), '#F3F1EA', mat([0, 0.20, 0])), // helmet
      ]);
    }
    case 'buggy': {
      // Miniature open-top safari / coastal beach buggy with roll-bar & headlights
      return merge([
        part(box(0.24, 0.06, 0.13), jerseyHex, mat([0, 0.055, 0])),
        part(box(0.12, 0.045, 0.115), '#F4F1EA', mat([0.05, 0.09, 0])), // hood
        part(box(0.02, 0.05, 0.12), '#7CC7DC', mat([0.02, 0.12, 0], [1, 1, 1], [0, 0, -0.35])), // windshield
        part(box(0.02, 0.07, 0.12), '#262A2E', mat([-0.06, 0.12, 0])), // roll bar
        part(box(0.04, 0.04, 0.04), '#D9A27A', mat([-0.01, 0.12, 0.025])), // driver
        part(box(0.04, 0.04, 0.04), '#FFE89A', mat([0.12, 0.065, 0.04])), // headlights
        part(box(0.04, 0.04, 0.04), '#FFE89A', mat([0.12, 0.065, -0.04])),
        part(cyl(0.034, 0.034, 0.025, 8), '#1E2226', mat([0.07, 0.034, 0.068], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(cyl(0.034, 0.034, 0.025, 8), '#1E2226', mat([0.07, 0.034, -0.068], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(cyl(0.034, 0.034, 0.025, 8), '#1E2226', mat([-0.07, 0.034, 0.068], [1, 1, 1], [Math.PI / 2, 0, 0])),
        part(cyl(0.034, 0.034, 0.025, 8), '#1E2226', mat([-0.07, 0.034, -0.068], [1, 1, 1], [Math.PI / 2, 0, 0])),
      ]);
    }
    case 'hiker': {
      // Miniature backpacker hiker with rucksack & sun-hat
      return merge([
        part(box(0.036, 0.055, 0.040), '#2D3A4A', mat([0, 0.03, 0])), // legs
        part(box(0.044, 0.065, 0.046), jerseyHex, mat([0, 0.088, 0])), // jacket
        part(box(0.034, 0.058, 0.040), '#8A5A36', mat([-0.032, 0.092, 0])), // backpack
        part(new THREE.SphereGeometry(0.024, 6, 5), '#D9A27A', mat([0.005, 0.14, 0])), // head
        part(cyl(0.036, 0.038, 0.012, 8), '#E6C88A', mat([0.005, 0.16, 0])), // sun hat
      ]);
    }
  }
}

interface PathRider {
  mesh: THREE.Mesh;
  shadow: THREE.Mesh;
  s: number;
  speed: number; // ds per second along spiral [0..1]
  laneOffset: number;
  phase: number;
  kind: PathRiderKind;
}

// ---------------------------------------------------------------------------
// 5. Sagging Catenary Cable Car (Bondinho — life.js lines 422–450)
// ---------------------------------------------------------------------------

interface CableRun {
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  sag: number;
  runTime: number;
  dwellTime: number;
  cabins: [THREE.Mesh, THREE.Mesh];
  shadows: [THREE.Mesh, THREE.Mesh];
}

function cabinT(run: number, dwell: number, t: number): number {
  const c = run + dwell;
  const u = ((t % (2 * c)) + 2 * c) % (2 * c);
  const s = u < c ? Math.max(0, u - dwell) / run : 1 - Math.max(0, u - c - dwell) / run;
  const a = 0.15;
  const v = 1 / (1 - a);
  return s < a
    ? (0.5 * v * s * s) / a
    : s > 1 - a
      ? 1 - (0.5 * v * (1 - s) * (1 - s)) / a
      : v * (s - a / 2);
}

function ropePos(c: CableRun, side: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  const dx = c.p1.x - c.p0.x;
  const dz = c.p1.z - c.p0.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const sep = 0.16 * side;
  out.x = c.p0.x + dx * t + nx * sep;
  out.z = c.p0.z + dz * t + nz * sep;
  out.y = c.p0.y + (c.p1.y - c.p0.y) * t - 4 * c.sag * t * (1 - t);
  return out;
}

// ---------------------------------------------------------------------------
// 6. Interactive Scatter-Pigeons, Thermal Raptors, Beach Swimmers & Parabolic Fountains
// ---------------------------------------------------------------------------

interface PigeonBird {
  a: number;
  w: number;
  rx: number;
  rz: number;
  z: number;
  vz: number;
  flap: number;
  ox: number;
  oz: number;
}

interface PigeonFlock {
  cx: number;
  cz: number;
  groundY: number;
  spooked: number;
  poked: boolean;
  birds: PigeonBird[];
}

interface ThermalRaptor {
  cx: number;
  cz: number;
  baseY: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

interface BeachSwimmer {
  x0: number;
  z0: number;
  y0: number;
  angle: number;
  phase: number;
  isWater: boolean;
}

interface FountainJet {
  x: number;
  y: number;
  z: number;
  height: number;
  driftX: number;
  driftZ: number;
  seed: number;
}

// ---------------------------------------------------------------------------
// 7. TinyRjLifeSystem — Unified WorldEffect
// ---------------------------------------------------------------------------

export class TinyRjLifeSystem implements WorldEffect {
  object = new THREE.Group();
  private vessels: LaneVessel[] = [];
  private pondCrafts: PondCraft[] = [];
  private gliders: ParagliderFlight[] = [];
  private bannerPlanes: BannerPlaneFlight[] = [];
  private helis: HeliFlight[] = [];
  private balloons: BalloonFlight[] = [];
  private pathRiders: PathRider[] = [];
  private cables: CableRun[] = [];
  private pigeonFlocks: PigeonFlock[] = [];
  private pigeonMesh!: THREE.InstancedMesh;
  private pigeonShadowMesh!: THREE.InstancedMesh;
  private totalPigeons = 0;

  private raptors: ThermalRaptor[] = [];
  private raptorMesh!: THREE.InstancedMesh;
  private raptorShadowMesh!: THREE.InstancedMesh;

  private swimmers: BeachSwimmer[] = [];
  private swimmerMesh!: THREE.InstancedMesh;

  private fountainPoints!: THREE.Points;
  private fountainGeo!: THREE.BufferGeometry;
  private fountainMat!: THREE.PointsMaterial;
  private jets: FountainJet[] = [];
  private dropsPerJet = 28;

  private disposables: { dispose: () => void }[] = [];

  constructor() {
    this.buildShippingLanes();
    this.buildPondCrafts();
    this.buildParagliders();
    this.buildBannerPlanesAndHelis();
    this.buildHotAirBalloons();
    this.buildPathRiders();
    this.buildCableCars();
    this.buildPigeonFlocks();
    this.buildThermalRaptors();
    this.buildBeachSwimmers();
    this.buildFountains();
  }

  private buildShippingLanes() {
    const specs: { kind: VesselKind; r: number; a0: number; speed: number; scale: number; arcSpan?: number; lean?: number }[] = [
      // Foreground Coastal Bay vessels + High-speed Jet-Skis & Speedboats (boat.js + ships.js)
      { kind: 'ferry', r: 35.9, a0: 0.02, speed: 0.14, scale: 1.15, arcSpan: 0.55 },
      { kind: 'tug', r: 36.5, a0: -0.12, speed: -0.16, scale: 1.12, arcSpan: 0.52 },
      { kind: 'sailboat', r: 35.4, a0: 0.18, speed: 0.18, scale: 1.2, arcSpan: 0.62, lean: 0.18 },
      { kind: 'sailboat', r: 36.1, a0: -0.25, speed: -0.15, scale: 1.18, arcSpan: 0.48, lean: 0.18 },
      { kind: 'jetski', r: 35.2, a0: -0.05, speed: 0.42, scale: 1.35, arcSpan: 0.38, lean: 0.48 },
      { kind: 'jetski', r: 35.5, a0: -0.62, speed: -0.45, scale: 1.35, arcSpan: 0.36, lean: 0.48 },
      { kind: 'speedboat', r: 36.2, a0: -0.42, speed: 0.28, scale: 1.25, arcSpan: 0.48, lean: 0.22 },
      { kind: 'speedboat', r: 36.0, a0: 0.45, speed: -0.26, scale: 1.25, arcSpan: 0.46, lean: 0.22 },
      { kind: 'jetski', r: 35.6, a0: -1.15, speed: 0.38, scale: 1.35, arcSpan: 0.35, lean: 0.48 },
      { kind: 'speedboat', r: 36.3, a0: 2.30, speed: 0.25, scale: 1.25, arcSpan: 0.42, lean: 0.22 },
      { kind: 'cargo', r: 37.3, a0: 0.08, speed: 0.11, scale: 1.12, arcSpan: 0.58 },
      { kind: 'sailboat', r: 35.8, a0: -0.65, speed: 0.16, scale: 1.15, arcSpan: 0.45, lean: 0.18 },
      { kind: 'ferry', r: 36.4, a0: -0.95, speed: -0.13, scale: 1.1, arcSpan: 0.42 },
      { kind: 'sailboat', r: 35.7, a0: 0.68, speed: -0.17, scale: 1.16, arcSpan: 0.46, lean: 0.18 },
      // Deep-water outer shipping lanes circling the entire 360° island
      { kind: 'cargo', r: 43.2, a0: 0.2, speed: 0.032, scale: 1.15 },
      { kind: 'tanker', r: 44.1, a0: 1.25, speed: -0.026, scale: 1.2 },
      { kind: 'cargo', r: 43.5, a0: 2.35, speed: 0.030, scale: 1.15 },
      { kind: 'tanker', r: 44.3, a0: 3.45, speed: -0.025, scale: 1.22 },
      { kind: 'cargo', r: 43.6, a0: 4.55, speed: 0.029, scale: 1.12 },
      { kind: 'tanker', r: 44.0, a0: 5.65, speed: -0.027, scale: 1.18 },
      { kind: 'ferry', r: 41.6, a0: 0.85, speed: 0.052, scale: 1.05 },
      { kind: 'ferry', r: 41.8, a0: 2.65, speed: -0.048, scale: 1.05 },
      { kind: 'ferry', r: 41.5, a0: 4.35, speed: 0.050, scale: 1.05 },
      { kind: 'tug', r: 41.2, a0: 1.85, speed: -0.045, scale: 1.02 },
      { kind: 'tug', r: 41.2, a0: 5.1, speed: 0.044, scale: 1.0 },
      { kind: 'sailboat', r: 40.5, a0: 0.45, speed: 0.038, scale: 1.1 },
      { kind: 'sailboat', r: 40.8, a0: 1.55, speed: -0.035, scale: 1.05 },
      { kind: 'sailboat', r: 40.4, a0: 2.25, speed: 0.041, scale: 1.15 },
      { kind: 'sailboat', r: 40.6, a0: 3.15, speed: -0.037, scale: 1.1 },
      { kind: 'sailboat', r: 40.7, a0: 4.05, speed: 0.036, scale: 1.08 },
      { kind: 'sailboat', r: 40.5, a0: 4.95, speed: -0.039, scale: 1.12 },
      { kind: 'sailboat', r: 40.6, a0: 5.85, speed: 0.040, scale: 1.1 },
      // Anchored vessels near bays (speed = 0)
      { kind: 'tanker', r: 42.6, a0: 1.42, speed: 0, scale: 1.1 },
      { kind: 'sailboat', r: 39.9, a0: 0.42, speed: 0, scale: 1.0 },
    ];

    const geoCache = new Map<VesselKind, THREE.BufferGeometry>();
    const shipMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.08,
    });
    this.disposables.push(shipMat);

    const wakeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    wakeGeo.rotateX(-Math.PI / 2);
    wakeGeo.translate(-0.42, 0, 0);
    const uvAttr = wakeGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setX(i, 1 - uvAttr.getX(i));
    }
    this.disposables.push(wakeGeo);

    specs.forEach((s, idx) => {
      let g = geoCache.get(s.kind);
      if (!g) {
        g = buildVesselGeo(s.kind);
        geoCache.set(s.kind, g);
        this.disposables.push(g);
      }

      const group = new THREE.Group();
      const hull = new THREE.Mesh(g, shipMat);
      hull.castShadow = true;
      hull.receiveShadow = true;
      hull.scale.setScalar(s.scale);
      group.add(hull);

      let wakeMat: THREE.ShaderMaterial | null = null;
      if (Math.abs(s.speed) > 0.001) {
        wakeMat = new THREE.ShaderMaterial({
          uniforms: {
            uT: { value: 0 },
            uSeed: { value: idx * 7.13 },
          },
          vertexShader: KELVIN_VERT,
          fragmentShader: KELVIN_FRAG,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
        });
        const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
        const wakeLen =
          s.kind === 'cargo' || s.kind === 'tanker'
            ? 3.4
            : s.kind === 'ferry' || s.kind === 'speedboat'
              ? 2.4
              : 1.6;
        const wakeWidth =
          s.kind === 'cargo' || s.kind === 'tanker'
            ? 1.35
            : s.kind === 'ferry' || s.kind === 'speedboat'
              ? 1.05
              : 0.72;
        wakeMesh.scale.set(wakeLen * s.scale, 1, wakeWidth * s.scale);
        wakeMesh.position.y = 0.048;
        wakeMesh.renderOrder = 3.4;
        group.add(wakeMesh);
        this.disposables.push(wakeMat);
      }

      this.object.add(group);
      this.vessels.push({
        mesh: group,
        wakeMat,
        radius: s.r,
        angle0: s.a0,
        speed: s.speed,
        scale: s.scale,
        seed: idx * 3.7,
        bobPhase: idx * 1.9,
        arcSpan: s.arcSpan,
        leanFactor: s.lean,
      });
    });
  }

  private buildPondCrafts() {
    // Animated canoes, Oriental sampans & expedition kayaks circling on the 10 inland biome PONDS
    const sampanGeo = merge([
      part(box(0.32, 0.045, 0.11), '#6E4726', mat([0, 0.025, 0])),
      part(box(0.14, 0.08, 0.095), '#D8C296', mat([-0.02, 0.07, 0])), // bamboo canopy
      part(new THREE.SphereGeometry(0.022, 6, 5), '#E63946', mat([0.13, 0.06, 0])), // red bow lantern
      part(box(0.035, 0.06, 0.035), '#2B3A4A', mat([-0.11, 0.065, 0])), // oarsman
    ]);
    const kayakGeo = merge([
      part(box(0.28, 0.038, 0.085), '#E07A2E', mat([0, 0.02, 0])),
      part(box(0.045, 0.06, 0.045), '#2A6F97', mat([0, 0.055, 0])),
      part(new THREE.SphereGeometry(0.022, 6, 5), '#F4E285', mat([0, 0.10, 0])),
      part(box(0.015, 0.015, 0.22), '#3A2E24', mat([0.02, 0.06, 0], [1, 1, 1], [0.25, 0, 0])), // double paddle
    ]);
    const craftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    this.disposables.push(sampanGeo, kayakGeo, craftMat);

    PONDS.forEach((p, idx) => {
      let waterY = p.level;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        waterY = Math.min(waterY, heightAt(p.x + Math.cos(a) * p.radius * 1.02, p.z + Math.sin(a) * p.radius * 1.02) - 0.06);
      }
      const group = new THREE.Group();
      const isSampan = idx === 1 || idx === 2 || idx === 3 || idx === 4;
      const mesh = new THREE.Mesh(isSampan ? sampanGeo : kayakGeo, craftMat);
      mesh.castShadow = true;
      group.add(mesh);
      this.object.add(group);

      this.pondCrafts.push({
        mesh: group,
        cx: p.x,
        cz: p.z,
        waterY: waterY + 0.01,
        rx: p.radius * 0.46,
        rz: p.radius * 0.42,
        speed: (idx % 2 === 0 ? 1 : -1) * (0.45 + (idx % 3) * 0.08),
        phase: idx * 1.3,
      });
    });
  }

  private buildParagliders() {
    const palettes: [string, string][] = [
      ['#FF595E', '#FFCA3A'],
      ['#1982C4', '#8AC926'],
      ['#FF924C', '#F8F9FA'],
      ['#6A4C93', '#FFCA3A'],
      ['#06D6A0', '#118AB2'],
      ['#EF476F', '#FFD166'],
    ];

    const gliderMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.05,
    });
    const shadowGeo = new THREE.CircleGeometry(0.28, 12);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.disposables.push(gliderMat, shadowGeo, shadowMat);

    const spots = [
      besidePath(0.042, 1.4),
      besidePath(0.118, 1.6),
      besidePath(0.138, 2.2),
      besidePath(0.205, 1.6),
      besidePath(0.295, -1.6),
      besidePath(0.378, -1.8),
      besidePath(0.458, -1.6),
      besidePath(0.535, 1.6),
      besidePath(0.625, -2.0),
      besidePath(0.715, 1.6),
      besidePath(0.795, 1.6),
      besidePath(0.872, -1.5),
      besidePath(0.945, -1.2),
      { x: Math.cos(2.35) * 36.8, z: Math.sin(2.35) * 36.8 },
    ];
    spots.forEach((center, i) => {
      const [c1, c2] = palettes[i % palettes.length];
      const g = buildParagliderGeo(c1, c2);
      this.disposables.push(g);

      const mesh = new THREE.Mesh(g, gliderMat);
      mesh.scale.setScalar(1.45);
      const group = new THREE.Group();
      group.add(mesh);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = 3.5;

      this.object.add(group, shadow);

      const localGround = Math.max(WORLD.SEA_LEVEL, heightAt(center.x, center.z));
      this.gliders.push({
        group,
        shadow,
        center,
        rx: 2.5 + (i % 2) * 0.65,
        rz: 1.95 + ((i + 1) % 2) * 0.55,
        baseY: localGround + 2.6 + (i % 3) * 0.55,
        ampY: 0.55,
        speed: (i % 2 === 0 ? 1 : -1) * (0.32 + (i % 3) * 0.04),
        phase: i * 1.05,
      });
    });
  }

  private buildBannerPlanesAndHelis() {
    // 1. 3 Banner-Towing Coastal Biplanes (tinyrj_fly.js lines 201-263)
    const planeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48 });
    const propGeo = part(box(0.015, 0.22, 0.028), '#1B1D22');
    const bannerSegGeo = box(0.11, 0.14, 0.012);
    const shadowGeo = new THREE.CircleGeometry(0.36, 12);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
    });
    this.disposables.push(planeMat, propGeo, bannerSegGeo, shadowGeo, shadowMat);

    const planeSpecs = [
      { body: '#F2C12E', accent: '#D01C24', bannerCols: ['#FFFFFF', '#E63946', '#FFFFFF', '#F4A261', '#FFFFFF'], r: 35.8, y: 6.4, speed: 0.085, phase: 0.1 },
      { body: '#D01C24', accent: '#F4F1EA', bannerCols: ['#FFE66D', '#1D3557', '#FFE66D', '#E63946', '#FFE66D'], r: 32.5, y: 8.8, speed: -0.078, phase: 2.2 },
      { body: '#2A9D8F', accent: '#E9C46A', bannerCols: ['#F8F9FA', '#2A9D8F', '#F8F9FA', '#E76F51', '#F8F9FA'], r: 27.5, y: 12.2, speed: 0.092, phase: 4.3 },
    ];

    planeSpecs.forEach((ps) => {
      const pGeo = buildBannerPlaneGeo(ps.body, ps.accent);
      this.disposables.push(pGeo);
      const group = new THREE.Group();
      const bodyMesh = new THREE.Mesh(pGeo, planeMat);
      bodyMesh.scale.setScalar(1.55);
      bodyMesh.castShadow = true;
      group.add(bodyMesh);

      const propeller = new THREE.Mesh(propGeo, planeMat);
      propeller.position.set(0.45, 0, 0);
      group.add(propeller);

      // Towed fluttering banner behind tail (-X)
      const bannerSegs: THREE.Mesh[] = [];
      ps.bannerCols.forEach((col, sIdx) => {
        const segMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
        this.disposables.push(segMat);
        const seg = new THREE.Mesh(bannerSegGeo, segMat);
        seg.position.set(-0.56 - sIdx * 0.115, 0, 0);
        group.add(seg);
        bannerSegs.push(seg);
      });

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = 3.5;
      this.object.add(group, shadow);

      this.bannerPlanes.push({
        group,
        propeller,
        bannerSegs,
        shadow,
        radius: ps.r,
        baseY: ps.y,
        speed: ps.speed,
        phase: ps.phase,
      });
    });

    // 2. 3 Sightseeing Helicopters with fast-spinning main & tail rotors
    const mainRotorGeo = merge([
      part(box(0.76, 0.012, 0.036), '#1B1D22'),
      part(box(0.036, 0.012, 0.76), '#1B1D22'),
      part(cyl(0.03, 0.03, 0.02, 8), '#D89A2B'),
    ]);
    const tailRotorGeo = part(box(0.012, 0.16, 0.022), '#1B1D22');
    this.disposables.push(mainRotorGeo, tailRotorGeo);

    const heliSpecs = [
      { center: besidePath(0.125, 2.4), rx: 3.4, rz: 2.6, yOff: 3.8, speed: 0.28, phase: 0.4, c1: '#E63946', c2: '#F8F9FA' },
      { center: besidePath(0.465, -2.2), rx: 3.1, rz: 2.5, yOff: 4.2, speed: -0.26, phase: 1.9, c1: '#2868B8', c2: '#FFD166' },
      { center: besidePath(0.815, 2.0), rx: 2.9, rz: 2.3, yOff: 4.0, speed: 0.30, phase: 3.8, c1: '#F4A261', c2: '#1D3557' },
    ];

    heliSpecs.forEach((hs) => {
      const hGeo = buildHelicopterBodyGeo(hs.c1, hs.c2);
      this.disposables.push(hGeo);
      const group = new THREE.Group();
      const body = new THREE.Mesh(hGeo, planeMat);
      body.castShadow = true;
      group.add(body);

      const mainRotor = new THREE.Mesh(mainRotorGeo, planeMat);
      mainRotor.position.set(0.04, 0.13, 0);
      group.add(mainRotor);

      const tailRotor = new THREE.Mesh(tailRotorGeo, planeMat);
      tailRotor.position.set(-0.40, 0.05, 0.025);
      group.add(tailRotor);

      group.scale.setScalar(1.38);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = 3.5;
      this.object.add(group, shadow);

      const gy = Math.max(WORLD.SEA_LEVEL, heightAt(hs.center.x, hs.center.z));
      this.helis.push({
        group,
        mainRotor,
        tailRotor,
        shadow,
        center: hs.center,
        rx: hs.rx,
        rz: hs.rz,
        baseY: gy + hs.yOff,
        speed: hs.speed,
        phase: hs.phase,
      });
    });
  }

  private buildHotAirBalloons() {
    // 6 Colorful Painted Hot-Air Balloons with flickering warm burner glow across the biomes
    const balloonSpecs: { s: number; off: number; c1: string; c2: string; c3: string; lift: number }[] = [
      { s: 0.052, off: -2.6, c1: '#E63946', c2: '#FFD166', c3: '#1D3557', lift: 4.2 }, // Savanna Serengeti balloon
      { s: 0.225, off: -2.4, c1: '#F4A261', c2: '#2A9D8F', c3: '#E9C46A', lift: 4.5 }, // Sahara desert balloon
      { s: 0.312, off: 2.2, c1: '#2EC4B6', c2: '#FF9F1C', c3: '#FFFFFF', lift: 4.4 },  // Silk Road Cappadocia/Samarkand balloon
      { s: 0.392, off: 2.4, c1: '#D62828', c2: '#FCBF49', c3: '#EAE2B7', lift: 4.6 },  // Orient lantern-festival balloon
      { s: 0.618, off: 2.5, c1: '#9B5DE5', c2: '#FEE440', c3: '#F15BB5', lift: 4.3 },  // Outback red-centre balloon
      { s: 0.865, off: 2.2, c1: '#00BBF9', c2: '#00F5D4', c3: '#FEE440', lift: 4.5 },  // Andes highland balloon
    ];

    const bMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
    const glowGeo = new THREE.SphereGeometry(0.055, 8, 6);
    const shadowGeo = new THREE.CircleGeometry(0.32, 12);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.disposables.push(bMat, glowGeo, shadowGeo, shadowMat);

    balloonSpecs.forEach((bs, idx) => {
      const center = besidePath(bs.s, bs.off);
      const gy = Math.max(WORLD.SEA_LEVEL, heightAt(center.x, center.z));
      const bGeo = buildHotAirBalloonGeo(bs.c1, bs.c2, bs.c3);
      const glowMat = new THREE.MeshBasicMaterial({ color: '#FF9F1C', toneMapped: false });
      this.disposables.push(bGeo, glowMat);

      const group = new THREE.Group();
      const envMesh = new THREE.Mesh(bGeo, bMat);
      envMesh.castShadow = true;
      group.add(envMesh);

      const burnerGlow = new THREE.Mesh(glowGeo, glowMat);
      burnerGlow.position.set(0, 0.16, 0);
      group.add(burnerGlow);
      group.scale.setScalar(1.35);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = 3.5;
      this.object.add(group, shadow);

      this.balloons.push({
        group,
        burnerGlow,
        shadow,
        center,
        rx: 1.35 + (idx % 2) * 0.4,
        rz: 1.15 + ((idx + 1) % 2) * 0.35,
        baseY: gy + bs.lift,
        ampY: 0.42,
        speed: (idx % 2 === 0 ? 1 : -1) * 0.14,
        phase: idx * 1.4,
      });
    });
  }

  private buildPathRiders() {
    // 32 Animated Cyclists, Patinete Scooters, Safari Buggies & Hikers travelling along the spiral path (tinyrj_race.js)
    const riderMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    const shadowGeo = new THREE.CircleGeometry(0.14, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.disposables.push(riderMat, shadowGeo, shadowMat);

    const jerseys = ['#E0784D', '#2A9A96', '#E6B631', '#7A5FC0', '#E63946', '#1982C4', '#8AC926', '#FF9F1C'];
    const kinds: PathRiderKind[] = ['bike', 'patinete', 'bike', 'hiker', 'buggy', 'bike', 'patinete', 'hiker'];
    const totalRiders = 32;

    for (let i = 0; i < totalRiders; i++) {
      const kind = kinds[i % kinds.length];
      const jersey = jerseys[i % jerseys.length];
      const rGeo = buildPathRiderGeo(kind, jersey);
      this.disposables.push(rGeo);

      const mesh = new THREE.Mesh(rGeo, riderMat);
      mesh.castShadow = true;
      const scale = kind === 'buggy' ? 1.55 : kind === 'hiker' ? 1.65 : 1.75;
      mesh.scale.setScalar(scale);

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = 3.5;
      this.object.add(mesh, shadow);

      const dir = i % 2 === 0 ? 1 : -1;
      const baseSpeed =
        kind === 'buggy' ? 0.0048 : kind === 'bike' ? 0.0042 : kind === 'patinete' ? 0.0038 : 0.0019;

      this.pathRiders.push({
        mesh,
        shadow,
        s: 0.015 + (i / totalRiders) * 0.95,
        speed: dir * baseSpeed,
        laneOffset: dir * 0.28 + ((i % 3) - 1) * 0.06,
        phase: i * 1.7,
        kind,
      });
    }
  }

  private buildCableCars() {
    const spans: { s0: number; off0: number; s1: number; off1: number; sag: number }[] = [
      { s0: 0.110, off0: 2.85, s1: 0.142, off1: -3.65, sag: 0.45 },
      { s0: 0.355, off0: -3.2, s1: 0.398, off1: -3.5, sag: 0.38 },
      { s0: 0.516, off0: 2.3, s1: 0.558, off1: -3.3, sag: 0.42 },
      { s0: 0.704, off0: 2.35, s1: 0.782, off1: -3.1, sag: 0.46 },
      { s0: 0.852, off0: 2.15, s1: 0.924, off1: -2.1, sag: 0.40 },
    ];

    const pylonMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const cabinGeo = merge([
      part(cyl(0.01, 0.01, 0.18, 4), '#2B3038', mat([0, -0.09, 0])),
      part(box(0.22, 0.16, 0.15), '#E09F3E', mat([0, -0.22, 0])),
      part(box(0.23, 0.06, 0.16), '#D8F3DC', mat([0, -0.20, 0])),
      part(box(0.20, 0.03, 0.14), '#9E2A2B', mat([0, -0.13, 0])),
    ]);
    const ropeMat = new THREE.LineBasicMaterial({ color: '#1F242A', transparent: true, opacity: 0.78 });
    const shadowGeo = new THREE.CircleGeometry(0.16, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.disposables.push(pylonMat, cabinGeo, ropeMat, shadowGeo, shadowMat);

    for (const sp of spans) {
      const a = besidePath(sp.s0, sp.off0);
      const b = besidePath(sp.s1, sp.off1);
      const ya = heightAt(a.x, a.z);
      const yb = heightAt(b.x, b.z);

      const p0 = new THREE.Vector3(a.x, ya + 0.94, a.z);
      const p1 = new THREE.Vector3(b.x, yb + 0.94, b.z);

      const cabinA = new THREE.Mesh(cabinGeo, pylonMat);
      const cabinB = new THREE.Mesh(cabinGeo, pylonMat);
      const shadA = new THREE.Mesh(shadowGeo, shadowMat);
      const shadB = new THREE.Mesh(shadowGeo, shadowMat);
      this.object.add(cabinA, cabinB, shadA, shadB);

      const run: CableRun = {
        p0,
        p1,
        sag: sp.sag,
        runTime: 22,
        dwellTime: 5,
        cabins: [cabinA, cabinB],
        shadows: [shadA, shadB],
      };

      for (const side of [-1, 1]) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 24; k++) {
          pts.push(ropePos(run, side, k / 24, new THREE.Vector3()));
        }
        const lg = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(lg, ropeMat);
        this.object.add(line);
        this.disposables.push(lg);
      }

      this.cables.push(run);
    }
  }

  private buildPigeonFlocks() {
    const spots = [
      { s: 0.032, off: -1.8, tint: '#F4A261' },
      { s: 0.118, off: -1.8, tint: '#8D99AE' },
      { s: 0.212, off: -1.7, tint: '#F8F9FA' },
      { s: 0.302, off: -1.7, tint: '#9AA3AE' },
      { s: 0.375, off: -1.8, tint: '#F8F9FA' },
      { s: 0.455, off: 1.7, tint: '#2EC4B6' },
      { s: 0.535, off: 1.7, tint: '#EDF2F4' },
      { s: 0.618, off: -1.8, tint: '#E76F51' },
      { s: 0.705, off: -1.7, tint: '#6C757D' },
      { s: 0.788, off: 1.7, tint: '#E9ECEF' },
      { s: 0.868, off: -1.7, tint: '#495057' },
      { s: 0.945, off: -1.6, tint: '#FFFFFF' },
    ];

    const birdsPerFlock = 12;
    this.totalPigeons = spots.length * birdsPerFlock;

    const pGeo = merge([
      part(box(0.09, 0.045, 0.045), '#D8DEE6', mat([0, 0, 0])),
      part(box(0.05, 0.014, 0.16), '#FFFFFF', mat([0, 0.01, 0])),
    ]);
    const pMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
    this.pigeonMesh = new THREE.InstancedMesh(pGeo, pMat, this.totalPigeons);
    this.pigeonMesh.frustumCulled = false;

    const sGeo = new THREE.CircleGeometry(0.065, 6);
    sGeo.rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.pigeonShadowMesh = new THREE.InstancedMesh(sGeo, sMat, this.totalPigeons);
    this.pigeonShadowMesh.frustumCulled = false;

    this.disposables.push(pGeo, pMat, sGeo, sMat);
    this.object.add(this.pigeonMesh, this.pigeonShadowMesh);

    const tmpColor = new THREE.Color();
    spots.forEach((sp, idx) => {
      const p = besidePath(sp.s, sp.off);
      const gy = heightAt(p.x, p.z);
      const birds: PigeonBird[] = [];
      tmpColor.set(sp.tint);
      for (let i = 0; i < birdsPerFlock; i++) {
        const a = (i / birdsPerFlock) * Math.PI * 2;
        const r = 0.25 + (i % 4) * 0.16;
        this.pigeonMesh.setColorAt(idx * birdsPerFlock + i, tmpColor);
        birds.push({
          a,
          w: (idx % 2 === 0 ? 1 : -1) * (2.2 + (i % 3) * 0.3),
          rx: 0.75 + (i % 3) * 0.22,
          rz: 0.55 + ((i + 1) % 3) * 0.2,
          z: 0.02,
          vz: 0,
          flap: i * 0.9,
          ox: Math.cos(a) * r,
          oz: Math.sin(a) * r,
        });
      }
      this.pigeonFlocks.push({
        cx: p.x,
        cz: p.z,
        groundY: gy,
        spooked: 0,
        poked: false,
        birds,
      });
    });
    if (this.pigeonMesh.instanceColor) this.pigeonMesh.instanceColor.needsUpdate = true;
  }

  private buildThermalRaptors() {
    // High-altitude thermal-soaring vultures (urubus), frigatebirds (tesourões) & Andean condors (life.js lines 46-51)
    const rGeo = merge([
      part(box(0.14, 0.03, 0.045), '#1E2026', mat([0, 0, 0])),
      part(box(0.03, 0.03, 0.03), '#B8323A', mat([0.07, -0.01, 0])), // frigatebird throat / beak accent
      part(box(0.07, 0.014, 0.22), '#24262B', mat([0, 0.01, 0.11], [1, 1, 1], [0.12, 0.1, 0])),
      part(box(0.07, 0.014, 0.22), '#24262B', mat([0, 0.01, -0.11], [1, 1, 1], [-0.12, -0.1, 0])),
      part(box(0.05, 0.012, 0.08), '#C9C6BC', mat([-0.01, 0.02, 0.24])), // pale primary wingtips
      part(box(0.05, 0.012, 0.08), '#C9C6BC', mat([-0.01, 0.02, -0.24])),
    ]);
    const rMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const sGeo = new THREE.CircleGeometry(0.12, 8);
    sGeo.rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshBasicMaterial({
      color: '#0D131A',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.disposables.push(rGeo, rMat, sGeo, sMat);

    const thermalSpots = [
      besidePath(0.065, 2.2),  // Savanna vultures
      besidePath(0.145, 2.6),  // Mediterranean coastal frigatebirds
      besidePath(0.475, -2.0), // Amazon king vultures / harpy eagles
      besidePath(0.545, 2.4),  // Cape coastal albatrosses / frigatebirds
      besidePath(0.635, -2.2), // Outback wedge-tailed eagles
      besidePath(0.725, 2.0),  // Pacific bald eagles
      besidePath(0.885, -1.8), // Andes giant condors
      { x: Math.cos(-0.45) * 35.5, z: Math.sin(-0.45) * 35.5 },
    ];

    const birdsPerThermal = 3;
    const total = thermalSpots.length * birdsPerThermal;
    this.raptorMesh = new THREE.InstancedMesh(rGeo, rMat, total);
    this.raptorMesh.frustumCulled = false;
    this.raptorShadowMesh = new THREE.InstancedMesh(sGeo, sMat, total);
    this.raptorShadowMesh.frustumCulled = false;
    this.object.add(this.raptorMesh, this.raptorShadowMesh);

    thermalSpots.forEach((sp, idx) => {
      const gy = Math.max(WORLD.SEA_LEVEL, heightAt(sp.x, sp.z));
      for (let b = 0; b < birdsPerThermal; b++) {
        this.raptors.push({
          cx: sp.x,
          cz: sp.z,
          baseY: gy + 3.4 + b * 0.45,
          rx: 1.85 + b * 0.35,
          rz: 1.55 + b * 0.3,
          speed: (idx % 2 === 0 ? 1 : -1) * (0.42 - b * 0.04),
          phase: idx * 1.1 + (b * Math.PI * 2) / birdsPerThermal,
        });
      }
    });
  }

  private buildBeachSwimmers() {
    // 36 Animated miniature beach swimmers & coastal strollers along the beaches
    const swGeo = merge([
      part(box(0.042, 0.055, 0.042), '#E0784D', mat([0, 0.03, 0])), // swimwear torso
      part(new THREE.SphereGeometry(0.025, 6, 5), '#C98B5E', mat([0, 0.075, 0])), // head
      part(box(0.02, 0.018, 0.085), '#C98B5E', mat([0, 0.045, 0])), // outstretched swimming/waving arms
    ]);
    const swMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    this.disposables.push(swGeo, swMat);

    const beachArcs = [
      { a0: -0.05, a1: 0.42 },
      { a0: -0.82, a1: -0.25 },
      { a0: -1.35, a1: -0.95 },
      { a0: 2.15, a1: 2.55 },
    ];
    const count = 36;
    this.swimmerMesh = new THREE.InstancedMesh(swGeo, swMat, count);
    this.swimmerMesh.frustumCulled = false;
    this.object.add(this.swimmerMesh);

    const colors = ['#E0784D', '#2EC4B6', '#FFCA3A', '#EF476F', '#118AB2', '#8AC926'];
    const tmpCol = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const arc = beachArcs[i % beachArcs.length];
      const u = ((i * 0.37) % 1 + 1) % 1;
      const angle = arc.a0 + (arc.a1 - arc.a0) * u;
      const isWater = i % 3 !== 0;
      const r = isWater ? 35.1 + (i % 4) * 0.25 : 33.9 + (i % 3) * 0.22;
      const x0 = Math.cos(angle) * r;
      const z0 = Math.sin(angle) * r;
      const y0 = isWater ? WORLD.SEA_LEVEL - 0.02 : Math.max(WORLD.SEA_LEVEL + 0.04, heightAt(x0, z0));
      tmpCol.set(colors[i % colors.length]);
      this.swimmerMesh.setColorAt(i, tmpCol);
      this.swimmers.push({
        x0,
        z0,
        y0,
        angle,
        phase: i * 1.37,
        isWater,
      });
    }
    if (this.swimmerMesh.instanceColor) this.swimmerMesh.instanceColor.needsUpdate = true;
  }

  private buildFountains() {
    const fountainSpots = [
      { s: 0.049, off: -4.2, h: 1.25, basin: false },
      { s: 0.125, off: -2.0, h: 1.40, basin: true },
      { s: 0.214, off: -2.1, h: 1.25, basin: true },
      { s: 0.304, off: -2.0, h: 1.35, basin: true },
      { s: 0.392, off: -4.4, h: 1.50, basin: false },
      { s: 0.465, off: -3.1, h: 1.60, basin: false },
      { s: 0.552, off: 3.3, h: 1.40, basin: false },
      { s: 0.612, off: 3.3, h: 1.15, basin: false },
      { s: 0.710, off: -2.8, h: 1.85, basin: false },
      { s: 0.790, off: 3.3, h: 1.35, basin: false },
    ];

    const basinGeo = merge([
      part(cyl(0.42, 0.46, 0.12, 12), '#D8D2C5', mat([0, 0.06, 0])),
      part(cyl(0.36, 0.36, 0.09, 12), '#48A9B8', mat([0, 0.09, 0])),
      part(cyl(0.06, 0.10, 0.28, 8), '#E5DFD3', mat([0, 0.18, 0])),
    ]);
    const basinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    this.disposables.push(basinGeo, basinMat);

    fountainSpots.forEach((fs, idx) => {
      const p = besidePath(fs.s, fs.off);
      const y = heightAt(p.x, p.z);
      if (fs.basin) {
        const basin = new THREE.Mesh(basinGeo, basinMat);
        basin.position.set(p.x, y, p.z);
        basin.castShadow = true;
        basin.receiveShadow = true;
        this.object.add(basin);
      }

      this.jets.push({
        x: p.x,
        y: y + (fs.basin ? 0.28 : 0.12),
        z: p.z,
        height: fs.h,
        driftX: 0.22,
        driftZ: 0.16,
        seed: idx * 2.1,
      });
    });

    const totalDrops = this.jets.length * this.dropsPerJet;
    this.fountainGeo = new THREE.BufferGeometry();
    this.fountainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(totalDrops * 3), 3));
    this.fountainMat = new THREE.PointsMaterial({
      color: '#F0FAFF',
      size: 0.095,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.fountainPoints = new THREE.Points(this.fountainGeo, this.fountainMat);
    this.fountainPoints.frustumCulled = false;
    this.fountainPoints.renderOrder = 4.5;
    this.object.add(this.fountainPoints);
    this.disposables.push(this.fountainGeo, this.fountainMat);
  }

  /**
   * Interactive poke: tapping/clicking on the world scatters nearby pigeon flocks!
   */
  public poke(worldX: number, worldZ: number): boolean {
    let hit = false;
    for (const f of this.pigeonFlocks) {
      if (Math.hypot(worldX - f.cx, worldZ - f.cz) < 4.5) {
        f.poked = true;
        f.spooked = 7.0;
        for (const b of f.birds) {
          if (b.z < 0.2) b.vz = 1.6 + Math.random() * 0.9;
        }
        hit = true;
      }
    }
    return hit;
  }

  update(dt: number, time: number) {
    const stepDt = Math.min(dt, 0.1);
    const uT8 = Math.floor(time * 8) % 4096;
    const stepT8 = Math.floor(time * 8) / 8;

    // 1. Update vessels, speedboats, jet-skis & Kelvin wakes
    for (const v of this.vessels) {
      let a: number;
      let dir: number;
      let turnRate = 0;
      if (v.arcSpan) {
        const phase = time * v.speed + v.seed;
        a = v.angle0 + Math.sin(phase) * v.arcSpan;
        dir = Math.cos(phase) * v.speed >= 0 ? 1 : -1;
        turnRate = -Math.sin(phase) * (v.leanFactor ?? 0.08);
      } else {
        a = v.angle0 + time * v.speed;
        dir = v.speed >= 0 ? 1 : -1;
      }
      const x = Math.cos(a) * v.radius;
      const z = Math.sin(a) * v.radius;
      const bob = Math.sin(time * 1.9 + v.bobPhase) * 0.018;
      const roll = Math.cos(time * 1.5 + v.bobPhase) * 0.032 + turnRate;
      v.mesh.position.set(x, WORLD.SEA_LEVEL + bob, z);

      const tx = -Math.sin(a) * dir;
      const tz = Math.cos(a) * dir;
      v.mesh.rotation.set(roll, Math.atan2(-tz, tx), 0);

      if (v.wakeMat) {
        v.wakeMat.uniforms.uT.value = uT8;
      }
    }

    // 2. Update inland pond canoes, sampans & kayaks
    for (const pc of this.pondCrafts) {
      const a = time * pc.speed + pc.phase;
      const x = pc.cx + Math.cos(a) * pc.rx;
      const z = pc.cz + Math.sin(a) * pc.rz;
      const dx = -Math.sin(a) * pc.rx * pc.speed;
      const dz = Math.cos(a) * pc.rz * pc.speed;
      const bob = Math.sin(stepT8 * 3.2 + pc.phase) * 0.008;
      pc.mesh.position.set(x, pc.waterY + bob, z);
      pc.mesh.rotation.set(0, Math.atan2(-dz, dx), Math.sin(stepT8 * 4.0 + pc.phase) * 0.04);
    }

    // 3. Update mountain-to-beach paragliders & ground/water shadows
    for (const g of this.gliders) {
      const a = time * g.speed + g.phase;
      const x = g.center.x + Math.cos(a) * g.rx;
      const z = g.center.z + Math.sin(a) * g.rz;
      const y = g.baseY + Math.sin(a * 2.0 + g.phase) * g.ampY;
      const dx = -Math.sin(a) * g.rx * g.speed;
      const dz = Math.cos(a) * g.rz * g.speed;
      const yaw = Math.atan2(-dz, dx);
      const bank = (g.speed > 0 ? -1 : 1) * 0.28;

      g.group.position.set(x, y, z);
      g.group.rotation.set(0, yaw, bank);

      const groundY = Math.max(WORLD.SEA_LEVEL + 0.02, heightAt(x, z) + 0.02);
      const hAbove = Math.max(0.2, y - groundY);
      g.shadow.position.set(x - hAbove * 0.35, groundY, z - hAbove * 0.28);
      const sScale = Math.max(0.5, 1.15 - hAbove * 0.06);
      g.shadow.scale.setScalar(sScale);
    }

    // 4. Update Banner-Towing Biplanes & Sightseeing Helicopters (fly.js)
    for (const bp of this.bannerPlanes) {
      const a = time * bp.speed + bp.phase;
      const dir = bp.speed >= 0 ? 1 : -1;
      const x = Math.cos(a) * bp.radius;
      const z = Math.sin(a) * bp.radius;
      const y = bp.baseY + Math.sin(a * 3.0 + bp.phase) * 0.35;
      const tx = -Math.sin(a) * dir;
      const tz = Math.cos(a) * dir;
      bp.group.position.set(x, y, z);
      bp.group.rotation.set(dir * -0.16, Math.atan2(-tz, tx), Math.sin(time * 2.2 + bp.phase) * 0.03);
      bp.propeller.rotation.x += stepDt * 38;
      bp.bannerSegs.forEach((seg, sIdx) => {
        seg.position.z = Math.sin(stepT8 * 11 - sIdx * 0.95) * (0.022 + sIdx * 0.008);
        seg.rotation.y = Math.cos(stepT8 * 11 - sIdx * 0.95) * 0.16;
      });
      const gy = Math.max(WORLD.SEA_LEVEL + 0.02, heightAt(x, z) + 0.02);
      const h = Math.max(0.2, y - gy);
      bp.shadow.position.set(x - h * 0.32, gy, z - h * 0.26);
    }

    for (const h of this.helis) {
      const a = time * h.speed + h.phase;
      const x = h.center.x + Math.cos(a) * h.rx;
      const z = h.center.z + Math.sin(a) * h.rz;
      const y = h.baseY + Math.sin(time * 1.8 + h.phase) * 0.22;
      const dx = -Math.sin(a) * h.rx * h.speed;
      const dz = Math.cos(a) * h.rz * h.speed;
      h.group.position.set(x, y, z);
      h.group.rotation.set(0, Math.atan2(-dz, dx), -0.14); // forward nose-down helicopter cruise pitch
      h.mainRotor.rotation.y += stepDt * 32;
      h.tailRotor.rotation.z += stepDt * 36;
      const gy = Math.max(WORLD.SEA_LEVEL + 0.02, heightAt(x, z) + 0.02);
      const hAbove = Math.max(0.2, y - gy);
      h.shadow.position.set(x - hAbove * 0.32, gy, z - hAbove * 0.26);
    }

    // 5. Update Painted Hot-Air Balloons with flickering burner glow
    for (const b of this.balloons) {
      const a = time * b.speed + b.phase;
      const x = b.center.x + Math.cos(a) * b.rx;
      const z = b.center.z + Math.sin(a) * b.rz;
      const y = b.baseY + Math.sin(time * 0.9 + b.phase) * b.ampY;
      b.group.position.set(x, y, z);
      b.group.rotation.y = time * 0.15 + b.phase;
      const burn = Math.sin(time * 2.3 + b.phase * 3.1) > 0.35;
      b.burnerGlow.visible = burn;
      if (burn) {
        b.burnerGlow.scale.setScalar(0.85 + 0.35 * Math.sin(time * 18 + b.phase));
      }
      const gy = Math.max(WORLD.SEA_LEVEL + 0.02, heightAt(x, z) + 0.02);
      const hAbove = Math.max(0.2, y - gy);
      b.shadow.position.set(x - hAbove * 0.30, gy, z - hAbove * 0.24);
    }

    // 6. Update Spiral-Path Cyclists, Patinetes, Buggies & Hikers (race.js)
    for (const pr of this.pathRiders) {
      pr.s += pr.speed * stepDt;
      if (pr.s > 0.985) pr.s = 0.012;
      if (pr.s < 0.012) pr.s = 0.985;

      const pos = besidePath(pr.s, pr.laneOffset);
      const tg = tangentAt(pr.s);
      const dir = pr.speed >= 0 ? 1 : -1;
      const yBase = pathHeight(pr.s) + pr.laneOffset * 0.04 + 0.06;
      const strideBob =
        pr.kind === 'hiker'
          ? Math.abs(Math.sin(stepT8 * 7 + pr.phase)) * 0.032
          : Math.sin(stepT8 * 10 + pr.phase) * 0.012;

      pr.mesh.position.set(pos.x, yBase + strideBob, pos.z);
      const yaw = Math.atan2(-tg.z * dir, tg.x * dir);
      const roll = pr.kind === 'bike' || pr.kind === 'patinete' ? Math.sin(stepT8 * 6 + pr.phase) * 0.08 : 0;
      pr.mesh.rotation.set(roll, yaw, 0);

      pr.shadow.position.set(pos.x, yBase + 0.01, pos.z);
    }

    // 7. Update sagging catenary cable cars
    const tmpPos = new THREE.Vector3();
    for (const c of this.cables) {
      const t = cabinT(c.runTime, c.dwellTime, time);
      const states: [number, number, THREE.Mesh, THREE.Mesh][] = [
        [-1, t, c.cabins[0], c.shadows[0]],
        [1, 1 - t, c.cabins[1], c.shadows[1]],
      ];
      for (const [side, at, cab, shad] of states) {
        ropePos(c, side, at, tmpPos);
        cab.position.copy(tmpPos);
        cab.rotation.z = Math.sin(time * 2.4 + side) * 0.04;
        const gy = Math.max(WORLD.SEA_LEVEL + 0.02, heightAt(tmpPos.x, tmpPos.z) + 0.02);
        const h = Math.max(0.1, tmpPos.y - gy);
        shad.position.set(tmpPos.x - h * 0.32, gy, tmpPos.z - h * 0.25);
      }
    }

    // 8. Update interactive pigeon flocks
    const dummy = new THREE.Object3D();
    const sDummy = new THREE.Object3D();
    let pIdx = 0;
    for (let fIdx = 0; fIdx < this.pigeonFlocks.length; fIdx++) {
      const f = this.pigeonFlocks[fIdx];
      if (f.spooked <= 0 && ((time + fIdx * 3.7) % 19) < 0.08) {
        f.spooked = 5.5;
        for (const b of f.birds) {
          if (b.z < 0.2) b.vz = 1.4 + Math.random() * 0.7;
        }
      }
      f.spooked = Math.max(0, f.spooked - stepDt);
      f.poked = false;

      for (const b of f.birds) {
        if (pIdx >= this.totalPigeons) break;
        if (f.spooked > 0 || b.z > 0.05) {
          b.a += b.w * stepDt;
          b.flap += stepDt * (f.spooked > 0 ? 12 : 8);
          const targetZ = f.spooked > 0 ? 1.1 + 0.35 * Math.sin(b.a * 1.5) : 0.02;
          b.vz += (targetZ - b.z) * 3.2 * stepDt - b.vz * 2.2 * stepDt;
          b.z = Math.max(0.02, b.z + b.vz * stepDt);

          const airMix = Math.min(1, b.z / 0.6);
          const bx = f.cx + (1 - airMix) * b.ox + airMix * Math.cos(b.a) * b.rx;
          const bz = f.cz + (1 - airMix) * b.oz + airMix * Math.sin(b.a) * b.rz;
          const by = f.groundY + b.z;

          dummy.position.set(bx, by, bz);
          dummy.rotation.set(0, -b.a, Math.sin(b.flap) * 0.25);
          dummy.scale.set(1, 1 + Math.sin(b.flap) * 0.35, 1);
          dummy.updateMatrix();
          this.pigeonMesh.setMatrixAt(pIdx, dummy.matrix);

          sDummy.position.set(bx - b.z * 0.3, f.groundY + 0.02, bz - b.z * 0.25);
          sDummy.scale.setScalar(Math.max(0.4, 1 - b.z * 0.25));
          sDummy.updateMatrix();
          this.pigeonShadowMesh.setMatrixAt(pIdx, sDummy.matrix);
        } else {
          b.flap += stepDt * 3;
          const peck = Math.max(0, Math.sin(time * 5 + b.flap)) * 0.2;
          dummy.position.set(f.cx + b.ox, f.groundY + 0.03, f.cz + b.oz);
          dummy.rotation.set(peck, b.a, 0);
          dummy.scale.setScalar(0.88);
          dummy.updateMatrix();
          this.pigeonMesh.setMatrixAt(pIdx, dummy.matrix);

          sDummy.position.set(f.cx + b.ox, f.groundY + 0.015, f.cz + b.oz);
          sDummy.scale.setScalar(0.7);
          sDummy.updateMatrix();
          this.pigeonShadowMesh.setMatrixAt(pIdx, sDummy.matrix);
        }
        pIdx++;
      }
    }
    this.pigeonMesh.instanceMatrix.needsUpdate = true;
    this.pigeonShadowMesh.instanceMatrix.needsUpdate = true;

    // 9. Update High-Altitude Thermal Raptors (vultures, frigatebirds, condors)
    this.raptors.forEach((r, idx) => {
      const a = time * r.speed + r.phase;
      const x = r.cx + Math.cos(a) * r.rx;
      const z = r.cz + Math.sin(a) * r.rz;
      const y = r.baseY + Math.sin(a * 1.5 + r.phase) * 0.28;
      const dx = -Math.sin(a) * r.rx * r.speed;
      const dz = Math.cos(a) * r.rz * r.speed;
      const bank = (r.speed > 0 ? -1 : 1) * 0.22;
      const beat = Math.sin(time * 4.5 + r.phase * 3) > 0.78 ? Math.sin(time * 16) * 0.25 : 0;

      dummy.position.set(x, y, z);
      dummy.rotation.set(bank, Math.atan2(-dz, dx), beat);
      dummy.scale.setScalar(1.35);
      dummy.updateMatrix();
      this.raptorMesh.setMatrixAt(idx, dummy.matrix);

      const gy = Math.max(WORLD.SEA_LEVEL + 0.02, heightAt(x, z) + 0.02);
      const hAbove = Math.max(0.2, y - gy);
      sDummy.position.set(x - hAbove * 0.32, gy, z - hAbove * 0.26);
      sDummy.scale.setScalar(0.95);
      sDummy.updateMatrix();
      this.raptorShadowMesh.setMatrixAt(idx, sDummy.matrix);
    });
    this.raptorMesh.instanceMatrix.needsUpdate = true;
    this.raptorShadowMesh.instanceMatrix.needsUpdate = true;

    // 10. Update Beach Swimmers & Coastal Strollers
    this.swimmers.forEach((sw, idx) => {
      if (sw.isWater) {
        const bob = Math.sin(stepT8 * 3.5 + sw.phase) * 0.025;
        const driftX = Math.cos(stepT8 * 1.4 + sw.phase) * 0.08;
        const driftZ = Math.sin(stepT8 * 1.4 + sw.phase) * 0.08;
        dummy.position.set(sw.x0 + driftX, sw.y0 + bob, sw.z0 + driftZ);
        dummy.rotation.set(0, sw.angle + Math.sin(stepT8 * 2 + sw.phase) * 0.4, 0);
        dummy.scale.setScalar(1.3);
      } else {
        const walk = Math.sin(stepT8 * 1.2 + sw.phase) * 0.35;
        const tx = -Math.sin(sw.angle) * walk;
        const tz = Math.cos(sw.angle) * walk;
        const x = sw.x0 + tx;
        const z = sw.z0 + tz;
        const y = Math.max(WORLD.SEA_LEVEL + 0.04, heightAt(x, z)) + Math.abs(Math.sin(stepT8 * 6 + sw.phase)) * 0.02;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, sw.angle + ( Math.cos(stepT8 * 1.2 + sw.phase) >= 0 ? Math.PI / 2 : -Math.PI / 2 ), 0);
        dummy.scale.setScalar(1.35);
      }
      dummy.updateMatrix();
      this.swimmerMesh.setMatrixAt(idx, dummy.matrix);
    });
    this.swimmerMesh.instanceMatrix.needsUpdate = true;

    // 11. Update parabolic water fountains (life.js lines 605–627)
    const fPos = this.fountainGeo.getAttribute('position') as THREE.BufferAttribute;
    let dIdx = 0;
    for (const j of this.jets) {
      const pulse = 0.86 + 0.14 * Math.sin(time * 2.1 + j.seed);
      const h = j.height * pulse;
      for (let i = 0; i < this.dropsPerJet; i++) {
        const s = ((time * 1.15 + i / this.dropsPerJet + j.seed * 0.17) % 1 + 1) % 1;
        const spread = ((i % 7) - 3) * 0.035;
        const x = j.x + (j.driftX + spread) * s;
        const z = j.z + (j.driftZ - spread * 0.8) * s;
        const y = j.y + 4 * h * s * (1 - s);
        fPos.setXYZ(dIdx, x, y, z);
        dIdx++;
      }
    }
    fPos.needsUpdate = true;
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}

/**
 * dioramaShaders.ts — Unified MeshStandardMaterial + onBeforeCompile shader suite
 * for the CrossWorld 3D Miniature Diorama.
 *
 * All diorama surfaces (terrain, curved road/promenade ribbon, buildings, landmarks,
 * flora, vehicles) inherit Three.js PBR lighting, real-time PCFSoftShadowMap cast
 * shadows, RoomEnvironment IBL reflections, atmospheric fog, and ACES Filmic tone
 * mapping — while rendering with crisp stylized cel-shading, cool-slate shadow tints,
 * animated rooftop/paddy water, glowing window/lantern emissives, and 1px #0f1013
 * illustrator ink outlines.
 */
import * as THREE from 'three';
import { BIOME_COUNT } from './biomes';
import { WORLD } from './terrain';

export interface DioramaSharedUniforms {
  uTime: { value: number };
  uLocks: { value: number[] };
  uSunDir: { value: THREE.Vector3 };
  uZoom: { value: number };
  uEmissiveBoost?: { value: number };
}

/**
 * Terrain material: biome blending, warm coastal beaches (only in beach biomes),
 * mossy coastal bluffs in Orient/Silk Road, heritage town courtyard plazas,
 * flooded Orient rice paddies, triplanar cliff strata, cloud-shadow gobo, and
 * full real-time directional cast shadows.
 */
export function createDioramaTerrainMaterial(
  shared: DioramaSharedUniforms,
  sandTex: THREE.Texture | null = null,
  plazaTex: THREE.Texture | null = null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });

  mat.userData.uniforms = {
    uSandTex: { value: sandTex },
    uHasSand: { value: sandTex ? 1.0 : 0.0 },
    uPlazaTex: { value: plazaTex },
    uHasPlaza: { value: plazaTex ? 1.0 : 0.0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uLocks = shared.uLocks;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uZoom = shared.uZoom;
    shader.uniforms.uSandTex = mat.userData.uniforms.uSandTex;
    shader.uniforms.uHasSand = mat.userData.uniforms.uHasSand;
    shader.uniforms.uPlazaTex = mat.userData.uniforms.uPlazaTex;
    shader.uniforms.uHasPlaza = mat.userData.uniforms.uHasPlaza;

    shader.vertexShader =
      `attribute vec3 aBio;
       attribute vec3 aPathInfo;
       uniform float uLocks[${BIOME_COUNT}];
       varying vec3 vBio;
       varying vec3 vPathInfo;
       varying float vLock;
       varying vec3 vDWorldPos;
       varying vec3 vDWorldNorm;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vBio = aBio;
         vPathInfo = aPathInfo;
         vLock = mix(uLocks[int(aBio.x + 0.5)], uLocks[int(aBio.y + 0.5)], aBio.z);
         vec4 cwWp = modelMatrix * vec4(transformed, 1.0);
         vDWorldPos = cwWp.xyz;
         vDWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader =
      `uniform float uTime;
       uniform vec3 uSunDir;
       uniform float uZoom;
       uniform sampler2D uSandTex;
       uniform float uHasSand;
       uniform sampler2D uPlazaTex;
       uniform float uHasPlaza;
       varying vec3 vBio;
       varying vec3 vPathInfo;
       varying float vLock;
       varying vec3 vDWorldPos;
       varying vec3 vDWorldNorm;

       vec3 cwToLin(vec3 srgb) {
         return pow(max(srgb, vec3(0.0)), vec3(2.2));
       }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             vec3 n = normalize(vDWorldNorm);
             float r = length(vDWorldPos.xz);
             float h = vDWorldPos.y;
             float bioId = floor(vBio.x + 0.5);
             float pathDist = vPathInfo.x;
             float pathS = vPathInfo.y;
             float signedD = vPathInfo.z;

             // 1. Golden Beach Sand ONLY on warm beach coasts (Savanna 0, Med 1, Sahara 2, Cape 6, Outback 7)
             bool isSandyCoastBiome = (bioId < 2.6 || abs(bioId - 6.0) < 0.6 || abs(bioId - 7.0) < 0.6);
             bool isOuterBay = (pathS >= 0.002 && pathS <= 0.225 && signedD > 1.48 && pathDist > 1.48 && r > 32.0);
             if ((isSandyCoastBiome && h < ${(WORLD.SEA_LEVEL + 0.62).toFixed(2)} && r > 32.5 && pathDist > 1.05) || isOuterBay) {
               float beachMask = isOuterBay
                 ? smoothstep(1.48, 1.85, signedD)
                 : (1.0 - smoothstep(${(WORLD.SEA_LEVEL + 0.24).toFixed(2)}, ${(WORLD.SEA_LEVEL + 0.62).toFixed(2)}, h));
               vec3 sandCol = cwToLin(vec3(0.90, 0.74, 0.45));
               if (uHasSand > 0.5) {
                 vec3 st = texture2D(uSandTex, vDWorldPos.xz * 0.24).rgb;
                 sandCol = mix(sandCol, st * vec3(1.02, 0.92, 0.74), 0.48);
               }
               // Subtle swept tractor-groomed sand grooves on outer beaches
               float trackCoord = (vDWorldPos.x * 0.78 + vDWorldPos.z * 0.62) * 0.48 + sin(r * 0.35) * 0.35;
               float trackMod = abs(fract(trackCoord) - 0.5);
               float raked = 1.0 - smoothstep(0.025, 0.075, abs(trackMod - 0.09));
               sandCol = mix(sandCol, cwToLin(vec3(0.75, 0.58, 0.33)), raked * 0.36);
               float wet = 1.0 - smoothstep(${(WORLD.SEA_LEVEL - 0.02).toFixed(2)}, ${(WORLD.SEA_LEVEL + 0.16).toFixed(2)}, h);
               sandCol = mix(sandCol, cwToLin(vec3(0.64, 0.52, 0.34)), wet * 0.55);
               diffuseColor.rgb = mix(diffuseColor.rgb, sandCol, beachMask * 0.95);
             }

             // 2. Heritage Village Courtyard Plazas around town pockets
             if (pathDist > 1.28 && pathDist < 3.85 && h > ${(WORLD.SEA_LEVEL + 0.28).toFixed(2)} && n.y > 0.86) {
               float bFrac = fract(pathS * 12.0);
               float townCore = smoothstep(0.18, 0.34, bFrac) * (1.0 - smoothstep(0.66, 0.82, bFrac));
               float sideAllow = (pathS < 0.31 && signedD > 0.0) ? 0.0 : 1.0;
               float radialFade = (1.0 - smoothstep(2.6, 3.7, pathDist)) * smoothstep(1.28, 1.48, pathDist);
               float plazaMask = townCore * sideAllow * radialFade;
               if (plazaMask > 0.01) {
                 vec3 plazaCol = (bioId == 1.0 || bioId == 6.0 || bioId == 8.0)
                   ? cwToLin(vec3(0.86, 0.76, 0.66))
                   : (bioId == 2.0 || bioId == 3.0 || bioId == 7.0)
                   ? cwToLin(vec3(0.84, 0.72, 0.54))
                   : cwToLin(vec3(0.76, 0.74, 0.70));
                 if (uHasPlaza > 0.5) {
                   vec3 pt = texture2D(uPlazaTex, vDWorldPos.xz * 0.32).rgb;
                   plazaCol = mix(plazaCol, pt, 0.42);
                 } else {
                   vec2 pGrid = abs(fract(vDWorldPos.xz * 2.6) - 0.5);
                   float stoneJoint = 1.0 - smoothstep(0.03, 0.08, min(pGrid.x, pGrid.y));
                   plazaCol *= (1.0 - stoneJoint * 0.14);
                 }
                 diffuseColor.rgb = mix(diffuseColor.rgb, plazaCol, plazaMask * 0.65);
               }
             }

             // 3. Orient Flooded Rice Terraces (Biome 4)
             if (abs(bioId - 4.0) < 0.6 && n.y > 0.96 && pathDist > 1.15 && h > ${(WORLD.SEA_LEVEL + 0.45).toFixed(2)}) {
               float ripple = sin(vDWorldPos.x * 4.5 + vDWorldPos.z * 3.8 + uTime * 1.8) * 0.5 + 0.5;
               diffuseColor.rgb = mix(diffuseColor.rgb, cwToLin(vec3(0.55, 0.82, 0.86)), 0.22 + 0.14 * ripple);
             }

             // 4. Triplanar Cliff Rock Strata & Micro-Grain
             float cliffMask = smoothstep(0.88, 0.48, n.y);
             if (cliffMask > 0.02) {
               float strata = sin(h * 11.5 + sin(vDWorldPos.x * 1.5 + vDWorldPos.z * 1.5) * 0.8) * 0.5 + 0.5;
               float fissure = sin(vDWorldPos.x * 5.2 + h * 2.0) * cos(vDWorldPos.z * 5.2 - h * 2.0);
               float detailK = mix(0.82, 1.14, strata) - max(0.0, fissure) * 0.08;
               diffuseColor.rgb *= mix(1.0, detailK, cliffMask * 0.78);
             }

             // 5. Drifting Overhead Cloud Shadow Gobo
             vec2 cloudUv = (vDWorldPos.xz - h * uSunDir.xz / max(0.25, uSunDir.y)) * 0.044 + vec2(uTime * 0.015, uTime * 0.010);
             float cl1 = sin(cloudUv.x * 3.1 + cos(cloudUv.y * 2.7 + uTime * 0.08)) * 0.5 + 0.5;
             float cl2 = cos(cloudUv.x * 6.4 - cloudUv.y * 5.2 - uTime * 0.12) * 0.5 + 0.5;
             float cloudShadow = smoothstep(0.60, 0.86, cl1 * 0.65 + cl2 * 0.35);
             diffuseColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.82, 0.94), cloudShadow * (1.0 - vLock * 0.7) * 0.24);

             // Subtle lock mist if any biome is locked
             float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             vec3 mist = vec3(lum) * vec3(0.88, 0.92, 1.0) * 0.92 + vec3(0.04, 0.045, 0.055);
             diffuseColor.rgb = mix(diffuseColor.rgb, mist, vLock * 0.68);
           }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           {
             float microRough = sin(vDWorldPos.x * 8.3 + vDWorldPos.z * 7.9 + vDWorldPos.y * 6.1) * 0.05;
             roughnessFactor = clamp(roughnessFactor + microRough, 0.08, 1.0);
             float wetShore = 1.0 - smoothstep(${(WORLD.SEA_LEVEL - 0.08).toFixed(2)}, ${(WORLD.SEA_LEVEL + 0.45).toFixed(2)}, vDWorldPos.y);
             roughnessFactor = mix(roughnessFactor, 0.18, wetShore * 0.82);
             if (abs(vBio.x - 11.0) < 0.6) {
               roughnessFactor = mix(roughnessFactor, 0.26, 0.65);
             } else if (abs(vBio.x - 4.0) < 0.6 && vDWorldNorm.y > 0.96 && vPathInfo.x > 1.15) {
               roughnessFactor = mix(roughnessFactor, 0.22, 0.55);
             }
           }`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `#include <tonemapping_fragment>
           {
             vec3 n = normalize(vDWorldNorm);
             float cliffMask = smoothstep(0.88, 0.48, n.y);
             float stepFrac = abs(fract(vDWorldPos.y / 1.15) - 0.5);
             float contourInk = (1.0 - smoothstep(0.018, 0.055, stepFrac)) * cliffMask;
             float nCrease = smoothstep(0.28, 0.72, length(fwidth(n)));
             float inkAmt = max(contourInk * 0.42, nCrease * 0.34) * (1.0 - smoothstep(0.25, 0.85, uZoom) * 0.65);
             gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.059, 0.067, 0.078), inkAmt);
           }`
        );
  };

  mat.customProgramCacheKey = () => 'diorama-terrain-pbr-v1';
  return mat;
}

/**
 * Curved Spiral Road, Copacabana Calçadão, Brick Sidewalks, Wooden Boardwalks & Flagstone Trails.
 * Receives real-time cast shadows from trees, buildings, bridges, and vehicles.
 */
export function createDioramaRoadMaterial(
  shared: DioramaSharedUniforms,
  mosaicTex: THREE.Texture | null = null,
  brickTex: THREE.Texture | null = null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.45,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  mat.userData.uniforms = {
    uMosaicTex: { value: mosaicTex },
    uHasMosaic: { value: mosaicTex ? 1.0 : 0.0 },
    uBrickTex: { value: brickTex },
    uHasBrick: { value: brickTex ? 1.0 : 0.0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uZoom = shared.uZoom;
    shader.uniforms.uMosaicTex = mat.userData.uniforms.uMosaicTex;
    shader.uniforms.uHasMosaic = mat.userData.uniforms.uHasMosaic;
    shader.uniforms.uBrickTex = mat.userData.uniforms.uBrickTex;
    shader.uniforms.uHasBrick = mat.userData.uniforms.uHasBrick;

    shader.vertexShader =
      `attribute vec4 aRoadData;
       varying vec4 vRoadData;
       varying vec3 vRWorldPos;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vRoadData = aRoadData;
         vRWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      `uniform float uZoom;
       uniform sampler2D uMosaicTex;
       uniform float uHasMosaic;
       uniform sampler2D uBrickTex;
       uniform float uHasBrick;
       varying vec4 vRoadData;
       varying vec3 vRWorldPos;

       vec3 cwRdLin(vec3 srgb) {
         return pow(max(srgb, vec3(0.0)), vec3(2.2));
       }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `float cwRoadInk = 0.0;
           #include <color_fragment>
           {
             float arc = vRoadData.x;
             float lat = vRoadData.y; // + = seaward/outward, - = landward/inward
             float hw  = vRoadData.z;
             float st  = floor(vRoadData.w + 0.5);
             float absLat = abs(lat);

             vec3 linCol = cwRdLin(vec3(0.55, 0.50, 0.42));
             float edgeInk = 0.0;

             if (st == 0.0 || st == 1.0) {
               float roadHalf = 0.74;
               if (absLat <= roadHalf) {
                 float aspNoise = sin(vRWorldPos.x * 23.0 + vRWorldPos.z * 19.0) * 0.015;
                 vec3 colSrgb = vec3(0.32, 0.35, 0.40) + aspNoise;
                 if (st == 0.0 && absLat < 0.085) {
                   colSrgb = vec3(0.84, 0.80, 0.72);
                   if (abs(absLat - 0.080) < 0.016) edgeInk = 0.75;
                 } else if (st == 1.0 && absLat < 0.032 && fract(arc * 0.85) < 0.52) {
                   colSrgb = vec3(0.89, 0.87, 0.76);
                 } else if (st == 0.0 && abs(absLat - 0.40) < 0.028 && fract(arc * 0.9) < 0.48) {
                   colSrgb = vec3(0.88, 0.90, 0.93);
                 }
                 float cwPhase = fract(arc / 11.2);
                 if (cwPhase < 0.12 && absLat > (st == 0.0 ? 0.12 : 0.05) && absLat < roadHalf - 0.08) {
                   float zebra = step(0.45, fract(lat * 4.6));
                   colSrgb = mix(colSrgb, vec3(0.88, 0.90, 0.92), zebra * 0.88);
                 }
                 linCol = cwRdLin(colSrgb);
               } else if (lat > roadHalf) {
                 if (st == 0.0 && uHasMosaic > 0.5) {
                   linCol = texture2D(uMosaicTex, vec2(arc * 0.46, (lat - roadHalf) * 0.68)).rgb;
                 } else if (st == 0.0) {
                   float wave = step(0.0, sin(arc * 4.5 + sin((lat - roadHalf) * 10.0) * 1.6));
                   linCol = cwRdLin(mix(vec3(0.14, 0.16, 0.20), vec3(0.94, 0.91, 0.84), wave));
                 } else if (uHasBrick > 0.5) {
                   linCol = texture2D(uBrickTex, vec2(arc * 0.42, (lat - roadHalf) * 0.55)).rgb;
                 } else {
                   linCol = cwRdLin(vec3(0.84, 0.78, 0.70));
                 }
               } else {
                 if (uHasBrick > 0.5) {
                   linCol = texture2D(uBrickTex, vec2(arc * 0.42, (lat + roadHalf) * 0.55)).rgb;
                 } else {
                   linCol = cwRdLin(vec3(0.82, 0.64, 0.50));
                 }
               }
               float fw = max(fwidth(lat), 0.015);
               float curbInk = 1.0 - smoothstep(0.01, 0.01 + fw * 1.4, abs(absLat - roadHalf));
               float outerInk = 1.0 - smoothstep(0.01, 0.01 + fw * 1.5, abs(absLat - (hw - 0.02)));
               edgeInk = max(edgeInk, max(curbInk * 0.78, outerInk * 0.85));
             } else if (st == 3.0) {
               float plankIdx = floor(arc * 3.8);
               float plankU = fract(arc * 3.8);
               float tone = fract(sin(plankIdx * 78.233) * 43758.5453);
               vec3 colSrgb = mix(vec3(0.46, 0.33, 0.21), vec3(0.60, 0.44, 0.28), tone);
               if (plankU < 0.11 || plankU > 0.89) colSrgb *= 0.62;
               if (absLat > hw - 0.11) colSrgb = vec3(0.38, 0.26, 0.16);
               linCol = cwRdLin(colSrgb);
               float fw = max(fwidth(lat), 0.015);
               edgeInk = 1.0 - smoothstep(0.01, 0.01 + fw * 1.5, abs(absLat - (hw - 0.02)));
             } else {
               vec2 stUv = vec2(arc * 1.65, lat * 2.2);
               float rowId = floor(stUv.y);
               vec2 cell = vec2(stUv.x + mod(rowId, 2.0) * 0.5, stUv.y);
               vec2 f = fract(cell);
               float mortar = (f.x < 0.09 || f.x > 0.91 || f.y < 0.11 || f.y > 0.89) ? 1.0 : 0.0;
               float hStone = fract(sin(dot(floor(cell), vec2(12.9898, 78.233))) * 43758.5453);
               vec3 baseA = st == 4.0 ? vec3(0.76, 0.80, 0.86) : vec3(0.76, 0.67, 0.52);
               vec3 baseB = st == 4.0 ? vec3(0.88, 0.92, 0.96) : vec3(0.86, 0.78, 0.62);
               vec3 colSrgb = mix(baseA, baseB, hStone);
               if (mortar > 0.5) colSrgb *= 0.72;
               if (absLat > hw - 0.10) colSrgb *= 0.84;
               linCol = cwRdLin(colSrgb);
               float fw = max(fwidth(lat), 0.015);
               edgeInk = (1.0 - smoothstep(0.01, 0.01 + fw * 1.5, abs(absLat - (hw - 0.02)))) * 0.72;
             }

             diffuseColor.rgb = linCol;
             cwRoadInk = edgeInk;
           }`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `#include <tonemapping_fragment>
           {
             float zoomFade = 1.0 - smoothstep(0.28, 0.86, uZoom) * 0.55;
             gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.059, 0.067, 0.078), cwRoadInk * zoomFade);
           }`
        );
  };

  mat.customProgramCacheKey = () => 'diorama-road-pbr-v1';
  return mat;
}

/**
 * Architectural Building Material: multi-story window mullions, Venetian blinds,
 * ground-floor retail arcades with striped awnings, sheer stairwell walls,
 * masonry courses, terracotta/slate roof tiles, rooftop terrazzo/pools, warm window
 * emissive glow, crisp 1px edge ink, and REAL-TIME CAST SHADOWS!
 */
export function createDioramaBuildingMaterial(
  shared: DioramaSharedUniforms,
  terrazzoTex: THREE.Texture | null = null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.48,
  });

  mat.userData.uniforms = {
    uTerrazzoTex: { value: terrazzoTex },
    uHasTerrazzo: { value: terrazzoTex ? 1.0 : 0.0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uZoom = shared.uZoom;
    shader.uniforms.uEmissiveBoost = shared.uEmissiveBoost ?? { value: 1.0 };
    shader.uniforms.uTerrazzoTex = mat.userData.uniforms.uTerrazzoTex;
    shader.uniforms.uHasTerrazzo = mat.userData.uniforms.uHasTerrazzo;

    shader.vertexShader =
      `attribute vec4 aFaceUv;
       attribute vec4 aStyle;
       attribute vec3 aShadeCol;
       varying vec4 vFaceUv;
       varying vec4 vStyle;
       varying vec3 vShadeCol;
       varying vec3 vBWorldPos;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFaceUv = aFaceUv;
         vStyle = aStyle;
         vShadeCol = aShadeCol;
         vBWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      `uniform float uTime;
       uniform float uZoom;
       uniform float uEmissiveBoost;
       uniform sampler2D uTerrazzoTex;
       uniform float uHasTerrazzo;
       varying vec4 vFaceUv;
       varying vec4 vStyle;
       varying vec3 vShadeCol;
       varying vec3 vBWorldPos;

       float cwBHash(vec2 p) {
         p = fract(p * vec2(123.34, 456.21));
         p += dot(p, p + 45.32);
         return fract(p.x * p.y);
       }
       vec3 cwBLin(vec3 srgb) {
         return pow(max(srgb, vec3(0.0)), vec3(2.2));
       }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `vec3 cwBldgEmissive = vec3(0.0);
           float cwBldgInk = 0.0;
           float cwBldgRough = 0.68;
           #include <color_fragment>
           {
             float u = vFaceUv.x;
             float v = vFaceUv.y;
             float spanU = max(0.05, vFaceUv.z);
             float spanV = max(0.05, vFaceUv.w);

             float styleId = floor(vStyle.x + 0.5);
             float floors = vStyle.y;
             float bays = max(1.0, vStyle.z);
             float faceType = floor(vStyle.w + 0.5); // 0 = lit wall, 1 = shadow wall, 2 = roof

             vec3 litSrgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
             vec3 shadeSrgb = pow(max(vShadeCol, vec3(0.0)), vec3(1.0 / 2.2));
             vec3 col = faceType == 1.0 ? shadeSrgb : litSrgb;

             float du = max(fwidth(u), 0.010);
             float dv = max(fwidth(v), 0.010);

             if (faceType < 1.5) {
               if (styleId == 4.0) {
                 float courseY = fract(v * 3.8);
                 float blockX = fract((u + floor(v * 3.8) * 0.35) * 2.2);
                 if (courseY < 0.09 || blockX < 0.06) col *= 0.82;
                 else if (courseY > 0.88) col *= 1.06;
                 if (floors >= 1.5 && bays >= 2.0) {
                   float marginX = spanU * 0.12;
                   if (u > marginX && u < spanU - marginX && v > 0.18 && v < spanV - 0.14) {
                     float bx = fract(((u - marginX) / max(0.1, spanU - 2.0 * marginX)) * bays);
                     float fy = fract((v / spanV) * floors);
                     if (bx > 0.28 && bx < 0.72 && fy > 0.22 && fy < 0.76) {
                       col = faceType == 0.0 ? vec3(0.16, 0.22, 0.28) : vec3(0.10, 0.15, 0.20);
                     }
                   }
                 }
               } else if (floors >= 1.5) {
                 float groundH = floors >= 4.0 ? min(0.50, spanV * 0.17) : 0.0;
                 if (v < groundH) {
                   float shopBays = max(2.0, floor(spanU / 0.68));
                   float bx = fract((u / spanU) * shopBays);
                   float by = v / max(0.1, groundH);
                   bool isPillar = bx < 0.13 || bx > 0.87 || u < 0.12 || u > spanU - 0.12;
                   bool isHeader = by > 0.82;
                   if (!isPillar && !isHeader) {
                     col = faceType == 1.0 ? vec3(0.10, 0.16, 0.22) : vec3(0.15, 0.22, 0.30);
                     if (by > 0.60 && faceType == 0.0) {
                       float stripe = step(0.5, fract(u * 4.2));
                       col = mix(vec3(0.84, 0.34, 0.22), vec3(0.96, 0.93, 0.86), stripe);
                     }
                   } else {
                     col *= 0.94;
                   }
                 } else if (styleId == 3.0) {
                   float frameW = min(0.28, spanU * 0.14);
                   float topFrame = min(0.24, spanV * 0.08);
                   bool inOuterFrame = u < frameW || u > spanU - frameW || v > spanV - topFrame;
                   if (inOuterFrame) {
                     col = vec3(0.92, 0.89, 0.82);
                   } else {
                     float centerDist = abs(u - spanU * 0.5);
                     float stairHalfW = min(0.34, spanU * 0.14);
                     if (centerDist < stairHalfW) {
                       if (centerDist > stairHalfW - 0.07) {
                         col = vec3(0.90, 0.88, 0.82);
                       } else {
                         float fy = fract(((v - groundH) / max(0.2, spanV - groundH)) * floors);
                         col = (fy > 0.24 && fy < 0.78) ? vec3(0.11, 0.19, 0.27) : vec3(0.88, 0.86, 0.80);
                       }
                     }
                   }
                 } else {
                   float bodyH = max(0.18, spanV - groundH - 0.10);
                   float relY = clamp((v - groundH) / bodyH, 0.0, 0.999);
                   float marginX = min(0.18, spanU * 0.07);
                   if (u > marginX && u < spanU - marginX && v < spanV - 0.08) {
                     float relX = (u - marginX) / max(0.1, spanU - 2.0 * marginX);
                     float fIdx = floor(relY * floors);
                     float bIdx = floor(relX * bays);
                     float fy = fract(relY * floors);
                     float bx = fract(relX * bays);

                     float slabTop = styleId == 0.0 ? 0.80 : 0.74;
                     float slabBot = styleId == 0.0 ? 0.16 : 0.22;
                     float mullion = styleId == 0.0 ? 0.11 : 0.17;

                     if (fy < slabBot || fy > slabTop) {
                       if (styleId == 0.0) {
                         col = faceType == 0.0 ? vec3(0.94, 0.92, 0.87) : vec3(0.74, 0.80, 0.86);
                       } else {
                         col *= (fy < slabBot ? 0.88 : 1.05);
                       }
                     } else if (bx > mullion && bx < 1.0 - mullion) {
                       float cellHash = cwBHash(vec2(bIdx + floor(vBWorldPos.x * 2.0), fIdx + floor(vBWorldPos.z * 2.0)));
                       vec3 glassDark = faceType == 0.0 ? vec3(0.14, 0.24, 0.34) : vec3(0.10, 0.18, 0.26);
                       vec3 glassMid  = faceType == 0.0 ? vec3(0.22, 0.36, 0.48) : vec3(0.16, 0.27, 0.38);
                       vec3 blindCol  = faceType == 0.0 ? vec3(0.88, 0.82, 0.70) : vec3(0.58, 0.65, 0.72);
                       vec3 winCol = mix(glassDark, glassMid, smoothstep(0.2, 0.8, fy));
                       if (cellHash > 0.62 && fy > 0.52) {
                         winCol = blindCol;
                       } else if (cellHash < 0.22) {
                         winCol = mix(winCol, vec3(0.96, 0.80, 0.48), 0.68);
                         cwBldgEmissive = cwBLin(vec3(0.96, 0.74, 0.36)) * (0.26 * uEmissiveBoost);
                       }
                       if (fy > slabTop - 0.07) winCol *= 0.62;
                       if (fy < slabBot + 0.05) winCol = mix(winCol, vec3(0.94, 0.91, 0.85), 0.7);
                       if (abs(bx - 0.5) < 0.035) winCol = mix(winCol, vec3(0.88, 0.86, 0.80), 0.65);
                       col = winCol;
                     } else if (styleId == 0.0) {
                       col = faceType == 0.0 ? vec3(0.91, 0.89, 0.84) : vec3(0.68, 0.75, 0.82);
                     }
                   }
                 }
               }
               col *= mix(0.86, 1.0, smoothstep(0.0, 0.45, v));
               float edgeU = min(u, spanU - u) / du;
               float edgeV = min(v, spanV - v) / dv;
               cwBldgInk = (1.0 - smoothstep(0.55, 1.45, min(edgeU, edgeV))) * 0.82;
               diffuseColor.rgb = cwBLin(col);
             } else {
               if (styleId == 5.0) {
                 vec2 pUv = vBWorldPos.xz * 3.4;
                 float rip = sin(pUv.x * 2.4 + uTime * 2.2) * cos(pUv.y * 2.4 - uTime * 1.8) * 0.5 + 0.5;
                 col = mix(vec3(0.18, 0.64, 0.82), vec3(0.45, 0.88, 0.96), rip * 0.55);
                 if (u < 0.14 || v < 0.14) col *= 0.76;
                 cwBldgRough = 0.14;
                 cwBldgEmissive = cwBLin(vec3(0.12, 0.46, 0.58)) * (0.22 * mix(1.0, uEmissiveBoost, 0.45));
                 diffuseColor.rgb = cwBLin(col);
               } else if (styleId == 6.0) {
                 float tileRib = sin(u * 24.0) * 0.5 + 0.5;
                 float rowStep = fract(v * 5.0);
                 col *= (0.91 + 0.13 * tileRib) * (rowStep < 0.16 ? 0.82 : 1.03);
                 diffuseColor.rgb = cwBLin(col);
               } else {
                 diffuseColor.rgb = cwBLin(col);
                 if (uHasTerrazzo > 0.5) {
                   vec3 tz = texture2D(uTerrazzoTex, vBWorldPos.xz * 0.45).rgb;
                   diffuseColor.rgb = mix(diffuseColor.rgb, tz, 0.35);
                 } else {
                   vec2 grid = abs(fract(vBWorldPos.xz * 1.8) - 0.5);
                   float joint = 1.0 - smoothstep(0.02, 0.06, min(grid.x, grid.y));
                   diffuseColor.rgb *= (1.0 - joint * 0.08);
                 }
               }
               float edgeU = min(u, spanU - u) / du;
               float edgeV = min(v, spanV - v) / dv;
               cwBldgInk = (1.0 - smoothstep(0.55, 1.45, min(edgeU, edgeV))) * 0.78;
             }
           }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           roughnessFactor = cwBldgRough;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += cwBldgEmissive;`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `#include <tonemapping_fragment>
           {
             float zoomFade = 1.0 - smoothstep(0.32, 0.90, uZoom) * 0.50;
             gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.059, 0.067, 0.078), cwBldgInk * zoomFade);
           }`
        );
  };

  mat.customProgramCacheKey = () => 'diorama-building-pbr-v2';
  return mat;
}

/**
 * Prop / Flora / Landmark / Vehicle PBR Material:
 * - Supports InstancedMesh + instanceColor cleanly (zero redefinition errors!)
 * - Receives and casts real-time PCFSoftShadowMap shadows
 * - Optional 8-FPS stepped wind-gust canopy sway (sway > 0)
 * - Botanical stipple + back-lit SSS on foliage + warm lantern/window emissive boost
 * - Subtle zoom-aware crease ink lines
 */
export function createDioramaPropMaterial(
  shared: DioramaSharedUniforms,
  sway = 0,
  options: { roughness?: number; inkScale?: number } = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: options.roughness ?? (sway > 0 ? 0.82 : 0.68),
    metalness: 0.03,
    envMapIntensity: 0.46,
  });
  const inkScale = options.inkScale ?? 0.52;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uZoom = shared.uZoom;
    shader.uniforms.uEmissiveBoost = shared.uEmissiveBoost ?? { value: 1.0 };

    shader.vertexShader =
      `uniform float uTime;
       varying vec3 vPWorldPos;
       varying vec3 vPWorldNorm;
       varying vec3 vPObjPos;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vPObjPos = position;
         ${
           sway > 0
             ? `#ifdef USE_INSTANCING
         {
           vec3 ip = instanceMatrix[3].xyz;
           float gust = 0.65 + 0.35 * sin(ip.x * 0.22 + ip.z * 0.18 - uTime * 1.15);
           float hLocal = clamp(position.y, 0.0, 2.0);
           float sw = ${sway.toFixed(3)} * hLocal * (0.35 + 0.35 * hLocal) * gust;
           transformed.x += sin(uTime * 1.85 + ip.x * 0.7 + ip.z * 0.5) * sw;
           transformed.z += cos(uTime * 1.45 + ip.x * 0.6 - ip.z * 0.4) * sw * 0.65;
         }
         #endif`
             : ''
         }
         {
           vec4 cwWp = vec4(transformed, 1.0);
           vec3 cwWn = objectNormal;
           #ifdef USE_INSTANCING
             cwWp = instanceMatrix * cwWp;
             cwWn = mat3(instanceMatrix) * cwWn;
           #endif
           cwWp = modelMatrix * cwWp;
           vPWorldPos = cwWp.xyz;
           vPWorldNorm = normalize(mat3(modelMatrix) * cwWn);
         }`
      );

    shader.fragmentShader =
      `uniform vec3 uSunDir;
       uniform float uZoom;
       uniform float uEmissiveBoost;
       varying vec3 vPWorldPos;
       varying vec3 vPWorldNorm;
       varying vec3 vPObjPos;
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec3 cwPropBaseLinear = diffuseColor.rgb;
           {
             // Miniature base AO + botanical pixel stipple
             float baseAo = mix(0.84, 1.0, smoothstep(0.0, 0.20, max(0.0, vPObjPos.y)));
             diffuseColor.rgb *= baseAo;
             vec3 srgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
             if ((srgb.g > srgb.b * 1.15) || (srgb.r > 0.75 && srgb.b > 0.65)) {
               vec3 vox = floor(vPWorldPos * 14.0);
               float h = fract(sin(dot(vox, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
               diffuseColor.rgb *= (h > 0.68 ? 1.12 : (h < 0.25 ? 0.84 : 1.0));
             }
           }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           {
             // Subtle warm glow for lit windows/lanterns (#FFE29A, #FFD27A, #FFC870) and glowing cyan runes (#5AE0D0)
             vec3 srgb = pow(max(cwPropBaseLinear, vec3(0.0)), vec3(1.0 / 2.2));
             float warmGlow = smoothstep(0.85, 0.98, srgb.r) * smoothstep(0.65, 0.86, srgb.g) * (1.0 - smoothstep(0.68, 0.90, srgb.b));
             float runeGlow = smoothstep(0.75, 0.92, srgb.g) * smoothstep(0.70, 0.88, srgb.b) * (1.0 - smoothstep(0.45, 0.70, srgb.r));
             totalEmissiveRadiance += cwPropBaseLinear * (warmGlow * 0.48 + runeGlow * 0.55) * uEmissiveBoost;
           }`
        )
        .replace(
          '#include <opaque_fragment>',
          `{
             ${
               sway > 0
                 ? `
             vec3 viewDir = normalize(vViewPosition);
             float backLight = pow(max(0.0, dot(viewDir, -uSunDir)), 2.2);
             float wrapSun = max(0.0, dot(normalize(vPWorldNorm), uSunDir) * 0.5 + 0.5);
             outgoingLight += diffuseColor.rgb * vec3(1.1, 1.25, 0.55) * (backLight * 0.24 + wrapSun * 0.08);`
                 : ''
             }
           }
           #include <opaque_fragment>`
        )
        .replace(
          '#include <tonemapping_fragment>',
          `#include <tonemapping_fragment>
           {
             vec3 n = normalize(vPWorldNorm);
             float nEdge = length(fwidth(n));
             float pEdge = length(fwidth(vPWorldPos));
             float ink = smoothstep(0.32, 0.74, nEdge) * smoothstep(0.008, 0.075, pEdge);
             float zoomFade = 1.0 - smoothstep(0.28, 0.86, uZoom) * 0.65;
             gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.059, 0.067, 0.078), ink * ${inkScale.toFixed(2)} * zoomFade);
           }`
        );
  };

  mat.customProgramCacheKey = () => `diorama-prop-pbr-v3-${sway.toFixed(3)}-${inkScale.toFixed(2)}`;
  return mat;
}

/**
 * WorldScene — vanilla three.js renderer for the "Тропа Слов" diorama.
 *
 * One island-mountain on a walnut plinth; a spiral path climbs through 12 biomes.
 * Locked biomes are desaturated + covered by clouds (driven by a per-biome uniform so
 * unlocking animates for free). Camera rides a rail above the path; swipe = move along
 * the path, pinch / wheel = zoom out to the full diorama.
 */
import * as THREE from 'three';
import { assetUrl } from '../utils/assetUrl';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BIOMES, BIOME_COUNT, type AmbientParticle } from './biomes';
import {
  WORLD,
  PONDS,
  sampleWorld,
  heightAt,
  pathXZ,
  pathHeight,
  pathRadius,
  outwardAt,
  besidePath,
  locateOnSpiral,
  biomeAt,
  biomeRange,
  tangentAt,
  pathTheta,
  RIVERS,
  riverSample,
  riverDistance,
  CLIFFS,
  cliffWaterfall,
} from './terrain';
import {
  PROP_BUILDERS,
  SWAY_KINDS,
  NO_SHADOW_KINDS,
  BIOME_SCATTER,
  LANDMARKS,
  FIELDS,
  gateGeometry,
  waystoneGeometry,
  flagGeometry,
  windmillSails,
  windpumpFan,
  ensureNonIndexed,
  geo as propGeo,
  type PropKind,
} from './props';
import { WALKER_BUILDERS, HERDS, FLOCKS, birdGeometry, type WalkerKind } from './creatures';
import {
  ParticleField,
  FlowRibbon,
  Aurora,
  LighthouseBeam,
  StarDome,
  createFlockMesh,
  type Emitter,
  type WorldEffect,
  type FlockInstance,
} from './effects';
import { mulberry32, smoothstep, lerp, Simplex2 } from './noise';
import { TinyRjSurfSystem } from './tinyrjSurf';
import { TinyRjLifeSystem } from './tinyrjLife';
import { TinyRjCitySystem } from './tinyrjCity';
import {
  type DioramaSharedUniforms,
  createDioramaTerrainMaterial,
  createDioramaRoadMaterial,
  createDioramaPropMaterial,
} from './dioramaShaders';

export type WorldQuality = 'low' | 'medium' | 'high';
export type LightingMood = 'day' | 'golden' | 'sunset';

export interface BiomeScreenMarker {
  index: number;
  x: number;
  y: number;
  visible: boolean;
}

export interface WorldProgress {
  unlocked: boolean[];
  /** 0..1 solved fraction per biome */
  fraction: number[];
  /** Biome the player is currently travelling through */
  current: number;
}

export interface WorldSceneCallbacks {
  onFocusBiome?: (index: number) => void;
  onTapBiome?: (index: number) => void;
  onReady?: () => void;
}

const QUALITY = {
  low: { grid: 120, scatter: 2800, pixelRatio: 1, shadows: false, shadowSize: 512, particles: 110, antialias: false },
  medium: { grid: 170, scatter: 5600, pixelRatio: 1.5, shadows: true, shadowSize: 1024, particles: 200, antialias: true },
  high: { grid: 220, scatter: 9600, pixelRatio: 2, shadows: true, shadowSize: 2048, particles: 340, antialias: true },
} as const;

const STONES_PER_BIOME = 8;
/** How "night-tinted" each biome's sky is (stars fade in): outback dusk, boreal & polar nights. */
const NIGHT: Record<number, number> = { 7: 0.85, 9: 0.6, 11: 0.5 };
/** Solved-fraction thresholds that light each waystone (front-loaded so early sessions feel rewarded). */
const STONE_THRESHOLDS = [0.0001, 0.03, 0.08, 0.15, 0.25, 0.45, 0.7, 1.0];

const SHARED_UNIFORMS = (): DioramaSharedUniforms => ({
  uTime: { value: 0 },
  uLocks: { value: new Array(BIOME_COUNT).fill(0) as number[] },
  uSunDir: { value: new THREE.Vector3(58, 68, 45).normalize() },
  uZoom: { value: 0.12 },
  uEmissiveBoost: { value: 1.0 },
});

function biomeOfS(s: number): number {
  return Math.min(BIOME_COUNT - 1, Math.max(0, Math.floor(s * BIOME_COUNT)));
}

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------

function makeGrainTexture(): THREE.Texture {
  // Fine, tileable speckle (soil grain). Kept subtle so it never forms visible patterns.
  const size = 64;
  const raw = new Float32Array(size * size);
  const rnd = mulberry32(77);
  for (let i = 0; i < raw.length; i++) raw[i] = rnd();
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) s += raw[((y + dy + size) % size) * size + ((x + dx + size) % size)] * (dx === 0 && dy === 0 ? 4 : 1);
      const v = s / 12;
      const c = Math.round(232 + (v - 0.5) * 46);
      const i = (y * size + x) * 4;
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeWaterNormal(): THREE.Texture {
  const size = 128;
  const n = new Simplex2(5);
  const hgt = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ax = (x / size) * Math.PI * 2;
      const ay = (y / size) * Math.PI * 2;
      hgt[y * size + x] =
        n.noise(Math.cos(ax) * 1.5, Math.sin(ax) * 1.5 + Math.cos(ay) * 1.5) * 0.6 +
        n.noise(Math.sin(ay) * 4 + 7, Math.cos(ax) * 4 + Math.sin(ax) * 4) * 0.4;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = hgt[y * size + ((x - 1 + size) % size)];
      const r = hgt[y * size + ((x + 1) % size)];
      const u = hgt[((y - 1 + size) % size) * size + x];
      const d = hgt[((y + 1) % size) * size + x];
      const nx = (l - r) * 2.2;
      const ny = (u - d) * 2.2;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const softDot = () =>
  makeCanvasTexture(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

const cloudTex = () =>
  makeCanvasTexture(128, (ctx, s) => {
    const rnd = mulberry32(3);
    for (let i = 0; i < 14; i++) {
      const x = s * (0.25 + rnd() * 0.5);
      const y = s * (0.35 + rnd() * 0.3);
      const r = s * (0.12 + rnd() * 0.16);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  });

const woodTex = () =>
  makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#4A2E1C';
    ctx.fillRect(0, 0, s, s);
    const n = new Simplex2(9);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x += 2) {
        const v = Math.sin((y + n.noise(x * 0.01, y * 0.04) * 26) * 0.32) * 0.5 + 0.5;
        const a = 0.12 + v * 0.18;
        ctx.fillStyle = `rgba(${v > 0.8 ? 30 : 92}, ${v > 0.8 ? 18 : 60}, ${v > 0.8 ? 10 : 36}, ${a})`;
        ctx.fillRect(x, y, 2, 1);
      }
    }
  });

// ---------------------------------------------------------------------------
// Ambient particle presets
// ---------------------------------------------------------------------------

interface ParticlePreset {
  size: number;
  opacity: number;
  vel: [number, number, number];
  sway: number;
  additive?: boolean;
  blink?: boolean;
  /** Vertical band above the path */
  yMin: number;
  yMax: number;
}

const PARTICLES: Record<AmbientParticle, ParticlePreset> = {
  dust: { size: 0.09, opacity: 0.75, vel: [0.25, 0.05, 0.1], sway: 0.25, yMin: 0.2, yMax: 4, additive: true },
  petals: { size: 0.13, opacity: 0.9, vel: [0.35, -0.35, 0.1], sway: 0.6, yMin: 0.5, yMax: 6 },
  sand: { size: 0.06, opacity: 0.7, vel: [1.6, 0.05, 0.4], sway: 0.15, yMin: 0.1, yMax: 2.5 },
  pollen: { size: 0.08, opacity: 0.8, vel: [0.15, 0.08, 0.05], sway: 0.35, yMin: 0.3, yMax: 4, additive: true },
  mist: { size: 0.75, opacity: 0.08, vel: [0.25, 0.02, 0.05], sway: 0.1, yMin: 0.2, yMax: 2.5 },
  fireflies: { size: 0.14, opacity: 1, vel: [0.05, 0.05, 0.05], sway: 0.5, yMin: 0.3, yMax: 3, additive: true, blink: true },
  spray: { size: 0.08, opacity: 0.8, vel: [0.4, 0.3, 0.1], sway: 0.3, yMin: 0, yMax: 4 },
  stars: { size: 0.12, opacity: 1, vel: [0, 0, 0], sway: 0.02, yMin: 5, yMax: 12, additive: true, blink: true },
  steam: { size: 0.55, opacity: 0.12, vel: [0.1, 0.5, 0.05], sway: 0.2, yMin: 0, yMax: 6 },
  needles: { size: 0.06, opacity: 0.8, vel: [0.2, -0.45, 0.1], sway: 0.4, yMin: 0.3, yMax: 6 },
  clouds: { size: 1.4, opacity: 0.1, vel: [0.35, 0, 0.1], sway: 0.05, yMin: -1.5, yMax: 1.5 },
  snow: { size: 0.09, opacity: 0.95, vel: [0.15, -0.55, 0.05], sway: 0.35, yMin: 0.2, yMax: 7 },
};

// ---------------------------------------------------------------------------

interface PropBatch {
  mesh: THREE.InstancedMesh;
}

export class WorldScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private orthoAspect = 1.6;
  private shared: DioramaSharedUniforms = SHARED_UNIFORMS();
  private lockTarget = new Array(BIOME_COUNT).fill(0);
  private quality: WorldQuality;
  private q: (typeof QUALITY)[WorldQuality];
  private cb: WorldSceneCallbacks;
  private canvas: HTMLCanvasElement;

  private sun!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private fog!: THREE.Fog;
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  private macroLensPass!: ShaderPass;
  private surfSystem!: TinyRjSurfSystem;
  private lifeSystem!: TinyRjLifeSystem;
  private citySystem!: TinyRjCitySystem;
  public tiltShiftEnabled = true;
  public tiltShiftBlur = 3.6;
  public pixelScale = 1.0;
  public inkStrength = 0.76;
  private focusUv = new THREE.Vector2(0.5, 0.52);
  private targetFocusUv = new THREE.Vector2(0.5, 0.52);
  private currentBlur = 3.6;
  private skyUniforms = {
    uTop: { value: new THREE.Color() },
    uBottom: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(58, 68, 45).normalize() },
    uSunColor: { value: new THREE.Color('#FFE6C0') },
  };
  private terrain!: THREE.Mesh;
  private waterMat!: THREE.MeshPhysicalMaterial;
  private waterNormal!: THREE.Texture;
  private props: PropBatch[] = [];
  private stoneGlow!: THREE.InstancedMesh;
  private stoneHalo!: THREE.Points;
  private stonePositions: THREE.Vector3[] = [];
  private flag!: THREE.Group;
  private flagLight: THREE.PointLight | null = null;
  private flagBase = new THREE.Vector3();
  private focusRing!: THREE.Mesh;
  private focusRingMat!: THREE.ShaderMaterial;
  private focusRingPos = new THREE.Vector3();
  private focusRingTarget = new THREE.Vector3();
  private lightingMood: LightingMood = 'day';
  private preDiveZoom = 0.16;
  private projTmp = new THREE.Vector3();
  private clouds: { sprites: THREE.Sprite[]; base: number[] }[] = [];
  private particles!: THREE.Points;
  private particleMat!: THREE.PointsMaterial;
  private particleKind: AmbientParticle = 'dust';
  private particlePhase: Float32Array = new Float32Array(0);
  private particleFade = 1;
  private pendingParticle: AmbientParticle | null = null;
  private disposables: { dispose: () => void }[] = [];

  // Camera rail & unified world XZ orthographic pan state
  private sCam = biomeRange(0).mid;
  private sTarget = biomeRange(0).mid;
  private zoom = 0.42;
  private zoomTarget = 0.42;
  // Smooth eased camera glide for button/pin navigation (cancelled immediately on manual pan/zoom)
  private camGlide: {
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    startZoom: number;
    endZoom: number;
    startS: number;
    endS: number;
    arcLift: number;
    elapsed: number;
    duration: number;
  } | null = null;
  private camX = 0;
  private camZ = 0;
  private targetX = 0;
  private targetZ = 0;
  private velX = 0;
  private velZ = 0;
  private manualPanActive = false;
  private focusIndex = -1;
  private progress: WorldProgress | null = null;
  private currentStoneIndex = -1;

  // Input
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart = { x: 0, y: 0, t: 0, moved: 0 };
  private pinchStart = 0;
  private pinchZoom = 0;
  private lastMoveT = 0;

  private raf = 0;
  private active = true;
  private clock = new THREE.Clock();
  private time = 0;
  private frameTimes: number[] = [];
  private governorT = 0;
  private pixelRatio: number;
  private resizeObserver: ResizeObserver | null = null;
  private raycaster = new THREE.Raycaster();
  private diveCb: (() => void) | null = null;
  private diveT = 0;

  constructor(canvas: HTMLCanvasElement, quality: WorldQuality, callbacks: WorldSceneCallbacks = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.q = QUALITY[quality];
    this.cb = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.q.antialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.q.pixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = this.q.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.OrthographicCamera(-12, 12, 8, -8, -250, 650);
    const pInit = pathXZ(this.sCam);
    this.camX = this.targetX = pInit.x;
    this.camZ = this.targetZ = pInit.z;

    const tBuild = performance.now();
    this.buildEnvironment();
    this.buildWater();
    this.buildDiorama();
    this.buildPath();
    this.buildLandmarksAndGates();
    this.buildFields();
    this.citySystem.populateFloraAndVehicles();
    this.buildWaterways();
    this.buildTerrain();
    this.buildScatter();
    this.buildWaystones();
    this.buildContactShadows();
    this.buildClouds();
    this.buildParticles();
    this.buildCreatures();
    this.buildSkyAndParticles();
    this.buildPostProcessing();
    console.info(`[WorldScene] world built in ${Math.round(performance.now() - tBuild)} ms (${quality})`);

    this.attachInput();
    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);

    this.applyAtmosphere(0, true);
    this.clock.start();
    this.loop();
    (window as unknown as { __worldScene?: WorldScene }).__worldScene = this;
    this.cb.onReady?.();
  }

  // -------------------------------------------------------------------------
  // Build
  // -------------------------------------------------------------------------

  private buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    // Enrich IBL environment with outdoor sky dome, warm ground bounce, and bright solar beacon
    const iblSkyGeo = new THREE.SphereGeometry(28, 16, 12);
    const iblSkyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9CC4EE').multiplyScalar(0.72), side: THREE.BackSide });
    const iblGroundGeo = new THREE.CircleGeometry(26, 24);
    iblGroundGeo.rotateX(-Math.PI / 2);
    const iblGroundMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6A543E').multiplyScalar(0.65) });
    const iblGround = new THREE.Mesh(iblGroundGeo, iblGroundMat);
    iblGround.position.y = -4;
    const iblSunGeo = new THREE.SphereGeometry(3.2, 12, 12);
    const iblSunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFE8C4').multiplyScalar(2.2) });
    const iblSun = new THREE.Mesh(iblSunGeo, iblSunMat);
    iblSun.position.set(14, 20, 9);
    envScene.add(new THREE.Mesh(iblSkyGeo, iblSkyMat), iblGround, iblSun);
    const env = pmrem.fromScene(envScene, 0.04).texture;
    envScene.dispose();
    iblSkyGeo.dispose();
    iblSkyMat.dispose();
    iblGroundGeo.dispose();
    iblGroundMat.dispose();
    iblSunGeo.dispose();
    iblSunMat.dispose();
    this.scene.environment = env;
    (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.22;
    pmrem.dispose();
    this.disposables.push(env);

    // Sky dome with atmospheric horizon scattering & stylized sun corona
    const skyGeo = new THREE.SphereGeometry(900, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSunColor; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = smoothstep(-0.15, 0.65, d.y);
          vec3 col = mix(uBottom, uTop, h);
          float hz = exp(-abs(d.y) * 8.5);
          col = mix(col, mix(uBottom, uSunColor, 0.32), hz * 0.36);
          float sunDot = max(0.0, dot(d, normalize(uSunDir)));
          col += uSunColor * (pow(sunDot, 16.0) * 0.22 + smoothstep(0.996, 0.9988, sunDot) * 0.42);
          col *= 1.16;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.disposables.push(skyGeo, skyMat);

    this.fog = new THREE.Fog(0xffffff, 185, 440);
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x3b2e22, 0.44);
    this.scene.add(this.hemi);

    // Subtle cool sky fill opposite sun (kept low so cast PCF shadows read with crisp contrast!)
    this.fillLight = new THREE.DirectionalLight('#9CC4EE', 0.22);
    this.fillLight.position.set(-42, 38, -28);
    this.scene.add(this.fillLight);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.15);
    this.sun.position.set(58, 68, 45);
    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun, this.sun.target);
    if (this.q.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(this.q.shadowSize, this.q.shadowSize);
      const sc = this.sun.shadow.camera;
      sc.left = -52;
      sc.right = 52;
      sc.top = 52;
      sc.bottom = -52;
      sc.near = 10;
      sc.far = 200;
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.04;
    }
  }

  private buildTerrain() {
    const R = WORLD.R_TERRAIN;
    const N = this.q.grid;
    const geo = new THREE.PlaneGeometry(R * 2, R * 2, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    const count = pos.count;
    const bio = new Float32Array(count * 3);
    const pathInfo = new Float32Array(count * 3);
    const baseCol = new Float32Array(count * 3);
    const rockCol = new Float32Array(count * 3);
    const heights = new Float32Array(count);
    const pathMixArr = new Float32Array(count);
    const w = new Float32Array(BIOME_COUNT);

    const ground = BIOMES.map((b) => new THREE.Color(b.palette.ground));
    const ground2 = BIOMES.map((b) => new THREE.Color(b.palette.ground2));
    const rock = BIOMES.map((b) => new THREE.Color(b.palette.rock));
    const pathC = BIOMES.map((b) => new THREE.Color(b.palette.path));
    const sand = new THREE.Color('#EDC77D');
    const wetSand = new THREE.Color('#B5945B');
    const deep = new THREE.Color('#2E6E6A');
    const snow = new THREE.Color('#F2F6FA');
    const tmp = new THREE.Color();
    const tmpRock = new THREE.Color();
    const n = new Simplex2(4242);

    for (let i = 0; i < count; i++) {
      let x = pos.getX(i);
      let z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > R) {
        x *= R / r;
        z *= R / r;
      }
      const smp = sampleWorld(x, z, w);
      const h = smp.h;
      pos.setXYZ(i, x, h, z);
      uv.setXY(i, x / (R * 2) + 0.5, z / (R * 2) + 0.5);
      heights[i] = h;
      pathInfo[i * 3] = isFinite(smp.pathDist) ? smp.pathDist : 99.0;
      pathInfo[i * 3 + 1] = smp.pathS;
      pathInfo[i * 3 + 2] = isFinite(smp.pathDist) ? smp.loc.d1 : 99.0;

      // Top-2 biome for the lock attribute
      let a = 0;
      let b = -1;
      for (let k = 1; k < BIOME_COUNT; k++) if (w[k] > w[a]) a = k;
      for (let k = 0; k < BIOME_COUNT; k++) if (k !== a && (b < 0 || w[k] > w[b])) b = k;
      const wa = w[a];
      const wb = b >= 0 ? w[b] : 0;
      bio[i * 3] = a;
      bio[i * 3 + 1] = b >= 0 ? b : a;
      bio[i * 3 + 2] = wa + wb > 0 ? wb / (wa + wb) : 0;

      // Ground color: weighted biome palette with large-scale variation
      const v = n.fbm(x * 0.12, z * 0.12, 3) * 0.5 + 0.5;
      tmp.setRGB(0, 0, 0);
      tmpRock.setRGB(0, 0, 0);
      let pathMix = 0;
      const pc = new THREE.Color(0, 0, 0);
      for (let k = 0; k < BIOME_COUNT; k++) {
        const wk = w[k];
        if (wk < 0.001) continue;
        tmp.r += wk * lerp(ground[k].r, ground2[k].r, v);
        tmp.g += wk * lerp(ground[k].g, ground2[k].g, v);
        tmp.b += wk * lerp(ground[k].b, ground2[k].b, v);
        tmpRock.r += wk * rock[k].r;
        tmpRock.g += wk * rock[k].g;
        tmpRock.b += wk * rock[k].b;
        pc.r += wk * pathC[k].r;
        pc.g += wk * pathC[k].g;
        pc.b += wk * pathC[k].b;
      }
      const detail = 0.92 + 0.16 * (n.noise(x * 0.9, z * 0.9) * 0.5 + 0.5);
      tmp.multiplyScalar(detail);

      // Biome surface detail
      if (w[2] > 0.05) {
        const rip = Math.sin(x * 3.1 + z * 1.4 + n.noise(x * 0.3, z * 0.3) * 4) * 0.5 + 0.5;
        tmp.multiplyScalar(1 - w[2] * 0.07 * rip);
      }
      if (w[0] > 0.05) {
        const patch = n.fbm(x * 0.35 + 50, z * 0.35, 2);
        if (patch > 0.25) tmp.lerp(new THREE.Color('#74A43E'), w[0] * smoothstep(0.25, 0.5, patch) * 0.55);
        if (patch < -0.35) tmp.lerp(new THREE.Color('#B86E3E'), w[0] * smoothstep(-0.35, -0.6, patch) * 0.45);
      }
      if (w[5] > 0.05 || w[8] > 0.05) {
        tmp.lerp(new THREE.Color('#2E6A28'), (w[5] + w[8] * 0.6) * 0.35 * (n.noise(x * 0.5, z * 0.5) * 0.5 + 0.5));
      }
      if (w[6] > 0.05) {
        const sp = n.noise(x * 2.4, z * 2.4);
        if (sp > 0.55) tmp.lerp(new THREE.Color(sp > 0.75 ? '#E86A8A' : '#F2A23A'), w[6] * 0.55);
      }
      if (w[1] > 0.05) {
        const mp = n.fbm(x * 0.42 + 17, z * 0.42 - 9, 2);
        if (mp > 0.28) tmp.lerp(new THREE.Color('#EBE2CE'), w[1] * smoothstep(0.28, 0.55, mp) * 0.45);
        if (mp < -0.3) tmp.lerp(new THREE.Color('#B87650'), w[1] * smoothstep(-0.3, -0.55, mp) * 0.4);
      }
      if (w[3] > 0.05) {
        const wf = n.noise(x * 2.1 - 12, z * 2.1 + 7);
        if (wf > 0.58) tmp.lerp(new THREE.Color(wf > 0.76 ? '#D85A3A' : '#E8C24A'), w[3] * 0.45);
      }
      if (w[4] > 0.05) {
        const op = n.noise(x * 1.6 + 5, z * 1.6 - 11);
        if (op > 0.56) tmp.lerp(new THREE.Color('#F2B8CC'), w[4] * 0.38);
        else if (op < -0.35) tmp.lerp(new THREE.Color('#4E8C38'), w[4] * 0.35);
      }
      if (w[7] > 0.05) {
        const ip = n.fbm(x * 0.45 - 20, z * 0.45 + 14, 2);
        if (ip > 0.3) tmp.lerp(new THREE.Color('#9A3A1E'), w[7] * smoothstep(0.3, 0.55, ip) * 0.45);
      }
      if (w[9] > 0.05) {
        const bp = n.fbm(x * 0.5 + 31, z * 0.5 - 19, 2);
        if (bp > 0.26) tmp.lerp(new THREE.Color('#8AB082'), w[9] * 0.4);
        if (bp < -0.3) tmp.lerp(new THREE.Color('#345238'), w[9] * 0.4);
      }
      if (w[10] > 0.05) {
        const stripe = Math.sin(x * 0.9 + z * 0.7 + h * 1.8);
        if (stripe > 0.35) tmp.lerp(new THREE.Color('#C46E54'), w[10] * 0.32);
        else if (stripe < -0.35) tmp.lerp(new THREE.Color('#C8A85A'), w[10] * 0.28);
      }
      if (w[11] > 0.05) {
        const cr = n.ridged(x * 0.25, z * 0.25, 3);
        tmp.lerp(new THREE.Color('#7AB8E0'), w[11] * smoothstep(0.72, 0.9, cr) * 0.75);
      }
      // River banks: darker wet soil
      {
        const rd = riverDistance(x, z);
        if (rd < 1.4) tmp.lerp(new THREE.Color('#5E5236'), (1 - smoothstep(0.5, 1.4, rd)) * 0.5);
      }

      if (isFinite(smp.pathDist)) {
        pathMix = 1 - smoothstep(0.75, 1.45, smp.pathDist);
        tmp.lerp(pc, pathMix * 0.85);
        pathMixArr[i] = pathMix;
      }

      // Beach / underwater + shoreline sand
      if (h < WORLD.SEA_LEVEL + 1.15) {
        const beach = 1 - smoothstep(WORLD.SEA_LEVEL + 0.35, WORLD.SEA_LEVEL + 1.15, h);
        tmp.lerp(sand, beach * 0.96);
        if (h < WORLD.SEA_LEVEL) {
          tmp.lerp(wetSand, 0.6);
          tmp.lerp(deep, smoothstep(WORLD.SEA_LEVEL, WORLD.SEABED + 0.5, h) * 0.8);
        }
      }

      // Snow caps (Andes high slopes + Antarctica glacier summit)
      const snowLine = 10.6 + n.noise(x * 0.2, z * 0.2) * 0.8;
      const snowMix = Math.max(smoothstep(snowLine, snowLine + 1.2, h), w[11] * 0.92);
      tmp.lerp(snow, snowMix);
      tmpRock.lerp(new THREE.Color('#D6E4F0'), w[11] * 0.6);

      baseCol[i * 3] = tmp.r;
      baseCol[i * 3 + 1] = tmp.g;
      baseCol[i * 3 + 2] = tmp.b;
      rockCol[i * 3] = tmpRock.r;
      rockCol[i * 3 + 1] = tmpRock.g;
      rockCol[i * 3 + 2] = tmpRock.b;
    }
    geo.computeVertexNormals();

    // Second pass: slope → rock (+ layered strata in canyon biomes, flooded rice terraces)
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const colors = new Float32Array(count * 3);
    const wOf = (i: number, k: number) => (bio[i * 3] === k ? 1 - bio[i * 3 + 2] : 0) + (bio[i * 3 + 1] === k ? bio[i * 3 + 2] : 0);
    const paddy = new THREE.Color('#56B4BA');
    const tc = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const ny = nrm.getY(i);
      const h = heights[i];
      const coastalSandKeep = smoothstep(WORLD.SEA_LEVEL + 0.45, WORLD.SEA_LEVEL + 1.45, h);
      const rk = smoothstep(0.86, 0.56, ny) * (h > WORLD.SEA_LEVEL ? coastalSandKeep : 0.15);
      let rr = rockCol[i * 3];
      let rg = rockCol[i * 3 + 1];
      let rb = rockCol[i * 3 + 2];
      const strataW = wOf(i, 7) + wOf(i, 10) * 0.7 + wOf(i, 6) * 0.5 + wOf(i, 2) * 0.4;
      if (strataW > 0.02) {
        const band = 0.82 + 0.3 * (Math.sin(h * 5.2) * 0.5 + 0.5) + 0.08 * Math.sin(h * 17);
        const k = lerp(1, band, strataW);
        rr *= k;
        rg *= k;
        rb *= k;
      }
      let cr = lerp(baseCol[i * 3], rr, rk);
      let cg = lerp(baseCol[i * 3 + 1], rg, rk);
      let cb = lerp(baseCol[i * 3 + 2], rb, rk);
      const riceW = wOf(i, 4);
      if (riceW > 0.05 && ny > 0.96 && pathMixArr[i] < 0.02 && h > WORLD.SEA_LEVEL + 0.3) {
        tc.setRGB(cr, cg, cb).lerp(paddy, riceW * 0.78);
        cr = tc.r;
        cg = tc.g;
        cb = tc.b;
      }
      colors[i * 3] = cr;
      colors[i * 3 + 1] = cg;
      colors[i * 3 + 2] = cb;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aBio', new THREE.BufferAttribute(bio, 3));
    geo.setAttribute('aPathInfo', new THREE.BufferAttribute(pathInfo, 3));

    const mat = createDioramaTerrainMaterial(this.shared);
    const loader = new THREE.TextureLoader();
    loader.load(assetUrl('assets/iso_golden_beach_sand.jpg'), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const u = mat.userData?.uniforms;
      if (u?.uSandTex) {
        u.uSandTex.value = tex;
        u.uHasSand.value = 1.0;
      }
      this.disposables.push(tex);
    });
    loader.load(assetUrl('assets/iso_urban_plaza_brick.jpg'), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const u = mat.userData?.uniforms;
      if (u?.uPlazaTex) {
        u.uPlazaTex.value = tex;
        u.uHasPlaza.value = 1.0;
      }
      this.disposables.push(tex);
    });

    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = this.q.shadows && this.quality !== 'low';
    this.scene.add(this.terrain);
    this.disposables.push(geo, mat);
  }

  private buildWater() {
    // Full-bleed 360m x 360m ocean is rendered by TinyRjCitySystem; here we build the soft-edged inland biome ponds.
    const pondMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float ang = atan(p.y, p.x);
          float edgeWarp = 0.055 * sin(ang * 3.0 + vWorldPos.x * 0.7) + 0.035 * cos(ang * 5.0 - vWorldPos.z * 0.9);
          float d = length(p) + edgeWarp;
          if (d > 1.0) discard;

          vec3 centerCol = vec3(0.11, 0.52, 0.64);
          vec3 rimCol = vec3(0.30, 0.78, 0.82);
          vec3 col = mix(centerCol, rimCol, smoothstep(0.18, 0.90, d));

          float caustic = sin(vWorldPos.x * 5.2 + uTime * 1.4) * cos(vWorldPos.z * 4.8 - uTime * 1.1);
          col += vec3(0.06, 0.10, 0.11) * max(0.0, caustic) * (1.0 - smoothstep(0.55, 0.92, d));

          float foam = smoothstep(0.78, 0.90, d) * (1.0 - smoothstep(0.92, 0.99, d));
          col = mix(col, vec3(0.94, 0.98, 1.0), foam * 0.45);

          float tw = floor(uTime * 6.0) / 6.0;
          vec2 cell = floor(vWorldPos.xz * 7.0);
          float h = fract(sin(dot(vec3(cell, tw), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          if (h > 0.986 && d < 0.88) col = mix(col, vec3(0.96, 0.99, 1.0), 0.75);

          float alpha = (1.0 - smoothstep(0.88, 0.995, d)) * 0.92;
          gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), alpha);
        }
      `,
    });
    this.disposables.push(pondMat);

    // Ponds: level = lowest rim height so water never floats above the bank
    for (const p of PONDS) {
      let level = p.level;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        level = Math.min(level, heightAt(p.x + Math.cos(a) * p.radius * 1.02, p.z + Math.sin(a) * p.radius * 1.02) - 0.025);
      }
      const g = new THREE.CircleGeometry(p.radius * 1.02, 40);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, pondMat);
      m.position.set(p.x, level, p.z);
      m.renderOrder = 2;
      this.scene.add(m);
      this.disposables.push(g);
      this.pondLevels.push(level);
    }
  }

  private pondLevels: number[] = [];

  /** Water surface height at a point (nearest pond, else sea level). */
  private waterLevelAt(x: number, z: number): number {
    let best = WORLD.SEA_LEVEL;
    let bd = Infinity;
    PONDS.forEach((p, i) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.radius * 1.4 && d < bd) {
        bd = d;
        best = this.pondLevels[i] ?? p.level;
      }
    });
    return best;
  }

  private buildDiorama() {
    // Full-Bleed Orthographic Isometric Metropolis, Coastal Boulevard, Copacabana Wave-Mosaic Promenade,
    // Golden Sand Beach, Multi-Story Facade Towers, Rooftop Pools, Parked/Moving Cars & Street Trees
    this.citySystem = new TinyRjCitySystem(this.shared);
    this.scene.add(this.citySystem.object);
    this.effects.push(this.citySystem);
  }

  private buildPath() {
    // Smooth 1800-segment curved spiral ribbon with 3D raised sidewalk curbs, Copacabana wave-mosaic,
    // harbor turnaround plaza cap at s=0, bridge span clearance at RIVERS[0], and real PCF shadow reception.
    const STEPS = 1800;
    const COLS = 7; // skirtL, outerL, roadL, center, roadR, outerR, skirtR
    const verts: number[] = [];
    const roadData: number[] = [];
    const idx: number[] = [];

    let arc = 0;
    let prevX = 0;
    let prevZ = 0;

    for (let i = 0; i <= STEPS; i++) {
      const s = (i / STEPS) * 0.992;
      const p = pathXZ(s);
      const o = outwardAt(s);
      const ph = pathHeight(s);
      if (i > 0) arc += Math.hypot(p.x - prevX, p.z - prevZ);
      prevX = p.x;
      prevZ = p.z;

      const b = biomeOfS(s);
      let st = 2; // 2 = flagstone trail
      let hw = 0.82;
      if (s < 0.175) {
        st = 0; // Savanna + Med coastal promenade
        hw = 1.44;
      } else if (b === 6 || (b === 8 && s >= 0.688)) {
        st = 1; // Cape / San Francisco urban boulevard
        hw = 1.06;
      } else if (b === 5 || (b === 8 && s < 0.688) || b === 9) {
        st = 3; // Jungle / Redwood / Boreal timber boardwalk
        hw = 0.78;
      } else if (b === 11) {
        st = 4; // Antarctica stone-and-ice trail
        hw = 0.72;
      }

      const roadEdge = st <= 1 ? 0.74 : hw * 0.56;
      const inRiver = riverDistance(p.x, p.z) < 0.62;
      const lats = [-hw, -hw, -roadEdge, 0, roadEdge, hw, hw];
      for (let c = 0; c < COLS; c++) {
        const lat = lats[c];
        const x = p.x + o.x * lat;
        const z = p.z + o.z * lat;
        let y = ph + lat * 0.026 + 0.048;
        if (st <= 1 && Math.abs(lat) > roadEdge + 0.01) y += 0.028; // raised sidewalk curb step
        if (c === 0 || c === COLS - 1) y -= 0.11; // curb skirt grounded into terrain
        if (inRiver) y = -2.0; // leave carved canyon clear under timber arch bridge
        verts.push(x, y, z);
        roadData.push(arc, lat, hw, st);
      }

      if (i < STEPS) {
        const r0 = i * COLS;
        const r1 = (i + 1) * COLS;
        for (let c = 0; c < COLS - 1; c++) {
          // Wind triangles counter-clockwise from above (+Y normal upward!)
          idx.push(r0 + c, r0 + c + 1, r1 + c, r0 + c + 1, r1 + c + 1, r1 + c);
        }
      }
    }

    // Semicircular brick Harbor Turnaround Plaza cap at s = 0 (eliminating abrupt jagged road end)
    {
      const p0 = pathXZ(0);
      const o0 = outwardAt(0);
      const tg0 = tangentAt(0);
      const ph0 = pathHeight(0) + 0.056;
      const hw0 = 1.44;
      const centerIdx = verts.length / 3;
      verts.push(p0.x, ph0, p0.z);
      roadData.push(0, -hw0 * 0.92, hw0, 1);
      const fanSegs = 12;
      for (let k = 0; k <= fanSegs; k++) {
        const a = (k / fanSegs) * Math.PI - Math.PI / 2;
        const outDir = Math.sin(a) * hw0;
        const backDir = -Math.cos(a) * hw0 * 0.72;
        const rx = p0.x + o0.x * outDir + tg0.x * backDir;
        const rz = p0.z + o0.z * outDir + tg0.z * backDir;
        verts.push(rx, ph0 + outDir * 0.026, rz);
        roadData.push(0, -hw0 * 0.92, hw0, 1);
        if (k < fanSegs) {
          idx.push(centerIdx, centerIdx + 2 + k, centerIdx + 1 + k);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('aRoadData', new THREE.Float32BufferAttribute(roadData, 4));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const mat = createDioramaRoadMaterial(this.shared);
    const loader = new THREE.TextureLoader();
    loader.load(assetUrl('assets/iso_copacabana_paving.jpg'), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const u = mat.userData?.uniforms;
      if (u?.uMosaicTex) {
        u.uMosaicTex.value = tex;
        u.uHasMosaic.value = 1.0;
      }
      this.disposables.push(tex);
    });
    loader.load(assetUrl('assets/iso_urban_plaza_brick.jpg'), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const u = mat.userData?.uniforms;
      if (u?.uBrickTex) {
        u.uBrickTex.value = tex;
        u.uHasBrick.value = 1.0;
      }
      this.disposables.push(tex);
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 0.5;
    this.scene.add(mesh);
    this.disposables.push(geo, mat);
  }

  private landmarkSpots: { x: number; z: number; r: number }[] = [];
  private contactShadows: { x: number; z: number; rx: number; rz: number; rot: number; biome: number }[] = [];
  private emitters: Emitter[] = [];
  private effects: WorldEffect[] = [];
  private rotors: { mesh: THREE.Mesh; speed: number; biome: number }[] = [];
  private particleField: ParticleField | null = null;
  private starDome: StarDome | null = null;

  private buildLandmarksAndGates() {
    const parts: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const propMat = createDioramaPropMaterial(this.shared, 0, { roughness: 0.62 });
    this.disposables.push(propMat);

    const WIDE_STRUCTURES = new Set<PropKind>([
      'boma', 'dome', 'pagoda', 'ruins', 'station', 'monolith', 'aqueduct', 'colonnade',
      'kasbah', 'stepPyramid', 'capeDutch', 'longhouse', 'staveChurch', 'terraceWall', 'villa',
      'favelaCluster', 'cableStation', 'riad', 'pagodaPavilion', 'boKaapHouse', 'rorbu',
      'observatory', 'outbackShed', 'machiya', 'victorianRowhouse', 'transamericaPyramid',
      'goldenGateBridge', 'pyramidMonument', 'harborMarina', 'moonBridge', 'archBridge',
    ]);

    for (const spec of LANDMARKS) {
      const p = besidePath(spec.s, spec.offset);
      if (!spec.across && spec.kind !== 'pier' && spec.kind !== 'boat' && riverDistance(p.x, p.z) < 1.25) {
        continue;
      }
      const o = outwardAt(spec.s);
      const sign = spec.offset >= 0 ? -1 : 1;
      const face = spec.across ? Math.atan2(-o.z, o.x) + (spec.rot ?? 0) : Math.atan2(o.x * sign, o.z * sign) + (spec.rot ?? 0);
      const sc = spec.scale ?? 1;
      const biome = biomeOfS(spec.s);
      let y = heightAt(p.x, p.z) - 0.04;
      if (WIDE_STRUCTURES.has(spec.kind) && spec.kind !== 'archBridge' && spec.kind !== 'moonBridge' && spec.kind !== 'goldenGateBridge') {
        const sR = 0.62 * sc;
        const cMin = Math.min(
          y,
          heightAt(p.x + sR, p.z),
          heightAt(p.x - sR, p.z),
          heightAt(p.x, p.z + sR),
          heightAt(p.x, p.z - sR)
        );
        y = Math.max(cMin - 0.06, y - 0.24);
      }
      if (spec.kind === 'boat' || spec.kind === 'iceberg') y = WORLD.SEA_LEVEL - 0.03;
      if (spec.kind === 'canoe' || spec.kind === 'giantLily' || spec.kind === 'archBridge') y = this.waterLevelAt(p.x, p.z) - 0.02;
      if (spec.kind === 'pier') y = Math.max(WORLD.SEA_LEVEL - 0.05, y - 0.05);
      if (spec.kind === 'harborMarina') y = Math.max(WORLD.SEA_LEVEL + 0.02, y);
      if (spec.across) y = pathHeight(spec.s) - 0.1;

      q.setFromAxisAngle(up, face);

      const g = ensureNonIndexed(PROP_BUILDERS[spec.kind]());
      m.compose(new THREE.Vector3(p.x, y, p.z), q, new THREE.Vector3(sc, sc, sc));
      g.applyMatrix4(m);
      parts.push(g);

      const clearR = WIDE_STRUCTURES.has(spec.kind) ? 1.45 * sc : 0.75 * sc;
      if (!spec.across) {
        this.landmarkSpots.push({ x: p.x, z: p.z, r: clearR });
        this.citySystem?.registerFootprint(p.x, p.z, clearR);
      }

      // Local → world helper for attachments & particle emitters
      const local = (lx: number, ly: number, lz: number) =>
        new THREE.Vector3(lx, ly, lz).multiplyScalar(sc).applyQuaternion(q).add(new THREE.Vector3(p.x, y, p.z));

      switch (spec.kind) {
        case 'windmillTower':
        case 'windpumpTower': {
          const isMill = spec.kind === 'windmillTower';
          const rg = ensureNonIndexed(isMill ? windmillSails() : windpumpFan());
          const rotor = new THREE.Mesh(rg, propMat);
          rotor.position.copy(isMill ? local(0, 0.98, 0.3) : local(0, 1.75, 0.08));
          rotor.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(up, -Math.PI / 2));
          rotor.scale.setScalar(sc);
          rotor.castShadow = this.q.shadows;
          this.scene.add(rotor);
          this.rotors.push({ mesh: rotor, speed: isMill ? 0.9 : 2.6, biome });
          this.disposables.push(rg);
          break;
        }
        case 'lighthouse': {
          const top = local(0, 2.28, 0);
          this.effects.push(new LighthouseBeam(top, biome));
          this.emitters.push({ kind: 'glow', x: top.x, y: top.y, z: top.z, biome, color: '#FFE8A0' });
          break;
        }
        case 'cabin':
        case 'hut':
        case 'stiltHut':
        case 'yurt':
        case 'ger':
        case 'longhouse':
        case 'outbackShed':
        case 'rorbu': {
          const c = local(0, 1.0, 0);
          this.emitters.push({ kind: 'smoke', x: c.x, y: c.y, z: c.z, biome, count: 6 });
          break;
        }
        case 'boma':
        case 'bedouinTent':
        case 'rockShelter': {
          const c = local(0, 0.08, 0.2);
          this.emitters.push({ kind: 'campfire', x: c.x, y: c.y, z: c.z, biome });
          this.emitters.push({ kind: 'smoke', x: c.x, y: c.y + 0.25, z: c.z, biome, count: 6 });
          break;
        }
        case 'safariTent': {
          const c = local(-0.32, 0.34, 0.38);
          this.emitters.push({ kind: 'glow', x: c.x, y: c.y, z: c.z, biome, color: '#FFC868' });
          break;
        }
        case 'teaHouse': {
          const c = local(0.32, 0.42, 0.3);
          this.emitters.push({ kind: 'glow', x: c.x, y: c.y, z: c.z, biome, color: '#FFE08A' });
          break;
        }
        case 'stoneLantern': {
          const c = local(0, 0.28, 0);
          this.emitters.push({ kind: 'glow', x: c.x, y: c.y, z: c.z, biome, color: '#FFD888' });
          break;
        }
        case 'stepPyramid':
        case 'staveChurch':
        case 'station': {
          const c = local(0, 1.3, 0);
          this.emitters.push({ kind: 'glow', x: c.x, y: c.y, z: c.z, biome, color: '#FFDF94' });
          break;
        }
        case 'geyser': {
          const c = local(0, 0.12, 0);
          this.emitters.push({ kind: 'geyser', x: c.x, y: c.y, z: c.z, biome });
          this.emitters.push({ kind: 'mist', x: c.x, y: c.y, z: c.z, biome, count: 10 });
          break;
        }
        case 'summitFlag': {
          const c = local(0, 0.4, 0);
          this.emitters.push({ kind: 'glow', x: c.x, y: c.y + 0.2, z: c.z, biome, color: '#FFD08A' });
          this.emitters.push({ kind: 'sparkle', x: c.x, y: c.y, z: c.z, biome, count: 16 });
          break;
        }
      }
    }

    // Timber arch bridge where the Savanna coastal river crosses the spiral path
    for (const rv of RIVERS) {
      const t0 = (0 - rv.from) / (rv.to - rv.from);
      const c = riverSample(rv, t0);
      const loc = locateOnSpiral(c.x, c.z);
      const s = Math.min(1, Math.max(0, loc.s1));
      const tg = tangentAt(s);
      const brParts: THREE.BufferGeometry[] = [];
      const nPlanks = 11;
      for (let i = 0; i < nPlanks; i++) {
        const u = i / (nPlanks - 1);
        const x = (u - 0.5) * 2.1;
        const archY = Math.sin(u * Math.PI) * 0.18;
        brParts.push(propGeo.part(propGeo.box(0.18, 0.045, 1.32), i % 2 ? '#8A6844' : '#765636', propGeo.mat([x, archY, 0])));
        if (i % 2 === 0) {
          for (const sideZ of [-0.6, 0.6]) {
            brParts.push(propGeo.part(propGeo.cyl(0.025, 0.028, 0.34, 5), '#5A3E24', propGeo.mat([x, archY + 0.17, sideZ])));
          }
        }
      }
      for (const sideZ of [-0.6, 0.6]) {
        brParts.push(propGeo.part(propGeo.box(2.15, 0.035, 0.035), '#6A4C30', propGeo.mat([0, 0.38, sideZ])));
        brParts.push(propGeo.part(propGeo.cyl(0.04, 0.045, 0.65, 6), '#4E3620', propGeo.mat([-0.85, -0.25, sideZ])));
        brParts.push(propGeo.part(propGeo.cyl(0.04, 0.045, 0.65, 6), '#4E3620', propGeo.mat([0.85, -0.25, sideZ])));
      }
      const g = ensureNonIndexed(propGeo.merge(brParts));
      q.setFromAxisAngle(up, Math.atan2(-tg.z, tg.x));
      m.compose(new THREE.Vector3(c.x, pathHeight(s) + 0.03, c.z), q, new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m);
      parts.push(g);
    }

    // Biome gates at every boundary
    for (let i = 0; i < BIOME_COUNT - 1; i++) {
      const s = (i + 1) / BIOME_COUNT;
      const p = pathXZ(s);
      const o = outwardAt(s);
      const next = BIOMES[i + 1];
      const g = ensureNonIndexed(gateGeometry(next.palette.accent, next.palette.rock));
      q.setFromAxisAngle(up, Math.atan2(-o.z, o.x));
      m.compose(new THREE.Vector3(p.x, pathHeight(s) - 0.12, p.z), q, new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m);
      parts.push(g);
      for (const side of [-0.95, 0.95]) {
        const lp = new THREE.Vector3(side, 1.38, 0).applyQuaternion(q).add(new THREE.Vector3(p.x, pathHeight(s) - 0.12, p.z));
        this.emitters.push({ kind: 'glow', x: lp.x, y: lp.y, z: lp.z, biome: i + 1, color: '#FFC070' });
      }
    }

    if (parts.length > 0) {
      const geo = mergeGeometries(parts, false)!;
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, propMat);
      mesh.castShadow = this.q.shadows;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.disposables.push(geo);
      parts.forEach((p) => p.dispose());
    }
  }

  /** Vineyards, lavender, tea terraces, lotus pads, and coastal beach umbrellas — instanced rows aligned with the path. */
  private buildFields() {
    const byKind = new Map<PropKind, THREE.Matrix4[]>();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const rnd = mulberry32(4141);

    for (const f of FIELDS) {
      const tg = tangentAt(f.s);
      const out = outwardAt(f.s);
      const c = besidePath(f.s, f.offset);
      const rowAngle = Math.atan2(-tg.z, tg.x);
      const isWater = f.kind === 'lotus' || f.kind === 'giantLily';
      const baseScale = f.scale ?? 1.0;
      for (let r = 0; r < f.rows; r++) {
        const ro = (r - (f.rows - 1) / 2) * f.rowGap;
        for (let k = 0; k < f.perRow; k++) {
          const co = (k - (f.perRow - 1) / 2) * f.spacing + (rnd() - 0.5) * 0.05;
          const x = c.x + out.x * ro + tg.x * co;
          const z = c.z + out.z * ro + tg.z * co;
          if (!isWater) {
            if (riverDistance(x, z) < 1.35) continue;
            if (f.kind !== 'beachUmbrella') {
              const loc = locateOnSpiral(x, z);
              if (Math.abs(loc.d1) < 1.48) continue;
              if (this.citySystem && !this.citySystem.isClear(x, z, 0.55)) continue;
            }
          }
          const y = isWater ? this.waterLevelAt(x, z) + 0.01 : heightAt(x, z) - 0.02;
          const sc = baseScale * (0.88 + rnd() * 0.24);
          q.setFromAxisAngle(up, rowAngle + (isWater ? rnd() * 6.28 : (rnd() - 0.5) * 0.18));
          const mat4 = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc, sc, sc));
          let bucket = byKind.get(f.kind);
          if (!bucket) {
            bucket = [];
            byKind.set(f.kind, bucket);
          }
          bucket.push(mat4);
          this.citySystem?.registerFootprint(x, z, f.kind === 'beachUmbrella' ? 0.45 * sc : 0.36 * sc);
        }
      }
    }

    for (const [kind, mats] of byKind) {
      if (mats.length === 0) continue;
      const proto = ensureNonIndexed(PROP_BUILDERS[kind]());
      const sway = SWAY_KINDS.has(kind) ? 0.018 : 0;
      const mat = createDioramaPropMaterial(this.shared, sway);
      const mesh = new THREE.InstancedMesh(proto, mat, mats.length);
      mats.forEach((m4, i) => mesh.setMatrixAt(i, m4));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = this.q.shadows && !NO_SHADOW_KINDS.has(kind);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.props.push({ mesh });
      this.disposables.push(proto, mat);
    }
  }

  /** Rivers, mossy cliff boulders, plunge-pool waterfalls and their mist. */
  private buildWaterways() {
    const bankParts: THREE.BufferGeometry[] = [];
    const bankRnd = mulberry32(607);

    // 1. Savanna Coastal River (RIVERS[0]) + Riverbank wet cobbles & reed rocks
    for (const rv of RIVERS) {
      const pts: THREE.Vector3[] = [];
      const widths: number[] = [];
      const steps = 42;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = riverSample(rv, t);
        const hSurf = heightAt(p.x, p.z);
        if (i > 12 && hSurf < WORLD.SEA_LEVEL - 0.14) break; // merge naturally right at wave swash line
        const y = Math.max(WORLD.SEA_LEVEL + 0.015, hSurf + 0.055);
        pts.push(new THREE.Vector3(p.x, y, p.z));
        widths.push(rv.width * (0.75 + 0.35 * t));
      }
      const ribbon = new FlowRibbon(pts, widths, null, false, 0, 0.7);
      this.scene.add(ribbon.object);
      this.effects.push(ribbon);

      const mouth = pts[pts.length - 1];
      this.emitters.push({ kind: 'spray', x: mouth.x, y: WORLD.SEA_LEVEL, z: mouth.z, biome: 0, count: 8 });

      const tBridge = (0 - rv.from) / (rv.to - rv.from);
      const bridgePt = riverSample(rv, tBridge);
      const nPts = pts.length;
      for (let i = 4; i < nPts - 2; i += 3) {
        const p = pts[i];
        if (Math.hypot(p.x - bridgePt.x, p.z - bridgePt.z) < 1.9) continue;
        const pNext = pts[Math.min(nPts - 1, i + 1)];
        const dx = pNext.x - p.x;
        const dz = pNext.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const halfW = widths[i] * 0.5;
        for (const side of [-1, 1]) {
          if (bankRnd() < 0.36) continue;
          const off = side * (halfW + 0.08 + bankRnd() * 0.26);
          const bx = p.x + nx * off;
          const bz = p.z + nz * off;
          const by = heightAt(bx, bz) - 0.03;
          const sz = 0.16 + bankRnd() * 0.22;
          bankParts.push(
            propGeo.blob(
              bankRnd() < 0.32 ? '#5A6E3A' : bankRnd() < 0.65 ? '#6E6A60' : '#847E72',
              propGeo.mat([bx, by + sz * 0.32, bz], [sz * 1.25, sz * 0.72, sz]),
              Math.floor(bankRnd() * 500),
              2,
              0.22
            )
          );
        }
      }
    }

    // 2. Roaring Amazon Tepui Waterfall (CLIFFS[0]) into Plunge Pool PONDS[4] + Mossy Stone Cliff Crags
    for (const c of CLIFFS) {
      const wf = cliffWaterfall(c);
      const topY = heightAt(wf.top.x, wf.top.z) + 0.06;
      const botY = this.waterLevelAt(wf.bottom.x, wf.bottom.z) + 0.02;
      const pts: THREE.Vector3[] = [];
      const widths: number[] = [];
      const steps = 20;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = lerp(wf.top.x, wf.bottom.x, t);
        const z = lerp(wf.top.z, wf.bottom.z, t);
        const drop = t < 0.18 ? lerp(topY, topY - 0.12, t / 0.18) : lerp(topY - 0.12, botY, ((t - 0.18) / 0.82) ** 1.35);
        pts.push(new THREE.Vector3(x, drop, z));
        widths.push(0.88 + 0.25 * t);
      }
      const fall = new FlowRibbon(pts, widths, null, true, 5, 1.8);
      this.scene.add(fall.object);
      this.effects.push(fall);

      const tg = tangentAt(c.s);
      const side = new THREE.Vector3(tg.x, 0, tg.z);
      const faceO = wf.outward;
      const yaw = Math.atan2(faceO.x, faceO.z);
      let seed = 400;
      for (let u = -c.halfWidth - 0.3; u <= c.halfWidth + 0.31; u += 0.5) {
        const centre = Math.abs(u) < 0.52;
        const rows = 5;
        for (let r = 0; r < rows; r++) {
          const t = r / (rows - 1);
          const off = c.edge + (centre ? -0.42 : -0.08) + (1 - t) * 0.28;
          const q2 = besidePath(c.s, off);
          const px = q2.x + side.x * (u + Math.sin(seed) * 0.1);
          const pz = q2.z + side.z * (u + Math.sin(seed) * 0.1);
          const y = botY + (topY - botY) * t - 0.14;
          const edgeFade = Math.max(0.35, 1 - Math.abs(u) / (c.halfWidth * 2.6));
          const sz = (0.52 + ((seed * 37) % 7) * 0.05) * edgeFade;
          const col = r === rows - 1 && !centre ? '#4E6A3A' : centre ? '#3E4440' : r % 2 ? '#5E605A' : '#6B6A62';
          bankParts.push(
            propGeo.blob(col, propGeo.mat([px, y, pz], [sz * 1.25, sz, sz * 0.9], [0, yaw + u * 0.3, 0]), seed++, 1, 0.28)
          );
        }
        if (!centre) {
          const q3 = besidePath(c.s, c.edge - 0.24);
          bankParts.push(
            propGeo.blob('#3F6A2E', propGeo.mat([q3.x + side.x * u, topY - 0.04, q3.z + side.z * u], [0.48, 0.18, 0.42]), seed++, 1, 0.25)
          );
        }
      }
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.4;
        const px = wf.bottom.x + Math.cos(a) * 0.85 + faceO.x * 0.25;
        const pz = wf.bottom.z + Math.sin(a) * 0.85 + faceO.z * 0.25;
        bankParts.push(propGeo.blob('#4A4E4A', propGeo.mat([px, botY, pz], [0.28, 0.2, 0.26]), seed++, 1, 0.28));
      }

      this.emitters.push({ kind: 'mist', x: wf.bottom.x, y: botY + 0.12, z: wf.bottom.z, biome: 5, count: 24 });
      this.landmarkSpots.push({ x: wf.bottom.x, z: wf.bottom.z, r: 1.35 });
    }

    if (bankParts.length > 0) {
      const bankGeo = mergeGeometries(bankParts, false)!;
      bankParts.forEach((g) => g.dispose());
      bankGeo.computeVertexNormals();
      const bankMat = createDioramaPropMaterial(this.shared, 0, { roughness: 0.52 });
      const bankMesh = new THREE.Mesh(bankGeo, bankMat);
      bankMesh.castShadow = this.q.shadows;
      bankMesh.receiveShadow = true;
      this.scene.add(bankMesh);
      this.disposables.push(bankGeo, bankMat);
    }
  }

  /** Aurora curtains, star dome, particle field, lighthouse beams (already queued). */
  private buildSkyAndParticles() {
    if (this.quality !== 'low') {
      const auroraSpecs: { s0: number; s1: number; colors: [string, string]; lift: number; rOff: number }[] = [
        { s0: 0.75, s1: 0.833, colors: ['#3EF0A0', '#9A6AFF'], lift: 6.5, rOff: 2 },
        { s0: 0.917, s1: 1.0, colors: ['#5AE0FF', '#C07AFF'], lift: 7, rOff: 1.5 },
      ];
      for (const a of auroraSpecs) {
        const start = pathTheta(a.s1);
        const arc = pathTheta(a.s0) - pathTheta(a.s1);
        const r = pathRadius((a.s0 + a.s1) / 2) + a.rOff;
        const aur = new Aurora(new THREE.Vector3(0, pathHeight((a.s0 + a.s1) / 2) + a.lift, 0), r, arc, start, 6, a.colors);
        this.scene.add(aur.object);
        this.effects.push(aur);
      }
    }

    const dot = softDot();
    this.disposables.push(dot);
    this.starDome = new StarDome(dot);
    this.scene.add(this.starDome.object);
    this.effects.push(this.starDome);

    for (const e of this.effects) {
      if (e instanceof LighthouseBeam) this.scene.add(e.object);
    }

    this.particleField = new ParticleField(this.emitters);
    this.scene.add(this.particleField.object);
    this.effects.push(this.particleField);

    // @xthomasms (tinyrj.com) subtle refracting coastline surf, peeling whitewater, swash & surfers
    this.surfSystem = new TinyRjSurfSystem();
    this.scene.add(this.surfSystem.object);
    this.effects.push(this.surfSystem);

    // @xthomasms (tinyrj.com) Kelvin-wake ships, paragliders, sagging catenary cable cars, fountains & scatter-pigeons
    this.lifeSystem = new TinyRjLifeSystem();
    this.scene.add(this.lifeSystem.object);
    this.effects.push(this.lifeSystem);
  }

  /**
   * @xthomasms (tinyrj.com) Post-Processing Pipeline:
   * 1. Multisampled HDR RenderPass
   * 2. Subtle UnrealBloomPass for sunlit water glints, waystone runes, lanterns & snow
   * 3. ACES Filmic OutputPass
   * 4. TinyRJ Pass: Pixel-Grid Quantization (ships.js/fly.js), 1px Dark Illustrator Ink Outlines (#0f1013),
   *    and Dennis Gustafsson's Golden-Angle Spiral Gather Bokeh Tilt-Shift (tiltshift.js)
   */
  private buildPostProcessing() {
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: this.quality === 'high' ? 4 : 0,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.13, 0.42, 0.88);
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.macroLensPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uResolution: { value: new THREE.Vector2(1280, 720) },
        uTiltAmount: { value: 0.65 },
        uFocusUv: { value: new THREE.Vector2(0.5, 0.5) },
        uBokehRadius: { value: 0.0 },
        uInkStrength: { value: this.inkStrength },
        uPixelSize: { value: this.pixelScale },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform float uTiltAmount;
        uniform vec2 uFocusUv;
        uniform float uBokehRadius;
        uniform float uInkStrength;
        uniform float uPixelSize;
        varying vec2 vUv;

        // Golden-angle rotation matrix (137.507764 deg) from @xthomasms tinyrj.com/tiltshift.js
        const mat2 GOLDEN = mat2(-0.73736887, 0.67549029, -0.67549029, -0.73736887);
        // Dark illustrator ink contour (#0f1013) from @xthomasms tinyrj.com/ships.js & tiltshift.js
        const vec3 INK = vec3(0.059, 0.067, 0.075);

        float luma(vec3 c) {
          return dot(c, vec3(0.299, 0.587, 0.114));
        }

        float cocAt(vec2 uv, float baseTilt, float maxR) {
          float dy = abs(uv.y - uFocusUv.y) * 1.65;
          float dx = abs(uv.x - uFocusUv.x) * 0.18;
          float d = length(vec2(dx, dy));
          float autoEdge = smoothstep(0.37, 0.50, abs(uv.y - 0.5)) * baseTilt * 1.75;
          float manualBokeh = smoothstep(0.26, 0.65, d) * maxR;
          return max(autoEdge, manualBokeh);
        }

        void main() {
          vec2 res = max(uResolution, vec2(1.0));
          vec2 pxStep = max(vec2(1.0), vec2(uPixelSize)) / res;
          vec2 uv = uPixelSize > 1.01 ? (floor(vUv / pxStep) + 0.5) * pxStep : vUv;

          vec4 base = texture2D(tDiffuse, uv);
          vec3 col = base.rgb;

          // 1. Golden-Angle Spiral Gather Bokeh Tilt-Shift (tinyrj.com/tiltshift.js)
          float c0 = cocAt(uv, uTiltAmount, uBokehRadius);
          if (c0 > 0.35) {
            vec3 acc = col;
            float wSum = 1.0;
            vec2 dir = vec2(1.0, 0.0);
            const int TAPS = 24;
            for (int i = 1; i <= TAPS; i++) {
              dir = GOLDEN * dir;
              float t = sqrt(float(i) / float(TAPS));
              float r = t * c0;
              vec2 suv = uv + dir * (r / res);
              vec3 sCol = texture2D(tDiffuse, suv).rgb;
              float scoc = cocAt(suv, uTiltAmount, uBokehRadius);
              float w = clamp(0.65 + 0.35 * (scoc / max(0.5, c0)), 0.25, 1.0);
              acc += sCol * w;
              wSum += w;
            }
            col = acc / wSum;
          } else {
            // Crisp focal plane micro-contrast clarity in the sharp zone
            vec3 nN = texture2D(tDiffuse, uv + vec2(0.0, pxStep.y)).rgb;
            vec3 nS = texture2D(tDiffuse, uv - vec2(0.0, pxStep.y)).rgb;
            vec3 nE = texture2D(tDiffuse, uv + vec2(pxStep.x, 0.0)).rgb;
            vec3 nW = texture2D(tDiffuse, uv - vec2(pxStep.x, 0.0)).rgb;
            vec3 avg4 = (nN + nS + nE + nW) * 0.25;
            col += (col - avg4) * 0.14;
          }

          // 2. @xthomasms 1px Illustrator Silhouette & Elevation-Jump Ink Line (tiltshift.js ink() & ships.js blit)
          if (uInkStrength > 0.01) {
            float l0 = luma(base.rgb);
            float lo = l0;
            float hi = l0;
            vec3 minCol = base.rgb;
            vec3 maxCol = base.rgb;
            for (int dy = -1; dy <= 1; dy++) {
              for (int dx = -1; dx <= 1; dx++) {
                if (dx == 0 && dy == 0) continue;
                vec3 nc = texture2D(tDiffuse, uv + vec2(float(dx), float(dy)) * pxStep).rgb;
                float nl = luma(nc);
                lo = min(lo, nl);
                hi = max(hi, nl);
                minCol = min(minCol, nc);
                maxCol = max(maxCol, nc);
              }
            }
            float chromaJump = length(maxCol - minCol);
            float lumaJump = hi - lo;
            float edge = smoothstep(0.16, 0.35, lumaJump * 0.78 + chromaJump * 0.52);
            // Ink only on the darker/far side of the silhouette edge so foreground stays crisp
            float darkSide = smoothstep(0.50, 0.12, (l0 - lo) / max(0.001, hi - lo));
            // Fade ink out inside blurry bokeh zones (tiltshift.js line 179)
            float sharpMask = clamp(1.0 - c0 / 4.2, 0.0, 1.0);
            float inkAmt = edge * darkSide * sharpMask * uInkStrength * 0.62;
            col = mix(col, INK, inkAmt);
          }

          // 3. Natural optical lens vignette + soft anti-blowout ceiling
          vec2 vc = (vUv - 0.5) * vec2(1.08, 0.96);
          float vig = 1.0 - smoothstep(0.42, 0.92, length(vc)) * 0.10;
          col = min(col * vig, vec3(0.96));

          gl_FragColor = vec4(max(col, vec3(0.0)), base.a);
        }
      `,
    });
    this.composer.addPass(this.macroLensPass);
    this.disposables.push(rt, this.bloomPass, outputPass, this.macroLensPass);
  }

  // -------------------------------------------------------------------------
  // Creatures
  // -------------------------------------------------------------------------

  private walkers: {
    mesh: THREE.InstancedMesh;
    shadowMesh: THREE.InstancedMesh;
    items: { cx: number; cz: number; r: number; speed: number; phase: number; hop: number; scale: number; biome: number; graze: number }[];
  }[] = [];

  private buildCreatures() {
    const rnd = mulberry32(8080);

    // 1. Biome Wildlife Herds (Giraffes, Zebras, Elephants, Camels, Horses, Pandas, Capybaras, Kangaroos, Llamas, Penguins...)
    const byKind = new Map<
      WalkerKind,
      { cx: number; cz: number; r: number; speed: number; phase: number; hop: number; scale: number; biome: number; graze: number }[]
    >();
    for (const h of HERDS) {
      const home = besidePath(h.s, h.offset);
      let list = byKind.get(h.kind);
      if (!list) {
        list = [];
        byKind.set(h.kind, list);
      }
      for (let i = 0; i < h.count; i++) {
        list.push({
          cx: home.x + (h.caravan ? 0 : (rnd() - 0.5) * 0.6),
          cz: home.z + (h.caravan ? 0 : (rnd() - 0.5) * 0.6),
          r: h.radius * (h.caravan ? 1 : 0.7 + rnd() * 0.6),
          speed: h.speed * (h.caravan ? 1 : (rnd() < 0.5 ? 1 : -1) * (0.85 + rnd() * 0.3)),
          phase: h.caravan ? (i / h.count) * 1.4 : rnd() * Math.PI * 2,
          hop: h.hop ?? 0,
          scale: (h.scale ?? 1) * (0.9 + rnd() * 0.2),
          biome: h.biome,
          graze: h.caravan ? 0 : rnd(),
        });
      }
    }

    const walkerMat = createDioramaPropMaterial(this.shared, 0, { roughness: 0.72 });
    const shadowGeo = new THREE.CircleGeometry(1, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#18202E',
      transparent: true,
      opacity: this.q.shadows ? 0.16 : 0.34,
      depthWrite: false,
    });
    this.disposables.push(walkerMat, shadowGeo, shadowMat);

    byKind.forEach((items, kind) => {
      const g = ensureNonIndexed(WALKER_BUILDERS[kind]());
      g.computeVertexNormals();
      const mesh = new THREE.InstancedMesh(g, walkerMat, items.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = this.q.shadows;
      mesh.receiveShadow = true;
      const shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, items.length);
      shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      shadowMesh.renderOrder = 2;
      this.scene.add(mesh, shadowMesh);
      this.walkers.push({ mesh, shadowMesh, items });
      this.disposables.push(g);
    });

    // 2. Flocks (soaring coastal seagulls, macaws, cranes & Andean condors)
    for (const f of FLOCKS) {
      const home = besidePath(f.s, f.offset);
      const baseY = pathHeight(f.s) + f.altitude;
      const birds: FlockInstance[] = [];
      for (let i = 0; i < f.count; i++) {
        birds.push({
          cx: home.x + (rnd() - 0.5) * 0.6,
          cy: baseY + (rnd() - 0.5) * 0.8,
          cz: home.z + (rnd() - 0.5) * 0.6,
          radius: f.radius * (0.75 + rnd() * 0.5),
          speed: f.speed * (0.92 + rnd() * 0.16),
          phase: rnd() * 0.9,
          flap: f.flap * (0.9 + rnd() * 0.2),
          biome: f.biome,
          color: new THREE.Color(f.colors[i % f.colors.length]),
        });
      }
      const g = birdGeometry(f.span * 0.55);
      const mesh = createFlockMesh(g, birds, this.shared);
      mesh.userData.flock = true;
      this.scene.add(mesh);
      this.disposables.push(g, mesh.material as THREE.Material);
    }
  }

  private updateCreatures(dt: number) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const locks = this.shared.uLocks.value;
    // Only animate creatures reasonably close to the camera target (cheap LOD)
    const cx = this.cameraTarget.x;
    const cz = this.cameraTarget.z;
    const near2 = this.zoom > 0.5 ? Infinity : 30 * 30;
    for (const w of this.walkers) {
      let dirty = false;
      w.items.forEach((it, i) => {
        const vis = 1 - (locks[it.biome] ?? 0);
        const far = (it.cx - cx) ** 2 + (it.cz - cz) ** 2 > near2;
        if (far && w.mesh.userData.init) return;
        // Grazers pause now and then
        const go = it.graze > 0 ? Math.max(0, Math.sin(this.time * 0.25 + it.graze * 20)) : 1;
        it.phase += it.speed * dt * (0.25 + go * 0.75);
        const a = it.phase;
        const x = it.cx + Math.cos(a) * it.r;
        const z = it.cz + Math.sin(a) * it.r * 0.8;
        const dx = -Math.sin(a) * Math.sign(it.speed);
        const dz = Math.cos(a) * 0.8 * Math.sign(it.speed);
        const yGround = heightAt(x, z);
        const hopLift = it.hop > 0 ? Math.abs(Math.sin(a * 9)) * it.hop * go : Math.abs(Math.sin(this.time * 6 + it.graze * 9)) * 0.008 * go;
        const y = yGround + hopLift;
        q.setFromAxisAngle(up, Math.atan2(-dz, dx));
        pos.set(x, y, z);
        const s = it.scale;
        scl.set(s, s, s);
        m.compose(pos, q, scl);
        w.mesh.setMatrixAt(i, m);
        const shScale = (s * 0.26) / (1 + hopLift * 1.8);
        pos.set(x, yGround + 0.025, z);
        scl.set(shScale * 1.25, 1, shScale * 0.9);
        m.compose(pos, q, scl);
        w.shadowMesh.setMatrixAt(i, m);
        dirty = true;
      });
      w.mesh.userData.init = true;
      if (dirty) {
        w.mesh.instanceMatrix.needsUpdate = true;
        w.shadowMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private buildScatter() {
    // Rich instanced low-flora & geological scatter (savanna grass, cape fynbos & proteas, jungle ferns,
    // alpine tussock, red ironstone rocks, termite mounds, haystacks, logs, bamboo & glacial ice shards)
    // avoiding roads, rivers, ponds, sandy coastal beaches, and building/landmark footprints.
    const rnd = mulberry32(42);
    const w = new Float32Array(BIOME_COUNT);
    type Inst = { m: THREE.Matrix4; c: THREE.Color };
    const byKind = new Map<PropKind, Inst[]>();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scl = new THREE.Vector3();
    // Canopy archetypes already handled by TinyRjCitySystem trees stay lighter here so scatter emphasizes ground cover
    const CITY_CANOPY_OVERLAP = new Set<PropKind>([
      'acacia', 'olive', 'cypress', 'palm', 'jungleTree', 'redwood', 'spruce', 'snowSpruce',
    ]);

    for (let i = 0; i < this.q.scatter; i++) {
      const r = Math.sqrt(rnd()) * 41.0;
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const smp = sampleWorld(x, z, w);
      if (smp.h < WORLD.SEA_LEVEL + 0.45) continue; // preserve sandy coastline beaches
      if (smp.pathDist < 1.55) continue;
      if (this.citySystem && !this.citySystem.isClear(x, z, 0.9)) continue;

      let blocked = false;
      for (const l of this.landmarkSpots) {
        if ((x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      for (const p of PONDS) {
        if ((x - p.x) ** 2 + (z - p.z) ** 2 < (p.radius + 0.72) ** 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      let u = rnd();
      let b = 0;
      for (let k = 0; k < BIOME_COUNT; k++) {
        u -= w[k];
        if (u <= 0) {
          b = k;
          break;
        }
      }
      const table = BIOME_SCATTER[b];
      if (rnd() > table.density * 0.72) continue;
      const total = table.entries.reduce((acc, e) => acc + e.weight, 0);
      let pick = rnd() * total;
      let entry = table.entries[0];
      for (const e of table.entries) {
        pick -= e.weight;
        if (pick <= 0) {
          entry = e;
          break;
        }
      }
      if (CITY_CANOPY_OVERLAP.has(entry.kind) && rnd() < 0.78) continue;

      const s = lerp(entry.scale[0], entry.scale[1], rnd());
      const tilt = SWAY_KINDS.has(entry.kind) ? 0.06 : 0.14;
      euler.set((rnd() - 0.5) * tilt, rnd() * Math.PI * 2, (rnd() - 0.5) * tilt);
      quat.setFromEuler(euler);
      pos.set(x, smp.h - 0.035 * s, z);
      scl.set(s, s, s);
      const m = new THREE.Matrix4().compose(pos, quat, scl);
      const vary = 0.88 + rnd() * 0.22;
      const c = entry.tint ? new THREE.Color(entry.tint).multiplyScalar(vary * 1.1) : new THREE.Color(vary, vary, vary);
      let bucket = byKind.get(entry.kind);
      if (!bucket) {
        bucket = [];
        byKind.set(entry.kind, bucket);
      }
      bucket.push({ m, c });
    }

    for (const [kind, list] of byKind) {
      const geo = ensureNonIndexed(PROP_BUILDERS[kind]());
      const sway = SWAY_KINDS.has(kind) ? (kind === 'grass' ? 0.042 : kind === 'bamboo' ? 0.018 : 0.014) : 0;
      const mat = createDioramaPropMaterial(this.shared, sway, {
        roughness: kind === 'iceShard' || kind === 'serac' ? 0.34 : 0.78,
        inkScale: NO_SHADOW_KINDS.has(kind) ? 0.55 : 0.85,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => {
        mesh.setMatrixAt(i, it.m);
        mesh.setColorAt(i, it.c);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = this.q.shadows && !NO_SHADOW_KINDS.has(kind);
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
      this.props.push({ mesh });
      this.disposables.push(geo, mat);
    }
  }

  private buildWaystones() {
    const total = BIOME_COUNT * STONES_PER_BIOME;
    const geo = ensureNonIndexed(waystoneGeometry());
    const stoneMat = createDioramaPropMaterial(this.shared, 0, { roughness: 0.88 });
    const stones = new THREE.InstancedMesh(geo, stoneMat, total);
    const glowGeo = new THREE.SphereGeometry(0.075, 10, 8);
    const glowMat = new THREE.MeshBasicMaterial({ color: '#FFD08A', toneMapped: false });
    this.stoneGlow = new THREE.InstancedMesh(glowGeo, glowMat, total);
    const m = new THREE.Matrix4();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let b = 0; b < BIOME_COUNT; b++) {
      for (let j = 0; j < STONES_PER_BIOME; j++) {
        const k = b * STONES_PER_BIOME + j;
        const s = (b + (j + 0.5) / STONES_PER_BIOME) / BIOME_COUNT;
        const roadEdge = s < 0.175 ? 1.54 : b === 2 || b === 6 || b === 8 ? 1.30 : 0.96;
        let p = besidePath(s, -roadEdge);
        if (riverDistance(p.x, p.z) < 1.35) {
          p = besidePath(s, roadEdge);
        }
        const y = Math.max(WORLD.SEA_LEVEL + 0.08, pathHeight(s) + 0.01);
        m.makeScale(0.78, 0.78, 0.78);
        m.setPosition(p.x, y - 0.02, p.z);
        stones.setMatrixAt(k, m);
        this.stonePositions.push(new THREE.Vector3(p.x, y + 0.33, p.z));
        this.stoneGlow.setMatrixAt(k, zero);
      }
    }
    stones.castShadow = this.q.shadows;
    stones.receiveShadow = true;
    this.scene.add(stones, this.stoneGlow);

    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(total * 3), 3));
    haloGeo.setDrawRange(0, 0);
    const haloTex = softDot();
    const haloMat = new THREE.PointsMaterial({
      size: 1.1,
      map: haloTex,
      color: '#FFB860',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.stoneHalo = new THREE.Points(haloGeo, haloMat);
    this.stoneHalo.frustumCulled = false;
    this.scene.add(this.stoneHalo);

    // Player banner
    this.flag = new THREE.Group();
    this.flag.visible = true;
    this.flag.scale.setScalar(1.12);
    const fg = flagGeometry('#C2362E');
    const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    const flagMesh = new THREE.Mesh(fg, fm);
    flagMesh.castShadow = this.q.shadows;
    this.flag.add(flagMesh);
    if (this.quality !== 'low') {
      this.flagLight = new THREE.PointLight('#FFB060', 6, 6, 1.6);
      this.flagLight.position.set(0, 1.1, 0);
      this.flag.add(this.flagLight);
    }
    this.scene.add(this.flag);

    // 3D Biome Focus Ring (subtle rotating compass halo around the active biome anchor)
    const ringGeo = new THREE.PlaneGeometry(3.4, 3.4);
    ringGeo.rotateX(-Math.PI / 2);
    this.focusRingMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.shared.uTime,
        uColor: { value: new THREE.Color('#E8824C') },
        uAlpha: { value: 0.75 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float pulse = 0.85 + 0.15 * sin(uTime * 3.0);
          float outerRing = (1.0 - smoothstep(0.035, 0.095, abs(r - 0.84))) * pulse;
          float innerRing = 1.0 - smoothstep(0.025, 0.075, abs(r - 0.60));
          float ticks = smoothstep(0.35, 0.75, sin(ang * 12.0 + uTime * 1.4));
          float ringMask = outerRing * (0.72 + 0.28 * ticks) + innerRing * 0.42;
          float softCore = exp(-r * r * 5.2) * 0.22;
          float alpha = clamp((ringMask + softCore) * uAlpha, 0.0, 0.92);
          vec3 linCol = pow(max(uColor, vec3(0.0)), vec3(2.2)) * 1.35;
          gl_FragColor = vec4(linCol, alpha);
        }
      `,
    });
    this.focusRing = new THREE.Mesh(ringGeo, this.focusRingMat);
    this.focusRing.renderOrder = 4;
    this.scene.add(this.focusRing);

    this.disposables.push(geo, stoneMat, glowGeo, glowMat, haloGeo, haloTex, haloMat, fg, fm, ringGeo, this.focusRingMat);
  }

  /**
   * Soft radial contact-shadow decals under landmarks and trees (Bruno Simon / miniature diorama technique).
   * Oriented parallel to the local terrain normal so props feel grounded even when real-time shadows are off.
   */
  private buildContactShadows() {
    if (this.contactShadows.length === 0) return;
    const shadowTex = makeCanvasTexture(64, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(18, 12, 8, 0.42)');
      g.addColorStop(0.55, 'rgba(18, 12, 8, 0.20)');
      g.addColorStop(1, 'rgba(18, 12, 8, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
    const discGeo = new THREE.CircleGeometry(1, 14);
    discGeo.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const inst = new THREE.InstancedMesh(discGeo, discMat, this.contactShadows.length);
    const m = new THREE.Matrix4();
    const qSlope = new THREE.Quaternion();
    const qYaw = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const eps = 0.25;
    this.contactShadows.forEach((cs, i) => {
      const hC = heightAt(cs.x, cs.z);
      const hX = heightAt(cs.x + eps, cs.z);
      const hZ = heightAt(cs.x, cs.z + eps);
      nrm.set(-(hX - hC) / eps, 1, -(hZ - hC) / eps).normalize();
      qSlope.setFromUnitVectors(up, nrm);
      qYaw.setFromAxisAngle(up, cs.rot);
      qSlope.multiply(qYaw);
      pos.set(cs.x, hC + 0.025, cs.z);
      scl.set(cs.rx, 1, cs.rz);
      m.compose(pos, qSlope, scl);
      inst.setMatrixAt(i, m);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.renderOrder = 1;
    this.scene.add(inst);
    this.disposables.push(discGeo, discMat, shadowTex);
  }

  private buildClouds() {
    const tex = cloudTex();
    this.disposables.push(tex);
    const rnd = mulberry32(1234);
    for (let b = 0; b < BIOME_COUNT; b++) {
      const sprites: THREE.Sprite[] = [];
      const base: number[] = [];
      const { s0, s1 } = biomeRange(b);
      const count = this.quality === 'low' ? 4 : 7;
      for (let i = 0; i < count; i++) {
        const s = lerp(s0, s1, (i + rnd()) / count);
        const p = besidePath(s, (rnd() - 0.5) * 5);
        const mat = new THREE.SpriteMaterial({ map: tex, color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false, fog: true });
        const sp = new THREE.Sprite(mat);
        const sc = 6 + rnd() * 5;
        sp.scale.set(sc, sc * 0.6, 1);
        sp.position.set(p.x, pathHeight(s) + 1.8 + rnd() * 2.2, p.z);
        sp.visible = false;
        sp.renderOrder = 5;
        this.scene.add(sp);
        sprites.push(sp);
        base.push(sp.position.y);
        this.disposables.push(mat);
      }
      this.clouds.push({ sprites, base });
    }
  }

  private buildParticles() {
    const count = this.q.particles;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    this.particlePhase = new Float32Array(count);
    const rnd = mulberry32(99);
    for (let i = 0; i < count; i++) this.particlePhase[i] = rnd() * Math.PI * 2;
    const tex = softDot();
    this.particleMat = new THREE.PointsMaterial({
      size: 0.1,
      map: tex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
      opacity: 0.8,
    });
    this.particles = new THREE.Points(geo, this.particleMat);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
    this.disposables.push(geo, tex, this.particleMat);
    this.resetParticles(BIOMES[0].atmosphere.particle);
  }

  private resetParticles(kind: AmbientParticle) {
    this.particleKind = kind;
    const preset = PARTICLES[kind];
    this.particleMat.size = preset.size;
    this.particleMat.blending = preset.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.particleMat.needsUpdate = true;
    const pos = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
    const center = this.cameraTarget;
    const rnd = Math.random;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, center.x + (rnd() - 0.5) * 22, center.y + lerp(preset.yMin, preset.yMax, rnd()), center.z + (rnd() - 0.5) * 22);
    }
    pos.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Progress / state
  // -------------------------------------------------------------------------

  setProgress(p: WorldProgress) {
    const first = this.progress === null;
    this.progress = p;
    for (let i = 0; i < BIOME_COUNT; i++) {
      // Subtle cool twilight desaturation on locked biomes without obscuring buildings
      this.lockTarget[i] = p.unlocked[i] ? 0 : 0.30;
      if (first) this.shared.uLocks.value[i] = this.lockTarget[i];
    }

    // Light waystones
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const haloPos = this.stoneHalo.geometry.getAttribute('position') as THREE.BufferAttribute;
    let lit = 0;
    let currentStone = -1;
    for (let b = 0; b < BIOME_COUNT; b++) {
      const f = p.unlocked[b] ? p.fraction[b] : 0;
      for (let j = 0; j < STONES_PER_BIOME; j++) {
        const k = b * STONES_PER_BIOME + j;
        const on = f >= STONE_THRESHOLDS[j] - 1e-9;
        if (on) {
          const v = this.stonePositions[k];
          this.stoneGlow.setMatrixAt(k, new THREE.Matrix4().makeTranslation(v.x, v.y, v.z));
          haloPos.setXYZ(lit++, v.x, v.y, v.z);
        } else {
          this.stoneGlow.setMatrixAt(k, zero);
          if (b === p.current && currentStone < 0) currentStone = k;
        }
      }
    }
    if (currentStone < 0) currentStone = Math.min(BIOME_COUNT * STONES_PER_BIOME - 1, p.current * STONES_PER_BIOME + STONES_PER_BIOME - 1);
    this.currentStoneIndex = currentStone;
    this.stoneGlow.instanceMatrix.needsUpdate = true;
    haloPos.needsUpdate = true;
    this.stoneHalo.geometry.setDrawRange(0, lit);

    // Banner at the next unlit stone of the current biome
    const b = Math.floor(currentStone / STONES_PER_BIOME);
    const j = currentStone % STONES_PER_BIOME;
    const s = (b + (j + 0.5) / STONES_PER_BIOME) / BIOME_COUNT;
    const fp = besidePath(s - 0.003, WORLD.PATH_HALF_WIDTH * 0.2);
    const flagY = Math.max(WORLD.SEA_LEVEL + 0.12, pathHeight(s) + 0.04);
    this.flag.visible = true;
    this.flagBase.set(fp.x, flagY, fp.z);
    this.flag.position.copy(this.flagBase);
    const mesh = this.flag.children[0] as THREE.Mesh;
    const accent = new THREE.Color(BIOMES[b].palette.accent);
    const geo = mesh.geometry as THREE.BufferGeometry;
    const fresh = flagGeometry('#' + accent.getHexString());
    geo.setAttribute('color', fresh.getAttribute('color'));
    fresh.dispose();

    if (first) {
      // Frame the current biome's level badge (biomeRange(b).mid) on initial entry
      // rather than the very edge of the spiral coast path (s ≈ 0.005).
      const sFocus = j === 0 ? biomeRange(b).mid : s;
      const sp = b === BIOME_COUNT - 1 && j === 0 ? { x: 0, z: 0 } : pathXZ(sFocus);
      const focusY = b === BIOME_COUNT - 1 && j === 0 ? heightAt(0, 0) + 0.12 : pathHeight(sFocus) + 0.12;
      this.sCam = this.sTarget = sFocus;
      this.camX = this.targetX = sp.x;
      this.camZ = this.targetZ = sp.z;
      this.velX = this.velZ = 0;
      this.manualPanActive = false;
      this.focusIndex = b;
      this.focusRingTarget.set(sp.x, focusY, sp.z);
      this.focusRingPos.copy(this.focusRingTarget);
      this.focusRing.position.copy(this.focusRingPos);
    }
  }

  private clampTarget() {
    const maxR = lerp(42, 24, smoothstep(0.55, 1.0, this.zoomTarget));
    const r = Math.hypot(this.targetX, this.targetZ);
    if (r > maxR && r > 1e-4) {
      const k = maxR / r;
      this.targetX *= k;
      this.targetZ *= k;
    }
  }

  /** Path parameter of the player's current position (centers on biome badge when fresh). */
  getPlayerS(): number {
    if (this.currentStoneIndex < 0) return biomeRange(0).mid;
    const b = Math.floor(this.currentStoneIndex / STONES_PER_BIOME);
    const j = this.currentStoneIndex % STONES_PER_BIOME;
    if (j === 0) return biomeRange(b).mid;
    return (b + (j + 0.5) / STONES_PER_BIOME) / BIOME_COUNT;
  }

  private startGlideTo(endX: number, endZ: number, endS: number, endZoom: number) {
    const dist = Math.hypot(endX - this.camX, endZ - this.camZ);
    if (dist < 0.25 && Math.abs(endZoom - this.zoom) < 0.01) {
      this.camGlide = null;
      return;
    }
    const duration = Math.max(0.85, Math.min(1.55, 0.78 + dist / 46));
    const arcLift = dist > 14 ? Math.min(0.22, (dist - 14) * 0.008) : 0;
    this.camGlide = {
      startX: this.camX,
      startZ: this.camZ,
      endX,
      endZ,
      startZoom: this.zoom,
      endZoom,
      startS: this.sCam,
      endS,
      arcLift,
      elapsed: 0,
      duration,
    };
  }

  focusBiome(index: number, s?: number) {
    const r = biomeRange(index);
    const sUse = s ?? r.mid;
    const p = index === BIOME_COUNT - 1 && s === undefined ? { x: 0, z: 0 } : pathXZ(sUse);
    this.sTarget = sUse;
    this.targetX = p.x;
    this.targetZ = p.z;
    this.velX = 0;
    this.velZ = 0;
    this.manualPanActive = false;
    const nextZoom = this.zoomTarget > 0.55 ? 0.42 : this.zoomTarget;
    this.zoomTarget = nextZoom;
    this.startGlideTo(p.x, p.z, sUse, nextZoom);
  }

  focusPlayer() {
    const s = this.getPlayerS();
    const p = pathXZ(s);
    this.sTarget = s;
    this.targetX = p.x;
    this.targetZ = p.z;
    this.velX = 0;
    this.velZ = 0;
    this.manualPanActive = false;
    this.zoomTarget = 0.42;
    this.startGlideTo(p.x, p.z, s, 0.42);
  }

  /** Jump directly to a world coordinate (used by the interactive minimap). */
  panToWorld(wx: number, wz: number) {
    this.camGlide = null;
    this.targetX = wx;
    this.targetZ = wz;
    this.clampTarget();
    this.velX = 0;
    this.velZ = 0;
    this.manualPanActive = true;
  }

  getViewportState() {
    return {
      x: this.cameraTarget.x,
      z: this.cameraTarget.z,
      zoom: this.zoom,
      halfH: this.orthoHalfHeight(),
      aspect: this.orthoAspect,
    };
  }

  zoomBy(delta: number) {
    this.zoomTarget = Math.min(1, Math.max(0, this.zoomTarget + delta));
    this.clampTarget();
  }

  getZoom(): number {
    return this.zoomTarget;
  }

  /** @xthomasms (tinyrj.com) Tilt-Shift & Pixel-Crisp controls */
  setTiltShift(enabled: boolean, blur = 6.5) {
    this.tiltShiftEnabled = enabled;
    this.tiltShiftBlur = blur;
  }

  setPixelScale(scale: number) {
    this.pixelScale = Math.max(1.0, Math.min(3.5, scale));
    if (this.surfSystem) {
      this.surfSystem.pixelScale = Math.max(1.5, scale * 1.15);
    }
  }

  setInkStrength(strength: number) {
    this.inkStrength = Math.max(0, Math.min(1, strength));
  }

  getTinyRjState() {
    return {
      tiltShiftEnabled: this.tiltShiftEnabled,
      tiltShiftBlur: this.tiltShiftBlur,
      pixelScale: this.pixelScale,
      inkStrength: this.inkStrength,
    };
  }

  setLightingMood(mood: LightingMood) {
    this.lightingMood = mood;
  }

  getLightingMood(): LightingMood {
    return this.lightingMood;
  }

  setOverview(overview: boolean) {
    this.velX = 0;
    this.velZ = 0;
    this.manualPanActive = false;
    if (overview) {
      this.targetX = 0;
      this.targetZ = 0;
      this.zoomTarget = 0.92;
    } else {
      const p = pathXZ(this.sTarget);
      this.targetX = p.x;
      this.targetZ = p.z;
      this.zoomTarget = 0.16;
    }
  }

  advanceCruise(ds: number, targetZoom: number) {
    this.sTarget = (this.sTarget + ds + 1) % 1;
    const p = pathXZ(this.sTarget);
    this.targetX = p.x;
    this.targetZ = p.z;
    this.velX = 0;
    this.velZ = 0;
    this.manualPanActive = false;
    this.zoomTarget = lerp(this.zoomTarget, targetZoom, 0.06);
  }

  getBiomeScreenMarkers(): BiomeScreenMarker[] {
    const w = this.canvas.clientWidth || window.innerWidth || 1280;
    const h = this.canvas.clientHeight || window.innerHeight || 720;
    this.camera.updateMatrixWorld();
    const out: BiomeScreenMarker[] = [];
    for (let i = 0; i < BIOME_COUNT; i++) {
      let px: number;
      let pz: number;
      let y: number;
      if (i === BIOME_COUNT - 1) {
        px = 0;
        pz = 0;
        y = heightAt(0, 0) + 1.6;
      } else {
        const { mid } = biomeRange(i);
        const p = pathXZ(mid);
        px = p.x;
        pz = p.z;
        y = pathHeight(mid) + 1.85;
      }
      this.projTmp.set(px, y, pz).project(this.camera);
      const sx = (this.projTmp.x * 0.5 + 0.5) * w;
      const sy = (-this.projTmp.y * 0.5 + 0.5) * h;
      const visible =
        this.projTmp.z >= -1 &&
        this.projTmp.z <= 1 &&
        sx >= -40 &&
        sx <= w + 40 &&
        sy >= -20 &&
        sy <= h + 20;
      out.push({ index: i, x: sx, y: sy, visible });
    }
    return out;
  }

  /** Swoop the camera down onto the path, then run `cb` (used when entering a crossword). */
  diveIn(cb: () => void) {
    if (this.diveCb) return;
    this.preDiveZoom = this.zoomTarget;
    this.zoomTarget = 0;
    this.diveCb = cb;
    this.diveT = 0;
  }

  setActive(active: boolean) {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      this.diveCb = null;
      this.diveT = 0;
      if (this.zoomTarget < 0.05) {
        this.zoomTarget = Math.max(0.14, Math.min(0.42, this.preDiveZoom));
      }
      this.clock.getDelta();
      this.loop();
    } else {
      cancelAnimationFrame(this.raf);
    }
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  private onPointerDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.dragStart = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      this.velX = 0;
      this.velZ = 0;
      this.lastMoveT = performance.now();
    } else if (this.pointers.size === 2) {
      this.camGlide = null;
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchZoom = this.zoomTarget;
      this.dragStart.moved = 999;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.targetFocusUv.set(
        Math.max(0.15, Math.min(0.85, (e.clientX - rect.left) / rect.width)),
        Math.max(0.25, Math.min(0.75, 1.0 - (e.clientY - rect.top) / rect.height))
      );
    }
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.dragStart.moved += Math.abs(dx) + Math.abs(dy);
      const h = this.canvas.clientHeight || 800;
      const worldPerPx = (2 * this.orthoHalfHeight()) / h;
      // Convert screen drag (dx, dy) into exact isometric ground-plane XZ pan for offset (-25.8, 56.5, 67.5)
      const moveRight = -dx * worldPerPx;
      const moveUp = (dy * worldPerPx) / 0.61595;
      const dWx = moveRight * 0.9341 + moveUp * 0.3570;
      const dWz = moveRight * 0.3570 - moveUp * 0.9341;
      this.camGlide = null;
      this.targetX += dWx;
      this.targetZ += dWz;
      this.clampTarget();
      this.manualPanActive = true;

      const now = performance.now();
      const dt = Math.max(1, now - this.lastMoveT) / 1000;
      this.velX = lerp(this.velX, dWx / dt, 0.4);
      this.velZ = lerp(this.velZ, dWz / dt, 0.4);
      this.lastMoveT = now;
    } else if (this.pointers.size === 2 && this.pinchStart > 0) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.zoomTarget = Math.min(1, Math.max(0, this.pinchZoom + (this.pinchStart / d - 1) * 0.6));
      this.clampTarget();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const had = this.pointers.has(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!had) return;
    if (this.pointers.size === 0) {
      const dt = performance.now() - this.dragStart.t;
      if (this.dragStart.moved < 9 && dt < 450) {
        this.velX = 0;
        this.velZ = 0;
        this.handleTap(e.clientX, e.clientY);
      } else if (performance.now() - this.lastMoveT > 90) {
        this.velX = 0;
        this.velZ = 0;
      }
    }
    if (this.pointers.size < 2) this.pinchStart = 0;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.camGlide = null;
    this.zoomTarget = Math.min(1, Math.max(0, this.zoomTarget + e.deltaY * 0.0011));
    this.clampTarget();
  };

  private attachInput() {
    const c = this.canvas;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', this.onPointerDown);
    c.addEventListener('pointermove', this.onPointerMove);
    c.addEventListener('pointerup', this.onPointerUp);
    c.addEventListener('pointercancel', this.onPointerUp);
    c.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private handleTap(cx: number, cy: number) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.terrain, false);
    if (!hits.length) return;
    const p = hits[0].point;
    // @xthomasms (tinyrj.com/life.js) poke: scatter nearby plaza pigeons when tapped!
    this.lifeSystem?.poke(p.x, p.z);
    const loc = locateOnSpiral(p.x, p.z);
    let s: number;
    let biome: number;
    if (loc.s1 >= -0.02 && loc.s1 <= 1.02 && Math.abs(loc.d1) < 6.5) {
      s = Math.min(1, Math.max(0, loc.s1));
      biome = biomeOfS(s);
    } else {
      biome = biomeAt(p.x, p.z);
      s = biomeRange(biome).mid;
    }
    this.sTarget = s;
    const tp = biome === BIOME_COUNT - 1 ? { x: 0, z: 0 } : pathXZ(s);
    this.targetX = tp.x;
    this.targetZ = tp.z;
    this.velX = 0;
    this.velZ = 0;
    this.manualPanActive = false;
    if (this.zoomTarget > 0.5) this.zoomTarget = 0.18;
    this.cb.onTapBiome?.(biome);
  }

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------

  private cameraTarget = new THREE.Vector3();
  private portrait = false;

  /** Orthographic frustum half-height in world meters (tight biome close-up to full 12-biome island overview). */
  private orthoHalfHeight(): number {
    const near = this.portrait ? 8.4 : 6.4;
    const far = this.portrait ? 44.0 : 38.5;
    return lerp(near, far, Math.pow(this.zoom, 1.12));
  }

  private cameraDistance(): number {
    return Math.hypot(-25.8, 56.5, 67.5);
  }

  private updateOrthoFrustum() {
    const halfH = this.orthoHalfHeight();
    const halfW = halfH * this.orthoAspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  private handleResize() {
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.pixelRatio);
    this.composer?.setSize(w, h);
    if (this.macroLensPass) {
      (this.macroLensPass.uniforms.uResolution.value as THREE.Vector2).set(w * this.pixelRatio, h * this.pixelRatio);
    }
    this.orthoAspect = w / Math.max(1, h);
    this.portrait = this.orthoAspect < 0.9;
    this.updateOrthoFrustum();
    this.particleField?.setViewportScale(h * this.pixelRatio, 40);
  }

  private applyAtmosphere(dt: number, immediate = false) {
    const f = Math.min(BIOME_COUNT - 1, Math.max(0, this.sCam * BIOME_COUNT - 0.5));
    const i0 = Math.floor(f);
    const i1 = Math.min(BIOME_COUNT - 1, i0 + 1);
    const t = smoothstep(0, 1, f - i0);
    const A = BIOMES[i0].atmosphere;
    const B = BIOMES[i1].atmosphere;
    const ov = smoothstep(0.35, 0.9, this.zoom);
    const mixC = (a: string, b: string, neutral: string) => new THREE.Color(a).lerp(new THREE.Color(b), t).lerp(new THREE.Color(neutral), ov * 0.75);
    const skyTop = mixC(A.skyTop, B.skyTop, '#9CB8D4');
    const skyBottom = mixC(A.skyBottom, B.skyBottom, '#F4E6CC');
    const fogCol = mixC(A.fog, B.fog, '#EADCC4');
    const sunCol = mixC(A.sun, B.sun, '#FFE6C0');
    const hemiSky = mixC(A.hemiSky, B.hemiSky, '#FFF0DC');
    const hemiGround = mixC(A.hemiGround, B.hemiGround, '#5A4632');
    let sunInt = lerp(lerp(A.sunIntensity, B.sunIntensity, t), 2.15, ov);
    let emissiveTarget = 1.0;
    let exposureTarget = 0.96;

    if (this.lightingMood === 'golden') {
      skyTop.lerp(new THREE.Color('#5A72A8'), 0.42);
      skyBottom.lerp(new THREE.Color('#FFD098'), 0.48);
      fogCol.lerp(new THREE.Color('#FFCA8A'), 0.42);
      sunCol.lerp(new THREE.Color('#FFB364'), 0.55);
      hemiGround.lerp(new THREE.Color('#5E3E30'), 0.40);
      sunInt *= 1.06;
      emissiveTarget = 1.65;
      exposureTarget = 0.98;
    } else if (this.lightingMood === 'sunset') {
      skyTop.lerp(new THREE.Color('#1E2B4F'), 0.72);
      skyBottom.lerp(new THREE.Color('#D8785A'), 0.68);
      fogCol.lerp(new THREE.Color('#A06468'), 0.58);
      sunCol.lerp(new THREE.Color('#FF8A5C'), 0.70);
      hemiSky.lerp(new THREE.Color('#788CC8'), 0.65);
      hemiGround.lerp(new THREE.Color('#282238'), 0.55);
      sunInt *= 0.72;
      emissiveTarget = 2.45;
      exposureTarget = 0.94;
    }

    const k = immediate ? 1 : 1 - Math.exp(-dt * 3);
    this.skyUniforms.uTop.value.lerp(skyTop, k);
    this.skyUniforms.uBottom.value.lerp(skyBottom, k);
    this.fog.color.lerp(fogCol, k);
    this.sun.color.lerp(sunCol, k);
    this.skyUniforms.uSunColor.value.copy(this.sun.color);
    this.sun.intensity = lerp(this.sun.intensity, sunInt, k);
    this.hemi.color.lerp(hemiSky, k);
    this.hemi.groundColor.lerp(hemiGround, k);
    if (this.shared.uEmissiveBoost) {
      this.shared.uEmissiveBoost.value = lerp(this.shared.uEmissiveBoost.value, emissiveTarget, k);
    }
    this.renderer.toneMappingExposure = lerp(this.renderer.toneMappingExposure, exposureTarget, k);

    const dist = this.cameraDistance();
    this.fog.near = dist + 95;
    this.fog.far = dist + 350;

    // Ambient particle kind follows the dominant biome
    const dom = biomeOfS(this.sCam);
    const want = BIOMES[dom].atmosphere.particle;
    if (want !== this.particleKind && this.pendingParticle !== want) this.pendingParticle = want;
    const pc = new THREE.Color(BIOMES[dom].atmosphere.particleColor);
    this.particleMat.color.lerp(pc, k);
  }

  private updateParticles(dt: number) {
    if (this.pendingParticle) {
      this.particleFade = Math.max(0, this.particleFade - dt * 2.5);
      if (this.particleFade === 0) {
        this.resetParticles(this.pendingParticle);
        this.pendingParticle = null;
      }
    } else {
      this.particleFade = Math.min(1, this.particleFade + dt * 1.2);
    }
    const preset = PARTICLES[this.particleKind];
    const nearFade = 1 - smoothstep(0.3, 0.6, this.zoom);
    this.particleMat.opacity = preset.opacity * this.particleFade * nearFade;
    this.particles.visible = this.particleMat.opacity > 0.01;
    if (!this.particles.visible) return;

    const pos = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.particles.geometry.getAttribute('color') as THREE.BufferAttribute;
    const c = this.cameraTarget;
    const half = 11;
    const t = this.time;
    for (let i = 0; i < pos.count; i++) {
      const ph = this.particlePhase[i];
      let x = pos.getX(i) + (preset.vel[0] + Math.sin(t * 0.9 + ph) * preset.sway) * dt;
      let y = pos.getY(i) + (preset.vel[1] + Math.cos(t * 1.3 + ph * 2) * preset.sway * 0.4) * dt;
      let z = pos.getZ(i) + (preset.vel[2] + Math.cos(t * 0.7 + ph) * preset.sway) * dt;
      if (x - c.x > half) x -= half * 2;
      if (x - c.x < -half) x += half * 2;
      if (z - c.z > half) z -= half * 2;
      if (z - c.z < -half) z += half * 2;
      const yMin = c.y + preset.yMin - 0.6;
      const yMax = c.y + preset.yMax;
      if (y > yMax) y = yMin;
      if (y < yMin) y = yMax;
      pos.setXYZ(i, x, y, z);
      if (preset.blink) {
        const v = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2.2 + ph * 3));
        col.setXYZ(i, v, v, v);
      } else if (col.getX(i) !== 1) {
        col.setXYZ(i, 1, 1, 1);
      }
    }
    pos.needsUpdate = true;
    if (preset.blink) col.needsUpdate = true;
  }

  private loop = () => {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    this.shared.uTime.value = this.time;
    this.frame(dt);
    if (this.macroLensPass) {
      const k = 1 - Math.exp(-dt * 10);
      this.focusUv.lerp(this.targetFocusUv, k);
      const wantBlur = this.tiltShiftEnabled ? this.tiltShiftBlur : 0;
      this.currentBlur += (wantBlur - this.currentBlur) * k;
      // Smoothly disable macro tilt-shift & distance-soften ink in wide overview so the whole island renders razor-sharp
      const macroFade = 1 - smoothstep(0.28, 0.78, this.zoom);
      this.macroLensPass.uniforms.uTiltAmount.value = macroFade;
      (this.macroLensPass.uniforms.uFocusUv.value as THREE.Vector2).copy(this.focusUv);
      this.macroLensPass.uniforms.uBokehRadius.value = this.currentBlur * macroFade;
      this.macroLensPass.uniforms.uInkStrength.value = this.inkStrength * (1 - smoothstep(0.35, 0.92, this.zoom) * 0.52);
      this.macroLensPass.uniforms.uPixelSize.value = this.pixelScale;
    }
    this.composer.render(dt);
    this.governor(dt);
  };

  private frame(dt: number) {
    // Cinematic cubic ease-in-out glide for button/pin navigation
    if (this.camGlide) {
      const g = this.camGlide;
      g.elapsed = Math.min(g.duration, g.elapsed + dt);
      const t = g.duration > 0 ? g.elapsed / g.duration : 1;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camX = lerp(g.startX, g.endX, eased);
      this.camZ = lerp(g.startZ, g.endZ, eased);
      this.sCam = lerp(g.startS, g.endS, eased);
      const baseZoom = lerp(g.startZoom, g.endZoom, eased);
      this.zoom = Math.min(1, Math.max(0, baseZoom + g.arcLift * Math.sin(Math.PI * t)));
      if (g.elapsed >= g.duration) {
        this.camX = g.endX;
        this.camZ = g.endZ;
        this.sCam = g.endS;
        this.zoom = g.endZoom;
        this.camGlide = null;
      }
    } else {
      // Unified world-XZ orthographic pan inertia
      if (this.pointers.size === 0 && (Math.abs(this.velX) > 1e-4 || Math.abs(this.velZ) > 1e-4)) {
        this.targetX += this.velX * dt;
        this.targetZ += this.velZ * dt;
        this.clampTarget();
        const decay = Math.exp(-dt * 5.0);
        this.velX *= decay;
        this.velZ *= decay;
      }
      const ks = 1 - Math.exp(-dt * 5.5);
      this.camX += (this.targetX - this.camX) * ks;
      this.camZ += (this.targetZ - this.camZ) * ks;
      this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt * 5.2));

      // Sync spiral parameter to manual pan only when close enough to navigate biomes
      if (this.manualPanActive && this.zoom < 0.52) {
        if (Math.hypot(this.camX, this.camZ) < 6.0) {
          this.sTarget = 0.96;
        } else {
          const loc = locateOnSpiral(this.camX, this.camZ);
          if (loc.s1 >= -0.02 && loc.s1 <= 1.02 && Math.abs(loc.d1) < 7.5) {
            this.sTarget = Math.min(1, Math.max(0, loc.s1));
          } else {
            this.sTarget = biomeRange(biomeAt(this.camX, this.camZ)).mid;
          }
        }
      }
      this.sCam += (this.sTarget - this.sCam) * ks;
    }

    // Update OrthographicCamera frustum for current zoom level
    this.updateOrthoFrustum();

    // True Locked Orthographic Isometric Projection (NORTH_DEG = 20.8°, elevation = 38°)
    const groundY = Math.max(WORLD.SEA_LEVEL + 0.8, heightAt(this.camX, this.camZ) + 1.25);
    const camY = lerp(groundY, 3.8, smoothstep(0.45, 0.95, this.zoom));
    this.cameraTarget.set(this.camX, camY, this.camZ);

    // Fixed orthographic isometric offset vector: azimuth = -20.8°, elevation = 38°
    const camPos = new THREE.Vector3(
      this.cameraTarget.x - 25.8,
      this.cameraTarget.y + 56.5,
      this.cameraTarget.z + 67.5
    );
    this.camera.position.copy(camPos);
    this.camera.lookAt(this.cameraTarget);
    this.shared.uZoom.value = this.zoom;

    // Texel-snapped directional shadow frustum tracking the active camera viewport (capped for smooth GPU frame time)
    if (this.q.shadows) {
      const span = Math.min(36, Math.max(14, this.orthoHalfHeight() * Math.max(1.25, this.orthoAspect) * 1.4));
      const texRes = Math.max(256, this.q.shadowSize);
      const texel = (span * 2) / texRes;
      const sx = Math.round(this.cameraTarget.x / texel) * texel;
      const sy = this.cameraTarget.y;
      const sz = Math.round(this.cameraTarget.z / texel) * texel;
      this.sun.target.position.set(sx, sy, sz);
      this.sun.position.set(sx + 58, sy + 68, sz + 45);
      const sc = this.sun.shadow.camera;
      if (Math.abs(sc.right - span) > 0.5) {
        sc.left = -span;
        sc.right = span;
        sc.top = span;
        sc.bottom = -span;
        sc.updateProjectionMatrix();
      }
    }

    // Locks animate towards targets; clouds softly veil locked regions only in wide overview
    const lv = this.shared.uLocks.value;
    const cloudOv = smoothstep(0.32, 0.78, this.zoom);
    for (let i = 0; i < BIOME_COUNT; i++) {
      const d = this.lockTarget[i] - lv[i];
      if (Math.abs(d) > 0.001) lv[i] += d * Math.min(1, dt * 1.4);
      const cl = this.clouds[i];
      if (cl) {
        cl.sprites.forEach((sp, k) => {
          const op = lv[i] * 0.52 * cloudOv;
          (sp.material as THREE.SpriteMaterial).opacity = op;
          sp.visible = op > 0.02;
          sp.position.y = cl.base[k] + Math.sin(this.time * 0.3 + k) * 0.25 + (1 - lv[i]) * 2.5;
        });
      }
    }

    // Water ripple
    if (this.waterNormal) this.waterNormal.offset.set(this.time * 0.012, this.time * 0.007);

    // Banner bob + focus ring glide
    this.flag.position.y = this.flagBase.y + Math.sin(this.time * 2) * 0.03;
    this.flag.rotation.y = Math.sin(this.time * 0.7) * 0.25;
    if (this.flagLight) this.flagLight.intensity = 5 + Math.sin(this.time * 3.1) * 1.2;
    if (this.focusRing) {
      this.focusRingPos.lerp(this.focusRingTarget, Math.min(1, 1 - Math.exp(-dt * 8)));
      this.focusRing.position.copy(this.focusRingPos);
      const ringAlpha = 0.75 * (1 - smoothstep(0.55, 0.95, this.zoom) * 0.35);
      (this.focusRingMat.uniforms.uAlpha as { value: number }).value = ringAlpha;
    }

    this.applyAtmosphere(dt);
    this.updateParticles(dt);

    // Living world
    const locks = this.shared.uLocks.value;
    for (const r of this.rotors) {
      const vis = 1 - (locks[r.biome] ?? 0);
      r.mesh.rotateX(dt * r.speed * (0.35 + 0.65 * vis));
    }
    this.updateCreatures(dt);
    if (this.starDome) {
      const f = Math.min(BIOME_COUNT - 1, Math.max(0, this.sCam * BIOME_COUNT - 0.5));
      const i0 = Math.floor(f);
      const i1 = Math.min(BIOME_COUNT - 1, i0 + 1);
      const t = smoothstep(0, 1, f - i0);
      let target = lerp(NIGHT[i0] ?? 0, NIGHT[i1] ?? 0, t) * (1 - smoothstep(0.3, 0.7, this.zoom));
      if (this.lightingMood === 'sunset') {
        target = Math.max(target, 0.75 * (1 - smoothstep(0.45, 0.95, this.zoom) * 0.4));
      }
      this.starDome.strength = lerp(this.starDome.strength, target, 1 - Math.exp(-dt * 2));
    }
    for (const e of this.effects) {
      if (e instanceof LighthouseBeam) e.zoomFade = 1 - smoothstep(0.3, 0.55, this.zoom);
      e.update(dt, this.time, locks, this.camera);
    }

    const idx = biomeOfS(this.sCam);
    if (idx !== this.focusIndex) {
      this.focusIndex = idx;
      if (idx === BIOME_COUNT - 1) {
        this.focusRingTarget.set(0, heightAt(0, 0) + 0.14, 0);
      } else {
        const midS = biomeRange(idx).mid;
        const mp = pathXZ(midS);
        this.focusRingTarget.set(mp.x, pathHeight(midS) + 0.12, mp.z);
      }
      if (this.focusRingMat) {
        (this.focusRingMat.uniforms.uColor.value as THREE.Color)
          .set(BIOMES[idx].palette.accent)
          .lerp(new THREE.Color('#E8824C'), 0.45);
      }
      this.cb.onFocusBiome?.(idx);
    }

    if (this.diveCb) {
      this.diveT += dt;
      if (this.diveT > 0.55) {
        const cb = this.diveCb;
        this.diveCb = null;
        cb();
      }
    }
  }

  /** Adaptive quality: drop resolution / shadows if the device can't keep ~30 fps. */
  private governor(dt: number) {
    this.frameTimes.push(dt);
    this.governorT += dt;
    if (this.governorT < 2.5) return;
    this.governorT = 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    if (this.time < 3) return; // warm-up (shader compile)
    if (avg > 1 / 27) {
      if (this.pixelRatio > 1.01) {
        this.pixelRatio = Math.max(1, this.pixelRatio * 0.8);
        this.renderer.setPixelRatio(this.pixelRatio);
        this.handleResize();
      } else if (this.sun.castShadow) {
        this.sun.castShadow = false;
      } else if (this.pixelRatio > 0.76) {
        this.pixelRatio = 0.75;
        this.renderer.setPixelRatio(this.pixelRatio);
        this.handleResize();
      }
    }
  }

  dispose() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onPointerDown);
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp);
    c.removeEventListener('pointercancel', this.onPointerUp);
    c.removeEventListener('wheel', this.onWheel);
    this.disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {}
    });
    this.props.forEach((p) => p.mesh.dispose());
    this.effects.forEach((e) => {
      try {
        e.dispose();
      } catch {}
    });
    this.walkers.forEach((w) => {
      w.mesh.dispose();
      w.shadowMesh.dispose();
    });
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

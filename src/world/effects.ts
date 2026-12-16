/**
 * Living effects for the diorama — all cheap enough for mobile:
 *  • ParticleField: chimney smoke, campfire, geyser eruptions, waterfall mist, lantern glow, ice sparkle
 *  • Waterfall + river ribbons with scrolling foam textures
 *  • Aurora curtains (additive shader) over the north and the summit
 *  • Rotating lighthouse beam, star dome for night-tinted biomes
 *  • GPU bird flocks (orbit + wing flap in the vertex shader)
 * Effects tied to a biome fade in only once that biome is unlocked.
 */
import * as THREE from 'three';
import { BIOME_COUNT } from './biomes';
import { mulberry32 } from './noise';

export interface WorldEffect {
  object: THREE.Object3D;
  update: (dt: number, time: number, locks: number[], camera: THREE.Camera) => void;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// Particle field
// ---------------------------------------------------------------------------

export type EmitterKind = 'smoke' | 'campfire' | 'geyser' | 'mist' | 'glow' | 'sparkle' | 'spray';

export interface Emitter {
  kind: EmitterKind;
  x: number;
  y: number;
  z: number;
  biome: number;
  count?: number;
  color?: string;
}

interface EmitterPreset {
  count: number;
  life: [number, number];
  size: [number, number];
  vel: [number, number, number];
  spread: number;
  alpha: number;
  color: string;
  additive: boolean;
  grow: number;
}

const EMITTER: Record<EmitterKind, EmitterPreset> = {
  smoke: { count: 14, life: [3, 5], size: [0.25, 0.7], vel: [0.12, 0.45, 0.05], spread: 0.08, alpha: 0.35, color: '#D8D4CC', additive: false, grow: 1.8 },
  campfire: { count: 10, life: [0.6, 1.2], size: [0.08, 0.16], vel: [0, 0.9, 0], spread: 0.08, alpha: 0.95, color: '#FFB050', additive: true, grow: -0.5 },
  geyser: { count: 70, life: [1.2, 2.2], size: [0.2, 0.55], vel: [0, 4.2, 0], spread: 0.35, alpha: 0.55, color: '#F4FAFC', additive: false, grow: 1.4 },
  mist: { count: 24, life: [1.4, 2.6], size: [0.25, 0.6], vel: [0, 0.35, 0], spread: 0.5, alpha: 0.4, color: '#F2FAFF', additive: false, grow: 1.6 },
  glow: { count: 1, life: [999, 999], size: [0.7, 0.7], vel: [0, 0, 0], spread: 0, alpha: 0.75, color: '#FFC870', additive: true, grow: 0 },
  sparkle: { count: 10, life: [0.6, 1.6], size: [0.06, 0.12], vel: [0, 0.05, 0], spread: 0.8, alpha: 1, color: '#FFFFFF', additive: true, grow: 0 },
  spray: { count: 18, life: [1.0, 2.0], size: [0.12, 0.3], vel: [0.2, 0.6, 0.1], spread: 0.6, alpha: 0.45, color: '#FFFFFF', additive: false, grow: 1.2 },
};

const POINT_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;

const POINT_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a = smoothstep(0.5, 0.0, d);
    if (a * vAlpha < 0.01) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
    #include <colorspace_fragment>
  }`;

export class ParticleField implements WorldEffect {
  object: THREE.Group = new THREE.Group();
  private layers: {
    points: THREE.Points;
    mat: THREE.ShaderMaterial;
    data: { e: Emitter; p: EmitterPreset; age: Float32Array; life: Float32Array; seed: Float32Array; start: number }[];
    count: number;
  }[] = [];
  private scaleUniform = { value: 600 };

  constructor(emitters: Emitter[]) {
    for (const additive of [false, true]) {
      const list = emitters.filter((e) => EMITTER[e.kind].additive === additive);
      if (!list.length) continue;
      let total = 0;
      const data = list.map((e) => {
        const p = EMITTER[e.kind];
        const n = e.count ?? p.count;
        const age = new Float32Array(n);
        const life = new Float32Array(n);
        const seed = new Float32Array(n);
        const rnd = mulberry32(Math.floor(e.x * 1000 + e.z * 77));
        for (let i = 0; i < n; i++) {
          life[i] = p.life[0] + rnd() * (p.life[1] - p.life[0]);
          age[i] = rnd() * life[i];
          seed[i] = rnd();
        }
        const d = { e, p, age, life, seed, start: total };
        total += n;
        return d;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
      g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(total), 1));
      g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(total), 1));
      const col = new Float32Array(total * 3);
      for (const d of data) {
        const c = new THREE.Color(d.e.color ?? d.p.color);
        for (let i = 0; i < d.age.length; i++) col.set([c.r, c.g, c.b], (d.start + i) * 3);
      }
      g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uScale: this.scaleUniform },
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 6;
      this.object.add(pts);
      this.layers.push({ points: pts, mat, data, count: total });
    }
  }

  setViewportScale(heightPx: number, fovDeg: number) {
    this.scaleUniform.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
  }

  update(dt: number, time: number, locks: number[]) {
    for (const layer of this.layers) {
      const g = layer.points.geometry;
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const size = g.getAttribute('aSize') as THREE.BufferAttribute;
      const alpha = g.getAttribute('aAlpha') as THREE.BufferAttribute;
      for (const d of layer.data) {
        const vis = 1 - (locks[d.e.biome] ?? 0);
        const { p, e } = d;
        // Geyser erupts in cycles
        const geyserOn = e.kind !== 'geyser' || (time % 11) < 3.2;
        for (let i = 0; i < d.age.length; i++) {
          const k = d.start + i;
          d.age[i] += dt;
          if (d.age[i] > d.life[i]) {
            if (!geyserOn) {
              alpha.setX(k, 0);
              continue;
            }
            d.age[i] = 0;
          }
          const t = d.age[i] / d.life[i];
          const sd = d.seed[i];
          const a = sd * 6.283;
          let x = e.x;
          let y = e.y;
          let z = e.z;
          if (e.kind === 'glow') {
            const flick = 0.85 + Math.sin(time * 7 + sd * 30) * 0.08 + Math.sin(time * 13 + sd * 9) * 0.05;
            pos.setXYZ(k, x, y, z);
            size.setX(k, p.size[0] * flick);
            alpha.setX(k, p.alpha * vis);
            continue;
          }
          const age = d.age[i];
          const r = p.spread * (0.3 + sd) * (1 + t * 1.5);
          x += Math.cos(a) * r + p.vel[0] * age + Math.sin(time * 0.7 + sd * 10) * 0.1 * t;
          z += Math.sin(a) * r + p.vel[2] * age;
          y += p.vel[1] * age - (e.kind === 'geyser' ? 2.1 * age * age : 0);
          if (e.kind === 'sparkle') {
            x = e.x + Math.cos(a) * p.spread * 2 * sd;
            z = e.z + Math.sin(a * 1.7) * p.spread * 2 * sd;
            y = e.y + sd * 0.6;
          }
          pos.setXYZ(k, x, y, z);
          size.setX(k, (p.size[0] + (p.size[1] - p.size[0]) * sd) * (1 + p.grow * t));
          const fade = e.kind === 'sparkle' ? Math.sin(t * Math.PI) : Math.sin(Math.min(1, t * 1.2) * Math.PI);
          alpha.setX(k, p.alpha * fade * vis);
        }
      }
      pos.needsUpdate = true;
      size.needsUpdate = true;
      alpha.needsUpdate = true;
    }
  }

  dispose() {
    this.layers.forEach((l) => {
      l.points.geometry.dispose();
      l.mat.dispose();
    });
  }
}

// ---------------------------------------------------------------------------
// Flowing water ribbons (rivers, waterfalls)
// ---------------------------------------------------------------------------

function foamTexture(vertical: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Depth-graded lateral river/waterfall profile with soft feathered banks
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  if (vertical) {
    grad.addColorStop(0.0, 'rgba(180,224,238,0.18)');
    grad.addColorStop(0.18, 'rgba(136,204,224,0.78)');
    grad.addColorStop(0.5, 'rgba(164,222,238,0.92)');
    grad.addColorStop(0.82, 'rgba(136,204,224,0.78)');
    grad.addColorStop(1.0, 'rgba(180,224,238,0.18)');
  } else {
    grad.addColorStop(0.0, 'rgba(92,168,166,0.15)');
    grad.addColorStop(0.14, 'rgba(56,144,156,0.82)');
    grad.addColorStop(0.5, 'rgba(30,112,134,0.94)');
    grad.addColorStop(0.86, 'rgba(56,144,156,0.82)');
    grad.addColorStop(1.0, 'rgba(92,168,166,0.15)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Sinuous flowing foam filaments and shore ripples (tileable along Y)
  const rnd = mulberry32(vertical ? 3 : 4);
  ctx.lineCap = 'round';
  const count = vertical ? 110 : 75;
  for (let i = 0; i < count; i++) {
    const x = 10 + rnd() * 108;
    const y = rnd() * 256;
    const len = vertical ? 26 + rnd() * 58 : 14 + rnd() * 34;
    const lw = vertical ? 1.4 + rnd() * 2.8 : 1.2 + rnd() * 2.2;
    const sway = (rnd() - 0.5) * (vertical ? 6 : 12);
    const alpha = (vertical ? 0.24 : 0.18) + rnd() * (vertical ? 0.38 : 0.32);
    ctx.strokeStyle = `rgba(242,252,255,${alpha.toFixed(3)})`;
    ctx.lineWidth = lw;
    for (const dy of [-256, 0, 256]) {
      ctx.beginPath();
      ctx.moveTo(x, y + dy);
      ctx.quadraticCurveTo(x + sway, y + dy + len * 0.5, x + sway * 0.3, y + dy + len);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FlowRibbon implements WorldEffect {
  object: THREE.Mesh;
  private tex: THREE.CanvasTexture;
  private mat: THREE.MeshPhysicalMaterial;
  private speed: number;
  private biome: number;

  /** points: centre line (top → bottom / upstream → downstream), widths per point */
  constructor(points: THREE.Vector3[], widths: number[], sideDir: THREE.Vector3[] | null, vertical: boolean, biome: number, speed = 0.6) {
    this.biome = biome;
    this.speed = speed;
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    let acc = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      let side: THREE.Vector3;
      if (sideDir) side = sideDir[i];
      else {
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(points.length - 1, i + 1)];
        const t = new THREE.Vector3().subVectors(b, a);
        t.y = 0;
        t.normalize();
        side = new THREE.Vector3(-t.z, 0, t.x);
      }
      if (i > 0) acc += p.distanceTo(points[i - 1]);
      const w = widths[i] / 2;
      verts.push(p.x - side.x * w, p.y, p.z - side.z * w, p.x + side.x * w, p.y, p.z + side.z * w);
      uvs.push(0, acc * 0.5, 1, acc * 0.5);
      if (i < points.length - 1) {
        const r = i * 2;
        idx.push(r, r + 2, r + 1, r + 1, r + 2, r + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.tex = foamTexture(vertical);
    this.mat = new THREE.MeshPhysicalMaterial({
      map: this.tex,
      transparent: true,
      opacity: 0.92,
      roughness: vertical ? 0.18 : 0.08,
      metalness: 0.02,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      ior: 1.333,
      envMapIntensity: 1.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      emissive: new THREE.Color(vertical ? '#7AB2C4' : '#184A5A'),
      emissiveIntensity: vertical ? 0.28 : 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.object = new THREE.Mesh(g, this.mat);
    this.object.renderOrder = 3;
  }

  update(dt: number, _time: number, locks: number[]) {
    this.tex.offset.y -= dt * this.speed;
    this.mat.opacity = 0.9 - (locks[this.biome] ?? 0) * 0.35;
  }

  dispose() {
    this.object.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

// ---------------------------------------------------------------------------
// Aurora curtains
// ---------------------------------------------------------------------------

export class Aurora implements WorldEffect {
  object: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(center: THREE.Vector3, radius: number, arc: number, startAngle: number, height: number, colors: [string, string]) {
    const seg = 80;
    const g = new THREE.PlaneGeometry(1, 1, seg, 1);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + 0.5;
      const v = pos.getY(i) + 0.5;
      const a = startAngle + u * arc;
      const wob = Math.sin(u * 14) * 0.8;
      pos.setXYZ(i, center.x + Math.cos(a) * (radius + wob), center.y + v * height, center.z + Math.sin(a) * (radius + wob));
    }
    g.computeBoundingSphere();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(colors[0]) }, uB: { value: new THREE.Color(colors[1]) }, uOpacity: { value: 0.8 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uOpacity; varying vec2 vUv;
        void main(){
          float bands = 0.5 + 0.5 * sin(vUv.x * 40.0 + uTime * 1.3 + sin(vUv.x * 9.0 - uTime * 0.6) * 3.0);
          float rays = 0.6 + 0.4 * sin(vUv.x * 160.0 + uTime * 2.0);
          float vfade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
          float hfade = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
          vec3 col = mix(uA, uB, vUv.y + 0.2 * sin(vUv.x * 6.0 + uTime * 0.4));
          gl_FragColor = vec4(col, bands * rays * vfade * hfade * uOpacity);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.object = new THREE.Mesh(g, this.mat);
    this.object.renderOrder = 4;
    this.object.frustumCulled = false;
  }

  update(_dt: number, time: number) {
    this.mat.uniforms.uTime.value = time;
  }

  dispose() {
    this.object.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------------------
// Lighthouse beam
// ---------------------------------------------------------------------------

export class LighthouseBeam implements WorldEffect {
  object = new THREE.Group();
  private beam: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private biome: number;
  /** 0..1 — set by the scene (hidden in the zoomed-out overview) */
  public zoomFade = 1;

  constructor(pos: THREE.Vector3, biome: number) {
    this.biome = biome;
    const g = new THREE.ConeGeometry(0.7, 8, 16, 1, true);
    g.translate(0, -4, 0);
    g.rotateZ(Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ color: '#FFF0B8', transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.beam = new THREE.Mesh(g, this.mat);
    this.object.position.copy(pos);
    this.object.add(this.beam);
    this.beam.rotation.z = -0.1;
  }

  update(_dt: number, time: number, locks: number[]) {
    this.object.rotation.y = time * 0.7;
    const vis = (1 - (locks[this.biome] ?? 0)) * this.zoomFade;
    this.mat.opacity = 0.12 * vis;
    this.object.visible = vis > 0.02;
  }

  dispose() {
    this.beam.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------------------
// Star dome (visible when the camera is in night-tinted biomes)
// ---------------------------------------------------------------------------

export class StarDome implements WorldEffect {
  object: THREE.Points;
  private mat: THREE.PointsMaterial;
  public strength = 0;

  constructor(dot: THREE.Texture) {
    const n = 900;
    const arr = new Float32Array(n * 3);
    const rnd = mulberry32(2024);
    for (let i = 0; i < n; i++) {
      const u = rnd() * Math.PI * 2;
      const v = 0.08 + rnd() * 0.9;
      const r = 700;
      arr[i * 3] = Math.cos(u) * Math.cos(v) * r;
      arr[i * 3 + 1] = Math.sin(v) * r;
      arr[i * 3 + 2] = Math.sin(u) * Math.cos(v) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.mat = new THREE.PointsMaterial({ size: 3.2, map: dot, color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: false, fog: false, blending: THREE.AdditiveBlending });
    this.object = new THREE.Points(g, this.mat);
    this.object.frustumCulled = false;
    this.object.renderOrder = -0.5;
  }

  update(_dt: number, time: number, _locks: number[], camera: THREE.Camera) {
    this.object.position.copy(camera.position);
    this.mat.opacity = this.strength * (0.75 + Math.sin(time * 0.9) * 0.1);
    this.object.visible = this.mat.opacity > 0.01;
  }

  dispose() {
    this.object.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------------------
// GPU bird flocks
// ---------------------------------------------------------------------------

export interface FlockInstance {
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  speed: number;
  phase: number;
  flap: number;
  biome: number;
  color: THREE.Color;
}

/** Instanced birds animated entirely in the vertex shader. */
export function createFlockMesh(geometry: THREE.BufferGeometry, birds: FlockInstance[], shared: { uTime: { value: number }; uLocks: { value: number[] } }): THREE.InstancedMesh {
  const n = birds.length;
  const orbit = new Float32Array(n * 4);
  const params = new Float32Array(n * 4);
  birds.forEach((b, i) => {
    orbit.set([b.cx, b.cy, b.cz, b.radius], i * 4);
    params.set([b.speed, b.phase, b.flap, b.biome], i * 4);
  });
  geometry.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbit, 4));
  geometry.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uLocks = shared.uLocks;
    const header = `attribute vec4 aOrbit; attribute vec4 aParams; uniform float uTime; uniform float uLocks[${BIOME_COUNT}];
      float birdAngle(){ return uTime * aParams.x + aParams.y; }
      mat3 birdRot(){ float a = birdAngle(); float yaw = -a - 1.5707963 * sign(aParams.x); float c = cos(yaw), s = sin(yaw);
        float bank = 0.35 * sign(aParams.x); float cb = cos(bank), sb = sin(bank);
        mat3 ry = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
        mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb);
        return ry * rx; }
    `;
    shader.vertexShader = header + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = birdRot() * vec3(normal);
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        float wing = abs(transformed.z);
        transformed.y += sin(uTime * aParams.z + aParams.y * 7.0) * wing * 0.9;
        float lockV = uLocks[int(aParams.w + 0.5)];
        transformed *= (1.0 - lockV);
        float a = birdAngle();
        vec3 offs = vec3(cos(a) * aOrbit.w, sin(a * 2.0 + aParams.y) * 0.35, sin(a) * aOrbit.w * 0.75);
        transformed = birdRot() * transformed + aOrbit.xyz + offs;`);
  };
  mat.customProgramCacheKey = () => 'flock';
  const mesh = new THREE.InstancedMesh(geometry, mat, n);
  const id = new THREE.Matrix4();
  birds.forEach((b, i) => {
    mesh.setMatrixAt(i, id);
    mesh.setColorAt(i, b.color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  return mesh;
}

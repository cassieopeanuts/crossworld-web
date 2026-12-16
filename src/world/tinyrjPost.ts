/**
 * tinyrjPost.ts — Implementation of @xthomasms (tinyrj.com) Post-Processing Pipeline:
 *  1. Illustrator Depth-Drop & Silhouette Ink Outlines (tiltshift.js lines 132–147 & ships.js blit #0f1013)
 *  2. Elevation-Aware Golden-Angle Spiral Gather Bokeh Tilt-Shift (tiltshift.js lines 149–188,
 *     Dennis Gustafsson's golden-angle gather with foreground bleed prevention)
 *  3. Optional Pixel-Art Grid Quantization (ships.js / fly.js PIX = 1.5..3.0 crisp texel snapping)
 */
import * as THREE from 'three';

const POST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform vec2 uRes;
  uniform float uNear;
  uniform float uFar;
  uniform vec2 uFocusUv;
  uniform float uFocusDepth;
  uniform float uTiltShift;    // 0 = off, >0 = max bokeh radius in px (e.g. 9.0)
  uniform float uInkStrength;  // 0..1 illustrator depth-drop ink outline strength
  uniform float uPixelSize;    // 1.0 = native crisp, >1.0 = quantized pixel-art grid

  varying vec2 vUv;

  // Golden-angle rotation matrix (2.39996323 rad = 137.507764 deg) from tinyrj tiltshift.js line 155
  const mat2 GOLDEN = mat2(-0.73736887, 0.67549029, -0.67549029, -0.73736887);
  // Dark illustrator ink color (#0f1013 / vec3(0.06, 0.08, 0.08)) from tinyrj tiltshift.js & ships.js
  const vec3 INK = vec3(0.059, 0.067, 0.075);

  float linearDepth(vec2 uv) {
    float d = texture2D(uDepth, clamp(uv, 0.001, 0.999)).x;
    float zNdc = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / (uFar + uNear - zNdc * (uFar - uNear));
  }

  float computeCoC(vec2 uv, float zLin) {
    if (uTiltShift <= 0.01) return 0.0;
    // Sky dome background stays softly out of focus when tilt-shift is active
    if (zLin > uFar * 0.85) return uTiltShift;
    float depthDelta = abs(zLin - uFocusDepth) / max(8.0, uFocusDepth * 0.55);
    float screenDelta = abs(uv.y - uFocusUv.y) * 1.45 + abs(uv.x - uFocusUv.x) * 0.35;
    float defocus = clamp(depthDelta * 0.65 + screenDelta * 0.55, 0.0, 1.25);
    return smoothstep(0.08, 0.95, defocus) * uTiltShift;
  }

  // Illustrator depth-drop ink contour (port of tinyrj tiltshift.js ink() lines 132–147)
  float depthDropInk(vec2 uv, vec2 stepUv, float z0) {
    if (uInkStrength <= 0.001 || z0 > uFar * 0.85) return 0.0;
    float lo = z0;
    float hi = z0;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) continue;
        float zn = linearDepth(uv + vec2(float(dx), float(dy)) * stepUv);
        lo = min(lo, zn);
        hi = max(hi, zn);
      }
    }
    // Relative depth discontinuity threshold (draws crisp 1px ink contour on the far side of silhouette edges)
    float jump = (hi - lo) / max(1.2, lo);
    float edge = smoothstep(0.032, 0.075, jump);
    // Place the ink line on the far/background side of the silhouette edge (ships.js blit & tiltshift.js line 145)
    float farSide = smoothstep(0.28, 0.65, (z0 - lo) / max(0.0001, hi - lo));
    // Fade ink subtly in the far distance so horizon stays atmospheric
    float distFade = 1.0 - smoothstep(55.0, 115.0, lo);
    return edge * farSide * distFade * uInkStrength;
  }

  void main() {
    // 1. Quantize UV to pixel grid when uPixelSize > 1.0
    vec2 pxStep = max(vec2(1.0), vec2(uPixelSize)) / uRes;
    vec2 uv = uPixelSize > 1.01 ? (floor(vUv / pxStep) + 0.5) * pxStep : vUv;

    float z0 = linearDepth(uv);
    vec3 baseCol = texture2D(uColor, uv).rgb;

    // 2. Golden-Angle Spiral Gather Bokeh Tilt-Shift (tinyrj tiltshift.js lines 163–187)
    float c0 = computeCoC(uv, z0);
    vec3 col = baseCol;

    if (uTiltShift > 0.05 && c0 > 0.35) {
      vec3 acc = baseCol;
      float wSum = 1.0;
      float farCoc = c0;
      vec2 dir = vec2(1.0, 0.0);
      const int TAPS = 28;
      for (int i = 1; i <= TAPS; i++) {
        dir = GOLDEN * dir;
        float t = sqrt(float(i) / float(TAPS));
        float r = t * uTiltShift;
        vec2 suv = uv + dir * (r / uRes);
        float sz = linearDepth(suv);
        float scoc = computeCoC(suv, sz);
        // Prevent sharp foreground from bleeding onto blurry background unless background itself is blurry
        float wClose = clamp(scoc - r + 1.5, 0.0, 1.0);
        float wFar = clamp((farCoc - r + 1.2) / 1.5, 0.0, 1.0) * smoothstep(z0 - 1.5, z0 + 0.5, sz);
        float w = max(wClose, wFar);
        vec3 sCol = texture2D(uColor, suv).rgb;
        acc += sCol * w;
        wSum += w;
        farCoc = max(farCoc, scoc);
      }
      col = acc / wSum;
    }

    // 3. Apply crisp depth-drop ink outline (fades out inside heavily blurred bokeh regions just like tinyrj line 179)
    float inkMask = depthDropInk(uv, pxStep, z0) * clamp(1.0 - c0 / 3.5, 0.0, 1.0);
    col = mix(col, INK, inkMask * 0.72);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class TinyRjPostProcessor {
  private target: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;

  /** Tilt-shift max bokeh radius in pixels (0 = off, default 0 or user-toggled like tinyrj's D key) */
  public tiltShiftEnabled = false;
  public tiltShiftMaxBlur = 8.5;
  private currentBlur = 0;

  /** Illustrator depth-drop ink outline strength (0..1, active by default for the signature tinyrj look) */
  public inkStrength = 0.78;

  /** Pixel-art quantization scale (1 = native crisp, 2 = 2x pixel art, 3 = 3x retro pixel art) */
  public pixelSize = 1.0;

  /** Normalized cursor UV (0..1) for dynamic focus tracking */
  private targetFocusUv = new THREE.Vector2(0.5, 0.52);
  private currentFocusUv = new THREE.Vector2(0.5, 0.52);

  constructor(width: number, height: number) {
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      colorSpace: THREE.SRGBColorSpace,
      depthBuffer: true,
      depthTexture,
    });

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: this.target.texture },
        uDepth: { value: depthTexture },
        uRes: { value: new THREE.Vector2(width, height) },
        uNear: { value: 0.6 },
        uFar: { value: 900 },
        uFocusUv: { value: new THREE.Vector2(0.5, 0.52) },
        uFocusDepth: { value: 26 },
        uTiltShift: { value: 0 },
        uInkStrength: { value: this.inkStrength },
        uPixelSize: { value: this.pixelSize },
      },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthWrite: false,
      depthTest: false,
    });

    const geo = new THREE.PlaneGeometry(2, 2);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.quadScene.add(this.mesh);
  }

  setSize(width: number, height: number) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.target.setSize(w, h);
    if (this.target.depthTexture) {
      this.target.depthTexture.image.width = w;
      this.target.depthTexture.image.height = h;
      this.target.depthTexture.needsUpdate = true;
    }
    this.mat.uniforms.uRes.value.set(w, h);
  }

  setFocusPoint(uvX: number, uvY: number) {
    this.targetFocusUv.set(
      Math.max(0.05, Math.min(0.95, uvX)),
      Math.max(0.05, Math.min(0.95, 1.0 - uvY)) // WebGL Y is bottom-up
    );
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    focusDistance: number,
    dt: number
  ) {
    // Smooth exponential focus & blur easing (port of tinyrj tiltshift.js line 206: 1 - Math.exp(-dt * 10))
    const k = 1 - Math.exp(-Math.min(0.1, dt) * 10);
    this.currentFocusUv.lerp(this.targetFocusUv, k);
    const wantBlur = this.tiltShiftEnabled ? this.tiltShiftMaxBlur : 0;
    this.currentBlur += (wantBlur - this.currentBlur) * k;

    const filter = this.pixelSize > 1.01 ? THREE.NearestFilter : THREE.LinearFilter;
    if (this.target.texture.magFilter !== filter) {
      this.target.texture.magFilter = filter;
      this.target.texture.minFilter = filter;
      this.target.texture.needsUpdate = true;
    }

    this.mat.uniforms.uNear.value = camera.near;
    this.mat.uniforms.uFar.value = camera.far;
    this.mat.uniforms.uFocusUv.value.copy(this.currentFocusUv);
    this.mat.uniforms.uFocusDepth.value = focusDistance;
    this.mat.uniforms.uTiltShift.value = this.currentBlur;
    this.mat.uniforms.uInkStrength.value = this.inkStrength;
    this.mat.uniforms.uPixelSize.value = this.pixelSize;

    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCam);
  }

  dispose() {
    this.target.dispose();
    if (this.target.depthTexture) this.target.depthTexture.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/**
 * TinyRjAtlasOverlay.tsx — Direct WebGL2 port of @xthomasms (tinyrj.com / Tweet 2116965502232748314)
 * subtle refracting coastline surf, peeling whitewater waves, wet-sand swash, surfers & Kelvin-wake ships
 * rendered directly over the 2D Atlas coastlines.
 */
import React, { useEffect, useRef } from 'react';
import { SURF, wave, pOf, peakOf, breakAt, onBeach, surfClock, type SurfWave } from '../../world/tinyrjSurf';

interface AtlasBeach {
  i: number;
  n: number;
  g: [number, number][];
  rows: [number, number, number, number][][];
  ROWS: number[];
  e: Float32Array;
  b: Float32Array;
  L: number;
  vao: WebGLVertexArrayObject;
  count: number;
  type: number;
  surfers: {
    s: number;
    home: number;
    d: number;
    st: 'wait' | 'go' | 'paddle' | 'ride' | 'wipe' | 'back';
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
  }[];
}

/**
 * Continental coastline polylines in 2329x1300 Atlas coordinates.
 * Note: in screen space (x right, y down), (-ty, tx) points:
 *  - WEST (-x) when going North -> South (ty > 0)
 *  - EAST (+x) when going South -> North (ty < 0)
 *  - SOUTH (+y) when going West -> East (tx > 0)
 *  - NORTH (-y) when going East -> West (tx < 0)
 * Every polyline below is oriented so (-ty, tx) points SEAWARD into the ocean!
 */
const ATLAS_COASTLINES: [number, number][][] = [
  // 1. East Coast South America (Brazil / Rio Atlantic coast — ocean is East (+x), polyline runs South -> North)
  [
    [705, 1105],
    [755, 1005],
    [815, 920],
    [868, 842],
    [805, 772],
    [725, 725],
  ],
  // 2. West Coast Africa (Atlantic — ocean is West (-x) & South (+y), polyline runs North -> South -> East)
  [
    [1000, 505],
    [972, 578],
    [1012, 652],
    [1095, 682],
    [1168, 685],
    [1182, 765],
    [1195, 868],
    [1228, 978],
  ],
  // 3. East Coast Africa (Indian Ocean — ocean is East (+x), polyline runs South -> North)
  [
    [1265, 995],
    [1332, 932],
    [1365, 852],
    [1415, 762],
    [1475, 678],
  ],
  // 4. East Asia / Imperial Orient Coast (Pacific — ocean is East (+x), polyline runs South -> North)
  [
    [1838, 708],
    [1892, 642],
    [1935, 565],
    [1948, 485],
  ],
  // 5. Australian Outback Coast (Indian Ocean — ocean is West (-x) & South (+y), runs North -> South -> East)
  [
    [1852, 878],
    [1826, 946],
    [1842, 1012],
    [1918, 1045],
    [2005, 1045],
  ],
];

/** Resample a coarse polyline at uniform step STEP px using Catmull-Rom spline interpolation */
function resampleCoastline(pts: [number, number][], stepPx: number): [number, number][] {
  const dense: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const subs = Math.max(4, Math.ceil(segLen / 6));
    for (let s = 0; s < subs; s++) {
      const t = s / subs;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      dense.push([x, y]);
    }
  }
  dense.push(pts[pts.length - 1]);

  // Uniform arc-length resampling at stepPx
  const result: [number, number][] = [dense[0]];
  let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    let dx = dense[i][0] - dense[i - 1][0];
    let dy = dense[i][1] - dense[i - 1][1];
    let d = Math.hypot(dx, dy);
    while (acc + d >= stepPx) {
      const need = stepPx - acc;
      const r = need / (d || 1);
      const last = result[result.length - 1];
      const nx = last[0] + dx * r;
      const ny = last[1] + dy * r;
      result.push([nx, ny]);
      dx = dense[i][0] - nx;
      dy = dense[i][1] - ny;
      d = Math.hypot(dx, dy);
      acc = 0;
    }
    acc += d;
  }
  return result;
}

const VERT_SRC = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aSD;
layout(location = 2) in vec2 aEB;
layout(location = 3) in vec2 aT;
layout(location = 4) in float aF;
uniform vec2 uRes;
out vec2 vPos, vSD, vEB, vT;
out float vF;
void main() {
  vPos = aPos;
  vSD = aSD;
  vEB = aEB;
  vT = aT;
  vF = aF;
  gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0);
}`;

// Scale down wave cross-shore distances by 0.052 (~33px surf zone) so they hug the world atlas coastlines subtly & crisply
const S_SCALE = 0.052;

const FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uWave[${SURF.MAX}];
uniform int uN, uBeach;
uniform float uTick, uAlpha, uPx;
in vec2 vPos, vSD, vEB, vT;
in float vF;
out vec4 o;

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
float h01(uint x) { return float(mix32(x)) / 4294967296.0; }
float vn(float x, float y, float seed) { return noise(vec2(x, y) + seed * vec2(57.0, 23.0)); }

float peaks(float s, float A, float k) {
  int j0 = int(floor(s / ${(SURF.SP * S_SCALE).toFixed(1)}));
  float most = 0.0;
  for (int j = j0 - 1; j <= j0 + 1; j++) {
    uint seed = uint(j + 1024) * 73856093u ^ uint(k) * 19349663u ^ uint(uBeach) * 83492791u;
    float at = (float(j) + 0.2 + 0.6 * h01(seed)) * ${(SURF.SP * S_SCALE).toFixed(1)};
    most = max(most, A * (0.55 + 0.45 * h01(seed ^ 2654435769u)) * max(0.0, 1.0 - abs(s - at) / ${(SURF.LV * S_SCALE).toFixed(1)}));
  }
  return most;
}

vec4 acc;
void over(vec3 c, float a) {
  a = clamp(a, 0.0, 1.0);
  acc = vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a));
}

const vec3 LIT   = vec3(0.86, 0.96, 0.98);
const vec3 BACK  = vec3(0.45, 0.82, 0.86);
const vec3 SHADE = vec3(0.04, 0.14, 0.24);
const vec3 FOAM  = vec3(0.97, 0.99, 1.00);
const vec3 WET   = vec3(0.08, 0.07, 0.06);

void main() {
  vec2 nrm = vec2(-vT.y, vT.x);
  vec2 mid = (floor(vPos / uPx) + 0.5) * uPx - vPos;
  float s = vSD.x + dot(mid, vT);
  float d = (vSD.y + dot(mid, nrm)) / ${S_SCALE.toFixed(3)};
  float dStep = 14.0;
  float row = floor(d / dStep) * dStep;
  acc = vec4(0.0);

  for (int i = 0; i < ${SURF.MAX}; i++) {
    if (i >= uN) break;
    float p = uWave[i].x, a = uWave[i].y, A = uWave[i].z, k = uWave[i].w, seed = mod(k, 64.0);
    if (p >= 0.0 && (d < p - 24.0 || d > p + 52.0)) continue;
    float db = vEB.y + peaks(s, A, k);
    if (p > db) {
      float st = clamp(1.0 - (p - db) / 420.0, 0.0, 1.0) * (0.45 + 0.55 * a) * vF;
      if (st < 0.04) continue;
      float sw = clamp(1.0 - (p - ${(SURF.P1 - 120).toFixed(1)}) / 420.0, 0.0, 1.0) * (0.45 + 0.55 * a);
      float r = row - floor((p - floor(4.0 * sw + 0.5)) / dStep) * dStep;
      float top = dStep, back = dStep * 2.0;
      if (r <= 0.0 && r > -top) { if (vn(s / 14.0, -r * 0.15, seed + 3.0) > 0.22 - 0.3 * st) over(LIT, 0.45 + 0.52 * st); }
      else if (r > 0.0 && r <= back) over(BACK, (0.20 + 0.38 * st) * (1.0 - r / (back + dStep)));
    } else if (p >= 0.0) {
      float tb = (db - p) / ${SURF.C2.toFixed(1)}, fade = clamp(1.8 - tb / 14.0, 0.0, 1.0) * (0.45 + 0.55 * a) * vF;
      float th = dStep * 1.2, r = row - floor(p / dStep) * dStep;
      if (r >= 0.0 && r < th) { if (vn(s / 8.0, row / 14.0, seed) > r / th * 0.55 - 0.1) over(FOAM, fade); }
      else if (r >= th && r <= th + dStep * 1.5) {
        if (abs(vn(s / 10.0, row / 14.0 + seed * 13.0, 9.0) - 0.5) < 0.12) over(FOAM, 0.65 * fade);
      }
    } else {
      float ts = -p / ${SURF.C2.toFixed(1)};
      if (ts > 3.6) continue;
      float reach = (16.0 + 22.0 * a) * (0.8 + 0.4 * vn(s / 40.0, seed, 5.0)) * sin(3.14159 * pow(min(1.0, ts / 3.6), 0.7));
      float front = floor((vEB.x - reach) / dStep) * dStep;
      if (abs(row - front) < dStep) over(FOAM, 0.88 * (1.0 - ts / 3.6) * vF);
      else if (row > front && row <= vEB.x + dStep) over(WET, 0.18 * vF);
    }
  }
  if (acc.a < 0.004) discard;
  o = acc * uAlpha;
}`;

export const TinyRjAtlasOverlay: React.FC<{ width: number; height: number }> = ({ width, height }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uWave = gl.getUniformLocation(prog, 'uWave[0]');
    const uN = gl.getUniformLocation(prog, 'uN');
    const uBeach = gl.getUniformLocation(prog, 'uBeach');
    const uTick = gl.getUniformLocation(prog, 'uTick');
    const uAlpha = gl.getUniformLocation(prog, 'uAlpha');
    const uPx = gl.getUniformLocation(prog, 'uPx');

    const stepPx = SURF.STEP * S_SCALE;
    const out = (SURF.D0 + 20) * S_SCALE;
    const ROWS = [-SURF.RUN, 0, 30, 70, 120, 180, 260, 360, 480, SURF.D0 + 20].map((d) => d * S_SCALE);
    const m = ROWS.length;

    const beaches = ATLAS_COASTLINES.map((raw, i) => {
      const g = resampleCoastline(raw, stepPx);
      const n = g.length;
      const L = (n - 1) * stepPx;
      const sums: [number, number][] = [[0, 0]];
      for (const p of g) {
        const last = sums[sums.length - 1];
        sums.push([last[0] + p[0], last[1] + p[1]]);
      }
      const smooth = (w: number): [number, number][] =>
        g.map((_p, j) => {
          const a = Math.max(0, j - w);
          const c = Math.min(n - 1, j + w);
          const k = c - a + 1;
          return [(sums[c + 1][0] - sums[a][0]) / k, (sums[c + 1][1] - sums[a][1]) / k];
        });

      const rows = ROWS.map((d) => {
        const line = smooth(Math.round(Math.max(0, d) / stepPx));
        return line.map((p, j) => {
          const q0 = line[Math.max(0, j - 1)];
          const q1 = line[Math.min(n - 1, j + 1)];
          const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
          const tx = (q1[0] - q0[0]) / l;
          const ty = (q1[1] - q0[1]) / l;
          return [p[0] - ty * d, p[1] + tx * d, tx, ty] as [number, number, number, number];
        });
      });

      const data = new Float32Array(n * m * 9);
      const idx = new Uint16Array((n - 1) * (m - 1) * 6);
      let at = 0;
      for (let j = 0; j < n; j++) {
        const s = j * stepPx;
        const fade = Math.min(1, s / (280 * S_SCALE), (L - s) / (280 * S_SCALE));
        const bVal = 52 + 18 * Math.sin((j / n) * Math.PI);
        ROWS.forEach((d, r) => {
          const [x, y, tx, ty] = rows[r][j];
          data.set([x, y, s, d, 0, bVal, tx, ty, fade], at);
          at += 9;
        });
      }
      at = 0;
      for (let j = 0; j < n - 1; j++) {
        for (let r = 0; r < m - 1; r++) {
          const a = j * m + r;
          const c = a + m;
          idx.set([a, c, a + 1, a + 1, c, c + 1], at);
          at += 6;
        }
      }

      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (const [loc, size, off] of [
        [0, 2, 0],
        [1, 2, 8],
        [2, 2, 16],
        [3, 2, 24],
        [4, 1, 32],
      ]) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, off);
      }
      const ibo = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      return { i, vao, count: idx.length, vbo, ibo, out };
    });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let raf = 0;
    let lastDraw = 0;
    const flat = new Float32Array(SURF.MAX * 4);

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      if (now - lastDraw < 90) return; // ~11 Hz stepped pixel-art cadence
      lastDraw = now;

      const t = surfClock();
      const live: SurfWave[] = [];
      const nWave = Math.floor(t / SURF.T);
      for (let q = nWave - SURF.MAX + 1; q <= nWave; q++) {
        const p = pOf(q, t);
        if (p > -60 && p < SURF.D0) live.push({ ...wave(q), p });
      }
      flat.fill(0);
      live.forEach((w, q) => flat.set([w.p ?? 0, w.a, w.A, w.k], q * 4));

      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(prog);
      gl.uniform2f(uRes, width, height);
      gl.uniform4fv(uWave, flat);
      gl.uniform1i(uN, live.length);
      gl.uniform1f(uTick, Math.floor(t * 8) % 4096);
      gl.uniform1f(uAlpha, 0.76);
      gl.uniform1f(uPx, 2.0);

      for (const bch of beaches) {
        gl.uniform1i(uBeach, bch.i);
        gl.bindVertexArray(bch.vao);
        gl.drawElements(gl.TRIANGLES, bch.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
    };

    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      beaches.forEach((b) => {
        gl.deleteVertexArray(b.vao);
        gl.deleteBuffer(b.vbo);
        gl.deleteBuffer(b.ibo);
      });
      gl.deleteProgram(prog);
    };
  }, [width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-[2]"
    />
  );
};

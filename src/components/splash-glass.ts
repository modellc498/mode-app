/**
 * Pass 29 splash field (raw WebGL2, DPR <= 2).
 * - Photographic galaxy built from the approved reference (sphere, arcs and crystals painted out,
 *   extended to 9:16, 1440x2560): a nebula layer and a separated star layer, each drifting, panning
 *   and slowly rotating at its own rate, plus procedural fine twinkling stars on top (parallax).
 * - Liquid-glass touch ripples bend the galaxy.
 * - The MODE sphere is a real-time magnifying glass lens (≈1.65x at the centre, barrel falloff to the
 *   rim, refraction offset, chromatic rim, fresnel reflection, glossy specular), sampling the live
 *   drifting background. The DOM sphere only carries the MODE letters, which never move.
 * No floating glass / shards.
 */

export type GlassInput = {
  time: number;
  intro: number;
  pointerU: number;
  pointerV: number;
  pointerOn: number;
  parallaxX: number;
  parallaxY: number;
  trail: Float32Array;
  ripple: number;
  arc?: number[]; // Pass 40: [angle, angular length, strength, thickness (in R)]
  shardCanvas?: HTMLCanvasElement | null; // Pass 43: shard layer composited before the lens (same screen-space warp)
  suck?: [number, number, number]; // Pass 49: [dolly zoom, radial stretch, fade to dark]
  pulse?: number; // Pass 37: photon-ring brightening when a pane is absorbed (0..1)
  clean?: number; // Pass 52: 0..1 crossfade to the cleaned nebula (no painted-out smear under the sphere) for the lens view
  lensE?: [number, number, number, number, number]; // Pass 52 lens enter: [lens strength, camera scale, dim, glass opacity, speculars]
  /** Bubble poke P1: [finger x, finger y] in sphere units (centre 0, rim 1, y up), dent depth (sphere radii), wobble. */
  poke?: [number, number, number, number];
  /** Build 28: medallion size / the height-fitted size the galaxy was painted for (1 = no change, <1 on width-fitted phones). */
  bgScale?: number;
  /** Build 29: SG3 singularity hold-to-enter (lengths in glass radii). Omit when idle. */
  sg?: SingularityInput;
  /** Wind32: GH5-B wind envelope (0..1, already scaled by the wind strength) at four points from the upwind to the
   *  downwind edge of the screen (0.4 s apart end to end, centred on the playback position), so each surge sweeps across. Omit = still water. */
  wind?: [number, number, number, number];
};

/**
 * Build 29 SG3 singularity (pokehold/sg/sg.py, the approved SG3-hold.mp4): a crisp pure-black hole forms at the
 * bubble centre and everything is spaghettified into it: a monotonic radial inflow s(r) = r + g*Lf*exp(-(r-rh)/Lf)
 * (angles preserved -> thins tangentially, stretches radially), a radial zoom Z (the dive), and an outward-trailing
 * radial streak. Two warp groups like the render: the galaxy + glass bubble, and the gold arcs + MODE letters
 * (fgCanvas, drawn by SplashScreen once the enter fires; until then the DOM arcs/letters stay on top).
 */
export type SingularityInput = {
  /** dive zoom (1 = none) */
  Z: number;
  /** horizon radius (glass radii) */
  rh: number;
  /** extra streak from the zoom */
  zb: number;
  /** far-field darkening 0..1 */
  dark: number;
  /** galaxy + glass group: [g, Lf (glass radii), ks] */
  gal: [number, number, number];
  /** arcs + letters group: [g, Lf (glass radii), ks] */
  fg: [number, number, number];
  /** final fade to black 0..1 */
  blk: number;
  fgCanvas?: HTMLCanvasElement | null;
};

export type GlassField = {
  draw: (input: GlassInput) => void;
  resize: () => void;
  dispose: () => void;
  sync?: () => void;
  warm?: () => void;
  /** Resolves once every splash image is downloaded, decoded and uploaded (never rejects). */
  ready?: Promise<void>;
  readonly webgl: boolean;
};

/** Download + decode an image off the main thread before anyone draws it. Never rejects. */
function decoded(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      resolve(ok && img.naturalWidth > 0 ? img : null);
    };
    img.onload = () => {
      if (typeof img.decode === "function") img.decode().then(() => finish(true), () => finish(true));
      else finish(true);
    };
    img.onerror = () => finish(false);
    img.src = src;
  });
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    (window as Window & { __glError?: string }).__glError = gl.getShaderInfoLog(shader) || "shader";
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function program(gl: WebGL2RenderingContext, vert: string, frag: string) {
  const vs = compile(gl, gl.VERTEX_SHADER, vert);
  const fs = compile(gl, gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    (window as Window & { __glError?: string }).__glError = gl.getProgramInfoLog(prog) || "link";
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

const FS_VERT = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Build 29 GX1-D2 "fly-through" (enter-concepts/videos/galaxy/src/deep.py D2, Alexander's pick over plain GX1): a slow
// forward dolly toward the sphere. The nebula is split into bands by mip level (low ~σ26 px, mid + fine) and each band
// is advected by a 2-phase flow map whose velocity is a gentle curl flow plus an expansion away from the vanishing
// point behind the sphere (low 0.35 %/s, period 5 s; mid + fine 0.45 %/s, period 2.5 s, variance-preserving so the
// detail never softens), domain-warped by a looping 2-octave noise (7 px + 2.4 px), and the bright clouds breathe
// (amount 0.30, per-cloud phase). The photographic stars stay put (at infinity, normal twinkle); 21 dust sprites and
// 1260 3D star points stream outward from behind the sphere (z 2.6 -> 1.0, 30 s life, 3 copies per ray offset 10 s,
// fade in far / out near). No tilt sensors. Units below are reference px (540 x 960 frame).
// The soft low band + breathing run in a half-resolution pass; mid + fine at full resolution in COMP.
const GX_COMMON = `
vec2 nebWarp(vec2 px){ if (uNW.z < 1.0001) return px; vec2 d = px - uNW.xy; float r = length(d); float u = clamp(r / uNW.w, 0.0, 1.0); float sm = u * u * (3.0 - 2.0 * u); return uNW.xy + d * mix(uNW.z, 1.0, sm); }
// cover-fit the 9:16 texture, then zoom/pan/rotate for drift
vec2 layerUv(vec2 uv, float zoom, float rot, vec2 pan){
  float sa = uRes.x / uRes.y;
  vec2 c = (uv - 0.5) * vec2(sa, 1.0);
  c = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * c;
  float ta = uTexAspect.x;
  c *= vec2(1.0 / ta, 1.0);
  vec2 rr = c * zoom + 0.5 + pan;
  return vec2(rr.x, 1.0 - rr.y); // Pass 44: image rows top->bottom (the master frame must be upright)
}
const float OM = 0.62831853; // one loop = 10 s
const float L_LO = 7.4, L_BR = 4.3, L_GL = 6.5; // mip levels ~ the band blurs (σ26 / σ3 / σ14 px)
vec4 nz(vec2 p){ return (texture(uNz, p) - 0.5) * 6.0; } // unit-std tileable noise: rg = curl flow, ba = scalar pair
vec2 panNeb(float t){ return vec2(sin(t * 0.05) * 0.006 + sin(t * 0.021) * 0.004, cos(t * 0.043) * 0.004 + sin(t * 0.017) * 0.003); }
float zoomBreath(float t){ return 1.0 - 0.024 * (0.5 - 0.5 * cos(t * 6.2831853 / 16.0)); } // Pass 47: very slow camera push-in
vec2 refPx(vec2 uv){ return uv * vec2(uRes.x / uRes.y, 1.0) * 960.0; }
vec2 refToUv(){ return vec2(uRes.y / uRes.x, 1.0) / 960.0; }
vec2 gxWarp(vec2 P, float t){ // looping domain warp (circle in noise space), 7 px + 2.4 px
  return nz(P / 768.0 + 0.35 * vec2(cos(OM * t), sin(OM * t)) + vec2(0.37, 0.71)).ba * 7.0
       + nz(P / 288.0 + 0.35 * vec2(cos(2.0 * OM * t + 1.1), sin(2.0 * OM * t + 1.1)) + vec2(0.13, 0.29)).ba * 2.4;
}
float cloudLum(vec3 c){ float L = dot(c, vec3(0.299, 0.587, 0.114)); return smoothstep(0.0, 1.0, clamp((L - 0.13) / 0.25, 0.0, 1.0)); }
`;

// half resolution: rgb = (low * breathe + glow) * 0.8, a = breathe - 0.5
const NEB_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uNeb; uniform sampler2D uNz;
uniform vec2 uRes; uniform vec2 uTexAspect; uniform float uTime; uniform vec2 uParallax; uniform vec4 uNW; uniform vec2 uVP;
${GX_COMMON}
void main(){
  float t = uTime;
  vec2 par = panNeb(t) + uParallax * 0.006;
  float zb = zoomBreath(t);
  vec2 base = nebWarp(vUv * uRes) / uRes;
  vec2 P = refPx(vUv), k2u = refToUv();
  vec2 v = nz(P / 960.0).rg * 1.6 + 0.0035 * (P - uVP); // curl flow + expansion from the vanishing point, px/s
  vec2 w1 = gxWarp(P, t);
  vec3 lo = vec3(0.0);
  for (int j = 0; j < 2; j++) {
    float tau = fract(t / 5.0 + 0.5 * float(j));
    float w = sin(3.14159265 * tau); w *= w;
    float k = (tau - 0.5) * 5.0;
    lo += w * textureLod(uNeb, layerUv(base - (w1 * 1.2 + v * k) * k2u, zb, 0.0, par), L_LO).rgb;
  }
  // breathing clouds (per-cloud phase), measured at the warp-only coordinates like the render
  vec2 uH = layerUv(base - w1 * 0.8 * k2u, zb, 0.0, par);
  float br = cloudLum(textureLod(uNeb, uH, L_BR).rgb);
  float ph = nz(P / 1056.0 + vec2(0.61, 0.17)).b * 1.4;
  float b = 0.5 + 0.5 * sin(OM * t + ph * 3.14159265);
  float mul = 1.0 + 0.30 * 0.35 * (b - 0.5) * 2.0 * br;
  vec3 g6 = textureLod(uNeb, uH, L_GL).rgb;
  vec3 glow = g6 * cloudLum(g6) * (0.30 * (b - 0.45));
  frag = vec4(clamp((lo * mul + glow) * 0.8, 0.0, 1.0), clamp(mul - 0.5, 0.0, 1.0));
}
`;

const COMP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uNeb; uniform sampler2D uStars; uniform sampler2D uNebC; uniform float uClean;
uniform sampler2D uNebL; uniform sampler2D uNz; uniform float uGx; uniform vec2 uVP;
uniform vec2 uRes; uniform vec2 uTexAspect; uniform float uTime; uniform float uIntro; uniform float uReady;
uniform vec2 uParallax; uniform vec4 uNW;
// Build 28: when the medallion is width-fitted (smaller than the painted composition), pull the nebula in around
// the sphere by the same factor so its dark under-sphere disk, streaks and ring ghosts still hug the smaller sphere.
// Monotonic radial remap: x1/k at the centre, identity from uNW.w outward.
${GX_COMMON}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  // Pass 44: the reference master frame, exactly. Two layers (nebula / stars) pan + parallax slowly, no swirl.
  float t = uTime;
  vec2 par = uParallax;
  vec2 panN = panNeb(t);
  float zb = zoomBreath(t); // Pass 47: very slow camera push-in / breathing
  vec3 neb;
  if (uGx > 0.5) {
    // Build 29 D2: low band + breathing (half-res pass) + mid/fine bands here at full resolution, same flow + warp
    vec4 h = texture(uNebL, vUv);
    float mul = h.a + 0.5;
    vec2 base = nebWarp(vUv * uRes) / uRes;
    vec2 P = refPx(vUv), k2u = refToUv(), pn = panN + par * 0.006;
    vec2 v = nz(P / 960.0).rg * 1.6 + 0.0045 * (P - uVP);
    vec2 w1 = gxWarp(P, t);
    vec3 md = vec3(0.0); float ws2 = 0.0;
    for (int j = 0; j < 2; j++) {
      float tau = fract(t / 2.5 + 0.5 * float(j));
      float w = sin(3.14159265 * tau); w *= w;
      float k = (tau - 0.5) * 2.5;
      vec2 u = layerUv(base - (w1 + v * k) * k2u, zb, 0.0, pn);
      md += w * (texture(uNeb, u).rgb - textureLod(uNeb, u, L_LO).rgb);
      ws2 += w * w;
    }
    md *= inversesqrt(max(ws2, 1e-4)); // variance-preserving: the detail never softens at the 50/50 point
    neb = max(h.rgb * 1.25 + md * mul, 0.0);
  } else {
    vec2 nUv = layerUv(nebWarp(vUv * uRes) / uRes, zb, 0.0, panN + par * 0.006);
    neb = texture(uNeb, nUv).rgb;
    if (uClean > 0.001) neb = mix(neb, texture(uNebC, nUv).rgb, uClean); // Pass 52: lens enter only
  }
  vec2 sUv = layerUv(vUv, zb * 0.995, 0.0, panN * 1.6 + par * 0.012);
  vec3 st = texture(uStars, sUv).rgb;
  float tw = 1.0 + 0.22 * sin(t * 1.7 + hash(floor(sUv * 900.0)) * 40.0);
  vec3 col = neb + st * tw;
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;
  col *= smoothstep(0.0, 0.42, uIntro) * uReady;
  frag = vec4(col, 1.0);
}
`;

// D2 dust sprites (21 soft quads, drawn into the galaxy target): density d absorbs (x(1 - 0.38 d)) and glows (+0.12 d tint)
const DUST_VERT = `#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uRes; uniform vec3 uQ; uniform vec2 uCell;
out vec2 vT;
void main(){ vT = uCell + (aPos * 0.5 + 0.5) * vec2(1.0 / 3.0, 0.5); vec2 p = uQ.xy + aPos * uQ.z; gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0); }
`;
const DUST_FRAG = `#version 300 es
precision highp float;
in vec2 vT; out vec4 frag;
uniform sampler2D uDust; uniform float uF; uniform vec3 uTint;
void main(){ float d = clamp(texture(uDust, vT).r * uF, 0.0, 1.0); frag = vec4(uTint * (0.12 * d), 0.38 * d); }
`;
// D2 3D star points (1260): position, size and brightness from the depth z, all on the GPU
const PART_VERT = `#version 300 es
layout(location=0) in vec4 aP; // X, Y (ref px at the near plane), life phase, sigma (ref px)
layout(location=1) in vec4 aC; // rgb, amplitude
uniform vec2 uRes; uniform vec2 uVP; uniform float uTime; uniform float uFade;
out vec3 vCol; out float vSig; out float vSize;
void main(){
  float u = fract(uTime / 30.0 + aP.z);
  float z = 2.6 - 1.6 * u;
  float k = uRes.y / 960.0;
  float fade = smoothstep(0.0, 0.3, u) * (1.0 - smoothstep(0.82, 1.0, u));
  float grow = pow(2.6 / z, 0.7);
  float amp = aC.a * fade * (1.0 + 0.12 * sin(1.25663706 * uTime + aP.z * 61.0)) * pow(2.6 / z, 0.4) / pow(grow, 1.2);
  float sig = aP.w * grow * k;
  float se = max(sig, 0.6); // sub-pixel stars: same energy over at least ~1 px (no shimmer as they move)
  vCol = aC.rgb * amp * (sig * sig) / (se * se) * uFade;
  vSig = se;
  vSize = ceil(se * 7.0) + 2.0;
  gl_PointSize = vSize;
  vec2 pos = uVP + aP.xy / z * k;
  gl_Position = amp * uFade < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(pos / uRes * 2.0 - 1.0, 0.0, 1.0);
}
`;
const PART_FRAG = `#version 300 es
precision highp float;
in vec3 vCol; in float vSig; in float vSize; out vec4 frag;
void main(){ vec2 d = (gl_PointCoord - 0.5) * vSize; float g = exp(-dot(d, d) / (2.0 * vSig * vSig)); frag = vec4(vCol * g, 1.0); }
`;

/** Tileable unit-std noise for the galaxy (256², RGBA8: rg = curl of a smooth stream function, ba = two smooth fields). */
function noiseTexel(): Uint8Array {
  const N = 256;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const waves = (count: number, kmin: number, kmax: number) =>
    Array.from({ length: count }, () => {
      let kx = 0, ky = 0;
      while (Math.hypot(kx, ky) < kmin || Math.hypot(kx, ky) > kmax) { kx = Math.round((rnd() * 2 - 1) * kmax); ky = Math.round((rnd() * 2 - 1) * kmax); }
      return { kx, ky, ph: rnd() * Math.PI * 2, a: 0.6 + 0.8 * rnd() };
    });
  const psi = waves(24, 2, 4.5), fb = waves(24, 2, 5), fa = waves(24, 2, 5);
  const f = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    const u = (x / N) * Math.PI * 2, v = (y / N) * Math.PI * 2, i = y * N + x;
    let gx = 0, gy = 0, b = 0, a = 0;
    for (const w of psi) { const s = -w.a * Math.sin(w.kx * u + w.ky * v + w.ph); gx += s * w.kx; gy += s * w.ky; }
    for (const w of fb) b += w.a * Math.cos(w.kx * u + w.ky * v + w.ph);
    for (const w of fa) a += w.a * Math.cos(w.kx * u + w.ky * v + w.ph);
    f[0][i] = gy; f[1][i] = -gx; f[2][i] = b; f[3][i] = a; // curl (d psi/dy, -d psi/dx)
  }
  const mag = Array.from(f[0], (vx, i) => Math.hypot(vx, f[1][i])).sort((p, q) => p - q);
  const m95 = mag[Math.floor(mag.length * 0.95)] || 1;
  const std = (g: Float32Array) => Math.sqrt(g.reduce((acc, q) => acc + q * q, 0) / g.length) || 1;
  const sc = [1 / m95, 1 / m95, 1 / std(f[2]), 1 / std(f[3])];
  const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i += 1) for (let c = 0; c < 4; c += 1) out[i * 4 + c] = Math.max(0, Math.min(255, Math.round((0.5 + (f[c][i] * sc[c]) / 6) * 255)));
  return out;
}

/** D2 particle sets (seeded): 420 star rays x 3 copies, 7 dust rays x 3 copies -> the whole set repeats every 10 s. */
function d2Particles() {
  let seed = 400;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pal = [[235, 240, 255], [215, 200, 255], [200, 240, 240], [255, 232, 195]];
  const pick = () => { const r = rnd(); return pal[r < 0.5 ? 0 : r < 0.72 ? 1 : r < 0.92 ? 2 : 3]; };
  const stars = new Float32Array(420 * 3 * 8);
  for (let i = 0; i < 420; i += 1) {
    const X = (rnd() * 2 - 1) * 310, Y = (rnd() * 2 - 1) * 520, ph = rnd();
    const sig = 0.42 + 0.33 * rnd(), amp = rnd() < 0.12 ? 0.7 + 0.3 * rnd() : 0.22 + 0.33 * rnd();
    const c = pick();
    for (let k = 0; k < 3; k += 1) {
      const o = (i * 3 + k) * 8;
      stars.set([X, Y, (ph + k / 3) % 1, sig, c[0] / 255, c[1] / 255, c[2] / 255, amp], o);
    }
  }
  seed = 600;
  const dust: { x: number; y: number; ph: number; cell: number; tint: number }[] = [];
  for (let i = 0; i < 7; i += 1) {
    const x = (rnd() * 2 - 1) * 370, y = (rnd() * 2 - 1) * 580, ph = rnd(), tint = rnd();
    for (let k = 0; k < 3; k += 1) dust.push({ x, y, ph: (ph + k / 3) % 1, cell: i % 6, tint });
  }
  return { stars, dust };
}

const RIPPLE_MAX = 10;
/** Wind32: wind direction in screen space (height units, y up): from the upper left toward the lower right. */
const WIND_DIR = [0.8192, -0.5736] as const;
/** Wind32: peak refraction offset of the wind wavelets (uv of the screen height; touch ripples peak at 0.012). */
const WIND_AMP = 0.0055;
const WIND_ENC = 100.0; // Wind32: wind field offset encoding (uv * 100 around 0.5 in RGBA8)
const POST_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec3 uRip[${RIPPLE_MAX}]; uniform sampler2D uShard; uniform float uShardOn; uniform vec3 uLensP;
uniform sampler2D uWind; uniform float uWindOn;
const float LIFE = 1.7;
void main(){
  float asp = uRes.x / uRes.y;
  vec2 off = vec2(0.0);
  float crest = 0.0;
  float sheen = 0.0;
  if (uWindOn > 0.5) { // Wind32: the half-res wind field (refraction offset + wavelet sheen), under the touch ripples
    vec4 wf = texture(uWind, vUv);
    off = (wf.rg - 0.5) * (1.0 / ${WIND_ENC.toFixed(1)});
    sheen = wf.b;
  }
  for (int i = 0; i < ${RIPPLE_MAX}; i++) {
    float age = uRip[i].z;
    if (age < 0.0 || age > LIFE) continue;
    vec2 q = (vUv - uRip[i].xy) * vec2(asp, 1.0);
    float d = length(q);
    float rr = 0.04 + age * 0.24; // Build 29: calmer water rings (was 0.42/s)
    float w = 0.035 + age * 0.05;
    float x = d - rr;
    float life = pow(1.0 - age / LIFE, 2.0) * smoothstep(0.0, 0.06, age);
    float env = exp(-x * x / (w * w)) * life;
    float wave = sin(x * 70.0 - age * 3.0) * env;
    vec2 dir = q / max(d, 1e-4);
    off += dir * wave * 0.012 / vec2(asp, 1.0);
    crest += max(wave, 0.0) * max(0.0, dot(dir, normalize(vec2(-0.5, 0.8))) + 0.3);
  }
  vec3 col = vec3(
    texture(uTex, vUv + off * 1.07).r,
    texture(uTex, vUv + off).g,
    texture(uTex, vUv + off * 0.93).b
  );
  if (uShardOn > 1.5) {
    vec4 sh = texture(uShard, vUv + off);
    // Pass 43: shards vanish exactly at the glass rim in SOURCE space; the lens squeezes this band to a thin line
    float rs = length((vUv + off) * uRes - uLensP.xy) / max(uLensP.z, 1.0);
    sh *= smoothstep(1.0, 1.16, rs);
    col = col * (1.0 - sh.a) + sh.rgb;
  }
  col += vec3(0.85, 0.9, 1.0) * pow(clamp(crest, 0.0, 1.0), 2.0) * 0.09;
  col += vec3(0.72, 0.82, 1.0) * sheen * (0.09 + 0.35 * col); // faint cool glint on the wavelet faces (lit by what is under them)
  frag = vec4(col, 1.0);
}
`;

/**
 * Wind32: wind gusts across the water, driven by the GH5-B wind envelope (splash-wind.ts). Rendered at half resolution
 * into an RGBA8 field (rg = refraction offset in uv, b = sheen) that the ripple pass samples once.
 * - Fine wavelets: two octaves of the tileable curl-noise texture (its rg channels are the gradient of a smooth
 *   potential), squeezed along the wind so the crests lie across it (about 2.5:1), both drifting downwind at
 *   different speeds so the pattern evolves instead of sliding.
 * - Cat's paws: a large soft noise mask travelling downwind faster than the wavelets; ripples are strong inside a
 *   patch and faint between patches.
 * - Intensity = envelope, 0.2 s early at the upwind edge and 0.2 s late at the downwind edge (the gust sweeps across).
 * - The glass sphere stays still: the field fades to zero just outside the lens rim.
 * Cost: 3 noise fetches per half-res pixel.
 */
const WIND_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uNz; uniform vec2 uRes; uniform vec4 uWE; uniform vec2 uWD; uniform vec2 uWS;
uniform vec4 uWO; uniform vec2 uWM; uniform vec3 uLensP; uniform float uWAmp;
void main(){
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(vUv.x * asp, vUv.y);
  vec2 d = uWD, n = vec2(-uWD.y, uWD.x);
  float a = dot(p, d), c = dot(p, n);
  float s = clamp((a - uWS.x) * uWS.y, 0.0, 1.0) * 3.0;
  float e = s < 1.0 ? mix(uWE.x, uWE.y, s) : s < 2.0 ? mix(uWE.y, uWE.z, s - 1.0) : mix(uWE.z, uWE.w, s - 2.0);
  float m = texture(uNz, vec2(a * 0.42, c * 0.62) + uWM).a;
  m = smoothstep(0.48, 0.70, m);
  vec4 t1 = texture(uNz, vec2(a * 4.2, c * 2.5) + uWO.xy);
  vec4 t2 = texture(uNz, vec2(a * 9.0, c * 6.0) + uWO.zw);
  // gradient of the potential in texture space (r = d/dy, g = -d/dx), mapped back to screen space (chain rule)
  vec2 g1 = vec2(-(t1.g - 0.5), t1.r - 0.5) * vec2(4.2, 2.5);
  vec2 g2 = vec2(-(t2.g - 0.5), t2.r - 0.5) * vec2(9.0, 6.0);
  vec2 g = g1 * 0.9 + g2 * 0.36; // ~1 at the 95th percentile -> peak offset ~WIND_AMP in a gust patch at full surge
  vec2 G = d * g.x + n * g.y;
  float lr = max(uLensP.z, 1.0);
  float rl = length(vUv * uRes - uLensP.xy) / lr;
  float calm = uLensP.z > 1.0 ? smoothstep(1.12, 1.6, rl) : 1.0;
  float amp = e * (0.1 + 0.9 * m) * calm;
  vec2 off = G * amp * uWAmp / vec2(asp, 1.0);
  float lit = max(0.0, dot(G, normalize(vec2(-0.45, 0.89))));
  float sh = clamp(pow(lit, 1.5) * amp * 1.4, 0.0, 1.0);
  frag = vec4(clamp(0.5 + off * ${WIND_ENC.toFixed(1)}, 0.0, 1.0), sh, 1.0);
}
`;


const LENS_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec3 uLens; uniform float uLensOn; uniform float uTime; uniform float uPulse; uniform vec4 uArc;
uniform sampler2D uSph; uniform sampler2D uNebS; uniform sampler2D uStarS; uniform sampler2D uNebCS; uniform float uCleanS; uniform sampler2D uShard; uniform float uShardOn; uniform float uSphOn;
uniform vec3 uSuck; // Pass 49: x = dolly zoom (>=1), y = radial stretch, z = fade to dark
uniform vec4 uPoke; uniform float uPokeOn; uniform vec4 uNW;
// Build 28: when the medallion is width-fitted (smaller than the painted composition), pull the nebula in around
// the sphere by the same factor so its dark under-sphere disk, streaks and ring ghosts still hug the smaller sphere.
// Monotonic radial remap: x1/k at the centre, identity from uNW.w outward.
vec2 nebWarp(vec2 px){ if (uNW.z < 1.0001) return px; vec2 d = px - uNW.xy; float r = length(d); float u = clamp(r / uNW.w, 0.0, 1.0); float sm = u * u * (3.0 - 2.0 * u); return uNW.xy + d * mix(uNW.z, 1.0, sm); }
 // bubble poke P1: xy finger (sphere units, y up), z dent depth (R), w wobble
uniform vec4 uLE; uniform float uLES; // Pass 52 lens enter: x = lens strength, y = camera scale, z = dim, w = glass opacity; uLES = lingering speculars
vec3 txm(vec2 p){ vec2 uv = p / uRes; uv = 1.0 - abs(1.0 - mod(uv, 2.0)); return texture(uTex, uv).rgb; } // mirrored edges (wide lens view)
vec3 film(vec3 c, vec2 fc){ float n = fract(sin(dot(fc + fract(uTime * 7.0) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; return c + n * (1.0 / 255.0); }
vec3 tx(vec2 p){ return texture(uTex, p / uRes).rgb; }
// static (rest) galaxy at a screen position: same height-fit mapping as the composite pass, pan 0
vec2 restQ(vec2 p){ vec2 uv = p / uRes; float sa = uRes.x / uRes.y; vec2 c = (uv - 0.5) * vec2(sa, 1.0); c *= vec2(1.0 / 0.5625, 1.0); vec2 q = c + 0.5; return vec2(q.x, 1.0 - q.y); }
vec3 restG(vec2 p){ vec2 qn = restQ(nebWarp(p)); vec2 qs = restQ(p);
  vec3 n = texture(uNebS, qn).rgb; if (uCleanS > 0.001) n = mix(n, texture(uNebCS, qn).rgb, uCleanS);
  return n + texture(uStarS, qs).rgb; }

// Bubble poke P1 (pokehold/poke.py): a soft elastic dent on the glass. Height field on the sphere surface
// (gaussian over the great-circle distance from the finger, sigma 0.21 R), refraction + highlight from its slope,
// a faint reflection of the galaxy in the dent walls, and a slight squash along the finger axis (wobble).
const vec3 PK_L = vec3(-0.4504, 0.6006, 0.6606);
const vec3 PK_H = vec3(-0.2472, 0.3296, 0.9112);
float pokeH(vec2 p){
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - dot(p, p))));
  vec3 f = vec3(uPoke.xy, sqrt(max(0.0, 1.0 - dot(uPoke.xy, uPoke.xy))));
  float g = acos(clamp(dot(n, f), -1.0, 1.0));
  return -uPoke.z * exp(-g * g / 0.0882);
}
void pokeWarp(vec2 p, out vec2 pw, out float sh, out float sp, out vec2 g){
  pw = p; sh = 1.0; sp = 0.0; g = vec2(0.0);
  float D = uPoke.z;
  if (abs(D) > 1e-4) {
    const float E = 0.003;
    float e = pokeH(p) / -D;
    g = vec2(pokeH(p + vec2(E, 0.0)) - pokeH(p - vec2(E, 0.0)), pokeH(p + vec2(0.0, E)) - pokeH(p - vec2(0.0, E))) / (2.0 * E);
    float rim = clamp(sqrt(max(0.0, 1.0 - dot(p, p))) * 4.0, 0.0, 1.0);
    pw += D * e * p * 0.9 + 0.303 * g * rim;
    vec3 n = normalize(vec3(-g, 1.0));
    sh = (1.0 + 2.0 * (dot(n, PK_L) - PK_L.z)) * (1.0 - 0.15 * max(D, 0.0) / 0.11 * e);
    sp = max(pow(clamp(dot(n, PK_H), 0.0, 1.0), 220.0) - pow(PK_H.z, 220.0), 0.0) * 0.7;
  }
  float w = uPoke.w;
  if (abs(w) > 1e-4) {
    float L = length(uPoke.xy); vec2 u = L > 1e-4 ? uPoke.xy / L : vec2(1.0, 0.0); vec2 v = vec2(-u.y, u.x);
    pw = u * (dot(pw, u) / (1.0 - w)) + v * (dot(pw, v) / (1.0 + 0.6 * w));
  }
}
// the glass sphere at sphere-unit point p (identical to the old inline code when no poke is active)
vec3 glassIn(vec2 p, vec2 c, float R, out float al){
  vec2 pw = p; float sh = 1.0, sp = 0.0; vec2 g = vec2(0.0);
  if (uPokeOn > 0.5) pokeWarp(p, pw, sh, sp, g);
  vec4 sph = texture(uSph, vec2(0.5 + pw.x * (166.0 / 360.0), 0.5 - pw.y * (166.0 / 360.0)));
  float rs = length(pw);
  float q = min(rs, 0.999); float z = sqrt(1.0 - q * q);
  float k = mix(0.6, 1.0, pow(q, 2.6));
  vec2 src = c + pw * R * k;
  vec3 delta = tx(src) - restG(src);
  float F = pow(1.0 - z, 3.0);
  vec3 inC = sph.rgb + delta * 0.5 * (1.0 - F) * smoothstep(1.0, 0.9, rs);
  if (uPokeOn > 0.5) {
    inC = inC * sh + sp * sph.a * vec3(1.0, 0.96, 0.98) * 0.85;
    float ew = clamp(length(g) * 1.6, 0.0, 0.45) * sph.a;
    if (ew > 0.002) { vec3 env = tx(c + p * R + 1.414 * R * g) * 1.3; inC = mix(inC, 1.0 - (1.0 - inC) * (1.0 - env), ew); }
  }
  al = sph.a;
  return inC;
}

// Pass 44: the reference sphere is the master; the live galaxy only adds its MOTION (lens view now - lens view at rest).
// Shards are composited here with a radial squeeze outside the rim (no rotation, galaxy untouched) and vanish at the rim.
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec3 base = texture(uTex, vUv).rgb;
  vec2 c = uLens.xy; float R = uLens.z;
  vec2 d = fc - c; float r = length(d); float rr = r / max(R, 1.0);
  vec2 dir = d / max(r, 1e-3);
  vec3 col = base;
  if (uLE.x > 0.0001 || uLE.y > 1.0001 || uLE.w < 0.9999 || uLES > 0.0001) {
    // Pass 52: the glass clears into a true lens. Outside: space bends toward it (tangential arcs).
    // Inside: ball-lens refraction - an inverted, fisheye-compressed wide view of the galaxy. The camera (uLE.y) moves in.
    float g = uLE.x; float s = uLE.y;
    float Rl = R * 1.03 * s;
    float fo = 1.0 - g * 0.62 * Rl * Rl / max(r * r, Rl * Rl);
    float x = clamp(r / max(Rl, 1.0), 0.0, 1.0);
    float x2 = x * x;
    float K = 1.75 * (1.0 + 0.55 * x2 * x2);
    float aa = max(1.0, 1.3 * uRes.x / 1080.0);
    float inside = clamp((Rl - r) / aa + 0.5, 0.0, 1.0);
    float f1 = fo * (1.0 - inside) + (-K) * inside * g + (1.0 - g) * inside;
    col = txm(c + d * f1 / s);
    if (g > 0.0001) {
      float disp = x2 * x2 * x2 * inside * 0.6 * g;
      if (disp > 0.001) {
        float fb = fo * (1.0 - inside) + (-K * 1.018) * inside * g + (1.0 - g) * inside;
        float fr = fo * (1.0 - inside) + (-K * 0.982) * inside * g + (1.0 - g) * inside;
        col = mix(col, vec3(txm(c + d * fr / s).r, col.g, txm(c + d * fb / s).b), disp);
      }
      col *= 1.0 - 0.35 * x2 * x2 * x2 * x2 * inside * g;
    }
    col *= uLE.z;
    if (R > 2.0 && uSphOn > 0.5) {
      vec2 p = d / (R * s); float rs = length(p);
      if (rs < (uPokeOn > 0.5 ? 1.08 : 1.04)) {
        vec4 sph = texture(uSph, vec2(0.5 + p.x * (166.0 / 360.0), 0.5 - p.y * (166.0 / 360.0)));
        if (uLE.w > 0.001 && uLensOn > 0.001) { // the dark glass sphere (same as idle at the start) fades as the lens clears
          float al; vec3 inC = glassIn(p, c, R, al);
          col = mix(col, inC, al * uLensOn * uLE.w);
        }
        if (uLES > 0.001) { vec3 sp = clamp((sph.rgb - 0.2) * 1.5, 0.0, 1.0) * sph.a * uLES; col = 1.0 - (1.0 - col) * (1.0 - sp); }
      }
    }
  } else {
  if (uSuck.x > 1.0001 || uSuck.y > 0.0001) { // Pass 49: sucked in - the camera dollies toward the sphere; the galaxy stretches radially into it
    vec3 acc = vec3(0.0);
    for (int k = 0; k < 7; k++) { float s = (1.0 - uSuck.y * float(k) / 6.0) / uSuck.x; acc += tx(c + d * s); }
    col = acc / 7.0;
  }
  if (R > 2.0 && rr < (uPokeOn > 0.5 ? 1.08 : 1.04) && uLensOn > 0.001 && uSphOn > 0.5) {
    float al; vec3 inC = glassIn(d / R, c, R, al);
    col = mix(col, inC, al * uLensOn);
  }
  }
  col *= 1.0 - uSuck.z;
  frag = vec4(film(col, fc), 1.0);
}
`;

// Build 29 SG3 singularity pass (pokehold/sg/sg.py warp_group + frame): samples the finished frame (galaxy + glass)
// and the arcs/letters layer, each through its own inflow + dive zoom + outward radial streak, then the horizon.
const SG_N = 12;
const SG_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uTex; uniform sampler2D uFg; uniform float uFgOn;
uniform vec2 uRes; uniform vec3 uC;  // centre (px, y up), glass radius (px)
uniform vec4 uSG;                    // Z, rh (px), zb, dark
uniform vec3 uGal; uniform vec3 uFgW; // g, Lf (px), ks
uniform float uBlk; uniform float uTime;
float edgeDist(vec2 dir){ // distance from the centre to the frame edge (1 px in) along dir
  vec2 lo = uC.xy - 1.0, hi = uRes - 2.0 - uC.xy;
  float tx = dir.x > 1e-5 ? hi.x / dir.x : (dir.x < -1e-5 ? lo.x / -dir.x : 1e9);
  float ty = dir.y > 1e-5 ? hi.y / dir.y : (dir.y < -1e-5 ? lo.y / -dir.y : 1e9);
  return max(min(tx, ty), 1.0);
}
// monotonic inflow s(r) = r + g Lf exp(-(r - rh)/Lf), source = s / Z, softly kept inside the real frame (no mirrored edges)
float srcR(float r, vec3 W, float Z, float rh, float edge, out float slope, out float D){
  float ex = exp(-max(r - rh, 0.0) / W.y);
  D = W.x * W.y * ex; slope = 1.0 - W.x * ex;
  float s = r + D; float base = r / Z; float room = max(edge - base, 1.0);
  return base + room * tanh(clamp((s / Z - base) / room, -9.0, 9.0));
}
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 d = fc - uC.xy; float r = max(length(d), 1e-3); vec2 dir = d / r;
  float Z = uSG.x, rh = uSG.y, zb = uSG.z;
  float edge = edgeDist(dir);
  float R = uC.z;
  // galaxy + glass group
  float sl, D; float s0 = srcR(r, uGal, Z, rh, edge, sl, D);
  float tg = clamp(r / max(s0 * Z, 1e-3), 0.0, 1.0);          // tangential compression (converging -> thinner, dimmer)
  float Lo = min((uGal.z * D + zb * (r + D)) / max(sl, 0.05), 1.2 * R);
  vec3 acc = vec3(0.0);
  for (int k = 0; k < ${SG_N}; k++) {
    float rk = max(r - Lo * (float(k) + 0.5) / float(${SG_N}), 0.0); // streak sampled inward: stays on screen
    float a, b; float sk = srcR(rk, uGal, Z, rh, edge, a, b);
    vec3 c = texture(uTex, (uC.xy + dir * sk) / uRes).rgb; acc += c * c;     // power mean: bright points stay crisp
  }
  vec3 img = sqrt(acc / float(${SG_N})) * pow(clamp(sl, 0.02, 1.0), 0.6) * pow(tg, 0.4);
  // arcs + MODE group (premultiplied)
  if (uFgOn > 0.5) {
    float sf, Df; srcR(r, uFgW, Z, rh, edge, sf, Df);
    float Lf = min((0.15 * zb * (r + Df)) / max(sf, 0.05), 1.2 * R);
    vec4 fa = vec4(0.0);
    for (int k = 0; k < 6; k++) {
      float rk = max(r - Lf * (float(k) + 0.5) / 6.0, 0.0);
      float a, b; float sk = srcR(rk, uFgW, Z, rh, edge, a, b);
      vec4 c = texture(uFg, (uC.xy + dir * sk) / uRes); fa += c * c * c;
    }
    fa = pow(fa / 6.0, vec4(1.0 / 3.0));
    float df = pow(clamp(sf, 0.02, 1.0), 0.9);
    img = img * (1.0 - fa.a * df) + fa.rgb * df;
  }
  img *= 1.0 - 0.3 * uSG.w;                                            // the dark: never light
  if (rh > 0.3) {                                                      // horizon: thins to nothing, then a crisp black disc
    float fw = 2.0 * uRes.x / 540.0 + 0.04 * rh;
    img *= smoothstep(0.0, 1.0, (r - rh) / fw);
    img *= 1.0 - clamp(rh - r + 0.5, 0.0, 1.0);
  }
  img *= 1.0 - uBlk;
  float n = fract(sin(dot(fc + fract(uTime * 7.0) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  frag = vec4(max(img + n / 255.0 * (1.0 - uBlk), 0.0), 1.0);
}
`;

function smooth01(x: number) {
  const v = Math.max(0, Math.min(1, x));
  return v * v * (3 - 2 * v);
}

function mount2d(canvas: HTMLCanvasElement): GlassField {
  const ctx = canvas.getContext("2d");
  const img = new Image();
  const ready = decoded("/splash-nebula.jpg").then((im) => {
    if (im) img.src = im.src;
  });
  img.src = "/splash-nebula.jpg";
  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  };
  return {
    webgl: false,
    ready,
    resize,
    draw(input) {
      if (!ctx) return;
      resize();
      const w = canvas.width, h = canvas.height;
      ctx.fillStyle = "#05040a"; ctx.fillRect(0, 0, w, h);
      if (img.complete && img.naturalWidth) {
        ctx.globalAlpha = Math.min(1, input.intro * 2);
        const s = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.15;
        const dx = Math.sin(input.time * 0.02) * w * 0.04, dy = Math.cos(input.time * 0.017) * h * 0.04;
        ctx.drawImage(img, (w - img.naturalWidth * s) / 2 + dx, (h - img.naturalHeight * s) / 2 + dy, img.naturalWidth * s, img.naturalHeight * s);
        ctx.globalAlpha = 1;
      }
    },
    dispose() {},
  };
}

export function mountGlass(canvas: HTMLCanvasElement): GlassField {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!gl) return mount2d(canvas);
  const comp = program(gl, FS_VERT, COMP_FRAG);
  const post = program(gl, FS_VERT, POST_FRAG);
  const lensP = program(gl, FS_VERT, LENS_FRAG);
  if (!comp || !post || !lensP) return mount2d(canvas);
  // Build 29: D2 galaxy passes + SG3 singularity pass. If any fails to build, the galaxy stays the build 28 still drift.
  const nebP = program(gl, FS_VERT, NEB_FRAG);
  const dustP = program(gl, DUST_VERT, DUST_FRAG);
  const partP = program(gl, PART_VERT, PART_FRAG);
  const sgP = program(gl, FS_VERT, SG_FRAG);
  const windP = program(gl, FS_VERT, WIND_FRAG); // Wind32: optional; no program -> still water as before
  const gxOk = Boolean(nebP && dustP && partP);

  const tri = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tri);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // D2 dust quad + star points
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const d2 = d2Particles();
  const partVao = gl.createVertexArray();
  gl.bindVertexArray(partVao);
  const partBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, partBuf);
  gl.bufferData(gl.ARRAY_BUFFER, d2.stars, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
  const partCount = d2.stars.length / 8;
  gl.bindVertexArray(vao);

  const makeTex = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([5, 4, 10, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    return t;
  };
  const neb = makeTex();
  const stars = makeTex();
  let loaded = 0;
  let readyAt = -1;
  // Launch fix: every splash image is downloaded and decoded up front and uploaded before the splash
  // reveals (SplashScreen waits on `ready`), so nothing pops in mid-intro: the galaxy, the glass sphere
  // (whose late texture used to leave its equatorial reflection band floating alone) and the lens nebula.
  const upload = (tex: WebGLTexture, im: HTMLImageElement | null, mip: boolean) => {
    if (!im) return false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    return true;
  };
  const load = (tex: WebGLTexture, src: string) =>
    decoded(src).then((im) => {
      if (upload(tex, im, true)) loaded += 1;
    });
  // Pass 52: cleaned nebula for the lens enter (unused until the enter, but decoded before the reveal now)
  const nebC = makeTex(); let nebCOk = 0;
  const sph = makeTex(); let sphOk = 0;
  // D2: tileable flow/warp noise (made here, no download) and the baked dust sprite atlas (deep.py make_sprites)
  const nzTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, nzTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, gxOk ? noiseTexel() : new Uint8Array(256 * 256 * 4).fill(128));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const dustTex = makeTex(); let dustOk = 0;
  const ready: Promise<void> = Promise.all([
    load(neb, "/splash-nebula.jpg"),
    load(stars, "/splash-stars.jpg"),
    decoded("/splash-sphere.png").then((im) => {
      if (!im) return;
      gl.bindTexture(gl.TEXTURE_2D, sph); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      upload(sph, im, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      sphOk = 1;
    }),
    decoded("/splash-nebula-lens.jpg").then((im) => {
      if (upload(nebC, im, true)) nebCOk = 1;
    }),
    gxOk
      ? decoded("/splash-dust.png").then((im) => {
          if (!upload(dustTex, im, false)) return;
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          dustOk = 1;
        })
      : Promise.resolve(),
  ]).then(() => undefined);

  const makeTarget = () => ({ tex: gl.createTexture()!, fbo: gl.createFramebuffer()!, w: 0, h: 0 });
  type Target = ReturnType<typeof makeTarget>;
  const sizeTarget = (t: Target, w: number, h: number) => {
    if (t.w === w && t.h === h) return;
    t.w = w; t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  const scene = makeTarget();
  const shardTex = makeTex(); gl.bindTexture(gl.TEXTURE_2D, shardTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  const rippled = makeTarget();
  const nebHalf = makeTarget(); // D2 low band (half resolution)
  const windT = makeTarget(); // Wind32: half-res wind field
  sizeTarget(windT, 1, 1); // complete from the start (the ripple pass binds it even when the wind is off)
  const composed = makeTarget(); // SG3: the finished frame, warped by the singularity pass
  const fgTex = makeTex(); gl.bindTexture(gl.TEXTURE_2D, fgTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  let galAt = -1, galW = 0, galH = 0; // D2: the galaxy updates at ~30 fps (ripples, poke and the enter stay at 60)

  const L = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);
  const U = {
    neb: L(comp, "uNeb"), stars: L(comp, "uStars"), res: L(comp, "uRes"), texA: L(comp, "uTexAspect"),
    time: L(comp, "uTime"), intro: L(comp, "uIntro"), ready: L(comp, "uReady"), par: L(comp, "uParallax"), nebC: L(comp, "uNebC"), clean: L(comp, "uClean"),
    pTex: L(post, "uTex"), pRes: L(post, "uRes"), pRip: L(post, "uRip[0]"), pSh: L(post, "uShard"), pShOn: L(post, "uShardOn"), pLens: L(post, "uLensP"),
    lTex: L(lensP, "uTex"), lRes: L(lensP, "uRes"), lLens: L(lensP, "uLens"), lOn: L(lensP, "uLensOn"), lTime: L(lensP, "uTime"), lPulse: L(lensP, "uPulse"), lArc: L(lensP, "uArc"), lSph: L(lensP, "uSph"), lNeb: L(lensP, "uNebS"), lStar: L(lensP, "uStarS"), lSh: L(lensP, "uShard"), lShOn: L(lensP, "uShardOn"), lSphOn: L(lensP, "uSphOn"), lSuck: L(lensP, "uSuck"), lLE: L(lensP, "uLE"), lLES: L(lensP, "uLES"), lNebC: L(lensP, "uNebCS"), lClean: L(lensP, "uCleanS"), lPoke: L(lensP, "uPoke"), lPokeOn: L(lensP, "uPokeOn"), lNW: L(lensP, "uNW"), nw: L(comp, "uNW"),
    cNebL: L(comp, "uNebL"), cNz: L(comp, "uNz"), cGx: L(comp, "uGx"), cVP: L(comp, "uVP"),
  };
  const NU = nebP ? { neb: L(nebP, "uNeb"), nz: L(nebP, "uNz"), res: L(nebP, "uRes"), texA: L(nebP, "uTexAspect"), time: L(nebP, "uTime"), par: L(nebP, "uParallax"), nw: L(nebP, "uNW"), vp: L(nebP, "uVP") } : null;
  const DU = dustP ? { res: L(dustP, "uRes"), q: L(dustP, "uQ"), cell: L(dustP, "uCell"), dust: L(dustP, "uDust"), f: L(dustP, "uF"), tint: L(dustP, "uTint") } : null;
  const PU = partP ? { res: L(partP, "uRes"), vp: L(partP, "uVP"), time: L(partP, "uTime"), fade: L(partP, "uFade") } : null;
  const WU = windP ? { nz: L(windP, "uNz"), res: L(windP, "uRes"), we: L(windP, "uWE"), wd: L(windP, "uWD"), ws: L(windP, "uWS"), wo: L(windP, "uWO"), wm: L(windP, "uWM"), lens: L(windP, "uLensP"), amp: L(windP, "uWAmp") } : null;
  const pWind = L(post, "uWind"), pWindOn = L(post, "uWindOn");
  const SU = sgP ? { tex: L(sgP, "uTex"), fg: L(sgP, "uFg"), fgOn: L(sgP, "uFgOn"), res: L(sgP, "uRes"), c: L(sgP, "uC"), sg: L(sgP, "uSG"), gal: L(sgP, "uGal"), fgw: L(sgP, "uFgW"), blk: L(sgP, "uBlk"), time: L(sgP, "uTime") } : null;

  const ripples: { x: number; y: number; t0: number }[] = [];
  let wasDown = false;
  let lastSpawn = { x: 0, y: 0, t: -9 };
  const ripData = new Float32Array(RIPPLE_MAX * 3);
  let sphereEl: HTMLElement | null = null;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  };
  const drawFs = () => { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  const draw: GlassField["draw"] = (input) => {
    resize();
    const W = canvas.width, H = canvas.height, aspect = W / H;
    const t = input.time;
    if (loaded >= 2 && readyAt < 0) readyAt = t;
    const ready = readyAt < 0 ? 0 : Math.min(1, (t - readyAt) / 0.6);
    sizeTarget(scene, W, H);
    sizeTarget(rippled, W, H);

    const down = input.pointerOn > 0.5;
    const ux = input.pointerU, uy = 1 - input.pointerV;
    if (down && !wasDown) { ripples.push({ x: ux, y: uy, t0: t }); lastSpawn = { x: ux, y: uy, t }; }
    else if (down && t - lastSpawn.t > 0.2 && Math.hypot((ux - lastSpawn.x) * aspect, uy - lastSpawn.y) > 0.07) {
      ripples.push({ x: ux, y: uy, t0: t }); lastSpawn = { x: ux, y: uy, t };
    }
    wasDown = down;
    while (ripples.length > RIPPLE_MAX || (ripples.length && t - ripples[0].t0 > 1.8)) ripples.shift();
    for (let i = 0; i < RIPPLE_MAX; i += 1) {
      const r = ripples[i];
      ripData[i * 3] = r ? r.x : 0; ripData[i * 3 + 1] = r ? r.y : 0; ripData[i * 3 + 2] = r ? t - r.t0 : -1;
    }

    // sphere position (lens centre) - also the centre of the Build 28 nebula pull-in
    if (!sphereEl || !sphereEl.isConnected) sphereEl = (canvas.parentElement?.querySelector(".sphere") as HTMLElement | null) ?? document.querySelector(".sphere");
    let lx = 0, ly = 0, lr = 0, lon = 0;
    if (sphereEl) {
      const cb = canvas.getBoundingClientRect();
      const sb = sphereEl.getBoundingClientRect();
      const sx = W / Math.max(1, cb.width);
      lx = (sb.left - cb.left + sb.width / 2) * sx;
      ly = H - (sb.top - cb.top + sb.height / 2) * sx;
      lr = (Math.min(sb.width, sb.height) / 2) * sx;
      let op = 1;
      for (let el: HTMLElement | null = sphereEl; el && el !== canvas.parentElement; el = el.parentElement) {
        const o = parseFloat(el.style.opacity || "1");
        if (!Number.isNaN(o)) op *= o;
      }
      lon = op;
    }
    const bk = Math.max(0.3, Math.min(1, input.bgScale ?? 1));
    const nw: [number, number, number, number] = [lx || W / 2, ly || H / 2, 1 / bk, H * 0.48375]; // reach = the painted medallion width

    const clean = nebCOk ? Math.max(0, Math.min(1, input.clean ?? 0)) : 0;
    // 1. galaxy (Build 29 D2 fly-through; ~30 fps, the target keeps the last frame in between)
    const vpx = lx || W / 2, vpy = ly || H / 2;
    const gx = gxOk && loaded >= 2 ? 1 : 0;
    const galDue = galAt < 0 || W !== galW || H !== galH || t - galAt >= 0.03 || t < galAt || readyAt < 0 || t - readyAt < 0.7 || input.intro < 1;
    if (galDue) {
      galAt = t; galW = W; galH = H;
      const k = H / 960; // reference px -> device px
      if (gx && nebP && NU) {
        const hw = Math.max(1, Math.ceil(W / 2)), hh = Math.max(1, Math.ceil(H / 2));
        sizeTarget(nebHalf, hw, hh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, nebHalf.fbo);
        gl.viewport(0, 0, hw, hh);
        gl.useProgram(nebP);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, neb); gl.uniform1i(NU.neb, 0);
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, nzTex); gl.uniform1i(NU.nz, 6); gl.activeTexture(gl.TEXTURE0);
        gl.uniform2f(NU.res, W, H); gl.uniform2f(NU.texA, 1440 / 2560, 1); gl.uniform1f(NU.time, t);
        gl.uniform2f(NU.par, input.parallaxX, input.parallaxY); gl.uniform4f(NU.nw, nw[0], nw[1], nw[2], nw[3]);
        gl.uniform2f(NU.vp, vpx / k, vpy / k);
        drawFs();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
      gl.viewport(0, 0, W, H);
      gl.useProgram(comp);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, neb); gl.uniform1i(U.neb, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, stars); gl.uniform1i(U.stars, 1);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, nzTex); gl.uniform1i(U.cNz, 6);
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, nebHalf.tex); gl.uniform1i(U.cNebL, 7);
      gl.uniform1f(U.cGx, gx); gl.uniform2f(U.cVP, vpx / k, vpy / k);
      gl.uniform2f(U.res, W, H); gl.uniform2f(U.texA, 1440 / 2560, 1);
      gl.uniform1f(U.time, t); gl.uniform1f(U.intro, input.intro); gl.uniform1f(U.ready, ready);
      gl.uniform2f(U.par, input.parallaxX, input.parallaxY);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, nebC); gl.uniform1i(U.nebC, 5); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(U.clean, clean);
      gl.uniform4f(U.nw, nw[0], nw[1], nw[2], nw[3]);
      drawFs();
      const fade = (input.intro >= 0.42 ? 1 : Math.max(0, input.intro / 0.42) ** 2 * (3 - 2 * Math.max(0, input.intro / 0.42))) * ready;
      if (gx && fade > 0.001) {
        gl.enable(gl.BLEND);
        // dust sprites: absorb + faint glow (premultiplied over), streaming out from the vanishing point
        if (dustOk && dustP && DU) {
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(dustP);
          gl.bindVertexArray(quadVao);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dustTex); gl.uniform1i(DU.dust, 0);
          gl.uniform2f(DU.res, W, H);
          for (const q of d2.dust) {
            const u = (((t / 30 + q.ph) % 1) + 1) % 1;
            const f = smooth01(u / 0.35) * (1 - smooth01((u - 0.75) / 0.25)) * fade;
            if (f < 1e-3) continue;
            const z = 2.6 - 1.6 * u;
            gl.uniform3f(DU.q, vpx + (q.x / z) * k, vpy + (q.y / z) * k, 180 * (2.6 / z) * 0.55 * k);
            gl.uniform2f(DU.cell, (q.cell % 3) / 3, Math.floor(q.cell / 3) * 0.5);
            gl.uniform1f(DU.f, f);
            gl.uniform3f(DU.tint, (165 + (90 - 165) * q.tint) / 255, (120 + (200 - 120) * q.tint) / 255, (245 + (210 - 245) * q.tint) / 255);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
        }
        // 3D star points (additive)
        if (partP && PU) {
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.useProgram(partP);
          gl.bindVertexArray(partVao);
          gl.uniform2f(PU.res, W, H); gl.uniform2f(PU.vp, vpx, vpy); gl.uniform1f(PU.time, t); gl.uniform1f(PU.fade, fade);
          gl.drawArrays(gl.POINTS, 0, partCount);
        }
        gl.disable(gl.BLEND);
        gl.bindVertexArray(vao);
      }
    }

    // 2a. Wind32: wind gusts (half res). Scroll offsets are wrapped to the 1.0 texture tile, so no precision drift.
    const we = input.wind;
    const windOn = Boolean(gx && windP && WU && we && Math.max(we[0], we[1], we[2], we[3]) > 0.004);
    if (windOn && windP && WU && we) {
      const hw = Math.max(1, Math.ceil(W / 2)), hh = Math.max(1, Math.ceil(H / 2));
      sizeTarget(windT, hw, hh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, windT.fbo);
      gl.viewport(0, 0, hw, hh);
      gl.useProgram(windP);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, nzTex); gl.uniform1i(WU.nz, 6); gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(WU.res, W, H);
      gl.uniform4f(WU.we, we[0], we[1], we[2], we[3]);
      gl.uniform2f(WU.wd, WIND_DIR[0], WIND_DIR[1]);
      { // along-wind extent of the screen (height units) for the upwind -> downwind sweep
        const cs = [[0, 0], [aspect, 0], [0, 1], [aspect, 1]].map(([x, y]) => x * WIND_DIR[0] + y * WIND_DIR[1]);
        const a0 = Math.min(...cs), a1 = Math.max(...cs);
        gl.uniform2f(WU.ws, a0, 1 / Math.max(1e-3, a1 - a0));
      }
      const wrap = (v: number) => v - Math.floor(v);
      // texture-space offset = -speed (height units/s) * frequency * t -> the pattern travels downwind
      gl.uniform4f(WU.wo, wrap(-t * 0.05 * 4.2), wrap(t * 0.011), wrap(-t * 0.085 * 9.0), wrap(-t * 0.017));
      gl.uniform2f(WU.wm, wrap(-t * 0.12 * 0.42), wrap(t * 0.006));
      gl.uniform3f(WU.lens, lx, ly, lon > 0.5 ? lr : 0);
      gl.uniform1f(WU.amp, WIND_AMP);
      drawFs();
      gl.viewport(0, 0, W, H);
    }

    // 2. liquid-glass ripples
    gl.bindFramebuffer(gl.FRAMEBUFFER, rippled.fbo);
    gl.useProgram(post);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, windT.tex); gl.uniform1i(pWind, 3); gl.uniform1f(pWindOn, windOn ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.uniform1i(U.pTex, 0); gl.uniform2f(U.pRes, W, H); gl.uniform3fv(U.pRip, ripData);
    let shOn = 0;
    if (input.shardCanvas && input.shardCanvas.width > 1) {
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shardTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, input.shardCanvas); shOn = 1; } catch { shOn = 0; }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniform1i(U.pSh, 2); gl.uniform1f(U.pShOn, shOn); gl.uniform3f(U.pLens, lx, ly, lr);
    const ripAlive = ripples.some((r) => t - r.t0 < 1.75) || windOn; // Pass 48: no live ripple (and Wind32: no wind) -> skip this full-screen pass
    if (ripAlive) drawFs();

    const sg = input.sg && sgP && SU ? input.sg : null;
    if (sg) sizeTarget(composed, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sg ? composed.fbo : null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(lensP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ripAlive ? rippled.tex : scene.tex);
    gl.uniform1i(U.lTex, 0); gl.uniform2f(U.lRes, W, H);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sph); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shardTex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, neb); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, stars); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(U.lSph, 1); gl.uniform1i(U.lSh, 2); gl.uniform1i(U.lNeb, 3); gl.uniform1i(U.lStar, 4); gl.uniform1f(U.lShOn, shOn); gl.uniform1f(U.lSphOn, sphOk);
    gl.uniform3f(U.lLens, lx, ly, lr); gl.uniform1f(U.lOn, lon); gl.uniform1f(U.lTime, t); gl.uniform1f(U.lPulse, input.pulse ?? 0); { const a = input.arc || [0, 0, 0, 0.03]; gl.uniform4f(U.lArc, a[0], a[1], a[2], a[3]); }
    { const sk = input.suck || [1, 0, 0]; gl.uniform3f(U.lSuck, sk[0], sk[1], sk[2]); }
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, nebC); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(U.lNebC, 5); gl.uniform1f(U.lClean, clean);
    { const le = input.lensE || [0, 1, 1, 1, 0]; gl.uniform4f(U.lLE, le[0], le[1], le[2], le[3]); gl.uniform1f(U.lLES, le[4]); }
    { const pk = input.poke; const on = pk && (Math.abs(pk[2]) > 1e-4 || Math.abs(pk[3]) > 1e-4) ? 1 : 0; gl.uniform4f(U.lPoke, pk ? pk[0] : 0, pk ? pk[1] : 0, pk ? pk[2] : 0, pk ? pk[3] : 0); gl.uniform1f(U.lPokeOn, on); }
    gl.uniform4f(U.lNW, nw[0], nw[1], nw[2], nw[3]);
    drawFs();

    // 4. Build 29 SG3 singularity: warp the finished frame (and the arcs + MODE layer) into the hole
    if (sg && sgP && SU) {
      let fgOn = 0;
      if (sg.fgCanvas && sg.fgCanvas.width > 1) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fgTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sg.fgCanvas); fgOn = 1; } catch { fgOn = 0; }
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(sgP);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, composed.tex); gl.uniform1i(SU.tex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fgTex); gl.uniform1i(SU.fg, 1); gl.activeTexture(gl.TEXTURE0);
      const Rg = Math.max(2, lr);
      gl.uniform1f(SU.fgOn, fgOn); gl.uniform2f(SU.res, W, H); gl.uniform3f(SU.c, vpx, vpy, Rg);
      gl.uniform4f(SU.sg, sg.Z, sg.rh * Rg, sg.zb, sg.dark);
      gl.uniform3f(SU.gal, sg.gal[0], Math.max(1, sg.gal[1] * Rg), sg.gal[2]);
      gl.uniform3f(SU.fgw, sg.fg[0], Math.max(1, sg.fg[1] * Rg), sg.fg[2]);
      gl.uniform1f(SU.blk, sg.blk); gl.uniform1f(SU.time, t);
      drawFs();
    }
  };

  const warmT = makeTarget();
  const warm = () => { sizeTarget(warmT, 8, 8); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, neb); /* never sample the target we draw into (feedback loop -> the warm draw was skipped) */ gl.bindFramebuffer(gl.FRAMEBUFFER, warmT.fbo); gl.viewport(0, 0, 8, 8); gl.useProgram(lensP);
    gl.uniform2f(U.lRes, 8, 8); gl.uniform3f(U.lLens, 4, 4, 3); gl.uniform3f(U.lSuck, 2, 0.2, 0.1); gl.uniform1f(U.lSphOn, 1); gl.uniform1f(U.lOn, 1); gl.uniform4f(U.lLE, 0.5, 1.5, 0.8, 0.5); gl.uniform1f(U.lLES, 0.3); gl.uniform4f(U.lPoke, 0.2, 0.1, 0.05, 0.01); gl.uniform1f(U.lPokeOn, 1);
    drawFs(); gl.uniform1f(U.lPokeOn, 0); gl.uniform4f(U.lPoke, 0, 0, 0, 0); gl.useProgram(post); gl.uniform2f(U.pRes, 8, 8); drawFs();
    // Build 29: compile/link-warm the D2 + SG3 programs too (never mid-animation)
    if (nebP && NU) { gl.useProgram(nebP); gl.uniform2f(NU.res, 8, 8); drawFs(); }
    if (windP && WU) { gl.useProgram(windP); gl.uniform2f(WU.res, 8, 8); gl.uniform4f(WU.we, 0.5, 0.5, 0.5, 0.5); drawFs(); }
    if (sgP && SU) { gl.useProgram(sgP); gl.uniform2f(SU.res, 8, 8); gl.uniform3f(SU.c, 4, 4, 3); gl.uniform4f(SU.sg, 1.2, 1, 0.05, 0.2); gl.uniform3f(SU.gal, 0.5, 6, 0.3); gl.uniform3f(SU.fgw, 0.4, 8, 0); gl.uniform1f(SU.fgOn, 1); drawFs(); }
    if (partP && PU) { gl.useProgram(partP); gl.uniform2f(PU.res, 8, 8); gl.uniform1f(PU.fade, 0); gl.bindVertexArray(partVao); gl.drawArrays(gl.POINTS, 0, 1); gl.bindVertexArray(vao); }
    const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
  return {
    webgl: true,
    ready,
    warm,
    draw,
    resize,
    sync() { gl.finish(); },
    dispose() { /* keep context for strict-mode remounts */ },
  };
}

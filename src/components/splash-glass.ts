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

const COMP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uNeb; uniform sampler2D uStars; uniform sampler2D uNebC; uniform float uClean;
uniform vec2 uRes; uniform vec2 uTexAspect; uniform float uTime; uniform float uIntro; uniform float uReady;
uniform vec2 uParallax; uniform vec4 uNW;
// Build 28: when the medallion is width-fitted (smaller than the painted composition), pull the nebula in around
// the sphere by the same factor so its dark under-sphere disk, streaks and ring ghosts still hug the smaller sphere.
// Monotonic radial remap: x1/k at the centre, identity from uNW.w outward.
vec2 nebWarp(vec2 px){ if (uNW.z < 1.0001) return px; vec2 d = px - uNW.xy; float r = length(d); float u = clamp(r / uNW.w, 0.0, 1.0); float sm = u * u * (3.0 - 2.0 * u); return uNW.xy + d * mix(uNW.z, 1.0, sm); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// cover-fit the 9:16 texture, then zoom/pan/rotate for drift
vec2 layerUv(vec2 uv, float zoom, float rot, vec2 pan){
  float sa = uRes.x / uRes.y;
  vec2 c = (uv - 0.5) * vec2(sa, 1.0);
  c = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * c;
  float ta = uTexAspect.x;
  vec2 cover = sa / ta > 1.0 ? vec2(1.0 / sa, 1.0 / sa * ta) * sa / sa : vec2(1.0 / ta, 1.0);
  c *= vec2(1.0 / ta, 1.0);
  vec2 rr = c * zoom + 0.5 + pan;
  return vec2(rr.x, 1.0 - rr.y); // Pass 44: image rows top->bottom (the master frame must be upright)
}
void main(){
  // Pass 44: the reference master frame, exactly. Two layers (nebula / stars) pan + parallax slowly, no swirl.
  float t = uTime;
  vec2 par = uParallax;
  vec2 panN = vec2(sin(t * 0.05) * 0.006 + sin(t * 0.021) * 0.004, cos(t * 0.043) * 0.004 + sin(t * 0.017) * 0.003);
  float zb = 1.0 - 0.024 * (0.5 - 0.5 * cos(t * 6.2831853 / 16.0)); // Pass 47: very slow camera push-in / breathing
  vec2 nUv = layerUv(nebWarp(vUv * uRes) / uRes, zb, 0.0, panN + par * 0.006);
  vec3 neb = texture(uNeb, nUv).rgb;
  if (uClean > 0.001) neb = mix(neb, texture(uNebC, nUv).rgb, uClean); // Pass 52: lens enter only
  vec2 sUv = layerUv(vUv, zb * 0.995, 0.0, panN * 1.6 + par * 0.012);
  vec3 st = texture(uStars, sUv).rgb;
  float tw = 1.0 + 0.22 * sin(t * 1.7 + hash(floor(sUv * 900.0)) * 40.0);
  vec3 col = neb + st * tw;
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;
  col *= smoothstep(0.0, 0.42, uIntro) * uReady;
  frag = vec4(col, 1.0);
}
`;

const RIPPLE_MAX = 10;
const POST_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec3 uRip[${RIPPLE_MAX}]; uniform sampler2D uShard; uniform float uShardOn; uniform vec3 uLensP;
const float LIFE = 1.7;
void main(){
  float asp = uRes.x / uRes.y;
  vec2 off = vec2(0.0);
  float crest = 0.0;
  for (int i = 0; i < ${RIPPLE_MAX}; i++) {
    float age = uRip[i].z;
    if (age < 0.0 || age > LIFE) continue;
    vec2 q = (vUv - uRip[i].xy) * vec2(asp, 1.0);
    float d = length(q);
    float rr = 0.04 + age * 0.42;
    float w = 0.035 + age * 0.05;
    float x = d - rr;
    float life = pow(1.0 - age / LIFE, 2.0) * smoothstep(0.0, 0.06, age);
    float env = exp(-x * x / (w * w)) * life;
    float wave = sin(x * 70.0 - age * 3.0) * env;
    vec2 dir = q / max(d, 1e-4);
    off += dir * wave * 0.02 / vec2(asp, 1.0);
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
  frag = vec4(col, 1.0);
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

  const tri = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tri);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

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

  const L = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);
  const U = {
    neb: L(comp, "uNeb"), stars: L(comp, "uStars"), res: L(comp, "uRes"), texA: L(comp, "uTexAspect"),
    time: L(comp, "uTime"), intro: L(comp, "uIntro"), ready: L(comp, "uReady"), par: L(comp, "uParallax"), nebC: L(comp, "uNebC"), clean: L(comp, "uClean"),
    pTex: L(post, "uTex"), pRes: L(post, "uRes"), pRip: L(post, "uRip[0]"), pSh: L(post, "uShard"), pShOn: L(post, "uShardOn"), pLens: L(post, "uLensP"),
    lTex: L(lensP, "uTex"), lRes: L(lensP, "uRes"), lLens: L(lensP, "uLens"), lOn: L(lensP, "uLensOn"), lTime: L(lensP, "uTime"), lPulse: L(lensP, "uPulse"), lArc: L(lensP, "uArc"), lSph: L(lensP, "uSph"), lNeb: L(lensP, "uNebS"), lStar: L(lensP, "uStarS"), lSh: L(lensP, "uShard"), lShOn: L(lensP, "uShardOn"), lSphOn: L(lensP, "uSphOn"), lSuck: L(lensP, "uSuck"), lLE: L(lensP, "uLE"), lLES: L(lensP, "uLES"), lNebC: L(lensP, "uNebCS"), lClean: L(lensP, "uCleanS"), lPoke: L(lensP, "uPoke"), lPokeOn: L(lensP, "uPokeOn"), lNW: L(lensP, "uNW"), nw: L(comp, "uNW"),
  };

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
    else if (down && t - lastSpawn.t > 0.11 && Math.hypot((ux - lastSpawn.x) * aspect, uy - lastSpawn.y) > 0.07) {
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

    // 1. galaxy
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
    gl.viewport(0, 0, W, H);
    gl.useProgram(comp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, neb); gl.uniform1i(U.neb, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, stars); gl.uniform1i(U.stars, 1);
    gl.uniform2f(U.res, W, H); gl.uniform2f(U.texA, 1440 / 2560, 1);
    gl.uniform1f(U.time, t); gl.uniform1f(U.intro, input.intro); gl.uniform1f(U.ready, ready);
    gl.uniform2f(U.par, input.parallaxX, input.parallaxY);
    const clean = nebCOk ? Math.max(0, Math.min(1, input.clean ?? 0)) : 0;
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, nebC); gl.uniform1i(U.nebC, 5); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(U.clean, clean);
    gl.uniform4f(U.nw, nw[0], nw[1], nw[2], nw[3]);
    drawFs();

    // 2. liquid-glass ripples
    gl.bindFramebuffer(gl.FRAMEBUFFER, rippled.fbo);
    gl.useProgram(post);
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
    const ripAlive = ripples.some((r) => t - r.t0 < 1.75); // Pass 48: no live ripple -> skip this full-screen pass
    if (ripAlive) drawFs();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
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
  };

  const warmT = makeTarget();
  const warm = () => { sizeTarget(warmT, 8, 8); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, neb); /* never sample the target we draw into (feedback loop -> the warm draw was skipped) */ gl.bindFramebuffer(gl.FRAMEBUFFER, warmT.fbo); gl.viewport(0, 0, 8, 8); gl.useProgram(lensP);
    gl.uniform2f(U.lRes, 8, 8); gl.uniform3f(U.lLens, 4, 4, 3); gl.uniform3f(U.lSuck, 2, 0.2, 0.1); gl.uniform1f(U.lSphOn, 1); gl.uniform1f(U.lOn, 1); gl.uniform4f(U.lLE, 0.5, 1.5, 0.8, 0.5); gl.uniform1f(U.lLES, 0.3); gl.uniform4f(U.lPoke, 0.2, 0.1, 0.05, 0.01); gl.uniform1f(U.lPokeOn, 1);
    drawFs(); gl.uniform1f(U.lPokeOn, 0); gl.uniform4f(U.lPoke, 0, 0, 0, 0); gl.useProgram(post); gl.uniform2f(U.pRes, 8, 8); drawFs(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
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

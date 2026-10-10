(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,70023,74106,20302,38632,62385,e=>{"use strict";var t=e.i(43476),r=e.i(71645);let n={gold:"#e6c56a",ivory:"#f4efe4",rose:"#e7a0b4",cyan:"#8fd8d2"},a="mode-controls",i={accent:"gold",motion:1,sound:!0,haptics:!0,grid:"regular"},o={tight:.5,regular:1,airy:1.75};function l(){try{let e=localStorage.getItem(a);if(!e)return i;return{...i,...JSON.parse(e)}}catch{return i}}function u(e=l()){if("u"<typeof document)return;let t=document.documentElement;t.dataset.accent=e.accent,t.dataset.grid=e.grid,t.dataset.sound=e.sound?"1":"0",t.dataset.haptics=e.haptics?"1":"0",t.style.setProperty("--accent-gold",n[e.accent]),t.style.setProperty("--motion",String(e.motion)),t.style.setProperty("--grid-scale",String(o[e.grid]))}e.s(["ACCENTS",0,n,"CONTROL_DEFAULTS",0,i,"applyControls",0,u,"loadControls",0,l,"saveControls",0,function(e){let t={...l(),...e};return localStorage.setItem(a,JSON.stringify(t)),u(t),window.dispatchEvent(new Event("mode-controls")),t}],74106);let s=`
class ModeLimiter extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.ceil = Math.pow(10, (o.ceilingDb ?? -1.5) / 20);
    this.la = Math.max(1, Math.round((o.lookahead ?? 0.005) * sampleRate));
    this.att = Math.exp(-1 / (this.la / 4));
    this.rel = Math.exp(-1 / ((o.release ?? 0.16) * sampleRate));
    this.size = this.la + 1;
    this.d0 = new Float32Array(this.size);
    this.d1 = new Float32Array(this.size);
    this.w = 0;
    this.qv = new Float32Array(this.size + 1);
    this.qi = new Float64Array(this.size + 1);
    this.qh = 0; this.qt = 0; this.qn = 0;
    this.n = 0;
    this.g = 1;
    this.minG = 1;
    this.port.onmessage = () => { this.port.postMessage({ minGain: this.minG }); this.minG = 1; };
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0];
    if (!out || !out.length) return true;
    const L = inp && inp[0], R = inp && (inp[1] || inp[0]);
    const oL = out[0], oR = out[1] || out[0];
    const frames = oL.length, cap = this.size + 1;
    for (let i = 0; i < frames; i++) {
      const xl = L ? L[i] : 0, xr = R ? R[i] : 0;
      const a = Math.max(Math.abs(xl), Math.abs(xr));
      const idx = this.n++;
      // sliding max over the last la+1 samples (monotonic deque)
      while (this.qn > 0) {
        const last = (this.qt - 1 + cap) % cap;
        if (this.qv[last] <= a) { this.qt = last; this.qn--; } else break;
      }
      this.qv[this.qt] = a; this.qi[this.qt] = idx; this.qt = (this.qt + 1) % cap; this.qn++;
      while (this.qn > 0 && this.qi[this.qh] <= idx - this.size) { this.qh = (this.qh + 1) % cap; this.qn--; }
      const peak = this.qv[this.qh];
      const target = peak > this.ceil ? this.ceil / peak : 1;
      this.g = target < this.g ? target + (this.g - target) * this.att : target + (this.g - target) * this.rel;
      if (this.g < this.minG) this.minG = this.g;
      const dl = this.d0[this.w], dr = this.d1[this.w];
      this.d0[this.w] = xl; this.d1[this.w] = xr;
      this.w = (this.w + 1) % this.size;
      let yl = dl * this.g, yr = dr * this.g;
      if (yl > 0.98) yl = 0.98; else if (yl < -0.98) yl = -0.98;
      if (yr > 0.98) yr = 0.98; else if (yr < -0.98) yr = -0.98;
      oL[i] = yl; if (oR !== oL) oR[i] = yr;
    }
    return true;
  }
}
registerProcessor("mode-limiter", ModeLimiter);
`,c=null,f=null,h=null,m=null;function d(e){if(m&&m.context===e)return m;try{let t=y?.contentWindow,r=(t&&e instanceof(t.AudioContext||Object)?t.AudioWorkletNode:void 0)||("u">typeof AudioWorkletNode?AudioWorkletNode:void 0);m=function(e,t,r){let n=e.createGain();n.gain.value=.5;let a=e.createBiquadFilter();a.type="highpass",a.frequency.value=90,a.Q.value=.5412;let i=e.createBiquadFilter();i.type="highpass",i.frequency.value=90,i.Q.value=1.3066;let o=e.createBiquadFilter();o.type="lowpass",o.frequency.value=7500,o.Q.value=.5;let l=e.createGain();l.gain.value=1.42;let u=function(e){let t=e.createWaveShaper(),r=new Float32Array(4096);for(let e=0;e<4096;e+=1){let t=e/4095*2-1,n=Math.abs(t),a=n<=.9?n:.9+.09999999999999998*Math.tanh((n-.9)/.09999999999999998);r[e]=Math.sign(t)*a}return t.curve=r,t.oversample="4x",t}(e);n.connect(a),a.connect(i),i.connect(o),o.connect(l),l.connect(u),u.connect(t);let c={input:n,makeup:l,limiter:null,ready:Promise.resolve(!1)},f=e.audioWorklet;if(!f||!r)return c;let h="";try{h=URL.createObjectURL(new Blob([s],{type:"text/javascript"}))}catch{return c}return c.ready=f.addModule(h).then(()=>{let n=new r(e,"mode-limiter",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:"explicit",processorOptions:{ceilingDb:-1.5,lookahead:.005,release:.16}});l.disconnect(),l.connect(n),n.connect(t);try{u.disconnect()}catch{}return l.gain.value=1.9952623149688795,c.limiter=n,!0}).catch(()=>!1),c}(e,e.destination,r??null).input}catch{m=e.destination}return m}function p(e,t=.25){try{if(!c||!h)return;let r=h.gain,n=c.currentTime,a=r.value;r.cancelScheduledValues(n),r.setValueAtTime(a,n),r.setTargetAtTime(Math.min(a,e),n,.03),r.setTargetAtTime(1,n+t,.2)}catch{}}function g(e=.45){try{if(!c||!h)return;let t=h.gain,r=c.currentTime;t.cancelScheduledValues(r);let n=Math.min(1,t.value);t.setValueAtTime(n,r),n>.71&&t.linearRampToValueAtTime(.71,r+.035),t.setTargetAtTime(1,r+e,.2)}catch{}}let v=!1,x="idle",y=null;function T(){try{if(!y||!y.isConnected||!y.contentWindow){let e=document.createElement("iframe");e.setAttribute("allow","microphone 'none'; camera 'none'; autoplay *"),e.setAttribute("aria-hidden","true"),e.setAttribute("tabindex","-1"),e.title="",e.style.cssText="position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;visibility:hidden",(document.body||document.documentElement).appendChild(e),y=e}let e=y.contentWindow;return e?.AudioContext||e?.webkitAudioContext||null}catch{return null}}function w(){try{let e=navigator.mediaSession;if(!e)return;e.metadata=null;try{e.playbackState="none"}catch{}for(let t of["play","pause","stop","seekbackward","seekforward","seekto","previoustrack","nexttrack"])try{e.setActionHandler(t,null)}catch{}}catch{}}function E(){let e=window.AudioContext||window.webkitAudioContext;if(!e)return null;if(!c){if(b())try{let e=navigator.audioSession;e&&"play-and-record"!==e.type&&(e.type="playback")}catch{}w();let r=T()||e;try{c=new r({sampleRate:48e3,latencyHint:"interactive"})}catch{try{c=new r}catch{c=new e}}var t=c;let n=!1,a=()=>{if(R(t),!n){n=!0;try{let e=t.createBufferSource();e.buffer=t.createBuffer(1,1,22050),e.connect(t.destination),e.start(0)}catch{}}};for(let e of["touchstart","touchend","pointerdown","pointerup","click","keydown"])window.addEventListener(e,a,{capture:!0,passive:!0});document.addEventListener("visibilitychange",()=>{"visible"===document.visibilityState&&R(t)})}return c}function R(e){"running"!==e.state&&e.resume().catch(()=>void 0)}function b(){try{let e=window;return!!(e.__MODE_NATIVE__||e.ReactNativeWebView||e.Capacitor)}catch{return!1}}function M(){return x}let A=null,P=null,U=null,L=0;function S(e){return A?Promise.resolve(A):P||(P=fetch("/splash-hum.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>(A=e,e)).catch(()=>(P=null,null)))}function _(){try{if(!c||!U||!A||"playing"!==x||"running"!==c.state)return null;let e=A.duration;if(!(e>0))return null;let t=c.outputLatency||c.baseLatency||0;return((c.currentTime-L-t)%e+e)%e}catch{return null}}function k(){try{if(!l().sound)return;let e=E();e&&(d(e),S(e))}catch{}}function D(e=!1,t=0){try{if(!l().sound||!e&&!b())return;let t=E();if(!t||(R(t),v||"faded"===x))return;v=!0,x="playing";let r=t.createGain();r.gain.setValueAtTime(1e-4,t.currentTime);let n=t.createGain();n.gain.value=1;let a=t.createBiquadFilter();a.type="lowshelf",a.frequency.value=220,a.gain.value=-9,r.connect(a),a.connect(n),n.connect(d(t)),f=r,h=n,S(t).then(e=>{try{e&&function(e,t,r){if(U||f!==t||"playing"!==x)return;let n=e.createBufferSource();n.buffer=r,n.loop=!0,n.connect(t);let a=e.currentTime;t.gain.cancelScheduledValues(a),t.gain.setValueAtTime(.5696,a),t.gain.linearRampToValueAtTime(1.78,a+.6),n.start(a),U=n,L=a}(t,r,e)}catch{}})}catch{v=!1,x="idle"}}let N=null,F=null,C=null,W=0;function X(e){return N?Promise.resolve(N):F||(F=fetch("/splash-enter.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>(N=e,e)).catch(()=>(F=null,null)))}function O(){try{if(!l().sound)return;let e=E();e&&X(e)}catch{}}function B(e=0){try{if(!l().sound||C)return;let t=E();if(!t)return;R(t);let r=performance.now(),n=++W;X(t).then(a=>{try{if(!a||n!==W||C)return;let i=e+(performance.now()-r)/1e3;if(i>2)return;let o=t.createBufferSource();o.buffer=a;let l=t.createGain();l.gain.value=1.26,o.connect(l),l.connect(d(t));let u={src:o,level:l};o.onended=()=>{try{l.disconnect()}catch{}C===u&&(C=null)},o.start(t.currentTime,Math.max(0,i)),C=u,g(1.2)}catch{}})}catch{}}function z(){W+=1;let e=C;if(C=null,e&&c)try{let t=c.currentTime;e.level.gain.cancelScheduledValues(t),e.level.gain.setValueAtTime(e.level.gain.value,t),e.level.gain.linearRampToValueAtTime(0,t+.12),e.src.stop(t+.14)}catch{}}function I(){B(1)}function G(){try{if("faded"===x||(x="faded",!c||!f))return;let e=c.currentTime;f.gain.cancelScheduledValues(e);let t=Math.max(1e-4,f.gain.value||1e-4);f.gain.setValueAtTime(t,e),f.gain.exponentialRampToValueAtTime(1e-4,e+.8);let r=U;U=null;try{r?.stop(e+.85)}catch{}}catch{x="faded"}}function q(){try{U?.stop()}catch{}U=null;try{f?.disconnect(),h?.disconnect()}catch{}f=null,h=null,v=!1,x="idle"}function V(){try{return E()}catch{return null}}function $(){return window.ReactNativeWebView??null}function j(){let e=V();return e?("suspended"===e.state&&e.resume(),e):null}function H(e){if(l().haptics){try{"lock"===e?navigator.vibrate?.([0,14,42,22]):navigator.vibrate?.(16)}catch{}$()?.postMessage(JSON.stringify({source:"mode",kind:"haptic",style:"lock"===e?"heavy":"medium"}))}}e.s(["cancelEnterSound",0,z,"commitEnterSound",0,I,"duckAmbience",0,g,"duckAmbienceTo",0,p,"fadeSplashHum",0,G,"quietAudioContextCtor",0,function(){return"u"<typeof document?null:(w(),T())},"resetSplashHum",0,q,"splashAudioContext",0,V,"splashCuePhase",0,M,"splashHumPosition",0,_,"splashOutput",0,d,"startEnterSound",0,B,"startSplashHum",0,D,"warmEnterSound",0,O,"warmSplashAudio",0,k],20302),e.s(["playShiftWhoosh",0,function(){if(!l().sound)return;let e=j();if(!e)return;let t=e.currentTime,r=e.createOscillator(),n=e.createOscillator(),a=e.createBiquadFilter(),i=e.createGain();a.type="lowpass",a.Q.value=.45,a.frequency.setValueAtTime(240,t),a.frequency.exponentialRampToValueAtTime(720,t+.08),a.frequency.exponentialRampToValueAtTime(260,t+.22),r.type="sine",r.frequency.setValueAtTime(150,t),r.frequency.exponentialRampToValueAtTime(460,t+.1),r.frequency.exponentialRampToValueAtTime(190,t+.22),n.type="sine",n.frequency.setValueAtTime(90,t),n.frequency.exponentialRampToValueAtTime(180,t+.12);let o=e.createGain();o.gain.value=.45,r.connect(a),n.connect(o),o.connect(a),a.connect(i),i.connect(e.destination),i.gain.setValueAtTime(1e-4,t),i.gain.exponentialRampToValueAtTime(.05,t+.035),i.gain.exponentialRampToValueAtTime(1e-4,t+.22),r.start(t),n.start(t),r.stop(t+.22+.02),n.stop(t+.22+.02)},"shiftHaptic",0,function(){if(l().haptics){try{navigator.vibrate?.(10)}catch{}$()?.postMessage(JSON.stringify({source:"mode",kind:"haptic",style:"medium"}))}},"splashHaptic",0,H,"warmShiftWhoosh",0,function(){if(!l().sound)return;let e=j();if(!e)return;let t=e.createBuffer(1,1,22050),r=e.createBufferSource();r.buffer=t,r.connect(e.destination);try{r.start()}catch{}}],38632);let Y=null;function K(e){return new Promise(t=>{let r=new Image;r.decoding="async";let n=!1,a=e=>{n||(n=!0,t(e&&r.naturalWidth>0?r:null))};r.onload=()=>{"function"==typeof r.decode?r.decode().then(()=>a(!0),()=>a(!0)):a(!0)},r.onerror=()=>a(!1),r.src=e})}function Z(e,t,r){let n=e.createShader(t);return n?(e.shaderSource(n,r),e.compileShader(n),e.getShaderParameter(n,e.COMPILE_STATUS))?n:(window.__glError=e.getShaderInfoLog(n)||"shader",e.deleteShader(n),null):null}function Q(e,t,r){let n=Z(e,e.VERTEX_SHADER,t),a=Z(e,e.FRAGMENT_SHADER,r);if(!n||!a)return null;let i=e.createProgram();return i?(e.attachShader(i,n),e.attachShader(i,a),e.linkProgram(i),e.getProgramParameter(i,e.LINK_STATUS))?i:(window.__glError=e.getProgramInfoLog(i)||"link",e.deleteProgram(i),null):null}let J=`#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`,ee=`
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
`,et=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uNeb; uniform sampler2D uNz;
uniform vec2 uRes; uniform vec2 uTexAspect; uniform float uTime; uniform vec2 uParallax; uniform vec4 uNW; uniform vec2 uVP;
${ee}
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
`,er=`#version 300 es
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
${ee}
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
`,en=`#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uRes; uniform vec3 uQ; uniform vec2 uCell;
out vec2 vT;
void main(){ vT = uCell + (aPos * 0.5 + 0.5) * vec2(1.0 / 3.0, 0.5); vec2 p = uQ.xy + aPos * uQ.z; gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0); }
`,ea=`#version 300 es
precision highp float;
in vec2 vT; out vec4 frag;
uniform sampler2D uDust; uniform float uF; uniform vec3 uTint;
void main(){ float d = clamp(texture(uDust, vT).r * uF, 0.0, 1.0); frag = vec4(uTint * (0.12 * d), 0.38 * d); }
`,ei=`#version 300 es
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
`,eo=`#version 300 es
precision highp float;
in vec3 vCol; in float vSig; in float vSize; out vec4 frag;
void main(){ vec2 d = (gl_PointCoord - 0.5) * vSize; float g = exp(-dot(d, d) / (2.0 * vSig * vSig)); frag = vec4(vCol * g, 1.0); }
`,el=`#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec3 uRip[10]; uniform sampler2D uShard; uniform float uShardOn; uniform vec3 uLensP;
uniform sampler2D uWind; uniform float uWindOn;
const float LIFE = 1.7;
void main(){
  float asp = uRes.x / uRes.y;
  vec2 off = vec2(0.0);
  float crest = 0.0;
  float sheen = 0.0;
  if (uWindOn > 0.5) { // Wind32: the half-res wind field (refraction offset + wavelet sheen), under the touch ripples
    vec4 wf = texture(uWind, vUv);
    off = (wf.rg - 0.5) * (1.0 / 100.0);
    sheen = wf.b;
  }
  for (int i = 0; i < 10; i++) {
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
`,eu=`#version 300 es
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
  frag = vec4(clamp(0.5 + off * 100.0, 0.0, 1.0), sh, 1.0);
}
`,es=`#version 300 es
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
`,ec=`#version 300 es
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
  for (int k = 0; k < 12; k++) {
    float rk = max(r - Lo * (float(k) + 0.5) / float(12), 0.0); // streak sampled inward: stays on screen
    float a, b; float sk = srcR(rk, uGal, Z, rh, edge, a, b);
    vec3 c = texture(uTex, (uC.xy + dir * sk) / uRes).rgb; acc += c * c;     // power mean: bright points stay crisp
  }
  vec3 img = sqrt(acc / float(12)) * pow(clamp(sl, 0.02, 1.0), 0.6) * pow(tg, 0.4);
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
`;function ef(e){let t=Math.max(0,Math.min(1,e));return t*t*(3-2*t)}function eh(e){let t=e.getContext("2d"),r=new Image,n=K("/splash-nebula.jpg").then(e=>{e&&(r.src=e.src)});r.src="/splash-nebula.jpg";let a=()=>{let t=Math.min(2,window.devicePixelRatio||1),r=Math.max(1,Math.floor(e.clientWidth*t)),n=Math.max(1,Math.floor(e.clientHeight*t));(e.width!==r||e.height!==n)&&(e.width=r,e.height=n)};return{webgl:!1,ready:n,resize:a,draw(n){if(!t)return;a();let i=e.width,o=e.height;if(t.fillStyle="#05040a",t.fillRect(0,0,i,o),r.complete&&r.naturalWidth){t.globalAlpha=Math.min(1,2*n.intro);let e=1.15*Math.max(i/r.naturalWidth,o/r.naturalHeight),a=Math.sin(.02*n.time)*i*.04,l=Math.cos(.017*n.time)*o*.04;t.drawImage(r,(i-r.naturalWidth*e)/2+a,(o-r.naturalHeight*e)/2+l,r.naturalWidth*e,r.naturalHeight*e),t.globalAlpha=1}},dispose(){}}}function em(e){window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>(function(e){let t=window;if(!t.__modeSplashReady){t.__modeSplashReady=!0,document.documentElement.dataset.splashReady=e;try{t.ReactNativeWebView?.postMessage(JSON.stringify({source:"mode",kind:"splash-ready",reason:e}))}catch{}window.dispatchEvent(new Event("mode-splash-ready"))}})(e)))}e.s(["signalNativeReadyAfterPaint",0,em],62385);let ed=null,ep=null,eg=-1,ev=-1,ex=0,ey=[],eT=[];function ew(){if(!ed&&!ep)try{if(!l().sound)return;let e=V();if(!e)return;ep=fetch("/splash-water-wtc.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{ed=e}).catch(()=>{ep=null})}catch{ep=null}}function eE(){try{if(!l().haptics)return;let e=performance.now();if(e-ex<90)return;ex=e;try{navigator.vibrate?.(6)}catch{}let t=window.ReactNativeWebView;t?.postMessage(JSON.stringify({source:"mode",kind:"impact",style:"light",intensity:.55}))}catch{}}let eR=null,eb=null,eM=null,eA=null,eP=null,eU=null,eL={x:0,y:0,has:!1,dist:0,t:0,v:0};function eS(e,t){return fetch(t).then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)}))}function e_(e){eM||eA||(eA=Promise.all([eS(e,"/splash-rub-soft.wav"),eS(e,"/splash-rub-loop.wav")]).then(([e,t])=>{eM=[e,t]}).catch(()=>{eA=null}))}function ek(e,t){for(let r of e.srcs)try{r.stop(t)}catch{}}function eD(){let e=V(),t=eP;if(eP=null,eL.has=!1,!e||!t)return;let r=e.currentTime;t.soft.gain.cancelScheduledValues(r),t.dense.gain.cancelScheduledValues(r),t.soft.gain.setTargetAtTime(0,r,.35),t.dense.gain.setTargetAtTime(0,r,.35),ek(t,r+1.5);let n=t.out;eU=setTimeout(()=>{eU=null;try{n.disconnect()}catch{}},1700)}let eN=[];function eF(){if(!eR&&!eb)try{if(!l().sound)return;let e=V();if(!e)return;e_(e),eb=fetch("/splash-poke.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eR=e}).catch(()=>{eb=null})}catch{eb=null}}function eC(e,t,r){if(!e.ended){e.ended=!0;try{let n=t.currentTime;e.gain.gain.cancelScheduledValues(n),e.gain.gain.setValueAtTime(e.gain.gain.value,n),e.gain.gain.linearRampToValueAtTime(0,n+r),e.src.stop(n+r+.02)}catch{}}}function eW(){try{eD();let e=V();if(!e)return;for(;eN.length;){let t=eN.shift();t&&eC(t,e,.25)}}catch{}}let eX=null,eO=null,eB=null,ez=null,eI=null,eG=-1,eq=0,eV=0,e$=null,ej=0,eH=0,eY=!1;function eK(){try{return l().sound}catch{return!1}}function eZ(e,t){return fetch(t).then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)}))}function eQ(){if(!eK())return;let e=V();!e||(ez||eI||(eI=eZ(e,"/splash-move-tails.wav").then(e=>{ez=e}).catch(()=>{eI=null})),eX||eB||(eB=Promise.all([eZ(e,"/splash-move-soft.wav"),eZ(e,"/splash-move-dense.wav")]).then(([e,t])=>{eX=e,eO=t}).catch(()=>{eB=null})))}function eJ(e){let t=e$;if(e$=null,ej=0,t)try{let r=V();if(!r)return;let n=r.currentTime,a=t.gain.gain;a.cancelScheduledValues(n),a.setValueAtTime(a.value,n);let i=n+.15+.03;if(e){let e=eq*Math.exp(-Math.max(0,n-eV)/.3);a.setTargetAtTime(0,n,.08),i=n+.48,function(e,t,r,n){if(!ez||t<.05)return;let a=e.currentTime,i=Math.floor(4*Math.random());i===eG&&(i=(i+1)%4),eG=i;let o=e.createBufferSource();o.buffer=ez;let l=e.createBiquadFilter();l.type="lowpass",l.frequency.value=Math.max(1400,Math.min(2800,r)),l.Q.value=.6;let u=e.createGain();u.gain.setValueAtTime(0,a),u.gain.linearRampToValueAtTime(+t,a+.025),o.connect(l),l.connect(u);let s=u;if("function"==typeof e.createStereoPanner){let t=e.createStereoPanner();t.pan.value=n,u.connect(t),s=t}s.connect(d(e)),o.start(a,2.4*i,2.395),o.onended=()=>{try{s.disconnect()}catch{}}}(r,e,t.tone.frequency.value,t.pan?t.pan.pan.value:0)}else a.linearRampToValueAtTime(0,n+.15);eq=0,t.src.stop(i),t.dense.stop(i),t.src.onended=()=>{try{(t.pan??t.gain).disconnect()}catch{}}}catch{}}function e0(){eY=!0,eJ(!1)}let e1=[1100,1360,1620],e2=[128,-104,76],e5=[0,0,0],e3=[0,0,0],e4=[0,0,0],e6=[0,0,0],e9=[6,-8,-6.75],e8=["M","O","D","E"],e7=2*Math.PI;function te(e,t,r,n,a){let i=e7*r,o=Math.max(1,Math.ceil(a/(1/240))),l=a/o;for(let r=0;r<o;r+=1)e.v+=(i*i*(t-e.x)-2*n*i*e.v)*l,e.x+=e.v*l;return e.x}function tt(){if(!window.__MODE_SPLASH_DONE){window.__MODE_SPLASH_DONE=!0;try{sessionStorage.setItem("mode-splash-done","1")}catch{}window.dispatchEvent(new Event("mode-splash-done"))}}function tr(e,t,r){return Math.max(t,Math.min(r,e))}function tn(e){let t=tr(e,0,1);return t*t*(3-2*t)}function ta(e,t=2){return Math.pow(tr(e,0,1),t)}function ti(e,t){return t>e1[e]?0:to(e,t)-to(e,e1[e])*Math.min(1,Math.max(0,t)/e1[e])}function to(e,t){let r,n=e1[e],a=e2[e],i=e5[e],o=n-280;return r=0+Math.min(Math.max(t,0),Math.max(0,o))/1e3*a,t>o&&(r+=(a+i)/2*((Math.min(t,n)-o)/1e3)),t>n&&(r+=(t-n)/1e3*i),r}function tl(e){try{navigator.vibrate?.(e)}catch{}}function tu(e){try{H(e)}catch{}}let ts=[{cx:306,cy:348,r:252,a0:179.714,a1:322.705,nodes:[[427.1,125.15,1],[505.95,195.71,1],[165.88,139.03,0]]},{cx:306,cy:348,r:198,a0:354.775,a1:64.774,nodes:[[469.9,455.79,1],[501.48,343.15,0]]},{cx:306,cy:348,r:225,a0:85.333,a1:163.291,nodes:[[92.46,412.1,1],[324.47,565.98,0],[324.48,574.42,0]]}],tc=ts.map(e=>e.r-4.5);function tf({radius:e}){let r=ts[97===e?0:91===e?1:2],n=(r.a1-r.a0+360)%360,a=(e,t)=>{let n=e*Math.PI/180;return[r.cx+Math.cos(n)*t,r.cy+Math.sin(n)*t]},i=(e,t,r)=>{let[n,i]=a(e,r),[o,l]=a(t,r);return`M${n.toFixed(2)} ${i.toFixed(2)} A${r} ${r} 0 ${+(t-e>180)} 1 ${o.toFixed(2)} ${l.toFixed(2)}`},o=r.a0,l=r.a0+n,u=r.r-9,s=[];for(let[e,n]of(s.push((0,t.jsx)("path",{d:i(o,l,r.r),fill:"none",stroke:"rgba(236,208,150,0.95)",strokeWidth:1.3,strokeLinecap:"round"},"solid")),s.push((0,t.jsx)("path",{d:i(o+2.2,l-2.2,u),fill:"none",stroke:"rgba(232,204,146,0.62)",strokeWidth:.9,strokeDasharray:"0.9 2.6",strokeLinecap:"round"},"dots")),[[o,1],[l,-1]])){let[i,o]=a(e,r.r),[l,c]=a(e,u-1.5),[f,h]=a(e+3.2*n,u-1.5);s.push((0,t.jsx)("path",{d:`M${i.toFixed(2)} ${o.toFixed(2)} L${l.toFixed(2)} ${c.toFixed(2)} L${f.toFixed(2)} ${h.toFixed(2)}`,fill:"none",stroke:"rgba(232,204,146,0.85)",strokeWidth:.9},`b${e}`))}for(let e of[.22,.5,.76]){let i=o+n*e,[l,c]=a(i,r.r+.5),[f,h]=a(i,u+.5);s.push((0,t.jsx)("line",{x1:l,y1:c,x2:f,y2:h,stroke:"rgba(232,204,146,0.7)",strokeWidth:.8},`t${e}`))}return r.nodes.forEach(([e,r,n],a)=>{s.push((0,t.jsx)("circle",{cx:e,cy:r,r:n?13:6,fill:"url(#nodeGlow)",opacity:n?1:.7},`ng${a}`),(0,t.jsx)("circle",{cx:e,cy:r,r:n?3.2:1.9,fill:"rgba(255,246,220,1)"},`nc${a}`))}),(0,t.jsxs)("svg",{className:"ring-svg",viewBox:"40.7 82.7 530.6 530.6","aria-hidden":!0,children:[(0,t.jsx)("defs",{children:(0,t.jsxs)("radialGradient",{id:"nodeGlow",children:[(0,t.jsx)("stop",{offset:"0",stopColor:"rgba(255,236,180,0.95)"}),(0,t.jsx)("stop",{offset:"0.35",stopColor:"rgba(255,214,130,0.45)"}),(0,t.jsx)("stop",{offset:"1",stopColor:"rgba(255,200,110,0)"})]})}),s]})}e.s(["SplashScreen",0,function({onDone:e,onHandoff:n,lab:a=!1,release:i=!0}){let o=(0,r.useRef)(null),u=(0,r.useRef)(null),s=(0,r.useRef)(null),c=(0,r.useRef)(null),f=(0,r.useRef)(null),h=(0,r.useRef)(null),m=(0,r.useRef)([null,null,null]),v=(0,r.useRef)([null,null,null]),x=(0,r.useRef)([null,null,null]),y=(0,r.useRef)(null),T=(0,r.useRef)(null),w=(0,r.useRef)(null),E=(0,r.useRef)(null),R=(0,r.useRef)(null),b=(0,r.useRef)(null),A=(0,r.useRef)([0,1,2].map(e=>({axis:e4[e],tilt:e3[e]}))),P=(0,r.useRef)(null),U=(0,r.useRef)(null),L=(0,r.useRef)([null,null,null,null]),S=(0,r.useRef)(null),N=(0,r.useRef)(null),F=(0,r.useRef)(null),C=(0,r.useRef)(null),W=(0,r.useRef)(null),X=(0,r.useRef)(i),$=(0,r.useRef)(e),j=(0,r.useRef)(n);return X.current=i,$.current=e,j.current=n,(0,r.useEffect)(()=>{let e,t,r,n,i,H,Z,ee=o.current,ep=s.current;if(!ee||!ep)return;let ex=window.matchMedia("(prefers-reduced-motion: reduce)").matches;ex&&(ee.dataset.reduced="1");let eb=function(e){let t=e.getContext("webgl2",{alpha:!1,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"});if(!t)return eh(e);let r=Q(t,J,er),n=Q(t,J,el),a=Q(t,J,es);if(!r||!n||!a)return eh(e);let i=Q(t,J,et),o=Q(t,en,ea),l=Q(t,ei,eo),u=Q(t,J,ec),s=Q(t,J,eu),c=!!(i&&o&&l),f=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,f),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW);let h=t.createVertexArray();t.bindVertexArray(h),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let m=t.createVertexArray();t.bindVertexArray(m);let d=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,d),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let p=function(){let e=400,t=()=>(e=1664525*e+0x3c6ef35f>>>0)/0x100000000,r=[[235,240,255],[215,200,255],[200,240,240],[255,232,195]],n=()=>{let e=t();return r[e<.5?0:e<.72?1:e<.92?2:3]},a=new Float32Array(10080);for(let e=0;e<420;e+=1){let r=(2*t()-1)*310,i=(2*t()-1)*520,o=t(),l=.42+.33*t(),u=.12>t()?.7+.3*t():.22+.33*t(),s=n();for(let t=0;t<3;t+=1){let n=(3*e+t)*8;a.set([r,i,(o+t/3)%1,l,s[0]/255,s[1]/255,s[2]/255,u],n)}}e=600;let i=[];for(let e=0;e<7;e+=1){let r=(2*t()-1)*370,n=(2*t()-1)*580,a=t(),o=t();for(let t=0;t<3;t+=1)i.push({x:r,y:n,ph:(a+t/3)%1,cell:e%6,tint:o})}return{stars:a,dust:i}}(),g=t.createVertexArray();t.bindVertexArray(g);let v=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,v),t.bufferData(t.ARRAY_BUFFER,p.stars,t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,4,t.FLOAT,!1,32,0),t.enableVertexAttribArray(1),t.vertexAttribPointer(1,4,t.FLOAT,!1,32,16);let x=p.stars.length/8;t.bindVertexArray(h);let y=()=>{let e=t.createTexture();return t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([5,4,10,255])),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.MIRRORED_REPEAT),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.MIRRORED_REPEAT),e},T=y(),w=y(),E=0,R=-1,b=(e,r,n)=>!!r&&(t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,r),n&&(t.generateMipmap(t.TEXTURE_2D),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR_MIPMAP_LINEAR)),!0),M=(e,t)=>K(t).then(t=>{b(e,t,!0)&&(E+=1)}),A=y(),P=0,U=y(),L=0,S=t.createTexture();t.bindTexture(t.TEXTURE_2D,S),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,256,256,0,t.RGBA,t.UNSIGNED_BYTE,c?function(){let e=7,t=()=>(e=1664525*e+0x3c6ef35f>>>0)/0x100000000,r=(e,r,n)=>Array.from({length:e},()=>{let e=0,a=0;for(;Math.hypot(e,a)<r||Math.hypot(e,a)>n;)e=Math.round((2*t()-1)*n),a=Math.round((2*t()-1)*n);return{kx:e,ky:a,ph:t()*Math.PI*2,a:.6+.8*t()}}),n=r(24,2,4.5),a=r(24,2,5),i=r(24,2,5),o=[new Float32Array(65536),new Float32Array(65536),new Float32Array(65536),new Float32Array(65536)];for(let e=0;e<256;e+=1)for(let t=0;t<256;t+=1){let r=t/256*Math.PI*2,l=e/256*Math.PI*2,u=256*e+t,s=0,c=0,f=0,h=0;for(let e of n){let t=-e.a*Math.sin(e.kx*r+e.ky*l+e.ph);s+=t*e.kx,c+=t*e.ky}for(let e of a)f+=e.a*Math.cos(e.kx*r+e.ky*l+e.ph);for(let e of i)h+=e.a*Math.cos(e.kx*r+e.ky*l+e.ph);o[0][u]=c,o[1][u]=-s,o[2][u]=f,o[3][u]=h}let l=Array.from(o[0],(e,t)=>Math.hypot(e,o[1][t])).sort((e,t)=>e-t),u=l[Math.floor(.95*l.length)]||1,s=e=>Math.sqrt(e.reduce((e,t)=>e+t*t,0)/e.length)||1,c=[1/u,1/u,1/s(o[2]),1/s(o[3])],f=new Uint8Array(262144);for(let e=0;e<65536;e+=1)for(let t=0;t<4;t+=1)f[4*e+t]=Math.max(0,Math.min(255,Math.round((.5+o[t][e]*c[t]/6)*255)));return f}():new Uint8Array(262144).fill(128)),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.REPEAT),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.REPEAT);let _=y(),k=0,D=Promise.all([M(T,"/splash-nebula.jpg"),M(w,"/splash-stars.jpg"),K("/splash-sphere.png").then(e=>{e&&(t.bindTexture(t.TEXTURE_2D,U),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),b(U,e,!1),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),L=1)}),K("/splash-nebula-lens.jpg").then(e=>{b(A,e,!0)&&(P=1)}),c?K("/splash-dust.png").then(e=>{b(_,e,!1)&&(t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),k=1)}):Promise.resolve()]).then(()=>void 0),N=()=>({tex:t.createTexture(),fbo:t.createFramebuffer(),w:0,h:0}),F=(e,r,n)=>{(e.w!==r||e.h!==n)&&(e.w=r,e.h=n,t.bindTexture(t.TEXTURE_2D,e.tex),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,r,n,0,t.RGBA,t.UNSIGNED_BYTE,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.bindFramebuffer(t.FRAMEBUFFER,e.fbo),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,e.tex,0),t.bindFramebuffer(t.FRAMEBUFFER,null))},C=N(),W=y();t.bindTexture(t.TEXTURE_2D,W),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));let X=N(),O=N(),B=N();F(B,1,1);let z=N(),I=y();t.bindTexture(t.TEXTURE_2D,I),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));let G=-1,q=0,V=0,$={neb:t.getUniformLocation(r,"uNeb"),stars:t.getUniformLocation(r,"uStars"),res:t.getUniformLocation(r,"uRes"),texA:t.getUniformLocation(r,"uTexAspect"),time:t.getUniformLocation(r,"uTime"),intro:t.getUniformLocation(r,"uIntro"),ready:t.getUniformLocation(r,"uReady"),par:t.getUniformLocation(r,"uParallax"),nebC:t.getUniformLocation(r,"uNebC"),clean:t.getUniformLocation(r,"uClean"),pTex:t.getUniformLocation(n,"uTex"),pRes:t.getUniformLocation(n,"uRes"),pRip:t.getUniformLocation(n,"uRip[0]"),pSh:t.getUniformLocation(n,"uShard"),pShOn:t.getUniformLocation(n,"uShardOn"),pLens:t.getUniformLocation(n,"uLensP"),lTex:t.getUniformLocation(a,"uTex"),lRes:t.getUniformLocation(a,"uRes"),lLens:t.getUniformLocation(a,"uLens"),lOn:t.getUniformLocation(a,"uLensOn"),lTime:t.getUniformLocation(a,"uTime"),lPulse:t.getUniformLocation(a,"uPulse"),lArc:t.getUniformLocation(a,"uArc"),lSph:t.getUniformLocation(a,"uSph"),lNeb:t.getUniformLocation(a,"uNebS"),lStar:t.getUniformLocation(a,"uStarS"),lSh:t.getUniformLocation(a,"uShard"),lShOn:t.getUniformLocation(a,"uShardOn"),lSphOn:t.getUniformLocation(a,"uSphOn"),lSuck:t.getUniformLocation(a,"uSuck"),lLE:t.getUniformLocation(a,"uLE"),lLES:t.getUniformLocation(a,"uLES"),lNebC:t.getUniformLocation(a,"uNebCS"),lClean:t.getUniformLocation(a,"uCleanS"),lPoke:t.getUniformLocation(a,"uPoke"),lPokeOn:t.getUniformLocation(a,"uPokeOn"),lNW:t.getUniformLocation(a,"uNW"),nw:t.getUniformLocation(r,"uNW"),cNebL:t.getUniformLocation(r,"uNebL"),cNz:t.getUniformLocation(r,"uNz"),cGx:t.getUniformLocation(r,"uGx"),cVP:t.getUniformLocation(r,"uVP")},j=i?{neb:t.getUniformLocation(i,"uNeb"),nz:t.getUniformLocation(i,"uNz"),res:t.getUniformLocation(i,"uRes"),texA:t.getUniformLocation(i,"uTexAspect"),time:t.getUniformLocation(i,"uTime"),par:t.getUniformLocation(i,"uParallax"),nw:t.getUniformLocation(i,"uNW"),vp:t.getUniformLocation(i,"uVP")}:null,H=o?{res:t.getUniformLocation(o,"uRes"),q:t.getUniformLocation(o,"uQ"),cell:t.getUniformLocation(o,"uCell"),dust:t.getUniformLocation(o,"uDust"),f:t.getUniformLocation(o,"uF"),tint:t.getUniformLocation(o,"uTint")}:null,Y=l?{res:t.getUniformLocation(l,"uRes"),vp:t.getUniformLocation(l,"uVP"),time:t.getUniformLocation(l,"uTime"),fade:t.getUniformLocation(l,"uFade")}:null,Z=s?{nz:t.getUniformLocation(s,"uNz"),res:t.getUniformLocation(s,"uRes"),we:t.getUniformLocation(s,"uWE"),wd:t.getUniformLocation(s,"uWD"),ws:t.getUniformLocation(s,"uWS"),wo:t.getUniformLocation(s,"uWO"),wm:t.getUniformLocation(s,"uWM"),lens:t.getUniformLocation(s,"uLensP"),amp:t.getUniformLocation(s,"uWAmp")}:null,ee=t.getUniformLocation(n,"uWind"),em=t.getUniformLocation(n,"uWindOn"),ed=u?{tex:t.getUniformLocation(u,"uTex"),fg:t.getUniformLocation(u,"uFg"),fgOn:t.getUniformLocation(u,"uFgOn"),res:t.getUniformLocation(u,"uRes"),c:t.getUniformLocation(u,"uC"),sg:t.getUniformLocation(u,"uSG"),gal:t.getUniformLocation(u,"uGal"),fgw:t.getUniformLocation(u,"uFgW"),blk:t.getUniformLocation(u,"uBlk"),time:t.getUniformLocation(u,"uTime")}:null,ep=[],eg=!1,ev={x:0,y:0,t:-9},ex=new Float32Array(30),ey=null,eT=()=>{let t=Math.min(2,window.devicePixelRatio||1),r=Math.max(1,Math.floor(e.clientWidth*t)),n=Math.max(1,Math.floor(e.clientHeight*t));(e.width!==r||e.height!==n)&&(e.width=r,e.height=n)},ew=()=>{t.bindVertexArray(h),t.drawArrays(t.TRIANGLES,0,3)},eE=N();return{webgl:!0,ready:D,warm:()=>{F(eE,8,8),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,T),t.bindFramebuffer(t.FRAMEBUFFER,eE.fbo),t.viewport(0,0,8,8),t.useProgram(a),t.uniform2f($.lRes,8,8),t.uniform3f($.lLens,4,4,3),t.uniform3f($.lSuck,2,.2,.1),t.uniform1f($.lSphOn,1),t.uniform1f($.lOn,1),t.uniform4f($.lLE,.5,1.5,.8,.5),t.uniform1f($.lLES,.3),t.uniform4f($.lPoke,.2,.1,.05,.01),t.uniform1f($.lPokeOn,1),ew(),t.uniform1f($.lPokeOn,0),t.uniform4f($.lPoke,0,0,0,0),t.useProgram(n),t.uniform2f($.pRes,8,8),ew(),i&&j&&(t.useProgram(i),t.uniform2f(j.res,8,8),ew()),s&&Z&&(t.useProgram(s),t.uniform2f(Z.res,8,8),t.uniform4f(Z.we,.5,.5,.5,.5),ew()),u&&ed&&(t.useProgram(u),t.uniform2f(ed.res,8,8),t.uniform3f(ed.c,4,4,3),t.uniform4f(ed.sg,1.2,1,.05,.2),t.uniform3f(ed.gal,.5,6,.3),t.uniform3f(ed.fgw,.4,8,0),t.uniform1f(ed.fgOn,1),ew()),l&&Y&&(t.useProgram(l),t.uniform2f(Y.res,8,8),t.uniform1f(Y.fade,0),t.bindVertexArray(g),t.drawArrays(t.POINTS,0,1),t.bindVertexArray(h));let e=new Uint8Array(4);t.readPixels(0,0,1,1,t.RGBA,t.UNSIGNED_BYTE,e),t.bindFramebuffer(t.FRAMEBUFFER,null)},draw:f=>{eT();let d=e.width,v=e.height,y=d/v,b=f.time;E>=2&&R<0&&(R=b);let M=R<0?0:Math.min(1,(b-R)/.6);F(C,d,v),F(X,d,v);let D=f.pointerOn>.5,N=f.pointerU,K=1-f.pointerV;for(D&&!eg?(ep.push({x:N,y:K,t0:b}),ev={x:N,y:K,t:b}):D&&b-ev.t>.2&&Math.hypot((N-ev.x)*y,K-ev.y)>.07&&(ep.push({x:N,y:K,t0:b}),ev={x:N,y:K,t:b}),eg=D;ep.length>10||ep.length&&b-ep[0].t0>1.8;)ep.shift();for(let e=0;e<10;e+=1){let t=ep[e];ex[3*e]=t?t.x:0,ex[3*e+1]=t?t.y:0,ex[3*e+2]=t?b-t.t0:-1}ey&&ey.isConnected||(ey=e.parentElement?.querySelector(".sphere")??document.querySelector(".sphere"));let Q=0,J=0,et=0,er=0;if(ey){let t=e.getBoundingClientRect(),r=ey.getBoundingClientRect(),n=d/Math.max(1,t.width);Q=(r.left-t.left+r.width/2)*n,J=v-(r.top-t.top+r.height/2)*n,et=Math.min(r.width,r.height)/2*n;let a=1;for(let t=ey;t&&t!==e.parentElement;t=t.parentElement){let e=parseFloat(t.style.opacity||"1");Number.isNaN(e)||(a*=e)}er=a}let en=[Q||d/2,J||v/2,1/Math.max(.3,Math.min(1,f.bgScale??1)),.48375*v],ea=P?Math.max(0,Math.min(1,f.clean??0)):0,ei=Q||d/2,eo=J||v/2,el=c&&E>=2?1:0;if(G<0||d!==q||v!==V||b-G>=.03||b<G||R<0||b-R<.7||f.intro<1){G=b,q=d,V=v;let e=v/960;if(el&&i&&j){let r=Math.max(1,Math.ceil(d/2)),n=Math.max(1,Math.ceil(v/2));F(O,r,n),t.bindFramebuffer(t.FRAMEBUFFER,O.fbo),t.viewport(0,0,r,n),t.useProgram(i),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,T),t.uniform1i(j.neb,0),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i(j.nz,6),t.activeTexture(t.TEXTURE0),t.uniform2f(j.res,d,v),t.uniform2f(j.texA,.5625,1),t.uniform1f(j.time,b),t.uniform2f(j.par,f.parallaxX,f.parallaxY),t.uniform4f(j.nw,en[0],en[1],en[2],en[3]),t.uniform2f(j.vp,ei/e,eo/e),ew()}t.bindFramebuffer(t.FRAMEBUFFER,C.fbo),t.viewport(0,0,d,v),t.useProgram(r),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,T),t.uniform1i($.neb,0),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,w),t.uniform1i($.stars,1),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i($.cNz,6),t.activeTexture(t.TEXTURE7),t.bindTexture(t.TEXTURE_2D,O.tex),t.uniform1i($.cNebL,7),t.uniform1f($.cGx,el),t.uniform2f($.cVP,ei/e,eo/e),t.uniform2f($.res,d,v),t.uniform2f($.texA,.5625,1),t.uniform1f($.time,b),t.uniform1f($.intro,f.intro),t.uniform1f($.ready,M),t.uniform2f($.par,f.parallaxX,f.parallaxY),t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,A),t.uniform1i($.nebC,5),t.activeTexture(t.TEXTURE0),t.uniform1f($.clean,ea),t.uniform4f($.nw,en[0],en[1],en[2],en[3]),ew();let n=(f.intro>=.42?1:Math.max(0,f.intro/.42)**2*(3-2*Math.max(0,f.intro/.42)))*M;if(el&&n>.001){if(t.enable(t.BLEND),k&&o&&H)for(let r of(t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.useProgram(o),t.bindVertexArray(m),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,_),t.uniform1i(H.dust,0),t.uniform2f(H.res,d,v),p.dust)){let a=((b/30+r.ph)%1+1)%1,i=ef(a/.35)*(1-ef((a-.75)/.25))*n;if(i<.001)continue;let o=2.6-1.6*a;t.uniform3f(H.q,ei+r.x/o*e,eo+r.y/o*e,2.6/o*180*.55*e),t.uniform2f(H.cell,r.cell%3/3,.5*Math.floor(r.cell/3)),t.uniform1f(H.f,i),t.uniform3f(H.tint,(165+-75*r.tint)/255,(120+80*r.tint)/255,(245+-35*r.tint)/255),t.drawArrays(t.TRIANGLES,0,6)}l&&Y&&(t.blendFunc(t.ONE,t.ONE),t.useProgram(l),t.bindVertexArray(g),t.uniform2f(Y.res,d,v),t.uniform2f(Y.vp,ei,eo),t.uniform1f(Y.time,b),t.uniform1f(Y.fade,n),t.drawArrays(t.POINTS,0,x)),t.disable(t.BLEND),t.bindVertexArray(h)}}let eu=f.wind,es=!!(el&&s&&Z&&eu&&Math.max(eu[0],eu[1],eu[2],eu[3])>.004);if(es&&s&&Z&&eu){let e=Math.max(1,Math.ceil(d/2)),r=Math.max(1,Math.ceil(v/2));F(B,e,r),t.bindFramebuffer(t.FRAMEBUFFER,B.fbo),t.viewport(0,0,e,r),t.useProgram(s),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i(Z.nz,6),t.activeTexture(t.TEXTURE0),t.uniform2f(Z.res,d,v),t.uniform4f(Z.we,eu[0],eu[1],eu[2],eu[3]),t.uniform2f(Z.wd,.8192,-.5736);{let e=[[0,0],[y,0],[0,1],[y,1]].map(([e,t])=>.8192*e+-.5736*t),r=Math.min(...e),n=Math.max(...e);t.uniform2f(Z.ws,r,1/Math.max(.001,n-r))}let n=e=>e-Math.floor(e);t.uniform4f(Z.wo,n(-(.05*b*4.2)),n(.011*b),n(-(.085*b*9)),n(-(.017*b))),t.uniform2f(Z.wm,n(-(.12*b*.42)),n(.006*b)),t.uniform3f(Z.lens,Q,J,er>.5?et:0),t.uniform1f(Z.amp,.0055),ew(),t.viewport(0,0,d,v)}t.bindFramebuffer(t.FRAMEBUFFER,X.fbo),t.useProgram(n),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,B.tex),t.uniform1i(ee,3),t.uniform1f(em,+!!es),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,C.tex),t.uniform1i($.pTex,0),t.uniform2f($.pRes,d,v),t.uniform3fv($.pRip,ex);let ec=0;if(f.shardCanvas&&f.shardCanvas.width>1){t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,W),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);try{t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,f.shardCanvas),ec=1}catch{ec=0}t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),t.activeTexture(t.TEXTURE0)}t.uniform1i($.pSh,2),t.uniform1f($.pShOn,ec),t.uniform3f($.pLens,Q,J,et);let eh=ep.some(e=>b-e.t0<1.75)||es;eh&&ew();let eE=f.sg&&u&&ed?f.sg:null;eE&&F(z,d,v),t.bindFramebuffer(t.FRAMEBUFFER,eE?z.fbo:null),t.viewport(0,0,d,v),t.useProgram(a),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,eh?X.tex:C.tex),t.uniform1i($.lTex,0),t.uniform2f($.lRes,d,v),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,U),t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,W),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,T),t.activeTexture(t.TEXTURE4),t.bindTexture(t.TEXTURE_2D,w),t.activeTexture(t.TEXTURE0),t.uniform1i($.lSph,1),t.uniform1i($.lSh,2),t.uniform1i($.lNeb,3),t.uniform1i($.lStar,4),t.uniform1f($.lShOn,ec),t.uniform1f($.lSphOn,L),t.uniform3f($.lLens,Q,J,et),t.uniform1f($.lOn,er),t.uniform1f($.lTime,b),t.uniform1f($.lPulse,f.pulse??0);{let e=f.arc||[0,0,0,.03];t.uniform4f($.lArc,e[0],e[1],e[2],e[3])}{let e=f.suck||[1,0,0];t.uniform3f($.lSuck,e[0],e[1],e[2])}t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,A),t.activeTexture(t.TEXTURE0),t.uniform1i($.lNebC,5),t.uniform1f($.lClean,ea);{let e=f.lensE||[0,1,1,1,0];t.uniform4f($.lLE,e[0],e[1],e[2],e[3]),t.uniform1f($.lLES,e[4])}{let e=f.poke,r=e&&(Math.abs(e[2])>1e-4||Math.abs(e[3])>1e-4)?1:0;t.uniform4f($.lPoke,e?e[0]:0,e?e[1]:0,e?e[2]:0,e?e[3]:0),t.uniform1f($.lPokeOn,r)}if(t.uniform4f($.lNW,en[0],en[1],en[2],en[3]),ew(),eE&&u&&ed){let e=0;if(eE.fgCanvas&&eE.fgCanvas.width>1){t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,I),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);try{t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,eE.fgCanvas),e=1}catch{e=0}t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1)}t.bindFramebuffer(t.FRAMEBUFFER,null),t.viewport(0,0,d,v),t.useProgram(u),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,z.tex),t.uniform1i(ed.tex,0),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,I),t.uniform1i(ed.fg,1),t.activeTexture(t.TEXTURE0);let r=Math.max(2,et);t.uniform1f(ed.fgOn,e),t.uniform2f(ed.res,d,v),t.uniform3f(ed.c,ei,eo,r),t.uniform4f(ed.sg,eE.Z,eE.rh*r,eE.zb,eE.dark),t.uniform3f(ed.gal,eE.gal[0],Math.max(1,eE.gal[1]*r),eE.gal[2]),t.uniform3f(ed.fgw,eE.fg[0],Math.max(1,eE.fg[1]*r),eE.fg[2]),t.uniform1f(ed.blk,eE.blk),t.uniform1f(ed.time,b),ew()}},resize:eT,sync(){t.finish()},dispose(){}}}(ep),eA=[-1,-1,-1],eS=-1,eB=!1,ez=!1,eI=[0,0,0],eG=null,eZ=null,e2=e=>tx<e1[e]?0:(eA[e]<0&&(eA[e]=performance.now()),(performance.now()-eA[e])/1e3),e5=[0,0,0],e8=!1,e7=!1,to=Number(/[?&]slow=(\d+(\.\d+)?)/.exec(location.search)?.[1]||1),tf={x:0,y:0},th=!1,tm={active:!1};ee.dataset.webgl=eb.webgl?"1":"0";let td=!0,tp=0,tg=!!window.__SPLASH_PROOF,tv=0,tx=2900*!!ex,ty=0,tT=!1,tw=!1,tE=0,tR=!1,tb=0,tM=0,tA=0,tP=-1,tU=!1,tL=[0,0,0],tS=[0,0,0],t_=[0,0,0],tk=[!1,!1,!1],tD=[0,0,0,0],tN=[0,0,0,0],tF=new Float32Array(24),tC=0,tW=(e=[0,0,0,0],t=-1,r=1,n="",i=-9,H=0,Z=0,{step(a){let o=a/1e3,l=t<0?0:Math.min(.1,Math.max(0,o-t));t=o;let u=_(),s=null===u?"clock":"audio";s!==n&&(n&&(i=o),"clock"===s&&(H=Z-o),n=s);let c=null===u?o+H:u;Z=c;let f=window.__MODE_WIND__,h="number"==typeof f&&Number.isFinite(f)?Math.max(0,Math.min(2,f)):1;"number"==typeof f&&(window.__MODE_WIND_POS__=c);let m=+("faded"!==M());r+=(m-r)*(l>0?1-Math.exp(-l/.35):1);let d=o-i<1?.5:.04,p=l>0?1-Math.exp(-l/d):1;for(let t=0;t<4;t+=1){let n=function(e){let t=function(){if(Y)return Y;let e="function"==typeof atob?atob("pqersLe+xcvQ1Njc4OTn6u3w9Pf5/P3+/v7+/fz6+ff08e3o4tzW0MrGwsC+vr6/wMLDxMXExMPBv7y5trW2ub/HztXa3NvX0Me9sqmhmpONhX10a2JbVlJQT05OUFNZYWt2gYuSl5qbmZWPh31xZFdMQjo1MjAvLCgiHBUPCgYEAgEAAAAAAAAAAAAAAAAAAAAAAAABAgQGCg8VHCIoLC8wMjU6QkxXZHF9h4+VmZqal5KKgXZrYVlTUE5OT1BSVltia3R9hY2TmqGpsr3H0Nfb3NrVz8fAura1trm8v8HDxMXFxMPCwL++vr/Aw8bK0Nbc4ujt8fT3+fr8/f7+//79/Pr39PHu6ufk4N3Z1dDLxb63saun"):"",t=new Float32Array(e.length||1);for(let r=0;r<e.length;r+=1)t[r]=e.charCodeAt(r)/255;return Y=t,t}(),r=t.length,n=(e%6.97925+6.97925)%6.97925/6.97925*r,a=Math.floor(n)%r,i=n-Math.floor(n);return t[a]+(t[(a+1)%r]-t[a])*i}(c+.2-.4/3*t)*h*r;e[t]=l>0?e[t]+(n-e[t])*p:n}return e}}),tX=0,tO=0,tB={x:0,y:0,t:0};eY=!1,eJ(!1);let tz={down:!1,tx:0,ty:0,px:{x:0,v:0},py:{x:0,v:0},d:{x:0,v:0},w:{x:0,v:0}},tI=[0,0,0,0],tG=(e,t)=>{let r=E.current;if(!r)return null;let n=r.getBoundingClientRect(),a=ee.getBoundingClientRect(),i=Math.min(n.width,n.height)/2;if(i<2)return null;let o=(e-(n.left-a.left+n.width/2))/i,l=-(t-(n.top-a.top+n.height/2))/i,u=Math.hypot(o,l);return u>.97&&(o*=.97/u,l*=.97/u),{nx:o,ny:l}},tq=()=>{if(tz.down){tz.down=!1;try{tz.d.x;try{eD()}catch{}}catch{}}},tV=0,t$=0,tj={x:0,y:0},tH=0,tY=0,tK=1,tZ=9,tQ=[],tJ={x:0,y:0,u:.5,v:.5,down:!1,zone:"bg",core:!1,ring:-1,startX:0,startY:0,startSim:0,lastX:0,lastY:0,lastSim:0,moved:0,spun:!1,lastAng:0},t0=()=>{td&&!tw&&(tT||eB)&&X.current&&(tw=!0,a||tt(),$.current())},t1=()=>{if(!tT&&!e8){if(e8=!0,tR=!1,e0(),tq(),eW(),ex)return void t2();eS=performance.now(),ee.dataset.phase="sg";try{I(),ez=!1,G()}catch{}tu("enter"),tl([12,40,18]),j.current?.()}},t2=()=>{if(!tT){tT=!0,tR=!1,e0(),tq(),eW(),ee.dataset.phase="portal",tP=tx;try{G(),ex&&I()}catch{}tu("enter"),ex&&tl([12,40,18]),j.current?.()}},t5=(e,t)=>{let r=ee.getBoundingClientRect();return{x:e-r.left,y:t-r.top,u:r.width?(e-r.left)/r.width:.5,v:r.height?(t-r.top)/r.height:.5}},t3=(e,t)=>{let r=h.current;if(!r)return{zone:"bg",ring:-1,cx:0,cy:0,dist:0};let n=r.getBoundingClientRect(),a=ee.getBoundingClientRect(),i=n.left-a.left+n.width/2,o=n.top-a.top+n.height/2,l=n.width/2,u=Math.hypot(e-i,t-o);if(u<.62*l)return{zone:"sphere",ring:-1,cx:i,cy:o,dist:u,core:u<.6258*l*.45};let s=[l*(tc[0]/265.3),l*(tc[1]/265.3),l*(tc[2]/265.3)],c=-1,f=22;return(s.forEach((r,n)=>{let a=A.current[n],l=-a.axis*Math.PI/180,u=Math.abs(Math.hypot((e-i)*Math.cos(l)-(t-o)*Math.sin(l),((e-i)*Math.sin(l)+(t-o)*Math.cos(l))/Math.max(.25,Math.cos(a.tilt*Math.PI/180)))-r);u<f&&(c=n,f=u)}),c>=0&&f<14)?{zone:"ring",ring:c,cx:i,cy:o,dist:u}:{zone:"bg",ring:-1,cx:i,cy:o,dist:u}},t4=(e,t)=>{let r=C.current;if(!r)return;let n=document.createElement("i");n.className="splash-ripple",n.style.left=`${e}px`,n.style.top=`${t}px`,r.appendChild(n),tQ.push({el:n,born:tx})},t6=e=>{(null!=e.gamma||null!=e.beta)&&(th=!0,tj.x=tr((e.gamma??0)/28,-1,1),tj.y=tr(((e.beta??0)-40)/36,-1,1))},t9=e=>{if(tm.active=!0,tT||eS>0)return;e.preventDefault?.();try{D(!0,tx/1e3)}catch{}ee.dataset.cue=M();let t=t5(e.clientX,e.clientY),r=t3(t.x,t.y);if(tJ.down=!0,tJ.x=t.x,tJ.y=t.y,tJ.u=t.u,tJ.v=t.v,tJ.zone=r.zone,tJ.ring=r.ring,tJ.startX=t.x,tJ.startY=t.y,tJ.startSim=tx,tJ.lastX=t.x,tJ.lastY=t.y,tJ.lastSim=tx,tJ.moved=0,tJ.spun=!1,tX=1,tO=0,tB.x=t.x,tB.y=t.y,tB.t=performance.now(),tC=1,tJ.core="sphere"===r.zone&&"core"in r&&!!r.core,"sphere"===r.zone&&!ex){let e=tG(t.x,t.y);if(e){tz.down||(tz.px.x=e.nx,tz.py.x=e.ny,tz.px.v=0,tz.py.v=0),tz.tx=e.nx,tz.ty=e.ny,tz.down=!0;try{!function(e,t=!1){try{if(!l().sound)return;let r=V();if(!r||("suspended"===r.state&&r.resume().catch(()=>void 0),!function(e,t){if(!eM)return e_(e);if(eU&&(clearTimeout(eU),eU=null),eP){let t=eP;eP=null,t.soft.gain.setTargetAtTime(0,e.currentTime,.05),t.dense.gain.setTargetAtTime(0,e.currentTime,.05),ek(t,e.currentTime+.3)}let r=e.createGain(),n=e.createGain();r.gain.value=0,n.gain.value=0;let a=e.createBiquadFilter();a.type="lowpass",a.frequency.value=900,a.Q.value=.7;let i=e.createGain();i.gain.value=1,r.connect(a),n.connect(a),a.connect(i);let o=i;if("function"==typeof e.createStereoPanner){let r=e.createStereoPanner();r.pan.value=.25*Math.max(-1,Math.min(1,(t-.5)*2)),i.connect(r),o=r}o.connect(d(e));let l=[r,n].map((t,r)=>{let n=e.createBufferSource();return n.buffer=eM[r],n.loop=!0,n.connect(t),n}),u=Math.random()*eM[0].duration,s=e.currentTime+.005;for(let e of l)e.start(s,u);eP={srcs:l,soft:r,dense:n,duck:i,filter:a,out:o},eL.has=!1,eL.dist=0,eL.v=0,eL.t=performance.now()}(r,e),t))return;if(!function(e){if(!eP)return;let t=eP.duck.gain,r=e.currentTime;t.cancelScheduledValues(r),t.setValueAtTime(t.value,r),t.linearRampToValueAtTime(.63,r+.02),t.setValueAtTime(.63,r+.4),t.linearRampToValueAtTime(1,r+.55)}(r),!eR)return void eF();"suspended"===r.state&&r.resume().catch(()=>void 0);for(let e=eN.length-1;e>=0;e-=1)eN[e].ended&&eN.splice(e,1);for(;eN.length>=3;){let e=eN.shift();e&&eC(e,r,.08)}let n=r.createBufferSource();n.buffer=eR;let a=r.createGain();a.gain.value=1.12,n.connect(a);let i=a;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner();t.pan.value=.25*Math.max(-1,Math.min(1,(e-.5)*2)),a.connect(t),i=t}i.connect(d(r));let o={src:n,gain:a,ended:!1};n.onended=()=>{o.ended=!0;let e=eN.indexOf(o);e>=0&&eN.splice(e,1);try{i.disconnect()}catch{}},eN.push(o),n.start(),g(.5)}catch{}}(t.u,tJ.core)}catch{}}}if("sphere"===r.zone&&tJ.core){if(tR=!0,tb=performance.now(),tM=0,tA=tx+320,eE(),!ex&&!e8)try{B(0),ez=!0}catch{}}else"ring"===r.zone?(tR=!1,tJ.lastAng=Math.atan2(t.y-r.cy,t.x-r.cx),t_[r.ring]=Math.floor((ti(r.ring,tx)+tL[r.ring])/12)):"sphere"===r.zone?(tR=!1,eE()):(tR=!1,t4(t.x,t.y),function(e=.5,t=1){eE();try{if(!l().sound)return;let r=V();if(!r)return;if("running"!==r.state&&r.resume().catch(()=>void 0),!ed)return void ew();let n=r.currentTime;if(eg>=0&&n-eg<.045)return;for(eg=n;ey.length&&n-ey[0]>.5;)ey.shift();ey.push(n);let a=ey.length-1,i=Math.floor(4*Math.random());i===ev&&(i=(i+1+Math.floor(3*Math.random()))%4),ev=i;for(let e=eT.length-1;e>=0;e-=1)eT[e].end<=n&&eT.splice(e,1);if(eT.length>=4){let e=eT.shift();if(e){e.gain.gain.cancelScheduledValues(n),e.gain.gain.setTargetAtTime(0,n,.02);try{e.src.stop(n+.1)}catch{}}}let o=1.4*Math.max(.2,Math.min(1,t))/(1+.45*a)*(.85+.15*Math.random()),u=r.createBufferSource();u.buffer=ed;let s=r.createGain();s.gain.setValueAtTime(o,n);let c=s;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner();t.pan.value=Math.max(-.35,Math.min(.35,(e-.5)*.7)),s.connect(t),c=t}u.connect(s),c.connect(d(r)),u.start(n,1.6*i,1.6-.005),eT.push({src:u,gain:s,end:n+1.6}),g(.45),u.onended=()=>{try{c.disconnect()}catch{}}}catch{}}(t.u,1));try{ee.setPointerCapture?.(e.pointerId)}catch{}},t8=e=>{var t,r,n,a;let i=t5(e.clientX,e.clientY),o=i.x-tJ.x,l=i.y-tJ.y,u=Math.max(8,tx-tJ.lastSim);tJ.x=i.x,tJ.y=i.y,tJ.u=i.u,tJ.v=i.v,tX=1;let s=Math.hypot(o,l)/u;if(s>.35){for(let e=21;e>=3;e-=1)tF[e]=tF[e-3];tF[0]=i.u,tF[1]=i.v,tF[2]=tr(.9*s,0,1)}if(tC=Math.max(tC,tr(s,0,1)),t=i.x,r=i.y,L.current.forEach((e,n)=>{if(!e)return;let a=e.getBoundingClientRect(),i=ee.getBoundingClientRect(),o=Math.hypot(t-(a.left-i.left+a.width/2),r-(a.top-i.top+a.height/2));tN[n]=tr(1-o/72,0,1)}),tJ.down&&!tT){if(eS<0&&!e8){let e=performance.now(),t=Math.hypot(i.x-tB.x,i.y-tB.y)/Math.max(4,e-tB.t);tO=.5*tO+.5*t,tB.x=i.x,tB.y=i.y,tB.t=e}if(tz.down){let e=tG(i.x,i.y);e&&(tz.tx=e.nx,tz.ty=e.ny);try{n=i.x,a=i.y,eP&&(eL.has&&(eL.dist+=Math.hypot(n-eL.x,a-eL.y)),eL.x=n,eL.y=a,eL.has=!0)}catch{}}if(tJ.moved=Math.max(tJ.moved,Math.hypot(i.x-tJ.startX,i.y-tJ.startY)),tJ.moved>16&&(tR=!1),"ring"===tJ.zone&&tJ.ring>=0){let e=t3(i.x,i.y),t=Math.atan2(i.y-e.cy,i.x-e.cx),r=t-tJ.lastAng;r>Math.PI&&(r-=2*Math.PI),r<-Math.PI&&(r+=2*Math.PI),tJ.lastAng=t;let n=180*r/Math.PI;tL[tJ.ring]+=n,tS[tJ.ring]=n/u*1e3,Math.abs(tL[tJ.ring])>8&&(tJ.spun=!0);let a=Math.floor((ti(tJ.ring,tx)+tL[tJ.ring])/12);a!==t_[tJ.ring]&&(t_[tJ.ring]=a,tl(7))}tJ.lastX=i.x,tJ.lastY=i.y,tJ.lastSim=tx}},t7=e=>{if(!tJ.down)return;let t=t5(e.clientX,e.clientY),r=t.x-tJ.startX,n=tJ.startY-t.y,a=tx-tJ.startSim;(tJ.down=!1,tR=!1,tO=0,tq(),eJ(!0),n>74&&90>Math.abs(r)&&a<700&&!tJ.spun)?t1():tJ.moved<16&&a<340&&!tT&&("sphere"!==tJ.zone&&t4(t.x,t.y),tl(8))},re=e=>{let t;if(tx+=e,tT&&(ty=tr(ty+e/(ex?420:820*("number"==typeof to?to:1)),0,1)),!ex)for(let t=0;t<3;t+=1)tJ.down&&"ring"===tJ.zone&&tJ.ring===t||(tL[t]+=tS[t]*e/1e3,tS[t]*=Math.pow(.985,e/16)),!tk[t]&&tx>=e1[t]&&tx-e<e1[t]&&(tk[t]=!0,tu("lock"),tl(12));!tU&&tx>=2400&&(tU=!0,tP=tx),tR&&!tT&&!e8&&"sphere"===tJ.zone&&tJ.core?((tE=tr((performance.now()-tb)/1e3,0,1))>=.33&&tM<.33&&tl(10),tE>=.66&&tM<.66&&tl(16),tM=tE,tE>=1&&t1()):tT||(tE=Math.max(0,tE-e/160));{let t=e/1e3;if(t>0&&(tz.down||Math.abs(tz.d.x)>1e-5||Math.abs(tz.d.v)>1e-4||Math.abs(tz.w.x)>1e-5||Math.abs(tz.w.v)>1e-4)){if(te(tz.px,tz.tx,7,.85,t),te(tz.py,tz.ty,7,.85,t),te(tz.d,.11*!!tz.down,tz.down?2.5:1.7,tz.down?.62:.2,t),te(tz.w,tz.down?.03*tz.d.x/.11:0,2.1,.14,t),tz.down)try{!function(e,t,r){try{let e=eP;if(!e)return;let t=V();if(!t)return;let r=performance.now(),n=Math.max(1,r-eL.t)/1e3;eL.t=r;let a=eL.dist/n;eL.dist=0,eL.v+=(a-eL.v)*(1-Math.exp(-n/.08));let i=Math.max(0,Math.min(1,(eL.v-20)/880)),o=Math.pow(i,.7),l=o*Math.cos(i*Math.PI/2),u=o*Math.sin(i*Math.PI/2),s=t.currentTime;e.soft.gain.setTargetAtTime(l,s,l>e.soft.gain.value?.04:.25),e.dense.gain.setTargetAtTime(u,s,u>e.dense.gain.value?.04:.25),e.filter.frequency.setTargetAtTime(900+2600*i,s,.06)}catch{}}(tz.d.x,Math.hypot(tz.px.v,tz.py.v),tJ.u)}catch{}}else tz.d.x=0,tz.d.v=0,tz.w.x=0,tz.w.v=0;tI[0]=tz.px.x,tI[1]=tz.py.x,tI[2]=tz.d.x,tI[3]=tz.w.x}if(tJ.down&&!tT&&!e8&&eS<0){let e=performance.now()-tB.t;!function(e,t=.5){if(!eY&&eK())try{let r=V();if(!r)return;if(!eX)return void eQ();let n=Math.max(0,Math.min(1,(e-.005)/.4)),a=n<=0?0:Math.pow(n,.4);if(!e$&&(a<=0||("running"!==r.state&&r.resume().catch(()=>void 0),!(e$=function(e,t){if(!eX||!eO)return null;let r=e.createBufferSource();r.buffer=eX,r.loop=!0;let n=e.createBufferSource();n.buffer=eO,n.loop=!0;let a=e.createGain(),i=e.createGain();a.gain.value=1,i.gain.value=0;let o=e.createBiquadFilter();o.type="lowpass",o.frequency.value=1400,o.Q.value=.6;let l=e.createGain();l.gain.value=0,r.connect(a),n.connect(i),a.connect(o),i.connect(o),o.connect(l);let u=null;return"function"==typeof e.createStereoPanner?((u=e.createStereoPanner()).pan.value=Math.max(-.3,Math.min(.3,(t-.5)*.6)),l.connect(u),u.connect(d(e))):l.connect(d(e)),r.start(e.currentTime,Math.random()*eX.duration),n.start(e.currentTime,Math.random()*eO.duration),{src:r,dense:n,softG:a,denseG:i,tone:o,gain:l,pan:u}}(r,t)))))return;let i=r.currentTime;if(eq=Math.max(a,eq*Math.exp(-Math.max(0,i-eV)/.3)),eV=i,i-eH<.012&&.02>Math.abs(a-ej))return;eH=i;let o=ej;ej=a,e$.gain.gain.setTargetAtTime(1.06*a,i,a>o?.015:.06),a>.15&&p(.71,.25),e$.tone.frequency.setTargetAtTime(1400+1400*n,i,.06),e$.softG.gain.setTargetAtTime(Math.cos(n*Math.PI/2),i,.06),e$.denseG.gain.setTargetAtTime(Math.sin(n*Math.PI/2),i,.06),e$.pan&&e$.pan.pan.setTargetAtTime(Math.max(-.3,Math.min(.3,(t-.5)*.6)),i,.08)}catch{}}(tz.down||tJ.moved<8?0:e<50?tO:tO*Math.exp(-(e-50)/45),tJ.u)}for(let t=2;t<24;t+=3)tF[t]*=Math.pow(.9,e/16);tC*=Math.pow(.9,e/16),tJ.down||(tX*=Math.pow(.96,e/16));for(let t=0;t<4;t+=1){let r=1-Math.pow(.001,e/16);tD[t]+=(tN[t]-tD[t])*r,tX<.04&&(tN[t]*=Math.pow(.9,e/16))}let r=ex?1:tr(tx/1100,0,1),n=performance.now()/1e3;tr((tJ.u-.5)*2,-1,1),tr((tJ.v-.5)*2,-1,1);let a=th?tj.x:0,i=th?tj.y:0;if(tf.x+=(tr(a,-.8,.8)-tf.x)*Math.min(1,e/220),tf.y+=(tr(i,-.8,.8)-tf.y)*Math.min(1,e/220),tV+=(.6*tf.x-tV)*Math.min(1,e/80),t$+=(.6*tf.y-t$)*Math.min(1,e/80),!e7&&tx>40){e7=!0;try{k(),ew(),eQ(),O(),eF(),eb.warm?.()}catch{}}let o=.3*Math.pow(Math.sin(Math.PI*Math.min(1,0)),1.2),l=tn(tr(-.7/.27,0,1));if(ez&&!tR&&!e8){ez=!1;try{z()}catch{}}let g=eS>0?(performance.now()-eS)/1e3/to:-1,M=g>=0,_=M?tn((g-2.12)/.8799999999999999):0;if(M&&g>=3&&!eB&&(eB=!0),(M||!ex&&!tT&&tE>.002)&&(t=function(e,t){let r,n=(r=tr(e,0,1))<.5?4*r*r*r:1-Math.pow(-2*r+2,3)/2;if(t<0){let e=[.08*Math.pow(n,1.3),.65,.04*n*n];return{Z:1+.012*n,rh:.06*Math.pow(n,1.4),zb:0,dark:.12*n,gal:e,fg:[...e],blk:0}}let a=ta(t/1.6,2),i=1.04*Math.exp(Math.log(3)*a),o=.2+.72*tn(t/.8),l=(.65+1.9*tn(t/1))*i;return{Z:i,zb:.1*tn(t/.5)*(1-.3*a),rh:(.06+.37*ta(t/1.5,1.6))*i+1.6*ta((t-.9)/.7,2.4),dark:.12+.4*a,gal:[o,l,.1+.5*tn(t/1)],fg:[.2+.42*tn(t/.8),1.45*l,0],blk:tn((t-1.5)/.1200000000000001)}}(M?1:tE,M?g:-1),M&&g<1.62+.1&&(t.fgCanvas=function(){try{let e=s.current;if(!e||e.width<2)return null;eG||(eG=document.createElement("canvas"),eZ=null),(eG.width!==e.width||eG.height!==e.height)&&(eG.width=e.width,eG.height=e.height,eZ=null),eZ||(eZ=eG.getContext("2d"));let t=eZ;if(!t)return null;let r=e.getBoundingClientRect(),n=e.width/Math.max(1,r.width);t.setTransform(1,0,0,1,0,0),t.clearRect(0,0,eG.width,eG.height);for(let e=0;e<3;e+=1){let a=m.current[e];if(!a)continue;let i=parseFloat(a.style.opacity||"1");if(!(i>.001))continue;let o=a.getBoundingClientRect();t.save(),t.globalAlpha=Math.min(1,i),t.translate((o.left-r.left+o.width/2)*n,(o.top-r.top+o.height/2)*n),t.rotate(eI[e]*Math.PI/180),t.scale(o.width*n/530.6,o.height*n/530.6),t.translate(-306,-348),function(e,t){let r=ts[t],n=(r.a1-r.a0+360)%360,a=(e,t)=>{let n=e*Math.PI/180;return[r.cx+Math.cos(n)*t,r.cy+Math.sin(n)*t]},i=(t,n,a)=>{e.beginPath(),e.arc(r.cx,r.cy,a,t*Math.PI/180,n*Math.PI/180,!1)},o=r.a0,l=r.a0+n,u=r.r-9;for(let[t,n]of(e.lineCap="round",e.setLineDash([]),e.strokeStyle="rgba(236,208,150,0.95)",e.lineWidth=1.3,i(o,l,r.r),e.stroke(),e.setLineDash([.9,2.6]),e.strokeStyle="rgba(232,204,146,0.62)",e.lineWidth=.9,i(o+2.2,l-2.2,u),e.stroke(),e.setLineDash([]),e.lineCap="butt",[[o,1],[l,-1]])){let[i,o]=a(t,r.r),[l,s]=a(t,u-1.5),[c,f]=a(t+3.2*n,u-1.5);e.strokeStyle="rgba(232,204,146,0.85)",e.lineWidth=.9,e.beginPath(),e.moveTo(i,o),e.lineTo(l,s),e.lineTo(c,f),e.stroke()}for(let t of[.22,.5,.76]){let i=o+n*t,[l,s]=a(i,r.r+.5),[c,f]=a(i,u+.5);e.strokeStyle="rgba(232,204,146,0.7)",e.lineWidth=.8,e.beginPath(),e.moveTo(l,s),e.lineTo(c,f),e.stroke()}for(let[t,n,a]of r.nodes){let r=a?13:6,i=e.createRadialGradient(t,n,0,t,n,r);i.addColorStop(0,"rgba(255,236,180,0.95)"),i.addColorStop(.35,"rgba(255,214,130,0.45)"),i.addColorStop(1,"rgba(255,200,110,0)"),e.globalAlpha*=a?1:.7,e.fillStyle=i,e.beginPath(),e.arc(t,n,r,0,2*Math.PI),e.fill(),e.globalAlpha/=a?1:.7,e.fillStyle="rgba(255,246,220,1)",e.beginPath(),e.arc(t,n,a?3.2:1.9,0,2*Math.PI),e.fill()}}(t,e),t.restore()}for(let e of(t.textAlign="center",t.textBaseline="alphabetic",L.current)){if(!e)continue;let a=parseFloat(e.style.opacity||"1");if(!(a>.001))continue;let i=e.getBoundingClientRect(),o=getComputedStyle(e),l=parseFloat(o.fontSize)||16;t.font=`${o.fontWeight} ${l*n}px ${o.fontFamily}`;let u=t.measureText(e.textContent||""),s=u.fontBoundingBoxAscent||l*n*.8,c=u.fontBoundingBoxDescent||l*n*.2,f=(i.top-r.top)*n,h=i.height*n;t.globalAlpha=Math.min(1,a),t.fillStyle=o.color||"rgb(226, 206, 166)",t.fillText(e.textContent||"",(i.left-r.left+i.width/2)*n,f+(h-(s+c))/2+s)}return t.globalAlpha=1,eG}catch{return null}}())),M&&_>=.999||eb.draw({time:n,intro:ex?1:r,pointerU:tJ.u,pointerV:tJ.v,pointerOn:tJ.down&&"sphere"!==tJ.zone?1:0,parallaxX:tV,parallaxY:t$,trail:tF,ripple:tC,pulse:0,shardCanvas:null,suck:[1,o,l],clean:0,poke:tI,bgScale:tK,sg:t,wind:ex?void 0:tW.step(performance.now())}),F.current){let e=tn(tr(-.22/.45,0,1));F.current.style.opacity="",F.current.style.scale="",F.current.style.filter=""}h.current&&(h.current.style.visibility=tT&&ty>.2||M?"hidden":"");{let e=ee.clientHeight,t=ee.clientWidth,r=`${t}x${e}`;if(e&&t&&ee.dataset.fh!==r){ee.dataset.fh=r;let n=t-60;tY=Math.min(.5625*e*.86,Math.max(120,n/1.04448)),tZ=n/(1.02*tY),tK=tY/(.5625*e*.86),ee.style.setProperty("--med",`${tY.toFixed(2)}px`)}}if(ee.style.setProperty("--px",tV.toFixed(3)),ee.style.setProperty("--py",t$.toFixed(3)),h.current&&(h.current.style.transform=`perspective(1100px) rotateX(${(0+1.4*t$).toFixed(2)}deg) rotateY(${(0+1.6*tV).toFixed(2)}deg)`),c.current&&f.current){let e=tx<80?0:tx<220?(tx-80)/140:tx<620?1-(tx-420)/200:0;c.current.style.opacity=ex?"0":String(tr(e,0,1));let t=tn(tr((tx-90)/380,0,1))*(tx<760?1:tr(1-(tx-760)/220,0,1));f.current.style.opacity=ex?"0":String(t),f.current.style.width=ex?"0px":`${100*t}%`}let D=ex?1:1+.024*(.5-.5*Math.cos(performance.now()/1e3*2*Math.PI/16)),C=ex&&tT?1+3.1*tn(ty):1,X=1-.75*tn(tr(0,0,1)),B=1-tn(tr(-1.25,0,1));for(let e=0;e<3;e+=1){let t=m.current[e],r=v.current[e],n=x.current[e],a=ex?{rx:0,ry:0,scale:1,blur:0,opacity:1}:function(e,t){let r=400+90*e,n=tn((t-r)/(e1[e]-r));return{rx:70*(1-n),ry:26*(e%2==0?1:-1)*(1-n),scale:1.6+-.6000000000000001*n,blur:9*(1-n),opacity:tr((t-r)/180,0,1)}}(e,tx),i=8+(2-e)*7;if(t&&(t.style.opacity=String(a.opacity),t.style.visibility="",t.style.filter=a.blur>.35?`blur(${a.blur.toFixed(2)}px)`:"none",t.style.transform=`translate3d(${(tV*i).toFixed(2)}px, ${(t$*i).toFixed(2)}px, 0) perspective(900px) rotateX(${a.rx.toFixed(2)}deg) rotateY(${a.ry.toFixed(2)}deg) scale(${(Math.min(a.scale*D,tZ)*(tT?C:1)*1).toFixed(4)})`),r){let t=performance.now()/1e3,n=A.current[e];n.axis=e4[e]+e6[e]*t,n.tilt=e3[e],r.style.transform=`rotateZ(${n.axis.toFixed(3)}deg) rotateX(${n.tilt.toFixed(3)}deg)`;let a=r.firstElementChild;eI[e]=ti(e,ex?e1[e]:tx)+(ex?0:e9[e]*e2(e))+e5[e]+tL[e],a&&(a.style.transform=`rotate(${eI[e].toFixed(3)}deg)`)}if(n){let t=tx-e1[e],r=!ex&&t>0&&t<160?1-t/160:0,a=tJ.down&&tJ.ring===e?.85:0;n.style.opacity=String(Math.max(r,a))}}if(y.current){let e=tJ.down&&"ring"===tJ.zone,t=t3(tJ.x,tJ.y),r=180*Math.atan2(tJ.y-t.cy,tJ.x-t.cx)/Math.PI;y.current.style.opacity=e?"1":"0",y.current.style.transform=`rotate(${r.toFixed(2)}deg)`;let n=y.current.firstElementChild;n&&(n.style.transform=`translate(-50%, -50%) translateY(${(-t.dist).toFixed(1)}px)`)}let I=ex?1:tn(tr((tx-1e3)/900,0,1)),G=(.82+.18000000000000005*I)*(tT?1+.95*ty:1),q=I*(tT?1-tn(tr((ty-.28)/.62,0,1)):1);if(E.current&&(E.current.style.opacity=String(q),E.current.style.transform=`rotateX(0.00deg) rotateY(0.00deg) scale(${G.toFixed(4)})`,E.current.classList.toggle("is-press",tx<tA)),R.current){let e=ex?0:5*Math.sin(.0014*tx),t=50+-10*tV+0+(ex?0:4*Math.cos(.0011*tx)),r=20+-8*t$+0+e;R.current.style.left=`${tr(t,16,84)}%`,R.current.style.top=`${tr(r,8,70)}%`,R.current.style.opacity=String(.35+.65*I)}if(b.current){let e=tr((tx-1500)/700,0,1);b.current.style.opacity="0",b.current.style.transform=`translateX(${-170+410*e}%) rotate(16deg)`}if(P.current){let e=!ex&&tx>980&&tx<1700?Math.sin(tr((tx-980)/720,0,1)*Math.PI):0;P.current.style.opacity=String(e)}if(U.current){let e=!ex&&tx>=1580&&tx<=2460;U.current.style.opacity=e?"1":"0",U.current.style.left=`${100*tr((tx-1600)/800,0,1)}%`}if(L.current.forEach((e,t)=>{if(!e)return;let r=ex?{lit:1,hot:0}:function(e,t){if(t<1600)return{lit:0,hot:0};if(t>2500)return{lit:1,hot:0};let r=tr((t-1600)/760,0,1)-(e+.5)/4,n=t>2280?1-tr((t-2280)/220,0,1):1;if(r<-.04)return{lit:0,hot:0};let a=(r<.12?tn(r/.12):Math.max(0,1-(r-.12)/.34))*n;return{lit:tr(r/.06,0,1),hot:a}}(t,tx),n=r.hot,a=Math.round(236+19*n),i=Math.round(220+12*n),o=Math.round(186+-10*n);e.style.opacity=String(r.lit),e.style.color=`rgb(${a}, ${i}, ${o})`,e.style.textShadow=n>.04?`0 0 ${6+12*n}px rgba(255, 220, 160, ${n.toFixed(3)})`:"none",e.style.transform=`translate3d(0, ${(-(5*n)).toFixed(2)}px, 0) scale(${(1+.055*n).toFixed(4)})`,e.dataset.heat=n.toFixed(3)}),T.current){let e=tP>=0?tx-tP:9999,t=e>=0&&e<520?Math.sin(tr(e/520,0,1)*Math.PI):0,r=ex?0:.14*(tx>2900);T.current.style.opacity=String(Math.max(r,.8*t)),T.current.style.transform=`translate(-50%, -52%) rotate(${(ex?0:.004*tx).toFixed(2)}deg)`}if(w.current){let e=tP>=0?tx-tP:-1,t=e>=0&&e<640;w.current.style.opacity=t?String(1-e/640):"0",w.current.style.transform=`translate(-50%, -50%) scale(${t?.35+8.15*tn(e/640):.2})`}let $=tT?"portal":M?"sg":e8?"suck":tE>.04?"charge":tx<2900?"intro":"idle";if(ee.dataset.phase=$,ee.dataset.ms=String(Math.round(tx)),ee.dataset.portal=ty.toFixed(3),S.current){let e="idle"===$&&!e8&&tE<.02&&tx>5400,t=.38+.62*(.5+.5*Math.sin(.0032*tx));S.current.style.opacity=e?String(t):"0"}if(h.current&&ex&&tT&&(h.current.style.opacity=String(1-tn(ty))),u.current&&N.current)if(ex&&tT)u.current.style.opacity=String(1-tn(ty)),N.current.style.opacity="0";else if(tT){var j;let e=ee.getBoundingClientRect(),t=.5*Math.hypot(e.width,e.height)+36,r=(j=.16*e.width)+(t-j)*tn(ty),n=`radial-gradient(circle at 50% 50%, transparent ${r-10}px, rgba(0,0,0,0.72) ${r}px, #000 ${r+14}px)`;u.current.style.maskImage=n,u.current.style.setProperty("-webkit-mask-image",n),N.current.style.width=`${2*r}px`,N.current.style.height=`${2*r}px`,N.current.style.opacity=String(.95*Math.sin(tr(ty,0,1)*Math.PI))}else u.current.style.maskImage="none",u.current.style.setProperty("-webkit-mask-image","none"),N.current.style.opacity="0";for(let e=tQ.length-1;e>=0;e-=1){let t=tx-tQ[e].born;if(t>480){tQ[e].el.remove(),tQ.splice(e,1);continue}let r=t/480,n=1-(1-r)*(1-r);tQ[e].el.style.opacity=String(Math.pow(1-r,1.7)),tQ[e].el.style.transform=`translate(-50%, -50%) scale(${.45+17.55*n})`}if(M&&(u.current&&(u.current.style.opacity=String(1-_),u.current.style.visibility=_>=.999?"hidden":""),W.current)){let e=7/540*(ee.clientWidth||390)*(1-tn((g-2.12)/1.08)),t=_>.001&&e>1.2?`blur(${e.toFixed(2)}px)`:"none";W.current.style.backdropFilter=t,W.current.style.setProperty("-webkit-backdrop-filter",t)}tT&&ty>=1&&t0(),eB&&t0()},rt=e=>{if(!td||tg||document.hidden)return;let t=tv?tr(e-tv,0,100):16.7;tv=e,re(t),tp=window.requestAnimationFrame(rt)},rr=()=>{td&&!tg&&(window.cancelAnimationFrame(tp),document.hidden&&eJ(!1),document.hidden||(tv=0,tp=window.requestAnimationFrame(rt)))};ee.addEventListener("pointerdown",t9,{passive:!1}),ee.addEventListener("pointermove",t8,{passive:!1}),ee.addEventListener("pointerup",t7),ee.addEventListener("pointercancel",t7),document.addEventListener("visibilitychange",rr),!window.DeviceOrientationEvent||"requestPermission"in window.DeviceOrientationEvent||window.addEventListener("deviceorientation",t6);let rn={pause(){tg=!0,window.cancelAnimationFrame(tp)},resume(){tg=!1,tv=0,tp=window.requestAnimationFrame(rt)},seek(e){tx=e,ty=0,tT=!1,tE=0,tR=!1,tU=e>=2400,tP=-1,re(0)},step(e){re(e)},pointer(e,t,r){let n={clientX:t,clientY:r,pointerId:1,preventDefault(){}};"down"===e?t9(n):"move"===e?t8(n):t7(n)},read:()=>({phase:ee.dataset.phase??"intro",sim:tx,portal:ty,charge:tE,heats:[...tD],rings:[0,1,2].map(e=>ti(e,tx)+tL[e]),press:+(tx<tA),poke:[...tI],webgl:eb.webgl,frameMs:tH,fps:tH>0?1e3/tH:0}),benchmark(){eb.resize(),re(0);let e=performance.now();for(let e=0;e<40;e+=1)re(0),eb.sync?.();return tH=(performance.now()-e)/40,ee.dataset.frameMs=tH.toFixed(2),ee.dataset.fps=tH>0?(1e3/tH).toFixed(1):"0",tx=2900*!!ex,ty=0,tT=!1,tE=0,tL[0]=tL[1]=tL[2]=0,tS[0]=tS[1]=tS[2]=0,tU=!1,tP=-1,re(0),tH}};window.__splash=rn;let ra=()=>{if(td){eb.resize(),re(0),re(0);try{D(!1,0)}catch{}ee.dataset.cue=M(),delete ee.dataset.boot,em("splash"),tg||(tv=0,tp=window.requestAnimationFrame(rt))}};return Promise.race([Promise.all([(()=>{try{let e=L.current[0],t=e?getComputedStyle(e).fontFamily:"";return t&&document.fonts?.load?document.fonts.load(`300 64px ${t}`,"MODE").then(()=>void 0):Promise.resolve()}catch{return Promise.resolve()}})().catch(()=>void 0),(eb.ready??Promise.resolve()).catch(()=>void 0)]).then(()=>document.fonts?.ready??Promise.resolve()),new Promise(e=>window.setTimeout(e,3500))]).then(()=>{td&&(tp=window.requestAnimationFrame(ra))}),()=>{td=!1,tg=!0,window.cancelAnimationFrame(tp),ee.removeEventListener("pointerdown",t9),ee.removeEventListener("pointermove",t8),ee.removeEventListener("pointerup",t7),ee.removeEventListener("pointercancel",t7),document.removeEventListener("visibilitychange",rr),window.removeEventListener("deviceorientation",t6),window.__splash===rn&&delete window.__splash,eb.dispose(),e0(),eW(),q()}},[a]),(0,r.useEffect)(()=>{X.current=i},[i]),(0,t.jsxs)("div",{ref:o,className:"splash-frame","data-splash":"medallion","data-lab":a?"1":"0","data-phase":"intro","data-boot":"pending",onContextMenu:e=>e.preventDefault(),children:[(0,t.jsx)("div",{ref:W,"aria-hidden":!0,style:{position:"absolute",inset:0,pointerEvents:"none"}}),(0,t.jsx)("div",{ref:u,className:"splash-veil",children:(0,t.jsx)("canvas",{ref:s,className:"splash-sky","aria-hidden":!0})}),(0,t.jsx)("div",{ref:c,className:"ignition","aria-hidden":!0}),(0,t.jsx)("div",{ref:f,className:"slit","aria-hidden":!0}),(0,t.jsx)("div",{ref:T,className:"godrays","aria-hidden":!0}),(0,t.jsxs)("div",{ref:h,className:"medallion",children:[[0,1,2].map(e=>(0,t.jsxs)("div",{className:"ring-rig",ref:t=>{m.current[e]=t},children:[(0,t.jsx)("div",{className:"ring-spin",ref:t=>{v.current[e]=t},children:(0,t.jsx)(tf,{radius:0===e?97:1===e?91:94,ticks:0===e,numerals:1===e})}),(0,t.jsx)("i",{className:"ring-flash",ref:t=>{x.current[e]=t},"aria-hidden":!0})]},e)),(0,t.jsx)("div",{ref:y,className:"ring-touch","aria-hidden":!0,children:(0,t.jsx)("i",{})}),(0,t.jsx)("div",{ref:w,className:"shock","aria-hidden":!0}),(0,t.jsxs)("div",{ref:E,className:"sphere",children:[(0,t.jsxs)("div",{className:"sphere-glass",children:[(0,t.jsx)("div",{ref:P,className:"caustic"}),(0,t.jsx)("div",{ref:R,className:"spec"}),(0,t.jsx)("div",{ref:b,className:"sweep"}),(0,t.jsx)("div",{ref:U,className:"scan"})]}),(0,t.jsx)("i",{className:"sphere-rim","aria-hidden":!0}),(0,t.jsx)("div",{ref:F,className:"mode-word","aria-label":"MODE",children:e8.map((e,r)=>(0,t.jsx)("span",{className:"mode-letter",ref:e=>{L.current[r]=e},children:e},e))})]})]}),(0,t.jsx)("div",{ref:N,className:"iris","aria-hidden":!0}),(0,t.jsx)("p",{ref:S,className:"enter-hint",children:"HOLD TO ENTER"}),(0,t.jsx)("div",{ref:C,className:"ripple-layer","aria-hidden":!0})]})},"markSplashDone",0,tt,"splashAlreadyDone",0,function(){if(window.__MODE_SPLASH_DONE)return!0;try{return"1"===sessionStorage.getItem("mode-splash-done")}catch{return!1}}],70023)}]);
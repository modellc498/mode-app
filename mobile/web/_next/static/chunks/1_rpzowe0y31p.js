(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,70023,74106,20302,38632,62385,e=>{"use strict";var t=e.i(43476),r=e.i(71645);let n={gold:"#e6c56a",ivory:"#f4efe4",rose:"#e7a0b4",cyan:"#8fd8d2"},a="mode-controls",i={accent:"gold",motion:1,sound:!0,haptics:!0,grid:"regular"},o={tight:.5,regular:1,airy:1.75};function l(){try{let e=localStorage.getItem(a);if(!e)return i;return{...i,...JSON.parse(e)}}catch{return i}}function s(e=l()){if("u"<typeof document)return;let t=document.documentElement;t.dataset.accent=e.accent,t.dataset.grid=e.grid,t.dataset.sound=e.sound?"1":"0",t.dataset.haptics=e.haptics?"1":"0",t.style.setProperty("--accent-gold",n[e.accent]),t.style.setProperty("--motion",String(e.motion)),t.style.setProperty("--grid-scale",String(o[e.grid]))}e.s(["ACCENTS",0,n,"CONTROL_DEFAULTS",0,i,"applyControls",0,s,"loadControls",0,l,"saveControls",0,function(e){let t={...l(),...e};return localStorage.setItem(a,JSON.stringify(t)),s(t),window.dispatchEvent(new Event("mode-controls")),t}],74106);let u=`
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
`,c=null,f=null,h=null,d=null;function m(e){if(d&&d.context===e)return d;try{let t=v?.contentWindow,r=(t&&e instanceof(t.AudioContext||Object)?t.AudioWorkletNode:void 0)||("u">typeof AudioWorkletNode?AudioWorkletNode:void 0);d=function(e,t,r){let n=e.createGain();n.gain.value=.5;let a=e.createBiquadFilter();a.type="highpass",a.frequency.value=90,a.Q.value=.5412;let i=e.createBiquadFilter();i.type="highpass",i.frequency.value=90,i.Q.value=1.3066;let o=e.createBiquadFilter();o.type="lowpass",o.frequency.value=7500,o.Q.value=.5;let l=e.createGain();l.gain.value=1.42;let s=function(e){let t=e.createWaveShaper(),r=new Float32Array(4096);for(let e=0;e<4096;e+=1){let t=e/4095*2-1,n=Math.abs(t),a=n<=.9?n:.9+.09999999999999998*Math.tanh((n-.9)/.09999999999999998);r[e]=Math.sign(t)*a}return t.curve=r,t.oversample="4x",t}(e);n.connect(a),a.connect(i),i.connect(o),o.connect(l),l.connect(s),s.connect(t);let c={input:n,makeup:l,limiter:null,ready:Promise.resolve(!1)},f=e.audioWorklet;if(!f||!r)return c;let h="";try{h=URL.createObjectURL(new Blob([u],{type:"text/javascript"}))}catch{return c}return c.ready=f.addModule(h).then(()=>{let n=new r(e,"mode-limiter",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:"explicit",processorOptions:{ceilingDb:-1.5,lookahead:.005,release:.16}});l.disconnect(),l.connect(n),n.connect(t);try{s.disconnect()}catch{}return l.gain.value=1.9952623149688795,c.limiter=n,!0}).catch(()=>!1),c}(e,e.destination,r??null).input}catch{d=e.destination}return d}function p(e=.45){try{if(!c||!h)return;let t=h.gain,r=c.currentTime;t.cancelScheduledValues(r),t.setValueAtTime(Math.max(.5,Math.min(1,t.value)),r),t.setTargetAtTime(.5,r,.012),t.setTargetAtTime(1,r+e,.2)}catch{}}let g=!1,x="idle",v=null;function y(){try{if(!v||!v.isConnected||!v.contentWindow){let e=document.createElement("iframe");e.setAttribute("allow","microphone 'none'; camera 'none'; autoplay *"),e.setAttribute("aria-hidden","true"),e.setAttribute("tabindex","-1"),e.title="",e.style.cssText="position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;visibility:hidden",(document.body||document.documentElement).appendChild(e),v=e}let e=v.contentWindow;return e?.AudioContext||e?.webkitAudioContext||null}catch{return null}}function T(){try{let e=navigator.mediaSession;if(!e)return;e.metadata=null;try{e.playbackState="none"}catch{}for(let t of["play","pause","stop","seekbackward","seekforward","seekto","previoustrack","nexttrack"])try{e.setActionHandler(t,null)}catch{}}catch{}}function E(){let e=window.AudioContext||window.webkitAudioContext;if(!e)return null;if(!c){if(R())try{let e=navigator.audioSession;e&&"play-and-record"!==e.type&&(e.type="playback")}catch{}T();let r=y()||e;try{c=new r({sampleRate:48e3,latencyHint:"interactive"})}catch{try{c=new r}catch{c=new e}}var t=c;let n=!1,a=()=>{if(w(t),!n){n=!0;try{let e=t.createBufferSource();e.buffer=t.createBuffer(1,1,22050),e.connect(t.destination),e.start(0)}catch{}}};for(let e of["touchstart","touchend","pointerdown","pointerup","click","keydown"])window.addEventListener(e,a,{capture:!0,passive:!0});document.addEventListener("visibilitychange",()=>{"visible"===document.visibilityState&&w(t)})}return c}function w(e){"running"!==e.state&&e.resume().catch(()=>void 0)}function R(){try{let e=window;return!!(e.__MODE_NATIVE__||e.ReactNativeWebView||e.Capacitor)}catch{return!1}}function b(){return x}let P=null,M=null,A=null;function U(e){return P?Promise.resolve(P):M||(M=fetch("/splash-hum.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>(P=e,e)).catch(()=>(M=null,null)))}function L(){try{if(!l().sound)return;let e=E();e&&(m(e),U(e))}catch{}}function S(e=!1,t=0){try{if(!l().sound||!e&&!R())return;let t=E();if(!t||(w(t),g||"faded"===x))return;g=!0,x="playing";let r=t.createGain();r.gain.setValueAtTime(1e-4,t.currentTime);let n=t.createGain();n.gain.value=1;let a=t.createBiquadFilter();a.type="lowshelf",a.frequency.value=220,a.gain.value=-9,r.connect(a),a.connect(n),n.connect(m(t)),f=r,h=n,U(t).then(e=>{try{e&&function(e,t,r){if(A||f!==t||"playing"!==x)return;let n=e.createBufferSource();n.buffer=r,n.loop=!0,n.connect(t);let a=e.currentTime;t.gain.cancelScheduledValues(a),t.gain.setValueAtTime(.5696,a),t.gain.linearRampToValueAtTime(1.78,a+.6),n.start(a),A=n}(t,r,e)}catch{}})}catch{g=!1,x="idle"}}let _=null,k=null,F=null,D=0;function N(e){return _?Promise.resolve(_):k||(k=fetch("/splash-enter.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>(_=e,e)).catch(()=>(k=null,null)))}function C(){try{if(!l().sound)return;let e=E();e&&N(e)}catch{}}function X(e=0){try{if(!l().sound||F)return;let t=E();if(!t)return;w(t);let r=performance.now(),n=++D;N(t).then(a=>{try{if(!a||n!==D||F)return;let i=e+(performance.now()-r)/1e3;if(i>2)return;let o=t.createBufferSource();o.buffer=a;let l=t.createGain();l.gain.value=1.26,o.connect(l),l.connect(m(t));let s={src:o,level:l};o.onended=()=>{try{l.disconnect()}catch{}F===s&&(F=null)},o.start(t.currentTime,Math.max(0,i)),F=s,p(1.2)}catch{}})}catch{}}function B(){D+=1;let e=F;if(F=null,e&&c)try{let t=c.currentTime;e.level.gain.cancelScheduledValues(t),e.level.gain.setValueAtTime(e.level.gain.value,t),e.level.gain.linearRampToValueAtTime(0,t+.12),e.src.stop(t+.14)}catch{}}function O(){X(1)}function I(){try{if("faded"===x||(x="faded",!c||!f))return;let e=c.currentTime;f.gain.cancelScheduledValues(e);let t=Math.max(1e-4,f.gain.value||1e-4);f.gain.setValueAtTime(t,e),f.gain.exponentialRampToValueAtTime(1e-4,e+.8);let r=A;A=null;try{r?.stop(e+.85)}catch{}}catch{x="faded"}}function z(){try{A?.stop()}catch{}A=null;try{f?.disconnect(),h?.disconnect()}catch{}f=null,h=null,g=!1,x="idle"}function W(){try{return E()}catch{return null}}function G(){return window.ReactNativeWebView??null}function q(){let e=W();return e?("suspended"===e.state&&e.resume(),e):null}function V(e){if(l().haptics){try{"lock"===e?navigator.vibrate?.([0,14,42,22]):navigator.vibrate?.(16)}catch{}G()?.postMessage(JSON.stringify({source:"mode",kind:"haptic",style:"lock"===e?"heavy":"medium"}))}}function $(e){return new Promise(t=>{let r=new Image;r.decoding="async";let n=!1,a=e=>{n||(n=!0,t(e&&r.naturalWidth>0?r:null))};r.onload=()=>{"function"==typeof r.decode?r.decode().then(()=>a(!0),()=>a(!0)):a(!0)},r.onerror=()=>a(!1),r.src=e})}function j(e,t,r){let n=e.createShader(t);return n?(e.shaderSource(n,r),e.compileShader(n),e.getShaderParameter(n,e.COMPILE_STATUS))?n:(window.__glError=e.getShaderInfoLog(n)||"shader",e.deleteShader(n),null):null}function Y(e,t,r){let n=j(e,e.VERTEX_SHADER,t),a=j(e,e.FRAGMENT_SHADER,r);if(!n||!a)return null;let i=e.createProgram();return i?(e.attachShader(i,n),e.attachShader(i,a),e.linkProgram(i),e.getProgramParameter(i,e.LINK_STATUS))?i:(window.__glError=e.getProgramInfoLog(i)||"link",e.deleteProgram(i),null):null}e.s(["cancelEnterSound",0,B,"commitEnterSound",0,O,"duckAmbience",0,p,"fadeSplashHum",0,I,"quietAudioContextCtor",0,function(){return"u"<typeof document?null:(T(),y())},"resetSplashHum",0,z,"splashAudioContext",0,W,"splashCuePhase",0,b,"splashOutput",0,m,"startEnterSound",0,X,"startSplashHum",0,S,"warmEnterSound",0,C,"warmSplashAudio",0,L],20302),e.s(["playShiftWhoosh",0,function(){if(!l().sound)return;let e=q();if(!e)return;let t=e.currentTime,r=e.createOscillator(),n=e.createOscillator(),a=e.createBiquadFilter(),i=e.createGain();a.type="lowpass",a.Q.value=.45,a.frequency.setValueAtTime(240,t),a.frequency.exponentialRampToValueAtTime(720,t+.08),a.frequency.exponentialRampToValueAtTime(260,t+.22),r.type="sine",r.frequency.setValueAtTime(150,t),r.frequency.exponentialRampToValueAtTime(460,t+.1),r.frequency.exponentialRampToValueAtTime(190,t+.22),n.type="sine",n.frequency.setValueAtTime(90,t),n.frequency.exponentialRampToValueAtTime(180,t+.12);let o=e.createGain();o.gain.value=.45,r.connect(a),n.connect(o),o.connect(a),a.connect(i),i.connect(e.destination),i.gain.setValueAtTime(1e-4,t),i.gain.exponentialRampToValueAtTime(.05,t+.035),i.gain.exponentialRampToValueAtTime(1e-4,t+.22),r.start(t),n.start(t),r.stop(t+.22+.02),n.stop(t+.22+.02)},"shiftHaptic",0,function(){if(l().haptics){try{navigator.vibrate?.(10)}catch{}G()?.postMessage(JSON.stringify({source:"mode",kind:"haptic",style:"medium"}))}},"splashHaptic",0,V,"warmShiftWhoosh",0,function(){if(!l().sound)return;let e=q();if(!e)return;let t=e.createBuffer(1,1,22050),r=e.createBufferSource();r.buffer=t,r.connect(e.destination);try{r.start()}catch{}}],38632);let H=`#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`,K=`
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
`,Q=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uNeb; uniform sampler2D uNz;
uniform vec2 uRes; uniform vec2 uTexAspect; uniform float uTime; uniform vec2 uParallax; uniform vec4 uNW; uniform vec2 uVP;
${K}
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
`,Z=`#version 300 es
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
${K}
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
`,J=`#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uRes; uniform vec3 uQ; uniform vec2 uCell;
out vec2 vT;
void main(){ vT = uCell + (aPos * 0.5 + 0.5) * vec2(1.0 / 3.0, 0.5); vec2 p = uQ.xy + aPos * uQ.z; gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0); }
`,ee=`#version 300 es
precision highp float;
in vec2 vT; out vec4 frag;
uniform sampler2D uDust; uniform float uF; uniform vec3 uTint;
void main(){ float d = clamp(texture(uDust, vT).r * uF, 0.0, 1.0); frag = vec4(uTint * (0.12 * d), 0.38 * d); }
`,et=`#version 300 es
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
`,er=`#version 300 es
precision highp float;
in vec3 vCol; in float vSig; in float vSize; out vec4 frag;
void main(){ vec2 d = (gl_PointCoord - 0.5) * vSize; float g = exp(-dot(d, d) / (2.0 * vSig * vSig)); frag = vec4(vCol * g, 1.0); }
`,en=`#version 300 es
precision highp float;
in vec2 vUv; out vec4 frag;
uniform sampler2D uTex; uniform vec2 uRes; uniform vec3 uRip[10]; uniform sampler2D uShard; uniform float uShardOn; uniform vec3 uLensP;
const float LIFE = 1.7;
void main(){
  float asp = uRes.x / uRes.y;
  vec2 off = vec2(0.0);
  float crest = 0.0;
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
  frag = vec4(col, 1.0);
}
`,ea=`#version 300 es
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
`,ei=`#version 300 es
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
`;function eo(e){let t=Math.max(0,Math.min(1,e));return t*t*(3-2*t)}function el(e){let t=e.getContext("2d"),r=new Image,n=$("/splash-nebula.jpg").then(e=>{e&&(r.src=e.src)});r.src="/splash-nebula.jpg";let a=()=>{let t=Math.min(2,window.devicePixelRatio||1),r=Math.max(1,Math.floor(e.clientWidth*t)),n=Math.max(1,Math.floor(e.clientHeight*t));(e.width!==r||e.height!==n)&&(e.width=r,e.height=n)};return{webgl:!1,ready:n,resize:a,draw(n){if(!t)return;a();let i=e.width,o=e.height;if(t.fillStyle="#05040a",t.fillRect(0,0,i,o),r.complete&&r.naturalWidth){t.globalAlpha=Math.min(1,2*n.intro);let e=1.15*Math.max(i/r.naturalWidth,o/r.naturalHeight),a=Math.sin(.02*n.time)*i*.04,l=Math.cos(.017*n.time)*o*.04;t.drawImage(r,(i-r.naturalWidth*e)/2+a,(o-r.naturalHeight*e)/2+l,r.naturalWidth*e,r.naturalHeight*e),t.globalAlpha=1}},dispose(){}}}function es(e){window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>(function(e){let t=window;if(!t.__modeSplashReady){t.__modeSplashReady=!0,document.documentElement.dataset.splashReady=e;try{t.ReactNativeWebView?.postMessage(JSON.stringify({source:"mode",kind:"splash-ready",reason:e}))}catch{}window.dispatchEvent(new Event("mode-splash-ready"))}})(e)))}e.s(["signalNativeReadyAfterPaint",0,es],62385);let eu=null,ec=null,ef=-1,eh=-1,ed=0,em=[],ep=[];function eg(){if(!eu&&!ec)try{if(!l().sound)return;let e=W();if(!e)return;ec=fetch("/splash-water-wt5.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eu=e}).catch(()=>{ec=null})}catch{ec=null}}function ex(){try{if(!l().haptics)return;let e=performance.now();if(e-ed<90)return;ed=e;try{navigator.vibrate?.(6)}catch{}let t=window.ReactNativeWebView;t?.postMessage(JSON.stringify({source:"mode",kind:"impact",style:"light",intensity:.55}))}catch{}}let ev=null,ey=null,eT=null,eE=null,ew=null,eR=null,eb={x:0,y:0,has:!1,dist:0,t:0,v:0};function eP(e,t){return fetch(t).then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)}))}function eM(e){eT||eE||(eE=Promise.all([eP(e,"/splash-rub-soft.wav"),eP(e,"/splash-rub-loop.wav")]).then(([e,t])=>{eT=[e,t]}).catch(()=>{eE=null}))}function eA(e,t){for(let r of e.srcs)try{r.stop(t)}catch{}}function eU(){let e=W(),t=ew;if(ew=null,eb.has=!1,!e||!t)return;let r=e.currentTime;t.soft.gain.cancelScheduledValues(r),t.dense.gain.cancelScheduledValues(r),t.soft.gain.setTargetAtTime(0,r,.35),t.dense.gain.setTargetAtTime(0,r,.35),eA(t,r+1.5);let n=t.out;eR=setTimeout(()=>{eR=null;try{n.disconnect()}catch{}},1700)}let eL=[];function eS(){if(!ev&&!ey)try{if(!l().sound)return;let e=W();if(!e)return;eM(e),ey=fetch("/splash-poke.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{ev=e}).catch(()=>{ey=null})}catch{ey=null}}function e_(e,t,r){if(!e.ended){e.ended=!0;try{let n=t.currentTime;e.gain.gain.cancelScheduledValues(n),e.gain.gain.setValueAtTime(e.gain.gain.value,n),e.gain.gain.linearRampToValueAtTime(0,n+r),e.src.stop(n+r+.02)}catch{}}}function ek(){try{eU();let e=W();if(!e)return;for(;eL.length;){let t=eL.shift();t&&e_(t,e,.25)}}catch{}}let eF=null,eD=null,eN=null,eC=null,eX=-1,eB=0,eO=0,eI=null,ez=0,eW=0,eG=!1;function eq(){try{return l().sound}catch{return!1}}function eV(){if(!eq())return;let e=W();e&&(eN||eC||(eC=fetch("/splash-swish-tails.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eN=e}).catch(()=>{eC=null})),eF||eD||(eD=fetch("/splash-swish.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eF=e}).catch(()=>{eD=null})))}function e$(e){let t=eI;if(eI=null,ez=0,t)try{let r=W();if(!r)return;let n=r.currentTime,a=t.gain.gain;a.cancelScheduledValues(n),a.setValueAtTime(a.value,n);let i=n+.15+.03;if(e){let e=eB*Math.exp(-Math.max(0,n-eO)/.3);a.setTargetAtTime(0,n,.08),i=n+.48,function(e,t,r,n){if(!eN||t<.05)return;let a=e.currentTime,i=Math.floor(4*Math.random());i===eX&&(i=(i+1)%4),eX=i;let o=e.createBufferSource();o.buffer=eN;let l=e.createBiquadFilter();l.type="lowpass",l.frequency.value=Math.max(500,Math.min(1400,r)),l.Q.value=.5;let s=e.createGain();s.gain.setValueAtTime(0,a),s.gain.linearRampToValueAtTime(+t,a+.025),o.connect(l),l.connect(s);let u=s;if("function"==typeof e.createStereoPanner){let t=e.createStereoPanner();t.pan.value=n,s.connect(t),u=t}u.connect(m(e)),o.start(a,2.4*i,2.395),o.onended=()=>{try{u.disconnect()}catch{}}}(r,e,t.tone.frequency.value,t.pan?t.pan.pan.value:0)}else a.linearRampToValueAtTime(0,n+.15);eB=0,t.src.stop(i),t.src.onended=()=>{try{(t.pan??t.gain).disconnect()}catch{}}}catch{}}function ej(){eG=!0,e$(!1)}let eY=[1100,1360,1620],eH=[128,-104,76],eK=[0,0,0],eQ=[0,0,0],eZ=[0,0,0],eJ=[0,0,0],e0=[6,-8,-6.75],e1=["M","O","D","E"],e2=2*Math.PI;function e5(e,t,r,n,a){let i=e2*r,o=Math.max(1,Math.ceil(a/(1/240))),l=a/o;for(let r=0;r<o;r+=1)e.v+=(i*i*(t-e.x)-2*n*i*e.v)*l,e.x+=e.v*l;return e.x}function e3(){if(!window.__MODE_SPLASH_DONE){window.__MODE_SPLASH_DONE=!0;try{sessionStorage.setItem("mode-splash-done","1")}catch{}window.dispatchEvent(new Event("mode-splash-done"))}}function e4(e,t,r){return Math.max(t,Math.min(r,e))}function e6(e){let t=e4(e,0,1);return t*t*(3-2*t)}function e9(e,t=2){return Math.pow(e4(e,0,1),t)}function e8(e,t){return t>eY[e]?0:e7(e,t)-e7(e,eY[e])*Math.min(1,Math.max(0,t)/eY[e])}function e7(e,t){let r,n=eY[e],a=eH[e],i=eK[e],o=n-280;return r=0+Math.min(Math.max(t,0),Math.max(0,o))/1e3*a,t>o&&(r+=(a+i)/2*((Math.min(t,n)-o)/1e3)),t>n&&(r+=(t-n)/1e3*i),r}function te(e){try{navigator.vibrate?.(e)}catch{}}function tt(e){try{V(e)}catch{}}let tr=[{cx:306,cy:348,r:252,a0:179.714,a1:322.705,nodes:[[427.1,125.15,1],[505.95,195.71,1],[165.88,139.03,0]]},{cx:306,cy:348,r:198,a0:354.775,a1:64.774,nodes:[[469.9,455.79,1],[501.48,343.15,0]]},{cx:306,cy:348,r:225,a0:85.333,a1:163.291,nodes:[[92.46,412.1,1],[324.47,565.98,0],[324.48,574.42,0]]}],tn=tr.map(e=>e.r-4.5);function ta({radius:e}){let r=tr[97===e?0:91===e?1:2],n=(r.a1-r.a0+360)%360,a=(e,t)=>{let n=e*Math.PI/180;return[r.cx+Math.cos(n)*t,r.cy+Math.sin(n)*t]},i=(e,t,r)=>{let[n,i]=a(e,r),[o,l]=a(t,r);return`M${n.toFixed(2)} ${i.toFixed(2)} A${r} ${r} 0 ${+(t-e>180)} 1 ${o.toFixed(2)} ${l.toFixed(2)}`},o=r.a0,l=r.a0+n,s=r.r-9,u=[];for(let[e,n]of(u.push((0,t.jsx)("path",{d:i(o,l,r.r),fill:"none",stroke:"rgba(236,208,150,0.95)",strokeWidth:1.3,strokeLinecap:"round"},"solid")),u.push((0,t.jsx)("path",{d:i(o+2.2,l-2.2,s),fill:"none",stroke:"rgba(232,204,146,0.62)",strokeWidth:.9,strokeDasharray:"0.9 2.6",strokeLinecap:"round"},"dots")),[[o,1],[l,-1]])){let[i,o]=a(e,r.r),[l,c]=a(e,s-1.5),[f,h]=a(e+3.2*n,s-1.5);u.push((0,t.jsx)("path",{d:`M${i.toFixed(2)} ${o.toFixed(2)} L${l.toFixed(2)} ${c.toFixed(2)} L${f.toFixed(2)} ${h.toFixed(2)}`,fill:"none",stroke:"rgba(232,204,146,0.85)",strokeWidth:.9},`b${e}`))}for(let e of[.22,.5,.76]){let i=o+n*e,[l,c]=a(i,r.r+.5),[f,h]=a(i,s+.5);u.push((0,t.jsx)("line",{x1:l,y1:c,x2:f,y2:h,stroke:"rgba(232,204,146,0.7)",strokeWidth:.8},`t${e}`))}return r.nodes.forEach(([e,r,n],a)=>{u.push((0,t.jsx)("circle",{cx:e,cy:r,r:n?13:6,fill:"url(#nodeGlow)",opacity:n?1:.7},`ng${a}`),(0,t.jsx)("circle",{cx:e,cy:r,r:n?3.2:1.9,fill:"rgba(255,246,220,1)"},`nc${a}`))}),(0,t.jsxs)("svg",{className:"ring-svg",viewBox:"40.7 82.7 530.6 530.6","aria-hidden":!0,children:[(0,t.jsx)("defs",{children:(0,t.jsxs)("radialGradient",{id:"nodeGlow",children:[(0,t.jsx)("stop",{offset:"0",stopColor:"rgba(255,236,180,0.95)"}),(0,t.jsx)("stop",{offset:"0.35",stopColor:"rgba(255,214,130,0.45)"}),(0,t.jsx)("stop",{offset:"1",stopColor:"rgba(255,200,110,0)"})]})}),u]})}e.s(["SplashScreen",0,function({onDone:e,onHandoff:n,lab:a=!1,release:i=!0}){let o=(0,r.useRef)(null),s=(0,r.useRef)(null),u=(0,r.useRef)(null),c=(0,r.useRef)(null),f=(0,r.useRef)(null),h=(0,r.useRef)(null),d=(0,r.useRef)([null,null,null]),g=(0,r.useRef)([null,null,null]),x=(0,r.useRef)([null,null,null]),v=(0,r.useRef)(null),y=(0,r.useRef)(null),T=(0,r.useRef)(null),E=(0,r.useRef)(null),w=(0,r.useRef)(null),R=(0,r.useRef)(null),P=(0,r.useRef)([0,1,2].map(e=>({axis:eZ[e],tilt:eQ[e]}))),M=(0,r.useRef)(null),A=(0,r.useRef)(null),U=(0,r.useRef)([null,null,null,null]),_=(0,r.useRef)(null),k=(0,r.useRef)(null),F=(0,r.useRef)(null),D=(0,r.useRef)(null),N=(0,r.useRef)(null),G=(0,r.useRef)(i),q=(0,r.useRef)(e),V=(0,r.useRef)(n);return G.current=i,q.current=e,V.current=n,(0,r.useEffect)(()=>{let e=o.current,t=u.current;if(!e||!t)return;let r=window.matchMedia("(prefers-reduced-motion: reduce)").matches;r&&(e.dataset.reduced="1");let n=function(e){let t=e.getContext("webgl2",{alpha:!1,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"});if(!t)return el(e);let r=Y(t,H,Z),n=Y(t,H,en),a=Y(t,H,ea);if(!r||!n||!a)return el(e);let i=Y(t,H,Q),o=Y(t,J,ee),l=Y(t,et,er),s=Y(t,H,ei),u=!!(i&&o&&l),c=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,c),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW);let f=t.createVertexArray();t.bindVertexArray(f),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let h=t.createVertexArray();t.bindVertexArray(h);let d=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,d),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let m=function(){let e=400,t=()=>(e=1664525*e+0x3c6ef35f>>>0)/0x100000000,r=[[235,240,255],[215,200,255],[200,240,240],[255,232,195]],n=()=>{let e=t();return r[e<.5?0:e<.72?1:e<.92?2:3]},a=new Float32Array(10080);for(let e=0;e<420;e+=1){let r=(2*t()-1)*310,i=(2*t()-1)*520,o=t(),l=.42+.33*t(),s=.12>t()?.7+.3*t():.22+.33*t(),u=n();for(let t=0;t<3;t+=1){let n=(3*e+t)*8;a.set([r,i,(o+t/3)%1,l,u[0]/255,u[1]/255,u[2]/255,s],n)}}e=600;let i=[];for(let e=0;e<7;e+=1){let r=(2*t()-1)*370,n=(2*t()-1)*580,a=t(),o=t();for(let t=0;t<3;t+=1)i.push({x:r,y:n,ph:(a+t/3)%1,cell:e%6,tint:o})}return{stars:a,dust:i}}(),p=t.createVertexArray();t.bindVertexArray(p);let g=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,g),t.bufferData(t.ARRAY_BUFFER,m.stars,t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,4,t.FLOAT,!1,32,0),t.enableVertexAttribArray(1),t.vertexAttribPointer(1,4,t.FLOAT,!1,32,16);let x=m.stars.length/8;t.bindVertexArray(f);let v=()=>{let e=t.createTexture();return t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([5,4,10,255])),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.MIRRORED_REPEAT),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.MIRRORED_REPEAT),e},y=v(),T=v(),E=0,w=-1,R=(e,r,n)=>!!r&&(t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,r),n&&(t.generateMipmap(t.TEXTURE_2D),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR_MIPMAP_LINEAR)),!0),b=(e,t)=>$(t).then(t=>{R(e,t,!0)&&(E+=1)}),P=v(),M=0,A=v(),U=0,L=t.createTexture();t.bindTexture(t.TEXTURE_2D,L),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,256,256,0,t.RGBA,t.UNSIGNED_BYTE,u?function(){let e=7,t=()=>(e=1664525*e+0x3c6ef35f>>>0)/0x100000000,r=(e,r,n)=>Array.from({length:e},()=>{let e=0,a=0;for(;Math.hypot(e,a)<r||Math.hypot(e,a)>n;)e=Math.round((2*t()-1)*n),a=Math.round((2*t()-1)*n);return{kx:e,ky:a,ph:t()*Math.PI*2,a:.6+.8*t()}}),n=r(24,2,4.5),a=r(24,2,5),i=r(24,2,5),o=[new Float32Array(65536),new Float32Array(65536),new Float32Array(65536),new Float32Array(65536)];for(let e=0;e<256;e+=1)for(let t=0;t<256;t+=1){let r=t/256*Math.PI*2,l=e/256*Math.PI*2,s=256*e+t,u=0,c=0,f=0,h=0;for(let e of n){let t=-e.a*Math.sin(e.kx*r+e.ky*l+e.ph);u+=t*e.kx,c+=t*e.ky}for(let e of a)f+=e.a*Math.cos(e.kx*r+e.ky*l+e.ph);for(let e of i)h+=e.a*Math.cos(e.kx*r+e.ky*l+e.ph);o[0][s]=c,o[1][s]=-u,o[2][s]=f,o[3][s]=h}let l=Array.from(o[0],(e,t)=>Math.hypot(e,o[1][t])).sort((e,t)=>e-t),s=l[Math.floor(.95*l.length)]||1,u=e=>Math.sqrt(e.reduce((e,t)=>e+t*t,0)/e.length)||1,c=[1/s,1/s,1/u(o[2]),1/u(o[3])],f=new Uint8Array(262144);for(let e=0;e<65536;e+=1)for(let t=0;t<4;t+=1)f[4*e+t]=Math.max(0,Math.min(255,Math.round((.5+o[t][e]*c[t]/6)*255)));return f}():new Uint8Array(262144).fill(128)),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.REPEAT),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.REPEAT);let S=v(),_=0,k=Promise.all([b(y,"/splash-nebula.jpg"),b(T,"/splash-stars.jpg"),$("/splash-sphere.png").then(e=>{e&&(t.bindTexture(t.TEXTURE_2D,A),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),R(A,e,!1),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),U=1)}),$("/splash-nebula-lens.jpg").then(e=>{R(P,e,!0)&&(M=1)}),u?$("/splash-dust.png").then(e=>{R(S,e,!1)&&(t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),_=1)}):Promise.resolve()]).then(()=>void 0),F=()=>({tex:t.createTexture(),fbo:t.createFramebuffer(),w:0,h:0}),D=(e,r,n)=>{(e.w!==r||e.h!==n)&&(e.w=r,e.h=n,t.bindTexture(t.TEXTURE_2D,e.tex),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,r,n,0,t.RGBA,t.UNSIGNED_BYTE,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.bindFramebuffer(t.FRAMEBUFFER,e.fbo),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,e.tex,0),t.bindFramebuffer(t.FRAMEBUFFER,null))},N=F(),C=v();t.bindTexture(t.TEXTURE_2D,C),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));let X=F(),B=F(),O=F(),I=v();t.bindTexture(t.TEXTURE_2D,I),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));let z=-1,W=0,G=0,q={neb:t.getUniformLocation(r,"uNeb"),stars:t.getUniformLocation(r,"uStars"),res:t.getUniformLocation(r,"uRes"),texA:t.getUniformLocation(r,"uTexAspect"),time:t.getUniformLocation(r,"uTime"),intro:t.getUniformLocation(r,"uIntro"),ready:t.getUniformLocation(r,"uReady"),par:t.getUniformLocation(r,"uParallax"),nebC:t.getUniformLocation(r,"uNebC"),clean:t.getUniformLocation(r,"uClean"),pTex:t.getUniformLocation(n,"uTex"),pRes:t.getUniformLocation(n,"uRes"),pRip:t.getUniformLocation(n,"uRip[0]"),pSh:t.getUniformLocation(n,"uShard"),pShOn:t.getUniformLocation(n,"uShardOn"),pLens:t.getUniformLocation(n,"uLensP"),lTex:t.getUniformLocation(a,"uTex"),lRes:t.getUniformLocation(a,"uRes"),lLens:t.getUniformLocation(a,"uLens"),lOn:t.getUniformLocation(a,"uLensOn"),lTime:t.getUniformLocation(a,"uTime"),lPulse:t.getUniformLocation(a,"uPulse"),lArc:t.getUniformLocation(a,"uArc"),lSph:t.getUniformLocation(a,"uSph"),lNeb:t.getUniformLocation(a,"uNebS"),lStar:t.getUniformLocation(a,"uStarS"),lSh:t.getUniformLocation(a,"uShard"),lShOn:t.getUniformLocation(a,"uShardOn"),lSphOn:t.getUniformLocation(a,"uSphOn"),lSuck:t.getUniformLocation(a,"uSuck"),lLE:t.getUniformLocation(a,"uLE"),lLES:t.getUniformLocation(a,"uLES"),lNebC:t.getUniformLocation(a,"uNebCS"),lClean:t.getUniformLocation(a,"uCleanS"),lPoke:t.getUniformLocation(a,"uPoke"),lPokeOn:t.getUniformLocation(a,"uPokeOn"),lNW:t.getUniformLocation(a,"uNW"),nw:t.getUniformLocation(r,"uNW"),cNebL:t.getUniformLocation(r,"uNebL"),cNz:t.getUniformLocation(r,"uNz"),cGx:t.getUniformLocation(r,"uGx"),cVP:t.getUniformLocation(r,"uVP")},V=i?{neb:t.getUniformLocation(i,"uNeb"),nz:t.getUniformLocation(i,"uNz"),res:t.getUniformLocation(i,"uRes"),texA:t.getUniformLocation(i,"uTexAspect"),time:t.getUniformLocation(i,"uTime"),par:t.getUniformLocation(i,"uParallax"),nw:t.getUniformLocation(i,"uNW"),vp:t.getUniformLocation(i,"uVP")}:null,j=o?{res:t.getUniformLocation(o,"uRes"),q:t.getUniformLocation(o,"uQ"),cell:t.getUniformLocation(o,"uCell"),dust:t.getUniformLocation(o,"uDust"),f:t.getUniformLocation(o,"uF"),tint:t.getUniformLocation(o,"uTint")}:null,K=l?{res:t.getUniformLocation(l,"uRes"),vp:t.getUniformLocation(l,"uVP"),time:t.getUniformLocation(l,"uTime"),fade:t.getUniformLocation(l,"uFade")}:null,es=s?{tex:t.getUniformLocation(s,"uTex"),fg:t.getUniformLocation(s,"uFg"),fgOn:t.getUniformLocation(s,"uFgOn"),res:t.getUniformLocation(s,"uRes"),c:t.getUniformLocation(s,"uC"),sg:t.getUniformLocation(s,"uSG"),gal:t.getUniformLocation(s,"uGal"),fgw:t.getUniformLocation(s,"uFgW"),blk:t.getUniformLocation(s,"uBlk"),time:t.getUniformLocation(s,"uTime")}:null,eu=[],ec=!1,ef={x:0,y:0,t:-9},eh=new Float32Array(30),ed=null,em=()=>{let t=Math.min(2,window.devicePixelRatio||1),r=Math.max(1,Math.floor(e.clientWidth*t)),n=Math.max(1,Math.floor(e.clientHeight*t));(e.width!==r||e.height!==n)&&(e.width=r,e.height=n)},ep=()=>{t.bindVertexArray(f),t.drawArrays(t.TRIANGLES,0,3)},eg=F();return{webgl:!0,ready:k,warm:()=>{D(eg,8,8),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,y),t.bindFramebuffer(t.FRAMEBUFFER,eg.fbo),t.viewport(0,0,8,8),t.useProgram(a),t.uniform2f(q.lRes,8,8),t.uniform3f(q.lLens,4,4,3),t.uniform3f(q.lSuck,2,.2,.1),t.uniform1f(q.lSphOn,1),t.uniform1f(q.lOn,1),t.uniform4f(q.lLE,.5,1.5,.8,.5),t.uniform1f(q.lLES,.3),t.uniform4f(q.lPoke,.2,.1,.05,.01),t.uniform1f(q.lPokeOn,1),ep(),t.uniform1f(q.lPokeOn,0),t.uniform4f(q.lPoke,0,0,0,0),t.useProgram(n),t.uniform2f(q.pRes,8,8),ep(),i&&V&&(t.useProgram(i),t.uniform2f(V.res,8,8),ep()),s&&es&&(t.useProgram(s),t.uniform2f(es.res,8,8),t.uniform3f(es.c,4,4,3),t.uniform4f(es.sg,1.2,1,.05,.2),t.uniform3f(es.gal,.5,6,.3),t.uniform3f(es.fgw,.4,8,0),t.uniform1f(es.fgOn,1),ep()),l&&K&&(t.useProgram(l),t.uniform2f(K.res,8,8),t.uniform1f(K.fade,0),t.bindVertexArray(p),t.drawArrays(t.POINTS,0,1),t.bindVertexArray(f));let e=new Uint8Array(4);t.readPixels(0,0,1,1,t.RGBA,t.UNSIGNED_BYTE,e),t.bindFramebuffer(t.FRAMEBUFFER,null)},draw:c=>{em();let d=e.width,g=e.height,v=d/g,R=c.time;E>=2&&w<0&&(w=R);let b=w<0?0:Math.min(1,(R-w)/.6);D(N,d,g),D(X,d,g);let k=c.pointerOn>.5,F=c.pointerU,$=1-c.pointerV;for(k&&!ec?(eu.push({x:F,y:$,t0:R}),ef={x:F,y:$,t:R}):k&&R-ef.t>.2&&Math.hypot((F-ef.x)*v,$-ef.y)>.07&&(eu.push({x:F,y:$,t0:R}),ef={x:F,y:$,t:R}),ec=k;eu.length>10||eu.length&&R-eu[0].t0>1.8;)eu.shift();for(let e=0;e<10;e+=1){let t=eu[e];eh[3*e]=t?t.x:0,eh[3*e+1]=t?t.y:0,eh[3*e+2]=t?R-t.t0:-1}ed&&ed.isConnected||(ed=e.parentElement?.querySelector(".sphere")??document.querySelector(".sphere"));let Y=0,H=0,Q=0,Z=0;if(ed){let t=e.getBoundingClientRect(),r=ed.getBoundingClientRect(),n=d/Math.max(1,t.width);Y=(r.left-t.left+r.width/2)*n,H=g-(r.top-t.top+r.height/2)*n,Q=Math.min(r.width,r.height)/2*n;let a=1;for(let t=ed;t&&t!==e.parentElement;t=t.parentElement){let e=parseFloat(t.style.opacity||"1");Number.isNaN(e)||(a*=e)}Z=a}let J=[Y||d/2,H||g/2,1/Math.max(.3,Math.min(1,c.bgScale??1)),.48375*g],ee=M?Math.max(0,Math.min(1,c.clean??0)):0,et=Y||d/2,er=H||g/2,en=u&&E>=2?1:0;if(z<0||d!==W||g!==G||R-z>=.03||R<z||w<0||R-w<.7||c.intro<1){z=R,W=d,G=g;let e=g/960;if(en&&i&&V){let r=Math.max(1,Math.ceil(d/2)),n=Math.max(1,Math.ceil(g/2));D(B,r,n),t.bindFramebuffer(t.FRAMEBUFFER,B.fbo),t.viewport(0,0,r,n),t.useProgram(i),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,y),t.uniform1i(V.neb,0),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,L),t.uniform1i(V.nz,6),t.activeTexture(t.TEXTURE0),t.uniform2f(V.res,d,g),t.uniform2f(V.texA,.5625,1),t.uniform1f(V.time,R),t.uniform2f(V.par,c.parallaxX,c.parallaxY),t.uniform4f(V.nw,J[0],J[1],J[2],J[3]),t.uniform2f(V.vp,et/e,er/e),ep()}t.bindFramebuffer(t.FRAMEBUFFER,N.fbo),t.viewport(0,0,d,g),t.useProgram(r),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,y),t.uniform1i(q.neb,0),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,T),t.uniform1i(q.stars,1),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,L),t.uniform1i(q.cNz,6),t.activeTexture(t.TEXTURE7),t.bindTexture(t.TEXTURE_2D,B.tex),t.uniform1i(q.cNebL,7),t.uniform1f(q.cGx,en),t.uniform2f(q.cVP,et/e,er/e),t.uniform2f(q.res,d,g),t.uniform2f(q.texA,.5625,1),t.uniform1f(q.time,R),t.uniform1f(q.intro,c.intro),t.uniform1f(q.ready,b),t.uniform2f(q.par,c.parallaxX,c.parallaxY),t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,P),t.uniform1i(q.nebC,5),t.activeTexture(t.TEXTURE0),t.uniform1f(q.clean,ee),t.uniform4f(q.nw,J[0],J[1],J[2],J[3]),ep();let n=(c.intro>=.42?1:Math.max(0,c.intro/.42)**2*(3-2*Math.max(0,c.intro/.42)))*b;if(en&&n>.001){if(t.enable(t.BLEND),_&&o&&j)for(let r of(t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.useProgram(o),t.bindVertexArray(h),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i(j.dust,0),t.uniform2f(j.res,d,g),m.dust)){let a=((R/30+r.ph)%1+1)%1,i=eo(a/.35)*(1-eo((a-.75)/.25))*n;if(i<.001)continue;let o=2.6-1.6*a;t.uniform3f(j.q,et+r.x/o*e,er+r.y/o*e,2.6/o*180*.55*e),t.uniform2f(j.cell,r.cell%3/3,.5*Math.floor(r.cell/3)),t.uniform1f(j.f,i),t.uniform3f(j.tint,(165+-75*r.tint)/255,(120+80*r.tint)/255,(245+-35*r.tint)/255),t.drawArrays(t.TRIANGLES,0,6)}l&&K&&(t.blendFunc(t.ONE,t.ONE),t.useProgram(l),t.bindVertexArray(p),t.uniform2f(K.res,d,g),t.uniform2f(K.vp,et,er),t.uniform1f(K.time,R),t.uniform1f(K.fade,n),t.drawArrays(t.POINTS,0,x)),t.disable(t.BLEND),t.bindVertexArray(f)}}t.bindFramebuffer(t.FRAMEBUFFER,X.fbo),t.useProgram(n),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,N.tex),t.uniform1i(q.pTex,0),t.uniform2f(q.pRes,d,g),t.uniform3fv(q.pRip,eh);let ea=0;if(c.shardCanvas&&c.shardCanvas.width>1){t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,C),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);try{t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,c.shardCanvas),ea=1}catch{ea=0}t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),t.activeTexture(t.TEXTURE0)}t.uniform1i(q.pSh,2),t.uniform1f(q.pShOn,ea),t.uniform3f(q.pLens,Y,H,Q);let ei=eu.some(e=>R-e.t0<1.75);ei&&ep();let el=c.sg&&s&&es?c.sg:null;el&&D(O,d,g),t.bindFramebuffer(t.FRAMEBUFFER,el?O.fbo:null),t.viewport(0,0,d,g),t.useProgram(a),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,ei?X.tex:N.tex),t.uniform1i(q.lTex,0),t.uniform2f(q.lRes,d,g),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,A),t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,C),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,y),t.activeTexture(t.TEXTURE4),t.bindTexture(t.TEXTURE_2D,T),t.activeTexture(t.TEXTURE0),t.uniform1i(q.lSph,1),t.uniform1i(q.lSh,2),t.uniform1i(q.lNeb,3),t.uniform1i(q.lStar,4),t.uniform1f(q.lShOn,ea),t.uniform1f(q.lSphOn,U),t.uniform3f(q.lLens,Y,H,Q),t.uniform1f(q.lOn,Z),t.uniform1f(q.lTime,R),t.uniform1f(q.lPulse,c.pulse??0);{let e=c.arc||[0,0,0,.03];t.uniform4f(q.lArc,e[0],e[1],e[2],e[3])}{let e=c.suck||[1,0,0];t.uniform3f(q.lSuck,e[0],e[1],e[2])}t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,P),t.activeTexture(t.TEXTURE0),t.uniform1i(q.lNebC,5),t.uniform1f(q.lClean,ee);{let e=c.lensE||[0,1,1,1,0];t.uniform4f(q.lLE,e[0],e[1],e[2],e[3]),t.uniform1f(q.lLES,e[4])}{let e=c.poke,r=e&&(Math.abs(e[2])>1e-4||Math.abs(e[3])>1e-4)?1:0;t.uniform4f(q.lPoke,e?e[0]:0,e?e[1]:0,e?e[2]:0,e?e[3]:0),t.uniform1f(q.lPokeOn,r)}if(t.uniform4f(q.lNW,J[0],J[1],J[2],J[3]),ep(),el&&s&&es){let e=0;if(el.fgCanvas&&el.fgCanvas.width>1){t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,I),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);try{t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,el.fgCanvas),e=1}catch{e=0}t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1)}t.bindFramebuffer(t.FRAMEBUFFER,null),t.viewport(0,0,d,g),t.useProgram(s),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,O.tex),t.uniform1i(es.tex,0),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,I),t.uniform1i(es.fg,1),t.activeTexture(t.TEXTURE0);let r=Math.max(2,Q);t.uniform1f(es.fgOn,e),t.uniform2f(es.res,d,g),t.uniform3f(es.c,et,er,r),t.uniform4f(es.sg,el.Z,el.rh*r,el.zb,el.dark),t.uniform3f(es.gal,el.gal[0],Math.max(1,el.gal[1]*r),el.gal[2]),t.uniform3f(es.fgw,el.fg[0],Math.max(1,el.fg[1]*r),el.fg[2]),t.uniform1f(es.blk,el.blk),t.uniform1f(es.time,R),ep()}},resize:em,sync(){t.finish()},dispose(){}}}(t),i=[-1,-1,-1],j=-1,K=!1,ec=!1,ed=[0,0,0],ey=null,eE=null,eP=e=>to<eY[e]?0:(i[e]<0&&(i[e]=performance.now()),(performance.now()-i[e])/1e3),eD=[0,0,0],eN=!1,eC=!1,eX=Number(/[?&]slow=(\d+(\.\d+)?)/.exec(location.search)?.[1]||1),eH={x:0,y:0},eK=!1,e1={active:!1};e.dataset.webgl=n.webgl?"1":"0";let e2=!0,e7=0,ta=!!window.__SPLASH_PROOF,ti=0,to=2900*!!r,tl=0,ts=!1,tu=!1,tc=0,tf=!1,th=0,td=0,tm=0,tp=-1,tg=!1,tx=[0,0,0],tv=[0,0,0],ty=[0,0,0],tT=[!1,!1,!1],tE=[0,0,0,0],tw=[0,0,0,0],tR=new Float32Array(24),tb=0,tP=0,tM=0,tA={x:0,y:0,t:0};eG=!1,e$(!1);let tU={down:!1,tx:0,ty:0,px:{x:0,v:0},py:{x:0,v:0},d:{x:0,v:0},w:{x:0,v:0}},tL=[0,0,0,0],tS=(t,r)=>{let n=E.current;if(!n)return null;let a=n.getBoundingClientRect(),i=e.getBoundingClientRect(),o=Math.min(a.width,a.height)/2;if(o<2)return null;let l=(t-(a.left-i.left+a.width/2))/o,s=-(r-(a.top-i.top+a.height/2))/o,u=Math.hypot(l,s);return u>.97&&(l*=.97/u,s*=.97/u),{nx:l,ny:s}},t_=()=>{if(tU.down){tU.down=!1;try{tU.d.x;try{eU()}catch{}}catch{}}},tk=0,tF=0,tD={x:0,y:0},tN=0,tC=0,tX=1,tB=9,tO=[],tI={x:0,y:0,u:.5,v:.5,down:!1,zone:"bg",core:!1,ring:-1,startX:0,startY:0,startSim:0,lastX:0,lastY:0,lastSim:0,moved:0,spun:!1,lastAng:0},tz=()=>{e2&&!tu&&(ts||K)&&G.current&&(tu=!0,a||e3(),q.current())},tW=()=>{if(!ts&&!eN){if(eN=!0,tf=!1,ej(),t_(),ek(),r)return void tG();j=performance.now(),e.dataset.phase="sg";try{O(),ec=!1,I()}catch{}tt("enter"),te([12,40,18]),V.current?.()}},tG=()=>{if(!ts){ts=!0,tf=!1,ej(),t_(),ek(),e.dataset.phase="portal",tp=to;try{I(),r&&O()}catch{}tt("enter"),r&&te([12,40,18]),V.current?.()}},tq=(t,r)=>{let n=e.getBoundingClientRect();return{x:t-n.left,y:r-n.top,u:n.width?(t-n.left)/n.width:.5,v:n.height?(r-n.top)/n.height:.5}},tV=(t,r)=>{let n=h.current;if(!n)return{zone:"bg",ring:-1,cx:0,cy:0,dist:0};let a=n.getBoundingClientRect(),i=e.getBoundingClientRect(),o=a.left-i.left+a.width/2,l=a.top-i.top+a.height/2,s=a.width/2,u=Math.hypot(t-o,r-l);if(u<.62*s)return{zone:"sphere",ring:-1,cx:o,cy:l,dist:u,core:u<.6258*s*.45};let c=[s*(tn[0]/265.3),s*(tn[1]/265.3),s*(tn[2]/265.3)],f=-1,d=22;return(c.forEach((e,n)=>{let a=P.current[n],i=-a.axis*Math.PI/180,s=Math.abs(Math.hypot((t-o)*Math.cos(i)-(r-l)*Math.sin(i),((t-o)*Math.sin(i)+(r-l)*Math.cos(i))/Math.max(.25,Math.cos(a.tilt*Math.PI/180)))-e);s<d&&(f=n,d=s)}),f>=0&&d<14)?{zone:"ring",ring:f,cx:o,cy:l,dist:u}:{zone:"bg",ring:-1,cx:o,cy:l,dist:u}},t$=(e,t)=>{let r=D.current;if(!r)return;let n=document.createElement("i");n.className="splash-ripple",n.style.left=`${e}px`,n.style.top=`${t}px`,r.appendChild(n),tO.push({el:n,born:to})},tj=e=>{(null!=e.gamma||null!=e.beta)&&(eK=!0,tD.x=e4((e.gamma??0)/28,-1,1),tD.y=e4(((e.beta??0)-40)/36,-1,1))},tY=t=>{if(e1.active=!0,ts||j>0)return;t.preventDefault?.();try{S(!0,to/1e3)}catch{}e.dataset.cue=b();let n=tq(t.clientX,t.clientY),a=tV(n.x,n.y);if(tI.down=!0,tI.x=n.x,tI.y=n.y,tI.u=n.u,tI.v=n.v,tI.zone=a.zone,tI.ring=a.ring,tI.startX=n.x,tI.startY=n.y,tI.startSim=to,tI.lastX=n.x,tI.lastY=n.y,tI.lastSim=to,tI.moved=0,tI.spun=!1,tP=1,tM=0,tA.x=n.x,tA.y=n.y,tA.t=performance.now(),tb=1,tI.core="sphere"===a.zone&&"core"in a&&!!a.core,"sphere"===a.zone&&!r){let e=tS(n.x,n.y);if(e){tU.down||(tU.px.x=e.nx,tU.py.x=e.ny,tU.px.v=0,tU.py.v=0),tU.tx=e.nx,tU.ty=e.ny,tU.down=!0;try{!function(e,t=!1){try{if(!l().sound)return;let r=W();if(!r||("suspended"===r.state&&r.resume().catch(()=>void 0),!function(e,t){if(!eT)return eM(e);if(eR&&(clearTimeout(eR),eR=null),ew){let t=ew;ew=null,t.soft.gain.setTargetAtTime(0,e.currentTime,.05),t.dense.gain.setTargetAtTime(0,e.currentTime,.05),eA(t,e.currentTime+.3)}let r=e.createGain(),n=e.createGain();r.gain.value=0,n.gain.value=0;let a=e.createBiquadFilter();a.type="lowpass",a.frequency.value=900,a.Q.value=.7;let i=e.createGain();i.gain.value=1,r.connect(a),n.connect(a),a.connect(i);let o=i;if("function"==typeof e.createStereoPanner){let r=e.createStereoPanner();r.pan.value=.25*Math.max(-1,Math.min(1,(t-.5)*2)),i.connect(r),o=r}o.connect(m(e));let l=[r,n].map((t,r)=>{let n=e.createBufferSource();return n.buffer=eT[r],n.loop=!0,n.connect(t),n}),s=Math.random()*eT[0].duration,u=e.currentTime+.005;for(let e of l)e.start(u,s);ew={srcs:l,soft:r,dense:n,duck:i,filter:a,out:o},eb.has=!1,eb.dist=0,eb.v=0,eb.t=performance.now()}(r,e),t))return;if(!function(e){if(!ew)return;let t=ew.duck.gain,r=e.currentTime;t.cancelScheduledValues(r),t.setValueAtTime(t.value,r),t.linearRampToValueAtTime(.63,r+.02),t.setValueAtTime(.63,r+.4),t.linearRampToValueAtTime(1,r+.55)}(r),!ev)return void eS();"suspended"===r.state&&r.resume().catch(()=>void 0);for(let e=eL.length-1;e>=0;e-=1)eL[e].ended&&eL.splice(e,1);for(;eL.length>=3;){let e=eL.shift();e&&e_(e,r,.08)}let n=r.createBufferSource();n.buffer=ev;let a=r.createGain();a.gain.value=1.12,n.connect(a);let i=a;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner();t.pan.value=.25*Math.max(-1,Math.min(1,(e-.5)*2)),a.connect(t),i=t}i.connect(m(r));let o={src:n,gain:a,ended:!1};n.onended=()=>{o.ended=!0;let e=eL.indexOf(o);e>=0&&eL.splice(e,1);try{i.disconnect()}catch{}},eL.push(o),n.start(),p(.5)}catch{}}(n.u,tI.core)}catch{}}}if("sphere"===a.zone&&tI.core){if(tf=!0,th=performance.now(),td=0,tm=to+320,ex(),!r&&!eN)try{X(0),ec=!0}catch{}}else"ring"===a.zone?(tf=!1,tI.lastAng=Math.atan2(n.y-a.cy,n.x-a.cx),ty[a.ring]=Math.floor((e8(a.ring,to)+tx[a.ring])/12)):"sphere"===a.zone?(tf=!1,ex()):(tf=!1,t$(n.x,n.y),function(e=.5,t=1){ex();try{if(!l().sound)return;let r=W();if(!r)return;if("running"!==r.state&&r.resume().catch(()=>void 0),!eu)return void eg();let n=r.currentTime;if(ef>=0&&n-ef<.045)return;for(ef=n;em.length&&n-em[0]>.5;)em.shift();em.push(n);let a=em.length-1,i=Math.floor(4*Math.random());i===eh&&(i=(i+1+Math.floor(3*Math.random()))%4),eh=i;for(let e=ep.length-1;e>=0;e-=1)ep[e].end<=n&&ep.splice(e,1);if(ep.length>=4){let e=ep.shift();if(e){e.gain.gain.cancelScheduledValues(n),e.gain.gain.setTargetAtTime(0,n,.02);try{e.src.stop(n+.1)}catch{}}}let o=1.4*Math.max(.2,Math.min(1,t))/(1+.45*a)*(.85+.15*Math.random()),s=r.createBufferSource();s.buffer=eu;let u=r.createGain();u.gain.setValueAtTime(o,n);let c=u;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner();t.pan.value=Math.max(-.35,Math.min(.35,(e-.5)*.7)),u.connect(t),c=t}s.connect(u),c.connect(m(r)),s.start(n,1.6*i,1.6-.005),ep.push({src:s,gain:u,end:n+1.6}),p(.45),s.onended=()=>{try{c.disconnect()}catch{}}}catch{}}(n.u,1));try{e.setPointerCapture?.(t.pointerId)}catch{}},tH=t=>{var r,n,a,i;let o=tq(t.clientX,t.clientY),l=o.x-tI.x,s=o.y-tI.y,u=Math.max(8,to-tI.lastSim);tI.x=o.x,tI.y=o.y,tI.u=o.u,tI.v=o.v,tP=1;let c=Math.hypot(l,s)/u;if(c>.35){for(let e=21;e>=3;e-=1)tR[e]=tR[e-3];tR[0]=o.u,tR[1]=o.v,tR[2]=e4(.9*c,0,1)}if(tb=Math.max(tb,e4(c,0,1)),r=o.x,n=o.y,U.current.forEach((t,a)=>{if(!t)return;let i=t.getBoundingClientRect(),o=e.getBoundingClientRect(),l=Math.hypot(r-(i.left-o.left+i.width/2),n-(i.top-o.top+i.height/2));tw[a]=e4(1-l/72,0,1)}),tI.down&&!ts){if(j<0&&!eN){let e=performance.now(),t=Math.hypot(o.x-tA.x,o.y-tA.y)/Math.max(4,e-tA.t);tM=.5*tM+.5*t,tA.x=o.x,tA.y=o.y,tA.t=e}if(tU.down){let e=tS(o.x,o.y);e&&(tU.tx=e.nx,tU.ty=e.ny);try{a=o.x,i=o.y,ew&&(eb.has&&(eb.dist+=Math.hypot(a-eb.x,i-eb.y)),eb.x=a,eb.y=i,eb.has=!0)}catch{}}if(tI.moved=Math.max(tI.moved,Math.hypot(o.x-tI.startX,o.y-tI.startY)),tI.moved>16&&(tf=!1),"ring"===tI.zone&&tI.ring>=0){let e=tV(o.x,o.y),t=Math.atan2(o.y-e.cy,o.x-e.cx),r=t-tI.lastAng;r>Math.PI&&(r-=2*Math.PI),r<-Math.PI&&(r+=2*Math.PI),tI.lastAng=t;let n=180*r/Math.PI;tx[tI.ring]+=n,tv[tI.ring]=n/u*1e3,Math.abs(tx[tI.ring])>8&&(tI.spun=!0);let a=Math.floor((e8(tI.ring,to)+tx[tI.ring])/12);a!==ty[tI.ring]&&(ty[tI.ring]=a,te(7))}tI.lastX=o.x,tI.lastY=o.y,tI.lastSim=to}},tK=e=>{if(!tI.down)return;let t=tq(e.clientX,e.clientY),r=t.x-tI.startX,n=tI.startY-t.y,a=to-tI.startSim;(tI.down=!1,tf=!1,tM=0,t_(),e$(!0),n>74&&90>Math.abs(r)&&a<700&&!tI.spun)?tW():tI.moved<16&&a<340&&!ts&&("sphere"!==tI.zone&&t$(t.x,t.y),te(8))},tQ=t=>{let a;if(to+=t,ts&&(tl=e4(tl+t/(r?420:820*("number"==typeof eX?eX:1)),0,1)),!r)for(let e=0;e<3;e+=1)tI.down&&"ring"===tI.zone&&tI.ring===e||(tx[e]+=tv[e]*t/1e3,tv[e]*=Math.pow(.985,t/16)),!tT[e]&&to>=eY[e]&&to-t<eY[e]&&(tT[e]=!0,tt("lock"),te(12));!tg&&to>=2400&&(tg=!0,tp=to),tf&&!ts&&!eN&&"sphere"===tI.zone&&tI.core?((tc=e4((performance.now()-th)/1e3,0,1))>=.33&&td<.33&&te(10),tc>=.66&&td<.66&&te(16),td=tc,tc>=1&&tW()):ts||(tc=Math.max(0,tc-t/160));{let e=t/1e3;if(e>0&&(tU.down||Math.abs(tU.d.x)>1e-5||Math.abs(tU.d.v)>1e-4||Math.abs(tU.w.x)>1e-5||Math.abs(tU.w.v)>1e-4)){if(e5(tU.px,tU.tx,7,.85,e),e5(tU.py,tU.ty,7,.85,e),e5(tU.d,.11*!!tU.down,tU.down?2.5:1.7,tU.down?.62:.2,e),e5(tU.w,tU.down?.03*tU.d.x/.11:0,2.1,.14,e),tU.down)try{!function(e,t,r){try{let e=ew;if(!e)return;let t=W();if(!t)return;let r=performance.now(),n=Math.max(1,r-eb.t)/1e3;eb.t=r;let a=eb.dist/n;eb.dist=0,eb.v+=(a-eb.v)*(1-Math.exp(-n/.08));let i=Math.max(0,Math.min(1,(eb.v-20)/880)),o=Math.pow(i,.7),l=o*Math.cos(i*Math.PI/2),s=o*Math.sin(i*Math.PI/2),u=t.currentTime;e.soft.gain.setTargetAtTime(l,u,l>e.soft.gain.value?.04:.25),e.dense.gain.setTargetAtTime(s,u,s>e.dense.gain.value?.04:.25),e.filter.frequency.setTargetAtTime(900+2600*i,u,.06)}catch{}}(tU.d.x,Math.hypot(tU.px.v,tU.py.v),tI.u)}catch{}}else tU.d.x=0,tU.d.v=0,tU.w.x=0,tU.w.v=0;tL[0]=tU.px.x,tL[1]=tU.py.x,tL[2]=tU.d.x,tL[3]=tU.w.x}if(tI.down&&!ts&&!eN&&j<0){let e=performance.now()-tA.t;!function(e,t=.5){if(!eG&&eq())try{let r=W();if(!r)return;if(!eF)return void eV();let n=Math.max(0,Math.min(1,(e-.02)/.9)),a=n<=0?0:Math.pow(n,.6);if(!eI&&(a<=0||("running"!==r.state&&r.resume().catch(()=>void 0),!(eI=function(e,t){if(!eF)return null;let r=e.createBufferSource();r.buffer=eF,r.loop=!0;let n=e.createBiquadFilter();n.type="lowpass",n.frequency.value=500,n.Q.value=.5;let a=e.createGain();a.gain.value=0,r.connect(n),n.connect(a);let i=null;return"function"==typeof e.createStereoPanner?((i=e.createStereoPanner()).pan.value=Math.max(-.3,Math.min(.3,(t-.5)*.6)),a.connect(i),i.connect(m(e))):a.connect(m(e)),r.start(e.currentTime,Math.random()*eF.duration),{src:r,tone:n,gain:a,pan:i}}(r,t)))))return;let i=r.currentTime;if(eB=Math.max(a,eB*Math.exp(-Math.max(0,i-eO)/.3)),eO=i,i-eW<.012&&.02>Math.abs(a-ez))return;eW=i,ez=a,eI.gain.gain.setTargetAtTime(+a,i,a>0?.045:.06),eI.tone.frequency.setTargetAtTime(380+1e3*n,i,.06),eI.pan&&eI.pan.pan.setTargetAtTime(Math.max(-.3,Math.min(.3,(t-.5)*.6)),i,.08)}catch{}}(tU.down?0:e<50?tM:tM*Math.exp(-(e-50)/45),tI.u)}for(let e=2;e<24;e+=3)tR[e]*=Math.pow(.9,t/16);tb*=Math.pow(.9,t/16),tI.down||(tP*=Math.pow(.96,t/16));for(let e=0;e<4;e+=1){let r=1-Math.pow(.001,t/16);tE[e]+=(tw[e]-tE[e])*r,tP<.04&&(tw[e]*=Math.pow(.9,t/16))}let i=r?1:e4(to/1100,0,1),o=performance.now()/1e3;e4((tI.u-.5)*2,-1,1),e4((tI.v-.5)*2,-1,1);let l=eK?tD.x:0,p=eK?tD.y:0;if(eH.x+=(e4(l,-.8,.8)-eH.x)*Math.min(1,t/220),eH.y+=(e4(p,-.8,.8)-eH.y)*Math.min(1,t/220),tk+=(.6*eH.x-tk)*Math.min(1,t/80),tF+=(.6*eH.y-tF)*Math.min(1,t/80),!eC&&to>40){eC=!0;try{L(),eg(),eV(),C(),eS(),n.warm?.()}catch{}}let b=.3*Math.pow(Math.sin(Math.PI*Math.min(1,0)),1.2),S=e6(e4(-.7/.27,0,1));if(ec&&!tf&&!eN){ec=!1;try{B()}catch{}}let D=j>0?(performance.now()-j)/1e3/eX:-1,X=D>=0,O=X?e6((D-2.12)/.8799999999999999):0;if(X&&D>=3&&!K&&(K=!0),(X||!r&&!ts&&tc>.002)&&(a=function(e,t){let r,n=(r=e4(e,0,1))<.5?4*r*r*r:1-Math.pow(-2*r+2,3)/2;if(t<0){let e=[.08*Math.pow(n,1.3),.65,.04*n*n];return{Z:1+.012*n,rh:.06*Math.pow(n,1.4),zb:0,dark:.12*n,gal:e,fg:[...e],blk:0}}let a=e9(t/1.6,2),i=1.04*Math.exp(Math.log(3)*a),o=.2+.72*e6(t/.8),l=(.65+1.9*e6(t/1))*i;return{Z:i,zb:.1*e6(t/.5)*(1-.3*a),rh:(.06+.37*e9(t/1.5,1.6))*i+1.6*e9((t-.9)/.7,2.4),dark:.12+.4*a,gal:[o,l,.1+.5*e6(t/1)],fg:[.2+.42*e6(t/.8),1.45*l,0],blk:e6((t-1.5)/.1200000000000001)}}(X?1:tc,X?D:-1),X&&D<1.62+.1&&(a.fgCanvas=function(){try{let e=u.current;if(!e||e.width<2)return null;ey||(ey=document.createElement("canvas"),eE=null),(ey.width!==e.width||ey.height!==e.height)&&(ey.width=e.width,ey.height=e.height,eE=null),eE||(eE=ey.getContext("2d"));let t=eE;if(!t)return null;let r=e.getBoundingClientRect(),n=e.width/Math.max(1,r.width);t.setTransform(1,0,0,1,0,0),t.clearRect(0,0,ey.width,ey.height);for(let e=0;e<3;e+=1){let a=d.current[e];if(!a)continue;let i=parseFloat(a.style.opacity||"1");if(!(i>.001))continue;let o=a.getBoundingClientRect();t.save(),t.globalAlpha=Math.min(1,i),t.translate((o.left-r.left+o.width/2)*n,(o.top-r.top+o.height/2)*n),t.rotate(ed[e]*Math.PI/180),t.scale(o.width*n/530.6,o.height*n/530.6),t.translate(-306,-348),function(e,t){let r=tr[t],n=(r.a1-r.a0+360)%360,a=(e,t)=>{let n=e*Math.PI/180;return[r.cx+Math.cos(n)*t,r.cy+Math.sin(n)*t]},i=(t,n,a)=>{e.beginPath(),e.arc(r.cx,r.cy,a,t*Math.PI/180,n*Math.PI/180,!1)},o=r.a0,l=r.a0+n,s=r.r-9;for(let[t,n]of(e.lineCap="round",e.setLineDash([]),e.strokeStyle="rgba(236,208,150,0.95)",e.lineWidth=1.3,i(o,l,r.r),e.stroke(),e.setLineDash([.9,2.6]),e.strokeStyle="rgba(232,204,146,0.62)",e.lineWidth=.9,i(o+2.2,l-2.2,s),e.stroke(),e.setLineDash([]),e.lineCap="butt",[[o,1],[l,-1]])){let[i,o]=a(t,r.r),[l,u]=a(t,s-1.5),[c,f]=a(t+3.2*n,s-1.5);e.strokeStyle="rgba(232,204,146,0.85)",e.lineWidth=.9,e.beginPath(),e.moveTo(i,o),e.lineTo(l,u),e.lineTo(c,f),e.stroke()}for(let t of[.22,.5,.76]){let i=o+n*t,[l,u]=a(i,r.r+.5),[c,f]=a(i,s+.5);e.strokeStyle="rgba(232,204,146,0.7)",e.lineWidth=.8,e.beginPath(),e.moveTo(l,u),e.lineTo(c,f),e.stroke()}for(let[t,n,a]of r.nodes){let r=a?13:6,i=e.createRadialGradient(t,n,0,t,n,r);i.addColorStop(0,"rgba(255,236,180,0.95)"),i.addColorStop(.35,"rgba(255,214,130,0.45)"),i.addColorStop(1,"rgba(255,200,110,0)"),e.globalAlpha*=a?1:.7,e.fillStyle=i,e.beginPath(),e.arc(t,n,r,0,2*Math.PI),e.fill(),e.globalAlpha/=a?1:.7,e.fillStyle="rgba(255,246,220,1)",e.beginPath(),e.arc(t,n,a?3.2:1.9,0,2*Math.PI),e.fill()}}(t,e),t.restore()}for(let e of(t.textAlign="center",t.textBaseline="alphabetic",U.current)){if(!e)continue;let a=parseFloat(e.style.opacity||"1");if(!(a>.001))continue;let i=e.getBoundingClientRect(),o=getComputedStyle(e),l=parseFloat(o.fontSize)||16;t.font=`${o.fontWeight} ${l*n}px ${o.fontFamily}`;let s=t.measureText(e.textContent||""),u=s.fontBoundingBoxAscent||l*n*.8,c=s.fontBoundingBoxDescent||l*n*.2,f=(i.top-r.top)*n,h=i.height*n;t.globalAlpha=Math.min(1,a),t.fillStyle=o.color||"rgb(226, 206, 166)",t.fillText(e.textContent||"",(i.left-r.left+i.width/2)*n,f+(h-(u+c))/2+u)}return t.globalAlpha=1,ey}catch{return null}}())),X&&O>=.999||n.draw({time:o,intro:r?1:i,pointerU:tI.u,pointerV:tI.v,pointerOn:tI.down&&"sphere"!==tI.zone?1:0,parallaxX:tk,parallaxY:tF,trail:tR,ripple:tb,pulse:0,shardCanvas:null,suck:[1,b,S],clean:0,poke:tL,bgScale:tX,sg:a}),F.current){let e=e6(e4(-.22/.45,0,1));F.current.style.opacity="",F.current.style.scale="",F.current.style.filter=""}h.current&&(h.current.style.visibility=ts&&tl>.2||X?"hidden":"");{let t=e.clientHeight,r=e.clientWidth,n=`${r}x${t}`;if(t&&r&&e.dataset.fh!==n){e.dataset.fh=n;let a=r-60;tC=Math.min(.5625*t*.86,Math.max(120,a/1.04448)),tB=a/(1.02*tC),tX=tC/(.5625*t*.86),e.style.setProperty("--med",`${tC.toFixed(2)}px`)}}if(e.style.setProperty("--px",tk.toFixed(3)),e.style.setProperty("--py",tF.toFixed(3)),h.current&&(h.current.style.transform=`perspective(1100px) rotateX(${(0+1.4*tF).toFixed(2)}deg) rotateY(${(0+1.6*tk).toFixed(2)}deg)`),c.current&&f.current){let e=to<80?0:to<220?(to-80)/140:to<620?1-(to-420)/200:0;c.current.style.opacity=r?"0":String(e4(e,0,1));let t=e6(e4((to-90)/380,0,1))*(to<760?1:e4(1-(to-760)/220,0,1));f.current.style.opacity=r?"0":String(t),f.current.style.width=r?"0px":`${100*t}%`}let I=r?1:1+.024*(.5-.5*Math.cos(performance.now()/1e3*2*Math.PI/16)),z=r&&ts?1+3.1*e6(tl):1,G=1-.75*e6(e4(0,0,1)),q=1-e6(e4(-1.25,0,1));for(let e=0;e<3;e+=1){let t=d.current[e],n=g.current[e],a=x.current[e],i=r?{rx:0,ry:0,scale:1,blur:0,opacity:1}:function(e,t){let r=400+90*e,n=e6((t-r)/(eY[e]-r));return{rx:70*(1-n),ry:26*(e%2==0?1:-1)*(1-n),scale:1.6+-.6000000000000001*n,blur:9*(1-n),opacity:e4((t-r)/180,0,1)}}(e,to),o=8+(2-e)*7;if(t&&(t.style.opacity=String(i.opacity),t.style.visibility="",t.style.filter=i.blur>.35?`blur(${i.blur.toFixed(2)}px)`:"none",t.style.transform=`translate3d(${(tk*o).toFixed(2)}px, ${(tF*o).toFixed(2)}px, 0) perspective(900px) rotateX(${i.rx.toFixed(2)}deg) rotateY(${i.ry.toFixed(2)}deg) scale(${(Math.min(i.scale*I,tB)*(ts?z:1)*1).toFixed(4)})`),n){let t=performance.now()/1e3,a=P.current[e];a.axis=eZ[e]+eJ[e]*t,a.tilt=eQ[e],n.style.transform=`rotateZ(${a.axis.toFixed(3)}deg) rotateX(${a.tilt.toFixed(3)}deg)`;let i=n.firstElementChild;ed[e]=e8(e,r?eY[e]:to)+(r?0:e0[e]*eP(e))+eD[e]+tx[e],i&&(i.style.transform=`rotate(${ed[e].toFixed(3)}deg)`)}if(a){let t=to-eY[e],n=!r&&t>0&&t<160?1-t/160:0,i=tI.down&&tI.ring===e?.85:0;a.style.opacity=String(Math.max(n,i))}}if(v.current){let e=tI.down&&"ring"===tI.zone,t=tV(tI.x,tI.y),r=180*Math.atan2(tI.y-t.cy,tI.x-t.cx)/Math.PI;v.current.style.opacity=e?"1":"0",v.current.style.transform=`rotate(${r.toFixed(2)}deg)`;let n=v.current.firstElementChild;n&&(n.style.transform=`translate(-50%, -50%) translateY(${(-t.dist).toFixed(1)}px)`)}let V=r?1:e6(e4((to-1e3)/900,0,1)),$=(.82+.18000000000000005*V)*(ts?1+.95*tl:1),Y=V*(ts?1-e6(e4((tl-.28)/.62,0,1)):1);if(E.current&&(E.current.style.opacity=String(Y),E.current.style.transform=`rotateX(0.00deg) rotateY(0.00deg) scale(${$.toFixed(4)})`,E.current.classList.toggle("is-press",to<tm)),w.current){let e=r?0:5*Math.sin(.0014*to),t=50+-10*tk+0+(r?0:4*Math.cos(.0011*to)),n=20+-8*tF+0+e;w.current.style.left=`${e4(t,16,84)}%`,w.current.style.top=`${e4(n,8,70)}%`,w.current.style.opacity=String(.35+.65*V)}if(R.current){let e=e4((to-1500)/700,0,1);R.current.style.opacity="0",R.current.style.transform=`translateX(${-170+410*e}%) rotate(16deg)`}if(M.current){let e=!r&&to>980&&to<1700?Math.sin(e4((to-980)/720,0,1)*Math.PI):0;M.current.style.opacity=String(e)}if(A.current){let e=!r&&to>=1580&&to<=2460;A.current.style.opacity=e?"1":"0",A.current.style.left=`${100*e4((to-1600)/800,0,1)}%`}if(U.current.forEach((e,t)=>{if(!e)return;let n=r?{lit:1,hot:0}:function(e,t){if(t<1600)return{lit:0,hot:0};if(t>2500)return{lit:1,hot:0};let r=e4((t-1600)/760,0,1)-(e+.5)/4,n=t>2280?1-e4((t-2280)/220,0,1):1;if(r<-.04)return{lit:0,hot:0};let a=(r<.12?e6(r/.12):Math.max(0,1-(r-.12)/.34))*n;return{lit:e4(r/.06,0,1),hot:a}}(t,to),a=n.hot,i=Math.round(236+19*a),o=Math.round(220+12*a),l=Math.round(186+-10*a);e.style.opacity=String(n.lit),e.style.color=`rgb(${i}, ${o}, ${l})`,e.style.textShadow=a>.04?`0 0 ${6+12*a}px rgba(255, 220, 160, ${a.toFixed(3)})`:"none",e.style.transform=`translate3d(0, ${(-(5*a)).toFixed(2)}px, 0) scale(${(1+.055*a).toFixed(4)})`,e.dataset.heat=a.toFixed(3)}),y.current){let e=tp>=0?to-tp:9999,t=e>=0&&e<520?Math.sin(e4(e/520,0,1)*Math.PI):0,n=r?0:.14*(to>2900);y.current.style.opacity=String(Math.max(n,.8*t)),y.current.style.transform=`translate(-50%, -52%) rotate(${(r?0:.004*to).toFixed(2)}deg)`}if(T.current){let e=tp>=0?to-tp:-1,t=e>=0&&e<640;T.current.style.opacity=t?String(1-e/640):"0",T.current.style.transform=`translate(-50%, -50%) scale(${t?.35+8.15*e6(e/640):.2})`}let H=ts?"portal":X?"sg":eN?"suck":tc>.04?"charge":to<2900?"intro":"idle";if(e.dataset.phase=H,e.dataset.ms=String(Math.round(to)),e.dataset.portal=tl.toFixed(3),_.current){let e="idle"===H&&!eN&&tc<.02&&to>5400,t=.38+.62*(.5+.5*Math.sin(.0032*to));_.current.style.opacity=e?String(t):"0"}if(h.current&&r&&ts&&(h.current.style.opacity=String(1-e6(tl))),s.current&&k.current)if(r&&ts)s.current.style.opacity=String(1-e6(tl)),k.current.style.opacity="0";else if(ts){var Q;let t=e.getBoundingClientRect(),r=.5*Math.hypot(t.width,t.height)+36,n=(Q=.16*t.width)+(r-Q)*e6(tl),a=`radial-gradient(circle at 50% 50%, transparent ${n-10}px, rgba(0,0,0,0.72) ${n}px, #000 ${n+14}px)`;s.current.style.maskImage=a,s.current.style.setProperty("-webkit-mask-image",a),k.current.style.width=`${2*n}px`,k.current.style.height=`${2*n}px`,k.current.style.opacity=String(.95*Math.sin(e4(tl,0,1)*Math.PI))}else s.current.style.maskImage="none",s.current.style.setProperty("-webkit-mask-image","none"),k.current.style.opacity="0";for(let e=tO.length-1;e>=0;e-=1){let t=to-tO[e].born;if(t>480){tO[e].el.remove(),tO.splice(e,1);continue}let r=t/480,n=1-(1-r)*(1-r);tO[e].el.style.opacity=String(Math.pow(1-r,1.7)),tO[e].el.style.transform=`translate(-50%, -50%) scale(${.45+17.55*n})`}if(X&&(s.current&&(s.current.style.opacity=String(1-O),s.current.style.visibility=O>=.999?"hidden":""),N.current)){let t=7/540*(e.clientWidth||390)*(1-e6((D-2.12)/1.08)),r=O>.001&&t>1.2?`blur(${t.toFixed(2)}px)`:"none";N.current.style.backdropFilter=r,N.current.style.setProperty("-webkit-backdrop-filter",r)}ts&&tl>=1&&tz(),K&&tz()},tZ=e=>{if(!e2||ta||document.hidden)return;let t=ti?e4(e-ti,0,100):16.7;ti=e,tQ(t),e7=window.requestAnimationFrame(tZ)},tJ=()=>{e2&&!ta&&(window.cancelAnimationFrame(e7),document.hidden&&e$(!1),document.hidden||(ti=0,e7=window.requestAnimationFrame(tZ)))};e.addEventListener("pointerdown",tY,{passive:!1}),e.addEventListener("pointermove",tH,{passive:!1}),e.addEventListener("pointerup",tK),e.addEventListener("pointercancel",tK),document.addEventListener("visibilitychange",tJ),!window.DeviceOrientationEvent||"requestPermission"in window.DeviceOrientationEvent||window.addEventListener("deviceorientation",tj);let t0={pause(){ta=!0,window.cancelAnimationFrame(e7)},resume(){ta=!1,ti=0,e7=window.requestAnimationFrame(tZ)},seek(e){to=e,tl=0,ts=!1,tc=0,tf=!1,tg=e>=2400,tp=-1,tQ(0)},step(e){tQ(e)},pointer(e,t,r){let n={clientX:t,clientY:r,pointerId:1,preventDefault(){}};"down"===e?tY(n):"move"===e?tH(n):tK(n)},read:()=>({phase:e.dataset.phase??"intro",sim:to,portal:tl,charge:tc,heats:[...tE],rings:[0,1,2].map(e=>e8(e,to)+tx[e]),press:+(to<tm),poke:[...tL],webgl:n.webgl,frameMs:tN,fps:tN>0?1e3/tN:0}),benchmark(){n.resize(),tQ(0);let t=performance.now();for(let e=0;e<40;e+=1)tQ(0),n.sync?.();return tN=(performance.now()-t)/40,e.dataset.frameMs=tN.toFixed(2),e.dataset.fps=tN>0?(1e3/tN).toFixed(1):"0",to=2900*!!r,tl=0,ts=!1,tc=0,tx[0]=tx[1]=tx[2]=0,tv[0]=tv[1]=tv[2]=0,tg=!1,tp=-1,tQ(0),tN}};window.__splash=t0;let t1=()=>{if(e2){n.resize(),tQ(0),tQ(0);try{S(!1,0)}catch{}e.dataset.cue=b(),delete e.dataset.boot,es("splash"),ta||(ti=0,e7=window.requestAnimationFrame(tZ))}};return Promise.race([Promise.all([(()=>{try{let e=U.current[0],t=e?getComputedStyle(e).fontFamily:"";return t&&document.fonts?.load?document.fonts.load(`300 64px ${t}`,"MODE").then(()=>void 0):Promise.resolve()}catch{return Promise.resolve()}})().catch(()=>void 0),(n.ready??Promise.resolve()).catch(()=>void 0)]).then(()=>document.fonts?.ready??Promise.resolve()),new Promise(e=>window.setTimeout(e,3500))]).then(()=>{e2&&(e7=window.requestAnimationFrame(t1))}),()=>{e2=!1,ta=!0,window.cancelAnimationFrame(e7),e.removeEventListener("pointerdown",tY),e.removeEventListener("pointermove",tH),e.removeEventListener("pointerup",tK),e.removeEventListener("pointercancel",tK),document.removeEventListener("visibilitychange",tJ),window.removeEventListener("deviceorientation",tj),window.__splash===t0&&delete window.__splash,n.dispose(),ej(),ek(),z()}},[a]),(0,r.useEffect)(()=>{G.current=i},[i]),(0,t.jsxs)("div",{ref:o,className:"splash-frame","data-splash":"medallion","data-lab":a?"1":"0","data-phase":"intro","data-boot":"pending",onContextMenu:e=>e.preventDefault(),children:[(0,t.jsx)("div",{ref:N,"aria-hidden":!0,style:{position:"absolute",inset:0,pointerEvents:"none"}}),(0,t.jsx)("div",{ref:s,className:"splash-veil",children:(0,t.jsx)("canvas",{ref:u,className:"splash-sky","aria-hidden":!0})}),(0,t.jsx)("div",{ref:c,className:"ignition","aria-hidden":!0}),(0,t.jsx)("div",{ref:f,className:"slit","aria-hidden":!0}),(0,t.jsx)("div",{ref:y,className:"godrays","aria-hidden":!0}),(0,t.jsxs)("div",{ref:h,className:"medallion",children:[[0,1,2].map(e=>(0,t.jsxs)("div",{className:"ring-rig",ref:t=>{d.current[e]=t},children:[(0,t.jsx)("div",{className:"ring-spin",ref:t=>{g.current[e]=t},children:(0,t.jsx)(ta,{radius:0===e?97:1===e?91:94,ticks:0===e,numerals:1===e})}),(0,t.jsx)("i",{className:"ring-flash",ref:t=>{x.current[e]=t},"aria-hidden":!0})]},e)),(0,t.jsx)("div",{ref:v,className:"ring-touch","aria-hidden":!0,children:(0,t.jsx)("i",{})}),(0,t.jsx)("div",{ref:T,className:"shock","aria-hidden":!0}),(0,t.jsxs)("div",{ref:E,className:"sphere",children:[(0,t.jsxs)("div",{className:"sphere-glass",children:[(0,t.jsx)("div",{ref:M,className:"caustic"}),(0,t.jsx)("div",{ref:w,className:"spec"}),(0,t.jsx)("div",{ref:R,className:"sweep"}),(0,t.jsx)("div",{ref:A,className:"scan"})]}),(0,t.jsx)("i",{className:"sphere-rim","aria-hidden":!0}),(0,t.jsx)("div",{ref:F,className:"mode-word","aria-label":"MODE",children:e1.map((e,r)=>(0,t.jsx)("span",{className:"mode-letter",ref:e=>{U.current[r]=e},children:e},e))})]})]}),(0,t.jsx)("div",{ref:k,className:"iris","aria-hidden":!0}),(0,t.jsx)("p",{ref:_,className:"enter-hint",children:"HOLD TO ENTER"}),(0,t.jsx)("div",{ref:D,className:"ripple-layer","aria-hidden":!0})]})},"markSplashDone",0,e3,"splashAlreadyDone",0,function(){if(window.__MODE_SPLASH_DONE)return!0;try{return"1"===sessionStorage.getItem("mode-splash-done")}catch{return!1}}],70023)}]);
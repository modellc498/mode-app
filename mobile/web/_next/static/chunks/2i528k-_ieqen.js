(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,70023,74106,20302,38632,62385,e=>{"use strict";var t=e.i(43476),r=e.i(71645);let n={gold:"#e1b05b",ivory:"#f4efe4",rose:"#e7a0b4",cyan:"#8fd8d2"},a="mode-controls",i={accent:"gold",motion:1,sound:!0,haptics:!0,grid:"regular"},o={tight:.5,regular:1,airy:1.75};function l(){try{let e=localStorage.getItem(a);if(!e)return i;return{...i,...JSON.parse(e)}}catch{return i}}function u(e=l()){if("u"<typeof document)return;let t=document.documentElement;t.dataset.accent=e.accent,t.dataset.grid=e.grid,t.dataset.sound=e.sound?"1":"0",t.dataset.haptics=e.haptics?"1":"0",t.style.setProperty("--accent-gold-base",n[e.accent]),t.style.removeProperty("--accent-gold"),t.style.setProperty("--motion",String(e.motion)),t.style.setProperty("--grid-scale",String(o[e.grid]))}e.s(["ACCENTS",0,n,"CONTROL_DEFAULTS",0,i,"applyControls",0,u,"loadControls",0,l,"saveControls",0,function(e){let t={...l(),...e};return localStorage.setItem(a,JSON.stringify(t)),u(t),window.dispatchEvent(new Event("mode-controls")),t}],74106);let s=`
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
`,c=null,f=null,h=null,m=null;function d(e){if(m&&m.context===e)return m;try{let t=y?.contentWindow,r=(t&&e instanceof(t.AudioContext||Object)?t.AudioWorkletNode:void 0)||("u">typeof AudioWorkletNode?AudioWorkletNode:void 0);m=function(e,t,r){let n=e.createGain();n.gain.value=.5;let a=e.createBiquadFilter();a.type="highpass",a.frequency.value=90,a.Q.value=.5412;let i=e.createBiquadFilter();i.type="highpass",i.frequency.value=90,i.Q.value=1.3066;let o=e.createBiquadFilter();o.type="lowpass",o.frequency.value=7500,o.Q.value=.5;let l=e.createGain();l.gain.value=1.42;let u=function(e){let t=e.createWaveShaper(),r=new Float32Array(4096);for(let e=0;e<4096;e+=1){let t=e/4095*2-1,n=Math.abs(t),a=n<=.9?n:.9+.09999999999999998*Math.tanh((n-.9)/.09999999999999998);r[e]=Math.sign(t)*a}return t.curve=r,t.oversample="4x",t}(e);n.connect(a),a.connect(i),i.connect(o),o.connect(l),l.connect(u),u.connect(t);let c={input:n,makeup:l,limiter:null,ready:Promise.resolve(!1)},f=e.audioWorklet;if(!f||!r)return c;let h="";try{h=URL.createObjectURL(new Blob([s],{type:"text/javascript"}))}catch{return c}return c.ready=f.addModule(h).then(()=>{let n=new r(e,"mode-limiter",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:"explicit",processorOptions:{ceilingDb:-1.5,lookahead:.005,release:.16}});l.disconnect(),l.connect(n),n.connect(t);try{u.disconnect()}catch{}return l.gain.value=1.9952623149688795,c.limiter=n,!0}).catch(()=>!1),c}(e,e.destination,r??null).input}catch{m=e.destination}return m}function p(e,t=.25){try{if(!c||!h)return;let r=h.gain,n=c.currentTime,a=r.value;r.cancelScheduledValues(n),r.setValueAtTime(a,n),r.setTargetAtTime(Math.min(a,e),n,.03),r.setTargetAtTime(1,n+t,.2)}catch{}}function g(e=.45){try{if(!c||!h)return;let t=h.gain,r=c.currentTime;t.cancelScheduledValues(r);let n=Math.min(1,t.value);t.setValueAtTime(n,r),n>.71&&t.linearRampToValueAtTime(.71,r+.035),t.setTargetAtTime(1,r+e,.2)}catch{}}let x=!1,v="idle",y=null;function T(){try{if(!y||!y.isConnected||!y.contentWindow){let e=document.createElement("iframe");e.setAttribute("allow","microphone 'none'; camera 'none'; autoplay *"),e.setAttribute("aria-hidden","true"),e.setAttribute("tabindex","-1"),e.title="",e.style.cssText="position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;visibility:hidden",(document.body||document.documentElement).appendChild(e),y=e}let e=y.contentWindow;return e?.AudioContext||e?.webkitAudioContext||null}catch{return null}}function w(){try{let e=navigator.mediaSession;if(!e)return;e.metadata=null;try{e.playbackState="none"}catch{}for(let t of["play","pause","stop","seekbackward","seekforward","seekto","previoustrack","nexttrack"])try{e.setActionHandler(t,null)}catch{}}catch{}}function E(){let e=window.AudioContext||window.webkitAudioContext;if(!e)return null;if(!c){if(R())try{let e=navigator.audioSession;e&&"play-and-record"!==e.type&&(e.type="playback")}catch{}w();let r=T()||e;try{c=new r({sampleRate:48e3,latencyHint:"interactive"})}catch{try{c=new r}catch{c=new e}}var t=c;let n=!1,a=()=>{if(b(t),!n){n=!0;try{let e=t.createBufferSource();e.buffer=t.createBuffer(1,1,22050),e.connect(t.destination),e.start(0)}catch{}}};for(let e of["touchstart","touchend","pointerdown","pointerup","click","keydown"])window.addEventListener(e,a,{capture:!0,passive:!0});document.addEventListener("visibilitychange",()=>{"visible"===document.visibilityState&&b(t)})}return c}function b(e){"running"!==e.state&&e.resume().catch(()=>void 0)}function R(){try{let e=window;return!!(e.__MODE_NATIVE__||e.ReactNativeWebView||e.Capacitor)}catch{return!1}}function A(){return v}let M=null,P=null,U=null,L=0;function S(e){return M?Promise.resolve(M):P||(P=fetch("/splash-hum.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>(M=e,e)).catch(()=>(P=null,null)))}function _(){try{if(!c||!U||!M||"playing"!==v||"running"!==c.state)return null;let e=M.duration;if(!(e>0))return null;let t=c.outputLatency||c.baseLatency||0;return((c.currentTime-L-t)%e+e)%e}catch{return null}}function k(){try{if(!l().sound)return;let e=E();e&&(d(e),S(e))}catch{}}function D(e=!1,t=0){try{if(!l().sound||!e&&!R())return;let t=E();if(!t||(b(t),x||"faded"===v))return;x=!0,v="playing";let r=t.createGain();r.gain.setValueAtTime(1e-4,t.currentTime);let n=t.createGain();n.gain.value=1;let a=t.createBiquadFilter();a.type="lowshelf",a.frequency.value=220,a.gain.value=-9,r.connect(a),a.connect(n),n.connect(d(t)),f=r,h=n,S(t).then(e=>{try{e&&function(e,t,r){if(U||f!==t||"playing"!==v)return;let n=e.createBufferSource();n.buffer=r,n.loop=!0,n.connect(t);let a=e.currentTime;t.gain.cancelScheduledValues(a),t.gain.setValueAtTime(.5696,a),t.gain.linearRampToValueAtTime(1.78,a+.6),n.start(a),U=n,L=a}(t,r,e)}catch{}})}catch{x=!1,v="idle"}}let N=null,F=null,C=null,W=0;function X(e){return N?Promise.resolve(N):F||(F=fetch("/splash-enter.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>(N=e,e)).catch(()=>(F=null,null)))}function O(){try{if(!l().sound)return;let e=E();e&&X(e)}catch{}}function B(e=0){try{if(!l().sound||C)return;let t=E();if(!t)return;b(t);let r=performance.now(),n=++W;X(t).then(a=>{try{if(!a||n!==W||C)return;let i=e+(performance.now()-r)/1e3;if(i>2)return;let o=t.createBufferSource();o.buffer=a;let l=t.createGain();l.gain.value=1.26,o.connect(l),l.connect(d(t));let u={src:o,level:l};o.onended=()=>{try{l.disconnect()}catch{}C===u&&(C=null)},o.start(t.currentTime,Math.max(0,i)),C=u,g(1.2)}catch{}})}catch{}}function z(){W+=1;let e=C;if(C=null,e&&c)try{let t=c.currentTime;e.level.gain.cancelScheduledValues(t),e.level.gain.setValueAtTime(e.level.gain.value,t),e.level.gain.linearRampToValueAtTime(0,t+.12),e.src.stop(t+.14)}catch{}}function I(){B(1)}function G(){try{if("faded"===v||(v="faded",!c||!f))return;let e=c.currentTime;f.gain.cancelScheduledValues(e);let t=Math.max(1e-4,f.gain.value||1e-4);f.gain.setValueAtTime(t,e),f.gain.exponentialRampToValueAtTime(1e-4,e+.8);let r=U;U=null;try{r?.stop(e+.85)}catch{}}catch{v="faded"}}function q(){try{U?.stop()}catch{}U=null;try{f?.disconnect(),h?.disconnect()}catch{}f=null,h=null,x=!1,v="idle"}function V(){try{return E()}catch{return null}}function $(){return window.ReactNativeWebView??null}function j(){let e=V();return e?("suspended"===e.state&&e.resume(),e):null}function H(e){if(l().haptics){try{"lock"===e?navigator.vibrate?.([0,14,42,22]):navigator.vibrate?.(16)}catch{}$()?.postMessage(JSON.stringify({source:"mode",kind:"haptic",style:"lock"===e?"heavy":"medium"}))}}e.s(["cancelEnterSound",0,z,"commitEnterSound",0,I,"duckAmbience",0,g,"duckAmbienceTo",0,p,"fadeSplashHum",0,G,"quietAudioContextCtor",0,function(){return"u"<typeof document?null:(w(),T())},"resetSplashHum",0,q,"splashAudioContext",0,V,"splashCuePhase",0,A,"splashHumPosition",0,_,"splashOutput",0,d,"startEnterSound",0,B,"startSplashHum",0,D,"warmEnterSound",0,O,"warmSplashAudio",0,k],20302),e.s(["playShiftWhoosh",0,function(){if(!l().sound)return;let e=j();if(!e)return;let t=e.currentTime,r=e.createOscillator(),n=e.createOscillator(),a=e.createBiquadFilter(),i=e.createGain();a.type="lowpass",a.Q.value=.45,a.frequency.setValueAtTime(240,t),a.frequency.exponentialRampToValueAtTime(720,t+.08),a.frequency.exponentialRampToValueAtTime(260,t+.22),r.type="sine",r.frequency.setValueAtTime(150,t),r.frequency.exponentialRampToValueAtTime(460,t+.1),r.frequency.exponentialRampToValueAtTime(190,t+.22),n.type="sine",n.frequency.setValueAtTime(90,t),n.frequency.exponentialRampToValueAtTime(180,t+.12);let o=e.createGain();o.gain.value=.45,r.connect(a),n.connect(o),o.connect(a),a.connect(i),i.connect(e.destination),i.gain.setValueAtTime(1e-4,t),i.gain.exponentialRampToValueAtTime(.05,t+.035),i.gain.exponentialRampToValueAtTime(1e-4,t+.22),r.start(t),n.start(t),r.stop(t+.22+.02),n.stop(t+.22+.02)},"shiftHaptic",0,function(){if(l().haptics){try{navigator.vibrate?.(10)}catch{}$()?.postMessage(JSON.stringify({source:"mode",kind:"haptic",style:"medium"}))}},"splashHaptic",0,H,"warmShiftWhoosh",0,function(){if(!l().sound)return;let e=j();if(!e)return;let t=e.createBuffer(1,1,22050),r=e.createBufferSource();r.buffer=t,r.connect(e.destination);try{r.start()}catch{}}],38632);let Y=null,K=null,Z=null,Q=!1,J=-1,ee=[],et=null,er=0;function en(){try{return l().sound}catch{return!1}}function ea(e,t){return fetch(t).then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)}))}function ei(){if(Q||!en())return;let e=V();e&&(Q=!0,ea(e,"/splash-ripple.wav").then(e=>K=e).catch(()=>Q=!1),ea(e,"/splash-lap-loop.wav").then(e=>Z=e).catch(()=>void 0))}function eo(){let e=V(),t=e?e.currentTime:0;for(let e of ee.splice(0))try{e.gain.gain.setTargetAtTime(0,t,.03),e.src.stop(t+.15)}catch{}if(et){try{et.gain.gain.setTargetAtTime(0,t,.05),et.src.stop(t+.3)}catch{}et=null,er=0}}function el(e){return new Promise(t=>{let r=new Image;r.decoding="async";let n=!1,a=e=>{n||(n=!0,t(e&&r.naturalWidth>0?r:null))};r.onload=()=>{"function"==typeof r.decode?r.decode().then(()=>a(!0),()=>a(!0)):a(!0)},r.onerror=()=>a(!1),r.src=e})}function eu(e,t,r){let n=e.createShader(t);return n?(e.shaderSource(n,r),e.compileShader(n),e.getShaderParameter(n,e.COMPILE_STATUS))?n:(window.__glError=e.getShaderInfoLog(n)||"shader",e.deleteShader(n),null):null}function es(e,t,r){let n=eu(e,e.VERTEX_SHADER,t),a=eu(e,e.FRAGMENT_SHADER,r);if(!n||!a)return null;let i=e.createProgram();return i?(e.attachShader(i,n),e.attachShader(i,a),e.linkProgram(i),e.getProgramParameter(i,e.LINK_STATUS))?i:(window.__glError=e.getProgramInfoLog(i)||"link",e.deleteProgram(i),null):null}let ec=`#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`,ef=`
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
`,eh=`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 frag;
uniform sampler2D uNeb; uniform sampler2D uNz;
uniform vec2 uRes; uniform vec2 uTexAspect; uniform float uTime; uniform vec2 uParallax; uniform vec4 uNW; uniform vec2 uVP;
${ef}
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
`,em=`#version 300 es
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
${ef}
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
`,ed=`#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uRes; uniform vec3 uQ; uniform vec2 uCell;
out vec2 vT;
void main(){ vT = uCell + (aPos * 0.5 + 0.5) * vec2(1.0 / 3.0, 0.5); vec2 p = uQ.xy + aPos * uQ.z; gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0); }
`,ep=`#version 300 es
precision highp float;
in vec2 vT; out vec4 frag;
uniform sampler2D uDust; uniform float uF; uniform vec3 uTint;
void main(){ float d = clamp(texture(uDust, vT).r * uF, 0.0, 1.0); frag = vec4(uTint * (0.12 * d), 0.38 * d); }
`,eg=`#version 300 es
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
`,ex=`#version 300 es
precision highp float;
in vec3 vCol; in float vSig; in float vSize; out vec4 frag;
void main(){ vec2 d = (gl_PointCoord - 0.5) * vSize; float g = exp(-dot(d, d) / (2.0 * vSig * vSig)); frag = vec4(vCol * g, 1.0); }
`,ev=`#version 300 es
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
`,ey=`#version 300 es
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
`,eT=`#version 300 es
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
`,ew=`#version 300 es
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
`;function eE(e){let t=Math.max(0,Math.min(1,e));return t*t*(3-2*t)}function eb(e){let t=e.getContext("2d"),r=new Image,n=el("/splash-nebula.jpg").then(e=>{e&&(r.src=e.src)});r.src="/splash-nebula.jpg";let a=()=>{let t=Math.min(2,window.devicePixelRatio||1),r=Math.max(1,Math.floor(e.clientWidth*t)),n=Math.max(1,Math.floor(e.clientHeight*t));(e.width!==r||e.height!==n)&&(e.width=r,e.height=n)};return{webgl:!1,ready:n,resize:a,draw(n){if(!t)return;a();let i=e.width,o=e.height;if(t.fillStyle="#05040a",t.fillRect(0,0,i,o),r.complete&&r.naturalWidth){t.globalAlpha=Math.min(1,2*n.intro);let e=1.15*Math.max(i/r.naturalWidth,o/r.naturalHeight),a=Math.sin(.02*n.time)*i*.04,l=Math.cos(.017*n.time)*o*.04;t.drawImage(r,(i-r.naturalWidth*e)/2+a,(o-r.naturalHeight*e)/2+l,r.naturalWidth*e,r.naturalHeight*e),t.globalAlpha=1}},dispose(){}}}function eR(e){window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>(function(e){let t=window;if(!t.__modeSplashReady){t.__modeSplashReady=!0,document.documentElement.dataset.splashReady=e;try{t.ReactNativeWebView?.postMessage(JSON.stringify({source:"mode",kind:"splash-ready",reason:e}))}catch{}window.dispatchEvent(new Event("mode-splash-ready"))}})(e)))}e.s(["signalNativeReadyAfterPaint",0,eR],62385);let eA=null,eM=null,eP=-1,eU=-1,eL=0,eS=[],e_=[];function ek(){if(!eA&&!eM)try{if(!l().sound)return;let e=V();if(!e)return;eM=fetch("/splash-water-hw4.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eA=e}).catch(()=>{eM=null})}catch{eM=null}}function eD(){try{if(!l().haptics)return;let e=performance.now();if(e-eL<90)return;eL=e;try{navigator.vibrate?.(6)}catch{}let t=window.ReactNativeWebView;t?.postMessage(JSON.stringify({source:"mode",kind:"impact",style:"light",intensity:.55}))}catch{}}let eN=null,eF=null,eC=null,eW=null,eX=null,eO=null,eB={x:0,y:0,has:!1,dist:0,t:0,v:0};function ez(e,t){return fetch(t).then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)}))}function eI(e){eC||eW||(eW=Promise.all([ez(e,"/splash-rub-soft.wav"),ez(e,"/splash-rub-loop.wav")]).then(([e,t])=>{eC=[e,t]}).catch(()=>{eW=null}))}function eG(e,t){for(let r of e.srcs)try{r.stop(t)}catch{}}function eq(){let e=V(),t=eX;if(eX=null,eB.has=!1,!e||!t)return;let r=e.currentTime;t.soft.gain.cancelScheduledValues(r),t.dense.gain.cancelScheduledValues(r),t.soft.gain.setTargetAtTime(0,r,.35),t.dense.gain.setTargetAtTime(0,r,.35),eG(t,r+1.5);let n=t.out;eO=setTimeout(()=>{eO=null;try{n.disconnect()}catch{}},1700)}let eV=[];function e$(){if(!eN&&!eF)try{if(!l().sound)return;let e=V();if(!e)return;eI(e),eF=fetch("/splash-poke.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eN=e}).catch(()=>{eF=null})}catch{eF=null}}function ej(e,t,r){if(!e.ended){e.ended=!0;try{let n=t.currentTime;e.gain.gain.cancelScheduledValues(n),e.gain.gain.setValueAtTime(e.gain.gain.value,n),e.gain.gain.linearRampToValueAtTime(0,n+r),e.src.stop(n+r+.02)}catch{}}}function eH(){try{eq();let e=V();if(!e)return;for(;eV.length;){let t=eV.shift();t&&ej(t,e,.25)}}catch{}}let eY=null,eK=null,eZ=null,eQ=null,eJ=-1,e0=0,e1=0,e2=null,e5=0,e3=0,e4=!1;function e6(){try{return l().sound}catch{return!1}}function e9(){if(!e6())return;let e=V();e&&(eZ||eQ||(eQ=fetch("/splash-swish-hw4-tails.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eZ=e}).catch(()=>{eQ=null})),eY||eK||(eK=fetch("/splash-swish-hw4.wav").then(e=>e.arrayBuffer()).then(t=>new Promise((r,n)=>{let a=e.decodeAudioData(t,r,n);a?.then(r,n)})).then(e=>{eY=e}).catch(()=>{eK=null})))}function e8(e){let t=e2;if(e2=null,e5=0,t)try{let r=V();if(!r)return;let n=r.currentTime,a=t.gain.gain;a.cancelScheduledValues(n),a.setValueAtTime(a.value,n);let i=n+.15+.03;if(e){let e=e0*Math.exp(-Math.max(0,n-e1)/.3);a.setTargetAtTime(0,n,.08),i=n+.48,function(e,t,r,n){if(!eZ||t<.05)return;let a=e.currentTime,i=Math.floor(4*Math.random());i===eJ&&(i=(i+1)%4),eJ=i;let o=e.createBufferSource();o.buffer=eZ;let l=e.createBiquadFilter();l.type="lowpass",l.frequency.value=Math.max(1800,Math.min(3200,r)),l.Q.value=.6;let u=e.createGain();u.gain.setValueAtTime(0,a),u.gain.linearRampToValueAtTime(+t,a+.025),o.connect(l),l.connect(u);let s=u;if("function"==typeof e.createStereoPanner){let t=e.createStereoPanner();t.pan.value=n,u.connect(t),s=t}s.connect(d(e)),o.start(a,2.4*i,2.395),o.onended=()=>{try{s.disconnect()}catch{}}}(r,e,t.tone.frequency.value,t.pan?t.pan.pan.value:0)}else a.linearRampToValueAtTime(0,n+.15);e0=0,t.src.stop(i),t.src.onended=()=>{try{(t.pan??t.gain).disconnect()}catch{}}}catch{}}function e7(){e4=!0,e8(!1)}let te=[1100,1360,1620],tt=[128,-104,76],tr=[0,0,0],tn=[0,0,0],ta=[0,0,0],ti=[0,0,0],to=[6,-8,-6.75],tl=["M","O","D","E"],tu=2*Math.PI;function ts(e,t,r,n,a){let i=tu*r,o=Math.max(1,Math.ceil(a/(1/240))),l=a/o;for(let r=0;r<o;r+=1)e.v+=(i*i*(t-e.x)-2*n*i*e.v)*l,e.x+=e.v*l;return e.x}function tc(){if(!window.__MODE_SPLASH_DONE){window.__MODE_SPLASH_DONE=!0;try{sessionStorage.setItem("mode-splash-done","1")}catch{}window.dispatchEvent(new Event("mode-splash-done"))}}function tf(e,t,r){return Math.max(t,Math.min(r,e))}function th(e){let t=tf(e,0,1);return t*t*(3-2*t)}function tm(e,t=2){return Math.pow(tf(e,0,1),t)}function td(e,t){return t>te[e]?0:tp(e,t)-tp(e,te[e])*Math.min(1,Math.max(0,t)/te[e])}function tp(e,t){let r,n=te[e],a=tt[e],i=tr[e],o=n-280;return r=0+Math.min(Math.max(t,0),Math.max(0,o))/1e3*a,t>o&&(r+=(a+i)/2*((Math.min(t,n)-o)/1e3)),t>n&&(r+=(t-n)/1e3*i),r}function tg(e){try{navigator.vibrate?.(e)}catch{}}function tx(e){try{H(e)}catch{}}let tv=[{cx:306,cy:348,r:252,a0:179.714,a1:322.705,nodes:[[427.1,125.15,1],[505.95,195.71,1],[165.88,139.03,0]]},{cx:306,cy:348,r:198,a0:354.775,a1:64.774,nodes:[[469.9,455.79,1],[501.48,343.15,0]]},{cx:306,cy:348,r:225,a0:85.333,a1:163.291,nodes:[[92.46,412.1,1],[324.47,565.98,0],[324.48,574.42,0]]}],ty=tv.map(e=>e.r-4.5);function tT({radius:e}){let r=tv[97===e?0:91===e?1:2],n=(r.a1-r.a0+360)%360,a=(e,t)=>{let n=e*Math.PI/180;return[r.cx+Math.cos(n)*t,r.cy+Math.sin(n)*t]},i=(e,t,r)=>{let[n,i]=a(e,r),[o,l]=a(t,r);return`M${n.toFixed(2)} ${i.toFixed(2)} A${r} ${r} 0 ${+(t-e>180)} 1 ${o.toFixed(2)} ${l.toFixed(2)}`},o=r.a0,l=r.a0+n,u=r.r-9,s=[];for(let[e,n]of(s.push((0,t.jsx)("path",{d:i(o,l,r.r),fill:"none",stroke:"rgba(236,208,150,0.95)",strokeWidth:1.3,strokeLinecap:"round"},"solid")),s.push((0,t.jsx)("path",{d:i(o+2.2,l-2.2,u),fill:"none",stroke:"rgba(232,204,146,0.62)",strokeWidth:.9,strokeDasharray:"0.9 2.6",strokeLinecap:"round"},"dots")),[[o,1],[l,-1]])){let[i,o]=a(e,r.r),[l,c]=a(e,u-1.5),[f,h]=a(e+3.2*n,u-1.5);s.push((0,t.jsx)("path",{d:`M${i.toFixed(2)} ${o.toFixed(2)} L${l.toFixed(2)} ${c.toFixed(2)} L${f.toFixed(2)} ${h.toFixed(2)}`,fill:"none",stroke:"rgba(232,204,146,0.85)",strokeWidth:.9},`b${e}`))}for(let e of[.22,.5,.76]){let i=o+n*e,[l,c]=a(i,r.r+.5),[f,h]=a(i,u+.5);s.push((0,t.jsx)("line",{x1:l,y1:c,x2:f,y2:h,stroke:"rgba(232,204,146,0.7)",strokeWidth:.8},`t${e}`))}return r.nodes.forEach(([e,r,n],a)=>{s.push((0,t.jsx)("circle",{cx:e,cy:r,r:n?13:6,fill:"url(#nodeGlow)",opacity:n?1:.7},`ng${a}`),(0,t.jsx)("circle",{cx:e,cy:r,r:n?3.2:1.9,fill:"rgba(255,246,220,1)"},`nc${a}`))}),(0,t.jsxs)("svg",{className:"ring-svg",viewBox:"40.7 82.7 530.6 530.6","aria-hidden":!0,children:[(0,t.jsx)("defs",{children:(0,t.jsxs)("radialGradient",{id:"nodeGlow",children:[(0,t.jsx)("stop",{offset:"0",stopColor:"rgba(255,236,180,0.95)"}),(0,t.jsx)("stop",{offset:"0.35",stopColor:"rgba(255,214,130,0.45)"}),(0,t.jsx)("stop",{offset:"1",stopColor:"rgba(255,200,110,0)"})]})}),s]})}e.s(["SplashScreen",0,function({onDone:e,onHandoff:n,lab:a=!1,release:i=!0}){let o=(0,r.useRef)(null),u=(0,r.useRef)(null),s=(0,r.useRef)(null),c=(0,r.useRef)(null),f=(0,r.useRef)(null),h=(0,r.useRef)(null),m=(0,r.useRef)([null,null,null]),x=(0,r.useRef)([null,null,null]),v=(0,r.useRef)([null,null,null]),y=(0,r.useRef)(null),T=(0,r.useRef)(null),w=(0,r.useRef)(null),E=(0,r.useRef)(null),b=(0,r.useRef)(null),R=(0,r.useRef)(null),M=(0,r.useRef)([0,1,2].map(e=>({axis:ta[e],tilt:tn[e]}))),P=(0,r.useRef)(null),U=(0,r.useRef)(null),L=(0,r.useRef)([null,null,null,null]),S=(0,r.useRef)(null),N=(0,r.useRef)(null),F=(0,r.useRef)(null),C=(0,r.useRef)(null),W=(0,r.useRef)(null),X=(0,r.useRef)(i),$=(0,r.useRef)(e),j=(0,r.useRef)(n);return X.current=i,$.current=e,j.current=n,(0,r.useEffect)(()=>{let e,t,r,n,i,H,Q,ea=o.current,eu=s.current;if(!ea||!eu)return;let ef=window.matchMedia("(prefers-reduced-motion: reduce)").matches;ef&&(ea.dataset.reduced="1");let eM=function(e){let t=e.getContext("webgl2",{alpha:!1,antialias:!1,depth:!1,stencil:!1,powerPreference:"high-performance"});if(!t)return eb(e);let r=es(t,ec,em),n=es(t,ec,ev),a=es(t,ec,eT);if(!r||!n||!a)return eb(e);let i=es(t,ec,eh),o=es(t,ed,ep),l=es(t,eg,ex),u=es(t,ec,ew),s=es(t,ec,ey),c=!!(i&&o&&l),f=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,f),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW);let h=t.createVertexArray();t.bindVertexArray(h),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let m=t.createVertexArray();t.bindVertexArray(m);let d=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,d),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,0,0);let p=function(){let e=400,t=()=>(e=1664525*e+0x3c6ef35f>>>0)/0x100000000,r=[[235,240,255],[215,200,255],[200,240,240],[255,232,195]],n=()=>{let e=t();return r[e<.5?0:e<.72?1:e<.92?2:3]},a=new Float32Array(10080);for(let e=0;e<420;e+=1){let r=(2*t()-1)*310,i=(2*t()-1)*520,o=t(),l=.42+.33*t(),u=.12>t()?.7+.3*t():.22+.33*t(),s=n();for(let t=0;t<3;t+=1){let n=(3*e+t)*8;a.set([r,i,(o+t/3)%1,l,s[0]/255,s[1]/255,s[2]/255,u],n)}}e=600;let i=[];for(let e=0;e<7;e+=1){let r=(2*t()-1)*370,n=(2*t()-1)*580,a=t(),o=t();for(let t=0;t<3;t+=1)i.push({x:r,y:n,ph:(a+t/3)%1,cell:e%6,tint:o})}return{stars:a,dust:i}}(),g=t.createVertexArray();t.bindVertexArray(g);let x=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,x),t.bufferData(t.ARRAY_BUFFER,p.stars,t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,4,t.FLOAT,!1,32,0),t.enableVertexAttribArray(1),t.vertexAttribPointer(1,4,t.FLOAT,!1,32,16);let v=p.stars.length/8;t.bindVertexArray(h);let y=()=>{let e=t.createTexture();return t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([5,4,10,255])),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.MIRRORED_REPEAT),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.MIRRORED_REPEAT),e},T=y(),w=y(),E=0,b=-1,R=(e,r,n)=>!!r&&(t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,r),n&&(t.generateMipmap(t.TEXTURE_2D),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR_MIPMAP_LINEAR)),!0),A=(e,t)=>el(t).then(t=>{R(e,t,!0)&&(E+=1)}),M=y(),P=0,U=y(),L=0,S=t.createTexture();t.bindTexture(t.TEXTURE_2D,S),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,256,256,0,t.RGBA,t.UNSIGNED_BYTE,c?function(){let e=7,t=()=>(e=1664525*e+0x3c6ef35f>>>0)/0x100000000,r=(e,r,n)=>Array.from({length:e},()=>{let e=0,a=0;for(;Math.hypot(e,a)<r||Math.hypot(e,a)>n;)e=Math.round((2*t()-1)*n),a=Math.round((2*t()-1)*n);return{kx:e,ky:a,ph:t()*Math.PI*2,a:.6+.8*t()}}),n=r(24,2,4.5),a=r(24,2,5),i=r(24,2,5),o=[new Float32Array(65536),new Float32Array(65536),new Float32Array(65536),new Float32Array(65536)];for(let e=0;e<256;e+=1)for(let t=0;t<256;t+=1){let r=t/256*Math.PI*2,l=e/256*Math.PI*2,u=256*e+t,s=0,c=0,f=0,h=0;for(let e of n){let t=-e.a*Math.sin(e.kx*r+e.ky*l+e.ph);s+=t*e.kx,c+=t*e.ky}for(let e of a)f+=e.a*Math.cos(e.kx*r+e.ky*l+e.ph);for(let e of i)h+=e.a*Math.cos(e.kx*r+e.ky*l+e.ph);o[0][u]=c,o[1][u]=-s,o[2][u]=f,o[3][u]=h}let l=Array.from(o[0],(e,t)=>Math.hypot(e,o[1][t])).sort((e,t)=>e-t),u=l[Math.floor(.95*l.length)]||1,s=e=>Math.sqrt(e.reduce((e,t)=>e+t*t,0)/e.length)||1,c=[1/u,1/u,1/s(o[2]),1/s(o[3])],f=new Uint8Array(262144);for(let e=0;e<65536;e+=1)for(let t=0;t<4;t+=1)f[4*e+t]=Math.max(0,Math.min(255,Math.round((.5+o[t][e]*c[t]/6)*255)));return f}():new Uint8Array(262144).fill(128)),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.REPEAT),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.REPEAT);let _=y(),k=0,D=Promise.all([A(T,"/splash-nebula.jpg"),A(w,"/splash-stars.jpg"),el("/splash-sphere.png").then(e=>{e&&(t.bindTexture(t.TEXTURE_2D,U),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),R(U,e,!1),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),L=1)}),el("/splash-nebula-lens.jpg").then(e=>{R(M,e,!0)&&(P=1)}),c?el("/splash-dust.png").then(e=>{R(_,e,!1)&&(t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),k=1)}):Promise.resolve()]).then(()=>void 0),N=()=>({tex:t.createTexture(),fbo:t.createFramebuffer(),w:0,h:0}),F=(e,r,n)=>{(e.w!==r||e.h!==n)&&(e.w=r,e.h=n,t.bindTexture(t.TEXTURE_2D,e.tex),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,r,n,0,t.RGBA,t.UNSIGNED_BYTE,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.bindFramebuffer(t.FRAMEBUFFER,e.fbo),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,e.tex,0),t.bindFramebuffer(t.FRAMEBUFFER,null))},C=N(),W=y();t.bindTexture(t.TEXTURE_2D,W),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));let X=N(),O=N(),B=N();F(B,1,1);let z=N(),I=y();t.bindTexture(t.TEXTURE_2D,I),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([0,0,0,0]));let G=-1,q=0,V=0,$={neb:t.getUniformLocation(r,"uNeb"),stars:t.getUniformLocation(r,"uStars"),res:t.getUniformLocation(r,"uRes"),texA:t.getUniformLocation(r,"uTexAspect"),time:t.getUniformLocation(r,"uTime"),intro:t.getUniformLocation(r,"uIntro"),ready:t.getUniformLocation(r,"uReady"),par:t.getUniformLocation(r,"uParallax"),nebC:t.getUniformLocation(r,"uNebC"),clean:t.getUniformLocation(r,"uClean"),pTex:t.getUniformLocation(n,"uTex"),pRes:t.getUniformLocation(n,"uRes"),pRip:t.getUniformLocation(n,"uRip[0]"),pSh:t.getUniformLocation(n,"uShard"),pShOn:t.getUniformLocation(n,"uShardOn"),pLens:t.getUniformLocation(n,"uLensP"),lTex:t.getUniformLocation(a,"uTex"),lRes:t.getUniformLocation(a,"uRes"),lLens:t.getUniformLocation(a,"uLens"),lOn:t.getUniformLocation(a,"uLensOn"),lTime:t.getUniformLocation(a,"uTime"),lPulse:t.getUniformLocation(a,"uPulse"),lArc:t.getUniformLocation(a,"uArc"),lSph:t.getUniformLocation(a,"uSph"),lNeb:t.getUniformLocation(a,"uNebS"),lStar:t.getUniformLocation(a,"uStarS"),lSh:t.getUniformLocation(a,"uShard"),lShOn:t.getUniformLocation(a,"uShardOn"),lSphOn:t.getUniformLocation(a,"uSphOn"),lSuck:t.getUniformLocation(a,"uSuck"),lLE:t.getUniformLocation(a,"uLE"),lLES:t.getUniformLocation(a,"uLES"),lNebC:t.getUniformLocation(a,"uNebCS"),lClean:t.getUniformLocation(a,"uCleanS"),lPoke:t.getUniformLocation(a,"uPoke"),lPokeOn:t.getUniformLocation(a,"uPokeOn"),lNW:t.getUniformLocation(a,"uNW"),nw:t.getUniformLocation(r,"uNW"),cNebL:t.getUniformLocation(r,"uNebL"),cNz:t.getUniformLocation(r,"uNz"),cGx:t.getUniformLocation(r,"uGx"),cVP:t.getUniformLocation(r,"uVP")},j=i?{neb:t.getUniformLocation(i,"uNeb"),nz:t.getUniformLocation(i,"uNz"),res:t.getUniformLocation(i,"uRes"),texA:t.getUniformLocation(i,"uTexAspect"),time:t.getUniformLocation(i,"uTime"),par:t.getUniformLocation(i,"uParallax"),nw:t.getUniformLocation(i,"uNW"),vp:t.getUniformLocation(i,"uVP")}:null,H=o?{res:t.getUniformLocation(o,"uRes"),q:t.getUniformLocation(o,"uQ"),cell:t.getUniformLocation(o,"uCell"),dust:t.getUniformLocation(o,"uDust"),f:t.getUniformLocation(o,"uF"),tint:t.getUniformLocation(o,"uTint")}:null,Y=l?{res:t.getUniformLocation(l,"uRes"),vp:t.getUniformLocation(l,"uVP"),time:t.getUniformLocation(l,"uTime"),fade:t.getUniformLocation(l,"uFade")}:null,K=s?{nz:t.getUniformLocation(s,"uNz"),res:t.getUniformLocation(s,"uRes"),we:t.getUniformLocation(s,"uWE"),wd:t.getUniformLocation(s,"uWD"),ws:t.getUniformLocation(s,"uWS"),wo:t.getUniformLocation(s,"uWO"),wm:t.getUniformLocation(s,"uWM"),lens:t.getUniformLocation(s,"uLensP"),amp:t.getUniformLocation(s,"uWAmp")}:null,Z=t.getUniformLocation(n,"uWind"),Q=t.getUniformLocation(n,"uWindOn"),J=u?{tex:t.getUniformLocation(u,"uTex"),fg:t.getUniformLocation(u,"uFg"),fgOn:t.getUniformLocation(u,"uFgOn"),res:t.getUniformLocation(u,"uRes"),c:t.getUniformLocation(u,"uC"),sg:t.getUniformLocation(u,"uSG"),gal:t.getUniformLocation(u,"uGal"),fgw:t.getUniformLocation(u,"uFgW"),blk:t.getUniformLocation(u,"uBlk"),time:t.getUniformLocation(u,"uTime")}:null,ee=[],et=!1,er={x:0,y:0,t:-9},en=new Float32Array(30),ea=null,ei=()=>{let t=Math.min(2,window.devicePixelRatio||1),r=Math.max(1,Math.floor(e.clientWidth*t)),n=Math.max(1,Math.floor(e.clientHeight*t));(e.width!==r||e.height!==n)&&(e.width=r,e.height=n)},eo=()=>{t.bindVertexArray(h),t.drawArrays(t.TRIANGLES,0,3)},eu=N();return{webgl:!0,ready:D,warm:()=>{F(eu,8,8),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,T),t.bindFramebuffer(t.FRAMEBUFFER,eu.fbo),t.viewport(0,0,8,8),t.useProgram(a),t.uniform2f($.lRes,8,8),t.uniform3f($.lLens,4,4,3),t.uniform3f($.lSuck,2,.2,.1),t.uniform1f($.lSphOn,1),t.uniform1f($.lOn,1),t.uniform4f($.lLE,.5,1.5,.8,.5),t.uniform1f($.lLES,.3),t.uniform4f($.lPoke,.2,.1,.05,.01),t.uniform1f($.lPokeOn,1),eo(),t.uniform1f($.lPokeOn,0),t.uniform4f($.lPoke,0,0,0,0),t.useProgram(n),t.uniform2f($.pRes,8,8),eo(),i&&j&&(t.useProgram(i),t.uniform2f(j.res,8,8),eo()),s&&K&&(t.useProgram(s),t.uniform2f(K.res,8,8),t.uniform4f(K.we,.5,.5,.5,.5),eo()),u&&J&&(t.useProgram(u),t.uniform2f(J.res,8,8),t.uniform3f(J.c,4,4,3),t.uniform4f(J.sg,1.2,1,.05,.2),t.uniform3f(J.gal,.5,6,.3),t.uniform3f(J.fgw,.4,8,0),t.uniform1f(J.fgOn,1),eo()),l&&Y&&(t.useProgram(l),t.uniform2f(Y.res,8,8),t.uniform1f(Y.fade,0),t.bindVertexArray(g),t.drawArrays(t.POINTS,0,1),t.bindVertexArray(h));let e=new Uint8Array(4);t.readPixels(0,0,1,1,t.RGBA,t.UNSIGNED_BYTE,e),t.bindFramebuffer(t.FRAMEBUFFER,null)},draw:f=>{ei();let d=e.width,x=e.height,y=d/x,R=f.time;E>=2&&b<0&&(b=R);let A=b<0?0:Math.min(1,(R-b)/.6);F(C,d,x),F(X,d,x);let D=f.pointerOn>.5,N=f.pointerU,el=1-f.pointerV;for(D&&!et?(ee.push({x:N,y:el,t0:R}),er={x:N,y:el,t:R}):D&&R-er.t>.2&&Math.hypot((N-er.x)*y,el-er.y)>.07&&(ee.push({x:N,y:el,t0:R}),er={x:N,y:el,t:R}),et=D;ee.length>10||ee.length&&R-ee[0].t0>1.8;)ee.shift();for(let e=0;e<10;e+=1){let t=ee[e];en[3*e]=t?t.x:0,en[3*e+1]=t?t.y:0,en[3*e+2]=t?R-t.t0:-1}ea&&ea.isConnected||(ea=e.parentElement?.querySelector(".sphere")??document.querySelector(".sphere"));let eu=0,es=0,ec=0,ef=0;if(ea){let t=e.getBoundingClientRect(),r=ea.getBoundingClientRect(),n=d/Math.max(1,t.width);eu=(r.left-t.left+r.width/2)*n,es=x-(r.top-t.top+r.height/2)*n,ec=Math.min(r.width,r.height)/2*n;let a=1;for(let t=ea;t&&t!==e.parentElement;t=t.parentElement){let e=parseFloat(t.style.opacity||"1");Number.isNaN(e)||(a*=e)}ef=a}let eh=[eu||d/2,es||x/2,1/Math.max(.3,Math.min(1,f.bgScale??1)),.48375*x],em=P?Math.max(0,Math.min(1,f.clean??0)):0,ed=eu||d/2,ep=es||x/2,eg=c&&E>=2?1:0;if(G<0||d!==q||x!==V||R-G>=.03||R<G||b<0||R-b<.7||f.intro<1){G=R,q=d,V=x;let e=x/960;if(eg&&i&&j){let r=Math.max(1,Math.ceil(d/2)),n=Math.max(1,Math.ceil(x/2));F(O,r,n),t.bindFramebuffer(t.FRAMEBUFFER,O.fbo),t.viewport(0,0,r,n),t.useProgram(i),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,T),t.uniform1i(j.neb,0),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i(j.nz,6),t.activeTexture(t.TEXTURE0),t.uniform2f(j.res,d,x),t.uniform2f(j.texA,.5625,1),t.uniform1f(j.time,R),t.uniform2f(j.par,f.parallaxX,f.parallaxY),t.uniform4f(j.nw,eh[0],eh[1],eh[2],eh[3]),t.uniform2f(j.vp,ed/e,ep/e),eo()}t.bindFramebuffer(t.FRAMEBUFFER,C.fbo),t.viewport(0,0,d,x),t.useProgram(r),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,T),t.uniform1i($.neb,0),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,w),t.uniform1i($.stars,1),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i($.cNz,6),t.activeTexture(t.TEXTURE7),t.bindTexture(t.TEXTURE_2D,O.tex),t.uniform1i($.cNebL,7),t.uniform1f($.cGx,eg),t.uniform2f($.cVP,ed/e,ep/e),t.uniform2f($.res,d,x),t.uniform2f($.texA,.5625,1),t.uniform1f($.time,R),t.uniform1f($.intro,f.intro),t.uniform1f($.ready,A),t.uniform2f($.par,f.parallaxX,f.parallaxY),t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,M),t.uniform1i($.nebC,5),t.activeTexture(t.TEXTURE0),t.uniform1f($.clean,em),t.uniform4f($.nw,eh[0],eh[1],eh[2],eh[3]),eo();let n=(f.intro>=.42?1:Math.max(0,f.intro/.42)**2*(3-2*Math.max(0,f.intro/.42)))*A;if(eg&&n>.001){if(t.enable(t.BLEND),k&&o&&H)for(let r of(t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.useProgram(o),t.bindVertexArray(m),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,_),t.uniform1i(H.dust,0),t.uniform2f(H.res,d,x),p.dust)){let a=((R/30+r.ph)%1+1)%1,i=eE(a/.35)*(1-eE((a-.75)/.25))*n;if(i<.001)continue;let o=2.6-1.6*a;t.uniform3f(H.q,ed+r.x/o*e,ep+r.y/o*e,2.6/o*180*.55*e),t.uniform2f(H.cell,r.cell%3/3,.5*Math.floor(r.cell/3)),t.uniform1f(H.f,i),t.uniform3f(H.tint,(165+-75*r.tint)/255,(120+80*r.tint)/255,(245+-35*r.tint)/255),t.drawArrays(t.TRIANGLES,0,6)}l&&Y&&(t.blendFunc(t.ONE,t.ONE),t.useProgram(l),t.bindVertexArray(g),t.uniform2f(Y.res,d,x),t.uniform2f(Y.vp,ed,ep),t.uniform1f(Y.time,R),t.uniform1f(Y.fade,n),t.drawArrays(t.POINTS,0,v)),t.disable(t.BLEND),t.bindVertexArray(h)}}let ex=f.wind,ev=!!(eg&&s&&K&&ex&&Math.max(ex[0],ex[1],ex[2],ex[3])>.004);if(ev&&s&&K&&ex){let e=Math.max(1,Math.ceil(d/2)),r=Math.max(1,Math.ceil(x/2));F(B,e,r),t.bindFramebuffer(t.FRAMEBUFFER,B.fbo),t.viewport(0,0,e,r),t.useProgram(s),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D,S),t.uniform1i(K.nz,6),t.activeTexture(t.TEXTURE0),t.uniform2f(K.res,d,x),t.uniform4f(K.we,ex[0],ex[1],ex[2],ex[3]),t.uniform2f(K.wd,.8192,-.5736);{let e=[[0,0],[y,0],[0,1],[y,1]].map(([e,t])=>.8192*e+-.5736*t),r=Math.min(...e),n=Math.max(...e);t.uniform2f(K.ws,r,1/Math.max(.001,n-r))}let n=e=>e-Math.floor(e);t.uniform4f(K.wo,n(-(.05*R*4.2)),n(.011*R),n(-(.085*R*9)),n(-(.017*R))),t.uniform2f(K.wm,n(-(.12*R*.42)),n(.006*R)),t.uniform3f(K.lens,eu,es,ef>.5?ec:0),t.uniform1f(K.amp,.0055),eo(),t.viewport(0,0,d,x)}t.bindFramebuffer(t.FRAMEBUFFER,X.fbo),t.useProgram(n),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,B.tex),t.uniform1i(Z,3),t.uniform1f(Q,+!!ev),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,C.tex),t.uniform1i($.pTex,0),t.uniform2f($.pRes,d,x),t.uniform3fv($.pRip,en);let ey=0;if(f.shardCanvas&&f.shardCanvas.width>1){t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,W),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);try{t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,f.shardCanvas),ey=1}catch{ey=0}t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),t.activeTexture(t.TEXTURE0)}t.uniform1i($.pSh,2),t.uniform1f($.pShOn,ey),t.uniform3f($.pLens,eu,es,ec);let eT=ee.some(e=>R-e.t0<1.75)||ev;eT&&eo();let ew=f.sg&&u&&J?f.sg:null;ew&&F(z,d,x),t.bindFramebuffer(t.FRAMEBUFFER,ew?z.fbo:null),t.viewport(0,0,d,x),t.useProgram(a),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,eT?X.tex:C.tex),t.uniform1i($.lTex,0),t.uniform2f($.lRes,d,x),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,U),t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,W),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,T),t.activeTexture(t.TEXTURE4),t.bindTexture(t.TEXTURE_2D,w),t.activeTexture(t.TEXTURE0),t.uniform1i($.lSph,1),t.uniform1i($.lSh,2),t.uniform1i($.lNeb,3),t.uniform1i($.lStar,4),t.uniform1f($.lShOn,ey),t.uniform1f($.lSphOn,L),t.uniform3f($.lLens,eu,es,ec),t.uniform1f($.lOn,ef),t.uniform1f($.lTime,R),t.uniform1f($.lPulse,f.pulse??0);{let e=f.arc||[0,0,0,.03];t.uniform4f($.lArc,e[0],e[1],e[2],e[3])}{let e=f.suck||[1,0,0];t.uniform3f($.lSuck,e[0],e[1],e[2])}t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,M),t.activeTexture(t.TEXTURE0),t.uniform1i($.lNebC,5),t.uniform1f($.lClean,em);{let e=f.lensE||[0,1,1,1,0];t.uniform4f($.lLE,e[0],e[1],e[2],e[3]),t.uniform1f($.lLES,e[4])}{let e=f.poke,r=e&&(Math.abs(e[2])>1e-4||Math.abs(e[3])>1e-4)?1:0;t.uniform4f($.lPoke,e?e[0]:0,e?e[1]:0,e?e[2]:0,e?e[3]:0),t.uniform1f($.lPokeOn,r)}if(t.uniform4f($.lNW,eh[0],eh[1],eh[2],eh[3]),eo(),ew&&u&&J){let e=0;if(ew.fgCanvas&&ew.fgCanvas.width>1){t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,I),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);try{t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,ew.fgCanvas),e=1}catch{e=0}t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1)}t.bindFramebuffer(t.FRAMEBUFFER,null),t.viewport(0,0,d,x),t.useProgram(u),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,z.tex),t.uniform1i(J.tex,0),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,I),t.uniform1i(J.fg,1),t.activeTexture(t.TEXTURE0);let r=Math.max(2,ec);t.uniform1f(J.fgOn,e),t.uniform2f(J.res,d,x),t.uniform3f(J.c,ed,ep,r),t.uniform4f(J.sg,ew.Z,ew.rh*r,ew.zb,ew.dark),t.uniform3f(J.gal,ew.gal[0],Math.max(1,ew.gal[1]*r),ew.gal[2]),t.uniform3f(J.fgw,ew.fg[0],Math.max(1,ew.fg[1]*r),ew.fg[2]),t.uniform1f(J.blk,ew.blk),t.uniform1f(J.time,R),eo()}},resize:ei,sync(){t.finish()},dispose(){}}}(eu),eL=[-1,-1,-1],eF=-1,eW=!1,ez=!1,eK=[0,0,0],eZ=null,eQ=null,eJ=e=>tM<te[e]?0:(eL[e]<0&&(eL[e]=performance.now()),(performance.now()-eL[e])/1e3),tt=[0,0,0],tr=!1,tl=!1,tu=Number(/[?&]slow=(\d+(\.\d+)?)/.exec(location.search)?.[1]||1),tp={x:0,y:0},tT=!1,tw={active:!1};ea.dataset.webgl=eM.webgl?"1":"0";let tE=!0,tb=0,tR=!!window.__SPLASH_PROOF,tA=0,tM=2900*!!ef,tP=0,tU=!1,tL=!1,tS=0,t_=!1,tk=0,tD=0,tN=0,tF=-1,tC=!1,tW=[0,0,0],tX=[0,0,0],tO=[0,0,0],tB=[!1,!1,!1],tz=[0,0,0,0],tI=[0,0,0,0],tG=new Float32Array(24),tq=0,tV=(e=[0,0,0,0],t=-1,r=1,n="",i=-9,H=0,Q=0,{step(a){let o=a/1e3,l=t<0?0:Math.min(.1,Math.max(0,o-t));t=o;let u=_(),s=null===u?"clock":"audio";s!==n&&(n&&(i=o),"clock"===s&&(H=Q-o),n=s);let c=null===u?o+H:u;Q=c;let f=window.__MODE_WIND__,h="number"==typeof f&&Number.isFinite(f)?Math.max(0,Math.min(2,f)):1;"number"==typeof f&&(window.__MODE_WIND_POS__=c);let m=+("faded"!==A());r+=(m-r)*(l>0?1-Math.exp(-l/.35):1);let d=o-i<1?.5:.04,p=l>0?1-Math.exp(-l/d):1;for(let t=0;t<4;t+=1){let n=function(e){let t=function(){if(Y)return Y;let e="function"==typeof atob?atob("pqersLe+xcvQ1Njc4OTn6u3w9Pf5/P3+/v7+/fz6+ff08e3o4tzW0MrGwsC+vr6/wMLDxMXExMPBv7y5trW2ub/HztXa3NvX0Me9sqmhmpONhX10a2JbVlJQT05OUFNZYWt2gYuSl5qbmZWPh31xZFdMQjo1MjAvLCgiHBUPCgYEAgEAAAAAAAAAAAAAAAAAAAAAAAABAgQGCg8VHCIoLC8wMjU6QkxXZHF9h4+VmZqal5KKgXZrYVlTUE5OT1BSVltia3R9hY2TmqGpsr3H0Nfb3NrVz8fAura1trm8v8HDxMXFxMPCwL++vr/Aw8bK0Nbc4ujt8fT3+fr8/f7+//79/Pr39PHu6ufk4N3Z1dDLxb63saun"):"",t=new Float32Array(e.length||1);for(let r=0;r<e.length;r+=1)t[r]=e.charCodeAt(r)/255;return Y=t,t}(),r=t.length,n=(e%6.97925+6.97925)%6.97925/6.97925*r,a=Math.floor(n)%r,i=n-Math.floor(n);return t[a]+(t[(a+1)%r]-t[a])*i}(c+.2-.4/3*t)*h*r;e[t]=l>0?e[t]+(n-e[t])*p:n}return e}}),t$=0,tj=0,tH={x:0,y:0,t:0};e4=!1,e8(!1);let tY={down:!1,tx:0,ty:0,px:{x:0,v:0},py:{x:0,v:0},d:{x:0,v:0},w:{x:0,v:0}},tK=[0,0,0,0],tZ=(e,t)=>{let r=E.current;if(!r)return null;let n=r.getBoundingClientRect(),a=ea.getBoundingClientRect(),i=Math.min(n.width,n.height)/2;if(i<2)return null;let o=(e-(n.left-a.left+n.width/2))/i,l=-(t-(n.top-a.top+n.height/2))/i,u=Math.hypot(o,l);return u>.97&&(o*=.97/u,l*=.97/u),{nx:o,ny:l}},tQ=()=>{if(tY.down){tY.down=!1;try{tY.d.x;try{eq()}catch{}}catch{}}},tJ=0,t0=0,t1={x:0,y:0},t2=0,t5=0,t3=1,t4=9,t6=[],t9={x:0,y:0,u:.5,v:.5,down:!1,zone:"bg",core:!1,ring:-1,startX:0,startY:0,startSim:0,lastX:0,lastY:0,lastSim:0,moved:0,spun:!1,lastAng:0},t8=()=>{tE&&!tL&&(tU||eW)&&X.current&&(tL=!0,a||tc(),$.current())},t7=()=>{if(!tU&&!tr){if(tr=!0,t_=!1,e7(),eo(),tQ(),eH(),ef)return void re();eF=performance.now(),ea.dataset.phase="sg";try{I(),ez=!1,G()}catch{}tx("enter"),tg([12,40,18]),j.current?.()}},re=()=>{if(!tU){tU=!0,t_=!1,e7(),eo(),tQ(),eH(),ea.dataset.phase="portal",tF=tM;try{G(),ef&&I()}catch{}tx("enter"),ef&&tg([12,40,18]),j.current?.()}},rt=(e,t)=>{let r=ea.getBoundingClientRect();return{x:e-r.left,y:t-r.top,u:r.width?(e-r.left)/r.width:.5,v:r.height?(t-r.top)/r.height:.5}},rr=(e,t)=>{let r=h.current;if(!r)return{zone:"bg",ring:-1,cx:0,cy:0,dist:0};let n=r.getBoundingClientRect(),a=ea.getBoundingClientRect(),i=n.left-a.left+n.width/2,o=n.top-a.top+n.height/2,l=n.width/2,u=Math.hypot(e-i,t-o);if(u<.62*l)return{zone:"sphere",ring:-1,cx:i,cy:o,dist:u,core:u<.6258*l*.45};let s=[l*(ty[0]/265.3),l*(ty[1]/265.3),l*(ty[2]/265.3)],c=-1,f=22;return(s.forEach((r,n)=>{let a=M.current[n],l=-a.axis*Math.PI/180,u=Math.abs(Math.hypot((e-i)*Math.cos(l)-(t-o)*Math.sin(l),((e-i)*Math.sin(l)+(t-o)*Math.cos(l))/Math.max(.25,Math.cos(a.tilt*Math.PI/180)))-r);u<f&&(c=n,f=u)}),c>=0&&f<14)?{zone:"ring",ring:c,cx:i,cy:o,dist:u}:{zone:"bg",ring:-1,cx:i,cy:o,dist:u}},rn=(e,t,r=1)=>{let n=C.current;if(!n)return;if(r>0&&!ef)try{!function(e=.5,t=1){try{if(!en())return;let r=V();if(!r)return;if(!K)return void ei();let n=r.currentTime,a=n+.11;for(let e=ee.length-1;e>=0;e-=1)ee[e].end<=n&&ee.splice(e,1);if(ee.length>=4){let e=ee.shift();if(e){e.gain.gain.cancelScheduledValues(n),e.gain.gain.setTargetAtTime(0,n,.03);try{e.src.stop(n+.15)}catch{}}}let i=Math.floor(4*Math.random());i===J&&(i=(i+1)%4),J=i;let o=r.createBufferSource();o.buffer=K;let l=r.createBiquadFilter();l.type="lowpass",l.Q.value=.5,l.frequency.setValueAtTime(700,a),l.frequency.linearRampToValueAtTime(1600,a+.16799999999999998),l.frequency.exponentialRampToValueAtTime(500,a+.48+.25);let u=r.createGain(),s=+Math.max(.2,Math.min(1,t));u.gain.setValueAtTime(s,a),o.connect(l),l.connect(u);let c=u;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner(),n=Math.max(-.4,Math.min(.4,(e-.5)*.8));t.pan.setValueAtTime(n,a),t.pan.linearRampToValueAtTime(.4*n,a+.48),u.connect(t),c=t}c.connect(d(r)),o.start(a,.8*i,.795),ee.push({src:o,gain:u,end:a+.8}),o.onended=()=>{try{c.disconnect()}catch{}}}catch{}}(e/Math.max(1,ea.clientWidth),r)}catch{}let a=document.createElement("i");a.className="splash-ripple",a.style.left=`${e}px`,a.style.top=`${t}px`,n.appendChild(a),t6.push({el:a,born:tM})},ra=e=>{(null!=e.gamma||null!=e.beta)&&(tT=!0,t1.x=tf((e.gamma??0)/28,-1,1),t1.y=tf(((e.beta??0)-40)/36,-1,1))},ri=e=>{if(tw.active=!0,tU||eF>0)return;e.preventDefault?.();try{D(!0,tM/1e3)}catch{}ea.dataset.cue=A();let t=rt(e.clientX,e.clientY),r=rr(t.x,t.y);if(t9.down=!0,t9.x=t.x,t9.y=t.y,t9.u=t.u,t9.v=t.v,t9.zone=r.zone,t9.ring=r.ring,t9.startX=t.x,t9.startY=t.y,t9.startSim=tM,t9.lastX=t.x,t9.lastY=t.y,t9.lastSim=tM,t9.moved=0,t9.spun=!1,t$=1,tj=0,tH.x=t.x,tH.y=t.y,tH.t=performance.now(),tq=1,t9.core="sphere"===r.zone&&"core"in r&&!!r.core,"sphere"===r.zone&&!ef){let e=tZ(t.x,t.y);if(e){tY.down||(tY.px.x=e.nx,tY.py.x=e.ny,tY.px.v=0,tY.py.v=0),tY.tx=e.nx,tY.ty=e.ny,tY.down=!0;try{!function(e,t=!1){try{if(!l().sound)return;let r=V();if(!r||("suspended"===r.state&&r.resume().catch(()=>void 0),!function(e,t){if(!eC)return eI(e);if(eO&&(clearTimeout(eO),eO=null),eX){let t=eX;eX=null,t.soft.gain.setTargetAtTime(0,e.currentTime,.05),t.dense.gain.setTargetAtTime(0,e.currentTime,.05),eG(t,e.currentTime+.3)}let r=e.createGain(),n=e.createGain();r.gain.value=0,n.gain.value=0;let a=e.createBiquadFilter();a.type="lowpass",a.frequency.value=900,a.Q.value=.7;let i=e.createGain();i.gain.value=1,r.connect(a),n.connect(a),a.connect(i);let o=i;if("function"==typeof e.createStereoPanner){let r=e.createStereoPanner();r.pan.value=.25*Math.max(-1,Math.min(1,(t-.5)*2)),i.connect(r),o=r}o.connect(d(e));let l=[r,n].map((t,r)=>{let n=e.createBufferSource();return n.buffer=eC[r],n.loop=!0,n.connect(t),n}),u=Math.random()*eC[0].duration,s=e.currentTime+.005;for(let e of l)e.start(s,u);eX={srcs:l,soft:r,dense:n,duck:i,filter:a,out:o},eB.has=!1,eB.dist=0,eB.v=0,eB.t=performance.now()}(r,e),t))return;if(!function(e){if(!eX)return;let t=eX.duck.gain,r=e.currentTime;t.cancelScheduledValues(r),t.setValueAtTime(t.value,r),t.linearRampToValueAtTime(.63,r+.02),t.setValueAtTime(.63,r+.4),t.linearRampToValueAtTime(1,r+.55)}(r),!eN)return void e$();"suspended"===r.state&&r.resume().catch(()=>void 0);for(let e=eV.length-1;e>=0;e-=1)eV[e].ended&&eV.splice(e,1);for(;eV.length>=3;){let e=eV.shift();e&&ej(e,r,.08)}let n=r.createBufferSource();n.buffer=eN;let a=r.createGain();a.gain.value=1.12,n.connect(a);let i=a;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner();t.pan.value=.25*Math.max(-1,Math.min(1,(e-.5)*2)),a.connect(t),i=t}i.connect(d(r));let o={src:n,gain:a,ended:!1};n.onended=()=>{o.ended=!0;let e=eV.indexOf(o);e>=0&&eV.splice(e,1);try{i.disconnect()}catch{}},eV.push(o),n.start(),g(.5)}catch{}}(t.u,t9.core)}catch{}}}if("sphere"===r.zone&&t9.core){if(t_=!0,tk=performance.now(),tD=0,tN=tM+320,eD(),!ef&&!tr)try{B(0),ez=!0}catch{}}else"ring"===r.zone?(t_=!1,t9.lastAng=Math.atan2(t.y-r.cy,t.x-r.cx),tO[r.ring]=Math.floor((td(r.ring,tM)+tW[r.ring])/12)):"sphere"===r.zone?(t_=!1,eD()):(t_=!1,rn(t.x,t.y),function(e=.5,t=1){eD();try{if(!l().sound)return;let r=V();if(!r)return;if("running"!==r.state&&r.resume().catch(()=>void 0),!eA)return void ek();let n=r.currentTime;if(eP>=0&&n-eP<.045)return;for(eP=n;eS.length&&n-eS[0]>.5;)eS.shift();eS.push(n);let a=eS.length-1,i=Math.floor(4*Math.random());i===eU&&(i=(i+1+Math.floor(3*Math.random()))%4),eU=i;for(let e=e_.length-1;e>=0;e-=1)e_[e].end<=n&&e_.splice(e,1);if(e_.length>=4){let e=e_.shift();if(e){e.gain.gain.cancelScheduledValues(n),e.gain.gain.setTargetAtTime(0,n,.02);try{e.src.stop(n+.1)}catch{}}}let o=1.4*Math.max(.2,Math.min(1,t))/(1+.45*a)*(.85+.15*Math.random()),u=r.createBufferSource();u.buffer=eA;let s=r.createGain();s.gain.setValueAtTime(o,n);let c=s;if("function"==typeof r.createStereoPanner){let t=r.createStereoPanner();t.pan.value=Math.max(-.35,Math.min(.35,(e-.5)*.7)),s.connect(t),c=t}u.connect(s),c.connect(d(r)),u.start(n,1.6*i,1.6-.005),e_.push({src:u,gain:s,end:n+1.6}),g(.45),u.onended=()=>{try{c.disconnect()}catch{}}}catch{}}(t.u,1));try{ea.setPointerCapture?.(e.pointerId)}catch{}},ro=e=>{var t,r,n,a;let i=rt(e.clientX,e.clientY),o=i.x-t9.x,l=i.y-t9.y,u=Math.max(8,tM-t9.lastSim);t9.x=i.x,t9.y=i.y,t9.u=i.u,t9.v=i.v,t$=1;let s=Math.hypot(o,l)/u;if(s>.35){for(let e=21;e>=3;e-=1)tG[e]=tG[e-3];tG[0]=i.u,tG[1]=i.v,tG[2]=tf(.9*s,0,1)}if(tq=Math.max(tq,tf(s,0,1)),t=i.x,r=i.y,L.current.forEach((e,n)=>{if(!e)return;let a=e.getBoundingClientRect(),i=ea.getBoundingClientRect(),o=Math.hypot(t-(a.left-i.left+a.width/2),r-(a.top-i.top+a.height/2));tI[n]=tf(1-o/72,0,1)}),t9.down&&!tU){if(eF<0&&!tr){let e=performance.now(),t=Math.hypot(i.x-tH.x,i.y-tH.y)/Math.max(4,e-tH.t);tj=.5*tj+.5*t,tH.x=i.x,tH.y=i.y,tH.t=e}if(tY.down){let e=tZ(i.x,i.y);e&&(tY.tx=e.nx,tY.ty=e.ny);try{n=i.x,a=i.y,eX&&(eB.has&&(eB.dist+=Math.hypot(n-eB.x,a-eB.y)),eB.x=n,eB.y=a,eB.has=!0)}catch{}}if(t9.moved=Math.max(t9.moved,Math.hypot(i.x-t9.startX,i.y-t9.startY)),t9.moved>16&&(t_=!1),"ring"===t9.zone&&t9.ring>=0){let e=rr(i.x,i.y),t=Math.atan2(i.y-e.cy,i.x-e.cx),r=t-t9.lastAng;r>Math.PI&&(r-=2*Math.PI),r<-Math.PI&&(r+=2*Math.PI),t9.lastAng=t;let n=180*r/Math.PI;tW[t9.ring]+=n,tX[t9.ring]=n/u*1e3,Math.abs(tW[t9.ring])>8&&(t9.spun=!0);let a=Math.floor((td(t9.ring,tM)+tW[t9.ring])/12);a!==tO[t9.ring]&&(tO[t9.ring]=a,tg(7))}t9.lastX=i.x,t9.lastY=i.y,t9.lastSim=tM}},rl=e=>{if(!t9.down)return;let t=rt(e.clientX,e.clientY),r=t.x-t9.startX,n=t9.startY-t.y,a=tM-t9.startSim;(t9.down=!1,t_=!1,tj=0,tQ(),e8(!0),n>74&&90>Math.abs(r)&&a<700&&!t9.spun)?t7():t9.moved<16&&a<340&&!tU&&("sphere"!==t9.zone&&rn(t.x,t.y,.55),tg(8))},ru=e=>{let t;if(tM+=e,tU&&(tP=tf(tP+e/(ef?420:820*("number"==typeof tu?tu:1)),0,1)),!ef)for(let t=0;t<3;t+=1)t9.down&&"ring"===t9.zone&&t9.ring===t||(tW[t]+=tX[t]*e/1e3,tX[t]*=Math.pow(.985,e/16)),!tB[t]&&tM>=te[t]&&tM-e<te[t]&&(tB[t]=!0,tx("lock"),tg(12));!tC&&tM>=2400&&(tC=!0,tF=tM),t_&&!tU&&!tr&&"sphere"===t9.zone&&t9.core?((tS=tf((performance.now()-tk)/1e3,0,1))>=.33&&tD<.33&&tg(10),tS>=.66&&tD<.66&&tg(16),tD=tS,tS>=1&&t7()):tU||(tS=Math.max(0,tS-e/160));{let t=e/1e3;if(t>0&&(tY.down||Math.abs(tY.d.x)>1e-5||Math.abs(tY.d.v)>1e-4||Math.abs(tY.w.x)>1e-5||Math.abs(tY.w.v)>1e-4)){if(ts(tY.px,tY.tx,7,.85,t),ts(tY.py,tY.ty,7,.85,t),ts(tY.d,.11*!!tY.down,tY.down?2.5:1.7,tY.down?.62:.2,t),ts(tY.w,tY.down?.03*tY.d.x/.11:0,2.1,.14,t),tY.down)try{!function(e,t,r){try{let e=eX;if(!e)return;let t=V();if(!t)return;let r=performance.now(),n=Math.max(1,r-eB.t)/1e3;eB.t=r;let a=eB.dist/n;eB.dist=0,eB.v+=(a-eB.v)*(1-Math.exp(-n/.08));let i=Math.max(0,Math.min(1,(eB.v-20)/880)),o=Math.pow(i,.7),l=o*Math.cos(i*Math.PI/2),u=o*Math.sin(i*Math.PI/2),s=t.currentTime;e.soft.gain.setTargetAtTime(l,s,l>e.soft.gain.value?.04:.25),e.dense.gain.setTargetAtTime(u,s,u>e.dense.gain.value?.04:.25),e.filter.frequency.setTargetAtTime(900+2600*i,s,.06)}catch{}}(tY.d.x,Math.hypot(tY.px.v,tY.py.v),t9.u)}catch{}}else tY.d.x=0,tY.d.v=0,tY.w.x=0,tY.w.v=0;tK[0]=tY.px.x,tK[1]=tY.py.x,tK[2]=tY.d.x,tK[3]=tY.w.x}if(t9.down&&!tU&&!tr&&eF<0){let e=performance.now()-tH.t;!function(e,t=.5){if(!e4&&e6())try{let r=V();if(!r)return;if(!eY)return void e9();let n=Math.max(0,Math.min(1,(e-.005)/.4)),a=n<=0?0:Math.pow(n,.4);if(!e2&&(a<=0||("running"!==r.state&&r.resume().catch(()=>void 0),!(e2=function(e,t){if(!eY)return null;let r=e.createBufferSource();r.buffer=eY,r.loop=!0;let n=e.createBiquadFilter();n.type="lowpass",n.frequency.value=1800,n.Q.value=.6;let a=e.createGain();a.gain.value=0,r.connect(n),n.connect(a);let i=null;return"function"==typeof e.createStereoPanner?((i=e.createStereoPanner()).pan.value=Math.max(-.3,Math.min(.3,(t-.5)*.6)),a.connect(i),i.connect(d(e))):a.connect(d(e)),r.start(e.currentTime,Math.random()*eY.duration),{src:r,tone:n,gain:a,pan:i}}(r,t)))))return;let i=r.currentTime;if(e0=Math.max(a,e0*Math.exp(-Math.max(0,i-e1)/.3)),e1=i,i-e3<.012&&.02>Math.abs(a-e5))return;e3=i;let o=e5;e5=a,e2.gain.gain.setTargetAtTime(1.5*a,i,a>o?.015:.06),a>.15&&p(.63,.25),e2.tone.frequency.setTargetAtTime(1800+1400*n,i,.06),e2.pan&&e2.pan.pan.setTargetAtTime(Math.max(-.3,Math.min(.3,(t-.5)*.6)),i,.08)}catch{}}(tY.down||t9.moved<8?0:e<50?tj:tj*Math.exp(-(e-50)/45),t9.u)}for(let t=2;t<24;t+=3)tG[t]*=Math.pow(.9,e/16);tq*=Math.pow(.9,e/16),t9.down||(t$*=Math.pow(.96,e/16));for(let t=0;t<4;t+=1){let r=1-Math.pow(.001,e/16);tz[t]+=(tI[t]-tz[t])*r,t$<.04&&(tI[t]*=Math.pow(.9,e/16))}let r=ef?1:tf(tM/1100,0,1),n=performance.now()/1e3;tf((t9.u-.5)*2,-1,1),tf((t9.v-.5)*2,-1,1);let a=tT?t1.x:0,i=tT?t1.y:0;if(tp.x+=(tf(a,-.8,.8)-tp.x)*Math.min(1,e/220),tp.y+=(tf(i,-.8,.8)-tp.y)*Math.min(1,e/220),tJ+=(.6*tp.x-tJ)*Math.min(1,e/80),t0+=(.6*tp.y-t0)*Math.min(1,e/80),!tl&&tM>40){tl=!0;try{k(),ek(),e9(),ei(),O(),e$(),eM.warm?.()}catch{}}let o=.3*Math.pow(Math.sin(Math.PI*Math.min(1,0)),1.2),l=th(tf(-.7/.27,0,1));if(ez&&!t_&&!tr){ez=!1;try{z()}catch{}}let g=eF>0?(performance.now()-eF)/1e3/tu:-1,A=g>=0,_=A?th((g-2.12)/.8799999999999999):0;A&&g>=3&&!eW&&(eW=!0),(A||!ef&&!tU&&tS>.002)&&(t=function(e,t){let r,n=(r=tf(e,0,1))<.5?4*r*r*r:1-Math.pow(-2*r+2,3)/2;if(t<0){let e=[.08*Math.pow(n,1.3),.65,.04*n*n];return{Z:1+.012*n,rh:.06*Math.pow(n,1.4),zb:0,dark:.12*n,gal:e,fg:[...e],blk:0}}let a=tm(t/1.6,2),i=1.04*Math.exp(Math.log(3)*a),o=.2+.72*th(t/.8),l=(.65+1.9*th(t/1))*i;return{Z:i,zb:.1*th(t/.5)*(1-.3*a),rh:(.06+.37*tm(t/1.5,1.6))*i+1.6*tm((t-.9)/.7,2.4),dark:.12+.4*a,gal:[o,l,.1+.5*th(t/1)],fg:[.2+.42*th(t/.8),1.45*l,0],blk:th((t-1.5)/.1200000000000001)}}(A?1:tS,A?g:-1),A&&g<1.62+.1&&(t.fgCanvas=function(){try{let e=s.current;if(!e||e.width<2)return null;eZ||(eZ=document.createElement("canvas"),eQ=null),(eZ.width!==e.width||eZ.height!==e.height)&&(eZ.width=e.width,eZ.height=e.height,eQ=null),eQ||(eQ=eZ.getContext("2d"));let t=eQ;if(!t)return null;let r=e.getBoundingClientRect(),n=e.width/Math.max(1,r.width);t.setTransform(1,0,0,1,0,0),t.clearRect(0,0,eZ.width,eZ.height);for(let e=0;e<3;e+=1){let a=m.current[e];if(!a)continue;let i=parseFloat(a.style.opacity||"1");if(!(i>.001))continue;let o=a.getBoundingClientRect();t.save(),t.globalAlpha=Math.min(1,i),t.translate((o.left-r.left+o.width/2)*n,(o.top-r.top+o.height/2)*n),t.rotate(eK[e]*Math.PI/180),t.scale(o.width*n/530.6,o.height*n/530.6),t.translate(-306,-348),function(e,t){let r=tv[t],n=(r.a1-r.a0+360)%360,a=(e,t)=>{let n=e*Math.PI/180;return[r.cx+Math.cos(n)*t,r.cy+Math.sin(n)*t]},i=(t,n,a)=>{e.beginPath(),e.arc(r.cx,r.cy,a,t*Math.PI/180,n*Math.PI/180,!1)},o=r.a0,l=r.a0+n,u=r.r-9;for(let[t,n]of(e.lineCap="round",e.setLineDash([]),e.strokeStyle="rgba(236,208,150,0.95)",e.lineWidth=1.3,i(o,l,r.r),e.stroke(),e.setLineDash([.9,2.6]),e.strokeStyle="rgba(232,204,146,0.62)",e.lineWidth=.9,i(o+2.2,l-2.2,u),e.stroke(),e.setLineDash([]),e.lineCap="butt",[[o,1],[l,-1]])){let[i,o]=a(t,r.r),[l,s]=a(t,u-1.5),[c,f]=a(t+3.2*n,u-1.5);e.strokeStyle="rgba(232,204,146,0.85)",e.lineWidth=.9,e.beginPath(),e.moveTo(i,o),e.lineTo(l,s),e.lineTo(c,f),e.stroke()}for(let t of[.22,.5,.76]){let i=o+n*t,[l,s]=a(i,r.r+.5),[c,f]=a(i,u+.5);e.strokeStyle="rgba(232,204,146,0.7)",e.lineWidth=.8,e.beginPath(),e.moveTo(l,s),e.lineTo(c,f),e.stroke()}for(let[t,n,a]of r.nodes){let r=a?13:6,i=e.createRadialGradient(t,n,0,t,n,r);i.addColorStop(0,"rgba(255,236,180,0.95)"),i.addColorStop(.35,"rgba(255,214,130,0.45)"),i.addColorStop(1,"rgba(255,200,110,0)"),e.globalAlpha*=a?1:.7,e.fillStyle=i,e.beginPath(),e.arc(t,n,r,0,2*Math.PI),e.fill(),e.globalAlpha/=a?1:.7,e.fillStyle="rgba(255,246,220,1)",e.beginPath(),e.arc(t,n,a?3.2:1.9,0,2*Math.PI),e.fill()}}(t,e),t.restore()}for(let e of(t.textAlign="center",t.textBaseline="alphabetic",L.current)){if(!e)continue;let a=parseFloat(e.style.opacity||"1");if(!(a>.001))continue;let i=e.getBoundingClientRect(),o=getComputedStyle(e),l=parseFloat(o.fontSize)||16;t.font=`${o.fontWeight} ${l*n}px ${o.fontFamily}`;let u=t.measureText(e.textContent||""),s=u.fontBoundingBoxAscent||l*n*.8,c=u.fontBoundingBoxDescent||l*n*.2,f=(i.top-r.top)*n,h=i.height*n;t.globalAlpha=Math.min(1,a),t.fillStyle=o.color||"rgb(226, 206, 166)",t.fillText(e.textContent||"",(i.left-r.left+i.width/2)*n,f+(h-(s+c))/2+s)}return t.globalAlpha=1,eZ}catch{return null}}()));let D=ef?void 0:tV.step(performance.now());if(D&&!tU&&!tr)try{!function(e){try{if(!en())return;let t=V();if(!t||!Z){t&&!Z&&ei();return}let r=+Math.max(0,Math.min(1,e));if(!et){if(r<.005||"running"!==t.state)return;let e=t.createBufferSource();e.buffer=Z,e.loop=!0;let n=t.createGain();n.gain.value=0,e.connect(n),n.connect(d(t)),e.start(t.currentTime,Math.random()*Z.duration),et={src:e,gain:n}}if(.003>Math.abs(r-er))return;er=r,et.gain.gain.setTargetAtTime(r,t.currentTime,.25)}catch{}}((D[0]+D[1]+D[2]+D[3])/4)}catch{}if(A&&_>=.999||eM.draw({time:n,intro:ef?1:r,pointerU:t9.u,pointerV:t9.v,pointerOn:t9.down&&"sphere"!==t9.zone?1:0,parallaxX:tJ,parallaxY:t0,trail:tG,ripple:tq,pulse:0,shardCanvas:null,suck:[1,o,l],clean:0,poke:tK,bgScale:t3,sg:t,wind:ef?void 0:D}),F.current){let e=th(tf(-.22/.45,0,1));F.current.style.opacity="",F.current.style.scale="",F.current.style.filter=""}h.current&&(h.current.style.visibility=tU&&tP>.2||A?"hidden":"");{let e=ea.clientHeight,t=ea.clientWidth,r=`${t}x${e}`;if(e&&t&&ea.dataset.fh!==r){ea.dataset.fh=r;let n=t-60;t5=Math.min(.5625*e*.86,Math.max(120,n/1.04448)),t4=n/(1.02*t5),t3=t5/(.5625*e*.86),ea.style.setProperty("--med",`${t5.toFixed(2)}px`)}}if(ea.style.setProperty("--px",tJ.toFixed(3)),ea.style.setProperty("--py",t0.toFixed(3)),h.current&&(h.current.style.transform=`perspective(1100px) rotateX(${(0+1.4*t0).toFixed(2)}deg) rotateY(${(0+1.6*tJ).toFixed(2)}deg)`),c.current&&f.current){let e=tM<80?0:tM<220?(tM-80)/140:tM<620?1-(tM-420)/200:0;c.current.style.opacity=ef?"0":String(tf(e,0,1));let t=th(tf((tM-90)/380,0,1))*(tM<760?1:tf(1-(tM-760)/220,0,1));f.current.style.opacity=ef?"0":String(t),f.current.style.width=ef?"0px":`${100*t}%`}let C=ef?1:1+.024*(.5-.5*Math.cos(performance.now()/1e3*2*Math.PI/16)),X=ef&&tU?1+3.1*th(tP):1,B=1-.75*th(tf(0,0,1)),I=1-th(tf(-1.25,0,1));for(let e=0;e<3;e+=1){let t=m.current[e],r=x.current[e],n=v.current[e],a=ef?{rx:0,ry:0,scale:1,blur:0,opacity:1}:function(e,t){let r=400+90*e,n=th((t-r)/(te[e]-r));return{rx:70*(1-n),ry:26*(e%2==0?1:-1)*(1-n),scale:1.6+-.6000000000000001*n,blur:9*(1-n),opacity:tf((t-r)/180,0,1)}}(e,tM),i=8+(2-e)*7;if(t&&(t.style.opacity=String(a.opacity),t.style.visibility="",t.style.filter=a.blur>.35?`blur(${a.blur.toFixed(2)}px)`:"none",t.style.transform=`translate3d(${(tJ*i).toFixed(2)}px, ${(t0*i).toFixed(2)}px, 0) perspective(900px) rotateX(${a.rx.toFixed(2)}deg) rotateY(${a.ry.toFixed(2)}deg) scale(${(Math.min(a.scale*C,t4)*(tU?X:1)*1).toFixed(4)})`),r){let t=performance.now()/1e3,n=M.current[e];n.axis=ta[e]+ti[e]*t,n.tilt=tn[e],r.style.transform=`rotateZ(${n.axis.toFixed(3)}deg) rotateX(${n.tilt.toFixed(3)}deg)`;let a=r.firstElementChild;eK[e]=td(e,ef?te[e]:tM)+(ef?0:to[e]*eJ(e))+tt[e]+tW[e],a&&(a.style.transform=`rotate(${eK[e].toFixed(3)}deg)`)}if(n){let t=tM-te[e],r=!ef&&t>0&&t<160?1-t/160:0,a=t9.down&&t9.ring===e?.85:0;n.style.opacity=String(Math.max(r,a))}}if(y.current){let e=t9.down&&"ring"===t9.zone,t=rr(t9.x,t9.y),r=180*Math.atan2(t9.y-t.cy,t9.x-t.cx)/Math.PI;y.current.style.opacity=e?"1":"0",y.current.style.transform=`rotate(${r.toFixed(2)}deg)`;let n=y.current.firstElementChild;n&&(n.style.transform=`translate(-50%, -50%) translateY(${(-t.dist).toFixed(1)}px)`)}let G=ef?1:th(tf((tM-1e3)/900,0,1)),q=(.82+.18000000000000005*G)*(tU?1+.95*tP:1),$=G*(tU?1-th(tf((tP-.28)/.62,0,1)):1);if(E.current&&(E.current.style.opacity=String($),E.current.style.transform=`rotateX(0.00deg) rotateY(0.00deg) scale(${q.toFixed(4)})`,E.current.classList.toggle("is-press",tM<tN)),b.current){let e=ef?0:5*Math.sin(.0014*tM),t=50+-10*tJ+0+(ef?0:4*Math.cos(.0011*tM)),r=20+-8*t0+0+e;b.current.style.left=`${tf(t,16,84)}%`,b.current.style.top=`${tf(r,8,70)}%`,b.current.style.opacity=String(.35+.65*G)}if(R.current){let e=tf((tM-1500)/700,0,1);R.current.style.opacity="0",R.current.style.transform=`translateX(${-170+410*e}%) rotate(16deg)`}if(P.current){let e=!ef&&tM>980&&tM<1700?Math.sin(tf((tM-980)/720,0,1)*Math.PI):0;P.current.style.opacity=String(e)}if(U.current){let e=!ef&&tM>=1580&&tM<=2460;U.current.style.opacity=e?"1":"0",U.current.style.left=`${100*tf((tM-1600)/800,0,1)}%`}if(L.current.forEach((e,t)=>{if(!e)return;let r=ef?{lit:1,hot:0}:function(e,t){if(t<1600)return{lit:0,hot:0};if(t>2500)return{lit:1,hot:0};let r=tf((t-1600)/760,0,1)-(e+.5)/4,n=t>2280?1-tf((t-2280)/220,0,1):1;if(r<-.04)return{lit:0,hot:0};let a=(r<.12?th(r/.12):Math.max(0,1-(r-.12)/.34))*n;return{lit:tf(r/.06,0,1),hot:a}}(t,tM),n=r.hot,a=Math.round(236+19*n),i=Math.round(220+12*n),o=Math.round(186+-10*n);e.style.opacity=String(r.lit),e.style.color=`rgb(${a}, ${i}, ${o})`,e.style.textShadow=n>.04?`0 0 ${6+12*n}px rgba(255, 220, 160, ${n.toFixed(3)})`:"none",e.style.transform=`translate3d(0, ${(-(5*n)).toFixed(2)}px, 0) scale(${(1+.055*n).toFixed(4)})`,e.dataset.heat=n.toFixed(3)}),T.current){let e=tF>=0?tM-tF:9999,t=e>=0&&e<520?Math.sin(tf(e/520,0,1)*Math.PI):0,r=ef?0:.14*(tM>2900);T.current.style.opacity=String(Math.max(r,.8*t)),T.current.style.transform=`translate(-50%, -52%) rotate(${(ef?0:.004*tM).toFixed(2)}deg)`}if(w.current){let e=tF>=0?tM-tF:-1,t=e>=0&&e<640;w.current.style.opacity=t?String(1-e/640):"0",w.current.style.transform=`translate(-50%, -50%) scale(${t?.35+8.15*th(e/640):.2})`}let j=tU?"portal":A?"sg":tr?"suck":tS>.04?"charge":tM<2900?"intro":"idle";if(ea.dataset.phase=j,ea.dataset.ms=String(Math.round(tM)),ea.dataset.portal=tP.toFixed(3),S.current){let e="idle"===j&&!tr&&tS<.02&&tM>5400,t=.38+.62*(.5+.5*Math.sin(.0032*tM));S.current.style.opacity=e?String(t):"0"}if(h.current&&ef&&tU&&(h.current.style.opacity=String(1-th(tP))),u.current&&N.current)if(ef&&tU)u.current.style.opacity=String(1-th(tP)),N.current.style.opacity="0";else if(tU){var H;let e=ea.getBoundingClientRect(),t=.5*Math.hypot(e.width,e.height)+36,r=(H=.16*e.width)+(t-H)*th(tP),n=`radial-gradient(circle at 50% 50%, transparent ${r-10}px, rgba(0,0,0,0.72) ${r}px, #000 ${r+14}px)`;u.current.style.maskImage=n,u.current.style.setProperty("-webkit-mask-image",n),N.current.style.width=`${2*r}px`,N.current.style.height=`${2*r}px`,N.current.style.opacity=String(.95*Math.sin(tf(tP,0,1)*Math.PI))}else u.current.style.maskImage="none",u.current.style.setProperty("-webkit-mask-image","none"),N.current.style.opacity="0";for(let e=t6.length-1;e>=0;e-=1){let t=tM-t6[e].born;if(t>480){t6[e].el.remove(),t6.splice(e,1);continue}let r=t/480,n=1-(1-r)*(1-r);t6[e].el.style.opacity=String(Math.pow(1-r,1.7)),t6[e].el.style.transform=`translate(-50%, -50%) scale(${.45+17.55*n})`}if(A&&(u.current&&(u.current.style.opacity=String(1-_),u.current.style.visibility=_>=.999?"hidden":""),W.current)){let e=7/540*(ea.clientWidth||390)*(1-th((g-2.12)/1.08)),t=_>.001&&e>1.2?`blur(${e.toFixed(2)}px)`:"none";W.current.style.backdropFilter=t,W.current.style.setProperty("-webkit-backdrop-filter",t)}tU&&tP>=1&&t8(),eW&&t8()},rs=e=>{if(!tE||tR||document.hidden)return;let t=tA?tf(e-tA,0,100):16.7;tA=e,ru(t),tb=window.requestAnimationFrame(rs)},rc=()=>{tE&&!tR&&(window.cancelAnimationFrame(tb),document.hidden&&(e8(!1),eo()),document.hidden||(tA=0,tb=window.requestAnimationFrame(rs)))};ea.addEventListener("pointerdown",ri,{passive:!1}),ea.addEventListener("pointermove",ro,{passive:!1}),ea.addEventListener("pointerup",rl),ea.addEventListener("pointercancel",rl),document.addEventListener("visibilitychange",rc),!window.DeviceOrientationEvent||"requestPermission"in window.DeviceOrientationEvent||window.addEventListener("deviceorientation",ra);let rf={pause(){tR=!0,window.cancelAnimationFrame(tb)},resume(){tR=!1,tA=0,tb=window.requestAnimationFrame(rs)},seek(e){tM=e,tP=0,tU=!1,tS=0,t_=!1,tC=e>=2400,tF=-1,ru(0)},step(e){ru(e)},pointer(e,t,r){let n={clientX:t,clientY:r,pointerId:1,preventDefault(){}};"down"===e?ri(n):"move"===e?ro(n):rl(n)},read:()=>({phase:ea.dataset.phase??"intro",sim:tM,portal:tP,charge:tS,heats:[...tz],rings:[0,1,2].map(e=>td(e,tM)+tW[e]),press:+(tM<tN),poke:[...tK],webgl:eM.webgl,frameMs:t2,fps:t2>0?1e3/t2:0}),benchmark(){eM.resize(),ru(0);let e=performance.now();for(let e=0;e<40;e+=1)ru(0),eM.sync?.();return t2=(performance.now()-e)/40,ea.dataset.frameMs=t2.toFixed(2),ea.dataset.fps=t2>0?(1e3/t2).toFixed(1):"0",tM=2900*!!ef,tP=0,tU=!1,tS=0,tW[0]=tW[1]=tW[2]=0,tX[0]=tX[1]=tX[2]=0,tC=!1,tF=-1,ru(0),t2}};window.__splash=rf;let rh=()=>{if(tE){eM.resize(),ru(0),ru(0);try{D(!1,0)}catch{}ea.dataset.cue=A(),delete ea.dataset.boot,eR("splash"),tR||(tA=0,tb=window.requestAnimationFrame(rs))}};return Promise.race([Promise.all([(()=>{try{let e=L.current[0],t=e?getComputedStyle(e).fontFamily:"";return t&&document.fonts?.load?document.fonts.load(`300 64px ${t}`,"MODE").then(()=>void 0):Promise.resolve()}catch{return Promise.resolve()}})().catch(()=>void 0),(eM.ready??Promise.resolve()).catch(()=>void 0)]).then(()=>document.fonts?.ready??Promise.resolve()),new Promise(e=>window.setTimeout(e,3500))]).then(()=>{tE&&(tb=window.requestAnimationFrame(rh))}),()=>{tE=!1,tR=!0,window.cancelAnimationFrame(tb),ea.removeEventListener("pointerdown",ri),ea.removeEventListener("pointermove",ro),ea.removeEventListener("pointerup",rl),ea.removeEventListener("pointercancel",rl),document.removeEventListener("visibilitychange",rc),window.removeEventListener("deviceorientation",ra),window.__splash===rf&&delete window.__splash,eM.dispose(),e7(),eo(),eH(),q()}},[a]),(0,r.useEffect)(()=>{X.current=i},[i]),(0,t.jsxs)("div",{ref:o,className:"splash-frame","data-splash":"medallion","data-lab":a?"1":"0","data-phase":"intro","data-boot":"pending",onContextMenu:e=>e.preventDefault(),children:[(0,t.jsx)("div",{ref:W,"aria-hidden":!0,style:{position:"absolute",inset:0,pointerEvents:"none"}}),(0,t.jsx)("div",{ref:u,className:"splash-veil",children:(0,t.jsx)("canvas",{ref:s,className:"splash-sky","aria-hidden":!0})}),(0,t.jsx)("div",{ref:c,className:"ignition","aria-hidden":!0}),(0,t.jsx)("div",{ref:f,className:"slit","aria-hidden":!0}),(0,t.jsx)("div",{ref:T,className:"godrays","aria-hidden":!0}),(0,t.jsxs)("div",{ref:h,className:"medallion",children:[[0,1,2].map(e=>(0,t.jsxs)("div",{className:"ring-rig",ref:t=>{m.current[e]=t},children:[(0,t.jsx)("div",{className:"ring-spin",ref:t=>{x.current[e]=t},children:(0,t.jsx)(tT,{radius:0===e?97:1===e?91:94,ticks:0===e,numerals:1===e})}),(0,t.jsx)("i",{className:"ring-flash",ref:t=>{v.current[e]=t},"aria-hidden":!0})]},e)),(0,t.jsx)("div",{ref:y,className:"ring-touch","aria-hidden":!0,children:(0,t.jsx)("i",{})}),(0,t.jsx)("div",{ref:w,className:"shock","aria-hidden":!0}),(0,t.jsxs)("div",{ref:E,className:"sphere",children:[(0,t.jsxs)("div",{className:"sphere-glass",children:[(0,t.jsx)("div",{ref:P,className:"caustic"}),(0,t.jsx)("div",{ref:b,className:"spec"}),(0,t.jsx)("div",{ref:R,className:"sweep"}),(0,t.jsx)("div",{ref:U,className:"scan"})]}),(0,t.jsx)("i",{className:"sphere-rim","aria-hidden":!0}),(0,t.jsx)("div",{ref:F,className:"mode-word","aria-label":"MODE",children:tl.map((e,r)=>(0,t.jsx)("span",{className:"mode-letter",ref:e=>{L.current[r]=e},children:e},e))})]})]}),(0,t.jsx)("div",{ref:N,className:"iris","aria-hidden":!0}),(0,t.jsx)("p",{ref:S,className:"enter-hint",children:"HOLD TO ENTER"}),(0,t.jsx)("div",{ref:C,className:"ripple-layer","aria-hidden":!0})]})},"markSplashDone",0,tc,"splashAlreadyDone",0,function(){if(window.__MODE_SPLASH_DONE)return!0;try{return"1"===sessionStorage.getItem("mode-splash-done")}catch{return!1}}],70023)}]);
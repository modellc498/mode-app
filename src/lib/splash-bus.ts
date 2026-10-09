/**
 * Build 31 splash master bus (PC GPU/audio diagnosis fix). No imports, so the offline audio proof
 * (fix31proof/audio) renders through this exact module in an OfflineAudioContext.
 *
 * Why it was quiet and gritty (diagnosis): every file sat at its own -1 dBTP with no headroom, so any overlap
 * (hum + W3 + WD4) summed to 1.29 FS and the tanh knee above 0.9 FS distorted it; 70-95% of the energy was
 * below 300 Hz, which a phone speaker drops, so the part you could hear was 8-15 dB under normal app loudness.
 *
 * Chain: sources -> input trim (-6 dB per-file headroom) -> 90 Hz high-pass (4th-order Butterworth: the
 * sub-bass a phone cannot play and that only ate headroom) -> 7.5 kHz low-pass (Q 0.5) -> makeup gain ->
 * stereo-linked lookahead peak limiter (5 ms lookahead, smooth attack inside the lookahead, 160 ms release,
 * -1.5 dBFS ceiling) -> speakers. The limiter only shaves the summed peaks; it never clips. If the worklet
 * cannot load (old WebKit) the bus falls back to unity makeup and the old soft knee (build 30 behaviour).
 */

export const BUS_TRIM = 0.5; // -6 dB per-file headroom at the bus input
export const BUS_MAKEUP_DB = 6.0; // makeup before the limiter (tuned by fix31proof/audio)
export const BUS_HPF_HZ = 90;
export const BUS_CEILING_DB = -1.5;

export const LIMITER_SOURCE = `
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
`;

type WorkletCtor = new (context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) => AudioWorkletNode;

export type SplashBus = {
  input: GainNode;
  makeup: GainNode;
  /** Resolves true once the lookahead limiter is in the chain (false: soft-knee fallback). */
  ready: Promise<boolean>;
  limiter: AudioWorkletNode | null;
};

function softKnee(context: BaseAudioContext) {
  const knee = context.createWaveShaper();
  const N = 4096;
  const curve = new Float32Array(N);
  const T = 0.9;
  for (let i = 0; i < N; i += 1) {
    const x = (i / (N - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= T ? a : T + (1 - T) * Math.tanh((a - T) / (1 - T));
    curve[i] = Math.sign(x) * y;
  }
  knee.curve = curve;
  knee.oversample = "4x";
  return knee;
}

/**
 * Build the bus into `destination`. `workletCtor` is the AudioWorkletNode constructor of the realm that owns
 * the context (the quiet iframe); `blobUrl` makes the module URL in that realm.
 */
export function buildSplashBus(
  context: BaseAudioContext,
  destination: AudioNode,
  workletCtor?: WorkletCtor | null,
  moduleUrl?: (source: string) => string,
): SplashBus {
  const input = context.createGain();
  input.gain.value = BUS_TRIM;
  const hp1 = context.createBiquadFilter();
  hp1.type = "highpass";
  hp1.frequency.value = BUS_HPF_HZ;
  hp1.Q.value = 0.5412; // 4th-order Butterworth = Q 0.541 + Q 1.307
  const hp2 = context.createBiquadFilter();
  hp2.type = "highpass";
  hp2.frequency.value = BUS_HPF_HZ;
  hp2.Q.value = 1.3066;
  const air = context.createBiquadFilter();
  air.type = "lowpass";
  air.frequency.value = 7500;
  air.Q.value = 0.5;
  const makeup = context.createGain();
  // Until the limiter is in (or if it never loads), -3 dB into the soft knee: build 31 raised the tap, poke and
  // enter levels by 1-3 dB for the limiter, so the fallback must not push them into the knee.
  makeup.gain.value = (1 / BUS_TRIM) * 0.71;
  const knee = softKnee(context);
  input.connect(hp1);
  hp1.connect(hp2);
  hp2.connect(air);
  air.connect(makeup);
  makeup.connect(knee);
  knee.connect(destination);
  const bus: SplashBus = { input, makeup, limiter: null, ready: Promise.resolve(false) };
  const worklet = (context as BaseAudioContext & { audioWorklet?: AudioWorklet }).audioWorklet;
  if (!worklet || !workletCtor) return bus;
  let url = "";
  try {
    url = moduleUrl ? moduleUrl(LIMITER_SOURCE) : URL.createObjectURL(new Blob([LIMITER_SOURCE], { type: "text/javascript" }));
  } catch {
    return bus;
  }
  bus.ready = worklet
    .addModule(url)
    .then(() => {
      const node = new workletCtor(context, "mode-limiter", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: "explicit",
        processorOptions: { ceilingDb: BUS_CEILING_DB, lookahead: 0.005, release: 0.16 },
      });
      makeup.disconnect();
      makeup.connect(node);
      node.connect(destination);
      try {
        knee.disconnect();
      } catch {
        /* gone */
      }
      makeup.gain.value = Math.pow(10, BUS_MAKEUP_DB / 20);
      bus.limiter = node;
      return true;
    })
    .catch(() => false);
  return bus;
}

/**
 * Genesis live voice: Google Gemini Live API through Firebase AI Logic.
 * Mic -> 16 kHz PCM16 (100 ms chunks) -> LiveSession.sendAudioRealtime;
 * Gemini's server VAD finds the pauses; her 24 kHz PCM audio plays back-to-back
 * with a small lead; an `interrupted` message (or you starting to talk) stops
 * playback (barge-in). Transcripts both ways feed the conversation.
 * No key in the app: Firebase AI Logic proxies Gemini for this Firebase app.
 */
import { LiveMapper, notice, type ConvAction, type LiveMessage, type Notice } from "@/lib/genesis/conversation";
import { quietAudioContextCtor } from "@/lib/splash-audio";

const IN_RATE = 16000;
const OUT_RATE = 24000;
const CHUNK = IN_RATE / 10; // 100 ms
const LEAD = 0.15;

/** The bits of firebase/ai's LiveSession the engine uses (tests pass a fake). */
export type LiveSessionLike = {
  sendAudioRealtime(blob: { mimeType: string; data: string }): Promise<void>;
  send(request: string, turnComplete?: boolean): Promise<void>;
  receive(): AsyncGenerator<LiveMessage | { type: string }>;
  close(): Promise<void>;
  isClosed?: boolean;
};

export type VoiceOptions = {
  /** Opens the Gemini Live session with Genesis' instructions (connectGeminiLive). */
  connect: () => Promise<LiveSessionLike>;
  dispatch: (a: ConvAction) => void;
  /** 0..1, written every frame: her output level while speaking, your mic level otherwise. */
  level: { current: number };
};

export class VoiceError extends Error {
  constructor(public readonly notice: Notice) {
    super(notice.text);
  }
}

function micNotice(err: unknown): Notice {
  const name = (err as { name?: string })?.name || "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return notice("mic-denied");
  return notice("no-mic");
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64Pcm16(b64: string): Float32Array {
  const bin = atob(b64);
  const n = bin.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    out[i] = v / 32768;
  }
  return out;
}

/** Linear resampler, streaming (position -1 is the last sample of the previous chunk). */
export class Resampler {
  private pos = 0;
  private last = 0;
  constructor(private readonly from: number, private readonly to: number) {}
  push(input: Float32Array): Float32Array {
    if (this.from === this.to || !input.length) return input;
    const step = this.from / this.to;
    const get = (i: number) => (i < 0 ? this.last : input[i]);
    const out: number[] = [];
    let p = this.pos;
    while (p < input.length - 1) {
      const i = Math.floor(p);
      const f = p - i;
      const a = get(i);
      out.push(a + (get(i + 1) - a) * f);
      p += step;
    }
    this.pos = p - input.length;
    this.last = input[input.length - 1];
    return Float32Array.from(out);
  }
}

const WORKLET = `
class GenesisMic extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("genesis-mic", GenesisMic);
`;

export class GenesisVoice {
  private ctx: AudioContext | null = null;
  private session: LiveSessionLike | null = null;
  private mapper = new LiveMapper();
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private outGain: GainNode | null = null;
  private outMeter: AnalyserNode | null = null;
  private inMeter: AnalyserNode | null = null;
  private playing = new Set<AudioBufferSourceNode>();
  private nextAt = 0;
  private pending: Float32Array[] = [];
  private pendingLen = 0;
  private early: string[] = [];
  private raf = 0;
  private open = false;
  private ended = false;
  private responseDone = true;
  private resampler: Resampler | null = null;

  constructor(private readonly o: VoiceOptions) {}

  get live() {
    return this.open && !this.ended;
  }

  /** Call from the tap handler: the AudioContext must be created inside the gesture. */
  async start(): Promise<void> {
    const Ctx: typeof AudioContext | undefined =
      typeof window !== "undefined"
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctx || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new VoiceError(notice("no-mic"));
    }
    // Build 30 (iOS "Now Playing" popup): a page-level context in a document whose audio session is
    // "play-and-record" (mic capture) is Now Playing eligible, so iOS showed "127.0.0.1" with a pause button.
    // The context lives in the splash's quiet same-origin frame (microphone policy off -> never eligible);
    // the mic stream is still captured by this page. Falls back to the page's own context if that fails.
    let Quiet: typeof AudioContext | null = null;
    try {
      Quiet = quietAudioContextCtor() as typeof AudioContext | null;
    } catch {
      Quiet = null;
    }
    try {
      this.ctx = Quiet ? new Quiet() : new Ctx();
    } catch {
      this.ctx = new Ctx();
    }
    void this.ctx.resume().catch(() => undefined);
    this.o.dispatch({ type: "voice/connecting" });

    const micP = navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      .then(
        (s) => s,
        (err) => {
          throw new VoiceError(micNotice(err));
        },
      );
    const sessionP = this.o.connect();
    let stream: MediaStream;
    let session: LiveSessionLike;
    try {
      [stream, session] = await Promise.all([micP, sessionP]);
    } catch (err) {
      void micP.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => undefined);
      void sessionP.then((s) => s.close()).catch(() => undefined);
      this.teardown();
      throw err;
    }
    if (this.ended) {
      stream.getTracks().forEach((t) => t.stop());
      void session.close().catch(() => undefined);
      return;
    }
    this.stream = stream;
    this.session = session;
    if (Quiet && this.ctx) {
      // A cross-document context must accept this page's mic stream; if the engine refuses, use the page's context.
      try {
        this.ctx.createMediaStreamSource(stream).disconnect();
      } catch {
        void this.ctx.close().catch(() => undefined);
        this.ctx = new Ctx();
        void this.ctx.resume().catch(() => undefined);
      }
    }
    await this.startCapture(stream);
    this.startPlaybackGraph();
    this.open = true;
    this.o.dispatch({ type: "voice/open" });
    for (const b64 of this.early.splice(0)) this.sendAudio(b64);
    void this.listen(session);
    this.meter();
  }

  private async startCapture(stream: MediaStream) {
    const ctx = this.ctx!;
    const src = ctx.createMediaStreamSource(stream);
    this.inMeter = ctx.createAnalyser();
    this.inMeter.fftSize = 512;
    src.connect(this.inMeter);
    this.resampler = new Resampler(ctx.sampleRate, IN_RATE);
    const onFrame = (f: Float32Array) => this.onMic(f);
    let node: AudioNode | null = null;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const w = new AudioWorkletNode(ctx, "genesis-mic");
        w.port.onmessage = (e) => onFrame(e.data as Float32Array);
        node = w;
      } catch {
        node = null;
      }
    }
    if (!node) {
      const sp = ctx.createScriptProcessor(2048, 1, 1);
      sp.onaudioprocess = (e) => onFrame(new Float32Array(e.inputBuffer.getChannelData(0)));
      node = sp;
    }
    // Keep the capture node pulled without hearing yourself.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    this.nodes.push(src, node, mute);
  }

  private startPlaybackGraph() {
    const ctx = this.ctx!;
    this.outGain = ctx.createGain();
    this.outMeter = ctx.createAnalyser();
    this.outMeter.fftSize = 512;
    this.outGain.connect(this.outMeter);
    this.outMeter.connect(ctx.destination);
  }

  private onMic(frame: Float32Array) {
    if (this.ended || !this.resampler) return;
    const pcm = this.resampler.push(frame);
    this.pending.push(pcm);
    this.pendingLen += pcm.length;
    while (this.pendingLen >= CHUNK) {
      const out = new Int16Array(CHUNK);
      let filled = 0;
      while (filled < CHUNK) {
        const head = this.pending[0];
        const take = Math.min(CHUNK - filled, head.length);
        for (let i = 0; i < take; i++) {
          const s = Math.max(-1, Math.min(1, head[i]));
          out[filled + i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        filled += take;
        if (take === head.length) this.pending.shift();
        else this.pending[0] = head.subarray(take);
      }
      this.pendingLen -= CHUNK;
      const b64 = toBase64(new Uint8Array(out.buffer));
      if (this.open && this.session) {
        this.sendAudio(b64);
      } else if (this.early.length < 30) {
        this.early.push(b64); // up to 3 s buffered before the socket opens
      }
    }
  }

  private sendAudio(b64: string) {
    this.session?.sendAudioRealtime({ mimeType: `audio/pcm;rate=${IN_RATE}`, data: b64 }).catch(() => undefined);
  }

  /** Reads Gemini Live messages until the session ends. */
  private async listen(session: LiveSessionLike) {
    try {
      for await (const raw of session.receive()) {
        if (this.ended) return;
        const m = raw as LiveMessage;
        if (m.type === "goingAwayNotice") continue;
        // You started talking over her, or the server says she was interrupted: barge-in.
        if (m.interrupted || (m.inputTranscription?.text && this.playing.size)) this.stopPlayback();
        for (const p of m.modelTurn?.parts ?? []) {
          if (p.inlineData?.data && p.inlineData.mimeType?.startsWith("audio/")) {
            this.responseDone = false;
            const rate = Number(p.inlineData.mimeType.match(/rate=(\d+)/)?.[1]) || OUT_RATE;
            this.play(fromBase64Pcm16(p.inlineData.data), rate);
          }
        }
        for (const a of this.mapper.map(m)) this.o.dispatch(a);
        if (m.turnComplete || m.interrupted) {
          this.responseDone = true;
          this.checkIdle();
        }
      }
      if (!this.ended) {
        this.teardown();
        this.o.dispatch({ type: "voice/end" });
      }
    } catch {
      if (this.ended) return;
      this.teardown();
      this.o.dispatch({ type: "voice/fail", notice: notice(navigator.onLine === false ? "offline" : "unreachable") });
    }
  }

  private play(samples: Float32Array, rate = OUT_RATE) {
    const ctx = this.ctx;
    if (!ctx || !this.outGain || !samples.length) return;
    const buf = ctx.createBuffer(1, samples.length, rate);
    buf.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.outGain);
    const now = ctx.currentTime;
    if (this.nextAt < now + 0.02) this.nextAt = now + LEAD;
    src.start(this.nextAt);
    this.nextAt += buf.duration;
    this.playing.add(src);
    src.onended = () => {
      this.playing.delete(src);
      this.checkIdle();
    };
  }

  private checkIdle() {
    if (this.responseDone && this.playing.size === 0 && !this.ended) this.o.dispatch({ type: "voice/playback-done" });
  }

  /** Barge-in: drop everything queued. */
  stopPlayback() {
    for (const s of this.playing) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* not started */
      }
    }
    this.playing.clear();
    this.nextAt = 0;
  }

  /** Typed text inside a live voice session. */
  sendText(text: string): boolean {
    if (!this.open || !this.session) return false;
    this.stopPlayback();
    this.session.send(text, true).catch(() => undefined);
    return true;
  }

  private meter() {
    const buf = new Float32Array(512);
    const rms = (a: AnalyserNode | null) => {
      if (!a) return 0;
      a.getFloatTimeDomainData(buf);
      let s = 0;
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      return Math.sqrt(s / buf.length);
    };
    const tick = () => {
      if (this.ended) return;
      const out = Math.min(1, rms(this.outMeter) * 4);
      const inp = Math.min(1, rms(this.inMeter) * 3);
      const target = this.playing.size ? out : inp * 0.6;
      this.o.level.current += (target - this.o.level.current) * 0.35;
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** End voice: closes the socket, releases the mic, stops audio. */
  stop() {
    if (this.ended) return;
    this.teardown();
    this.o.dispatch({ type: "voice/end" });
  }

  private teardown() {
    this.ended = true;
    this.open = false;
    cancelAnimationFrame(this.raf);
    this.o.level.current = 0;
    this.stopPlayback();
    void this.session?.close().catch(() => undefined);
    this.session = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    for (const n of this.nodes) {
      try {
        n.disconnect();
      } catch {
        /* gone */
      }
    }
    this.nodes = [];
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}

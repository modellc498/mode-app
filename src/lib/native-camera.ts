export type NativeZoomKind = "lens" | "hardware";

export type NativeCameraReady = {
  lenses: string[];
  zoomMin: number;
  zoomMax: number;
  maxVideo: "4K" | "1440p" | "1080p";
  zoomKind: NativeZoomKind;
  /** On-screen stops in "×" (0.5 = ultra wide), chosen natively from the phone's real lenses. */
  stops: number[];
  /** Name of the iOS capture device in use, e.g. "Back Triple Camera". */
  device: string;
};

export type NativeCapture = {
  url: string;
  type: "image" | "video";
  width: number;
  height: number;
  quality: string;
  zoomKind: NativeZoomKind;
};

/** Native lens state (mobile/src/NativeLens.tsx LensStatus). */
export type NativeCameraStatus = {
  permission: "granted" | "denied" | "undetermined";
  canAskAgain: boolean;
  mic: "granted" | "denied" | "undetermined";
  phase: "waiting" | "starting" | "ready" | "error" | "capturing";
  message?: string;
  mediaType?: "image" | "video";
};

type Chunk = {
  action: "chunk";
  id: string;
  seq: number;
  data: string;
  done: boolean;
  mime: string;
  width: number;
  height: number;
  quality: string;
  zoomKind: NativeZoomKind;
  mediaType: "image" | "video";
};

const chunks = new Map<string, string[]>();

export function isNativeShell() {
  return typeof window !== "undefined" && Boolean((window as Window & { __MODE_NATIVE__?: boolean }).__MODE_NATIVE__);
}

/**
 * Build 28: while the native camera is open, WebKit's audio session must allow recording. The splash asks WebKit
 * for "playback"; any Web Audio sound during a clip would then switch the app's shared AVAudioSession back to
 * playback and cut the microphone out from under the AVCaptureSession (the clip fails). "play-and-record" while
 * the camera is open, "playback" (loudspeaker) again when it closes.
 */
function setWebAudioSession(type: "playback" | "play-and-record") {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== type) session.type = type;
  } catch {
    /* older WebKit */
  }
}

export function postCamera(action: string, extra: Record<string, unknown> = {}) {
  if (action === "open") setWebAudioSession("play-and-record");
  else if (action === "close") setWebAudioSession("playback");
  const rn = (window as Window & { ReactNativeWebView?: { postMessage: (body: string) => void } }).ReactNativeWebView;
  rn?.postMessage(JSON.stringify({ source: "mode", kind: "camera", action, ...extra }));
}

function b64ToBlob(b64: string, mime: string) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function bindNativeCamera(
  onReady: (info: NativeCameraReady) => void,
  onCapture: (media: NativeCapture) => void,
  onStatus?: (status: NativeCameraStatus) => void,
) {
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<Record<string, unknown>>).detail;
    if (!detail || typeof detail.action !== "string") return;
    if (detail.action === "status") {
      const perm = detail.permission;
      const mic = detail.mic;
      const phase = detail.phase;
      onStatus?.({
        permission: perm === "granted" || perm === "denied" ? perm : "undetermined",
        canAskAgain: detail.canAskAgain !== false,
        mic: mic === "granted" || mic === "denied" ? mic : "undetermined",
        phase:
          phase === "starting" || phase === "ready" || phase === "error" || phase === "capturing" ? phase : "waiting",
        message: typeof detail.message === "string" ? detail.message : undefined,
        mediaType: detail.mediaType === "video" ? "video" : detail.mediaType === "image" ? "image" : undefined,
      });
      return;
    }
    if (detail.action === "ready") {
      onReady({
        lenses: Array.isArray(detail.lenses) ? (detail.lenses as string[]) : [],
        zoomMin: Number(detail.zoomMin ?? 0),
        zoomMax: Number(detail.zoomMax ?? 1),
        maxVideo: detail.maxVideo === "4K" || detail.maxVideo === "1440p" ? detail.maxVideo : "1080p",
        zoomKind: detail.zoomKind === "lens" ? "lens" : "hardware",
        stops: Array.isArray(detail.stops) ? (detail.stops as unknown[]).map(Number).filter((n) => n > 0) : [],
        device: typeof detail.device === "string" ? detail.device : "",
      });
      return;
    }
    if (detail.action === "file" && typeof detail.url === "string") {
      // Build 29: the app serves the capture from its cache on the same local origin; fetch it into a Blob.
      const meta = detail as unknown as Omit<Chunk, "action" | "seq" | "data" | "done">;
      // Build 29 audit: a clip that finishes while the app goes to the background is handed over while the local
      // server restarts on return (App.tsx AppState handler), so a single fetch can miss it; retry a few times.
      const url = detail.url;
      const grab = (attempt: number): Promise<Blob> =>
        fetch(url)
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.blob();
          })
          .catch((err: unknown) => {
            if (attempt >= 4) throw err;
            return new Promise<Blob>((resolve, reject) => {
              window.setTimeout(() => grab(attempt + 1).then(resolve, reject), 400 * (attempt + 1));
            });
          });
      void grab(0)
        .then((raw) => {
          if (raw.size < 1) throw new Error("empty file");
          const blob = raw.type === meta.mime ? raw : new Blob([raw], { type: meta.mime || raw.type || "video/mp4" });
          onCapture({
            url: URL.createObjectURL(blob),
            type: meta.mediaType === "image" ? "image" : "video",
            width: meta.width,
            height: meta.height,
            quality: meta.quality,
            zoomKind: meta.zoomKind === "lens" ? "lens" : "hardware",
          });
        })
        .catch((err: unknown) => {
          onStatus?.({
            permission: "granted",
            canAskAgain: true,
            mic: "granted",
            phase: "error",
            message: `The capture did not reach the app (${err instanceof Error ? err.message : "load failed"}).`,
          });
        });
      return;
    }
    if (detail.action !== "chunk") return;
    const chunk = detail as unknown as Chunk;
    const parts = chunks.get(chunk.id) ?? [];
    parts[chunk.seq] = chunk.data;
    chunks.set(chunk.id, parts);
    if (!chunk.done) return;
    chunks.delete(chunk.id);
    const blob = b64ToBlob(parts.join(""), chunk.mime || "video/mp4");
    onCapture({
      url: URL.createObjectURL(blob),
      type: chunk.mediaType === "image" ? "image" : "video",
      width: chunk.width,
      height: chunk.height,
      quality: chunk.quality,
      zoomKind: chunk.zoomKind === "lens" ? "lens" : "hardware",
    });
  };
  window.addEventListener("mode-native-camera", onEvent);
  return () => window.removeEventListener("mode-native-camera", onEvent);
}

export type ZoomKind = "lens" | "hardware" | "digital";

export type CaptureProfile = {
  width: number;
  height: number;
  label: "4K" | "1440p" | "1080p";
  bitrate: number;
};

/** Highest first. Portrait sensors may answer with the axes swapped; pixel count is what we keep. */
export const CAPTURE_LADDER: CaptureProfile[] = [
  { width: 3840, height: 2160, label: "4K", bitrate: 28_000_000 },
  { width: 2560, height: 1440, label: "1440p", bitrate: 12_000_000 },
  { width: 1920, height: 1080, label: "1080p", bitrate: 8_000_000 },
];

export type ZoomRange = { min: number; max: number; step: number };
export type LensRole = "ultra" | "wide" | "tele";
export type LensMap = Partial<Record<LensRole, string>>;

type ZoomCaps = { min?: number; max?: number; step?: number };

export function labelForPixels(width: number, height: number): CaptureProfile["label"] | `${number}×${number}` {
  const px = Math.max(0, width) * Math.max(0, height);
  if (px >= 3840 * 2160 * 0.85) return "4K";
  if (px >= 2560 * 1440 * 0.85) return "1440p";
  if (px >= 1920 * 1080 * 0.85) return "1080p";
  if (width < 16 || height < 16) return "0×0";
  return `${Math.round(width)}×${Math.round(height)}`;
}

export function bitrateFor(width: number, height: number): number {
  const px = Math.max(0, width) * Math.max(0, height);
  if (px >= 3840 * 2160 * 0.85) return 28_000_000;
  if (px >= 2560 * 1440 * 0.85) return 12_000_000;
  if (px >= 1920 * 1080 * 0.85) return 8_000_000;
  return 4_000_000;
}

export function lensRole(label: string): LensRole | "other" {
  const text = label.toLowerCase();
  if (/ultra[\s-]?wide|0\.5\s*x|built-in ultra/.test(text)) return "ultra";
  if (/telephoto|\btele\b|\b[23]\s*x\b|built-in tele/.test(text)) return "tele";
  if (/wide|back|rear|environment|front|facetime|camera/.test(text)) return "wide";
  return "other";
}

export function mapLenses(devices: Array<{ kind: string; label: string; deviceId: string }>): LensMap {
  const map: LensMap = {};
  for (const device of devices) {
    if (device.kind !== "videoinput" || !device.label) continue;
    const role = lensRole(device.label);
    if (role === "other" || map[role]) continue;
    map[role] = device.deviceId;
  }
  return map;
}

export function readZoomRange(track: MediaStreamTrack | undefined | null): ZoomRange | null {
  if (!track || typeof track.getCapabilities !== "function") return null;
  const caps = track.getCapabilities() as MediaTrackCapabilities & { zoom?: ZoomCaps };
  const zoom = caps?.zoom;
  if (!zoom || typeof zoom.max !== "number") return null;
  const min = typeof zoom.min === "number" ? zoom.min : 1;
  if (zoom.max <= min + 0.04) return null;
  const step = typeof zoom.step === "number" && zoom.step > 0 ? zoom.step : 0.1;
  return { min, max: zoom.max, step };
}

export function stopsFor(lenses: LensMap, range: ZoomRange | null): number[] {
  const stops: number[] = [];
  if (lenses.ultra || (range && range.min <= 0.6)) stops.push(0.5);
  stops.push(1);
  // Only stops a real lens or hardware zoom can reach. No cropped "2×".
  if (lenses.tele || (range && range.max >= 1.8)) stops.push(2);
  if (range && range.max >= 2.6) stops.push(3);
  return stops;
}

export function nearestStop(stops: number[], value: number): number {
  return stops.reduce((best, stop) => (Math.abs(stop - value) < Math.abs(best - value) ? stop : best), stops[0] ?? 1);
}

/** Apply a hardware zoom. Returns the factor the track reports, or null when the track cannot zoom. */
export async function applyHardwareZoom(track: MediaStreamTrack, value: number): Promise<number | null> {
  const range = readZoomRange(track);
  if (!range) return null;
  const target = Math.min(range.max, Math.max(range.min, value));
  const attempts: MediaTrackConstraints[] = [
    { advanced: [{ zoom: target } as MediaTrackConstraintSet] },
    { zoom: target } as MediaTrackConstraints,
  ];
  let applied = false;
  for (const constraints of attempts) {
    try {
      await track.applyConstraints(constraints);
      applied = true;
      break;
    } catch {
      /* try the next shape */
    }
  }
  if (!applied) return null;
  const settings = track.getSettings() as MediaTrackSettings & { zoom?: number };
  if (typeof settings.zoom === "number") {
    const slack = Math.max(0.2, range.step * 2);
    if (Math.abs(settings.zoom - target) > slack) return null;
    return settings.zoom;
  }
  return target;
}

export function recorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const list = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4;codecs=avc1", "video/mp4"];
  return list.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? "";
}

function trackSize(track: MediaStreamTrack | undefined) {
  const settings = (track?.getSettings?.() ?? {}) as MediaTrackSettings;
  const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities;
  return {
    width: settings.width || 0,
    height: settings.height || 0,
    maxW: caps.width?.max || settings.width || 0,
    maxH: caps.height?.max || settings.height || 0,
  };
}

export async function openBestStream(opts: {
  facing: "user" | "environment";
  deviceId?: string;
}): Promise<{ stream: MediaStream; width: number; height: number; label: string }> {
  let best: { stream: MediaStream; width: number; height: number; pixels: number } | null = null;
  let lastError: unknown;
  for (const profile of CAPTURE_LADDER) {
    const video: MediaTrackConstraints = {
      facingMode: opts.facing,
      width: { ideal: profile.width },
      height: { ideal: profile.height },
      frameRate: { ideal: 30 },
    };
    if (opts.deviceId) video.deviceId = { exact: opts.deviceId };
    try {
      const stream = await openWithAudio(video);
      const size = trackSize(stream.getVideoTracks()[0]);
      const pixels = size.width * size.height;
      if (!best || pixels >= best.pixels) {
        best?.stream.getTracks().forEach((item) => item.stop());
        best = { stream, width: size.width, height: size.height, pixels };
      } else {
        stream.getTracks().forEach((item) => item.stop());
      }
      const maxPx = Math.max(0, size.maxW) * Math.max(0, size.maxH);
      const filled = pixels >= profile.width * profile.height * 0.8;
      const atCap = maxPx > 0 && pixels + 64 >= maxPx;
      if (best && (filled || atCap)) {
        return {
          stream: best.stream,
          width: best.width,
          height: best.height,
          label: String(labelForPixels(best.width, best.height)),
        };
      }
    } catch (err) {
      lastError = err;
      // Denied / no camera: smaller profiles will fail the same way, so stop instead of re-asking.
      const name = (err as { name?: string } | null)?.name;
      if (name === "NotAllowedError" || name === "SecurityError" || name === "NotFoundError") break;
    }
  }
  if (best) {
    return {
      stream: best.stream,
      width: best.width,
      height: best.height,
      label: String(labelForPixels(best.width, best.height)),
    };
  }
  throw lastError instanceof Error ? lastError : new Error("camera");
}

async function openWithAudio(video: MediaTrackConstraints) {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true, video });
  } catch {
    return navigator.mediaDevices.getUserMedia({ audio: false, video });
  }
}

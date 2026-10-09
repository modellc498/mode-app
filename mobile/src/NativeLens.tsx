import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";

export type LensCommand = {
  id: number;
  action: "zoom" | "zoomBy" | "photo" | "start" | "stop" | "facing" | "permission" | "flash";
  value?: number;
  facing?: "back" | "front";
};

/**
 * What the native lens is doing, sent to the web camera so it never shows live
 * controls over a black screen. permission: the iOS camera grant
 * ("undetermined" until the user answers the system prompt). phase: "waiting" (no
 * grant yet), "starting" (CameraView mounted, session not ready), "ready", "error",
 * "capturing" (a shot is being handed to the web view).
 */
export type LensStatus = {
  permission: "granted" | "denied" | "undetermined";
  canAskAgain: boolean;
  mic: "granted" | "denied" | "undetermined";
  phase: "waiting" | "starting" | "ready" | "error" | "capturing";
  message?: string;
  mediaType?: "image" | "video";
};

/** If the capture session has not reported ready by then, tell the web it failed. */
const START_TIMEOUT_MS = 6000;
/** Build 28: a clip is never stopped before this (a stop before the first frames fails with "no data captured"). */
const MIN_CLIP_MS = 700;
/** Build 28: pause before the one automatic retry (lets the session finish its 1080p / audio reconfiguration). */
const RETRY_MS = 600;
/**
 * Build 29: after the device, lens, facing or quality changes, the capture session is rebuilt on its own queue
 * (input swap, preset change). A clip or photo started inside that window fails, so captures wait it out.
 */
const SETTLE_MS = 450;
/** Build 29: the longest a capture waits for the session to settle before trying anyway. */
const SETTLE_MAX_WAIT_MS = 1500;
// Build 29: NO audio-session calls from JS while the lens is open. Build 28 called expo-audio's setAudioModeAsync
// (playAndRecord + mixWithOthers) right before every clip and on open, while WebKit and the capture session each
// set their own configuration: every rewrite of the shared AVAudioSession mid-capture re-plumbs the microphone and
// AVCaptureMovieFileOutput aborts the clip. The patched expo-camera now owns the audio session while it records
// (patches/expo-camera+57.0.6.patch: ensureCaptureAudioSession / prepareForRecording).

export type LensCapture = {
  /** file:// URI of the capture in the app cache (App.tsx serves it to the WebView, then deletes it). */
  uri: string;
  mime: string;
  width: number;
  height: number;
  quality: "4K" | "1440p" | "1080p";
  zoomKind: "lens" | "hardware";
  mediaType: "image" | "video";
};

/** expo-camera (patched, see patches/expo-camera+*.patch): videoZoomFactor = ZOOM_CEILING ^ zoom. */
const ZOOM_CEILING = 16;
const MAX_DISPLAY = 10;

/**
 * The patched expo-camera appends one "MODE-zoom:<device>|<switch-over factors>|<format max>" entry to the
 * lens list for the device that is running, e.g. "MODE-zoom:Back Triple Camera|2.0,6.0|123.75".
 * Those are AVCaptureDevice.virtualDeviceSwitchOverVideoZoomFactors: on a triple camera the ultra wide is
 * videoZoomFactor 1, the wide lens takes over at the first factor (2) and the telephoto at the last (6 on a
 * 3x telephoto, 10 on a 5x, 4 on a 2x). That is exactly how the stock Camera app labels 0.5x / 1x / 3x.
 */
type ZoomInfo = { device: string; switchOver: number[]; formatMax: number };
const ZOOM_TAG = "MODE-zoom:";

function parseZoomInfo(raw: string[]): ZoomInfo | null {
  const entry = raw.find((name) => name.startsWith(ZOOM_TAG));
  if (!entry) return null;
  const [device, factors, max] = entry.slice(ZOOM_TAG.length).split("|");
  const switchOver = (factors ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 1)
    .sort((a, b) => a - b);
  const formatMax = Number(max);
  return { device: device ?? "", switchOver, formatMax: Number.isFinite(formatMax) && formatMax > 1 ? formatMax : ZOOM_CEILING };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

type Rig = {
  /** Device to hand to `selectedLens`, by its iOS localizedName. undefined = expo default. */
  lens: string | undefined;
  /** videoZoomFactor that reads as "1×" on this device (2 when the device starts on the ultra wide). */
  base: number;
  minDisplay: number;
  maxDisplay: number;
  stops: number[];
  kind: "virtual" | "single";
  /** Native zoom ceiling: videoZoomFactor = ceiling ^ zoom (patched expo-camera: min(format max, 16)). */
  ceiling: number;
};

/**
 * Pick the camera the way the iPhone Camera app does: the virtual multi-lens device, so one
 * continuous zoom crosses ultra wide, wide and telephoto with iOS switching the real lenses.
 * Names are AVCaptureDevice.localizedName: "Back Triple Camera", "Back Dual Wide Camera",
 * "Back Dual Camera", "Back Camera", "Back Ultra Wide Camera", "Back Telephoto Camera", "Front Camera".
 */
function pickRig(raw: string[], facing: "back" | "front"): Rig {
  const rig = pickRigByName(raw.filter((name) => !name.startsWith(ZOOM_TAG)), facing);
  const info = parseZoomInfo(raw);
  // Only trust the measured factors once the chosen device is the one actually running.
  if (!info || !rig.lens || info.device !== rig.lens) return rig;
  const ceiling = Math.min(ZOOM_CEILING, info.formatMax);
  if (rig.kind !== "virtual") return { ...rig, ceiling, maxDisplay: Math.min(rig.maxDisplay, ceiling / rig.base) };
  const sw = info.switchOver;
  const ultraFirst = /triple|dual wide/i.test(rig.lens);
  // Ultra wide first (triple / dual wide): 1x = the first switch-over. Dual (wide + tele): 1x = factor 1.
  const base = ultraFirst ? sw[0] ?? rig.base : 1;
  const teleFactor = ultraFirst ? (sw.length > 1 ? sw[sw.length - 1] : 0) : sw[0] ?? 0;
  const tele = teleFactor > 0 ? round1(teleFactor / base) : 0;
  const stops = ultraFirst ? [round1(1 / base), 1] : [1];
  // Stock app: a 2x stop on phones whose telephoto is longer than 2x, then the telephoto itself.
  if (tele >= 2.9 || (!tele && ultraFirst)) stops.push(2);
  if (tele > 1) stops.push(tele);
  const maxDisplay = Math.max(stops[stops.length - 1], Math.min(MAX_DISPLAY, round1(ceiling / base)));
  return { ...rig, base, ceiling, minDisplay: stops[0], maxDisplay, stops };
}

function pickRigByName(lenses: string[], facing: "back" | "front"): Rig {
  const find = (re: RegExp) => lenses.find((name) => re.test(name));
  if (facing === "back") {
    const triple = find(/triple/i);
    if (triple) return { lens: triple, base: 2, minDisplay: 0.5, maxDisplay: 8, stops: [0.5, 1, 2, 3], kind: "virtual", ceiling: ZOOM_CEILING };
    const dualWide = find(/dual wide/i);
    if (dualWide) return { lens: dualWide, base: 2, minDisplay: 0.5, maxDisplay: 8, stops: [0.5, 1, 2], kind: "virtual", ceiling: ZOOM_CEILING };
    const dual = find(/dual/i);
    if (dual) return { lens: dual, base: 1, minDisplay: 1, maxDisplay: MAX_DISPLAY, stops: [1, 2, 3], kind: "virtual", ceiling: ZOOM_CEILING };
  }
  const plain = lenses.find((name) => !/ultra|tele|dual|triple|truedepth|lidar/i.test(name));
  return { lens: plain, base: 1, minDisplay: 1, maxDisplay: 8, stops: [1, 2], kind: "single", ceiling: ZOOM_CEILING };
}

/** "2×" on screen → expo-camera's 0-1 zoom on the chosen device. */
function zoomFor(rig: Rig, display: number) {
  const clamped = Math.max(rig.minDisplay, Math.min(rig.maxDisplay, display));
  const factor = Math.max(1, clamped * rig.base);
  return Math.max(0, Math.min(1, Math.log(factor) / Math.log(rig.ceiling)));
}

export type LensReady = {
  lenses: string[];
  zoomKind: "lens" | "hardware";
  maxVideo: LensCapture["quality"];
  /** On-screen zoom stops (0.5 = ultra wide) and the pinch range, in "×" as the Camera app shows them. */
  stops: number[];
  minDisplay: number;
  maxDisplay: number;
  device: string;
};

function qualitySize(quality: LensCapture["quality"]) {
  if (quality === "4K") return { width: 3840, height: 2160 };
  if (quality === "1440p") return { width: 2560, height: 1440 };
  return { width: 1920, height: 1080 };
}

export function NativeLens({
  facing,
  command,
  onReady,
  onCapture,
  onStatus,
}: {
  facing: "back" | "front";
  command: LensCommand | null;
  onReady: (info: LensReady) => void;
  onCapture: (shot: LensCapture) => void;
  onStatus?: (status: LensStatus) => void;
}) {
  const camera = useRef<CameraView>(null);
  // Build 28 recording state: when the clip started, whether the user already let go, and the one retry.
  const rec = useRef({ at: 0, stopWanted: false, stopTimer: null as ReturnType<typeof setTimeout> | null, active: false });
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [lenses, setLenses] = useState<string[]>([]);
  const [display, setDisplay] = useState(1);
  const [quality, setQuality] = useState<LensCapture["quality"]>("4K");
  const [phase, setPhase] = useState<LensStatus["phase"]>("waiting");
  // Build 28: the real device flash. value 0 = off, 1 = on, 2 = auto (photo); video uses the torch while recording.
  const [flash, setFlash] = useState<"off" | "on" | "auto">("off");
  const flashRef = useRef(flash);
  flashRef.current = flash;
  const [torch, setTorch] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  // Build 29: when the capture session last changed shape (device / lens / facing / quality), and a photo in flight.
  const settledAt = useRef(0);
  const photoBusy = useRef(false);
  const statusRef = useRef(onStatus);
  statusRef.current = onStatus;
  const rig = pickRig(lenses, facing);
  const rigRef = useRef(rig);
  rigRef.current = rig;
  const seen = useRef(0);
  const readyRef = useRef(onReady);
  const captureRef = useRef(onCapture);
  readyRef.current = onReady;
  captureRef.current = onCapture;
  const zoomKind: "lens" | "hardware" = rig.kind === "virtual" ? "lens" : "hardware";
  const zoomKindRef = useRef(zoomKind);
  zoomKindRef.current = zoomKind;

  // Flipping cameras starts again at 1×.
  useEffect(() => {
    setLenses([]);
    setDisplay(1);
  }, [facing]);

  // Build 29: every change that rebuilds the capture session pushes the "settled" time out.
  useEffect(() => {
    settledAt.current = Date.now() + SETTLE_MS;
  }, [facing, rig.lens, quality, phase]);

  /** Resolves once the session has had SETTLE_MS since its last rebuild (bounded by SETTLE_MAX_WAIT_MS). */
  function whenSettled(): Promise<void> {
    const wait = Math.min(SETTLE_MAX_WAIT_MS, Math.max(0, settledAt.current - Date.now()));
    return wait > 0 ? new Promise((resolve) => setTimeout(resolve, wait)) : Promise.resolve();
  }

  /** Build 29: the exact native error plus the lens state, shown in the web "Camera paused" card. */
  function describe(err: unknown, fallback: string) {
    const code = err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
    const text = err instanceof Error ? err.message : typeof err === "string" ? err : fallback;
    const where = `[${facing} ${rigRef.current.lens ?? "default"} ${quality} mic:${micPerm?.granted ? "on" : micPerm?.status ?? "?"}]`;
    return `${code && !text.includes(code) ? `${code}: ` : ""}${text} ${where}`;
  }

  // Build 23 asked for camera and microphone at the same moment and rendered nothing (no
  // message, no retry) when the camera grant was missing. Ask for the camera first, the
  // microphone only once the camera is granted, and report every state to the web.
  useEffect(() => {
    if (!camPerm) return;
    if (!camPerm.granted) {
      if (camPerm.canAskAgain && camPerm.status === "undetermined") void requestCam();
      return;
    }
    if (micPerm && !micPerm.granted && micPerm.canAskAgain && micPerm.status === "undetermined") void requestMic();
  }, [camPerm, micPerm, requestCam, requestMic]);

  const granted = Boolean(camPerm?.granted);
  useEffect(() => {
    setPhase(granted ? "starting" : "waiting");
    setFailure(undefined);
  }, [granted]);

  // Watchdog: a mounted CameraView that never reports ready is a failure the user must see.
  useEffect(() => {
    if (phase !== "starting") return;
    const timer = setTimeout(() => {
      setPhase("error");
      setFailure("The camera did not start.");
    }, START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    statusRef.current?.({
      permission: camPerm?.granted ? "granted" : camPerm?.status === "denied" ? "denied" : "undetermined",
      canAskAgain: camPerm?.canAskAgain ?? true,
      mic: micPerm?.granted ? "granted" : micPerm?.status === "denied" ? "denied" : "undetermined",
      phase,
      message: failure,
    });
  }, [camPerm?.granted, camPerm?.status, camPerm?.canAskAgain, micPerm?.granted, micPerm?.status, phase, failure]);

  const fail = (message: string) => {
    setPhase("error");
    setFailure(message);
  };

  useEffect(() => {
    readyRef.current({
      lenses: lenses.filter((name) => !name.startsWith(ZOOM_TAG)),
      zoomKind,
      maxVideo: quality,
      stops: rig.stops,
      minDisplay: rig.minDisplay,
      maxDisplay: rig.maxDisplay,
      device: rig.lens ?? "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lenses, quality, rig.lens, rig.stops.join(",")]);

  useEffect(() => {
    if (!command || command.id === seen.current) return;
    seen.current = command.id;
    const r = rigRef.current;
    if (command.action === "zoom" && typeof command.value === "number") {
      setDisplay(Math.max(r.minDisplay, Math.min(r.maxDisplay, command.value)));
      return;
    }
    if (command.action === "zoomBy" && typeof command.value === "number") {
      const step = command.value > 0 ? 1.25 : 0.8;
      setDisplay((d) => Math.max(r.minDisplay, Math.min(r.maxDisplay, d * step)));
      return;
    }
    if (command.action === "flash") {
      setFlash(command.value === 2 ? "auto" : command.value ? "on" : "off");
      return;
    }
    if (command.action === "permission") {
      void requestCam().then((next) => {
        if (next.granted) void requestMic();
      });
      return;
    }
    if (command.action === "photo") {
      if (!camera.current) {
        fail("The camera is not ready yet.");
        return;
      }
      if (photoBusy.current || rec.current.active) return; // one capture at a time (expo-camera rejects overlaps)
      photoBusy.current = true;
      // The session stays in video mode (4K preset), so a photo is the 3840x2160 sensor frame:
      // full Story resolution, a few MB instead of a 12-48 MP file pushed through the bridge.
      void whenSettled()
        .then(() => {
          const cam = camera.current;
          if (!cam) throw new Error("The camera closed before the photo.");
          return cam.takePictureAsync({ quality: 0.9, exif: false });
        })
        .then((pic) => {
          if (!pic?.uri) throw new Error("No photo came back from the camera.");
          statusRef.current?.({ ...lastStatus(), phase: "capturing", mediaType: "image" });
          captureRef.current({
            uri: pic.uri,
            mime: "image/jpeg",
            width: pic.width ?? qualitySize(quality).height,
            height: pic.height ?? qualitySize(quality).width,
            quality,
            zoomKind: zoomKindRef.current,
            mediaType: "image",
          });
          setPhase("ready");
        })
        .catch((err: unknown) => fail(describe(err, "The photo did not save.")))
        .finally(() => {
          photoBusy.current = false;
        });
      return;
    }
    if (command.action === "start") {
      if (!camera.current) {
        fail("The camera is not ready yet.");
        return;
      }
      if (rec.current.active || photoBusy.current) return; // a clip (or photo) is already in flight
      rec.current.active = true;
      rec.current.stopWanted = false;
      rec.current.at = Date.now();
      void whenSettled().then(() => {
        // released while we waited for the session: nothing to record
        if (rec.current.stopWanted) {
          rec.current.active = false;
          setPhase("ready");
          statusRef.current?.({ ...lastStatus(), phase: "ready" });
          return;
        }
        void startClip(0);
      });
      return;
    }
    if (command.action === "stop") {
      stopClip();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, quality]);

  // Build 29 audit: the app going to the background mid-clip. expo-camera stops the session (the movie output
  // finalizes what it has); ask for the stop explicitly too, so a clip never waits for a release that the
  // backgrounded WebView cannot send, and never auto-retries while the app is not active.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "background" || !rec.current.active) return;
      rec.current.stopWanted = true;
      if (rec.current.stopTimer) clearTimeout(rec.current.stopTimer);
      rec.current.stopTimer = null;
      camera.current?.stopRecording();
    });
    return () => sub.remove();
  }, []);

  // Build 28 video. Build 27 failed with CameraRecordingFailedException (AVCaptureMovieFileOutput reported an
  // error, swallowed by expo-camera). Causes covered here: (1) the app's audio session left in "playback" (the
  // splash's category) - the mic input of the capture session needs playAndRecord, so it is set before every clip
  // (defaultToSpeaker, so nothing moves to the earpiece); (2) a release before the movie output wrote its first
  // frames (AVErrorNoDataCaptured) - a stop is held until the clip is at least MIN_CLIP_MS long; (3) a 4K preset
  // the device cannot encode - drop to 1080p for good and retry once automatically; (4) a session hiccup right
  // at the start - re-assert the audio session, reconfigure and retry once while the finger is still down.
  async function startClip(attempt: number) {
    const cam = camera.current;
    if (!cam) return;
    rec.current.at = Date.now();
    if (attempt > 0) rec.current.stopWanted = false;
    rec.current.active = true;
    // Flash on + video = the torch lights the clip. The torch is a device setting (lockForConfiguration), not a
    // session reconfiguration, so it is safe while recording; it goes on just before the clip starts.
    if (flashRef.current === "on") setTorch(true);
    const size = qualitySize(quality);
    cam
      .recordAsync({ maxDuration: 60 })
      .then(async (clip) => {
        rec.current.active = false;
        setTorch(false);
        if (!clip?.uri) throw new Error("No clip came back from the camera.");
        statusRef.current?.({ ...lastStatus(), phase: "capturing", mediaType: "video" });
        captureRef.current({
          uri: clip.uri,
          mime: "video/mp4",
          width: size.height,
          height: size.width,
          quality,
          zoomKind: zoomKindRef.current,
          mediaType: "video",
        });
        setPhase("ready");
      })
      .catch((err: unknown) => {
        rec.current.active = false;
        setTorch(false);
        const message = describe(err, "The clip did not record.");
        const early = Date.now() - rec.current.at < 2500;
        if (quality === "4K") setQuality("1080p"); // the next try (and every later clip) records at 1080p
        if (attempt === 0 && early && !rec.current.stopWanted && AppState.currentState === "active") {
          // still held: reconfigure and record again once, quietly
          setTimeout(() => {
            if (!rec.current.stopWanted && AppState.currentState === "active") void startClip(1);
            else fail(`${message}`);
          }, RETRY_MS);
          return;
        }
        fail(`${message}`);
      });
  }

  function stopClip() {
    if (!rec.current.active) return;
    rec.current.stopWanted = true;
    if (rec.current.stopTimer) clearTimeout(rec.current.stopTimer);
    const wait = Math.max(0, rec.current.at + MIN_CLIP_MS - Date.now());
    rec.current.stopTimer = setTimeout(() => {
      rec.current.stopTimer = null;
      camera.current?.stopRecording();
    }, wait);
  }

  function lastStatus(): LensStatus {
    return {
      permission: camPerm?.granted ? "granted" : camPerm?.status === "denied" ? "denied" : "undetermined",
      canAskAgain: camPerm?.canAskAgain ?? true,
      mic: micPerm?.granted ? "granted" : micPerm?.status === "denied" ? "denied" : "undetermined",
      phase,
    };
  }

  if (!camPerm?.granted) return <View style={styles.fill} />;

  return (
    <CameraView
      ref={camera}
      style={styles.fill}
      facing={facing}
      mode="video"
      flash={facing === "back" ? flash : "off"}
      enableTorch={torch && facing === "back"}
      zoom={zoomFor(rig, display)}
      selectedLens={rig.lens}
      videoQuality={quality === "4K" ? "2160p" : "1080p"}
      videoBitrate={quality === "4K" ? 20_000_000 : 8_000_000}
      animateShutter={false}
      mute={micPerm?.granted ? false : true}
      onCameraReady={() => {
        setPhase("ready");
        setFailure(undefined);
        void camera.current?.getAvailableLensesAsync().then((next) => setLenses(next)).catch(() => undefined);
      }}
      onAvailableLensesChanged={({ lenses: next }) => setLenses(next)}
      onMountError={({ message }) => {
        // A 4K preset the device cannot run: fall back to 1080p once, otherwise surface the error.
        if (quality === "4K") {
          setQuality("1080p");
          return;
        }
        fail(message || "The camera could not start.");
      }}
    />
  );
}

const styles = StyleSheet.create({
  // Edge to edge: the preview covers the whole screen, under the status bar and home indicator.
  // Transparent: the lens sits under the WebView; the web camera draws its own states on top.
  fill: { ...StyleSheet.absoluteFill, backgroundColor: "transparent" },
});

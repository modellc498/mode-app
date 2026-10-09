import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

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

export type LensCapture = {
  b64: string;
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
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [lenses, setLenses] = useState<string[]>([]);
  const [display, setDisplay] = useState(1);
  const [quality, setQuality] = useState<LensCapture["quality"]>("4K");
  const [phase, setPhase] = useState<LensStatus["phase"]>("waiting");
  const [flash, setFlash] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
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
      setFlash(Boolean(command.value));
      return;
    }
    if (command.action === "permission") {
      void requestCam().then((next) => {
        if (next.granted) void requestMic();
      });
      return;
    }
    if (command.action === "photo") {
      const cam = camera.current;
      if (!cam) {
        fail("The camera is not ready yet.");
        return;
      }
      // The session stays in video mode (4K preset), so a photo is the 3840x2160 sensor frame:
      // full Story resolution, a few MB instead of a 12-48 MP file pushed through the bridge.
      cam
        .takePictureAsync({ quality: 0.9, exif: false })
        .then(async (pic) => {
          if (!pic?.uri) throw new Error("No photo came back from the camera.");
          statusRef.current?.({ ...lastStatus(), phase: "capturing", mediaType: "image" });
          const b64 = await FileSystem.readAsStringAsync(pic.uri, { encoding: FileSystem.EncodingType.Base64 });
          captureRef.current({
            b64,
            mime: "image/jpeg",
            width: pic.width ?? qualitySize(quality).height,
            height: pic.height ?? qualitySize(quality).width,
            quality,
            zoomKind: zoomKindRef.current,
            mediaType: "image",
          });
          void FileSystem.deleteAsync(pic.uri, { idempotent: true }).catch(() => undefined);
          setPhase("ready");
        })
        .catch((err: unknown) => fail(err instanceof Error ? err.message : "The photo did not save."));
      return;
    }
    if (command.action === "start") {
      const cam = camera.current;
      if (!cam) {
        fail("The camera is not ready yet.");
        return;
      }
      const size = qualitySize(quality);
      // Build 23 flipped the CameraView from picture to video mode in this same tick, so
      // recordAsync ran before the movie output existed and failed silently. The session now
      // lives in video mode, so recording starts on the press.
      void cam
        .recordAsync({ maxDuration: 60 })
        .then(async (clip) => {
          if (!clip?.uri) throw new Error("No clip came back from the camera.");
          statusRef.current?.({ ...lastStatus(), phase: "capturing", mediaType: "video" });
          const b64 = await FileSystem.readAsStringAsync(clip.uri, { encoding: FileSystem.EncodingType.Base64 });
          captureRef.current({
            b64,
            mime: "video/mp4",
            width: size.height,
            height: size.width,
            quality,
            zoomKind: zoomKindRef.current,
            mediaType: "video",
          });
          void FileSystem.deleteAsync(clip.uri, { idempotent: true }).catch(() => undefined);
          setPhase("ready");
        })
        .catch((err: unknown) => fail(err instanceof Error ? err.message : "The clip did not record."));
      return;
    }
    if (command.action === "stop") {
      camera.current?.stopRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, quality]);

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
      flash={flash ? "on" : "off"}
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

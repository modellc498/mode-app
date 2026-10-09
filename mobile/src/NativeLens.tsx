import { File } from "expo-file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  usePhotoOutput,
  useVideoOutput,
  type CameraDevice,
  type CameraRef,
  type Constraint,
  type Recorder,
} from "react-native-vision-camera";

/**
 * Build 31: the story camera, rebuilt on react-native-vision-camera 5 (Nitro, AVFoundation).
 *
 * Why the rebuild: build 30 (expo-camera 57 + our patches) ran the capture session in expo-camera's "video" mode
 * at the hd4K3840x2160 session preset and took stills from that same session. expo-camera drives photo and video
 * resolution through the one AVCaptureSession.sessionPreset (expo/expo#38756, fixed only "per mode" in #38757),
 * and its photo path asks for photoOutput.maxPhotoDimensions with HEVC + balanced prioritization; with the 4K
 * preset on a virtual (triple) camera that request fails inside AVFoundation and expo-camera throws away the real
 * NSError (CameraPhotoCapture.swift:130 rejects with a bare CameraImageCaptureException). Clips failed the same way
 * earlier (CameraRecordingFailedException, CameraVideoRecording.swift:126) while three owners fought over the
 * shared AVAudioSession.
 *
 * What this does instead:
 * - ONE session with three explicit outputs (preview, photo, video). No session preset: VisionCamera negotiates a
 *   single device format that supports BOTH outputs (1080p video + full-sensor 16:9 stills), so a photo never has
 *   to come out of a 4K video preset.
 * - The back camera is the virtual multi-lens device (ultra wide + wide + tele when present). 1x is the device's
 *   first lens switch-over factor, so 0.5x / 1x / 2x / 3x / 5x are exactly the Camera app's stops.
 * - Photo flash = AVCapturePhotoSettings.flashMode (only when the device has a flash); video "flash" = the torch,
 *   switched on right before the clip starts and off after it ends.
 * - Microphone: asked for only the first time a clip is recorded (moment of use). The mic input is in the session
 *   only when the grant exists; a denied mic records silent clips instead of failing.
 * - Audio session: JavaScript never touches it while the lens is open. AVCaptureSession configures the app's audio
 *   session itself when the mic is attached (the iOS default); App.tsx puts "playback" back only after the lens
 *   closes.
 * - Every native failure keeps its real message (AVFoundation domain/code text from VisionCamera) and is shown in
 *   the web "Camera paused" card with the lens state.
 */

export type LensCommand = {
  id: number;
  action: "zoom" | "zoomBy" | "photo" | "start" | "stop" | "facing" | "permission" | "flash";
  value?: number;
  facing?: "back" | "front";
};

/**
 * What the native lens is doing, sent to the web camera so it never shows live controls over a black screen.
 * permission: the iOS camera grant ("undetermined" until the user answers the system prompt). phase: "waiting"
 * (no grant yet), "starting" (session configuring), "ready", "error", "capturing" (a shot is being handed over).
 */
export type LensStatus = {
  permission: "granted" | "denied" | "undetermined";
  canAskAgain: boolean;
  mic: "granted" | "denied" | "undetermined";
  phase: "waiting" | "starting" | "ready" | "error" | "capturing";
  message?: string;
  mediaType?: "image" | "video";
};

export type LensCapture = {
  /** file:// URI of the capture in the app's temp folder (App.tsx serves it to the WebView, then deletes it). */
  uri: string;
  mime: string;
  width: number;
  height: number;
  quality: "4K" | "1440p" | "1080p";
  zoomKind: "lens" | "hardware";
  mediaType: "image" | "video";
};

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

/** If the session has not started by then, tell the web it failed (with whatever the session reported). */
const START_TIMEOUT_MS = 8000;
/** A clip is never stopped before this (a stop before the first frames fails with "no data captured"). */
const MIN_CLIP_MS = 700;
/** Story clips are capped like before. */
const MAX_CLIP_S = 60;
/** Clips are 1080p: every iPhone records it on every lens, with photos from the same format. */
const VIDEO_QUALITY: LensCapture["quality"] = "1080p";
const VIDEO_BITRATE = 10_000_000;
const MAX_DISPLAY = 10;

const round1 = (n: number) => Math.round(n * 10) / 10;

type Rig = {
  /** zoom factor (AVCaptureDevice.videoZoomFactor) that reads as "1×" on this device. */
  base: number;
  minDisplay: number;
  maxDisplay: number;
  stops: number[];
  kind: "virtual" | "single";
  minZoom: number;
  maxZoom: number;
};

/**
 * The Camera app's zoom stops from the device's real lens switch-over factors. On a triple camera the ultra wide is
 * zoom 1, the wide takes over at the first factor (2) and the telephoto at the last (6 on a 3x tele, 10 on a 5x,
 * 4 on a 2x), so 1x = factor 2, 3x/5x = last factor / 2.
 */
export function rigFor(
  device: Pick<CameraDevice, "isVirtualDevice" | "zoomLensSwitchFactors" | "minZoom" | "maxZoom"> & {
    physicalTypes: string[];
  },
): Rig {
  const minZoom = device.minZoom > 0 ? device.minZoom : 1;
  const maxZoom = device.maxZoom > minZoom ? device.maxZoom : minZoom * 8;
  const sw = [...(device.zoomLensSwitchFactors ?? [])].filter((n) => Number.isFinite(n) && n > 1).sort((a, b) => a - b);
  const virtual = device.isVirtualDevice && device.physicalTypes.length > 1;
  if (!virtual) {
    const maxDisplay = Math.max(2, Math.min(8, round1(maxZoom / minZoom)));
    return { base: minZoom, minDisplay: 1, maxDisplay, stops: [1, 2], kind: "single", minZoom, maxZoom };
  }
  const ultraFirst = device.physicalTypes.includes("ultra-wide-angle");
  const base = ultraFirst ? sw[0] ?? 2 : minZoom;
  const teleFactor = ultraFirst ? (sw.length > 1 ? sw[sw.length - 1] : 0) : sw[0] ?? 0;
  const tele = teleFactor > 0 ? round1(teleFactor / base) : 0;
  const stops = ultraFirst ? [round1(minZoom / base), 1] : [1];
  // Camera app: a 2x stop on phones whose telephoto is longer than 2x (or that have none), then the telephoto.
  if (tele >= 2.9 || (!tele && ultraFirst)) stops.push(2);
  if (tele > 1) stops.push(tele);
  const maxDisplay = Math.max(stops[stops.length - 1], Math.min(MAX_DISPLAY, round1(maxZoom / base)));
  return { base, minDisplay: stops[0], maxDisplay, stops, kind: "virtual", minZoom, maxZoom };
}

/** "2×" on screen → the device zoom factor, inside the device's range. */
export function zoomFactorFor(rig: Rig, display: number) {
  const clamped = Math.max(rig.minDisplay, Math.min(rig.maxDisplay, display));
  return Math.max(rig.minZoom, Math.min(rig.maxZoom, clamped * rig.base));
}

function errorText(err: unknown, fallback: string) {
  if (err instanceof Error && err.message) return err.message.replace(/^Error:\s*/, "");
  if (typeof err === "string" && err) return err;
  return fallback;
}

function toFileUri(path: string) {
  return path.startsWith("file://") ? path : `file://${path}`;
}

function fileSize(uri: string) {
  try {
    const file = new File(uri);
    return file.exists ? file.size ?? 0 : 0;
  } catch {
    return 0;
  }
}

function permissionOf(status: string): LensStatus["permission"] {
  if (status === "authorized") return "granted";
  if (status === "denied" || status === "restricted") return "denied";
  return "undetermined";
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
  const camera = useRef<CameraRef>(null);
  const cam = useCameraPermission();
  const mic = useMicrophonePermission();
  const micGranted = mic.hasPermission;

  // Devices: the back virtual multi-lens camera (as many of ultra wide / wide / tele as the phone has), the front
  // default camera. Both hooks always run (hook order); the facing picks one.
  const back = useCameraDevice("back", { physicalDevices: ["ultra-wide-angle", "wide-angle", "telephoto"] });
  const front = useCameraDevice("front");
  const device = facing === "front" ? front ?? back : back ?? front;

  // Outputs. Photo: JPEG (the WebView shows it as is), 16:9 full sensor width. Video: 1080p H.264 .mp4, with the
  // microphone only when it is granted (a new output = one session reconfiguration, once, after the grant).
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.UHD_16_9,
    containerFormat: "jpeg",
    quality: 0.9,
    qualityPrioritization: "balanced",
  });
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    enableAudio: micGranted,
    fileType: "mp4",
    targetBitRate: VIDEO_BITRATE,
  });
  const outputs = useMemo(() => [photoOutput, videoOutput], [photoOutput, videoOutput]);
  // The video size wins the format negotiation (photos then come at that format's largest still); 30 fps.
  const constraints = useMemo<Constraint[]>(() => [{ resolutionBias: videoOutput }, { fps: 30 }], [videoOutput]);

  const physicalTypes = useMemo(() => (device ? device.physicalDevices.map((d) => String(d.type)) : []), [device]);
  const rig = useMemo(
    () =>
      device
        ? rigFor({
            isVirtualDevice: device.isVirtualDevice,
            zoomLensSwitchFactors: device.zoomLensSwitchFactors,
            minZoom: device.minZoom,
            maxZoom: device.maxZoom,
            physicalTypes,
          })
        : null,
    [device, physicalTypes],
  );
  const rigRef = useRef(rig);
  rigRef.current = rig;
  const deviceName = device?.localizedName ?? "no camera";
  const hasFlash = Boolean(device?.hasFlash);
  const hasTorch = Boolean(device?.hasTorch);
  const zoomKind: "lens" | "hardware" = rig?.kind === "virtual" ? "lens" : "hardware";

  const [display, setDisplay] = useState(1);
  const [flash, setFlash] = useState<"off" | "on" | "auto">("off");
  const [phase, setPhase] = useState<LensStatus["phase"]>("waiting");
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [appActive, setAppActive] = useState(AppState.currentState !== "background");

  // Session lifecycle: "started" once the AVCaptureSession runs; "configured" bumps after every (re)configuration.
  const started = useRef(false);
  const busy = useRef({ photo: false });
  const rec = useRef({
    recorder: null as Recorder | null,
    active: false,
    startedAt: 0,
    stopWanted: false,
    stopTimer: null as ReturnType<typeof setTimeout> | null,
    backgrounded: false,
  });

  const statusRef = useRef(onStatus);
  statusRef.current = onStatus;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const captureRef = useRef(onCapture);
  captureRef.current = onCapture;

  const lastStatus = useCallback(
    (extra: Partial<LensStatus> = {}): LensStatus => ({
      permission: permissionOf(cam.status),
      canAskAgain: cam.canRequestPermission,
      mic: permissionOf(mic.status),
      phase,
      message: failure,
      ...extra,
    }),
    [cam.status, cam.canRequestPermission, mic.status, phase, failure],
  );
  const lastStatusRef = useRef(lastStatus);
  lastStatusRef.current = lastStatus;

  /** The exact native error plus the lens state, shown in the web "Camera paused" card. */
  const describeRef = useRef<(code: string, err: unknown, fallback: string) => string>(() => "");
  describeRef.current = (code, err, fallback) => {
    const where = `[${facing} ${deviceName} ${VIDEO_QUALITY} mic:${micGranted ? "on" : permissionOf(mic.status) === "denied" ? "off" : "?"}]`;
    return `${code}: ${errorText(err, fallback)} ${where}`;
  };

  const fail = useCallback((message: string) => {
    setPhase("error");
    setFailure(message);
  }, []);

  // Camera permission at the moment of use: the camera screen opened. The microphone waits for the first clip.
  useEffect(() => {
    if (cam.status === "not-determined") void cam.requestPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.status]);

  const granted = cam.hasPermission;
  useEffect(() => {
    if (!granted) started.current = false;
    setPhase(granted ? (device ? "starting" : "error") : "waiting");
    setFailure(granted && !device ? "This iPhone reported no camera for this side." : undefined);
  }, [granted, device]);

  // A new device or a new video output (mic granted) reconfigures the session: hold captures until it is back.
  useEffect(() => {
    if (!granted || !device) return;
    setPhase((p) => (p === "error" ? p : "starting"));
    setDisplay(1);
  }, [granted, device, videoOutput]);

  // Watchdog: a session that never starts is a failure the user must see.
  useEffect(() => {
    if (phase !== "starting" || !appActive) return;
    const timer = setTimeout(() => fail(describeRef.current("ERR_CAMERA_START", null, "The camera did not start.")), START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [phase, appActive, fail]);

  useEffect(() => {
    statusRef.current?.(lastStatus());
  }, [lastStatus]);

  // Zoom stops and range for the web controls.
  useEffect(() => {
    if (!rig || !device) return;
    readyRef.current({
      lenses: device.physicalDevices.length ? device.physicalDevices.map((d) => d.localizedName) : [device.localizedName],
      zoomKind,
      maxVideo: VIDEO_QUALITY,
      stops: rig.stops,
      minDisplay: rig.minDisplay,
      maxDisplay: rig.maxDisplay,
      device: device.localizedName,
    });
  }, [rig, device, zoomKind]);

  // App lifecycle: the session only runs while the app is in front. A clip in progress is finished (not dropped)
  // before iOS stops the camera, so the review opens with what was recorded.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        const r = rec.current;
        if (r.active) {
          r.backgrounded = true;
          r.stopWanted = true;
          if (r.stopTimer) clearTimeout(r.stopTimer);
          r.stopTimer = null;
          void r.recorder?.stopRecording().catch(() => undefined);
        }
        setAppActive(false);
      } else if (state === "active") {
        setAppActive(true);
      }
    });
    return () => sub.remove();
  }, []);

  const markReady = useCallback(() => {
    if (!started.current) return;
    setPhase((p) => (p === "starting" ? "ready" : p));
  }, []);

  async function torch(on: boolean) {
    const controller = camera.current?.controller;
    if (!controller || !hasTorch || facing !== "back") return;
    try {
      await controller.setTorchMode(on ? "on" : "off");
    } catch {
      // The torch is a nicety; never fail a clip over it.
    }
  }

  async function takePhoto() {
    if (busy.current.photo || rec.current.active) return;
    if (phase !== "ready") return;
    busy.current.photo = true;
    try {
      const flashMode = facing === "back" && hasFlash ? flash : "off";
      const photo = await photoOutput.capturePhoto({ flashMode, enableShutterSound: true }, {});
      let path: string;
      let width = 0;
      let height = 0;
      try {
        width = photo.width;
        height = photo.height;
        path = await photo.saveToTemporaryFileAsync();
      } finally {
        photo.dispose();
      }
      const uri = toFileUri(path);
      if (fileSize(uri) < 1) throw new Error("The photo file is empty.");
      statusRef.current?.(lastStatusRef.current({ phase: "capturing", mediaType: "image" }));
      captureRef.current({
        uri,
        mime: "image/jpeg",
        // Sensor buffers are landscape; the JPEG carries its orientation. The app is portrait-only.
        width: Math.min(width, height) || 2160,
        height: Math.max(width, height) || 3840,
        quality: Math.max(width, height) >= 3800 ? "4K" : VIDEO_QUALITY,
        zoomKind,
        mediaType: "image",
      });
    } catch (err) {
      fail(describeRef.current("ERR_PHOTO", err, "The photo did not save."));
    } finally {
      busy.current.photo = false;
    }
  }

  async function startClip() {
    const r = rec.current;
    if (r.active || busy.current.photo || phase !== "ready") return;
    // Microphone at the moment of use: the first hold asks. The system alert ends this touch, so nothing records
    // now; with the answer in, the session adds the mic (granted) or stays silent (denied) and the next hold records.
    if (mic.status === "not-determined") {
      await mic.requestPermission().catch(() => false);
      return;
    }
    r.active = true;
    r.stopWanted = false;
    r.backgrounded = false;
    r.startedAt = Date.now();
    try {
      await videoOutput.setOutputSettings({ codec: "h264" }).catch(() => undefined);
      const recorder = await videoOutput.createRecorder({ maxDuration: MAX_CLIP_S });
      r.recorder = recorder;
      if (flash === "on") await torch(true);
      if (r.stopWanted && !r.backgrounded) {
        // Let go while the recorder was being prepared: nothing to record.
        r.active = false;
        r.recorder = null;
        void torch(false);
        statusRef.current?.(lastStatusRef.current({ phase: "ready" }));
        return;
      }
      await recorder.startRecording(
        (filePath) => {
          r.active = false;
          r.recorder = null;
          void torch(false);
          const uri = toFileUri(filePath);
          if (fileSize(uri) < 1) {
            fail(describeRef.current("ERR_CLIP", null, "The clip file is empty."));
            return;
          }
          deliverClip(uri);
        },
        (error) => {
          r.active = false;
          r.recorder = null;
          void torch(false);
          // Leaving the app mid-clip: AVFoundation usually still wrote a playable file; keep it if it has data.
          const uri = toFileUri(recorder.filePath);
          if (r.backgrounded && fileSize(uri) > 32_000) {
            deliverClip(uri);
            return;
          }
          fail(describeRef.current("ERR_CLIP", error, "The clip did not record."));
        },
      );
      r.startedAt = Date.now();
      if (r.stopWanted) scheduleStop();
    } catch (err) {
      r.active = false;
      r.recorder = null;
      void torch(false);
      if (r.stopWanted && Date.now() - r.startedAt < MIN_CLIP_MS) {
        // A tap-length hold that never really started: no card, back to ready.
        statusRef.current?.(lastStatusRef.current({ phase: "ready" }));
        return;
      }
      fail(describeRef.current("ERR_CLIP_START", err, "The clip did not start."));
    }
  }

  function deliverClip(uri: string) {
    statusRef.current?.(lastStatusRef.current({ phase: "capturing", mediaType: "video" }));
    captureRef.current({
      uri,
      mime: "video/mp4",
      width: 1080,
      height: 1920,
      quality: VIDEO_QUALITY,
      zoomKind,
      mediaType: "video",
    });
  }

  function scheduleStop() {
    const r = rec.current;
    if (r.stopTimer) clearTimeout(r.stopTimer);
    const wait = Math.max(0, r.startedAt + MIN_CLIP_MS - Date.now());
    r.stopTimer = setTimeout(() => {
      r.stopTimer = null;
      void r.recorder?.stopRecording().catch(() => undefined);
    }, wait);
  }

  function stopClip() {
    const r = rec.current;
    if (!r.active) {
      statusRef.current?.(lastStatusRef.current());
      return;
    }
    r.stopWanted = true;
    if (r.recorder?.isRecording) scheduleStop();
    // else: startClip sees stopWanted once the recorder has started (or before it starts) and stops/cancels there.
  }

  const seen = useRef(0);
  useEffect(() => {
    if (!command || command.id === seen.current) return;
    seen.current = command.id;
    const r = rigRef.current;
    switch (command.action) {
      case "zoom":
        if (typeof command.value === "number" && r) setDisplay(Math.max(r.minDisplay, Math.min(r.maxDisplay, command.value)));
        return;
      case "zoomBy":
        if (typeof command.value === "number" && r) {
          const step = command.value > 0 ? 1.25 : 0.8;
          setDisplay((d) => Math.max(r.minDisplay, Math.min(r.maxDisplay, d * step)));
        }
        return;
      case "flash":
        setFlash(command.value === 2 ? "auto" : command.value ? "on" : "off");
        return;
      case "permission":
        void cam.requestPermission();
        return;
      case "photo":
        void takePhoto();
        return;
      case "start":
        void startClip();
        return;
      case "stop":
        stopClip();
        return;
      default:
        return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  if (!granted || !device || !rig) return <View style={styles.fill} />;

  return (
    <Camera
      ref={camera}
      style={styles.fill}
      device={device}
      isActive={appActive}
      outputs={outputs}
      constraints={constraints}
      zoom={zoomFactorFor(rig, display)}
      resizeMode="cover"
      orientationSource="interface"
      allowHapticsAndSystemSoundsPlayback
      onConfigured={markReady}
      onStarted={() => {
        started.current = true;
        setFailure(undefined);
        setPhase((p) => (p === "error" ? p : "ready"));
      }}
      onStopped={() => {
        started.current = false;
      }}
      onError={(error) => {
        const message = errorText(error, "Camera error");
        // Zoom requests outside the momentary range (thermal limits) are clamped by iOS; not worth a card.
        if (/`zoom`/.test(message)) return;
        fail(describeRef.current("ERR_CAMERA_SESSION", error, "The camera stopped."));
      }}
      onInterruptionStarted={(reason) => {
        const r = rec.current;
        if (r.active) {
          r.backgrounded = true;
          r.stopWanted = true;
          void r.recorder?.stopRecording().catch(() => undefined);
        }
        if (reason !== "video-device-not-available-in-background") setPhase((p) => (p === "error" ? p : "starting"));
      }}
      onInterruptionEnded={() => {
        setPhase((p) => (p === "starting" && started.current ? "ready" : p));
      }}
    />
  );
}

const styles = StyleSheet.create({
  // Edge to edge: the preview covers the whole screen, under the status bar and home indicator.
  // Transparent: the lens sits under the WebView; the web camera draws its own states on top.
  fill: { ...StyleSheet.absoluteFill, backgroundColor: "transparent" },
});

import { File } from "expo-file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import {
  Camera,
  CommonResolutions,
  type CameraDevice,
  type CameraSessionConfig,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  usePhotoOutput,
  useVideoOutput,
  type CameraRef,
  type Constraint,
  type Recorder,
} from "react-native-vision-camera";

import { lensDiag } from "./lensDiag";
import { rigFor, zoomFactorFor } from "./lensRig";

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
/**
 * Build 32: the preview view must be in the window (its AVCaptureVideoPreviewLayer added as a sublayer) BEFORE the
 * session gets the device and attaches that layer. VisionCamera 5 adds the layer from a main-queue block
 * (HybridPreviewView.updatePreviewLayer); when the session is configured first, that addSublayer runs on a
 * session-connected layer and can deadlock the main thread against AVFoundation's KVO thread
 * (margelo/react-native-vision-camera#4098, #3356: a permanent freeze on camera open). So: mount the preview with no
 * device, wait for its first layout plus ARM_DELAY_MS, then hand it the device. If layout never reports, arm anyway.
 */
const ARM_DELAY_MS = 260;
const ARM_FALLBACK_MS = 1500;
/** Started but no preview frame by then: shown in the overlay (the preview layer is not receiving frames). */
const PREVIEW_STALL_MS = 3500;
/** The microphone joins this long after the first preview frame (see audioWanted). */
const MIC_AFTER_PREVIEW_MS = 1200;
/** A clip is never stopped before this (a stop before the first frames fails with "no data captured"). */
const MIN_CLIP_MS = 700;
/** Story clips are capped like before. */
const MAX_CLIP_S = 60;
/** Clips are 1080p: every iPhone records it on every lens, with photos from the same format. */
const VIDEO_QUALITY: LensCapture["quality"] = "1080p";
const VIDEO_BITRATE = 10_000_000;

type Phase = LensStatus["phase"];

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
  active = true,
  videoMode = false,
  onReady,
  onCapture,
  onStatus,
}: {
  facing: "back" | "front";
  command: LensCommand | null;
  /** false while the lens is closing (App keeps it mounted a moment so the session stops before teardown). */
  active?: boolean;
  /** The web camera is in video mode: attach the microphone now so the first hold records at once. */
  videoMode?: boolean;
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

  // Build 32: the microphone joins the session only after the preview is live (MIC_AFTER_PREVIEW_MS), or at once in
  // video mode, or at the first hold. Opening the camera then never touches the app's shared AVAudioSession (which
  // the WKWebView's Web Audio and expo-audio also use) while the capture session is starting; a category fight
  // there interrupts the session and the preview stops on its first frame. If adding the mic interrupts the
  // session ("audio-device-in-use-by-another-client"), the mic is dropped for this open so the camera keeps working
  // (clips record silent) and the overlay says so.
  const [audioWanted, setAudioWanted] = useState(videoMode);
  const [audioBlocked, setAudioBlocked] = useState(false);
  useEffect(() => {
    if (videoMode) setAudioWanted(true);
  }, [videoMode]);
  const audioOn = micGranted && audioWanted && !audioBlocked;

  // Outputs. Photo: JPEG (the WebView shows it as is), 16:9 full sensor width. Video: 1080p H.264 .mp4, with the
  // microphone only when it is granted and wanted (a new output = one session reconfiguration).
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.UHD_16_9,
    containerFormat: "jpeg",
    quality: 0.9,
    qualityPrioritization: "balanced",
  });
  const videoOutput = useVideoOutput({
    targetResolution: CommonResolutions.FHD_16_9,
    enableAudio: audioOn,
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
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [appActive, setAppActive] = useState(AppState.currentState !== "background");

  // Phase lives in a ref too: native callbacks (onConfigured, recorder callbacks) read it before React re-renders.
  const phaseRef = useRef<Phase>("waiting");
  const [phase, setPhaseState] = useState<Phase>("waiting");
  const setPhase = useCallback((next: Phase | ((p: Phase) => Phase)) => {
    const value = typeof next === "function" ? next(phaseRef.current) : next;
    if (value !== phaseRef.current) lensDiag.stage(`phase:${value}`);
    phaseRef.current = value;
    lensDiag.set("phase", value);
    setPhaseState(value);
  }, []);

  // Build 32 arming (see ARM_DELAY_MS): the preview view mounts first, the device comes after its first layout.
  const [armed, setArmed] = useState(false);
  const laidOut = useRef(false);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const granted = cam.hasPermission;
  const canRender = granted && Boolean(device) && Boolean(rig);
  const arm = useCallback((why: string) => {
    if (armTimer.current) return;
    armTimer.current = setTimeout(() => {
      lensDiag.stage("armed", why);
      setArmed(true);
    }, why === "layout" ? ARM_DELAY_MS : 0);
  }, []);
  useEffect(() => {
    if (!canRender || armed) return;
    const fallback = setTimeout(() => {
      if (!laidOut.current) lensDiag.error("the preview view never reported a layout; arming anyway");
      arm("fallback");
    }, ARM_FALLBACK_MS);
    return () => clearTimeout(fallback);
  }, [canRender, armed, arm]);
  useEffect(
    () => () => {
      if (armTimer.current) clearTimeout(armTimer.current);
    },
    [],
  );
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      lensDiag.set("view", `${Math.round(width)}x${Math.round(height)}`);
      if (width < 2 || height < 2) {
        lensDiag.error(`the preview view is ${Math.round(width)}x${Math.round(height)} (zero size)`);
        return;
      }
      if (!laidOut.current) {
        laidOut.current = true;
        lensDiag.stage("layout", `${Math.round(width)}x${Math.round(height)}`);
      }
      arm("layout");
    },
    [arm],
  );

  // Session lifecycle: "started" once the AVCaptureSession runs; "configured" bumps after every (re)configuration.
  const started = useRef(false);
  const previewLive = useRef(false);
  const configuredAudio = useRef(false);
  const audioOnRef = useRef(audioOn);
  audioOnRef.current = audioOn;
  const busy = useRef({ photo: false });
  const photoPending = useRef(false);
  const rec = useRef({
    recorder: null as Recorder | null,
    active: false,
    /** A hold arrived before the microphone was in the session: record once the reconfiguration lands. */
    pending: false,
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

  /** The exact native error plus the lens state and the open stages, shown in the web "Camera paused" card. */
  const describeRef = useRef<(code: string, err: unknown, fallback: string) => string>(() => "");
  describeRef.current = (code, err, fallback) => {
    const where = `[${facing} ${deviceName} ${VIDEO_QUALITY} mic:${audioOnRef.current ? "on" : micGranted ? "idle" : permissionOf(mic.status) === "denied" ? "off" : "?"}]`;
    return `${code}: ${errorText(err, fallback)} ${where} ${lensDiag.summary()}`;
  };

  const fail = useCallback(
    (message: string) => {
      lensDiag.error(message);
      lensDiag.healthy(false);
      rec.current.pending = false;
      photoPending.current = false;
      setPhase("error");
      setFailure(message);
    },
    [setPhase],
  );

  // Diagnostics that follow plain values.
  useEffect(() => {
    lensDiag.set("cam", cam.status);
    lensDiag.stage("perm", cam.status);
  }, [cam.status]);
  useEffect(() => {
    lensDiag.set("mic", mic.status);
  }, [mic.status]);
  useEffect(() => {
    lensDiag.set("audio", audioBlocked ? "blocked" : audioOn ? "attached" : micGranted ? "waiting for preview" : "no grant");
  }, [audioOn, micGranted, audioBlocked]);
  useEffect(() => {
    lensDiag.set("app", appActive ? "active" : "background");
  }, [appActive]);
  useEffect(() => {
    if (!device) return;
    lensDiag.set(
      "device",
      `${facing} ${device.localizedName}${device.isVirtualDevice ? ` (${device.physicalDevices.length} lenses)` : ""}`,
    );
    lensDiag.stage("device", device.localizedName);
  }, [device, facing]);

  // Camera permission at the moment of use: the camera screen opened. The microphone waits for the first clip.
  useEffect(() => {
    if (cam.status !== "not-determined") return;
    lensDiag.stage("ask-camera");
    void cam.requestPermission().then(
      (ok) => lensDiag.stage("camera-answer", ok ? "granted" : "denied"),
      (err: unknown) => lensDiag.error(`camera permission request failed: ${errorText(err, "unknown")}`),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.status]);

  useEffect(() => {
    if (!granted) started.current = false;
    setPhase(granted ? (device ? "starting" : "error") : "waiting");
    setFailure(granted && !device ? "This iPhone reported no camera for this side." : undefined);
  }, [granted, device, setPhase]);

  // A new device or a new video output (mic attached) reconfigures the session: hold captures until it is back.
  useEffect(() => {
    if (!granted || !device) return;
    setPhase((p) => (p === "error" ? p : "starting"));
  }, [granted, device, videoOutput, setPhase]);

  const sessionOn = appActive && active && armed;
  useEffect(() => {
    lensDiag.set("active", sessionOn ? "yes" : `no (${!armed ? "arming" : !active ? "closing" : "app in background"})`);
  }, [sessionOn, armed, active]);

  // Watchdog: a session that never starts is a failure the user must see.
  useEffect(() => {
    if (phase !== "starting" || !sessionOn) return;
    const timer = setTimeout(
      () => fail(describeRef.current("ERR_CAMERA_START", null, "The camera did not start.")),
      START_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [phase, sessionOn, fail]);

  // Preview-frame watchdog (diagnostic only): running but no frame on screen.
  useEffect(() => {
    if (phase !== "ready" || previewLive.current) return;
    const timer = setTimeout(() => {
      if (!previewLive.current) lensDiag.error(`session running ${PREVIEW_STALL_MS} ms but no preview frame on screen`);
    }, PREVIEW_STALL_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    statusRef.current?.(lastStatus());
  }, [lastStatus]);

  // The microphone joins once live frames are on screen and nothing is being captured.
  const [previewOn, setPreviewOn] = useState(false);
  useEffect(() => {
    if (!previewOn || !micGranted || audioWanted || audioBlocked) return;
    const timer = setTimeout(() => {
      if (!rec.current.active && !busy.current.photo) setAudioWanted(true);
    }, MIC_AFTER_PREVIEW_MS);
    return () => clearTimeout(timer);
  }, [previewOn, micGranted, audioWanted, audioBlocked]);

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
    lensDiag.stage("ready-sent", rig.stops.join("/"));
  }, [rig, device, zoomKind]);

  // App lifecycle: the session only runs while the app is in front. A clip in progress is finished (not dropped)
  // before iOS stops the camera, so the review opens with what was recorded.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        const r = rec.current;
        r.pending = false;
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
    if (phaseRef.current !== "ready") {
      if (phaseRef.current === "starting" && started.current) {
        // A reconfiguration (mic joining, flip) is landing: take it right after instead of dropping the tap.
        photoPending.current = true;
        lensDiag.stage("photo-queued");
        return;
      }
      lensDiag.error(`photo ignored: phase ${phaseRef.current}`);
      return;
    }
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
      lensDiag.stage("photo", `${width}x${height}`);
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
    if (r.active || busy.current.photo) return;
    if (phaseRef.current !== "ready" && !r.pending) {
      lensDiag.error(`hold ignored: phase ${phaseRef.current}`);
      return;
    }
    // Microphone at the moment of use: the first hold asks. The system alert ends this touch, so nothing records
    // now; with the answer in, the session adds the mic (granted) or stays silent (denied) and the next hold records.
    if (mic.status === "not-determined") {
      lensDiag.stage("ask-mic");
      const ok = await mic.requestPermission().catch(() => false);
      lensDiag.stage("mic-answer", ok ? "granted" : "denied");
      if (ok) setAudioWanted(true);
      return;
    }
    // Granted but not in the session yet (photo mode): add it, record as soon as the reconfiguration lands.
    if (micGranted && !audioBlocked && !configuredAudio.current) {
      r.pending = true;
      r.stopWanted = false;
      lensDiag.stage("attach-mic");
      setAudioWanted(true);
      return;
    }
    r.pending = false;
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
          lensDiag.stage("clip-done");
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
      lensDiag.stage("recording");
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
    if (r.pending) {
      // Let go before the microphone joined: nothing was recorded; the mic stays attached for the next hold.
      r.pending = false;
      statusRef.current?.(lastStatusRef.current({ phase: phaseRef.current }));
      return;
    }
    if (!r.active) {
      statusRef.current?.(lastStatusRef.current());
      return;
    }
    r.stopWanted = true;
    if (r.recorder?.isRecording) scheduleStop();
    // else: startClip sees stopWanted once the recorder has started (or before it starts) and stops/cancels there.
  }

  const startClipRef = useRef(startClip);
  startClipRef.current = startClip;
  const takePhotoRef = useRef(takePhoto);
  takePhotoRef.current = takePhoto;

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

  if (!canRender || !device || !rig) return <View style={styles.fill} />;

  return (
    <Camera
      ref={camera}
      style={styles.fill}
      onLayout={onLayout}
      // Build 32: no device until the preview view is laid out (see ARM_DELAY_MS). VisionCamera 5 accepts a missing
      // device at runtime (it configures an empty session) even though the prop type requires one.
      device={(armed ? device : undefined) as unknown as CameraDevice}
      isActive={sessionOn}
      outputs={outputs}
      constraints={constraints}
      zoom={zoomFactorFor(rig, display)}
      resizeMode="cover"
      orientationSource="interface"
      allowHapticsAndSystemSoundsPlayback
      onSessionConfigSelected={(config: CameraSessionConfig) => {
        try {
          lensDiag.set("format", `${config.selectedFPS ?? "?"} fps ${String(config.nativePixelFormat)}`);
        } catch {
          // diagnostics only
        }
      }}
      onConfigured={() => {
        configuredAudio.current = audioOnRef.current;
        lensDiag.stage("configured", audioOnRef.current ? "mic" : "no mic");
        if (started.current) setPhase((p) => (p === "starting" ? "ready" : p));
        const r = rec.current;
        if (r.pending && configuredAudio.current && phaseRef.current === "ready") void startClipRef.current();
        if (photoPending.current && phaseRef.current === "ready") {
          photoPending.current = false;
          void takePhotoRef.current();
        }
      }}
      onStarted={() => {
        started.current = true;
        lensDiag.stage("started");
        setFailure(undefined);
        setPhase((p) => (p === "error" ? p : "ready"));
      }}
      onStopped={() => {
        started.current = false;
        lensDiag.stage("stopped");
        lensDiag.healthy(false);
      }}
      onPreviewStarted={() => {
        previewLive.current = true;
        setPreviewOn(true);
        lensDiag.stage("preview");
        lensDiag.healthy(true);
      }}
      onPreviewStopped={() => {
        previewLive.current = false;
        setPreviewOn(false);
        lensDiag.stage("preview-stopped");
        lensDiag.healthy(false);
      }}
      onError={(error) => {
        const message = errorText(error, "Camera error");
        // Zoom requests outside the momentary range (thermal limits) are clamped by iOS; not worth a card.
        if (/`zoom`/.test(message)) {
          lensDiag.error(message);
          return;
        }
        fail(describeRef.current("ERR_CAMERA_SESSION", error, "The camera stopped."));
      }}
      onInterruptionStarted={(reason) => {
        lensDiag.stage("interrupted", String(reason));
        lensDiag.healthy(false);
        const r = rec.current;
        r.pending = false;
        if (r.active) {
          r.backgrounded = true;
          r.stopWanted = true;
          void r.recorder?.stopRecording().catch(() => undefined);
        }
        if (reason === "audio-device-in-use-by-another-client" && configuredAudio.current) {
          // The mic could not join (another audio client holds the session): keep the camera, drop the mic.
          lensDiag.error("audio interruption with the mic attached: dropping the mic for this open (silent clips)");
          setAudioBlocked(true);
        }
        if (reason !== "video-device-not-available-in-background") setPhase((p) => (p === "error" ? p : "starting"));
      }}
      onInterruptionEnded={() => {
        lensDiag.stage("interruption-ended");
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

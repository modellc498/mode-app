"use client";

import { Image as ImageIcon, SwitchCamera, X, Zap, ZapOff } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { GenesisFace, type GenesisFaceState } from "@/components/genesis/GenesisFace";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import {
  applyHardwareZoom,
  bitrateFor,
  labelForPixels,
  mapLenses,
  nearestStop,
  openBestStream,
  readZoomRange,
  recorderMime,
  stopsFor,
  type LensMap,
  type ZoomKind,
} from "@/lib/camera-device";
import { STORY_TTL_MS } from "@/lib/constants";
import { dataMode, getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { genesisComment, genesisScanComment, type GenesisComment } from "@/lib/genesis/comment";
import { dataUrlToBlob, saveMedia } from "@/lib/media-store";
import { bindNativeCamera, isNativeShell, postCamera, type NativeCameraStatus } from "@/lib/native-camera";
import { publishStory } from "@/lib/story-sync";
import { compressImage } from "@/lib/utils";
import "./story-camera.css";

type Media = {
  url: string;
  type: "image" | "video";
  width?: number;
  height?: number;
  quality?: string;
  zoomKind?: ZoomKind;
};
type RollItem = Media & { id: string };
type Sheet = "ask" | "denied" | "grid" | null;
const SHUTTER_HOLD_MS = 250;
type CamMode = "photo" | "video";

const HOUSE_ROLL: RollItem[] = [
  { id: "avery", url: "/looks/avery.jpg", type: "image" },
  { id: "chrome", url: "/looks/chrome.jpg", type: "image" },
  { id: "neon", url: "/looks/neon.jpg", type: "image" },
  { id: "noir", url: "/looks/noir.jpg", type: "image" },
  { id: "luna", url: "/looks/luna.jpg", type: "image" },
  { id: "coast", url: "/looks/coast.jpg", type: "image" },
  { id: "silk", url: "/looks/silk.jpg", type: "image" },
  { id: "demo", url: "/looks/post-demo-1.jpg", type: "image" },
  { id: "walk", url: "/stories/walk.mp4", type: "video" },
];

const LENS_STILL = "/looks/post-demo-1.jpg";
const LENS_CLIP = "/stories/walk.mp4";

type Lens = "opening" | "live" | "stand-in" | "denied" | "native";

function coverRect(vw: number, vh: number, zoom: number) {
  const portrait = 9 / 16;
  let sw: number;
  let sh: number;
  if (vw / vh > portrait) {
    sh = vh;
    sw = vh * portrait;
  } else {
    sw = vw;
    sh = vw / portrait;
  }
  const factor = Math.max(0.5, zoom);
  sw = Math.min(vw, sw / factor);
  sh = Math.min(vh, sh / factor);
  return { sx: (vw - sw) / 2, sy: (vh - sh) / 2, sw, sh };
}

const ROLL_KEY = "mode-roll";

function bootPreview() {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("preview") || "";
}

function readRollGrant(): "granted" | "denied" | "prompt" {
  try {
    const stored = sessionStorage.getItem(ROLL_KEY);
    if (stored === "granted" || stored === "denied") return stored;
  } catch {
    /* private mode */
  }
  return "prompt";
}

/** Chrome's fake camera is a neon-green test card. Never show that as the lens. */
function streamLooksSynthetic(video: HTMLVideoElement | null) {
  if (!video || video.videoWidth < 8 || video.videoHeight < 8) return false;
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  try {
    ctx.drawImage(video, 0, 0, 32, 32);
  } catch {
    return false;
  }
  const data = ctx.getImageData(0, 0, 32, 32).data;
  let green = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const samples = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    rSum += r;
    gSum += g;
    bSum += b;
    if (g > 80 && g > r + 28 && g > b + 28) green += 1;
  }
  const meanR = rSum / samples;
  const meanG = gSum / samples;
  const meanB = bSum / samples;
  return (
    (green / samples > 0.22 && meanG > meanR * 1.35 && meanG > meanB * 1.35) ||
    (meanG > 70 && meanR < 110 && meanB < 90 && meanG > meanR * 1.35 && meanG > meanB * 1.35)
  );
}

function nativeBridge(kind: string, name: string) {
  const rn = (
    window as Window & { ReactNativeWebView?: { postMessage: (body: string) => void } }
  ).ReactNativeWebView;
  rn?.postMessage(JSON.stringify({ source: "mode", kind, name }));
}

/**
 * Where the camera was opened from. Every capture in MODE goes through this one edge-to-edge
 * camera; the context decides the title, the framing guide, what Genesis says (or that she stays
 * out of it), photo vs video, and where the shot goes afterwards.
 */
export type CameraContext =
  | "story"
  | "post"
  | "scan"
  | "digitize"
  | "avatar"
  | "header"
  | "kyc-id"
  | "kyc-face";

type ContextConfig = {
  title: string;
  facing: "user" | "environment";
  video: boolean;
  /** "outfit": colour/outfit comment · "scan": garment read · "off": no Genesis at all. */
  genesis: "outfit" | "scan" | "off";
  guide: "none" | "garment" | "portrait" | "card" | "face";
  accept: string;
  acceptLabel: string;
  /** Long edge and JPEG quality of the photo handed to the feature. */
  max: number;
  quality: number;
  square?: boolean;
};

const CONTEXTS: Record<CameraContext, ContextConfig> = {
  story: { title: "Story", facing: "environment", video: true, genesis: "outfit", guide: "none", accept: "image/*,video/*", acceptLabel: "Post", max: 1920, quality: 0.9 },
  post: { title: "Post", facing: "environment", video: false, genesis: "outfit", guide: "none", accept: "image/*", acceptLabel: "Use photo", max: 960, quality: 0.82 },
  scan: { title: "Scan", facing: "environment", video: false, genesis: "scan", guide: "garment", accept: "image/*", acceptLabel: "Read it", max: 960, quality: 0.86 },
  digitize: { title: "Digitize", facing: "environment", video: false, genesis: "scan", guide: "garment", accept: "image/*", acceptLabel: "Digitize", max: 960, quality: 0.82 },
  avatar: { title: "Portrait", facing: "user", video: false, genesis: "outfit", guide: "portrait", accept: "image/*", acceptLabel: "Set portrait", max: 640, quality: 0.86, square: true },
  header: { title: "Header", facing: "environment", video: true, genesis: "outfit", guide: "none", accept: "video/*,image/*", acceptLabel: "Use as header", max: 1920, quality: 0.9 },
  // Identity documents: Genesis stays out of it (no fashion read on IDs), same 720px/0.62 copy the
  // upload path already kept, handed only to VerificationFlow's existing on-device document list.
  "kyc-id": { title: "ID", facing: "environment", video: false, genesis: "off", guide: "card", accept: "image/*,.pdf", acceptLabel: "Use this", max: 720, quality: 0.62 },
  "kyc-face": { title: "Selfie", facing: "user", video: false, genesis: "off", guide: "face", accept: "image/*", acceptLabel: "Use this", max: 720, quality: 0.62 },
};

/** What a non-Story context gets back. Photos are JPEG data URLs; clips are Blobs. Genesis analyzes photos with Google Gemini when it is on (never in KYC contexts). */
export type ModeCapture =
  | { type: "image"; dataUrl: string; width: number; height: number; source: "camera" | "library" }
  | { type: "video"; blob: Blob; width?: number; height?: number; source: "camera" | "library" }
  | { type: "file"; file: File; source: "library" };

export function StoryCamera() {
  return <ModeCamera context="story" />;
}

export function ModeCamera({
  context = "story",
  onCapture,
  onClose,
}: {
  context?: CameraContext;
  /** Required for every context except "story" (which posts to Story itself). */
  onCapture?: (media: ModeCapture) => void | Promise<void>;
  onClose?: () => void;
}) {
  const cfg = CONTEXTS[context];
  const isStory = context === "story";
  const genesisOn = GENESIS_UI_ENABLED && cfg.genesis !== "off";
  const libRef = useRef<HTMLInputElement>(null);
  const libraryShot = useRef(false);
  const [note, setNote] = useState<string | null>(null);
  const { user } = useAuth();
  const { pop: popNav, setTab, profile: myProfile, overlays: navOverlays } = useAppNav();
  const pop = onClose ?? popNav;
  const { show } = useModal();
  const preview = bootPreview();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const holdRef = useRef<number | null>(null);
  const recordingRef = useRef(false);
  const [facing, setFacing] = useState<"user" | "environment">(cfg.facing);
  // diag30: "Story video" (profile) opens the camera already in video mode.
  const wantVideo = navOverlays.some((o) => o.type === "create" && o.view === "story" && o.video);
  const [mode, setMode] = useState<CamMode>((preview === "camera-video" || wantVideo) && cfg.video ? "video" : "photo");
  // Build 28: real device flash - off / on / auto (photo); with flash on, video lights the torch while recording.
  const [flashMode, setFlashMode] = useState<"off" | "on" | "auto">("off");
  const flash = flashMode === "on";
  const [burst, setBurst] = useState(false);
  const [recording, setRecording] = useState(false);
  const [camError, setCamError] = useState<string | null>(preview === "camera-denied" ? "denied" : null);
  const [lens, setLens] = useState<Lens>(preview === "camera-denied" ? "denied" : "opening");
  const [sheet, setSheet] = useState<Sheet>(preview === "camera-roll" ? "ask" : null);
  const [roll, setRoll] = useState<RollItem[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState<Media | null>(null);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [duration, setDuration] = useState(0);
  const [busy, setBusy] = useState(false);
  const [camTry, setCamTry] = useState(0);
  const previewVideo = useRef<HTMLVideoElement>(null);
  const standInVideo = useRef<HTMLVideoElement>(null);
  const standInCanvas = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef(flash);
  flashRef.current = flash;
  const [factor, setFactor] = useState(1);
  const [stops, setStops] = useState<number[]>([1, 2]);
  const [zoomKind, setZoomKind] = useState<ZoomKind>("digital");
  const [appliedZoom, setAppliedZoom] = useState<number | null>(null);
  const [capture, setCapture] = useState({ width: 0, height: 0, label: "" });
  const factorRef = useRef(factor);
  factorRef.current = factor;
  const zoomKindRef = useRef(zoomKind);
  zoomKindRef.current = zoomKind;
  const lensRef = useRef(lens);
  lensRef.current = lens;
  const lensesRef = useRef<LensMap>({});
  const nativeLenses = useRef<string[]>([]);
  const deviceRef = useRef<string | undefined>(undefined);
  const standInHold = useRef(false);
  const cropStop = useRef<(() => void) | null>(null);
  const nativeRange = useRef({ min: 1, max: 8 });
  const pinch = useRef<{ dist: number; from: number } | null>(null);
  const pinchPost = useRef<{ raf: number; value: number | null }>({ raf: 0, value: null });
  const [pinching, setPinching] = useState(false);
  const native = isNativeShell();
  /** Native lens state; null until the app reports (older binaries never do). */
  const [nativeStatus, setNativeStatus] = useState<NativeCameraStatus | null>(null);
  const [developing, setDeveloping] = useState(false);
  /** Build 32: the app's "ready" (lens list + zoom stops) arrived for this open. */
  const readySeen = useRef(false);
  /** Genesis's read of the captured frame (Google Gemini, on-device Fashion Sense as fallback), keyed by the draft URL. */
  const [reading, setReading] = useState<{ url: string; comment: GenesisComment | null } | null>(null);
  const [bubbleOpen, setBubbleOpen] = useState(true);

  // Build 28: the native lens starts with the flash off on every open; keep it in step with the button.
  useEffect(() => {
    if (!native || nativeStatus?.phase !== "ready") return;
    postCamera("flash", { value: flashMode === "off" ? 0 : flashMode === "on" ? 1 : 2 });
  }, [native, nativeStatus?.phase, flashMode]);

  // Build 29: the native lens opens once per camera screen. Flipping sends "facing" (the same CameraView switches
  // device) instead of closing and re-opening it: build 28 tore the capture session down and started a second one
  // on every flip, racing the old session's teardown and resetting the audio session twice.
  const facingRef = useRef(facing);
  facingRef.current = facing;
  const openedFacing = useRef<typeof facing | null>(null);
  useEffect(() => {
    if (!native || openedFacing.current == null || openedFacing.current === facing) return;
    openedFacing.current = facing;
    postCamera("facing", { facing });
  }, [native, facing]);

  // Build 29: a capture that never comes back (bridge or file hand-off lost) must not leave "Developing" forever.
  useEffect(() => {
    if (!native || !developing) return;
    const timer = window.setTimeout(() => {
      setDeveloping(false);
      setNativeStatus((prev) => ({
        permission: prev?.permission ?? "granted",
        canAskAgain: prev?.canAskAgain ?? true,
        mic: prev?.mic ?? "granted",
        phase: "error",
        message: "The capture did not come back from the camera within 30 seconds.",
      }));
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [native, developing]);

  useEffect(() => {
    if (!native) return;
    document.documentElement.dataset.nativeLens = "1";
    setLens("native");
    setZoomKind("hardware");
    openedFacing.current = facingRef.current;
    postCamera("open", { facing: facingRef.current });
    readySeen.current = false;
    const unbind = bindNativeCamera(
      (info) => {
        readySeen.current = true;
        if (info.stops.length) {
          setStops(info.stops);
        } else {
          const ultra = info.lenses.some((name) => /ultra/i.test(name));
          const tele = info.lenses.some((name) => /tele/i.test(name));
          const next = [1];
          if (ultra) next.unshift(0.5);
          if (tele || info.zoomMax > 1) next.push(2);
          setStops(Array.from(new Set(next)));
        }
        nativeLenses.current = info.lenses;
        nativeRange.current = {
          min: info.zoomMin > 0 ? info.zoomMin : info.stops[0] ?? 1,
          max: info.zoomMax > 1 ? info.zoomMax : 8,
        };
        setFactor((f) => Math.max(nativeRange.current.min, Math.min(nativeRange.current.max, f)));
        setZoomKind(info.zoomKind);
        setCapture({ width: info.maxVideo === "4K" ? 3840 : 1920, height: info.maxVideo === "4K" ? 2160 : 1080, label: info.maxVideo });
      },
      (media) => {
        setDraft({
          url: media.url,
          type: media.type,
          width: media.width,
          height: media.height,
          quality: media.quality,
          zoomKind: media.zoomKind,
        });
        setTrim({ start: 0, end: 0 });
        setRecording(false);
        recordingRef.current = false;
        setDeveloping(false);
      },
      (status) => {
        setNativeStatus(status);
        if (status.phase === "capturing") setDeveloping(true);
        if (status.phase === "error") {
          setDeveloping(false);
          setRecording(false);
          recordingRef.current = false;
        }
      },
    );
    return () => {
      unbind();
      openedFacing.current = null;
      postCamera("close");
      delete document.documentElement.dataset.nativeLens;
    };
  }, [native]);

  // Build 32: tell the app when the camera is in video mode (the mic joins at once) and what we last heard from it
  // (shown in the app's on-screen camera check, so a screenshot shows a broken hand-off).
  useEffect(() => {
    if (!native) return;
    postCamera("mode", { value: mode === "video" ? 1 : 0 });
  }, [native, mode]);
  useEffect(() => {
    if (!native) return;
    postCamera("seen", { phase: nativeStatus?.phase ?? "none", ready: readySeen.current, lens });
  }, [native, nativeStatus?.phase, stops, lens]);
  // Build 32: the app must answer an open within NATIVE_ANSWER_MS; silence is a card, not a black screen.
  useEffect(() => {
    if (!native || nativeStatus) return;
    const timer = window.setTimeout(() => {
      setNativeStatus({
        permission: "granted",
        canAskAgain: true,
        mic: "undetermined",
        phase: "error",
        message: `The camera did not answer within ${NATIVE_ANSWER_MS / 1000} seconds (no status from the app).`,
      });
    }, NATIVE_ANSWER_MS);
    return () => window.clearTimeout(timer);
  }, [native, nativeStatus]);

  useEffect(() => {
    if (draft || preview === "camera-denied" || native) return;
    let gone = false;
    async function open() {
      setCamError(null);
      setLens("opening");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      try {
        const opened = await openBestStream({ facing, deviceId: deviceRef.current });
        if (gone) {
          opened.stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = opened.stream;
        setCapture({ width: opened.width, height: opened.height, label: opened.label });
        let node = videoRef.current;
        for (let i = 0; !node && i < 24; i += 1) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          node = videoRef.current;
        }
        if (node) {
          node.srcObject = opened.stream;
          node.muted = true;
          await node.play().catch(() => undefined);
        }
        await applyTorch(opened.stream, flashRef.current);
        const track = opened.stream.getVideoTracks()[0];
        const listed = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const lenses = mapLenses(listed);
        lensesRef.current = lenses;
        const range = readZoomRange(track);
        setStops(stopsFor(lenses, range));
        const hardware = range ? await applyHardwareZoom(track, factorRef.current) : null;
        if (hardware != null) {
          setAppliedZoom(hardware);
          setZoomKind(deviceRef.current ? "lens" : "hardware");
        } else if (deviceRef.current && (deviceRef.current === lenses.ultra || deviceRef.current === lenses.tele)) {
          setZoomKind("lens");
          setAppliedZoom(null);
        } else {
          setZoomKind("digital");
          setAppliedZoom(null);
        }
        const started = performance.now();
        let clean = 0;
        const checkFrame = () => {
          if (gone) return;
          const frame = videoRef.current;
          if (streamLooksSynthetic(frame)) {
            opened.stream.getTracks().forEach((item) => item.stop());
            streamRef.current = null;
            setLens("stand-in");
            setZoomKind("digital");
            return;
          }
          if (frame && frame.videoWidth > 8) {
            clean += 1;
            if (clean >= 2) {
              setCamError(null);
              setCapture((prev) => ({
                width: frame.videoWidth || prev.width,
                height: frame.videoHeight || prev.height,
                label: String(labelForPixels(frame.videoWidth || prev.width, frame.videoHeight || prev.height)),
              }));
              setLens("live");
              return;
            }
          }
          if (performance.now() - started > 4000) {
            opened.stream.getTracks().forEach((item) => item.stop());
            streamRef.current = null;
            setLens("stand-in");
            setZoomKind("digital");
            return;
          }
          window.setTimeout(checkFrame, 120);
        };
        window.setTimeout(checkFrame, 280);
      } catch {
        if (!gone) {
          setCamError("Camera is off. Allow camera access, or pick from the roll.");
          setLens("denied");
        }
      }
    }
    void open();
    return () => {
      gone = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [facing, mode, draft, camTry, preview, native]);

  useEffect(() => {
    const stream = streamRef.current;
    if (stream) void applyTorch(stream, flash);
  }, [flash]);

  useEffect(() => {
    if (lens !== "stand-in" || mode !== "video") return;
    const video = standInVideo.current;
    const canvas = standInCanvas.current;
    if (!video || !canvas) return;
    let raf = 0;
    const draw = () => {
      if (video.readyState >= 2 && video.videoWidth > 2) {
        const w = Math.max(1, canvas.clientWidth);
        const h = Math.max(1, canvas.clientHeight);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const rect = coverRect(video.videoWidth, video.videoHeight, zoomKindRef.current === "digital" ? factorRef.current : 1);
          ctx.drawImage(video, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h);
        }
      }
      raf = window.requestAnimationFrame(draw);
    };
    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [lens, mode]);

  // Genesis analyzes photos with Google Gemini: the photo (or the clip's opening frame) is sent to
  // Gemini via Firebase AI Logic; if that fails, Fashion Sense Scan reads it on the phone.
  useEffect(() => {
    if (!genesisOn || !draft) {
      setReading(null);
      return;
    }
    let gone = false;
    const url = draft.url;
    setReading({ url, comment: null });
    setBubbleOpen(true);
    const started = performance.now();
    void (async () => {
      const still = draft.type === "video" ? await videoFrame(url).catch(() => "") : url;
      const comment = cfg.genesis === "scan" ? await genesisScanComment(still) : await genesisComment(still);
      // Let her "think" for a beat so the read lands as a reaction, not a flash.
      const wait = Math.max(0, 650 - (performance.now() - started));
      await new Promise((resolve) => window.setTimeout(resolve, wait));
      if (!gone) setReading({ url, comment });
    })();
    return () => {
      gone = true;
    };
  }, [draft, genesisOn, cfg.genesis]);

  function stopHold() {
    if (holdRef.current != null) {
      window.clearTimeout(holdRef.current);
      holdRef.current = null;
    }
  }

  async function retarget(deviceId: string | undefined, kind: ZoomKind) {
    deviceRef.current = deviceId;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const opened = await openBestStream({ facing, deviceId });
    streamRef.current = opened.stream;
    setCapture({ width: opened.width, height: opened.height, label: opened.label });
    const node = videoRef.current;
    if (node) {
      node.srcObject = opened.stream;
      node.muted = true;
      await node.play().catch(() => undefined);
    }
    setZoomKind(kind);
    setLens("live");
    return opened.stream.getVideoTracks()[0];
  }

  async function chooseZoom(value: number) {
    setFactor(value);
    if (native) {
      // The phone's own lenses: on a multi-camera iPhone iOS swaps ultra wide / wide / tele itself.
      postCamera("zoom", { value });
      return;
    }
    const lenses = lensesRef.current;
    const role = value <= 0.6 ? "ultra" : value >= 1.8 ? "tele" : "wide";
    const deviceId = lenses[role];
    const currentId = streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId;
    if (deviceId && deviceId !== currentId && (role === "ultra" || role === "tele")) {
      try {
        const track = await retarget(deviceId, "lens");
        const applied = await applyHardwareZoom(track, value);
        setAppliedZoom(applied);
        return;
      } catch {
        setZoomKind("digital");
      }
    }
    const track = streamRef.current?.getVideoTracks()[0];
    const applied = track ? await applyHardwareZoom(track, value) : null;
    if (applied != null) {
      setAppliedZoom(applied);
      setZoomKind(deviceRef.current && deviceRef.current !== lenses.wide ? "lens" : "hardware");
      return;
    }
    setAppliedZoom(null);
    setZoomKind("digital");
  }

  async function stepZoom(dir: 1 | -1) {
    if (native) {
      const { min, max } = nativeRange.current;
      const next = Math.max(min, Math.min(max, factorRef.current * (dir > 0 ? 1.25 : 0.8)));
      setFactor(next);
      postCamera("zoom", { value: next });
      return;
    }
    const track = streamRef.current?.getVideoTracks()[0];
    const range = readZoomRange(track);
    if (track && range) {
      const current = appliedZoom ?? range.min;
      const delta = Math.max(range.step, (range.max - range.min) / 6);
      const applied = await applyHardwareZoom(track, current + dir * delta);
      if (applied != null) {
        setAppliedZoom(applied);
        setFactor(applied);
        setZoomKind("hardware");
        return;
      }
    }
    const lenses = lensesRef.current;
    if (lenses.ultra || lenses.tele) {
      const ordered = stops;
      const index = ordered.indexOf(nearestStop(ordered, factorRef.current));
      const next = ordered[Math.min(ordered.length - 1, Math.max(0, index + dir))];
      if (next != null) void chooseZoom(next);
      return;
    }
    // A live camera without hardware zoom or extra lenses does not get a fake (cropped) zoom.
    if (lensRef.current === "live") return;
    const next = Math.min(3, Math.max(1, factorRef.current + dir * 0.5));
    setFactor(next);
    setZoomKind("digital");
  }

  /** Two-finger pinch: continuous zoom on the real lenses (native) or the track's hardware zoom. */
  function pinchDistance(touches: React.TouchList) {
    const a = touches[0];
    const b = touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function pinchRange() {
    if (native) return nativeRange.current;
    const range = readZoomRange(streamRef.current?.getVideoTracks()[0]);
    return range ? { min: range.min, max: range.max } : null;
  }

  function onPinchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (draft || e.touches.length !== 2 || !pinchRange()) return;
    pinch.current = { dist: Math.max(1, pinchDistance(e.touches)), from: factorRef.current };
    setPinching(true);
  }

  function onPinchMove(e: React.TouchEvent<HTMLDivElement>) {
    const p = pinch.current;
    const range = pinchRange();
    if (!p || !range || e.touches.length !== 2) return;
    const next = Math.max(range.min, Math.min(range.max, p.from * (pinchDistance(e.touches) / p.dist)));
    setFactor(next);
    const post = pinchPost.current;
    post.value = next;
    if (post.raf) return;
    post.raf = window.requestAnimationFrame(() => {
      post.raf = 0;
      const value = post.value;
      post.value = null;
      if (value == null) return;
      if (native) {
        postCamera("zoom", { value });
        return;
      }
      const track = streamRef.current?.getVideoTracks()[0];
      if (!track) return;
      void applyHardwareZoom(track, value).then((applied) => {
        if (applied == null) return;
        setAppliedZoom(applied);
        setZoomKind(deviceRef.current && deviceRef.current !== lensesRef.current.wide ? "lens" : "hardware");
      });
    });
  }

  function onPinchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (e.touches.length >= 2 || !pinch.current) return;
    pinch.current = null;
    setPinching(false);
  }

  async function takePhoto() {
    if (native) {
      setBurst(true);
      window.setTimeout(() => setBurst(false), 90);
      postCamera("photo");
      return;
    }
    if (lens !== "live") {
      const url = await cropStill(LENS_STILL, zoomKind === "digital" ? factorRef.current : 1);
      setDraft({ url, type: "image", quality: "Digital crop", zoomKind: "digital" });
      return;
    }
    const video = videoRef.current;
    if (!video || video.videoWidth < 2) return;
    if (flash) {
      setBurst(true);
      window.setTimeout(() => setBurst(false), 120);
    }
    const zoom = zoomKind === "digital" ? factorRef.current : 1;
    const rect = coverRect(video.videoWidth, video.videoHeight, zoom);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(rect.sw));
    canvas.height = Math.max(2, Math.round(rect.sh));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
    setDraft({
      url: canvas.toDataURL("image/jpeg", 0.92),
      type: "image",
      width: canvas.width,
      height: canvas.height,
      quality: String(labelForPixels(canvas.width, canvas.height)),
      zoomKind,
    });
  }

  function attachRecorder(stream: MediaStream, width: number, height: number) {
    const mime = recorderMime();
    const bitrates = [bitrateFor(width, height), 8_000_000, 2_500_000];
    let recorder: MediaRecorder | null = null;
    let last: unknown;
    for (const bits of bitrates) {
      try {
        const options: MediaRecorderOptions = { videoBitsPerSecond: bits, audioBitsPerSecond: 128_000 };
        if (mime) options.mimeType = mime;
        const next = new MediaRecorder(stream, options);
        chunksRef.current = [];
        next.ondataavailable = (event) => {
          if (event.data.size > 0) chunksRef.current.push(event.data);
        };
        next.onstop = () => {
          cropStop.current?.();
          cropStop.current = null;
          const blob = new Blob(chunksRef.current, { type: next.mimeType || "video/webm" });
          void finishClip(blob);
        };
        next.start(100);
        recorder = next;
        break;
      } catch (err) {
        last = err;
      }
    }
    if (!recorder) throw last instanceof Error ? last : new Error("recorder");
    recorderRef.current = recorder;
    standInHold.current = false;
    recordingRef.current = true;
    setRecording(true);
  }

  async function finishClip(blob: Blob) {
    if (blob.size < 400) {
      setDraft({ url: LENS_CLIP, type: "video", quality: "library", zoomKind: "digital" });
      setTrim({ start: 0, end: 0 });
      return;
    }
    const url = URL.createObjectURL(blob);
    const size = await measureVideo(url).catch(() => ({ width: 0, height: 0 }));
    setDraft({
      url,
      type: "video",
      width: size.width,
      height: size.height,
      quality: String(labelForPixels(size.width, size.height)),
      zoomKind: zoomKindRef.current,
    });
    setTrim({ start: 0, end: 0 });
  }

  function startRecord() {
    if (native) {
      if (recordingRef.current) return;
      recordingRef.current = true;
      setRecording(true);
      postCamera("start");
      return;
    }
    if (lensRef.current !== "live") {
      if (recordingRef.current) return;
      const video = standInVideo.current;
      const capture =
        video && "captureStream" in video
          ? (video as HTMLVideoElement & { captureStream: () => MediaStream }).captureStream.bind(video)
          : null;
      if (video && capture && video.videoWidth > 8) {
        try {
          attachRecorder(capture(), video.videoWidth, video.videoHeight);
          return;
        } catch {
          /* fall through to the library clip */
        }
      }
      standInHold.current = true;
      recordingRef.current = true;
      setRecording(true);
      return;
    }
    const stream = streamRef.current;
    if (!stream || recordingRef.current) return;
    try {
      if (zoomKindRef.current === "digital" && factorRef.current > 1.02 && videoRef.current) {
        const cropped = digitalCropStream(videoRef.current, factorRef.current, stream);
        cropStop.current = cropped.stop;
        attachRecorder(cropped.stream, cropped.width, cropped.height);
        return;
      }
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings() ?? {};
      const width = settings.width || videoRef.current?.videoWidth || capture.width;
      const height = settings.height || videoRef.current?.videoHeight || capture.height;
      attachRecorder(stream, width, height);
    } catch {
      standInHold.current = true;
      recordingRef.current = true;
      setRecording(true);
    }
  }

  function stopRecord() {
    const recording = recordingRef.current;
    recordingRef.current = false;
    setRecording(false);
    if (native) {
      postCamera("stop");
      return;
    }
    if (standInHold.current) {
      standInHold.current = false;
      if (recording) {
        setDraft({ url: LENS_CLIP, type: "video" });
        setTrim({ start: 0, end: 0 });
      }
      return;
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      if (typeof recorder.requestData === "function") {
        try { recorder.requestData(); } catch { /* already flushing */ }
      }
      recorder.stop();
    }
  }

  // Build 29 audit: leaving the app (home, lock, incoming call) mid-hold ends the clip like a release; the native
  // side finalizes it too, so the review opens with what was recorded instead of a stuck shutter.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      shutterDown.current = false;
      stopHold();
      if (recordingRef.current) stopRecord();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  });

  // Build 28 shutter, one gesture everywhere: TAP = photo, PRESS AND HOLD (250 ms) = video that records while
  // held and stops on release (or cancel / lost capture), then review. No Photo/Video toggle needed.
  const shutterDown = useRef(false);
  function onShutterDown() {
    if (draft || lensRef.current === "denied" || developing) return;
    if (native && nativeStatus && nativeStatus.phase !== "ready") return;
    shutterDown.current = true;
    stopHold();
    if (!cfg.video) {
      holdRef.current = window.setTimeout(() => {
        holdRef.current = null;
      }, 60_000);
      return;
    }
    holdRef.current = window.setTimeout(() => {
      holdRef.current = null;
      if (shutterDown.current) startRecord();
    }, SHUTTER_HOLD_MS);
  }

  function onShutterUp() {
    if (!shutterDown.current) return;
    shutterDown.current = false;
    if (holdRef.current != null) {
      stopHold();
      void takePhoto();
      return;
    }
    if (recordingRef.current) stopRecord();
  }

  function onShutterCancel() {
    if (!shutterDown.current) return;
    shutterDown.current = false;
    if (holdRef.current != null) {
      // cancelled before the hold threshold: nothing captured
      stopHold();
      return;
    }
    if (recordingRef.current) stopRecord();
  }

  // iOS long-press: no text selection, magnifier, callout or synthesized click on the shutter. React's touch
  // listeners are passive, so preventDefault needs a native non-passive listener.
  const shutterRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const el = shutterRef.current;
    if (!el) return;
    const block = (event: Event) => {
      if (event.cancelable) event.preventDefault();
    };
    el.addEventListener("touchstart", block, { passive: false });
    el.addEventListener("contextmenu", block);
    el.addEventListener("selectstart", block);
    return () => {
      el.removeEventListener("touchstart", block);
      el.removeEventListener("contextmenu", block);
      el.removeEventListener("selectstart", block);
    };
  });

  function openRoll() {
    const grant = readRollGrant();
    if (grant === "granted") {
      const seeded = dataMode() === "demo" ? HOUSE_ROLL : [];
      setRoll((items) => (items.length ? items : seeded));
      setPicked((id) => id ?? seeded[0]?.id ?? null);
      setSheet("grid");
      return;
    }
    if (grant === "denied") {
      setSheet("denied");
      return;
    }
    setSheet("ask");
  }

  function allowRoll() {
    try {
      sessionStorage.setItem(ROLL_KEY, "granted");
    } catch {
      /* ignore */
    }
    nativeBridge("permission", "photos");
    void navigator.permissions?.query?.({ name: "camera" as PermissionName }).catch(() => undefined);
    const seeded = dataMode() === "demo" ? HOUSE_ROLL : [];
    setRoll(seeded);
    setPicked(seeded[0]?.id ?? null);
    setSheet("grid");
  }

  function denyRoll() {
    try {
      sessionStorage.setItem(ROLL_KEY, "denied");
    } catch {
      /* ignore */
    }
    setSheet("denied");
  }

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    const next: RollItem[] = [];
    for (const file of Array.from(list)) {
      const type = file.type.startsWith("video") ? "video" : "image";
      // Clips stay a local blob: URL (no whole-file base64 copy in memory); publish() stores the Blob.
      const url = type === "video" ? URL.createObjectURL(file) : await compressImage(file);
      next.push({ id: `${file.name}-${file.size}-${next.length}`, url, type });
    }
    setRoll((items) => [...next, ...items]);
    setPicked(next[0]?.id ?? null);
    setSheet("grid");
  }

  function usePicked() {
    const item = roll.find((entry) => entry.id === picked) ?? roll[0];
    if (!item) return;
    setDraft({ url: item.url, type: item.type });
    setTrim({ start: 0, end: 0 });
    setSheet(null);
  }

  function onPreviewTime() {
    const node = previewVideo.current;
    if (!node || trim.end <= trim.start) return;
    if (node.currentTime >= trim.end) node.currentTime = trim.start;
  }

  /** Non-Story contexts: hand the shot back to the feature that opened the camera. */
  async function finish() {
    if (!draft || !onCapture) return;
    setBusy(true);
    try {
      const source = libraryShot.current ? "library" : "camera";
      if (draft.type === "video") {
        const blob = await fetch(draft.url).then((res) => res.blob());
        await onCapture({ type: "video", blob, source });
      } else {
        const shot = await shrinkStill(draft.url, cfg.max, cfg.quality, cfg.square === true);
        await onCapture({ type: "image", ...shot, source });
      }
    } catch {
      setNote("Couldn't use that shot. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onLibrary(file: File | undefined) {
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    if (!isImage && !(isVideo && cfg.video)) {
      // e.g. a PDF for ID verification: straight back to the feature, untouched.
      if (onCapture) await onCapture({ type: "file", file, source: "library" });
      return;
    }
    libraryShot.current = true;
    setDraft({ url: isVideo ? URL.createObjectURL(file) : await compressImage(file, 1600, 0.9), type: isVideo ? "video" : "image" });
  }

  async function publish() {
    if (!user || !draft) return;
    setBusy(true);
    try {
      let media = draft;
      const span = trim.end - trim.start;
      const wantsTrim = draft.type === "video" && duration > 0.4 && span > 0.2 && span < duration - 0.25;
      if (wantsTrim) {
        const trimmed = await trimVideo(draft.url, trim.start, trim.end);
        if (trimmed) media = { url: trimmed, type: "video" };
      }
      if (media.url.startsWith("blob:")) {
        const blob = await fetch(media.url).then((res) => res.blob());
        media = { ...media, url: await saveMedia(blob) };
      } else if (media.url.startsWith("data:") && media.url.length > 350_000) {
        media = { ...media, url: await saveMedia(dataUrlToBlob(media.url)) };
      }
      await publishStory(user.uid, { url: media.url, type: media.type }, STORY_TTL_MS);
      // Build 30: a story video is also the profile header (same clip loops on the header and the "Your story"
      // card until it expires). A header pinned to "Header video only" would hide it, so posting a clip puts the
      // header back on "Both" (story while live, then the permanent header).
      if (media.type === "video" && myProfile?.headerSource === "header") {
        const layer = getDataLayer();
        await layer.setDoc(paths.profile(user.uid), { headerSource: "both" });
        await layer.setDoc(paths.creator(user.uid), { headerSource: "both" });
      }
      setTab("feed");
    } catch {
      await show({
        title: "Story did not publish",
        message: "The frame stayed on this device. Try again.",
        variant: "error",
      });
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!draft) libraryShot.current = false;
    setNote(null);
  }, [draft]);

  const camera = (
    <div
      className={isStory ? "story-cam" : "story-cam is-context"}
      data-screen={isStory ? "story-camera" : `camera-${context}`}
      data-cam-context={context}
      data-cam-guide={cfg.guide}
      data-cam-mode={mode}
      data-cam-phase={draft ? "preview" : "live"}
      data-review={draft?.type === "video" ? "playback" : draft ? "photo" : "off"}
      data-sheet={sheet ?? "none"}
      data-camera={lens}
      data-zoom-kind={zoomKind}
      data-zoom={factor}
      data-zoom-applied={appliedZoom ?? ""}
      data-capture={capture.label}
      data-capture-width={capture.width}
      data-capture-height={capture.height}
      data-native-device={native ? "1" : undefined}
      data-native-blocked={native && nativeBlocked(nativeStatus) ? "yes" : undefined}
      onTouchStart={onPinchStart}
      onTouchMove={onPinchMove}
      onTouchEnd={onPinchEnd}
      onTouchCancel={onPinchEnd}
    >
      {draft ? (
        draft.type === "video" ? (
          <video
            ref={previewVideo}
            className="story-cam-stage"
            src={draft.url}
            data-playback="review"
            autoPlay
            muted
            playsInline
            loop
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur)) {
                setDuration(dur);
                setTrim((prev) => (prev.end > prev.start ? prev : { start: 0, end: dur }));
              }
              void e.currentTarget.play().catch(() => undefined);
            }}
            onTimeUpdate={onPreviewTime}
          />
        ) : (
          <img className="story-cam-stage" src={draft.url} alt="" />
        )
      ) : lens === "native" && nativeBlocked(nativeStatus) ? (
        <div className="story-cam-allow" data-native-state={nativeStatus?.phase === "error" ? "error" : nativeStatus?.permission}>
          <div className="story-cam-allow-card">
            <i aria-hidden />
            {nativeStatus?.phase === "error" ? (
              <>
                <p>Camera paused</p>
                <span>{nativeStatus.message || "The lens did not start."} Nothing was captured or sent.</span>
                <button
                  type="button"
                  onClick={() => {
                    // Build 29: give the old capture session time to stop before the new one starts.
                    setNativeStatus(null);
                    postCamera("close");
                    window.setTimeout(() => postCamera("open", { facing }), 450);
                  }}
                >
                  Restart camera
                </button>
              </>
            ) : nativeStatus?.permission === "denied" && !nativeStatus.canAskAgain ? (
              <>
                <p>Camera is off for MODE</p>
                <span>iOS only lets you turn it back on in Settings. Genesis analyzes photos with Google Gemini.</span>
                <button type="button" onClick={() => postCamera("settings")}>
                  Open Settings
                </button>
              </>
            ) : (
              <>
                <p>Allow camera</p>
                <span>MODE needs the lens to shoot this story. Nothing is published until you say so.</span>
                <button type="button" onClick={() => postCamera("permission")}>
                  Allow camera
                </button>
              </>
            )}
          </div>
        </div>
      ) : lens === "native" ? (
        <div className="story-cam-stage story-cam-native" data-zoom={factor} data-native-phase={nativeStatus?.phase ?? "unknown"} />
      ) : lens === "live" || lens === "opening" ? (
        <video
          ref={videoRef}
          className="story-cam-stage"
          style={previewZoomStyle(factor, zoomKind)}
          data-zoom={factor}
          autoPlay
          muted
          playsInline
        />
      ) : lens === "stand-in" && mode === "video" ? (
        <>
          <video ref={standInVideo} className="story-cam-source" src={LENS_CLIP} autoPlay muted loop playsInline />
          <canvas ref={standInCanvas} className="story-cam-stage" data-zoom={factor} />
        </>
      ) : lens === "stand-in" ? (
        <img className="story-cam-stage" src={LENS_STILL} alt="" style={previewZoomStyle(factor, "digital")} data-zoom={factor} />
      ) : (
        <div className="story-cam-allow">
          <div className="story-cam-allow-card">
            <i aria-hidden />
            <p>Allow camera</p>
            <span>MODE needs the lens to shoot this story. Nothing is published until you say so.</span>
            <button type="button" onClick={() => setCamTry((n) => n + 1)}>
              Allow camera
            </button>
          </div>
        </div>
      )}
      {pinching && !draft ? (
        <div className="story-cam-pinch" aria-live="polite">
          {factor < 1 ? factor.toFixed(1).replace(/^0/, "") : factor.toFixed(1)}×
        </div>
      ) : null}
      <div className="story-cam-flash" data-on={burst ? "yes" : "no"} />
      <div className="story-cam-shade" />

      <header className="story-cam-top">
        <div className="story-cam-top-left">
          <button type="button" className="story-cam-icon" aria-label="Close" onClick={pop}>
            <X strokeWidth={1.3} />
          </button>
          {!draft && (
            <button
              type="button"
              className="story-cam-icon story-cam-flash-toggle"
              aria-label={facing === "user" ? "Flash (not on the front camera)" : `Flash ${flashMode}`}
              aria-pressed={flashMode !== "off"}
              data-on={flashMode !== "off" && facing !== "user" ? "yes" : "no"}
              data-flash={flashMode}
              disabled={facing === "user"}
              onClick={() => {
                const next = flashMode === "off" ? "on" : flashMode === "on" ? "auto" : "off";
                setFlashMode(next);
                if (native) postCamera("flash", { value: next === "off" ? 0 : next === "on" ? 1 : 2 });
              }}
            >
              {flashMode === "off" || facing === "user" ? <ZapOff strokeWidth={1.3} /> : <Zap strokeWidth={1.3} />}
              {flashMode === "auto" && facing !== "user" ? <b className="story-cam-flash-auto">A</b> : null}
            </button>
          )}
        </div>
        <p className="story-cam-brand">{cfg.title}</p>
        <span className="story-cam-top-slot" aria-hidden />
      </header>

      {cfg.guide !== "none" && !draft && <div className="cam-guide" data-guide={cfg.guide} aria-hidden="true" />}

      {genesisOn && (
        <GenesisCorner
          state={genesisState(draft, reading, developing)}
          comment={reading?.comment ?? null}
          reading={Boolean(draft && reading && !reading.comment)}
          open={bubbleOpen}
          onToggle={() => setBubbleOpen((v) => !v)}
          showBubble={Boolean(draft && reading)}
        />
      )}

      {developing && !draft && (
        <div className="story-cam-developing" aria-live="polite">
          <span />
          Developing
        </div>
      )}

      {draft?.type === "video" && (
        <div
          className="story-cam-review"
          data-playback="on"
          data-quality={draft.quality || ""}
          data-width={draft.width || 0}
          data-height={draft.height || 0}
          data-zoom-kind={draft.zoomKind || zoomKind}
        >
          <b>Review</b>
          <span>
            {draft.quality || "Video"}
            {draft.width && draft.height ? ` · ${draft.width}×${draft.height}` : ""}
            {draft.zoomKind === "digital" ? " · Digital crop" : draft.zoomKind === "lens" ? " · Lens" : draft.zoomKind === "hardware" ? " · Optical" : ""}
          </span>
        </div>
      )}

      {isStory && draft?.type === "video" && duration > 0 && (
        <div className="story-cam-trim">
          <label>
            In
            <input
              type="range"
              min={0}
              max={duration}
              step={0.05}
              value={trim.start}
              onChange={(e) => {
                const start = Number(e.target.value);
                setTrim((prev) => ({ start, end: Math.max(prev.end, start + 0.2) }));
                if (previewVideo.current) previewVideo.current.currentTime = start;
              }}
            />
          </label>
          <label>
            Out
            <input
              type="range"
              min={0}
              max={duration}
              step={0.05}
              value={trim.end}
              onChange={(e) => {
                const end = Number(e.target.value);
                setTrim((prev) => ({ start: Math.min(prev.start, end - 0.2), end }));
              }}
            />
          </label>
        </div>
      )}

      {!draft && !(native && nativeBlocked(nativeStatus)) && (
        <div className="story-cam-zoom" role="group" aria-label="Zoom" data-zoom-kind={zoomKind}>
          <button type="button" aria-label="Zoom out" onClick={() => void stepZoom(-1)}>
            −
          </button>
          {stops.map((stop) => (
            <button
              key={stop}
              type="button"
              data-on={Math.abs(factor - stop) < 0.2 ? "yes" : "no"}
              data-zoom={stop}
              onClick={() => void chooseZoom(stop)}
            >
              {stop === 0.5 ? ".5" : `${Number.isInteger(stop) ? stop : stop.toFixed(1)}×`}
            </button>
          ))}
          <button type="button" aria-label="Zoom in" onClick={() => void stepZoom(1)}>
            +
          </button>
          <em className="story-cam-zoom-note">
            {zoomKind === "hardware" ? "Optical" : zoomKind === "lens" ? "Lens" : "Digital crop"}
          </em>
        </div>
      )}

      {note && (
        <p className="cam-note" role="status">
          {note}
        </p>
      )}
      <footer className="story-cam-dock">
        {draft ? (
          <div className="story-cam-publish">
            <button type="button" onClick={() => setDraft(null)}>
              Retake
            </button>
            {isStory ? (
              <button type="button" className="is-gold" disabled={busy} aria-label="Post to Your Story" onClick={() => void publish()}>
                {busy ? "Posting" : "Your Story"}
              </button>
            ) : (
              <button type="button" className="is-gold" disabled={busy} onClick={() => void finish()}>
                {busy ? "One sec" : cfg.acceptLabel}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="story-cam-modes" role="tablist" aria-label="Capture mode" hidden>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "photo"}
                data-on={mode === "photo" ? "yes" : "no"}
                onClick={() => setMode("photo")}
              >
                Photo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "video"}
                data-on={mode === "video" ? "yes" : "no"}
                onClick={() => setMode("video")}
              >
                Video
              </button>
            </div>
            <div className="story-cam-controls">
              <button
                type="button"
                className="story-cam-roll"
                aria-label={isStory ? "Camera roll" : "Choose from library"}
                onClick={() => (isStory ? openRoll() : libRef.current?.click())}
              >
                <ImageIcon strokeWidth={1.4} />
              </button>
              <button
                type="button"
                className="story-cam-shutter"
                ref={shutterRef}
                data-recording={recording ? "yes" : "no"}
                aria-label={cfg.video ? "Take photo, hold to record video" : "Take photo"}
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    /* synthetic pointer */
                  }
                  onShutterDown();
                }}
                onPointerUp={onShutterUp}
                onPointerCancel={onShutterCancel}
                onLostPointerCapture={onShutterUp}
                onContextMenu={(e) => e.preventDefault()}
              >
                <i />
              </button>
              <button
                type="button"
                className="story-cam-icon story-cam-flip"
                aria-label="Flip camera"
                disabled={recording || developing}
                onClick={() => {
                  // Build 29 audit: switching the device mid-clip (second finger) aborts the recording.
                  if (recordingRef.current || developing) return;
                  setFacing((side) => (side === "user" ? "environment" : "user"));
                }}
              >
                <SwitchCamera strokeWidth={1.3} />
              </button>
              <span className="story-cam-hint">{cfg.video ? "Tap photo · hold video" : "Tap for photo"}</span>
            </div>
          </>
        )}
      </footer>

      {sheet && (
        <div className="story-cam-sheet" role="dialog" aria-label="Camera roll">
          <button type="button" className="story-cam-sheet-back" aria-label="Close camera roll" onClick={() => setSheet(null)} />
          <div className="story-cam-sheet-card">
            {sheet === "ask" && (
              <div className="story-cam-permit" data-sheet="ask">
                <p>Camera roll</p>
                <span>
                  Allow MODE to show photos and videos from this device. Nothing leaves the phone until you publish.
                </span>
                <button type="button" data-roll="allow" onClick={allowRoll}>
                  Allow
                </button>
                <button type="button" data-roll="deny" onClick={denyRoll}>
                  Don&apos;t allow
                </button>
              </div>
            )}
            {sheet === "denied" && (
              <div className="story-cam-permit" data-sheet="denied">
                <p>Camera roll is off</p>
                <span>Permission was denied. Allow access to pick one photo or video for this story.</span>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.removeItem(ROLL_KEY);
                    } catch {
                      /* ignore */
                    }
                    setSheet("ask");
                  }}
                >
                  Allow access
                </button>
                <button type="button" onClick={() => setSheet(null)}>
                  Not now
                </button>
              </div>
            )}
            {sheet === "grid" && (
              <div className="story-cam-grid-wrap" data-sheet="grid">
                <header>
                  <p>Camera roll</p>
                  <button type="button" onClick={() => fileRef.current?.click()}>
                    Add
                  </button>
                </header>
                {roll.length === 0 ? (
                  <div className="story-cam-empty">
                    <span>No photos on this device yet.</span>
                    <button type="button" onClick={() => fileRef.current?.click()}>
                      Choose a photo or video
                    </button>
                  </div>
                ) : (
                  <div className="story-cam-grid">
                    {roll.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        data-selected={picked === item.id ? "yes" : "no"}
                        onClick={() => setPicked(item.id)}
                      >
                        {item.type === "video" ? (
                          <video src={item.url} muted />
                        ) : (
                          <img src={item.url} alt="" />
                        )}
                        {item.type === "video" ? <em>Video</em> : null}
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" className="is-gold" disabled={!picked} onClick={usePicked}>
                  Use this
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          void onFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {!isStory && (
        <input
          ref={libRef}
          type="file"
          accept={cfg.accept}
          className="sr-only"
          data-cam-library=""
          onChange={(e) => {
            void onLibrary(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      )}
    </div>
  );

  // Story owns its screen; every other context floats over the feature that opened it.
  if (isStory || typeof document === "undefined") return camera;
  return createPortal(camera, document.body);
}

/** Canvas-only resize (optionally centre-square) of a local image into a JPEG data URL. */
async function shrinkStill(url: string, max: number, quality: number, square: boolean) {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const side = Math.min(sw, sh);
  const cropW = square ? side : sw;
  const cropH = square ? side : sh;
  const scale = Math.min(1, max / Math.max(cropW, cropH));
  const width = Math.max(1, Math.round(cropW * scale));
  const height = Math.max(1, Math.round(cropH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(img, (sw - cropW) / 2, (sh - cropH) / 2, cropW, cropH, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL("image/jpeg", quality), width, height };
}

async function applyTorch(stream: MediaStream, on: boolean) {
  const track = stream.getVideoTracks()[0];
  if (!track?.applyConstraints) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] } as unknown as MediaTrackConstraints);
  } catch {
    /* Torch is a native constraint. The toggle still marks flash for the capture burst. */
  }
}

async function trimVideo(url: string, start: number, end: number) {
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("trim"));
  });
  const capture = (
    video as HTMLVideoElement & { captureStream?: () => MediaStream }
  ).captureStream;
  if (!capture) return blobToDataUrl(await (await fetch(url)).blob());
  video.currentTime = start;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });
  const stream = capture.call(video);
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
  });
  recorder.start();
  await video.play();
  await new Promise<void>((resolve) => {
    const watch = () => {
      if (video.currentTime >= end) resolve();
      else requestAnimationFrame(watch);
    };
    watch();
  });
  video.pause();
  recorder.stop();
  const blob = await done;
  return blobToDataUrl(blob);
}

function previewZoomStyle(zoom: number, kind: ZoomKind): CSSProperties {
  if (kind !== "digital") return { objectFit: "cover", transform: "none" };
  if (zoom < 1) return { objectFit: "contain", transform: "none" };
  if (zoom > 1) return { objectFit: "cover", transform: `scale(${zoom})` };
  return { objectFit: "cover", transform: "none" };
}

function digitalCropStream(video: HTMLVideoElement, zoom: number, audioFrom: MediaStream) {
  const z = Math.max(1, zoom);
  const sw = video.videoWidth / z;
  const sh = video.videoHeight / z;
  const sx = (video.videoWidth - sw) / 2;
  const sy = (video.videoHeight - sh) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(sw));
  canvas.height = Math.max(2, Math.round(sh));
  const ctx = canvas.getContext("2d");
  let raf = 0;
  const draw = () => {
    if (ctx && video.readyState >= 2) ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    raf = window.requestAnimationFrame(draw);
  };
  draw();
  const stream = canvas.captureStream(30);
  const audio = audioFrom.getAudioTracks()[0];
  if (audio) stream.addTrack(audio);
  return {
    stream,
    width: canvas.width,
    height: canvas.height,
    stop: () => window.cancelAnimationFrame(raf),
  };
}

function measureVideo(url: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => resolve({ width: video.videoWidth, height: video.videoHeight });
    video.onerror = () => reject(new Error("measure"));
    video.src = url;
  });
}

function cropStill(url: string, zoom: number) {
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const rect = coverRect(img.naturalWidth, img.naturalHeight, zoom);
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(url);
        return;
      }
      ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.92));
    };
    img.onerror = () => resolve(url);
    img.src = url;
  });
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const NATIVE_ANSWER_MS = 6000;

function nativeBlocked(status: NativeCameraStatus | null) {
  if (!status) return false;
  return status.permission !== "granted" || status.phase === "error";
}

function genesisState(
  draft: Media | null,
  reading: { comment: GenesisComment | null } | null,
  developing: boolean,
): GenesisFaceState {
  if (developing) return "thinking";
  if (!draft) return "listening";
  if (!reading || !reading.comment) return "thinking";
  return "speaking";
}

/** Genesis in the top corner: watches the viewfinder, comments on each capture. */
function GenesisCorner({
  state,
  comment,
  reading,
  open,
  onToggle,
  showBubble,
}: {
  state: GenesisFaceState;
  comment: GenesisComment | null;
  reading: boolean;
  open: boolean;
  onToggle: () => void;
  showBubble: boolean;
}) {
  return (
    <div className="story-cam-genesis" data-genesis-state={state} data-bubble={showBubble && open ? "open" : "closed"}>
      <button type="button" className="story-cam-genesis-face" aria-label="Genesis" onClick={onToggle}>
        <GenesisFace state={state} size="badge" />
        <i className="story-cam-genesis-ring" aria-hidden />
      </button>
      <span className="story-cam-genesis-name">Genesis</span>
      {showBubble && open && (
        <div className="story-cam-genesis-bubble" role="status" aria-live="polite" onClick={onToggle}>
          <b>{reading ? "Reading the look" : comment?.tag ?? "Genesis"}</b>
          {reading || !comment ? (
            <p className="is-reading">
              <span />
              <span />
              <span />
            </p>
          ) : (
            <>
              <p>{comment.line}</p>
              {comment.colors.length > 0 && (
                <ul aria-label="Colours Genesis read">
                  {comment.colors.slice(0, 4).map((c) => (
                    <li key={c.hex}>
                      <i style={{ background: c.hex }} />
                      {c.name}
                    </li>
                  ))}
                </ul>
              )}
              <em>{comment?.source === "gemini" ? "Genesis · Google Gemini" : "On-device read"}</em>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** A small still from a clip, for Genesis (sent to Google Gemini, or read on-device as fallback). */
function videoFrame(url: string) {
  return new Promise<string>((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const fail = () => reject(new Error("frame"));
    const timer = window.setTimeout(fail, 4000);
    video.onerror = fail;
    video.onloadeddata = () => {
      const at = Number.isFinite(video.duration) ? Math.min(0.4, video.duration / 2) : 0;
      video.onseeked = () => {
        window.clearTimeout(timer);
        const w = 160;
        const h = Math.max(8, Math.round((w * (video.videoHeight || 16)) / (video.videoWidth || 9)));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return fail();
        ctx.drawImage(video, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      video.currentTime = at || 0.01;
    };
    video.src = url;
  });
}

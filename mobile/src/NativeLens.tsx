import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

export type LensCommand = {
  id: number;
  action: "zoom" | "zoomBy" | "photo" | "start" | "stop" | "facing";
  value?: number;
  facing?: "back" | "front";
};

export type LensCapture = {
  b64: string;
  mime: string;
  width: number;
  height: number;
  quality: "4K" | "1440p" | "1080p";
  zoomKind: "lens" | "hardware";
  mediaType: "image" | "video";
};

const ULTRA = /ultra/i;
const TELE = /tele/i;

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
}: {
  facing: "back" | "front";
  command: LensCommand | null;
  onReady: (info: { lenses: string[]; zoomKind: "lens" | "hardware"; maxVideo: LensCapture["quality"] }) => void;
  onCapture: (shot: LensCapture) => void;
}) {
  const camera = useRef<CameraView>(null);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [zoom, setZoom] = useState(0);
  const [lens, setLens] = useState<string | undefined>(undefined);
  const [lenses, setLenses] = useState<string[]>([]);
  const [quality, setQuality] = useState<LensCapture["quality"]>("4K");
  const [mode, setMode] = useState<"picture" | "video">("picture");
  const zoomKind = useRef<"lens" | "hardware">("hardware");
  const seen = useRef(0);
  const readyRef = useRef(onReady);
  const captureRef = useRef(onCapture);
  readyRef.current = onReady;
  captureRef.current = onCapture;

  useEffect(() => {
    if (camPerm && !camPerm.granted) void requestCam();
    if (micPerm && !micPerm.granted) void requestMic();
  }, [camPerm, micPerm, requestCam, requestMic]);

  useEffect(() => {
    const ultra = lenses.find((name) => ULTRA.test(name));
    const tele = lenses.find((name) => TELE.test(name));
    readyRef.current({
      lenses,
      zoomKind: ultra || tele ? "lens" : "hardware",
      maxVideo: quality,
    });
  }, [lenses, quality]);

  useEffect(() => {
    if (!command || command.id === seen.current) return;
    seen.current = command.id;
    if (command.action === "zoom" && typeof command.value === "number") {
      const ultra = lenses.find((name) => ULTRA.test(name));
      const tele = lenses.find((name) => TELE.test(name));
      const wide = lenses.find((name) => /wide/i.test(name) && !ULTRA.test(name));
      if (command.value <= 0.6 && ultra) {
        setLens(ultra);
        setZoom(0);
        zoomKind.current = "lens";
        return;
      }
      if (command.value >= 1.8 && tele) {
        setLens(tele);
        setZoom(command.value >= 2.6 ? 0.35 : 0);
        zoomKind.current = "lens";
        return;
      }
      if (wide) setLens(wide);
      setZoom(Math.max(0, Math.min(1, (command.value - 1) / 4)));
      zoomKind.current = "hardware";
      return;
    }
    if (command.action === "zoomBy" && typeof command.value === "number") {
      setZoom((current) => Math.max(0, Math.min(1, current + command.value! * 0.08)));
      zoomKind.current = "hardware";
      return;
    }
    if (command.action === "photo") {
      setMode("picture");
      void camera.current?.takePictureAsync({ quality: 1 }).then(async (pic) => {
        if (!pic?.uri) return;
        const b64 = await FileSystem.readAsStringAsync(pic.uri, { encoding: FileSystem.EncodingType.Base64 });
        captureRef.current({
          b64,
          mime: "image/jpeg",
          width: pic.width ?? qualitySize(quality).width,
          height: pic.height ?? qualitySize(quality).height,
          quality,
          zoomKind: zoomKind.current,
          mediaType: "image",
        });
      });
      return;
    }
    if (command.action === "start") {
      setMode("video");
      const size = qualitySize(quality);
      void camera.current
        ?.recordAsync({ maxDuration: 60 })
        .then(async (clip) => {
          if (!clip?.uri) return;
          const b64 = await FileSystem.readAsStringAsync(clip.uri, { encoding: FileSystem.EncodingType.Base64 });
          captureRef.current({
            b64,
            mime: "video/mp4",
            width: size.width,
            height: size.height,
            quality,
            zoomKind: zoomKind.current,
            mediaType: "video",
          });
        })
        .catch(() => undefined);
      return;
    }
    if (command.action === "stop") {
      camera.current?.stopRecording();
    }
  }, [command, lenses, quality]);

  if (!camPerm?.granted) return <View style={styles.fill} />;

  return (
    <CameraView
      ref={camera}
      style={styles.fill}
      facing={facing}
      mode={mode}
      zoom={zoom}
      selectedLens={lens}
      videoQuality={quality === "4K" ? "2160p" : "1080p"}
      videoBitrate={quality === "4K" ? 20_000_000 : 8_000_000}
      mute={false}
      animateShutter={false}
      onCameraReady={() => {
        void camera.current?.getAvailableLensesAsync().then((next) => setLenses(next)).catch(() => undefined);
      }}
      onAvailableLensesChanged={({ lenses: next }) => setLenses(next)}
      onMountError={() => {
        setQuality((current) => (current === "4K" ? "1080p" : current));
      }}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "transparent" },
});

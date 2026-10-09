import React from "react";
const SIM = () => globalThis.SIM;
export const CommonResolutions = { UHD_16_9: { width: 3840, height: 2160 }, FHD_16_9: { width: 1920, height: 1080 } };
const triple = { localizedName: "Back Triple Camera", isVirtualDevice: true, zoomLensSwitchFactors: [2, 6], minZoom: 1, maxZoom: 123,
  hasFlash: true, hasTorch: true,
  physicalDevices: [{ type: "ultra-wide-angle", localizedName: "UW" }, { type: "wide-angle", localizedName: "W" }, { type: "telephoto", localizedName: "T" }] };
const frontCam = { localizedName: "Front Camera", isVirtualDevice: false, zoomLensSwitchFactors: [], minZoom: 1, maxZoom: 16, hasFlash: false, hasTorch: false, physicalDevices: [{ type: "wide-angle", localizedName: "F" }] };
export function useCameraDevice(pos) { return pos === "front" ? frontCam : triple; }
function perm(key) {
  return () => {
    const [status, setStatus] = React.useState(SIM()[key]);
    const requestPermission = React.useCallback(async () => {
      SIM().log.push(["request", key]);
      SIM()[key] = SIM().answer?.[key] ?? "authorized";
      setStatus(SIM()[key]);
      return SIM()[key] === "authorized";
    }, []);
    return { status, requestPermission, hasPermission: status === "authorized", canRequestPermission: status === "not-determined" };
  };
}
export const useCameraPermission = perm("cam");
export const useMicrophonePermission = perm("mic");
export function usePhotoOutput() {
  return React.useMemo(() => ({ kind: "photo", capturePhoto: async () => ({ width: 3840, height: 2160, saveToTemporaryFileAsync: async () => "/tmp/p.jpg", dispose() {} }) }), []);
}
export function useVideoOutput({ enableAudio }) {
  return React.useMemo(() => ({
    kind: "video", enableAudio: Boolean(enableAudio),
    setOutputSettings: async () => {},
    createRecorder: async () => {
      const r = { filePath: "/tmp/c.mp4", isRecording: false,
        async startRecording(done) { SIM().log.push(["recording", Boolean(enableAudio)]); r.isRecording = true; r.done = done; },
        async stopRecording() { r.isRecording = false; SIM().log.push(["stop-recording"]); setTimeout(() => r.done?.("/tmp/c.mp4"), 5); } };
      return r;
    },
  }), [enableAudio]);
}
export const Camera = React.forwardRef(function Camera(props, _ref) {
  const latest = React.useRef(props); latest.current = props;
  const sim = SIM();
  React.useEffect(() => { sim.log.push(["mount"]); sim.cameraProps = latest; if (!sim.noLayout) latest.current.onLayout?.({ nativeEvent: { layout: { width: 390, height: 844 } } }); }, []);
  React.useEffect(() => {
    if (!props.device) { sim.log.push(["configure-empty"]); return; }
    sim.log.push(["configure", props.device.localizedName, props.outputs[1].enableAudio]);
    let cancelled = false;
    const t = setTimeout(() => { if (cancelled) return; sim.log.push(["configured", props.outputs[1].enableAudio]); latest.current.onConfigured?.(); }, sim.configureMs ?? 30);
    return () => { cancelled = true; clearTimeout(t); };
  }, [props.device, props.outputs]);
  React.useEffect(() => {
    if (!props.isActive || !props.device || sim.neverStart) { if (!props.isActive) sim.log.push(["isActive", false]); return; }
    sim.log.push(["start-requested"]);
    const t = setTimeout(() => { sim.log.push(["started"]); latest.current.onStarted?.(); setTimeout(() => latest.current.onPreviewStarted?.(), 20); }, sim.startMs ?? 60);
    return () => clearTimeout(t);
  }, [props.isActive, props.device]);
  return null;
});

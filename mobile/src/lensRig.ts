/**
 * Zoom stops for the native lens (pure, unit-tested in scripts/lens-rig.test.ts).
 * VisionCamera reports zoom as AVCaptureDevice.videoZoomFactor and the virtual device's lens switch-over factors.
 */
const MAX_DISPLAY = 10;

const round1 = (n: number) => Math.round(n * 10) / 10;

export type Rig = {
  /** zoom factor (AVCaptureDevice.videoZoomFactor) that reads as "1×" on this device. */
  base: number;
  minDisplay: number;
  maxDisplay: number;
  stops: number[];
  kind: "virtual" | "single";
  minZoom: number;
  maxZoom: number;
};

export type RigInput = {
  isVirtualDevice: boolean;
  zoomLensSwitchFactors: number[];
  minZoom: number;
  maxZoom: number;
  /** VisionCamera DeviceType of each physical lens ("ultra-wide-angle", "wide-angle", "telephoto", ...). */
  physicalTypes: string[];
};

/**
 * The Camera app's zoom stops from the device's real lens switch-over factors. On a triple camera the ultra wide is
 * zoom 1, the wide takes over at the first factor (2) and the telephoto at the last (6 on a 3x tele, 10 on a 5x,
 * 4 on a 2x), so 1x = factor 2, 3x/5x = last factor / 2.
 */
export function rigFor(device: RigInput): Rig {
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


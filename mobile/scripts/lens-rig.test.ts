/**
 * Zoom-stop mapping for the native lens, against the lens switch-over factors iPhones report.
 *   npx tsx scripts/lens-rig.test.ts
 */
import assert from "node:assert/strict";
import { rigFor, zoomFactorFor } from "../src/lensRig";

const triple = ["ultra-wide-angle", "wide-angle", "telephoto"];
const cases: { name: string; input: Parameters<typeof rigFor>[0]; stops: number[]; zoom: Record<number, number> }[] = [
  // iPhone 15 Pro Max / 16 Pro / 17 Pro: 5x tele (switch-over 2, 10).
  { name: "Triple 5x", input: { isVirtualDevice: true, zoomLensSwitchFactors: [2, 10], minZoom: 1, maxZoom: 123.75, physicalTypes: triple }, stops: [0.5, 1, 2, 5], zoom: { 0.5: 1, 1: 2, 2: 4, 5: 10 } },
  // iPhone 13 Pro / 14 Pro / 15 Pro: 3x tele (2, 6).
  { name: "Triple 3x", input: { isVirtualDevice: true, zoomLensSwitchFactors: [2, 6], minZoom: 1, maxZoom: 123.75, physicalTypes: triple }, stops: [0.5, 1, 2, 3], zoom: { 0.5: 1, 1: 2, 2: 4, 3: 6 } },
  // iPhone 11 Pro / 12 Pro: 2x tele (2, 4) - no separate 2x digital stop.
  { name: "Triple 2x", input: { isVirtualDevice: true, zoomLensSwitchFactors: [2, 4], minZoom: 1, maxZoom: 61.875, physicalTypes: triple }, stops: [0.5, 1, 2], zoom: { 0.5: 1, 1: 2, 2: 4 } },
  // iPhone 11 / 12 / 13 / 14 / 15 / 16: dual wide (ultra wide + wide).
  { name: "Dual wide", input: { isVirtualDevice: true, zoomLensSwitchFactors: [2], minZoom: 1, maxZoom: 95.625, physicalTypes: ["ultra-wide-angle", "wide-angle"] }, stops: [0.5, 1, 2], zoom: { 0.5: 1, 1: 2, 2: 4 } },
  // iPhone XS: dual (wide + 2x tele).
  { name: "Dual", input: { isVirtualDevice: true, zoomLensSwitchFactors: [2], minZoom: 1, maxZoom: 16, physicalTypes: ["wide-angle", "telephoto"] }, stops: [1, 2], zoom: { 1: 1, 2: 2 } },
  // iPhone SE / 16e, and every front camera: one lens.
  { name: "Single", input: { isVirtualDevice: false, zoomLensSwitchFactors: [], minZoom: 1, maxZoom: 16, physicalTypes: [] }, stops: [1, 2], zoom: { 1: 1, 2: 2 } },
];

for (const c of cases) {
  const rig = rigFor(c.input);
  assert.deepEqual(rig.stops, c.stops, `${c.name} stops`);
  for (const [display, factor] of Object.entries(c.zoom)) {
    assert.equal(zoomFactorFor(rig, Number(display)), factor, `${c.name} ${display}x -> zoom ${factor}`);
  }
  // Never outside the device range, whatever the web sends.
  assert.ok(zoomFactorFor(rig, 0.01) >= c.input.minZoom, `${c.name} min clamp`);
  assert.ok(zoomFactorFor(rig, 999) <= c.input.maxZoom, `${c.name} max clamp`);
  console.log(`ok ${c.name}: stops ${rig.stops.join("/")} base ${rig.base} range ${rig.minDisplay}-${rig.maxDisplay}x`);
}

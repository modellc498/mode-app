/**
 * Bubble poke sound hook (splash sphere, visual P1).
 *
 * The P1 membrane sound (warm note + thump + stretch) was rejected, so the poke is SILENT for now.
 * SplashScreen calls these three entry points; a chosen sound (preview options PS-A..PS-D in
 * enter-concepts/videos) plugs in here only: a 48 kHz/24-bit WAV through splashOutput() (the master bus),
 * playback rate always 1.0.
 *
 * - pokeTouch(u): the finger lands on the sphere (u = 0..1 horizontal position, for pan).
 * - pokeDrag(depth, speed, u): every frame while pressed. depth = dent depth 0..~1.2 (follows the visual
 *   spring), speed = drag speed in sphere radii per second.
 * - pokeRelease(depth): the finger lifts; the dent springs back with a slow wobble.
 */

const ENABLED = false;

export function warmPokeSound() {
  if (!ENABLED) return;
}

export function pokeTouch(u: number) {
  if (!ENABLED) return;
  void u;
}

export function pokeDrag(depth: number, speed: number, u: number) {
  if (!ENABLED) return;
  void depth;
  void speed;
  void u;
}

export function pokeRelease(depth: number) {
  if (!ENABLED) return;
  void depth;
}

export function haltPokeSound() {
  if (!ENABLED) return;
}

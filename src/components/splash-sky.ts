/** Painted once at device pixels. Parallax moves the canvas with a transform. */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let noiseTile: HTMLCanvasElement | null = null;

function noisePattern(ctx: CanvasRenderingContext2D, width: number, height: number) {
  if (!noiseTile) {
    noiseTile = document.createElement("canvas");
    noiseTile.width = 128;
    noiseTile.height = 128;
    const nctx = noiseTile.getContext("2d");
    if (!nctx) return;
    const image = nctx.createImageData(128, 128);
    const rand = mulberry32(9);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = 118 + Math.floor(rand() * 40);
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
    nctx.putImageData(image, 0, 0);
  }
  const pattern = ctx.createPattern(noiseTile, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = 0.055;
  ctx.globalCompositeOperation = "overlay";
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function blob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  width: number,
  height: number,
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

export function paintSplashSky(canvas: HTMLCanvasElement, kind: "galaxy" | "glass") {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 2 || height < 2) return;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (kind === "galaxy") {
    ctx.fillStyle = "#050308";
    ctx.fillRect(0, 0, width, height);
    blob(ctx, width * -0.08, height * 0.36, width * 0.78, "rgba(124, 58, 196, 0.78)", width, height);
    blob(ctx, width * 1.08, height * 0.4, width * 0.76, "rgba(112, 48, 188, 0.74)", width, height);
    blob(ctx, width * 0.02, height * 1.02, width * 0.92, "rgba(104, 44, 176, 0.7)", width, height);
    blob(ctx, width * 0.98, height * 1.0, width * 0.88, "rgba(92, 36, 164, 0.66)", width, height);
    blob(ctx, width * -0.02, height * -0.02, width * 0.46, "rgba(70, 32, 128, 0.36)", width, height);
    blob(ctx, width * 1.02, height * 0.02, width * 0.42, "rgba(64, 28, 120, 0.32)", width, height);
    blob(ctx, width * 0.5, height * 0.46, width * 0.58, "rgba(5, 3, 8, 0.94)", width, height);
    const rand = mulberry32(21);
    for (let i = 0; i < 260; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const center = Math.hypot(x - width / 2, y - height / 2) / width;
      if (center < 0.22 && rand() > 0.35) continue;
      const roll = rand();
      const radius = roll > 0.97 ? 1.15 : roll > 0.84 ? 0.7 : 0.38;
      const alpha = 0.18 + rand() * 0.62;
      ctx.fillStyle = rand() > 0.86 ? `rgba(210, 196, 255, ${alpha})` : `rgba(255, 250, 244, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "#07080c";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.filter = "blur(28px)";
    const streaks = [
      { x: 0.08, y: 0.2, rot: -0.55, len: 0.55, thick: 70, color: "rgba(150, 176, 220, 0.16)" },
      { x: 0.92, y: 0.72, rot: 0.42, len: 0.5, thick: 64, color: "rgba(130, 110, 190, 0.14)" },
      { x: 0.18, y: 0.88, rot: -0.2, len: 0.42, thick: 54, color: "rgba(120, 150, 200, 0.1)" },
    ];
    for (const streak of streaks) {
      ctx.save();
      ctx.translate(streak.x * width, streak.y * height);
      ctx.rotate(streak.rot);
      const g = ctx.createLinearGradient(-width * streak.len, 0, width * streak.len, 0);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(0.5, streak.color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-width * streak.len, -streak.thick / 2, width * streak.len * 2, streak.thick);
      ctx.restore();
    }
    ctx.filter = "blur(16px)";
    ctx.globalAlpha = 0.22;
    const facets = [
      [0, height * 0.15, width * 0.28, height * 0.05, width * 0.18, height * 0.42],
      [width, height * 0.55, width * 0.7, height * 0.48, width * 0.82, height * 0.92],
      [width * 0.05, height, width * 0.34, height * 0.78, width * 0.08, height * 0.7],
    ];
    ctx.fillStyle = "rgba(90, 110, 150, 0.55)";
    for (const face of facets) {
      ctx.beginPath();
      ctx.moveTo(face[0], face[1]);
      ctx.lineTo(face[2], face[3]);
      ctx.lineTo(face[4], face[5]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    blob(ctx, width * 0.5, height * 0.48, width * 0.5, "rgba(7, 8, 12, 0.9)", width, height);
  }

  noisePattern(ctx, width, height);
}

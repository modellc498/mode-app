"use client";

import { useEffect } from "react";
import { liveCurl, onCurlPresent, readPageBack, subscribeCurl } from "@/lib/page-curl";

/** Top lags (v=0), bottom corner leads (v=1). Both ends are 0 and 1. */
function travel01(progress: number, v: number) {
  const lag = progress * progress;
  const lead = progress;
  const curve = v * v * (3 - 2 * v);
  return lag + (lead - lag) * curve;
}

/** One sample per pixel so the curl edge is a curve, not a stack of slats. */
function sampleCount(height: number) {
  return Math.max(96, Math.round(height));
}

function setClip(el: HTMLElement, value: string) {
  el.style.clipPath = value;
  el.style.setProperty("-webkit-clip-path", value);
}

/**
 * The live outgoing face stays unclipped. The destination shows through a
 * window on the peeled side of a per-pixel curve. The lip is only the opaque
 * obsidian back of the sheet. Next peels from the bottom-right; previous is
 * that same curve mirrored from the bottom-left.
 */
export function PaperTurn() {
  useEffect(() => {
    const root = document.createElement("div");
    root.className = "mode-turn";
    root.hidden = true;
    root.setAttribute("aria-hidden", "true");
    root.dataset.paper = "live";
    const clip = document.createElement("div");
    clip.className = "mode-turn-clip";
    root.appendChild(clip);
    document.body.appendChild(root);

    const kind = readPageBack();
    root.dataset.back = kind;
    let built = -1;
    let peel: HTMLElement | null = null;
    let back: SVGPathElement | null = null;
    let width = 0;
    let height = 0;
    let offsetX = 0;
    let offsetY = 0;

    const place = (parked = false) => {
      const shell = document.querySelector<HTMLElement>(".mode-shell");
      if (!shell) return;
      const rect = shell.getBoundingClientRect();
      clip.style.left = "0";
      clip.style.top = "0";
      const y = parked ? rect.top - 4000 : rect.top;
      clip.style.transform = `translate3d(${rect.left}px, ${y}px, 0)`;
      clip.style.width = `${rect.width}px`;
      clip.style.height = `${rect.height}px`;
    };

    const build = () => {
      const sheet = liveCurl.sheetEl;
      if (!sheet || built === liveCurl.serial) return;
      built = liveCurl.serial;
      place();
      const shell = document.querySelector<HTMLElement>(".mode-shell");
      const shellBox = shell?.getBoundingClientRect();
      const box = sheet.getBoundingClientRect();
      width = box.width;
      height = box.height;
      offsetX = shellBox ? box.left - shellBox.left : 0;
      offsetY = shellBox ? box.top - shellBox.top : 0;

      const peelWrap = document.createElement("div");
      peelWrap.className = "mode-turn-peel";
      peelWrap.style.left = `${offsetX}px`;
      peelWrap.style.top = `${offsetY}px`;
      peelWrap.style.width = `${width}px`;
      peelWrap.style.height = `${height}px`;
      peelWrap.style.opacity = "0";
      const dest = document.querySelector<HTMLElement>(".mode-face.is-on");
      const destScroll = dest?.scrollTop ?? 0;
      if (dest) {
        const destClone = dest.cloneNode(true) as HTMLElement;
        destClone.classList.remove("is-on");
        destClone.classList.add("is-flap");
        retargetIds(destClone, "peel");
        copyPaintedFrames(dest, destClone);
        peelWrap.appendChild(destClone);
      }

      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "mode-turn-roll-svg");
      svg.style.left = `${offsetX}px`;
      svg.style.top = `${offsetY}px`;
      svg.style.width = `${width}px`;
      svg.style.height = `${height}px`;
      back = document.createElementNS("http://www.w3.org/2000/svg", "path");
      back.setAttribute("fill", "url(#mode-turn-obsidian)");
      back.setAttribute("opacity", "0");
      const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      const grad = document.createElementNS("http://www.w3.org/2000/svg", "linearGradient");
      grad.id = "mode-turn-obsidian";
      grad.setAttribute("x1", "0");
      grad.setAttribute("y1", "0");
      grad.setAttribute("x2", "1");
      grad.setAttribute("y2", "1");
      for (const stop of [
        ["0", "#1a2230"],
        ["0.55", "#0a0c12"],
        ["1", "#12161e"],
      ]) {
        const node = document.createElementNS("http://www.w3.org/2000/svg", "stop");
        node.setAttribute("offset", stop[0]);
        node.setAttribute("stop-color", stop[1]);
        grad.appendChild(node);
      }
      defs.appendChild(grad);
      svg.append(defs, back);
      clip.replaceChildren(peelWrap, svg);
      // scrollTop is ignored until the clone is in the document and has a height.
      const restoreScroll = () => {
        const destClone = peelWrap.firstElementChild as HTMLElement | null;
        if (destClone) destClone.scrollTop = destScroll;
      };
      restoreScroll();
      void peelWrap.offsetHeight;
      restoreScroll();
      peel = peelWrap;
      delete root.dataset.announced;
    };

    const bury = () => {
      const sheet = liveCurl.sheetEl;
      if (sheet) {
        sheet.classList.remove("is-sheet");
        setClip(sheet, "");
        sheet.style.transform = "";
        sheet.style.transformOrigin = "";
      }
      peel = null;
      root.hidden = true;
      root.style.display = "none";
      root.style.visibility = "hidden";
      root.style.opacity = "0";
      root.style.transform = "";
      root.dataset.covered = "0";
      root.dataset.progress = "0";
      clip.replaceChildren();
      delete clip.dataset.parked;
      back = null;
      built = -1;
    };

    const apply = () => {
      const sheet = liveCurl.sheetEl;
      if (!sheet || !peel || !back || width < 2) return;
      const progress = Math.max(0, Math.min(1, liveCurl.progress));
      const next = liveCurl.dir !== "prev";
      root.dataset.progress = progress.toFixed(3);
      root.dataset.pageTurn = liveCurl.dir;
      root.dataset.lead = next ? "bottom-right" : "bottom-left";
      root.dataset.covered = liveCurl.active ? "1" : "0";
      root.classList.toggle("is-next", next);
      root.classList.toggle("is-prev", !next);
      if (!liveCurl.active) {
        bury();
        return;
      }
      const resting = progress < 0.008;
      root.hidden = false;
      root.style.display = "block";
      root.style.visibility = "visible";
      setClip(sheet, "");
      sheet.style.transform = "";
      if (resting) {
        // Keep the clones off-screen and invisible until the corner actually moves.
        // A full-page clip brought on screen for one frame reads as a restyle.
        if (!clip.dataset.parked) {
          clip.dataset.parked = "1";
          place();
          root.style.opacity = "0";
          root.style.transform = "translate3d(0,-4000px,0)";
          const sliver = "polygon(0px 0px, 1px 0px, 1px 1px)";
          setClip(peel, sliver);
          peel.style.opacity = "1";
          back.setAttribute("opacity", "0");
          void root.offsetWidth;
          const destLive = document.querySelector<HTMLElement>(".mode-face.is-on");
          const peelChild = peel.firstElementChild as HTMLElement | null;
          if (peelChild && destLive) peelChild.scrollTop = destLive.scrollTop;
        }
        return;
      }
      const steps = sampleCount(height);
      const span = width + 72;
      const samples = Array.from({ length: steps + 1 }, (_, i) => {
        const v = i / steps;
        return { v, y: v * height, travel: travel01(progress, v) * span };
      });
      const edge = samples.map((sample) => (next ? width - sample.travel : sample.travel));
      // The live page is never clipped, so its type and 3D stories do not restyle.
      // The destination shows through a window cut to the peeled side of the curve.
      setClip(peel, peeledPolygon(edge, width, height, next));
      peel.style.opacity = "1";
      const wave = Math.sin(progress * Math.PI);
      const thick = 8 + 16 * wave;
      // The lip is only the opaque back of the sheet. Its width follows how far
      // that row has traveled, so a closed top does not draw a vertical bar.
      const edgePts = samples.map((sample, index) => ({ x: edge[index], y: sample.y }));
      const liftEdge = samples.map((sample, index) => {
        const opened = span > 0 ? sample.travel / span : 0;
        const row = thick * Math.min(1, opened * 6);
        const x = next ? edge[index] + row : edge[index] - row;
        return { x, y: sample.y - row * 0.28 };
      });
      back.setAttribute("d", ribbon(edgePts, liftEdge));
      back.setAttribute("opacity", progress > 0.985 ? "0" : "1");
      // Clips are already the curve. Only then bring the sheet back on screen.
      if (clip.dataset.parked) {
        delete clip.dataset.parked;
        place();
        root.style.transform = "";
      }
      root.style.opacity = "1";
      if (root.dataset.announced !== "1") {
        root.dataset.announced = "1";
        window.dispatchEvent(new Event("mode-page-covered"));
      }
    };

    onCurlPresent(() => {
      build();
      apply();
    });
    const unsub = subscribeCurl(() => {
      if (!liveCurl.active) {
        bury();
        return;
      }
      build();
      apply();
    });
    const onResize = () => place(false);
    window.addEventListener("resize", onResize);
    return () => {
      unsub();
      onCurlPresent(null);
      window.removeEventListener("resize", onResize);
      bury();
      root.remove();
    };
  }, []);

  return null;
}

function peeledPolygon(edge: number[], width: number, height: number, next: boolean) {
  const yOf = (i: number) => `${((i / (edge.length - 1)) * height).toFixed(2)}px`;
  const pts: string[] = [];
  if (next) {
    edge.forEach((x, i) => pts.push(`${clamp(x, 0, width).toFixed(2)}px ${yOf(i)}`));
    pts.push(`${width.toFixed(2)}px ${height.toFixed(2)}px`, `${width.toFixed(2)}px 0px`);
  } else {
    pts.push("0px 0px");
    edge.forEach((x, i) => pts.push(`${clamp(x, 0, width).toFixed(2)}px ${yOf(i)}`));
    pts.push(`0px ${height.toFixed(2)}px`);
  }
  return `polygon(${pts.join(",")})`;
}

function ribbon(
  inner: { x: number; y: number }[],
  outer: { x: number; y: number }[],
) {
  const move = inner.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("");
  const back = [...outer].reverse().map((point) => `L${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("");
  return `${move}${back}Z`;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function retargetIds(root: HTMLElement, suffix: string) {
  const map = new Map<string, string>();
  root.querySelectorAll<HTMLElement>("[id]").forEach((el) => {
    const next = `${el.id}-${suffix}`;
    map.set(el.id, next);
    el.id = next;
  });
  if (!map.size) return;
  const swap = (value: string) =>
    value.replace(/url\(#([^)]+)\)/g, (full, id: string) => (map.has(id) ? `url(#${map.get(id)})` : full));
  root.querySelectorAll<HTMLElement>("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value.includes("url(#")) attr.value = swap(attr.value);
    }
  });
}

function copyPaintedFrames(live: HTMLElement, clone: HTMLElement) {
  const liveCanvas = live.querySelectorAll("canvas");
  const cloneCanvas = clone.querySelectorAll("canvas");
  liveCanvas.forEach((source, index) => {
    const dest = cloneCanvas[index];
    if (!dest || source.width < 2 || source.height < 2) return;
    dest.width = source.width;
    dest.height = source.height;
    dest.getContext("2d")?.drawImage(source, 0, 0);
  });
  const liveVideo = live.querySelectorAll("video");
  const cloneVideo = clone.querySelectorAll("video");
  liveVideo.forEach((source, index) => {
    const dest = cloneVideo[index];
    if (!dest || source.readyState < 2 || source.videoWidth < 2) return;
    const still = document.createElement("canvas");
    still.width = source.videoWidth;
    still.height = source.videoHeight;
    still.getContext("2d")?.drawImage(source, 0, 0);
    still.className = dest.className;
    still.style.cssText = dest.style.cssText;
    dest.replaceWith(still);
  });
}

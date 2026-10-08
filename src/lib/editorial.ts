import type { Post } from "@/lib/types";

export type LookLane = "runway" | "street" | "color" | "atelier";

export const LOOK_LANES: { id: LookLane; label: string }[] = [
  { id: "runway", label: "Runway" },
  { id: "street", label: "Street" },
  { id: "color", label: "Color" },
  { id: "atelier", label: "Atelier" },
];

const LANE_DEK: Record<LookLane, string> = {
  runway: "Couture in motion",
  street: "Street diary",
  color: "The new neutrals",
  atelier: "The atelier edit",
};

export function lookLane(post: Pick<Post, "caption" | "hashtags" | "lookCategory" | "lookMaterial">): LookLane {
  const blob = `${post.caption ?? ""} ${(post.hashtags ?? []).join(" ")} ${post.lookCategory ?? ""} ${post.lookMaterial ?? ""}`.toLowerCase();
  if (/street|cargo|hoodie|neon|market|tokyo|nomad/.test(blob)) return "street";
  if (/color|yellow|orchid|magenta|chrome|ember|gold|neutral/.test(blob)) return "color";
  if (/atelier|silk|drape|bias|quiet|ivory|linen|tailor|column/.test(blob)) return "atelier";
  return "runway";
}

export function editorialCopy(post: Pick<Post, "caption" | "lookCategory">, lane?: LookLane) {
  const raw = post.caption?.trim() || "Untitled look";
  const bits = raw.split(/(?<=[.!?])\s+/).filter(Boolean);
  const title = titleCase(bits[0]?.replace(/[.!?]+$/, "") || raw);
  const rest = bits
    .slice(1)
    .join(" ")
    .replace(/[.!?]+$/, "");
  const dek = rest || (lane ? LANE_DEK[lane] : post.lookCategory || "");
  return { title, dek };
}

export function storyLook(storyId: string, index: number, fallbackName: string) {
  const known = STORY_LOOKS[storyId];
  if (known) return known;
  return {
    num: String(index + 1).padStart(2, "0"),
    title: titleCase(fallbackName || "House look"),
    dek: "A page from the house issue.",
  };
}

const STORY_LOOKS: Record<string, { num: string; title: string; dek: string }> = {
  "story-luna-1": {
    num: "07",
    title: "Midnight Metal",
    dek: "Sculpted shine. Zero gravity attitude.",
  },
  "story-luna-2": {
    num: "04",
    title: "Ivory Column",
    dek: "The cut is the ornament.",
  },
  "story-neon-1": {
    num: "12",
    title: "Sodium Hour",
    dek: "Night market, no apologies.",
  },
  "story-silk-1": {
    num: "03",
    title: "Bias After Dark",
    dek: "Romance that wrinkles on purpose.",
  },
  "story-noir-1": {
    num: "09",
    title: "Library Wool",
    dek: "Charcoal, oxblood, after hours.",
  },
  "story-coast-1": {
    num: "02",
    title: "Salt Linen",
    dek: "Sun-bleached gold for the long weekend.",
  },
  "story-chrome-1": {
    num: "11",
    title: "Orchid Chrome",
    dek: "Liquid metal, garden after rain.",
  },
  "story-demo-1": {
    num: "01",
    title: "Atelier Light",
    dek: "North window. Four o'clock.",
  },
  "story-demo-2": {
    num: "06",
    title: "Surface & Depth",
    dek: "Textures that speak before words do.",
  },
};

function titleCase(value: string) {
  return value.replace(/\w\S*/g, (word) => {
    if (word.length <= 2 && word === word.toLowerCase()) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
}

import { uid } from "./utils";
import type {
  AtelierBadge,
  BannerStyle,
  PageAccent,
  PageBlock,
  PageBlockKind,
  PageLayout,
  UserProfile,
} from "./types";

export const PAGE_ACCENTS: {
  id: PageAccent;
  hex: string;
  label: string;
}[] = [
  { id: "gold", hex: "#c9a227", label: "Gold" },
  { id: "ivory", hex: "#e8e2d6", label: "Ivory" },
  { id: "violet", hex: "#7c5cff", label: "Violet" },
  { id: "teal", hex: "#2ec4b6", label: "Teal" },
  { id: "steel", hex: "#8a8680", label: "Steel" },
];

export const PAGE_LAYOUTS: { id: PageLayout; label: string }[] = [
  { id: "magazine", label: "Magazine" },
  { id: "grid", label: "Grid" },
  { id: "runway", label: "Runway" },
];

export const BANNER_STYLES: { id: BannerStyle; label: string }[] = [
  { id: "cinema", label: "Cinema" },
  { id: "portrait", label: "Portrait" },
  { id: "halo", label: "Halo" },
];

export const PAGE_BLOCK_KINDS: {
  id: PageBlockKind;
  label: string;
  hint: string;
}[] = [
  { id: "imageHero", label: "Cover photo", hint: "Full-bleed header still" },
  { id: "productGrid", label: "Grid", hint: "Photo tiles" },
  { id: "storyStack", label: "Stories", hint: "Story covers" },
  { id: "textEditor", label: "Text", hint: "A short note" },
];

const LEGACY_BLOCK_TITLES = new Set([
  "Image Hero",
  "Product Grid",
  "Story Stack",
  "Text Editor",
  "Editor’s note",
  "Editor's note",
]);

export function blockKindLabel(kind: PageBlockKind) {
  return PAGE_BLOCK_KINDS.find((k) => k.id === kind)?.label ?? kind;
}

export function displayBlockTitle(block: Pick<PageBlock, "kind" | "title">) {
  const kindLabel = blockKindLabel(block.kind);
  if (!block.title || LEGACY_BLOCK_TITLES.has(block.title)) return kindLabel;
  return block.title;
}

export const DEFAULT_EDITOR_NOTE =
  "Fashion is not a feeling. It is about a language, a world you create.";

export const ATELIER_BADGES: {
  id: AtelierBadge;
  label: string;
  kicker: string;
}[] = [
  { id: "user", label: "Human", kicker: "Authentic · Active · Trusted" },
  { id: "ai", label: "AI", kicker: "Verified · Trained · Transparent" },
  { id: "company", label: "Companies", kicker: "Certified · Ethical · Established" },
];

export function modestFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MODE GUEST";
  if (parts.length === 1) return parts[0].toUpperCase();
  const last = parts[parts.length - 1];
  return `${parts[0].toUpperCase()} ${last[0]!.toUpperCase()}.`;
}

export function houseName(person: Pick<UserProfile, "displayName" | "modestName">) {
  return person.modestName?.trim() || modestFromName(person.displayName);
}

export function houseFullName(person: Pick<UserProfile, "displayName" | "modestName">) {
  return person.displayName?.trim() || person.modestName || "House";
}

export function accentHex(id?: PageAccent) {
  return PAGE_ACCENTS.find((a) => a.id === id)?.hex ?? "#c9a227";
}

export function newPageBlock(kind: PageBlockKind): PageBlock {
  const meta = PAGE_BLOCK_KINDS.find((k) => k.id === kind);
  return {
    id: uid("blk"),
    kind,
    title: meta?.label,
    body: kind === "textEditor" ? DEFAULT_EDITOR_NOTE : undefined,
  };
}

export function defaultPageBlocks(modest?: string): PageBlock[] {
  return [
    { id: "blk-hero", kind: "imageHero", title: "Cover photo" },
    { id: "blk-grid", kind: "productGrid", title: "Grid" },
    { id: "blk-stack", kind: "storyStack", title: "Stories" },
    {
      id: "blk-note",
      kind: "textEditor",
      title: "Text",
      body: modest
        ? `${modest} — fashion is not a feeling. It is a language, a world you create.`
        : DEFAULT_EDITOR_NOTE,
    },
  ];
}

export function pageBlocksOf(person?: UserProfile | null): PageBlock[] {
  if (person?.pageBlocks?.length) return person.pageBlocks;
  return defaultPageBlocks(person?.modestName);
}

export function pageStyleOf(person?: UserProfile | null) {
  return {
    accent: person?.pageAccent ?? "gold",
    layout: person?.pageLayout ?? "magazine",
    banner: person?.bannerStyle ?? "cinema",
    blocks: pageBlocksOf(person),
  };
}

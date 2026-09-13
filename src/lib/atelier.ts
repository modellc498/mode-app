import type {
  AtelierBadge,
  BannerStyle,
  PageAccent,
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

export const ATELIER_BADGES: {
  id: AtelierBadge;
  label: string;
  kicker: string;
}[] = [
  { id: "user", label: "Users", kicker: "Authentic · trusted" },
  { id: "ai", label: "AI", kicker: "Verified · trained · transparent" },
  { id: "company", label: "Companies", kicker: "Certified · ethical · established" },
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

export function pageStyleOf(person?: UserProfile | null) {
  return {
    accent: person?.pageAccent ?? "gold",
    layout: person?.pageLayout ?? "magazine",
    banner: person?.bannerStyle ?? "cinema",
  };
}

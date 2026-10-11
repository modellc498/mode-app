export type ThemePreference = "dark" | "light" | "auto";

export type AtelierBadge = "user" | "ai" | "company";

export type VerificationStatus = "active" | "grace" | "trial" | "expired" | "cancelled" | "failed" | "none";

export type VerificationSubscription = {
  status: VerificationStatus;
  productId: "mode.verification.monthly";
  tier?: AtelierBadge;
  source: "appstore" | "demo";
  expiresAt?: number | null;
  originalTransactionId?: string;
};

export type IdentityDocKind = "face" | "license" | "incorporation" | "ai-ownership";

export type IdentityDoc = {
  kind: IdentityDocKind;
  name: string;
  uploadedAt: number;
  /** Local/demo preview only. Never commit document bytes. */
  dataUrl?: string;
};

export type IdentityReviewStatus = "none" | "pending" | "approved" | "rejected";

export type IdentityVerification = {
  status: IdentityReviewStatus;
  tier?: AtelierBadge;
  documents: IdentityDoc[];
  reason?: string;
  reviewedAt?: number;
};

export type PageAccent = "gold" | "ivory" | "violet" | "teal" | "steel";

export type PageLayout = "magazine" | "grid" | "runway";

export type BannerStyle = "cinema" | "portrait" | "halo";

export type PageBlockKind = "imageHero" | "productGrid" | "storyStack" | "textEditor";

export type PageBlock = {
  id: string;
  kind: PageBlockKind;
  title?: string;
  body?: string;
};

export type StyleTag =
  | "Streetwear"
  | "Minimalist"
  | "Quiet Luxury"
  | "Vintage"
  | "Romantic"
  | "Y2K"
  | "Tailoring"
  | "Coastal"
  | "Evening"
  | "Dark Academia"
  | "Athletic"
  | "Bohemian"
  | "Futurist"
  | "Workwear";

export const STYLE_TAGS: StyleTag[] = [
  "Streetwear",
  "Minimalist",
  "Quiet Luxury",
  "Vintage",
  "Romantic",
  "Y2K",
  "Tailoring",
  "Coastal",
  "Evening",
  "Dark Academia",
  "Athletic",
  "Bohemian",
  "Futurist",
  "Workwear",
];

export type ModeUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  provider: "google" | "password" | "demo";
};

export type UserProfile = {
  userId: string;
  displayName: string;
  handle: string;
  photoURL: string;
  headerMediaUrl?: string;
  headerMediaType?: "video" | "image";
  /** Permanent header the owner picked. Survives story expiry; loops forever. */
  headerVideoUrl?: string;
  headerVideoType?: "video" | "image";
  /** Wall-clock anchor for the header loop, so every copy of it plays the same frame. */
  headerVideoAt?: number;
  /** What the profile header and the feed Your Story card show. Default "both": live story, else header video. */
  headerSource?: "story" | "header" | "both";
  bio: string;
  styleTags: StyleTag[];
  onboardingComplete: boolean;
  onboardingStep: 1 | 2 | 3 | 4;
  themePreference: ThemePreference;
  createdAt: number;
  suggested?: boolean;
  city?: string;
  /** Editorial lockup, e.g. "AVERY M." — shown on Profile instead of MODE. */
  modestName?: string;
  title?: string;
  badge?: AtelierBadge;
  /** App Store subscription. A badge is not shown unless this is active and identity is approved. */
  verificationSubscription?: VerificationSubscription;
  /** Identity proofs for the chosen verification tier. */
  identityVerification?: IdentityVerification;
  online?: boolean;
  pageAccent?: PageAccent;
  pageLayout?: PageLayout;
  bannerStyle?: BannerStyle;
  /** Ordered Page Studio blocks — persist demo customization. */
  pageBlocks?: PageBlock[];
};

export type ClosetItem = {
  id: string;
  userId: string;
  imageUrl: string;
  dominantHexCode: string;
  materialComposition: string;
  itemCategory: string;
  sourcingUrl: string;
  name: string;
  createdAt: number;
};

export type Comment = {
  id: string;
  userId: string;
  userName: string;
  userPhoto: string;
  text: string;
  createdAt: number;
};

export type ShoppableTag = {
  closetItemId?: string;
  label: string;
  sourcingUrl: string;
  priceLabel: string;
  x: number;
  y: number;
};

/** A product pinned on a post photo. x/y are % of the photo. Attribution is added server-side; no codes. */
export type ProductTag = {
  id: string;
  name: string;
  brand: string;
  price: number;
  currency: string;
  url: string;
  x: number;
  y: number;
  /** How the tag was made. Genesis matches are labeled honestly: exact (brand read on the photo) or similar. */
  source?: "manual" | "genesis";
  match?: "exact" | "similar";
  imageUrl?: string;
  category?: string;
};

/** Server-maintained earnings summary (artifacts/{app}/users/{uid}/earnings/summary). Read-only for the owner. */
export type AffiliateSummary = {
  clicks?: number;
  sales?: number;
  pending?: number;
  approved?: number;
  paid?: number;
  reversed?: number;
  currency?: string;
  creatorSplit?: number;
  minPayout?: number;
  recent?: { id: string; productId: string; postId: string; amount: number; status: string; at: number }[];
};

export type PayoutSettings = { method: "paypal" | "stripe"; paypalEmail?: string; updatedAt?: number };

export type Post = {
  id: string;
  userId: string;
  imageUrl: string;
  caption: string;
  hashtags: string[];
  likes: string[];
  comments: Comment[];
  shoppable?: ShoppableTag;
  /** Shoppable product pins (max 10). Tapping one goes through the createClick function. */
  productTags?: ProductTag[];
  createdAt: number;
  lookHex?: string;
  lookMaterial?: string;
  lookCategory?: string;
  scanHexes?: string[];
};

export type Story = {
  id: string;
  userId: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  createdAt: number;
  expiresAt: number;
  viewedBy: string[];
};

/** Shared playback clock — Feed tray and Profile header slave to this. */
export type StoryClock = {
  userId: string;
  storyId: string;
  epoch: number;
  durationMs: number;
};

export type Relationship = {
  id: string;
  followerId: string;
  followingId: string;
  createdAt: number;
};

export type NotificationItem = {
  id: string;
  type: "follow" | "like" | "story_reaction" | "comment";
  fromUserId: string;
  fromName: string;
  fromPhoto: string;
  text: string;
  postId?: string;
  storyId?: string;
  createdAt: number;
  read: boolean;
};

export type Message = {
  id: string;
  threadId: string;
  fromUserId: string;
  text: string;
  storyId?: string;
  closetItemId?: string;
  closetImage?: string;
  closetName?: string;
  closetUrl?: string;
  createdAt: number;
};

export type ThreadMeta = {
  id: string;
  peerId: string;
  peerName: string;
  peerPhoto: string;
  lastText: string;
  lastAt: number;
  unread: number;
};

export type EarningsSummary = {
  totalClicks: number;
  estimatedCommission: number;
  currency: string;
  events: { id: string; label: string; amount: number; at: number }[];
};

export type OutfitLine = {
  id: string;
  role: string;
  reason: string;
};

export type OutfitAlternative = {
  score: number;
  title: string;
  description: string;
  items: OutfitLine[];
};

export type WeaveIndex = "cool" | "balanced" | "cocoon";

export type OutfitMatchResult = {
  description: string;
  items: OutfitLine[];
  alternatives?: OutfitAlternative[];
  score?: number;
  weaveIndex?: WeaveIndex;
  climateBand?: string;
  climateNote?: string;
  sonicNote?: string;
};

export type DigitizeResult = {
  dominantHexCode: string;
  materialComposition: string;
  itemCategory: string;
};

export type SavedOutfit = {
  id: string;
  userId: string;
  name: string;
  occasion: string;
  itemIds: string[];
  description: string;
  score: number;
  weaveIndex?: WeaveIndex;
  climateBand?: string;
  sonicVibe?: string;
  createdAt: number;
};

export type AuraPairing = {
  itemId: string;
  name: string;
  imageUrl: string;
  hex: string;
  reason: string;
};

export type AuraScore = {
  id: string;
  postId: string;
  viewerId: string;
  score: number;
  reasons: string[];
  complete: AuraPairing[];
  clash: AuraPairing[];
  updatedAt: number;
};

export type AlchemyGap = {
  role: string;
  note: string;
  sourcingUrl: string;
};

export type AlchemyResult = {
  description: string;
  items: OutfitLine[];
  gaps: AlchemyGap[];
  score?: number;
};

export type ClimateEstimate = {
  city: string;
  band: "hot" | "mild" | "cool" | "cold";
  label: string;
  hour: number;
  weaveBias: WeaveIndex;
};

export type SonicVibeId =
  | "nocturne"
  | "bossa"
  | "chamber"
  | "pulse"
  | "rain"
  | "salt";

export type SonicPalette = {
  vibe: SonicVibeId;
  label: string;
  energy: number;
  valence: number;
  accentHexes: string[];
  accessoryDensity: "sparse" | "edited" | "layered";
  note: string;
};

export type ConflictFinding = {
  id: string;
  severity: "soft" | "mid" | "hard";
  kind: "pattern" | "color" | "formality";
  title: string;
  detail: string;
  soften: string;
};

export type ConflictRadarResult = {
  findings: ConflictFinding[];
  score: number;
};

export type GarmentDna = {
  itemId: string;
  hexTimeline: { hex: string; at: number; note: string }[];
  occasions: string[];
  pairedWith: { id: string; name: string; imageUrl: string; hex: string; count: number }[];
  provenance: { digitizedAt: number; sourcingUrl: string };
};

export type AtelierPiece = {
  id: string;
  itemId: string;
  ownerId: string;
  x: number;
  y: number;
  imageUrl: string;
  name: string;
  hex: string;
};

export type AtelierCursor = {
  userId: string;
  name: string;
  x: number;
  y: number;
  at: number;
};

export type AtelierWhisper = {
  id: string;
  userId: string;
  name: string;
  text: string;
  at: number;
};

export type AtelierBoard = {
  id: string;
  code: string;
  hostId: string;
  partnerId?: string;
  partnerName?: string;
  pieces: AtelierPiece[];
  cursors: AtelierCursor[];
  whispers: AtelierWhisper[];
  updatedAt: number;
};

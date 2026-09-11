export type ThemePreference = "dark" | "light" | "auto";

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
  bio: string;
  styleTags: StyleTag[];
  onboardingComplete: boolean;
  onboardingStep: 1 | 2 | 3 | 4;
  themePreference: ThemePreference;
  createdAt: number;
  suggested?: boolean;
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

export type Post = {
  id: string;
  userId: string;
  imageUrl: string;
  caption: string;
  hashtags: string[];
  likes: string[];
  comments: Comment[];
  shoppable?: ShoppableTag;
  createdAt: number;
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

export type OutfitMatchResult = {
  description: string;
  items: { id: string; role: string; reason: string }[];
};

export type DigitizeResult = {
  dominantHexCode: string;
  materialComposition: string;
  itemCategory: string;
};

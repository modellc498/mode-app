import { DEMO_USER_ID, STORY_TTL_MS } from "./constants";
import type {
  ClosetItem,
  EarningsSummary,
  Message,
  NotificationItem,
  Post,
  Relationship,
  Story,
  StyleTag,
  ThreadMeta,
  UserProfile,
} from "./types";

const u = (photo: string, extras: string) =>
  `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=900&q=80${extras}`;

export const SUGGESTED_CREATORS: UserProfile[] = [
  {
    userId: "creator-luna",
    displayName: "Luna Atelier",
    handle: "atelier.luna",
    photoURL:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&h=400&q=80",
    bio: "Quiet luxury, cut on the bias. Paris atelier notes twice a week.",
    styleTags: ["Quiet Luxury", "Minimalist", "Tailoring"],
    onboardingComplete: true,
    onboardingStep: 4,
    themePreference: "auto",
    createdAt: Date.now() - 86400000 * 120,
    suggested: true,
  },
  {
    userId: "creator-neon",
    displayName: "Kade Neon",
    handle: "neon.kicks",
    photoURL:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&h=400&q=80",
    bio: "Night-market streetwear. If it does not hit under sodium light, it does not ship.",
    styleTags: ["Streetwear", "Y2K", "Futurist"],
    onboardingComplete: true,
    onboardingStep: 4,
    themePreference: "dark",
    createdAt: Date.now() - 86400000 * 90,
    suggested: true,
  },
  {
    userId: "creator-silk",
    displayName: "Mira Silk",
    handle: "silk.archive",
    photoURL:
      "https://images.unsplash.com/photo-1524504388940-b1c45237135a?auto=format&fit=crop&w=400&h=400&q=80",
    bio: "Vintage evening and the kind of romance that wrinkles on purpose.",
    styleTags: ["Romantic", "Vintage", "Evening"],
    onboardingComplete: true,
    onboardingStep: 4,
    themePreference: "light",
    createdAt: Date.now() - 86400000 * 80,
    suggested: true,
  },
  {
    userId: "creator-noir",
    displayName: "Julian Noir",
    handle: "studio.noir",
    photoURL:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&h=400&q=80",
    bio: "Charcoal tailoring, oxblood leather, libraries after hours.",
    styleTags: ["Dark Academia", "Tailoring", "Minimalist"],
    onboardingComplete: true,
    onboardingStep: 4,
    themePreference: "dark",
    createdAt: Date.now() - 86400000 * 70,
    suggested: true,
  },
  {
    userId: "creator-coast",
    displayName: "Elsa Form",
    handle: "coastal.form",
    photoURL:
      "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?auto=format&fit=crop&w=400&h=400&q=80",
    bio: "Salted linen and sun-bleached gold. Wardrobe for the long weekend.",
    styleTags: ["Coastal", "Minimalist", "Bohemian"],
    onboardingComplete: true,
    onboardingStep: 4,
    themePreference: "light",
    createdAt: Date.now() - 86400000 * 60,
    suggested: true,
  },
  {
    userId: "creator-chrome",
    displayName: "Nyx Garden",
    handle: "chrome.garden",
    photoURL:
      "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?auto=format&fit=crop&w=400&h=400&q=80",
    bio: "Liquid metal, orchid pink, and the silhouette of tomorrow.",
    styleTags: ["Futurist", "Streetwear", "Evening"],
    onboardingComplete: true,
    onboardingStep: 4,
    themePreference: "dark",
    createdAt: Date.now() - 86400000 * 50,
    suggested: true,
  },
];

export const DEMO_PROFILE: UserProfile = {
  userId: DEMO_USER_ID,
  displayName: "Avery Mode",
  handle: "avery.mode",
  photoURL: "/mode-logo.png",
  bio: "Building a closet that photographs like an editorial and lives like a Tuesday.",
  styleTags: ["Quiet Luxury", "Minimalist", "Streetwear"],
  onboardingComplete: true,
  onboardingStep: 4,
  themePreference: "auto",
  createdAt: Date.now() - 86400000 * 14,
};

const now = Date.now();

export const SEED_POSTS: Post[] = [
  {
    id: "post-luna-1",
    userId: "creator-luna",
    imageUrl: u("photo-1490481651871-ab68de25d43d", ""),
    caption: "Ivory column, no jewelry. The cut is the ornament.",
    hashtags: ["quietluxury", "atelier", "editorial"],
    likes: ["creator-noir", "creator-coast"],
    comments: [
      {
        id: "c1",
        userId: "creator-noir",
        userName: "Julian Noir",
        userPhoto: SUGGESTED_CREATORS[3].photoURL,
        text: "The shoulder line is criminal. In the best way.",
        createdAt: now - 3600000 * 5,
      },
    ],
    shoppable: {
      closetItemId: "seed-ivory-column",
      label: "Ivory column dress",
      sourcingUrl:
        "https://www.net-a-porter.com/en-us/shop/search?q=ivory%20column%20dress",
      priceLabel: "$1,240",
      x: 48,
      y: 62,
    },
    createdAt: now - 3600000 * 8,
  },
  {
    id: "post-luna-2",
    userId: "creator-luna",
    imageUrl: u("photo-1483985988355-763728e1935b", ""),
    caption: "Camel coat over nothing loud. Street as showroom.",
    hashtags: ["minimalist", "camel", "outerwear"],
    likes: ["creator-silk"],
    comments: [],
    shoppable: {
      label: "Double-face camel coat",
      sourcingUrl:
        "https://www.farfetch.com/shopping/women/search/items.aspx?q=camel%20coat",
      priceLabel: "$2,180",
      x: 50,
      y: 40,
    },
    createdAt: now - 3600000 * 30,
  },
  {
    id: "post-neon-1",
    userId: "creator-neon",
    imageUrl: u("photo-1529139574466-a303027c1d8b", ""),
    caption: "Chrome zip, magenta light. Tuesday night uniform.",
    hashtags: ["streetwear", "y2k", "night"],
    likes: ["creator-chrome", DEMO_USER_ID],
    comments: [],
    shoppable: {
      label: "Oversized cargo parachute",
      sourcingUrl: "https://www.ssense.com/en-us/search?q=cargo%20parachute%20pant",
      priceLabel: "$420",
      x: 52,
      y: 70,
    },
    createdAt: now - 3600000 * 3,
  },
  {
    id: "post-neon-2",
    userId: "creator-neon",
    imageUrl: u("photo-1552374196-1ab2a1c593e8", ""),
    caption: "Tailored hoodie is not a contradiction. It is a thesis.",
    hashtags: ["futurist", "tailoring", "kicks"],
    likes: [],
    comments: [],
    createdAt: now - 3600000 * 50,
  },
  {
    id: "post-silk-1",
    userId: "creator-silk",
    imageUrl: u("photo-1515886657613-9f3515b0c78f", ""),
    caption: "Bias silk the color of late grapefruit. Dance floor optional.",
    hashtags: ["evening", "silk", "romantic"],
    likes: ["creator-luna", "creator-coast", DEMO_USER_ID],
    comments: [
      {
        id: "c2",
        userId: "creator-luna",
        userName: "Luna Atelier",
        userPhoto: SUGGESTED_CREATORS[0].photoURL,
        text: "Archive this. The drape is a masterclass.",
        createdAt: now - 3600000 * 2,
      },
    ],
    shoppable: {
      label: "Bias-cut silk slip",
      sourcingUrl:
        "https://www.matchesfashion.com/us/search?q=bias%20silk%20slip%20dress",
      priceLabel: "$890",
      x: 46,
      y: 55,
    },
    createdAt: now - 3600000 * 6,
  },
  {
    id: "post-silk-2",
    userId: "creator-silk",
    imageUrl: u("photo-1496747611176-843222e1e57c", ""),
    caption: "Yellow as a weapon. Vintage, not costume.",
    hashtags: ["vintage", "color", "editorial"],
    likes: ["creator-chrome"],
    comments: [],
    createdAt: now - 3600000 * 40,
  },
  {
    id: "post-noir-1",
    userId: "creator-noir",
    imageUrl: u("photo-1617137968427-85924c800a22", ""),
    caption: "Three-piece in storm wool. Pocket square is a rumor.",
    hashtags: ["tailoring", "darkacademia", "menswear"],
    likes: ["creator-luna"],
    comments: [],
    shoppable: {
      label: "Storm wool suit",
      sourcingUrl: "https://www.mrporter.com/en-us/mens/search?q=charcoal%20wool%20suit",
      priceLabel: "$3,400",
      x: 50,
      y: 48,
    },
    createdAt: now - 3600000 * 12,
  },
  {
    id: "post-noir-2",
    userId: "creator-noir",
    imageUrl: u("photo-1509631179647-0177331693ae", ""),
    caption: "Black, but make it daylight.",
    hashtags: ["minimalist", "black", "editorial"],
    likes: [],
    comments: [],
    createdAt: now - 3600000 * 70,
  },
  {
    id: "post-coast-1",
    userId: "creator-coast",
    imageUrl: u("photo-1469334031218-e382a71b716b", ""),
    caption: "Linen the color of driftwood. No shoes past the dunes.",
    hashtags: ["coastal", "linen", "weekend"],
    likes: ["creator-silk", DEMO_USER_ID],
    comments: [],
    shoppable: {
      label: "Stone linen set",
      sourcingUrl: "https://www.shopbop.com/search?q=linen%20set%20neutral",
      priceLabel: "$340",
      x: 50,
      y: 50,
    },
    createdAt: now - 3600000 * 4,
  },
  {
    id: "post-coast-2",
    userId: "creator-coast",
    imageUrl: u("photo-1524502397800-2eeaad7c3fe5", ""),
    caption: "Gold against sea glass. The only jewelry that matters.",
    hashtags: ["bohemian", "coastal", "gold"],
    likes: ["creator-luna"],
    comments: [],
    createdAt: now - 3600000 * 28,
  },
  {
    id: "post-chrome-1",
    userId: "creator-chrome",
    imageUrl: u("photo-1617922001379-1f3c8276c9ee", ""),
    caption: "Orchid leather, chrome hardware. Garden after the rain.",
    hashtags: ["futurist", "evening", "magenta"],
    likes: ["creator-neon", "creator-silk"],
    comments: [],
    shoppable: {
      label: "Magenta liquid leather",
      sourcingUrl: "https://www.farfetch.com/shopping/women/search/items.aspx?q=magenta%20leather%20dress",
      priceLabel: "$1,760",
      x: 49,
      y: 58,
    },
    createdAt: now - 3600000 * 2,
  },
  {
    id: "post-chrome-2",
    userId: "creator-chrome",
    imageUrl: u("photo-1571513722275-4b41940f54b8", ""),
    caption: "Sculptural silver. Wear it like armor, photograph it like jewelry.",
    hashtags: ["futurist", "metal", "editorial"],
    likes: [],
    comments: [],
    createdAt: now - 3600000 * 55,
  },
  {
    id: "post-demo-1",
    userId: DEMO_USER_ID,
    imageUrl: u("photo-1594938291221-94fb0c37abc8", ""),
    caption: "Charcoal knit, gold hardware. A Tuesday that dressed for Friday.",
    hashtags: ["quietluxury", "knit", "mode"],
    likes: ["creator-luna", "creator-noir"],
    comments: [
      {
        id: "c3",
        userId: "creator-luna",
        userName: "Luna Atelier",
        userPhoto: SUGGESTED_CREATORS[0].photoURL,
        text: "The hex on that knit is doing the most. Saving this.",
        createdAt: now - 1800000,
      },
    ],
    shoppable: {
      closetItemId: "closet-merino",
      label: "Charcoal merino knit",
      sourcingUrl:
        "https://www.net-a-porter.com/en-us/shop/search?q=charcoal%20merino%20sweater",
      priceLabel: "$295",
      x: 50,
      y: 42,
    },
    createdAt: now - 3600000,
  },
];

export const SEED_STORIES: Story[] = [
  {
    id: "story-luna-1",
    userId: "creator-luna",
    mediaUrl: u("photo-1515886657613-9f3515b0c78f", "&h=1400"),
    mediaType: "image",
    createdAt: now - 3600000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [],
  },
  {
    id: "story-luna-2",
    userId: "creator-luna",
    mediaUrl: u("photo-1490481651871-ab68de25d43d", "&h=1400"),
    mediaType: "image",
    createdAt: now - 1800000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [],
  },
  {
    id: "story-neon-1",
    userId: "creator-neon",
    mediaUrl: u("photo-1529139574466-a303027c1d8b", "&h=1400"),
    mediaType: "image",
    createdAt: now - 900000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [],
  },
  {
    id: "story-silk-1",
    userId: "creator-silk",
    mediaUrl: u("photo-1496747611176-843222e1e57c", "&h=1400"),
    mediaType: "image",
    createdAt: now - 7200000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [],
  },
  {
    id: "story-noir-1",
    userId: "creator-noir",
    mediaUrl: u("photo-1617137968427-85924c800a22", "&h=1400"),
    mediaType: "image",
    createdAt: now - 5400000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [DEMO_USER_ID],
  },
  {
    id: "story-coast-1",
    userId: "creator-coast",
    mediaUrl: u("photo-1469334031218-e382a71b716b", "&h=1400"),
    mediaType: "image",
    createdAt: now - 2400000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [],
  },
  {
    id: "story-chrome-1",
    userId: "creator-chrome",
    mediaUrl: u("photo-1617922001379-1f3c8276c9ee", "&h=1400"),
    mediaType: "image",
    createdAt: now - 600000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: [],
  },
  {
    id: "story-demo-1",
    userId: DEMO_USER_ID,
    mediaUrl: u("photo-1594938291221-94fb0c37abc8", "&h=1400"),
    mediaType: "image",
    createdAt: now - 1200000,
    expiresAt: now + STORY_TTL_MS,
    viewedBy: ["creator-luna"],
  },
];

export const SEED_RELATIONSHIPS: Relationship[] = [
  {
    id: `${DEMO_USER_ID}__creator-luna`,
    followerId: DEMO_USER_ID,
    followingId: "creator-luna",
    createdAt: now - 86400000 * 10,
  },
  {
    id: `${DEMO_USER_ID}__creator-neon`,
    followerId: DEMO_USER_ID,
    followingId: "creator-neon",
    createdAt: now - 86400000 * 9,
  },
  {
    id: `${DEMO_USER_ID}__creator-silk`,
    followerId: DEMO_USER_ID,
    followingId: "creator-silk",
    createdAt: now - 86400000 * 8,
  },
  {
    id: `${DEMO_USER_ID}__creator-noir`,
    followerId: DEMO_USER_ID,
    followingId: "creator-noir",
    createdAt: now - 86400000 * 4,
  },
  {
    id: `${DEMO_USER_ID}__creator-coast`,
    followerId: DEMO_USER_ID,
    followingId: "creator-coast",
    createdAt: now - 86400000 * 3,
  },
  {
    id: `${DEMO_USER_ID}__creator-chrome`,
    followerId: DEMO_USER_ID,
    followingId: "creator-chrome",
    createdAt: now - 86400000 * 2,
  },
  {
    id: `creator-luna__${DEMO_USER_ID}`,
    followerId: "creator-luna",
    followingId: DEMO_USER_ID,
    createdAt: now - 86400000 * 2,
  },
  {
    id: `creator-neon__${DEMO_USER_ID}`,
    followerId: "creator-neon",
    followingId: DEMO_USER_ID,
    createdAt: now - 86400000,
  },
  {
    id: "creator-luna__creator-noir",
    followerId: "creator-luna",
    followingId: "creator-noir",
    createdAt: now - 86400000 * 20,
  },
  {
    id: "creator-silk__creator-luna",
    followerId: "creator-silk",
    followingId: "creator-luna",
    createdAt: now - 86400000 * 15,
  },
];

export const DEMO_CLOSET: ClosetItem[] = [
  {
    id: "closet-merino",
    userId: DEMO_USER_ID,
    imageUrl:
      "https://images.unsplash.com/photo-1618354691373-d851c5c3a99b?auto=format&fit=crop&w=700&q=80",
    dominantHexCode: "#3A3A3C",
    materialComposition: "Extra-fine merino wool",
    itemCategory: "Knit sweater",
    name: "Charcoal merino crew",
    sourcingUrl:
      "https://www.net-a-porter.com/en-us/shop/search?q=charcoal%20merino%20crew%20sweater",
    createdAt: now - 86400000 * 6,
  },
  {
    id: "closet-trouser",
    userId: DEMO_USER_ID,
    imageUrl:
      "https://images.unsplash.com/photo-1594938291221-94fb0c37abc8?auto=format&fit=crop&w=700&q=80",
    dominantHexCode: "#1C1C1E",
    materialComposition: "Tropical wool twill",
    itemCategory: "Tailored trousers",
    name: "Ink wool trouser",
    sourcingUrl:
      "https://www.mrporter.com/en-us/mens/search?q=black%20wool%20trouser",
    createdAt: now - 86400000 * 5,
  },
  {
    id: "closet-silk",
    userId: DEMO_USER_ID,
    imageUrl:
      "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=700&q=80",
    dominantHexCode: "#C4A574",
    materialComposition: "Silk-cashmere blend",
    itemCategory: "Shirt jacket",
    name: "Camel silk shacket",
    sourcingUrl:
      "https://www.farfetch.com/shopping/women/search/items.aspx?q=camel%20silk%20shirt%20jacket",
    createdAt: now - 86400000 * 4,
  },
  {
    id: "closet-heel",
    userId: DEMO_USER_ID,
    imageUrl:
      "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=700&q=80",
    dominantHexCode: "#8C2F3B",
    materialComposition: "Patent leather",
    itemCategory: "Heeled sandal",
    name: "Oxblood patent heel",
    sourcingUrl:
      "https://www.net-a-porter.com/en-us/shop/search?q=oxblood%20patent%20heel",
    createdAt: now - 86400000 * 3,
  },
  {
    id: "closet-bag",
    userId: DEMO_USER_ID,
    imageUrl:
      "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=700&q=80",
    dominantHexCode: "#E23E8C",
    materialComposition: "Smooth calf leather",
    itemCategory: "Mini bag",
    name: "Magenta lens bag",
    sourcingUrl:
      "https://www.ssense.com/en-us/search?q=magenta%20mini%20leather%20bag",
    createdAt: now - 86400000 * 2,
  },
  {
    id: "closet-tee",
    userId: DEMO_USER_ID,
    imageUrl:
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=700&q=80",
    dominantHexCode: "#F5F0E8",
    materialComposition: "Organic cotton jersey",
    itemCategory: "T-shirt",
    name: "Ivory studio tee",
    sourcingUrl: "https://www.shopbop.com/search?q=ivory%20cotton%20tee",
    createdAt: now - 86400000,
  },
];

export const DEMO_EARNINGS: EarningsSummary = {
  totalClicks: 47,
  estimatedCommission: 186.4,
  currency: "USD",
  events: [
    {
      id: "e1",
      label: "Ivory column dress",
      amount: 99.2,
      at: now - 86400000 * 2,
    },
    {
      id: "e2",
      label: "Charcoal merino knit",
      amount: 23.6,
      at: now - 86400000,
    },
    {
      id: "e3",
      label: "Magenta liquid leather",
      amount: 63.6,
      at: now - 3600000 * 6,
    },
  ],
};

export const DEMO_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "n1",
    type: "follow",
    fromUserId: "creator-luna",
    fromName: "Luna Atelier",
    fromPhoto: SUGGESTED_CREATORS[0].photoURL,
    text: "started following you",
    createdAt: now - 3600000 * 5,
    read: false,
  },
  {
    id: "n2",
    type: "like",
    fromUserId: "creator-noir",
    fromName: "Julian Noir",
    fromPhoto: SUGGESTED_CREATORS[3].photoURL,
    text: "liked your editorial",
    postId: "post-demo-1",
    createdAt: now - 3600000 * 2,
    read: false,
  },
  {
    id: "n3",
    type: "story_reaction",
    fromUserId: "creator-luna",
    fromName: "Luna Atelier",
    fromPhoto: SUGGESTED_CREATORS[0].photoURL,
    text: "reacted ♥ to your story",
    storyId: "story-demo-1",
    createdAt: now - 900000,
    read: false,
  },
  {
    id: "n4",
    type: "comment",
    fromUserId: "creator-luna",
    fromName: "Luna Atelier",
    fromPhoto: SUGGESTED_CREATORS[0].photoURL,
    text: "commented on your editorial",
    postId: "post-demo-1",
    createdAt: now - 1800000,
    read: true,
  },
];

export function demoThreadSeed(uid: string): {
  threads: ThreadMeta[];
  messages: Record<string, Message[]>;
} {
  const luna = SUGGESTED_CREATORS[0];
  const neon = SUGGESTED_CREATORS[1];
  const t1 = [uid, luna.userId].sort().join("__");
  const t2 = [uid, neon.userId].sort().join("__");
  return {
    threads: [
      {
        id: t1,
        peerId: luna.userId,
        peerName: luna.displayName,
        peerPhoto: luna.photoURL,
        lastText: "The hex on that knit is doing the most.",
        lastAt: now - 1700000,
        unread: 1,
      },
      {
        id: t2,
        peerId: neon.userId,
        peerName: neon.displayName,
        peerPhoto: neon.photoURL,
        lastText: "Drop the sourcing link for those cargos?",
        lastAt: now - 3600000 * 9,
        unread: 0,
      },
    ],
    messages: {
      [t1]: [
        {
          id: "m1",
          threadId: t1,
          fromUserId: luna.userId,
          text: "Your story from this morning — the charcoal knit. Studio light?",
          createdAt: now - 3600000 * 4,
        },
        {
          id: "m2",
          threadId: t1,
          fromUserId: uid,
          text: "North window, 4pm. I digitized it into the closet if you want the match.",
          closetItemId: "closet-merino",
          closetName: "Charcoal merino crew",
          closetImage: DEMO_CLOSET[0].imageUrl,
          closetUrl: DEMO_CLOSET[0].sourcingUrl,
          createdAt: now - 3600000 * 3,
        },
        {
          id: "m3",
          threadId: t1,
          fromUserId: luna.userId,
          text: "The hex on that knit is doing the most.",
          createdAt: now - 1700000,
        },
      ],
      [t2]: [
        {
          id: "m4",
          threadId: t2,
          fromUserId: neon.userId,
          text: "Drop the sourcing link for those cargos?",
          createdAt: now - 3600000 * 9,
        },
      ],
    },
  };
}

export const DEFAULT_STYLE: StyleTag[] = [
  "Streetwear",
  "Minimalist",
  "Quiet Luxury",
];

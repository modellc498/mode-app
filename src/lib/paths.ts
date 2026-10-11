export const APP_ID =
  process.env.NEXT_PUBLIC_APP_ID?.trim() || "mode-v1";

export const paths = {
  root: () => `artifacts/${APP_ID}`,
  userRoot: (uid: string) => `artifacts/${APP_ID}/users/${uid}`,
  profile: (uid: string) => `artifacts/${APP_ID}/users/${uid}/profile/userInfo`,
  closetCol: (uid: string) => `artifacts/${APP_ID}/users/${uid}/closetItems`,
  closetItem: (uid: string, id: string) =>
    `artifacts/${APP_ID}/users/${uid}/closetItems/${id}`,
  earnings: (uid: string) => `artifacts/${APP_ID}/users/${uid}/earnings/summary`,
  payoutSettings: (uid: string) => `artifacts/${APP_ID}/users/${uid}/payoutSettings/main`,
  notifications: (uid: string) =>
    `artifacts/${APP_ID}/users/${uid}/notifications`,
  notification: (uid: string, id: string) =>
    `artifacts/${APP_ID}/users/${uid}/notifications/${id}`,
  messages: (uid: string) => `artifacts/${APP_ID}/users/${uid}/messages`,
  thread: (uid: string, threadId: string) =>
    `artifacts/${APP_ID}/users/${uid}/messages/${threadId}`,
  messageItems: (uid: string, threadId: string) =>
    `artifacts/${APP_ID}/users/${uid}/messages/${threadId}/items`,
  messageItem: (uid: string, threadId: string, id: string) =>
    `artifacts/${APP_ID}/users/${uid}/messages/${threadId}/items/${id}`,
  savedOutfits: (uid: string) =>
    `artifacts/${APP_ID}/users/${uid}/savedOutfits`,
  savedOutfit: (uid: string, id: string) =>
    `artifacts/${APP_ID}/users/${uid}/savedOutfits/${id}`,
  publicData: () => `artifacts/${APP_ID}/public/data`,
  posts: () => `artifacts/${APP_ID}/public/data/posts`,
  post: (id: string) => `artifacts/${APP_ID}/public/data/posts/${id}`,
  relationships: () => `artifacts/${APP_ID}/public/data/relationships`,
  relationship: (id: string) =>
    `artifacts/${APP_ID}/public/data/relationships/${id}`,
  stories: () => `artifacts/${APP_ID}/public/data/stories`,
  story: (id: string) => `artifacts/${APP_ID}/public/data/stories/${id}`,
  storyClocks: () => `artifacts/${APP_ID}/public/data/storyClocks`,
  storyClock: (userId: string) =>
    `artifacts/${APP_ID}/public/data/storyClocks/${userId}`,
  creators: () => `artifacts/${APP_ID}/public/data/creators`,
  creator: (uid: string) => `artifacts/${APP_ID}/public/data/creators/${uid}`,
  auraScores: () => `artifacts/${APP_ID}/public/data/auraScores`,
  auraScore: (id: string) =>
    `artifacts/${APP_ID}/public/data/auraScores/${id}`,
  atelierBoards: () => `artifacts/${APP_ID}/public/data/atelierBoards`,
  atelierBoard: (id: string) =>
    `artifacts/${APP_ID}/public/data/atelierBoards/${id}`,
};

export function splitPath(path: string): string[] {
  return path.split("/").filter(Boolean);
}

export function isDocPath(path: string): boolean {
  return splitPath(path).length % 2 === 0;
}

export function auraId(postId: string, viewerId: string) {
  return `${postId}__${viewerId}`;
}

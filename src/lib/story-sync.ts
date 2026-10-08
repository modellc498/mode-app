import { getDataLayer } from "@/lib/data-layer";
import { deleteMedia } from "@/lib/media-store";
import { paths } from "@/lib/paths";
import type { Story, StoryClock } from "@/lib/types";

export const IMAGE_DWELL_MS = 5500;

export function liveStoriesFor(stories: Story[], userId: string, now = Date.now()): Story[] {
  return stories
    .filter((s) => s.userId === userId && s.expiresAt > now)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function clockOffset(clock: StoryClock, now = Date.now()) {
  const dur = clock.durationMs > 200 ? clock.durationMs : IMAGE_DWELL_MS;
  const elapsed = Math.max(0, now - clock.epoch);
  return {
    offsetMs: elapsed % dur,
    elapsed,
    dur,
    shouldAdvance: clock.durationMs > 200 && elapsed >= clock.durationMs,
  };
}

export function latestStory(list: Story[]): Story | undefined {
  return [...list].sort((a, b) => b.createdAt - a.createdAt)[0];
}

/** Next reel item in upload order, wrapping after the last. An expired current jumps to whatever follows it. */
export function nextStory(
  stories: Story[],
  userId: string,
  currentId: string | null,
  now = Date.now(),
): Story | null {
  const live = liveStoriesFor(stories, userId, now);
  if (!live.length) return null;
  if (!currentId) return live[0];
  const index = live.findIndex((s) => s.id === currentId);
  if (index >= 0) return live[(index + 1) % live.length];
  const gone = stories.find((s) => s.id === currentId && s.userId === userId);
  if (!gone) return live[0];
  return live.find((s) => s.createdAt > gone.createdAt) ?? live[0];
}

let clockGeneration = 0;
let clockTail: Promise<void> = Promise.resolve();

export async function startClock(
  userId: string,
  storyId: string,
  durationMs = 0,
  /** Start part-way in, so a paused or skimmed viewer can re-anchor the shared clock. */
  offsetMs = 0,
): Promise<void> {
  const gen = ++clockGeneration;
  const startedAt = Date.now() - Math.max(0, offsetMs);
  const run = clockTail.then(async () => {
    if (gen !== clockGeneration) return;
    await getDataLayer().setDoc(paths.storyClock(userId), {
      userId,
      storyId,
      epoch: startedAt,
      durationMs,
    } satisfies StoryClock);
  });
  clockTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function reportClockDuration(
  clock: StoryClock,
  durationMs: number,
): Promise<void> {
  if (!Number.isFinite(durationMs) || durationMs < 400) return;
  if (Math.abs((clock.durationMs || 0) - durationMs) < 180) return;
  await getDataLayer().setDoc(paths.storyClock(clock.userId), {
    durationMs: Math.round(durationMs),
  });
}

export async function ensureClock(userId: string, stories: Story[], clock: StoryClock | null) {
  const seen = clockGeneration;
  const live = liveStoriesFor(stories, userId);
  if (!live.length) return;
  const valid = clock && live.some((s) => s.id === clock.storyId);
  if (valid) return;
  if (clock && !stories.some((s) => s.id === clock.storyId && s.userId === userId)) return;
  if (seen !== clockGeneration) return;
  const lead = clock ? nextStory(stories, userId, clock.storyId) : live[live.length - 1];
  if (!lead) return;
  await startClock(userId, lead.id, lead.mediaType === "image" ? IMAGE_DWELL_MS : 0);
}

const advancedClocks = new Set<string>();

export async function advanceClock(userId: string, stories: Story[], clock: StoryClock) {
  const key = `${userId}:${clock.storyId}:${clock.epoch}`;
  if (advancedClocks.has(key)) return;
  const current = stories.find((s) => s.id === clock.storyId && s.userId === userId);
  if (current && current.expiresAt <= Date.now()) return;
  const live = liveStoriesFor(stories, userId);
  if (live.length < 2) return;
  advancedClocks.add(key);
  const next = nextStory(stories, userId, clock.storyId);
  if (!next || next.id === clock.storyId) return;
  await startClock(userId, next.id, next.mediaType === "image" ? IMAGE_DWELL_MS : 0);
}

let sweepTail: Promise<void> = Promise.resolve();
const sweptIds = new Set<string>();

/** Drop stories whose 24h TTL has passed, then keep the remaining reel on the shared clock. */
export function sweepExpiredStories(stories: Story[], clocks: StoryClock[], now = Date.now()) {
  const expired = stories.filter((s) => s.expiresAt <= now && !sweptIds.has(s.id));
  if (!expired.length) return Promise.resolve();
  for (const story of expired) sweptIds.add(story.id);
  const run = sweepTail.then(() => dropExpired(stories, clocks, expired, now));
  sweepTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function dropExpired(
  stories: Story[],
  clocks: StoryClock[],
  expired: Story[],
  now: number,
) {
  const layer = getDataLayer();
  for (const story of expired) {
    await deleteMedia(story.mediaUrl).catch(() => undefined);
    await layer.deleteDoc(paths.story(story.id));
  }
  const users = [...new Set(expired.map((s) => s.userId))];
  for (const userId of users) {
    const live = liveStoriesFor(stories, userId, now);
    const clock = clocks.find((c) => c.userId === userId) ?? null;
    if (!live.length) {
      const clear = { headerMediaUrl: "", headerMediaType: "image" as const };
      await layer.setDoc(paths.profile(userId), clear);
      await layer.setDoc(paths.creator(userId), clear);
      await layer.deleteDoc(paths.storyClock(userId));
      continue;
    }
    const stillOnAir = clock && live.some((s) => s.id === clock.storyId);
    if (stillOnAir) continue;
    const anchor = clock?.storyId ?? expired.find((s) => s.userId === userId)?.id ?? null;
    const next = nextStory(stories, userId, anchor, now);
    if (!next) continue;
    await startClock(userId, next.id, next.mediaType === "image" ? IMAGE_DWELL_MS : 0);
    const header = { headerMediaUrl: next.mediaUrl, headerMediaType: next.mediaType };
    await layer.setDoc(paths.profile(userId), header);
    await layer.setDoc(paths.creator(userId), header);
  }
}

export async function publishStory(
  userId: string,
  media: { url: string; type: "image" | "video" },
  ttlMs: number,
) {
  const id = `story_${Math.random().toString(36).slice(2, 10)}`;
  const now = Date.now();
  const layer = getDataLayer();
  await layer.setDoc(paths.story(id), {
    id,
    userId,
    mediaUrl: media.url,
    mediaType: media.type,
    createdAt: now,
    expiresAt: now + ttlMs,
    viewedBy: [userId],
  } satisfies Story);
  await startClock(userId, id, media.type === "image" ? IMAGE_DWELL_MS : 0);
  const header = { headerMediaUrl: media.url, headerMediaType: media.type };
  await layer.setDoc(paths.profile(userId), header);
  await layer.setDoc(paths.creator(userId), header);
  return id;
}

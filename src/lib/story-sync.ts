import { getDataLayer } from "@/lib/data-layer";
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

export async function startClock(
  userId: string,
  storyId: string,
  durationMs = 0,
): Promise<void> {
  await getDataLayer().setDoc(paths.storyClock(userId), {
    userId,
    storyId,
    epoch: Date.now(),
    durationMs,
  } satisfies StoryClock);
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
  const live = liveStoriesFor(stories, userId);
  if (!live.length) return;
  const valid = clock && live.some((s) => s.id === clock.storyId);
  if (valid) return;
  const lead = latestStory(live);
  if (!lead) return;
  await startClock(userId, lead.id, lead.mediaType === "image" ? IMAGE_DWELL_MS : 0);
}

export async function advanceClock(userId: string, stories: Story[], clock: StoryClock) {
  const live = liveStoriesFor(stories, userId);
  if (!live.length) return;
  const i = live.findIndex((s) => s.id === clock.storyId);
  const next = live[(i >= 0 ? i + 1 : 0) % live.length];
  if (!next) return;
  await startClock(
    userId,
    next.id,
    next.mediaType === "image" ? IMAGE_DWELL_MS : 0,
  );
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
  return id;
}

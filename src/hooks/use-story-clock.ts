"use client";

import { useEffect, useMemo } from "react";
import { useLiveCollection, useLiveDoc } from "@/hooks/use-collection";
import { paths } from "@/lib/paths";
import {
  clockOffset,
  ensureClock,
  liveStoriesFor,
} from "@/lib/story-sync";
import type { Story, StoryClock } from "@/lib/types";

export function useStoryClock(userId: string | null | undefined) {
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const { doc: clock } = useLiveDoc<StoryClock>(
    userId ? paths.storyClock(userId) : null,
  );

  const live = useMemo(
    () => (userId ? liveStoriesFor(stories, userId) : []),
    [stories, userId],
  );

  useEffect(() => {
    if (!userId) return;
    void ensureClock(userId, stories, clock);
  }, [userId, stories, clock]);

  const current = useMemo(() => {
    if (!clock) return live[live.length - 1] ?? null;
    return live.find((s) => s.id === clock.storyId) ?? latestOrNull(live);
  }, [clock, live]);

  return {
    clock,
    current,
    live,
    offsetMs: clock ? clockOffset(clock).offsetMs : 0,
  };
}

function latestOrNull(live: Story[]) {
  return [...live].sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

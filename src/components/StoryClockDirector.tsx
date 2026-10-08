"use client";

import { useEffect } from "react";
import { useLiveCollection } from "@/hooks/use-collection";
import { paths } from "@/lib/paths";
import { advanceClock, clockOffset, liveStoriesFor } from "@/lib/story-sync";
import type { Story, StoryClock } from "@/lib/types";

/** Single master ticker so Feed tray + Profile header advance together. */
export function StoryClockDirector() {
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const { docs: clocks } = useLiveCollection<StoryClock>(paths.storyClocks());

  useEffect(() => {
    const tick = () => {
      for (const clock of clocks) {
        const live = liveStoriesFor(stories, clock.userId);
        if (live.length < 2) continue;
        const { shouldAdvance } = clockOffset(clock);
        if (shouldAdvance) void advanceClock(clock.userId, stories, clock);
      }
    };
    const id = window.setInterval(tick, 280);
    tick();
    return () => window.clearInterval(id);
  }, [clocks, stories]);

  return null;
}

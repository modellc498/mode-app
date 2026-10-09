"use client";

import { useRef, useState } from "react";
import { ModeCamera, type ModeCapture } from "@/features/create/StoryCamera";
import { ProfileReel, permanentHeader, type HeaderSource } from "@/components/ProfileReel";
import { useAuth } from "@/contexts/auth-context";
import { useAppNav } from "@/contexts/app-nav-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { getDataLayer } from "@/lib/data-layer";
import { deleteMedia, isMediaRef, resolveMediaUrl, saveMedia } from "@/lib/media-store";
import { paths } from "@/lib/paths";
import { latestStory, liveStoriesFor } from "@/lib/story-sync";
import type { Story, UserProfile } from "@/lib/types";

const SOURCES: { id: HeaderSource; label: string; note: string }[] = [
  { id: "both", label: "Both", note: "Your story while it is live, then your header video." },
  { id: "story", label: "Story", note: "Only your current story. Your photo when there is none." },
  { id: "header", label: "Header video", note: "Always your header video, even while a story is live." },
];

/** Edit Profile: choose a permanent looping header video, and whether the live story takes over. */
export function HeaderReelPicker() {
  const { user } = useAuth();
  const { profile, push } = useAppNav();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [cam, setCam] = useState(false);
  const [note, setNote] = useState("");
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const live = user ? liveStoriesFor(stories, user.uid) : [];
  const source: HeaderSource = profile?.headerSource ?? "both";
  const header = permanentHeader(profile);

  async function persist(partial: Partial<UserProfile>) {
    if (!user) return;
    const layer = getDataLayer();
    await layer.setDoc(paths.profile(user.uid), partial);
    await layer.setDoc(paths.creator(user.uid), partial);
  }

  async function setHeaderFrom(blob: Blob, type: "video" | "image") {
    const url = await saveMedia(blob);
    const old = profile?.headerVideoUrl;
    await persist({ headerVideoUrl: url, headerVideoType: type, headerVideoAt: Date.now() });
    // Its own copy: stories never share it, so dropping the old pick cannot break a story.
    if (old && old !== url) void deleteMedia(old).catch(() => undefined);
  }

  async function onFile(file: File | undefined) {
    if (!file || !user) return;
    setBusy(true);
    setNote("");
    try {
      await setHeaderFrom(file, file.type.startsWith("image") ? "image" : "video");
      setNote("Header video saved. It loops on your profile and your story card.");
    } catch {
      setNote("That file did not save. Try another clip.");
    } finally {
      setBusy(false);
    }
  }

  /** Shot with the shared MODE camera (header context): a clip comes back as a Blob, a still as JPEG. */
  async function onShot(shot: ModeCapture) {
    setCam(false);
    if (!user) return;
    setBusy(true);
    setNote("");
    try {
      if (shot.type === "video") await setHeaderFrom(shot.blob, "video");
      else if (shot.type === "image") await setHeaderFrom(await fetch(shot.dataUrl).then((res) => res.blob()), "image");
      else await setHeaderFrom(shot.file, shot.file.type.startsWith("image") ? "image" : "video");
      setNote("Header video saved. It loops on your profile and your story card.");
    } catch {
      setNote("That clip did not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyCurrentStory() {
    const story = latestStory(live);
    if (!story) return;
    setBusy(true);
    setNote("");
    try {
      // Copy it: the story itself is deleted after 24 hours, the header is not.
      const src = isMediaRef(story.mediaUrl) ? await resolveMediaUrl(story.mediaUrl) : story.mediaUrl;
      const blob = await fetch(src).then((res) => res.blob());
      await setHeaderFrom(blob, story.mediaType);
      setNote("Your current story is now your permanent header.");
    } catch {
      setNote("Could not copy that story. Try uploading the clip instead.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="profile-board-pane header-reel-pane" data-header-source={source}>
      <h3>Header Video</h3>
      <div className="header-reel-preview">
        {user ? <ProfileReel userId={user.uid} person={profile} fallback={profile?.photoURL} /> : null}
      </div>
      <p className="profile-mini-label" style={{ marginTop: 12 }}>
        Show in header
      </p>
      <div className="header-reel-modes" role="radiogroup" aria-label="Header source">
        {SOURCES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={source === item.id}
            data-on={source === item.id ? "yes" : "no"}
            onClick={() => void persist({ headerSource: item.id })}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="header-reel-note">{SOURCES.find((item) => item.id === source)?.note}</p>
      <div className="header-reel-actions">
        <button type="button" className="is-gold" disabled={busy} onClick={() => push({ type: "create", view: "story" })}>
          Post video to Your Story
        </button>
        <button type="button" disabled={busy} onClick={() => setCam(true)}>
          Record header
        </button>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
          {header ? "Change header video" : "Add header video"}
        </button>
        <button type="button" disabled={busy || live.length === 0} onClick={() => void copyCurrentStory()}>
          Use current story
        </button>
        {profile?.headerVideoUrl ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void persist({ headerVideoUrl: "", headerVideoType: "video", headerVideoAt: 0 })}
          >
            Remove
          </button>
        ) : null}
      </div>
      {note ? <p className="header-reel-note">{note}</p> : null}
      <input
        ref={fileRef}
        type="file"
        accept="video/*,image/*"
        className="sr-only"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {cam && <ModeCamera context="header" onClose={() => setCam(false)} onCapture={onShot} />}
    </section>
  );
}

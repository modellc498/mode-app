"use client";

import { useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { ModeCamera } from "@/features/create/StoryCamera";
import { compressImage } from "@/lib/utils";
import { AvatarCropper } from "@/features/camera/AvatarCropper";

/**
 * Profile portrait: the avatar circle with "Take portrait" (the shared MODE camera, selfie lens,
 * circle guide, square 640px crop) and "Library". The photo stays a local data URL; the caller
 * persists it the same way it always did.
 */
export function PortraitPicker({
  photo,
  name,
  size = 112,
  onPhoto,
  onError,
}: {
  photo: string;
  name: string;
  size?: number;
  onPhoto: (dataUrl: string) => void;
  onError?: () => void;
}) {
  const [cam, setCam] = useState(false);
  const [crop, setCrop] = useState<string | null>(null);
  const libRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col items-center" data-portrait-picker="">
      <button type="button" aria-label="Take portrait" onClick={() => setCam(true)} className="rounded-full">
        <Avatar src={photo} name={name || "You"} size={size} />
      </button>
      <div className="mt-0 flex items-center gap-4 text-[11px] uppercase tracking-[0.28em] text-[var(--accent-gold)]">
        <button type="button" className="py-3" onClick={() => setCam(true)}>
          Take portrait
        </button>
        <span aria-hidden className="text-[var(--text-muted)]">
          ·
        </span>
        <button type="button" className="py-3" onClick={() => libRef.current?.click()}>
          Library
        </button>
      </div>
      <input
        ref={libRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            setCrop(await compressImage(file, 2048, 0.92));
          } catch {
            onError?.();
          }
        }}
      />
      {crop && (
        <AvatarCropper
          src={crop}
          onCancel={() => setCrop(null)}
          onSave={(url) => {
            setCrop(null);
            onPhoto(url);
          }}
        />
      )}
      {cam && (
        <ModeCamera
          context="avatar"
          onClose={() => setCam(false)}
          onCapture={(shot) => {
            setCam(false);
            if (shot.type === "image") setCrop(shot.dataUrl);
          }}
        />
      )}
    </div>
  );
}

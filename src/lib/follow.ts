import { getDataLayer } from "./data-layer";
import { paths } from "./paths";

export function relationshipId(followerId: string, followingId: string) {
  return `${followerId}__${followingId}`;
}

export async function toggleFollow(opts: {
  me: string;
  target: string;
  linked: boolean;
  fromName?: string;
  fromPhoto?: string;
}) {
  if (!opts.me || !opts.target || opts.me === opts.target) return;
  const id = relationshipId(opts.me, opts.target);
  const layer = getDataLayer();
  if (opts.linked) {
    await layer.deleteDoc(paths.relationship(id));
    return;
  }
  await layer.setDoc(paths.relationship(id), {
    id,
    followerId: opts.me,
    followingId: opts.target,
    createdAt: Date.now(),
  });
  await layer.addDoc(paths.notifications(opts.target), {
    type: "follow",
    fromUserId: opts.me,
    fromName: opts.fromName || "Someone",
    fromPhoto: opts.fromPhoto || "/mode-mark.png",
    text: "started following you",
    createdAt: Date.now(),
    read: false,
  });
}

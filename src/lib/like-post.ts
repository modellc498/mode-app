import { getDataLayer } from "./data-layer";
import { paths } from "./paths";
import type { Post, UserProfile } from "./types";

export async function likePost(
  post: Post,
  me: { uid: string; displayName?: string | null; photoURL?: string | null },
  profile?: Pick<UserProfile, "displayName" | "photoURL"> | null,
) {
  if (post.likes?.includes(me.uid)) return;
  const layer = getDataLayer();
  await layer.setDoc(paths.post(post.id), {
    likes: [...(post.likes ?? []), me.uid],
  });
  if (post.userId !== me.uid) {
    await layer.addDoc(paths.notifications(post.userId), {
      type: "like",
      fromUserId: me.uid,
      fromName: profile?.displayName || me.displayName || "Someone",
      fromPhoto: profile?.photoURL || me.photoURL || "/mode-logo.png",
      text: "liked your editorial",
      postId: post.id,
      createdAt: Date.now(),
      read: false,
    });
  }
}

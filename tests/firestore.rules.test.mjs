// Run: npx firebase emulators:exec --only firestore "node --test tests/firestore.rules.test.mjs"  (needs Java 11+)
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { test, after } from "node:test";
import { doc, setDoc, updateDoc, deleteDoc, getDoc } from "firebase/firestore";
const env = await initializeTestEnvironment({ projectId: "demo-mode", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
const R = "artifacts/mode-v1";
const a = env.authenticatedContext("alice").firestore(), b = env.authenticatedContext("bob").firestore(), anon = env.unauthenticatedContext().firestore();
after(() => env.cleanup());
test("profile: owner writes, no self-verification", async () => {
  await assertSucceeds(setDoc(doc(a, `${R}/users/alice/profile/userInfo`), { handle: "alice" }));
  await assertFails(setDoc(doc(b, `${R}/users/alice/profile/userInfo`), { handle: "x" }));
  await assertFails(setDoc(doc(a, `${R}/users/alice/profile/userInfo`), { verified: true }, { merge: true }));
  await assertFails(setDoc(doc(a, `${R}/public/data/creators/alice`), { badge: "user" }));
  await assertFails(setDoc(doc(anon, `${R}/public/data/creators/alice`), { handle: "a" }));
});
test("posts: likes/comments only as self", async () => {
  const p = `${R}/public/data/posts/p1`;
  await assertSucceeds(setDoc(doc(a, p), { userId: "alice", likes: [], comments: [] }));
  await assertFails(setDoc(doc(b, `${R}/public/data/posts/p2`), { userId: "alice" }));
  await assertSucceeds(updateDoc(doc(b, p), { likes: ["bob"] }));
  await assertFails(updateDoc(doc(b, p), { likes: ["bob", "carol"] }));
  await assertSucceeds(updateDoc(doc(b, p), { comments: [{ userId: "bob", text: "hi" }] }));
  await assertFails(updateDoc(doc(b, p), { comments: [{ userId: "bob", text: "hi" }, { userId: "alice", text: "fake" }] }));
  await assertFails(deleteDoc(doc(b, p)));
});
test("follows + notifications", async () => {
  await assertSucceeds(setDoc(doc(b, `${R}/public/data/relationships/bob__alice`), { followerId: "bob", followingId: "alice" }));
  await assertFails(setDoc(doc(b, `${R}/public/data/relationships/alice__bob`), { followerId: "alice", followingId: "bob" }));
  await assertSucceeds(setDoc(doc(b, `${R}/users/alice/notifications/n1`), { type: "follow", fromUserId: "bob" }));
  await assertFails(setDoc(doc(b, `${R}/users/alice/notifications/n2`), { type: "follow", fromUserId: "carol" }));
  await assertFails(getDoc(doc(b, `${R}/users/alice/notifications/n1`)));
});
test("DMs participants only", async () => {
  await assertSucceeds(setDoc(doc(b, `${R}/users/alice/messages/t1`), { peerId: "bob", lastText: "yo" }));
  await assertSucceeds(setDoc(doc(b, `${R}/users/alice/messages/t1/items/m1`), { fromUserId: "bob", text: "yo" }));
  await assertFails(setDoc(doc(b, `${R}/users/alice/messages/t1/items/m2`), { fromUserId: "alice", text: "spoof" }));
  await assertFails(getDoc(doc(b, `${R}/users/alice/messages/t1/items/m1`)));
});
test("stories: viewers only add self", async () => {
  const s = `${R}/public/data/stories/s1`;
  await assertSucceeds(setDoc(doc(a, s), { userId: "alice", viewedBy: [], expiresAt: Date.now() + 864e5 }));
  await assertSucceeds(updateDoc(doc(b, s), { viewedBy: ["bob"] }));
  await assertFails(updateDoc(doc(b, s), { expiresAt: 0 }));
});

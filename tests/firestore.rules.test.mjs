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
test("affiliate: server-only money docs, owner reads own", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, `${R}/affiliateClicks/c1`), { posterUid: "alice" });
    await setDoc(doc(d, `${R}/affiliateConversions/v1`), { posterUid: "alice", status: "pending" });
    await setDoc(doc(d, `${R}/affiliateLedger/l1`), { uid: "alice", amount: 6.38 });
    await setDoc(doc(d, `${R}/affiliatePayouts/p1`), { uid: "alice", amount: 30 });
    await setDoc(doc(d, `${R}/users/alice/earnings/summary`), { pending: 6.38 });
  });
  await assertFails(getDoc(doc(a, `${R}/affiliateClicks/c1`)));
  await assertFails(setDoc(doc(a, `${R}/affiliateClicks/c2`), { posterUid: "alice" }));
  await assertSucceeds(getDoc(doc(a, `${R}/affiliateConversions/v1`)));
  await assertFails(getDoc(doc(b, `${R}/affiliateConversions/v1`)));
  await assertFails(updateDoc(doc(a, `${R}/affiliateConversions/v1`), { status: "approved" }));
  await assertSucceeds(getDoc(doc(a, `${R}/affiliateLedger/l1`)));
  await assertFails(getDoc(doc(b, `${R}/affiliateLedger/l1`)));
  await assertFails(setDoc(doc(a, `${R}/affiliateLedger/l2`), { uid: "alice", amount: 999 }));
  await assertSucceeds(getDoc(doc(a, `${R}/affiliatePayouts/p1`)));
  await assertFails(setDoc(doc(a, `${R}/affiliatePayouts/p2`), { uid: "alice", amount: 1 }));
  await assertSucceeds(getDoc(doc(a, `${R}/users/alice/earnings/summary`)));
  await assertFails(getDoc(doc(b, `${R}/users/alice/earnings/summary`)));
  await assertFails(setDoc(doc(a, `${R}/users/alice/earnings/summary`), { approved: 1e6 }));
  await assertFails(getDoc(doc(a, `${R}/affiliateConfig/main`)));
});
test("affiliate: payout settings owner-only + validated; post tags capped", async () => {
  const ps = `${R}/users/alice/payoutSettings/main`;
  await assertSucceeds(setDoc(doc(a, ps), { method: "paypal", paypalEmail: "a@x.co", updatedAt: 1 }));
  await assertFails(setDoc(doc(a, ps), { method: "paypal", paypalEmail: "nope" }));
  await assertFails(setDoc(doc(a, ps), { method: "wire", paypalEmail: "a@x.co" }));
  await assertFails(setDoc(doc(a, ps), { method: "paypal", paypalEmail: "a@x.co", balance: 5 }));
  await assertFails(getDoc(doc(b, ps)));
  await assertFails(setDoc(doc(b, ps), { method: "paypal", paypalEmail: "b@x.co" }));
  const tag = { id: "t", name: "Jacket", url: "https://x.co/j", x: 50, y: 50 };
  await assertSucceeds(setDoc(doc(a, `${R}/public/data/posts/pt`), { userId: "alice", likes: [], comments: [], productTags: [tag] }));
  await assertFails(setDoc(doc(a, `${R}/public/data/posts/pt2`), { userId: "alice", productTags: Array(11).fill(tag) }));
  await assertFails(updateDoc(doc(b, `${R}/public/data/posts/pt`), { productTags: [] }));
});

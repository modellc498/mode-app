import type {
  AtelierBadge,
  IdentityDoc,
  IdentityDocKind,
  IdentityVerification,
  UserProfile,
  VerificationSubscription,
} from "@/lib/types";

export const VERIFICATION_PRODUCT_ID = "mode.verification.monthly" as const;
export const VERIFICATION_PRICE_LABEL = "$10/month";

const LOCK_KEY = "mode-verify-lock";

export type TierDoc = { kind: IdentityDocKind; label: string; hint: string };

export const TIER_DOCS: Record<AtelierBadge, TierDoc[]> = {
  user: [
    { kind: "face", label: "Facial scan", hint: "A clear photo of your face" },
    { kind: "license", label: "Driver’s license", hint: "Front of the license" },
  ],
  company: [
    { kind: "license", label: "Driver’s license", hint: "Front of the signing officer’s license" },
    { kind: "incorporation", label: "Articles of incorporation", hint: "The filed formation document" },
  ],
  ai: [
    { kind: "license", label: "Driver’s license", hint: "Front of the owner’s license" },
    {
      kind: "ai-ownership",
      label: "Ownership screenshots",
      hint: "Screenshots proving you own the AI character",
    },
  ],
};

export function requiredDocs(tier: AtelierBadge): TierDoc[] {
  return TIER_DOCS[tier];
}

export function subscriptionActive(sub?: VerificationSubscription | null, now = Date.now()): boolean {
  if (!sub) return false;
  if (sub.status !== "active" && sub.status !== "grace" && sub.status !== "trial") return false;
  if (sub.productId !== VERIFICATION_PRODUCT_ID) return false;
  if (sub.expiresAt != null && sub.expiresAt <= now) return false;
  return true;
}

export function identityApproved(
  identity?: IdentityVerification | null,
  tier?: AtelierBadge | null,
): boolean {
  if (!identity || identity.status !== "approved") return false;
  if (tier && identity.tier && identity.tier !== tier) return false;
  const needed = tier ? requiredDocs(tier) : identity.tier ? requiredDocs(identity.tier) : [];
  if (!needed.length) return false;
  return needed.every((doc) => identity.documents.some((item) => item.kind === doc.kind));
}

export function verificationLockedFor(userId?: string | null): boolean {
  if (typeof window === "undefined" || !userId) return false;
  return window.sessionStorage.getItem(LOCK_KEY) === userId;
}

export function setVerificationLock(userId: string | null) {
  if (typeof window === "undefined") return;
  if (!userId) window.sessionStorage.removeItem(LOCK_KEY);
  else window.sessionStorage.setItem(LOCK_KEY, userId);
}

/** Badge is visible only with an active subscription and approved identity proofs. */
export function entitledBadge(
  person?: {
    userId?: string;
    badge?: AtelierBadge;
    verificationSubscription?: UserProfile["verificationSubscription"];
    identityVerification?: UserProfile["identityVerification"];
  } | null,
): AtelierBadge | undefined {
  if (!person?.badge) return undefined;
  if (verificationLockedFor(person.userId)) return undefined;
  if (!subscriptionActive(person.verificationSubscription)) return undefined;
  if (!identityApproved(person.identityVerification, person.badge)) return undefined;
  return person.badge;
}

export function docsComplete(tier: AtelierBadge, documents: IdentityDoc[]): boolean {
  return requiredDocs(tier).every((doc) => documents.some((item) => item.kind === doc.kind));
}

/** Demo houses are pre-subscribed and pre-approved so screenshots keep their marks. */
export function demoVerificationGrant(tier: AtelierBadge): Pick<UserProfile, "verificationSubscription" | "identityVerification"> {
  const now = Date.now();
  return {
    verificationSubscription: {
      status: "active",
      productId: VERIFICATION_PRODUCT_ID,
      tier,
      source: "demo",
      expiresAt: now + 1000 * 60 * 60 * 24 * 32,
    },
    identityVerification: {
      status: "approved",
      tier,
      documents: requiredDocs(tier).map((doc) => ({
        kind: doc.kind,
        name: `${doc.label} (demo house)`,
        uploadedAt: now,
      })),
      reviewedAt: now,
    },
  };
}

export function withDemoVerification<T extends UserProfile>(house: T): T {
  if (!house.badge) return house;
  return { ...house, ...demoVerificationGrant(house.badge), badge: house.badge };
}

"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { VerifiedMark } from "@/components/VerifiedMark";
import { ModeCamera, type ModeCapture } from "@/features/create/StoryCamera";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { dataMode, getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { ATELIER_BADGES } from "@/lib/atelier";
import type { AtelierBadge, IdentityDoc, IdentityDocKind, UserProfile } from "@/lib/types";
import { compressImage } from "@/lib/utils";
import { isNativeShell, requestVerification } from "@/lib/verification-bridge";
import {
  VERIFICATION_PRICE_LABEL,
  docsComplete,
  identityApproved,
  requiredDocs,
  subscriptionActive,
} from "@/lib/verification";

async function persistVerification(userId: string, patch: Partial<UserProfile>) {
  const layer = getDataLayer();
  if (layer.mode === "firebase") {
    // Badges are server-granted only. The client files a private request (no document bytes
    // leave the phone); security rules block writes to badge/verificationSubscription/identityVerification.
    const docs = patch.identityVerification?.documents?.map(({ kind, name, uploadedAt }) => ({ kind, name, uploadedAt }));
    await layer.setDoc(`${paths.userRoot(userId)}/verificationRequests/current`, {
      status: "pending_server_check",
      updatedAt: Date.now(),
      ...(patch.verificationSubscription ? { iapClaim: JSON.parse(JSON.stringify(patch.verificationSubscription)) } : {}),
      ...(patch.identityVerification ? { identity: { status: patch.identityVerification.status, tier: patch.identityVerification.tier ?? null, documents: docs ?? [] } } : {}),
    });
    return;
  }
  await layer.setDoc(paths.profile(userId), patch);
  await layer.setDoc(paths.creator(userId), patch);
}

export function VerificationFlow({
  view,
  tier,
  onClose,
}: {
  view: "paywall" | "upload" | "pending" | "approved";
  tier?: AtelierBadge;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const [chosen, setChosen] = useState<AtelierBadge>(tier ?? profile?.badge ?? "user");
  const [step, setStep] = useState(view);
  const savedIdentity = profile?.identityVerification;
  const sameTier = savedIdentity != null && savedIdentity.tier === (tier ?? profile?.badge);
  const [camFor, setCamFor] = useState<IdentityDocKind | null>(null);
  const [docs, setDocs] = useState<IdentityDoc[]>(
    view === "pending" || view === "approved"
      ? previewDocs(tier ?? "user")
      : sameTier
        ? savedIdentity.documents
        : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reason = profile?.identityVerification?.status === "rejected" ? profile.identityVerification.reason : undefined;
  const subscribed = subscriptionActive(profile?.verificationSubscription);
  const [paid, setPaid] = useState(subscribed || view !== "paywall");
  const native = isNativeShell();
  const demo = dataMode() === "demo" && !native;

  async function subscribe() {
    if (!user) return;
    setBusy(true);
    setError(null);
    const result = await requestVerification("purchase", chosen);
    setBusy(false);
    if (!result.ok || (result.status !== "active" && result.status !== "grace" && result.status !== "trial")) {
      setError(result.error || "Subscription was not completed.");
      return;
    }
    const sameTier = profile?.identityVerification?.tier === chosen && identityApproved(profile.identityVerification, chosen);
    await persistVerification(user.uid, {
      verificationSubscription: {
        status: result.status,
        productId: result.productId,
        tier: chosen,
        source: result.source,
        expiresAt: result.expiresAt,
        originalTransactionId: result.originalTransactionId,
      },
      ...(sameTier ? { badge: chosen } : { badge: undefined, identityVerification: { status: "none", tier: chosen, documents: [] } }),
    });
    setPaid(true);
    if (sameTier) {
      setStep("approved");
      return;
    }
    setDocs([]);
    setStep("upload");
  }

  async function restore() {
    if (!user) return;
    setBusy(true);
    setError(null);
    const result = await requestVerification("restore", chosen);
    setBusy(false);
    if (!result.ok || result.status !== "active") {
      setError(result.error || "No active verification subscription was found.");
      return;
    }
    await persistVerification(user.uid, {
      verificationSubscription: {
        status: "active",
        productId: result.productId,
        tier: profile?.verificationSubscription?.tier ?? chosen,
        source: result.source,
        expiresAt: result.expiresAt,
        originalTransactionId: result.originalTransactionId,
      },
    });
    setStep(identityApproved(profile?.identityVerification, chosen) ? "approved" : "upload");
  }

  /**
   * Shared MODE camera in a KYC context: Genesis is off, the photo is the same 720px/0.62 local
   * copy the upload path keeps, and it lands only in this screen's document list, as before.
   */
  async function onShot(kind: IdentityDocKind, shot: ModeCapture) {
    setCamFor(null);
    if (shot.type === "file") return onFile(kind, shot.file);
    if (shot.type !== "image" || !user) return;
    setError(null);
    const name = `${kind}-${new Date().toLocaleDateString("en-CA")}.jpg`;
    setDocs([...docs.filter((doc) => doc.kind !== kind), { kind, name, uploadedAt: Date.now(), dataUrl: shot.dataUrl }]);
  }

  async function onFile(kind: IdentityDocKind, file: File | undefined) {
    if (!file || !user) return;
    setError(null);
    const dataUrl = file.type.startsWith("image/")
      ? await compressImage(file, 720, 0.62)
      : file.size < 900_000
        ? await file.text().then(() => readDataUrl(file))
        : undefined;
    const next = [
      ...docs.filter((doc) => doc.kind !== kind),
      { kind, name: file.name, uploadedAt: Date.now(), ...(dataUrl ? { dataUrl } : {}) },
    ];
    setDocs(next);
  }

  async function submitDocs() {
    if (!user || !docsComplete(chosen, docs)) return;
    if (!paid && !subscriptionActive(profile?.verificationSubscription)) {
      setError("An active $10/month subscription is required before documents can be reviewed.");
      setStep("paywall");
      return;
    }
    setBusy(true);
    await persistVerification(user.uid, {
      badge: undefined,
      identityVerification: { status: "pending", tier: chosen, documents: docs },
    });
    setStep("pending");
    setBusy(false);
    if (dataMode() === "demo") {
      window.setTimeout(() => {
        void persistVerification(user.uid, {
          badge: chosen,
          identityVerification: {
            status: "approved",
            tier: chosen,
            documents: docs,
            reviewedAt: Date.now(),
          },
        }).then(() => setStep("approved"));
      }, 1600);
    }
  }

  return (
    <div className="verify-sheet" data-screen="verification" data-verify-step={step}>
      <header className="verify-bar">
        <p>Verification</p>
        <button type="button" onClick={onClose} aria-label="Close verification">
          <X />
        </button>
      </header>

      {step === "paywall" && (
        <div className="verify-body">
          <h1>Get verified</h1>
          <p className="verify-price">{VERIFICATION_PRICE_LABEL}</p>
          <p className="verify-dek">One subscription. The mark publishes only after this tier’s identity documents are approved.</p>
          <div className="verify-tiers" role="radiogroup" aria-label="Verification tier">
            {ATELIER_BADGES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={chosen === item.id}
                className={chosen === item.id ? "is-on" : undefined}
                onClick={() => setChosen(item.id)}
              >
                <VerifiedMark badge={item.id} size="lg" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          <button type="button" className="verify-subscribe" disabled={busy} onClick={() => void subscribe()}>
            {busy ? "Contacting the App Store…" : "Subscribe with Apple"}
          </button>
          <p className="verify-billing">App Store billing · auto-renews monthly · {VERIFICATION_PRICE_LABEL}</p>
          <button type="button" className="verify-restore" disabled={busy} onClick={() => void restore()}>
            Restore Purchases
          </button>
          {demo ? <p className="verify-demo">Demo billing in the browser. No Apple charge is made here.</p> : null}
          {error ? <p className="verify-error">{error}</p> : null}
          <p className="verify-privacy">Identity documents are used only to review verification. They are not shown on your profile.</p>
        </div>
      )}

      {step === "upload" && (
        <div className="verify-body">
          <h1>{labelFor(chosen)} documents</h1>
          <p className="verify-dek">Subscription is active. Upload every item, then submit for review.</p>
          <ul className="verify-list">
            {requiredDocs(chosen).map((doc) => {
              const uploaded = docs.find((item) => item.kind === doc.kind);
              return (
                <li key={doc.kind}>
                  <div>
                    <strong>{doc.label}</strong>
                    <em>{uploaded ? uploaded.name : doc.hint}</em>
                  </div>
                  <label className={uploaded ? "is-done" : undefined}>
                    <button type="button" className="contents" onClick={() => setCamFor(doc.kind)}>
                      {uploaded ? "Uploaded" : "Add"}
                    </button>
                  </label>
                </li>
              );
            })}
          </ul>
          <button type="button" className="verify-subscribe" disabled={busy || !docsComplete(chosen, docs)} onClick={() => void submitDocs()}>
            Submit for review
          </button>
          {error ? <p className="verify-error">{error}</p> : null}
          <p className="verify-privacy">Documents stay on this device in the demo, and are used only for verification.</p>
          {camFor && (
            <ModeCamera
              context={camFor === "face" ? "kyc-face" : "kyc-id"}
              onClose={() => setCamFor(null)}
              onCapture={(shot) => onShot(camFor, shot)}
            />
          )}
        </div>
      )}

      {step === "pending" && (
        <div className="verify-body">
          <h1>Pending review</h1>
          <p className="verify-dek">The {labelFor(chosen)} mark stays off until these documents are accepted.</p>
          <ul className="verify-list">
            {requiredDocs(chosen).map((doc) => (
              <li key={doc.kind}>
                <div>
                  <strong>{doc.label}</strong>
                  <em>Received</em>
                </div>
                <span className="verify-pill">Pending</span>
              </li>
            ))}
          </ul>
          {demo ? <p className="verify-demo">Demo review approves a complete submission automatically.</p> : null}
          {reason ? <p className="verify-error">{reason}</p> : null}
        </div>
      )}

      {step === "approved" && (
        <div className="verify-body">
          <h1>Approved</h1>
          <div className="verify-approved">
            <VerifiedMark badge={chosen} size="lg" />
            <p>{profile?.modestName || profile?.displayName || "This house"}</p>
          </div>
          <p className="verify-dek">The {labelFor(chosen)} mark is live on your name.</p>
          <button type="button" className="verify-subscribe" onClick={onClose}>
            Done
          </button>
        </div>
      )}

      {profile?.identityVerification?.status === "rejected" && step === "upload" ? (
        <p className="verify-error">{profile.identityVerification.reason || "The last submission was rejected. Upload the documents again."}</p>
      ) : null}
    </div>
  );
}

function labelFor(tier: AtelierBadge) {
  return ATELIER_BADGES.find((item) => item.id === tier)?.label ?? "Verified";
}

function previewDocs(tier: AtelierBadge): IdentityDoc[] {
  return requiredDocs(tier).map((doc) => ({
    kind: doc.kind,
    name: `${doc.label}.jpg`,
    uploadedAt: Date.now(),
  }));
}

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

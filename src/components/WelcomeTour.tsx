"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { FASHION_SENSE, GENESIS_NAME } from "@/lib/genesis/persona";
import {
  markWelcomeTourDone,
  requestWelcomeTourDial,
} from "@/lib/welcome-tour";
import "./welcome-tour.css";

type Step = {
  id: string;
  kicker: string;
  title: string;
  body: ReactNode;
};

function steps(): Step[] {
  const genesis: Step = GENESIS_UI_ENABLED
    ? {
        id: "genesis",
        kicker: "Welcome to MODE",
        title: `${GENESIS_NAME}`,
        body: (
          <>
            <p>
              {GENESIS_NAME} is MODE&apos;s AI stylist. {FASHION_SENSE} is what {GENESIS_NAME} does:
              Scan, Digitize, Aura, Alchemy, outfit matching and shop lookups.
            </p>
            <p>
              Talk with {GENESIS_NAME} by text or live voice from the Genesis seat on the rotary
              dial. Tap the MODE button at the bottom, then choose Genesis. She can help you decide
              what to wear and can style pieces from your closet by name.
            </p>
            <p>
              After a one-time notice in that tab, what you type and say — and your closet as text —
              is sent to Google Gemini to create her replies. She can&apos;t see photos in the chat; {FASHION_SENSE} reads photos (those also go to Gemini, or stay on the device if
              you&apos;re offline). The mic and camera still ask for permission when you use them.
            </p>
          </>
        ),
      }
    : {
        id: "genesis",
        kicker: "Welcome to MODE",
        title: FASHION_SENSE,
        body: (
          <>
            <p>
              {FASHION_SENSE} is MODE&apos;s stylist: Scan, Digitize, Aura, Alchemy, outfit matching
              and shop lookups.
            </p>
            <p>
              Open it from Explore or Create when you want a photo read, a garment digitized, or a
              look matched to your closet. Photos you use in {FASHION_SENSE} are sent to Google
              Gemini, or stay on the device if you&apos;re offline or Gemini isn&apos;t available.
              The camera still asks for your phone&apos;s permission when you use it.
            </p>
          </>
        ),
      };

  const dial: Step = {
    id: "dial",
    kicker: "Getting around",
    title: "The rotary dial",
    body: (
      <>
        <p>
          Tap the MODE button at the bottom of the screen to open or close the dial. With it open,
          turn the bezel or tap a seat to switch tabs.
        </p>
        <p>
          You can also swipe left or right on the screen to turn one tab, or use the arrows next to
          MODE when the dial is closed. Drag the MODE button to move it along the bottom edge.
        </p>
      </>
    ),
  };

  const tabs: Step = {
    id: "tabs",
    kicker: "The app",
    title: "Your tabs",
    body: (
      <ul>
        <li>
          <strong>Feed.</strong> Stories and looks from people you follow.
        </li>
        <li>
          <strong>Explore.</strong> Discover runway looks, street style and atelier stories. Search
          people and looks here.
        </li>
        <li>
          <strong>Create.</strong> Make a new look, share a story, or run a Closet Scan.
        </li>
        <li>
          <strong>Inbox.</strong> Messages, activity and follow requests.
        </li>
        {GENESIS_UI_ENABLED ? (
          <li>
            <strong>Genesis.</strong> Talk with {GENESIS_NAME} by text or voice, and open{" "}
            {FASHION_SENSE}.
          </li>
        ) : null}
        <li>
          <strong>Profile.</strong> Your page, closet and Settings.
        </li>
      </ul>
    ),
  };

  return [genesis, dial, tabs];
}

export function WelcomeTour({
  uid,
  onClose,
}: {
  uid?: string | null;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const titleId = useId();
  const all = steps();
  const step = all[index];
  const last = index === all.length - 1;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    requestWelcomeTourDial(true);
    return () => requestWelcomeTourDial(false);
  }, []);

  function finish() {
    markWelcomeTourDone(uid);
    requestWelcomeTourDial(false);
    onClose();
  }

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="welcome-tour" role="presentation">
      <div
        className="welcome-tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-welcome-step={step.id}
      >
        <div className="welcome-tour-body">
        <p className="welcome-tour-kicker">{step.kicker}</p>
        <h2 id={titleId}>{step.title}</h2>
        {step.body}
        <p className="welcome-tour-steps">
          {index + 1} / {all.length}
        </p>
        </div>
        <div className="welcome-tour-nav">
          <button type="button" className="welcome-tour-skip" onClick={finish}>
            Skip
          </button>
          <button
            type="button"
            className="welcome-tour-back"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
          >
            Back
          </button>
          <button
            type="button"
            className={`welcome-tour-next${last ? " is-primary" : ""}`}
            onClick={() => {
              if (last) finish();
              else setIndex((i) => i + 1);
            }}
          >
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

"use client";
import { investorDemoOn } from "@/lib/investor-demo";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LabsOrb, loadLabsPrefs, useLabsPrefs } from "@/components/LabsOrb";
import { ModalHost } from "@/components/ModalHost";
import { SplashScreen, markSplashDone, splashAlreadyDone } from "@/components/SplashScreen";
import { BottomNav } from "@/components/BottomNav";
import { VerificationFlow } from "@/features/verification/VerificationFlow";
import { StoryClockDirector } from "@/components/StoryClockDirector";
import { AuthProvider, useAuth } from "@/contexts/auth-context";
import { ThemeProvider, readSavedTheme, useTheme } from "@/contexts/theme-context";
import { ModalProvider } from "@/contexts/modal-context";
import { AppNavProvider, useAppNav, type TabId } from "@/contexts/app-nav-context";
import { LoginScreen } from "@/features/auth/LoginScreen";
import { VerifyScreen } from "@/features/auth/VerifyScreen";
import { OnboardingFlow } from "@/features/onboarding/OnboardingFlow";
import { FeedTab, CommentsSheet, ShopSheet, PostTheater } from "@/features/feed/FeedTab";
import { FashionSense } from "@/features/sense/FashionSense";
import { StoryViewer } from "@/features/feed/StoryViewer";
import { ExploreTab } from "@/features/explore/ExploreTab";
import { CreateHub, DigitizeFlow, NewPostFlow, NewStoryFlow } from "@/features/create/CreateHub";
import { AuraSheet } from "@/features/aura/AuraSheet";
import { AlchemySheet } from "@/features/alchemy/AlchemySheet";
import { PageStudio } from "@/features/studio/PageStudio";
import { GarmentDnaScreen } from "@/features/dna/GarmentDna";
import { AtelierSyncScreen } from "@/features/atelier/AtelierSync";
import { InboxTab, ChatScreen } from "@/features/inbox/InboxTab";
import { GenesisTab } from "@/features/genesis/GenesisTab";
import {
  EarningsScreen,
  PayoutSetupScreen,
  FollowList,
  OutfitMatchScreen,
  EditProfileScreen,
  ProfileTab,
  SettingsScreen,
} from "@/features/profile/ProfileTab";
import { useLiveCollection } from "@/hooks/use-collection";
import { dataMode } from "@/lib/data-layer";
import { DEMO_USER_ID } from "@/lib/constants";
import { setVerificationLock } from "@/lib/verification";
import { PaperTurn } from "@/components/PaperTurn";
import { HoldAndSwipe } from "@/components/HoldAndSwipe";
import { TILE_LABEL, TileBack, TileHome, TileSwipeBridge } from "@/components/TileHome";
import { TILE_HOME_ENABLED } from "@/lib/feature-flags";
import { applyControls } from "@/lib/controls";
import { paths } from "@/lib/paths";
import { getDataLayer } from "@/lib/data-layer";
import type { NotificationItem, ThreadMeta } from "@/lib/types";

function Gate({
  skipSplash,
  preview,
  onSurface,
}: {
  skipSplash: boolean;
  preview?: string | null;
  onSurface?: (kind: "login" | "verify" | "onboarding" | "app") => void;
}) {
  const { user, ready, mode, auth } = useAuth();
  const { profile, profileReady, tab, overlays, pop, setStoryMode, dismissStory, setTab, push } = useAppNav();
  const previewBoot = useRef(false);
  const lookBoot = useRef(false);
  const { setPreference } = useTheme();
  const [splash, setSplash] = useState(!skipSplash);
  const [demoChip, setDemoChip] = useState(true);
  // Concept D: the tile home is the root. Preview/deep links (?preview=, ?look=) skip straight to their screen.
  const [homeOpen, setHomeOpen] = useState(() => TILE_HOME_ENABLED && !preview && !(typeof window !== "undefined" && new URLSearchParams(window.location.search).get("look")));
  // Launch gate: under the tile home the tab panels (feed, explore, profile ...) are NOT mounted for the first moments, so the
  // first frames can only ever be the tile home. They mount hidden and covered once the home has painted (idle), so opening a
  // tab is still instant. A tab opened sooner (tap, deep link) mounts right away and stays mounted.
  const [warm, setWarm] = useState(!TILE_HOME_ENABLED);
  const seenPanels = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (warm) return;
    let idle: number | undefined;
    const t = window.setTimeout(() => {
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) idle = ric(() => setWarm(true), { timeout: 1500 });
      else setWarm(true);
    }, 900);
    return () => {
      window.clearTimeout(t);
      if (idle !== undefined) (window as unknown as { cancelIdleCallback?: (n: number) => void }).cancelIdleCallback?.(idle);
    };
  }, [warm]);
  // The floating M (Labs) orb: a 5 s hold anywhere hides it, another brings it back. Default visible.
  const [orbHidden, setOrbHiddenState] = useState(false);
  useEffect(() => {
    try {
      setOrbHiddenState(localStorage.getItem("mode-orb-hidden") === "1");
    } catch {
      /* storage unavailable */
    }
  }, []);
  const setOrbHidden = (hidden: boolean) => {
    setOrbHiddenState(hidden);
    try {
      if (hidden) localStorage.setItem("mode-orb-hidden", "1");
      else localStorage.removeItem("mode-orb-hidden");
    } catch {
      /* storage unavailable */
    }
  };
  const labs = useLabsPrefs();

  useEffect(() => {
    const panels = Array.from(document.querySelectorAll<HTMLElement>("[data-panel]"));
    const id = window.setTimeout(() => {
      for (const panel of panels) {
        if (!panel.classList.contains("is-on")) panel.classList.add("is-primed");
      }
      requestAnimationFrame(() => {
        for (const panel of panels) panel.classList.remove("is-primed");
      });
    }, 280);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    applyControls();
    const refresh = () => applyControls();
    window.addEventListener("mode-controls", refresh);
    return () => window.removeEventListener("mode-controls", refresh);
  }, []);

  const finishSplash = useCallback(() => {
    markSplashDone();
    setSplash(false);
  }, []);

  useLayoutEffect(() => {
    if (!onSurface || splash || !ready) return;
    if (!user) {
      onSurface("login");
      return;
    }
    if (user.provider === "password" && !user.emailVerified) {
      onSurface("verify");
      return;
    }
    if (!profileReady) return;
    onSurface(profile?.onboardingComplete ? "app" : "onboarding");
  }, [onSurface, splash, ready, user, profileReady, profile?.onboardingComplete]);

  useEffect(() => {
    if (splashAlreadyDone()) {
      setSplash(false);
      return;
    }
    const onDone = () => setSplash(false);
    window.addEventListener("mode-splash-done", onDone);
    return () => window.removeEventListener("mode-splash-done", onDone);
  }, []);

  // Theme: this device's saved choice wins (it's applied before first paint); a profile value is
  // adopted only when the device has none, and the device choice is written back to the profile.
  const { preference: themePref } = useTheme();
  useEffect(() => {
    if (!profile) return;
    const local = readSavedTheme();
    if (!local && profile.themePreference) {
      setPreference(profile.themePreference);
      return;
    }
    if (local && profile.themePreference !== local && user) {
      void getDataLayer().setDoc(paths.profile(user.uid), { themePreference: local }).catch(() => undefined);
    }
  }, [profile, user, setPreference, themePref]);

  useEffect(() => {
    if (!preview || preview === "splash" || previewBoot.current) return;
    if (!ready || mode !== "demo") return;
    if (!user) {
      void auth.enterDemo();
      return;
    }
    if (!profileReady || !profile?.onboardingComplete) return;
    previewBoot.current = true;
    if (preview === "explore" || preview === "inbox" || preview === "profile" || preview === "feed" || preview === "tabs" || preview === "labs" || preview === "grid-a" || preview === "grid-b") {
      const next = preview === "tabs" || preview === "labs" ? "feed" : preview === "grid-a" || preview === "grid-b" ? "profile" : preview;
      setTab(next);
    }
    if (preview === "create") setTab("create");
    if (preview === "genesis" && GENESIS_UI_ENABLED) setTab("genesis");
    if (preview === "camera" || preview === "camera-video" || preview === "camera-roll" || preview === "camera-denied") {
      setTab("feed");
      push({ type: "create", view: "story" });
    }
    if (preview === "story") {
      setTab("feed");
      push({
        type: "story",
        userIds: ["creator-luna", "creator-silk", "creator-noir"],
        index: 0,
        mode: "full",
      });
    }
    if (preview === "banner") {
      setTab("feed");
      push({
        type: "story",
        userIds: ["creator-chrome", "creator-neon", "creator-luna", "creator-coast", "creator-noir"],
        index: 0,
        mode: "banner",
      });
    }
    if (preview === "rotary") {
      const next = { ...loadLabsPrefs(), rotaryDial: true, radialFan: false };
      localStorage.setItem("mode-labs-prefs", JSON.stringify(next));
      window.dispatchEvent(new Event("mode-labs"));
      setTab("feed");
    }
    if (preview === "paywall" || preview === "verify-upload" || preview === "verify-pending" || preview === "verify-approved") {
      const view = preview === "paywall" ? "paywall" : preview === "verify-upload" ? "upload" : preview === "verify-pending" ? "pending" : "approved";
      setTab("profile");
      push({ type: "verification", view, tier: "user" });
    }
    if (preview === "verify-locked") {
      setVerificationLock(DEMO_USER_ID);
      setTab("profile");
      push({ type: "editProfile" });
    }
    if (preview === "labs" || preview === "labs-radial") {
      const next = {
        ...loadLabsPrefs(),
        radialFan: preview === "labs-radial",
        rotaryDial: false,
      };
      localStorage.setItem("mode-labs-prefs", JSON.stringify(next));
      window.dispatchEvent(new Event("mode-labs"));
      setTab("feed");
      window.setTimeout(() => window.dispatchEvent(new Event("mode-labs-open")), 280);
    }
    if (preview === "sense") {
      setTab("profile");
      push({ type: "fashionSense" });
    }
    if (preview === "digitize") {
      setTab("create");
      push({ type: "create", view: "digitize" });
    }
  }, [preview, ready, mode, user, profileReady, profile?.onboardingComplete, auth, setTab, push]);

  useEffect(() => {
    if (lookBoot.current || !ready || !user || !profileReady || !profile?.onboardingComplete) return;
    const look = new URLSearchParams(window.location.search).get("look");
    if (!look) return;
    lookBoot.current = true;
    setTab("feed");
    push({ type: "postTheater", postId: look });
  }, [ready, user, profileReady, profile?.onboardingComplete, setTab, push]);


  const { docs: notes } = useLiveCollection<NotificationItem>(
    user ? paths.notifications(user.uid) : null,
  );
  const { docs: threads } = useLiveCollection<ThreadMeta>(
    user ? paths.messages(user.uid) : null,
  );
  const unread =
    notes.filter((n) => !n.read).length +
    threads.reduce((a, t) => a + (t.unread ?? 0), 0);

  if (splash) {
    return <SplashScreen onDone={finishSplash} />;
  }
  if (!ready) return <div className="splash-boot" />;
  if (!user) return <LoginScreen />;
  if (user.provider === "password" && !user.emailVerified) return <VerifyScreen />;
  if (!profileReady) return <div className="splash-boot" />;
  if (!profile?.onboardingComplete) {
    return <OnboardingFlow existing={profile} />;
  }

  const overlay = overlays[overlays.length - 1];
  const realOverlays = overlays.filter((o) => !(o.type === "story" && o.mode === "banner"));
  const tileMode = TILE_HOME_ENABLED;
  const showHome = tileMode && homeOpen && realOverlays.length === 0;
  const showBack = tileMode && !showHome && (realOverlays.length === 0 || (realOverlays.length === 1 && overlay?.type === "create" && overlay.view === "hub"));
  const createOpen = overlays.some((o) => o.type === "create" && o.view === "hub");
  const openedTab: TabId = createOpen ? "create" : tab;
  const storyOverlay = overlays.find((o) => o.type === "story");
  const face: TabId = tab;
  if (!showHome) seenPanels.current.add(face);
  const live = (id: TabId) => warm || seenPanels.current.has(id);

  return (
    <>
    <div className="mode-shell relative mx-auto flex h-[100dvh] max-h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg)]" data-tile-mode={tileMode ? "1" : undefined}>
      <div className="sim-status" aria-hidden>
        <span>10:19</span>
        <span>5G</span>
        <span>100</span>
      </div>
      {dataMode() === "demo" && !investorDemoOn() && demoChip && tab === "feed" && !showHome && !overlays.some((o) => o.type === "story" && o.mode === "banner") && (
        <button
          type="button"
          onClick={() => setDemoChip(false)}
          data-demo-chip=""
          className="glass-pill absolute left-1/2 z-30 -translate-x-1/2 bottom-[5.7rem] px-3 py-1 text-center text-[9px] uppercase tracking-[0.2em] text-white/55"
        >
          Demo · local atelier · tap to hide
        </button>
      )}
      {typeof document !== "undefined" ? createPortal(<PaperTurn />, document.body) : null}
      {tileMode && !showHome && <div className="tile-strip" aria-hidden />}
      {showBack && <TileBack label={TILE_LABEL[openedTab] ?? ""} openedId={openedTab} onBack={() => { setTab("feed"); setHomeOpen(true); }} onNext={(id) => setTab(id)} />}
      <main className="mode-scroll min-h-0 flex-1 overflow-hidden" data-face={face}>
        <div data-panel="feed" className={face === "feed" ? "mode-face is-on" : "mode-face"} inert={face === "feed" ? undefined : true} aria-hidden={face === "feed" ? undefined : true}>
          {live("feed") && <FeedTab />}
        </div>
        <div data-panel="explore" className={face === "explore" ? "mode-face is-on" : "mode-face"} inert={face === "explore" ? undefined : true} aria-hidden={face === "explore" ? undefined : true}>
          {live("explore") && <ExploreTab />}
        </div>
        <div data-panel="inbox" className={face === "inbox" ? "mode-face is-on" : "mode-face"} inert={face === "inbox" ? undefined : true} aria-hidden={face === "inbox" ? undefined : true}>
          {live("inbox") && <InboxTab />}
        </div>
        {GENESIS_UI_ENABLED && (
        <div data-panel="genesis" className={face === "genesis" ? "mode-face is-on" : "mode-face"} inert={face === "genesis" ? undefined : true} aria-hidden={face === "genesis" ? undefined : true}>
          {live("genesis") && <GenesisTab />}
        </div>
        )}
        <div data-panel="profile" className={face === "profile" ? "mode-face is-on" : "mode-face"} inert={face === "profile" ? undefined : true} aria-hidden={face === "profile" ? undefined : true}>
          {live("profile") && <ProfileTab />}
        </div>
        <div data-panel="create" className="mode-face" inert aria-hidden>
          {live("create") && <CreateHub />}
        </div>
      </main>
      <StoryClockDirector />
      {tileMode && (
        <TileHome
          visible={showHome}
          unread={unread}
          onOpen={(id) => {
            setHomeOpen(false);
            setTab(id);
          }}
        />
      )}

      {overlay?.type === "create" && overlay.view === "hub" && <CreateHub />}
      {overlay?.type === "create" && overlay.view === "digitize" && <DigitizeFlow />}
      {overlay?.type === "create" && overlay.view === "post" && <NewPostFlow />}
      {overlay?.type === "create" && overlay.view === "story" && <NewStoryFlow />}
      {overlay?.type === "create" && overlay.view === "atelier" && (
        <AtelierSyncScreen onClose={pop} />
      )}
      {overlay?.type === "atelier" && (
        <AtelierSyncScreen boardId={overlay.boardId} onClose={pop} />
      )}
      {overlay?.type === "dna" && <GarmentDnaScreen itemId={overlay.itemId} onClose={pop} />}
      {overlay?.type === "aura" && <AuraSheet postId={overlay.postId} onClose={pop} />}
      {overlay?.type === "alchemy" && (
        <AlchemySheet postId={overlay.postId} onClose={pop} />
      )}
      {overlay?.type === "studio" && <PageStudio onClose={pop} />}
      {overlay?.type === "editProfile" && <EditProfileScreen onClose={pop} />}
      {overlay?.type === "verification" && (
        <VerificationFlow view={overlay.view} tier={overlay.tier} onClose={pop} />
      )}
      {storyOverlay && (
        <StoryViewer
          userIds={storyOverlay.userIds}
          index={storyOverlay.index}
          startLatest={storyOverlay.startLatest}
          presentation={storyOverlay.mode === "banner" && labs.bannerControls ? "banner" : "full"}
          onClose={dismissStory}
          onCollapse={() => {
            if (labs.bannerControls) setStoryMode("banner");
          }}
          onExpand={() => setStoryMode("full")}
        />
      )}
      {overlay?.type === "comments" && (
        <CommentsSheet postId={overlay.postId} onClose={pop} />
      )}
      {overlay?.type === "fashionSense" && <FashionSense />}
      {overlay?.type === "postTheater" && (
        <PostTheater postId={overlay.postId} onClose={pop} />
      )}
      {overlay?.type === "shop" && <ShopSheet postId={overlay.postId} onClose={pop} />}
      {overlay?.type === "user" && <ProfileTab userId={overlay.userId} />}
      {overlay?.type === "followers" && (
        <FollowList userId={overlay.userId} mode={overlay.mode} onClose={pop} />
      )}
      {overlay?.type === "outfit" && (
        <OutfitMatchScreen itemId={overlay.itemId} onClose={pop} />
      )}
      {overlay?.type === "settings" && <SettingsScreen onClose={pop} />}
      {overlay?.type === "earnings" && <EarningsScreen onClose={pop} />}
      {overlay?.type === "payoutSetup" && <PayoutSetupScreen onClose={pop} />}
      {overlay?.type === "chat" && (
        <ChatScreen threadId={overlay.threadId} peerId={overlay.peerId} onClose={pop} />
      )}
      <span className="hidden">{mode}</span>
    </div>
    {!tileMode && <BottomNav unread={unread} />}
    {!overlays.some(
      (o) =>
        (o.type === "story" && o.mode !== "banner") ||
        o.type === "chat" ||
        o.type === "create" ||
        o.type === "postTheater" ||
        o.type === "studio" ||
        o.type === "alchemy" ||
        o.type === "editProfile" ||
        o.type === "verification" ||
        o.type === "fashionSense",
    ) && tab !== "genesis" && !showHome && !orbHidden && <LabsOrb />}
    {tileMode && <TileSwipeBridge enabled={showBack} openedId={openedTab} onGo={setTab} />}
    <HoldAndSwipe swipeTabs={!tileMode || showBack} overlaysBlock={!tileMode} holdEnabled={!showHome} revealed={!orbHidden} onToggle={(visible) => setOrbHidden(!visible)} />
    </>
  );
}

export function ModeApp({
  skipSplash = false,
  preview = null,
  onSurface,
}: {
  skipSplash?: boolean;
  preview?: string | null;
  onSurface?: (kind: "login" | "verify" | "onboarding" | "app") => void;
}) {
  return (
    <ThemeProvider>
      <ModalProvider>
        <AuthProvider>
          <AppNavProvider>
            <Gate skipSplash={skipSplash} preview={preview} onSurface={onSurface} />
            <ModalHost />
          </AppNavProvider>
        </AuthProvider>
      </ModalProvider>
    </ThemeProvider>
  );
}

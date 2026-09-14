"use client";

import { useCallback, useEffect, useState } from "react";
import { ModalHost } from "@/components/ModalHost";
import { SplashScreen, markSplashDone, splashAlreadyDone } from "@/components/SplashScreen";
import { BottomNav } from "@/components/BottomNav";
import { StoryClockDirector } from "@/components/StoryClockDirector";
import { MagSpinner } from "@/components/Avatar";
import { AuthProvider, useAuth } from "@/contexts/auth-context";
import { ThemeProvider, useTheme } from "@/contexts/theme-context";
import { ModalProvider } from "@/contexts/modal-context";
import { AppNavProvider, useAppNav } from "@/contexts/app-nav-context";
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
import {
  EarningsScreen,
  FollowList,
  OutfitMatchScreen,
  EditProfileScreen,
  ProfileTab,
  SettingsScreen,
} from "@/features/profile/ProfileTab";
import { useLiveCollection } from "@/hooks/use-collection";
import { dataMode } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import type { NotificationItem, ThreadMeta } from "@/lib/types";

function Gate({ skipSplash }: { skipSplash: boolean }) {
  const { user, ready, mode } = useAuth();
  const { profile, profileReady, tab, overlays, pop, setStoryMode, dismissStory } = useAppNav();
  const { setPreference } = useTheme();
  const [splash, setSplash] = useState(!skipSplash);
  const [demoChip, setDemoChip] = useState(true);

  const finishSplash = useCallback(() => {
    markSplashDone();
    setSplash(false);
  }, []);

  useEffect(() => {
    if (splashAlreadyDone()) {
      setSplash(false);
      return;
    }
    const onDone = () => setSplash(false);
    window.addEventListener("mode-splash-done", onDone);
    return () => window.removeEventListener("mode-splash-done", onDone);
  }, []);

  useEffect(() => {
    if (profile?.themePreference) setPreference(profile.themePreference);
  }, [profile?.themePreference, setPreference]);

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
  if (!ready) {
    return (
      <div className="login-atelier">
        <div className="velvet-shift pointer-events-none absolute inset-0" />
        <MagSpinner />
      </div>
    );
  }
  if (!user) return <LoginScreen />;
  if (user.provider === "password" && !user.emailVerified) return <VerifyScreen />;
  if (!profileReady) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--bg)]">
        <MagSpinner />
      </div>
    );
  }
  if (!profile?.onboardingComplete) {
    return <OnboardingFlow existing={profile} />;
  }

  const overlay = overlays[overlays.length - 1];
  const storyOverlay = overlays.find((o) => o.type === "story");

  return (
    <>
    <div className="mode-shell relative mx-auto flex h-[100dvh] max-h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg)]">
      {dataMode() === "demo" && demoChip && tab === "feed" && !overlays.some((o) => o.type === "story" && o.mode === "banner") && (
        <button
          type="button"
          onClick={() => setDemoChip(false)}
          data-demo-chip=""
          className="glass-pill absolute left-1/2 z-30 -translate-x-1/2 bottom-[5.7rem] px-3 py-1 text-center text-[9px] uppercase tracking-[0.2em] text-white/55"
        >
          Demo · local atelier · tap to hide
        </button>
      )}
      <main className="mode-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <div hidden={tab !== "feed"}>
          <FeedTab />
        </div>
        {tab === "explore" && <ExploreTab />}
        {tab === "inbox" && <InboxTab />}
        <div hidden={tab !== "profile"}>
          <ProfileTab />
        </div>
      </main>
      <StoryClockDirector />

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
      {storyOverlay && (
        <StoryViewer
          userIds={storyOverlay.userIds}
          index={storyOverlay.index}
          presentation={storyOverlay.mode === "banner" ? "banner" : "full"}
          onClose={dismissStory}
          onCollapse={() => setStoryMode("banner")}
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
      {overlay?.type === "chat" && (
        <ChatScreen threadId={overlay.threadId} peerId={overlay.peerId} onClose={pop} />
      )}
      <span className="hidden">{mode}</span>
    </div>
    <BottomNav unread={unread} />
    </>
  );
}

export function ModeApp({ skipSplash = false }: { skipSplash?: boolean }) {
  return (
    <ThemeProvider>
      <ModalProvider>
        <AuthProvider>
          <AppNavProvider>
            <Gate skipSplash={skipSplash} />
            <ModalHost />
          </AppNavProvider>
        </AuthProvider>
      </ModalProvider>
    </ThemeProvider>
  );
}

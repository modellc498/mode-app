# MODE — Matching Outfit Design Engine

Mobile-first fashion atelier. Digitize garments with Gemini, match outfits by color theory, follow houses, and shop tagged editorials — with real-time Firestore (`onSnapshot`) on every list.

The official logo (metallic lens + plume) is used on the splash, login, tab chrome, and as the PWA/favicon set.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional — demo mode works without keys
npm run dev
```

Dev server: [http://127.0.0.1:43123](http://127.0.0.1:43123)

Without Firebase or Gemini keys the app boots in **demo mode**: Google / “Enter the demo atelier” signs you into a preloaded universe (houses, stories, closet, DMs) stored in `localStorage` behind the same `/artifacts/{appId}/…` paths. Email signup still shows the non-dismissible **Pending Verification** gate (use “Open demo verification letter”).

## Environment

See `.env.example`.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_ID` | no (default `mode-v1`) | First segment after `artifacts` in every Firestore path |
| `NEXT_PUBLIC_FIREBASE_*` | for live backend | Web SDK config |
| `GEMINI_API_KEY` | for live Fashion Sense + Outfit Match | Server-only, Google AI Studio |
| `GOOGLE_LENS_API_KEY` | optional | When absent, product URLs are simulated affiliate links (Net-a-Porter, Farfetch, SSENSE, …) |

Gemini model: **`gemini-2.5-flash-preview-09-2025`**.

Digitize JSON: `{"dominantHexCode":"#…","materialComposition":"…","itemCategory":"…"}`  
Outfit JSON: `{"description":"…","items":[{"id","role","reason"}]}`

## Firebase console

1. Create a Firebase project and a **Web** app. Copy the SDK keys into `.env.local`.
2. **Authentication → Sign-in method**: enable **Google** and **Email/Password**. Under Email, turn on **email link / verification** (MODE calls `sendEmailVerification` on register).
3. Authorized domains: `localhost` plus your deploy host.
4. **Firestore**: create database (production or test mode, then paste `firestore.rules`).
5. First authenticated visit seeds public `creators`, `posts`, `stories`, and `relationships` if those collections are empty (rules must allow that write — the shipped rules do for signed-in users). Suggested houses also live in the client seed module for onboarding.
6. Optional: Firebase Storage if you later replace data-URL images with uploads. v1 compresses photos client-side and stores them on the document (keep under Firestore’s 1MB doc limit).

### Path sketch

Private: `/artifacts/{appId}/users/{userId}/`  
`profile/userInfo` · `closetItems` · `earnings/summary` · `notifications` · `messages/{threadId}/items`

Public: `/artifacts/{appId}/public/data/`  
`posts` · `relationships` · `stories` (24h `expiresAt`) · `creators` (public profile mirror)

The Firebase **uid is the userId** on every relationship.

## App map

- **Splash** — charcoal velvet/liquid-metal radial motion; “MATCHING OUTFIT DESIGN ENGINE” letter-fades to **MODE**; logo locked up.
- **Theme** (Settings) — Dark (Latin charcoal), Light (soft white), Auto (client sunrise/sunset via SunCalc + geolocation, 6:30–19:25 fallback).
- **Tabs** — Feed (stories + follow-only desk), Explore (search + masonry of *not* followed, style-tag ranked), Create (full-screen: post / story / digitize), Inbox (DMs | notifications), Profile (editorials + private closet + Outfit Match).
- **Stories** — large square tray; Your Story index 0; unread glow ring; full-screen autoplay; **3D magazine page-turn** when changing users; reply → DM; heart → notification.
- Modals are custom glass overlays. The app never calls `alert()` or `confirm()`.

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Framer Motion · Firebase Auth + Firestore · Gemini 2.5 Flash.

## PWA

`public/manifest.json` + Apple touch icon. Add to Home Screen from mobile Safari/Chrome for a standalone shell.

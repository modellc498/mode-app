# MODE — Matching Outfit Design Engine

Mobile-first fashion atelier. Digitize garments, match outfits by color theory and climate, follow houses, and shop tagged editorials. Demo mode uses a local real-time store behind the same `/artifacts/{appId}/…` paths as Firestore.

The official logo (metallic lens + plume) is knocked out to a **transparent** plate (`/mode-mark.png`) — no opaque black box. The **MODE** wordmark is a high-fashion lockup (Cormorant Garamond, weight contrast, metal sheen in logo hues) on splash, login, and The Desk.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional — demo mode works without keys
npm run dev
```

Dev server: [http://127.0.0.1:43123](http://127.0.0.1:43123)

Without Firebase or Gemini keys the app boots in **demo mode**: Google / “Enter the demo atelier” signs you into a preloaded universe (houses, stories, closet, DMs) stored in `localStorage` (`mode-demo-db-v6`). Editorial **photographs** live in `/looks/*.jpg` and story **clips** in `/public/stories/*.mp4` so Feed, Stories, and Profile never show broken placeholders.

Email signup still shows the non-dismissible **Pending Verification** gate (use “Open demo verification letter”).

## Environment

See `.env.example`.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_ID` | no (default `mode-v1`) | First segment after `artifacts` in every Firestore path |
| `NEXT_PUBLIC_FIREBASE_*` | for live backend | Web SDK config |
| `GEMINI_API_KEY` | for live Fashion Sense, Outfit Match, Aura, Alchemy | Server-only, Google AI Studio |
| `GOOGLE_LENS_API_KEY` | optional | When absent, product URLs are simulated affiliate links |

Gemini model: **`gemini-2.5-flash-preview-09-2025`**.

When `GEMINI_API_KEY` is unset, every generative surface falls back to offline heuristics (color theory, material affinity, climate band, sonic palettes). Demo mode still shows the full product.

Digitize JSON: `{"dominantHexCode":"#…","materialComposition":"…","itemCategory":"…"}` — editable before save.  
Outfit JSON: `{"description":"…","items":[{"id","role","reason"}],"alternatives":[…],"weaveIndex":"cool|balanced|cocoon"}`

## Novel features

All seven nest inside the existing five tabs (sheets, Create hub, Profile tools, post menus). No sixth tab.

1. **Aura Match** — Floating 0–100 on follow-feed posts, comparing their tagged colors/materials to *your* Digital Closet. Tap for a sheet of complete vs clash pieces with reasons. Scores persist under `public/data/auraScores`.
2. **Garment DNA** — Magazine dossier on each closet item: hex timeline, material, inferred occasions, “paired well with” from saved Outfit Matches, provenance (digitized date + sourcingUrl).
3. **Climate Weave** — Outfit Match toggle. Uses geolocation + time (fallback city from profile, default Paris) to estimate a weather band and bias breathability/insulation. Surfaces a weave index: cool / balanced / cocoon.
4. **Look Thief → Closet Alchemy** — From Feed (sparkle) or Explore (sparkle on masonry): recreate the seen look using only owned pieces; list gaps with simulated Lens URLs.
5. **Atelier Sync** — Create hub or Profile → Atelier. Live shared styling board with a unique share code, drag-from-closet canvas, presence cursors, whisper line. Demo: invite Luna as a partner. Firebase: `public/data/atelierBoards`.
6. **Conflict Radar** — Frosted overlay before publishing a post or saving an Outfit Match. Pattern scale, color dissonance, formal/casual mix — with one-tap auto-soften.
7. **Sonic Palette** — Mood chips on Outfit Match (Nocturne, Bossa, Chamber, Pulse, Rain, Salt). Energy/valence maps to accent hexes and accessory density. Magazine, not neon DJ.

## Core flows

- **Digitize** — Camera or library, then edit returned JSON + live hex swatch before filing.
- **Outfit Match** — Multi-select closet + occasion prompt, scored alternatives, Climate Weave, Sonic Palette, save matches.
- **Feed** — Double-tap a look to like (heart flash). Swipe up on the photo for a frosted comments sheet. Counts are typography only; Share is geometric. Expand opens a premium fullscreen frame.
- **Explore** — Search users, hashtags, closet names. Trending tags filter the masonry (including houses you already follow).
- **Stories** — Matches the approved desk mockup: **Your story** is a standalone dashed-+ card on the left. Everyone else is a **closed book stack** to the right — full card faces wrap around the front house. Swipe **left** (right → left, book-forward) to turn; the front page goes solid → glass while it flips. After each turn the new front plays live media, avatar top-right, name bottom-left. Tap the front page for fullscreen. **Banner mode**: video-only, replacing the stories area; the banner **stays pinned** while the feed scrolls underneath until you hit the top or bottom of the page.
- **Color Scanner** — Every feed post sweeps the photograph, then settles into pixel dots + hex combinations (canvas heuristic; Gemini when `GEMINI_API_KEY` is set).
- **Profile theater** — Active/recent story loops muted under a gray charcoal scrim. **Followers** and **Following** are frosted-glass chips that slowly orbit the illuminated avatar on an elliptical ring. The MODE shutter-O opens **Fashion Sense AI** (camera, hex reading, product sense). Editorials / Digital Closet tabs remain.
- **Theme** — Dark / Light / Auto (sunrise/sunset).

## Firebase console

1. Create a Firebase project and a **Web** app. Copy the SDK keys into `.env.local`.
2. **Authentication → Sign-in method**: enable **Google** and **Email/Password**.
3. **Firestore**: create database, then paste `firestore.rules`.
4. First authenticated visit seeds public `creators`, `posts`, `stories`, and `relationships` if empty.

### Path sketch

Private: `/artifacts/{appId}/users/{userId}/`  
`profile/userInfo` · `closetItems` · `savedOutfits` · `earnings/summary` · `notifications` · `messages/{threadId}/items`

Public: `/artifacts/{appId}/public/data/`  
`posts` · `relationships` · `stories` · `creators` · `auraScores` · `atelierBoards`

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Framer Motion · Firebase Auth + Firestore · Gemini 2.5 Flash.

## iOS / TestFlight

`mobile/` is a minimal Expo 57 WebView shell (bundle ID **mode.app**, display name **MODE**) for EAS cloud build + TestFlight. It loads the Next.js app at `MODE_URL` — it is not a React Native rewrite.

See [mobile/README.md](mobile/README.md) for `eas login`, `eas build -p ios`, `eas submit`, Apple Team ID, and App Store Connect API key setup. Do not commit `.p8` keys or other Apple secrets.

## PWA

`public/manifest.json` + Apple touch icon. Add to Home Screen from mobile Safari/Chrome for a standalone shell.

## What changed in this pass

- **Login** — After splash, a dark magazine folio (frosted glass card, editorial type) with three primary actions: Google, Create account, Enter demo. Splash → door is a folio rise, not a cheap sheet.
- **Stories desk** — Your Story stays left. Other houses are a recency book-stack (playing front page, peek tabs, page-turn).
- **Banner mode** — Video only. Replaces the stories area. Tap to expand; swipe down to close. No captions, names, or chrome on the clip.
- **Profile header** — Followers / following stay as bold type over the video, left and right of the avatar. Orbit tracks, Pages chip, userId, and extra header chips are gone. Editorials / Closet tabs stay.

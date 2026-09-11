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
- **Feed** — Shoppable tags; Shop Now writes affiliate clicks into `/earnings/summary`.
- **Explore** — Search users, hashtags, closet names. Trending tags filter the masonry (including houses you already follow).
- **Stories** — Header tray only (large square tiles with **muted in-tray video**). Optional ghost playback sits softly behind the desk. Tap a tile for **fullscreen watch** (unmute optional). Swiping between *houses* is a storybook page-turn with frosted glass, chromatic fringe, and ink-bleed — not a flat carousel. Reply → DM; heart → notification.
- **Color Scanner** — Every feed post sweeps the photograph, then settles into pixel dots + hex combinations (canvas heuristic; Gemini when `GEMINI_API_KEY` is set).
- **Profile theater** — Active/recent story loops muted under a gray charcoal scrim; name and bio sit on the veil.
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

## PWA

`public/manifest.json` + Apple touch icon. Add to Home Screen from mobile Safari/Chrome for a standalone shell.

## What changed in this pass

- Real fashion photos (`/looks/*.jpg`) and demo story MP4s (`/stories/*.mp4`); demo store `mode-demo-db-v6`.
- One story clock: upload once (Create / Your Story / Profile) and Feed tray + Profile theater play the same item at the same offset; fullscreen resumes the shared position.
- Couture-tech chrome: engraved tab rail, magazine Desk masthead, asymmetric story tiles, editorial pages — not a social-app clone.
- Storybook page-turn with translucent veil / chroma / ink-bleed between users.
- Header-only stories: muted tile + ghost playback; fullscreen watch mode.
- Transparent logo mark; redesigned MODE wordmark.
- Per-post Color Scanner (dots + hex codes).
- Profile header: autoplaying muted story/reel, theme-aware black/gray scrim (no color casts), avatar ring that spins only when a story is live (still elegant border if none). Same rule on Feed tray avatars.
- Persistent viewport-fixed tab bar (Feed / Explore / Create / Inbox / Profile) — always tappable on desktop and mobile after scrolling; only fullscreen story/chat hide it (with an obvious close).

# MODE — Matching Outfit Design Engine

Mobile-first fashion atelier. Digitize garments, match outfits by color theory and climate, follow houses, and shop tagged editorials. Demo mode uses a local real-time store behind the same `/artifacts/{appId}/…` paths as Firestore.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional — demo mode works without keys
npm run dev
```

Dev server: [http://127.0.0.1:43123](http://127.0.0.1:43123)

Without Firebase or Gemini keys the app boots in **demo mode**: Google / “Enter the demo atelier” signs you into a preloaded universe (houses, stories, closet, DMs) stored in `localStorage` (`mode-demo-db-v8`). Editorial **photographs** live in `/looks/*.jpg` and story **clips** in `/public/stories/*.mp4`. Surfaces are glossy glass and brushed metal — no stacked matte charcoal slabs.

Email signup still shows the non-dismissible **Pending Verification** gate (use “Open demo verification letter”).

## Environment

See `.env.example`.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_ID` | no (default `mode-v1`) | First segment after `artifacts` in every Firestore path |
| `NEXT_PUBLIC_FIREBASE_*` | for live backend | Web SDK config |
| `GEMINI_API_KEY` | for live Fashion Sense, Outfit Match, Aura, Alchemy | Server-only, Google AI Studio |
| `GOOGLE_LENS_API_KEY` | optional | When absent, product URLs are simulated affiliate links |

Gemini model: **`gemini-2.5-flash-preview-09-2025`**. When unset, generative surfaces fall back to offline heuristics.

### Splash
`/splash.mp4` is the splash. It plays once (muted, autoplay, playsInline) as a 16:9 title card — Matching Outfits Design Engine, particle dissolve, metallic MODE, camera-aperture O — then login. Locked to the phone frame (`430px` × `100dvh`/`100svh`, safe-area, no overflow). Cover when the full MODE lockup fits; contain on black on tall phones so M / O-shutter / E never crop. Tap skips. No second CSS lockup on top.

## What this issue prints

### Feed wordmark
The **MODE** lockup lives only on Feed. The O is a camera shutter that opens and closes. When it closes, an aurora / prism wave sweeps M → E across brushed-metal letters.

### Stories desk
Matches the editorial phone mock: **MODE** serif + **FASHION. CULTURE. MOMENT.**, bell and hamburger. **Your story** is a standalone charcoal card (dashed circle + plus). The **book stack** sits to the right — front card is a full photo with the name bottom-left and a dotted avatar top-right; peeking pages show circular avatars on the top edge and **vertical names** down the spine. Swipe **left** (RTL) to turn; tap the front page for fullscreen.

**Banner mode** replaces the entire top header (wordmark + desk). The video stays **pinned** while the feed scrolls underneath. Minimize a fullscreen story to enter banner mode; swipe down at the top of the page to close; tap to expand.

### Slide-up comments
On every editorial photo — feed, Explore tiles, profile Vision / product grid, and fullscreen theater — slide **up from the bottom of the photo** to open a frosted comments sheet for that slot. Double-tap still likes. Counts stay numbers only. Share and fullscreen stay on the card.

### Profile
A recognizable social header over the cinematic cover: gold-halo avatar, display name, handle, bio, and a tight **Posts / Followers / Following** row. Top chrome shows the handle plus **Edit Profile** (owner) or Mode Editor. Upload Story / Create Post / Premium, Page Customize, and Verified Atelier live inside Edit Profile — not on the main page.

### Closet Alchemy
Profile → Archive → Closet Alchemy, Settings → Closet Alchemy, or the sparkle on Feed / Explore looks. Pick garments on the rack, set occasion and season, then run Outfit Match AI. The engine shows analyzing fabrics / silhouettes / occasion / season, then a suggested outfit and match score %.

### Page Customize
Edit Profile → Open Page Studio (also Settings). Drag Cover photo, Grid, Stories, and Text onto the page stack, edit the note, pick accent swatches, and save. Vision renders the live composed page.

### Verified Atelier
Profile header board: Users (gold), AI (purple), Companies (ivory/gold). Copy from the Unique Features board — Authentic · Active · Trusted / Verified · Trained · Transparent / Certified · Ethical · Established. “Three tiers. One standard of excellence.” / “Premium ecosystem — verified by MODE.”

## Novel features

All nest inside the existing five tabs.

1. **Aura Match** — 0–100 on follow-feed posts vs your Digital Closet
2. **Garment DNA** — Magazine dossier on each closet item
3. **Climate Weave** — Outfit Match weather bias
4. **Look Thief → Closet Alchemy** — Recreate a seen look from owned pieces
5. **Atelier Sync** — Live two-person styling board (Settings or Create)
6. **Conflict Radar** — Frosted overlay before publish / save
7. **Sonic Palette** — Mood chips on Outfit Match

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Framer Motion · Firebase Auth + Firestore · Gemini 2.5 Flash.

## iOS / TestFlight

`mobile/` is a minimal Expo 57 WebView shell (bundle ID **mode.app**). See [mobile/README.md](mobile/README.md).

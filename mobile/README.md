# MODE iOS (TestFlight)

Native Expo shell for **MODE**. It does not rewrite the atelier in React Native. The app is a WebView that loads a configurable `MODE_URL` (the existing Next.js site).

| | |
|---|---|
| Display name | **MODE** |
| Bundle ID | **mode.app** |
| SDK | Expo 57 (current stable) |
| Builds | EAS cloud (not a self-hosted Mac pool) |

Icons are generated from `../public/icon-512.png` (the metallic lens + plume on charcoal).

## Configure MODE_URL

Resolution order:

1. `EXPO_PUBLIC_MODE_URL` (EAS build env, or a local `.env`)
2. `expo.extra.modeUrl` in `app.json` (defaults to the local Next.js server)
3. Fallback: `http://localhost:43123`

```bash
cp .env.example .env
# edit EXPO_PUBLIC_MODE_URL if needed
```

| Context | URL |
|---|---|
| Expo Go / iOS Simulator + `npm run dev` in the repo root | `http://localhost:43123` |
| Physical device + local Next.js | `http://<your-lan-ip>:43123` (localhost will not resolve on the phone) |
| TestFlight | Your **deployed** MODE https origin |

Copy `.env.example` to `.env` for local work. Never commit `.env`, `.p8` keys, or App Store Connect credentials.

A production build that still has `REPLACE_WITH_YOUR_DEPLOYED_MODE_URL` falls back to localhost and will fail on device. Set a real https URL in `eas.json` → `build.production.env.EXPO_PUBLIC_MODE_URL` (or an EAS environment variable with the same name) **before** you cut a TestFlight binary.

## Local / dev

From the **repo root**, leave the Next.js app running:

```bash
npm install
npm run dev          # http://127.0.0.1:43123
```

Then the shell:

```bash
cd mobile
npm install
npx expo start
```

Open it in Expo Go or an iOS Simulator. The WebView needs the Next.js origin to be reachable from that device.

## TestFlight path (EAS cloud)

You need:

- An [Expo](https://expo.dev) account
- A paid **Apple Developer Program** membership
- An App Store Connect app with bundle ID `mode.app` (create it in [App Store Connect](https://appstoreconnect.apple.com) if it does not exist)
- A **deployed** MODE URL for testers (the WebView cannot reach your laptop from TestFlight)

### Required Apple credentials (never commit these)

| Item | Where it lives | How to get it |
|---|---|---|
| **Apple Team ID** | EAS credentials / `eas submit` prompt — not this repo | [developer.apple.com/account](https://developer.apple.com/account) → Membership details |
| **App Store Connect API key** | EAS Submit credentials — not this repo | App Store Connect → Users and Access → Integrations → App Store Connect API → **Generate API Key** (Developer or Admin). You get a Key ID, Issuer ID, and a `.p8` file. |

Do **not** commit the `.p8` file, Key ID, Issuer ID, or Team ID into git. `mobile/.gitignore` already ignores `*.p8`, `*.p12`, `*.mobileprovision`, and local env files.

Store them on Expo with:

```bash
cd mobile
npx eas-cli credentials --platform ios
```

Choose the **production** profile, then **App Store Connect: Manage your API Key** → set up the key for EAS Submit. EAS will also manage the iOS distribution certificate and provisioning profile for `mode.app` on first build.

You can instead pass the key at submit time (`ascApiKeyPath`, `ascApiKeyIssuerId`, `ascApiKeyId`) — still keep those values off git.

Optional: after the App Store Connect record exists, put the numeric Apple ID (`ascAppId`) and Team ID into `eas.json` → `submit.production.ios` so submit is non-interactive:

```json
"submit": {
  "production": {
    "ios": {
      "appleTeamId": "XXXXXXXXXX",
      "ascAppId": "1234567890"
    }
  }
}
```

Those two IDs are not secrets, but the API key **is**.

### 1. Log in

```bash
cd mobile
npm install
npx eas-cli login
npx eas-cli init          # once: link / create the Expo project (writes extra.eas.projectId)
```

### 2. Point production at deployed MODE

Edit `eas.json` and replace `https://REPLACE_WITH_YOUR_DEPLOYED_MODE_URL` with the public MODE origin testers will hit.

### 3. Cloud-build the iOS .ipa

```bash
npx eas-cli build -p ios --profile production
```

This uses **EAS cloud builders**, not a self-hosted Mac. First run will ask you to log in to Apple and create signing credentials for `mode.app`.

### 4. Submit to TestFlight

```bash
npx eas-cli submit -p ios --profile production --latest
```

Or build and submit in one step:

```bash
npx eas-cli build -p ios --profile production --auto-submit
```

App Store Connect usually finishes processing in 10–15 minutes. Internal testers (App Store Connect users on your team) can install from the TestFlight app immediately after processing. External testers need a Beta App Review the first time.

## What this shell does not do

- It does not ship a native rewrite of Feed, Closet, or Digitizer. Those stay in Next.js.
- It does not include Firebase/Gemini keys. The WebView uses whatever the loaded MODE origin is configured with.
- It does not run a local Next.js server inside the ipa. TestFlight needs a public `EXPO_PUBLIC_MODE_URL`.

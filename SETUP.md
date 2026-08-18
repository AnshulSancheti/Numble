# Number Duel setup

## 1. Install and configure

Number Duel requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env
```

For local web development, the example value works as written:

```dotenv
EXPO_PUBLIC_GAME_SERVER_URL=ws://localhost:8787
```

## 2. Run the game

Start the Cloudflare Worker and local Durable Object runtime:

```bash
npm run server:dev
```

In a second terminal, start the browser client:

```bash
npm run web
```

Use two browser windows, or one browser and the native Android app, to test a complete game. The
server exposes a health check at `http://localhost:8787/health`.

## 3. Deploy the hosted room server

Log in to Cloudflare once, then deploy the Worker and its SQLite-backed Durable Object:

```bash
npx wrangler login
npm run deploy:server
```

The current production deployment is:

```text
https://number-duel-server.shivam-a7d.workers.dev
```

Set the same base address with the `wss://` scheme in the clients. Do not add `/ws`; each client
appends its own room-specific path:

```dotenv
EXPO_PUBLIC_GAME_SERVER_URL=wss://number-duel-server.shivam-a7d.workers.dev
```

To exercise the deployed endpoint with the complete two-player protocol test:

```bash
NUMBER_DUEL_E2E_URL=https://number-duel-server.shivam-a7d.workers.dev \
  npm run test:e2e:local
```

The non-secret values in `wrangler.jsonc` control room inactivity lifetime and browser origins.
Set a comma-separated `ALLOWED_ORIGINS` value before a public website launch instead of `*` if the
API should accept browser requests only from specific sites. Native clients may omit `Origin`.

Cloudflare's Workers Free plan supports SQLite-backed Durable Objects. Hibernating WebSockets let
idle rooms sleep without disconnecting players or accruing billable duration. Check Cloudflare's
current Durable Objects pricing before a large public launch.

## 4. Build the native Android app

The Android project requires Android SDK 36 and JDK 17 or newer. It uses its own Gradle wrapper and
does not use Expo Go, React Native, EAS, or Node.js.

The debug build defaults to `ws://10.0.2.2:8787`, which reaches the development computer from an
Android emulator:

```bash
cd android
./gradlew assembleDebug
```

The resulting APK is `android/app/build/outputs/apk/debug/app-debug.apk`.

For a local physical-device test, use the development computer's LAN address:

```bash
cd android
./gradlew assembleDebug -PNUMBER_DUEL_SERVER_URL=ws://192.168.1.20:8787
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

For a laptop-free build, embed the public Worker endpoint. Wi-Fi and mobile data both work:

```bash
cd android
./gradlew assembleDebug \
  -PNUMBER_DUEL_SERVER_URL=wss://number-duel-server.shivam-a7d.workers.dev
```

For a stable production release, configure release signing in Android Studio or the Gradle signing
configuration used by your deployment environment:

```bash
cd android
./gradlew assembleRelease \
  -PNUMBER_DUEL_SERVER_URL=wss://number-duel-server.shivam-a7d.workers.dev
```

Keep the same signing keystore for every update. Release builds reject cleartext `ws://` traffic;
debug builds allow it for local development.

## 5. Publish the website and APK

Upload the APK to an HTTPS URL, set `EXPO_PUBLIC_APK_URL` in `.env`, then export the web app:

```bash
npm run export:web
```

Deploy the generated `dist/` directory to any static host. If the APK is copied to
`public/downloads/number-duel-v1.0.0.apk` before export, the export script includes it in the site.

Android visitors may need to allow their browser to **Install unknown apps**. iPhones cannot install
an APK; they can use the browser version instead.

## Verification

```bash
npm run typecheck
npm run typecheck:worker
npm test
npm run test:e2e:local
npm run export:web
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug
```

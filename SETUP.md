# Number Duel setup

## 1. Install and configure

Number Duel requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env
```

For local web development, the example value works as written:

```dotenv
EXPO_PUBLIC_GAME_SERVER_URL=ws://localhost:8080/ws
```

## 2. Run the game

Start the in-memory room server:

```bash
npm run server:dev
```

In a second terminal, start the browser client:

```bash
npm run web
```

Use two browser windows, or one browser and the native Android app, to test a complete game. The
server exposes a health check at `http://localhost:8080/health`.

## 3. Deploy the WebSocket server

Run this repository on a Node.js host that supports long-lived WebSocket connections:

```bash
npm install --omit=dev
PORT=8080 npm run server
```

Set these optional server environment variables when needed:

- `ROOM_TTL_MS`: room inactivity lifetime in milliseconds; default is two hours.
- `GAME_ALLOWED_ORIGINS`: comma-separated browser origins allowed to connect. Native clients,
  which may omit the `Origin` header, continue to work.

Use one server instance. Room state is in memory, so multiple independent instances cannot see one
another's room codes. A server restart or deployment clears active games by design.

Public websites must use a TLS endpoint such as:

```dotenv
EXPO_PUBLIC_GAME_SERVER_URL=wss://game.example.com/ws
```

Set this value before exporting the website because Expo embeds `EXPO_PUBLIC_` values into the
browser bundle.

## 4. Build the native Android app

The Android project requires Android SDK 36 and JDK 17 or newer. It uses its own Gradle wrapper and
does not use Expo Go, React Native, EAS, or Node.js.

The debug build defaults to `ws://10.0.2.2:8080/ws`, which reaches the development computer from an
Android emulator:

```bash
cd android
./gradlew assembleDebug
```

The resulting APK is `android/app/build/outputs/apk/debug/app-debug.apk`.

For a physical Android phone, use the development computer's LAN address. The phone and computer
must be on the same network:

```bash
cd android
./gradlew assembleDebug -PNUMBER_DUEL_SERVER_URL=ws://192.168.1.20:8080/ws
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

For production, provide a public TLS WebSocket endpoint and configure release signing in Android
Studio or the Gradle signing configuration used by your deployment environment:

```bash
cd android
./gradlew assembleRelease -PNUMBER_DUEL_SERVER_URL=wss://game.example.com/ws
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
npm test
npm run test:e2e:local
npm run export:web
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug
```

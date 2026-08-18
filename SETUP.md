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

For Expo Go on a physical phone, replace `localhost` with the development computer's LAN address,
for example `ws://192.168.1.20:8080/ws`. The phone and computer must be on the same network.

## 2. Run the game

Start the in-memory room server:

```bash
npm run server:dev
```

In a second terminal, start the Expo app:

```bash
npm run web
```

To use Expo Go instead, run `npx expo start` and open its QR code. Use two browsers or devices to
test a complete game. The server exposes a health check at `http://localhost:8080/health`.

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

Public websites and release APKs must use a TLS endpoint such as:

```dotenv
EXPO_PUBLIC_GAME_SERVER_URL=wss://game.example.com/ws
```

Set this value before exporting the website or building the APK because Expo embeds
`EXPO_PUBLIC_` values into the client bundle.

## 4. Build a directly installable Android APK

```bash
npm install --global eas-cli
eas login
eas build --platform android --profile production-apk
```

Keep the Expo-managed Android signing keystore for future releases. Android updates must use the
same package name and signing key.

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
```

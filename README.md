# Number Duel

A private two-player number deduction game with a native Android app and a browser client.

Each player locks a four-digit secret using unique digits from `1` through `9`. Players alternate
guesses. Every clue reports only:

- the total number of correct digits; and
- how many of those digits are in the correct position.

The game never tells the guesser which digits matched.

## Architecture

- standalone Kotlin / Jetpack Compose Android app in `android/`
- Expo SDK 57 / React Native Web / TypeScript browser client
- Cloudflare Worker with one SQLite-backed Durable Object per room
- hibernating WebSockets for real-time play without an always-on computer
- server-authoritative turns, validation and scoring
- private secrets sent only to the server and their owning player
- reconnectable player sessions using random 256-bit tokens and Android DataStore
- persistent rooms removed after two hours of inactivity
- responsive website with an optional APK download button

The Android APK contains no Expo, React Native, JavaScript bundle, or EAS dependency. Android and
the browser speak the same JSON protocol over WebSockets, so either client can join the same room.

Room state is stored by Cloudflare, so either player can use Wi-Fi or mobile data and no laptop has
to remain online. The six-character code deterministically routes both players to the same isolated
room object; no Supabase project, user account, or shared local network is required.

See [SETUP.md](./SETUP.md) for development, deployment, native APK and website instructions.

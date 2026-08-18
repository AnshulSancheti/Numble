# Number Duel

A private two-player number deduction game for Android and the web.

Each player locks a four-digit secret using unique digits from `1` through `9`. Players alternate
guesses. Every clue reports only:

- the total number of correct digits; and
- how many of those digits are in the correct position.

The game never tells the guesser which digits matched.

## Architecture

- Expo SDK 57 / React Native / TypeScript mobile and web client
- small Node.js WebSocket room server with no database or accounts
- server-authoritative turns, validation and scoring
- private secrets sent only to the server and their owning player
- reconnectable player sessions using random 256-bit tokens
- ephemeral rooms removed after two hours of inactivity
- responsive website with an optional APK download button
- EAS configuration for a signed, directly installable Android APK

The server keeps rooms in memory. Restarting it intentionally clears active games, and a deployment
must run one server instance unless the room state is moved to shared storage.

See [SETUP.md](./SETUP.md) for development, deployment, APK and website instructions.

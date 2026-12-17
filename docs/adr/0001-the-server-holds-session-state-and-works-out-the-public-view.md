---
status: accepted
---

# The server holds session state and works out the Public View

The PRD requires that unrevealed clues, answers and upcoming questions can't be reached from the audience screen, not just hidden there, and that the audience may be another device on another network. So the server holds each session's state. Every host action is a tRPC mutation the server applies and saves before publishing the new state. The presenter subscribes to the full state; the audience subscribes, signed out, to the Public View, which `publicView(snapshot, state)` in `packages/game` works out on the server. Both subscriptions use tRPC's Server-Sent Events link, and an audience window on the host's own laptop uses the same subscription as a TV.

## Considered Options

- **The presenter's browser holds the state and sends it on**: rejected, because the full state would have to reach some browser before being filtered, and a refresh or crash on the laptop would lose the session.
- **`BroadcastChannel` for a window on the same laptop, the server for other devices**: rejected, because it means two paths to keep in step and test, for a saving of a few milliseconds.
- **WebSockets**: rejected for now. Updates only flow from server to screens, which SSE covers on the existing tRPC setup. Phase 2 buzzers send presses as ordinary mutations.

## Consequences

- The API must run as a long-running process (Railway, as Study Hall does), not serverless functions. Updates are relayed by an in-memory emitter; more than one instance would need Postgres `LISTEN/NOTIFY` instead.
- An action counts only once the server confirms it. A disconnected presenter shows a banner and disables controls; nothing is queued offline.
- Confirming survives a lost reply (#13). The presenter gives each action a key, stored with it in the Action Log and unique there. An action with no answer may or may not have been saved, so it, alone, is sent again with the same key until it's answered; the server never applies a key twice.
- Every session, state and view the screens are sent carries the version of its shape, `SCREENS_VERSION`, as the web app and the API deploy separately. A page that hears another version than its own reads nothing of it, and is reloaded.
- Timers and audio are stored as a start time and remaining time or position, and each screen counts down locally, so the server sends no per-second ticks.
- Tests on `publicView` pin what it must never contain.

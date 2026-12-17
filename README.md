# only-connect

A quizmaster toolkit for writing and hosting Only Connect–inspired quiz games. A quizmaster writes original questions for the four traditional rounds (Connections, Sequences, the Connecting Wall and Missing Vowels), assembles them into reusable games, and hosts them live for friends. Teams answer aloud. The quizmaster runs play from a presenter view, while an audience screen on a TV or second monitor follows along without anyone signing in.

It's a private, invitation-only app for one group of friends, and isn't affiliated with the television show.

## Status

The scaffold is in place and deployed. People register with an invite link, sign in, write text-only Connections questions, Sequences, Connecting Walls and Missing Vowels questions in their bank, and build games from rounds of them, all saved as they type; Connecting Walls and Missing Vowels can't be played in a session yet. A game can be started as a session, with one team playing together or two competing, and its clues revealed one at a time from the presenter view, then a Connections question's connection or a Sequence's 4th item and rule, where the host judges each team's answer, awards points, corrects scores, undoes scoring decisions, runs a question timer, moves between questions and rounds, and finishes, while a signed-out audience screen at the session's memorable link, such as `/watch/frosty-toucan`, follows along with the scores and the timer, to the final scoreboard. A game's page lists its sessions, to resume or look back at, and it can be played again. Work is tracked in [GitHub issues](https://github.com/bdav/only-connect/issues), and the order they're worked in is the Implementation Order in [`CLAUDE.md`](CLAUDE.md). The first milestone, a walking skeleton, is done: sign in, write a Connections question, put it in a game, host it, and see reveals appear on a signed-out audience screen. The engine core is done: Connections answers are scored, scoring decisions can be undone and scores corrected by hand, each question has a timer, a session plays across rounds, in any order, to a recorded result, both screens keep going through a dropped connection, and reopening the presenter after an interruption pauses play where it was last saved. The other rounds are under way: Sequences can be written and played.

## Architecture

Built so far:

- **`apps/web`**: Vite, React 19, TypeScript, React Router, TanStack Query, Tailwind and shadcn/ui. It has signing in, registering, the administrator's invites page, My Question Bank with the Connections, Sequences, Connecting Wall and Missing Vowels editors (clues side by side, moved by their grips; a finished wall can be played in its editor, shuffled, to try it out; a Missing Vowels puzzle's spacing is generated, and can be regenerated or edited by hand), My Games with the game builder: rounds of questions picked from the bank or created in place, each game Draft until every question in it is Ready, starting a session with its teams named and listing the game's sessions with their results, the presenter view, which shows every clue and the connection or a Sequence's answer, reveals them and can hide them again, judges each team's answer, awards points, corrects scores, undoes the latest scoring decision, runs the question's timer, lists every question with its status to go to, skip or finish, and shows the audience link as large type and a QR code, and the audience screen, with the scores and the timer. Every editor saves as you type.
- **`apps/api`**: Express 5, tRPC and Zod, with Prisma and PostgreSQL. A single long-running process, so it can hold live connections open.
- **Sessions**: each playthrough is an append-only log of the host's actions, and a few the server takes itself, run through the engine's reducer. Starting one names its team or teams and copies the game's Ready questions into it, so later edits never change it; each action is checked, logged and its resulting state saved in one transaction, so a reload shows the same state. Each action is logged with the time the server took it, the only time the reducer sees, so a timer replays exactly. Undoing a scoring decision is an action too, naming the decision it voids: the log is replayed without it. Each action carries a key the presenter made for it, so one sent again after its reply was lost is never applied twice. The state keeps every question's play, so one returned to shows what the room already saw. Finishing saves the result with the action, and after it every action is refused. The saved state carries a version, and one saved at an older version is replayed from the log. Opening the presenter again, after it was closed or reloaded, pauses a running timer at what it had left at the last save, so the host resumes once the room is ready. Statistics will build on the log.
- **Live sync**: the server holds each session's state, and relays each change, once saved, to the screens following it over Server-Sent Events (tRPC subscriptions). The presenter gets the full state; the audience, signed out, only ever gets the Public View, worked out on the server from what's been revealed, the scores and the timer, or just the final scores once it's finished, so hidden clues, answers and explanations never reach its browser. Each state the presenter gets is numbered, so one arriving late never replaces a newer one. No ticks are sent for a timer: each screen counts down from when the server started it, correcting its own clock by the server's time in each update, and the presenter reports when it runs out. Making a new audience link cuts off the old one. When the connection drops, both screens keep what they last showed and reconnect by themselves; the presenter's controls pause until they do, and nothing is queued but the one action still waiting for its answer. Everything sent carries the version of its shape, so a page left open across a deploy reloads, or offers to, instead of misreading it.
- **Accounts**: invitation-only. The administrator, whoever's email is in `ADMIN_EMAILS`, makes single-use invite links; registering through one uses it up. Passwords are bcrypt-hashed and signing in sets an HttpOnly cookie, with sign-in and registration rate limited, all as in Study Hall.
- **`packages/game`**: a pure TypeScript game engine shared by both apps, with no build step. It holds each round type's question content (Connections, Sequences, the Connecting Wall and Missing Vowels so far: a loose draft schema every save passes, a strict one that makes a question playable, shown as Ready, a new question's content and its title), the wall's shuffle and the check of a selection against its groups, the Missing Vowels text rules, the codename generator, when a game is Ready, the Custom ruleset's default settings, a session's snapshot, and the session reducer, which moves between questions and rounds, skips, finishes, corrects and undoes scoring, runs the question timer and plays each round type through its own module (Connections and Sequences so far: revealing their clues, then the connection or the 4th item and rule, and scoring their answers), the audience's view of a session and its memorable identifiers.
- **Tests and CI**: Vitest in each package, Playwright for journeys with the presenter and audience open at once, and GitHub Actions running typecheck, lint, every package's tests and the Playwright journeys on each push and pull request.
- **Hosting**: the web app on Vercel at [connect.beaudavenport.com](https://connect.beaudavenport.com), and the API and Postgres on Railway at `api.connect.beaudavenport.com`, deployed from `main` once CI passes, with migrations applied on each deploy. Crashes from both go to Sentry, tagged with the commit deployed, and the web app's show its source through source maps uploaded at build and never served. The web app's go through its own domain, which Vercel forwards to Sentry, so ad blockers don't drop them. The [runbook](docs/runbook.md) says how production runs, and [`scripts/setup-production.sh`](scripts/setup-production.sh) sets the hosts up again if ever needed.

Planned:

- **Media**: pictures and audio are cropped and trimmed on the server and stored in Cloudflare R2. The audience gets only the cropped or trimmed file, and only after its clue is revealed.

## Running it locally

You need Node 22, pnpm 8 (`corepack enable` picks the version from `package.json`) and Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:generate         # the Prisma client; again after each schema change
docker compose up -d     # Postgres on port 5433
pnpm db:deploy           # apply migrations
pnpm db:seed             # dev@example.com, password "password": the administrator in dev, with a game ready to play
pnpm dev                 # API on :3002, web app on http://localhost:5174
```

`pnpm test`, `pnpm typecheck` and `pnpm lint` check everything; the API's tests need the database running. `pnpm e2e` runs the Playwright journeys against the seed, using `pnpm dev` if it's running (once per machine: `pnpm exec playwright install chromium`). The ports come from `PORT` and `WEB_PORT` in `.env`; a second checkout, such as a git worktree, gets its own ports and database from `scripts/worktree-setup.sh setup`. Every command is listed in [`CLAUDE.md`](CLAUDE.md#commands).

## Docs

| Doc                                                      | What it holds                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`docs/prd.md`](docs/prd.md)                             | What the product must do: requirements, phases and acceptance criteria                     |
| [`docs/architecture/plan.md`](docs/architecture/plan.md) | How Phase 1 is built: stack, architecture, data model, rules, milestones and what's parked |
| [`docs/adr/`](docs/adr/)                                 | Decisions that are hard to reverse, and why                                                |
| [`docs/runbook.md`](docs/runbook.md)                     | How production runs: hosts, environment variables, deploys, backups and logs               |
| [`GLOSSARY.md`](GLOSSARY.md)                             | The terms the code and docs use                                                            |
| [`CLAUDE.md`](CLAUDE.md)                                 | How work is planned, paced and committed in this repo                                      |

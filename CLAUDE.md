# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

only-connect, a quizmaster toolkit: authors write original Only Connect–style questions (Connections, Sequences, Connecting Wall, Missing Vowels), assemble them into games, and host them live from a presenter view while a signed-out audience screen on a TV follows along. A pnpm monorepo with a React frontend (`apps/web`), an Express/tRPC backend (`apps/api`) and a pure shared game engine (`packages/game`), using Prisma with PostgreSQL. The stack and habits follow Study Hall's. The project follows a TDD-oriented development approach.

What the product must do is in `docs/prd.md`. How Phase 1 is built, and how the PRD's open decisions were settled, is in `docs/architecture/plan.md`; decisions that are hard to reverse are in `docs/adr/`; terms are in `GLOSSARY.md`.

## Implementation Order

The list is the order of priority. A ticket is ready when every ticket blocking it (GitHub's native blocked-by links) is closed or integrated; take ready tickets in this order, one at a time or under an approved execution plan (Parallel work). A ticket's box is ticked by its check-off commit, which carries `Closes #N`. GitHub closes the issue when that commit is pushed, so a ticked box on an open issue means it's not yet pushed; otherwise GitHub's state is the truth, and a box that disagrees with it is fixed.

A line marked "stop and ask" is a design, triage or setup session with the maintainer, not implementation: stop there and ask them to run it. Its box is checked when the session is done, and the tickets it produces join the order right after it, or where the line says. The sections after the current one are tentative: each design or triage session's commit updates the order to match what it decided.

1. Walking skeleton (`plan.md` §14)
   - [x] #1 Scaffold the monorepo, with CI running typecheck, lint and tests
   - [x] #2 Deploy the skeleton: the web app to Vercel, the API and Postgres to Railway (prepare the config and wizard, then the maintainer runs it; stop and ask)
   - [x] #3 Register with an invite link, and sign in and out
   - [x] #4 Write a text-only Connections question, saved as you type
   - [x] #5 Build a game from rounds of questions
   - [x] #6 Start a session and reveal a question's clues from the presenter
   - [x] #22 Work out each question's title from its connection, instead of typing one
   - [x] #7 Watch a session on the audience screen at its memorable link
   - [x] #24 Keep "frog" and "toad" out of generated names
   - [x] #21 Make the web app's production crashes readable in Sentry, and tag each with its release
   - [x] #23 Make adding questions from the bank clearer in the game builder
   - [x] #25 Send the web app's crash reports through its own domain, so blockers don't drop them
2. Engine core
   - [x] #8 Score Connections answers for teams on both screens
   - [x] #27 Make the Playwright journeys pass reliably from a cold start (its CI diagnosis needs the maintainer to push a branch; stop and ask then)
   - [x] #9 Undo a scoring decision and correct a score by hand
   - [x] #10 Run a question timer the audience can see
   - [x] #28 Take every action, undo included, through one engine function
   - [ ] #30 Play each round type through its own module, with Connections the only one
   - [ ] #11 Move between questions and rounds, skip, finish, and play a game again
   - [ ] #31 Append to the Action Log through one API module
   - [ ] #12 Reopen an interrupted session paused where it stopped
   - [x] #29 Follow a live session from one hook on both screens
   - [ ] #13 Keep the presenter and audience going through a dropped connection
3. The other rounds
   - [ ] #14 Write and play a Sequences question
   - [x] #15 Write a Missing Vowels question with generated spacing
   - [ ] #16 Play a Missing Vowels category
   - [x] #17 Write a Connecting Wall
   - [ ] #18 Play a Connecting Wall
4. Game builder and rulesets
   - [ ] Break milestone 4 into tickets, confirming `plan.md` §7.2's tie-break and Missing Vowels count details (with the maintainer; stop and ask)
   - Tentative: the Classic template and its validation; renaming, duplicating and reordering rounds; mixed rounds and casual lists; settings and automatic timers; Selection Symbols, steals and ties; Pre-flight; preview; duplicating games; archiving, restoring and deleting games
5. Bank
   - [ ] Break milestone 5 into tickets (with the maintainer; stop and ask)
   - Tentative: search, filters and tags; codenames throughout; archiving, deleting and duplicating questions; playing questions from the bank
6. Media
   - [ ] #19 Design: media formats, limits and cropping controls (with the maintainer; stop and ask)
   - Tentative: R2 and `ffmpeg` setup; picture clues with cropping; audio clues with trimming; audience playback and enlarging; the Sound Source
7. Hosting modes
   - [ ] Break milestone 7 into tickets (with the maintainer; stop and ask)
   - Tentative: single-screen mode with Peek; opening an audience window from the presenter
8. History and exposure
   - [ ] #20 Design: what each statistic counts (with the maintainer; stop and ask)
   - Tentative: Player Profiles and tracked teams; Exposure and manual corrections; exposure filters; Play History; statistics
9. Theme and admin
   - [ ] Break milestone 9 into tickets (with the maintainer; stop and ask)
   - Tentative: the original theme module; audience polish (animations, sounds, round intros); the admin area (users, invites, content, merging Player Profiles)
10. Acceptance
    - [ ] Break milestone 10 into tickets (with the maintainer; stop and ask)
    - Tentative: the PRD's end-to-end walkthrough, by hand and in Playwright

**Waiting on design or triage**, outside the order until a session gives them a slot:

- #26 Show the question bank in separate tables per question type (for milestone 5's breakdown)
- #32 Send feedback from the app as a GitHub issue
- #33 Walk a new author through the app at their first sign-in (once the UI settles, probably after milestone 9)

Work planned and deliberately not being built is listed under Parked in `docs/architecture/plan.md` §15.

New tickets join this list, unchecked, when they're created, unless labelled `needs-triage`, which wait under Waiting on design or triage until a session gives them a slot.

Commit subjects stay plain sentences, with no issue-number prefix. Link a commit to its ticket with a trailer in the body: `Closes #N` only on its check-off commit, "Check off <title>", and `Refs #N` on every other commit for it, including merges, fixes after it's closed and planning commits (one `Refs` per issue).

## How to pace work: every ticket gets its own review

- **One ticket at a time in this session, or several under an execution plan I've approved** (Parallel work). Finish a ticket, commit it, then stop for my review. Start or launch the next one only when I say so or my approved plan includes it, even when it's unblocked.
- **Review each ticket on its own**, as soon as it's ready. Other tickets in an approved plan may keep going meanwhile; nothing is batched for review at the end.
- **Commit, but never push** unless I ask. Pushing is my call after I've reviewed, and approving a merge isn't approving a push.
- **Keep `README.md` current in the same commit.** When a ticket changes the stack, apps or packages, how sessions, live sync or media work, hosting, test tooling, or the setup and commands, update the README in that ticket's commit. Rewrite each planned part of its Architecture as what's built, update Status when a milestone completes, and fill in "Running it locally" with #1. Keep it short for outsiders; details belong in `plan.md`, the ADRs and here.
- **When you stop**, tell me briefly what changed, what you checked (tests, typecheck, lint, a browser check) and anything I should look at or decide. Then end your turn.
- **Fixes from my review go in new commits on the same ticket** (`Refs #N`), and then you stop again.
- **Tickets only I can verify** (for example the deployed app, or the audience screen on a TV or another device): commit the work with `Refs #N`, not `Closes`, and stop for my check. Once I confirm, make a separate small commit that ticks the ticket's box in CLAUDE.md, says what I checked, and carries `Closes #N` (subject like "Check off <ticket's title>").
- **"Stop and ask" lines** in the Implementation Order are sessions with me, not work for you. When you reach one, stop and ask me to run it.

## Parallel work

Tickets may be implemented in parallel by background agents, each in its own worktree, only under an execution plan the maintainer approved. Each ticket still gets its own review and its own integration approval, and nothing is pushed without the maintainer. How it runs here: `docs/agents/parallel-work.md`.

When grilling, writing a spec or breaking work into tickets, think in a dependency graph: record only real blocking edges, as native links; settle shared contracts first; name likely overlaps in the conversation.

## Commands

### Development

- `pnpm dev`: start the API (port 3002) and web app (port 5174) together; the API restarts on changes (`tsx watch`) and the web app hot-reloads. The ports differ from Study Hall's 3001 and 5173, so both projects can run at once
- `pnpm dev:api`, `pnpm dev:web`: start one of them
- `pnpm start`: start the API as production does, with `tsx` and no file watching

### Testing

- `pnpm test`: every package's tests. The API's need Docker Compose's Postgres running
- `pnpm --filter game test`, `pnpm --filter api test`, `pnpm --filter web test`: one package's; add `test:watch` instead of `test` to watch
- One file: `pnpm --filter api exec vitest run src/app.test.ts`
- `pnpm e2e`: the Playwright journeys (`e2e/`, `playwright.config.ts`), presenter and audience in two browser contexts, playing the seed's game, so run `pnpm db:seed` first. They use a running `pnpm dev`, or start the API and web app themselves, on the ports in `.env` (`PORT`, `WEB_PORT`). Install Chromium once per machine: `pnpm exec playwright install chromium`
- Hunting a journey that only sometimes fails: `pnpm e2e --retries=0 --repeat-each=10 --trace=on`, or the same on CI's machines with `gh workflow run ci.yml --ref <branch> -f diagnose=true`, for a pushed branch, which only the maintainer runs, and never on `main`, where a failure would stop its deploy. It uploads Playwright's report with every trace, passes included. Repeats soon fall out of step, so a race that shows as the journeys start together needs many single runs instead, and a cold start needs fresh servers and no `apps/web/node_modules/.vite`

### Checks

- `pnpm typecheck`: every package, then the root's `tsconfig.json`, which covers `prisma/` (the seed), `prisma.config.ts` and the Playwright suite
- `pnpm lint`: every package
- `pnpm format`, `pnpm format:check`: Prettier, which also runs on commit through Husky and lint-staged. `docs/prd.md` is left out, so it stays exactly as written in planning

### Database

- `docker compose up -d`: Postgres 16 on port 5433, beside Study Hall's on 5432
- `pnpm db:migrate`: create and apply a migration (`prisma migrate dev`)
- `pnpm db:deploy`: apply pending migrations, as production does
- `pnpm db:generate`: regenerate the Prisma client
- `pnpm db:seed`: seed dev data, idempotently: the dev user, `dev@example.com` with the password `password`, the administrator in dev, and their game `seed-game` of two Ready Connections questions, put back as it was on each run, which the Playwright journeys play. Refuses when `NODE_ENV` is production

### Production

- `./scripts/setup-production.sh [stage]`: the wizard that sets up Vercel, Railway, Sentry and DNS, stage by stage; only the maintainer runs it. `docs/runbook.md` says how production runs, and where each secret lives
- A push to `main` deploys both apps once CI passes; other branches never deploy (`vercel.json`, and Railway's settings in its dashboard)

### Installing

`pnpm install` (pnpm 8.14.1, from `packageManager`; Node 22). Its `postinstall` (`scripts/icloud-ignore-node-modules.sh`) excludes every `node_modules` folder from iCloud sync on macOS, so each machine keeps its own install. Add new packages' folders there if they don't match `apps/*` or `packages/*`. Installing doesn't generate the Prisma client: run `pnpm db:generate` after it (it needs `.env`), and after each schema change.

### Environment Variables

Copy `.env.example` to `.env` at the repo root. The API and Prisma read it, and so does the web app (`envDir` in `vite.config.ts`), which sees only its `VITE_*` variables.

- `DATABASE_URL`: Postgres connection string for Docker Compose's database
- `PORT`: the port the API listens on; unset means 3002
- `HOST`: the address the API listens on (`listenHost.ts`); unset means every interface in production and only this machine (`127.0.0.1`) elsewhere
- `CORS_ORIGIN`: the web app's origin the API accepts; unset means any localhost port in dev and none in production
- `WEB_PORT`: the web app's dev port; unset means 5174. Dev only: a worktree's `.env` sets it (`docs/agents/parallel-work.md`)
- `VITE_API_URL`: the web app's URL for the API's tRPC endpoint; unset means `http://localhost:3002/trpc`
- `SENTRY_DSN`, `VITE_SENTRY_DSN`: where the API and the web app report errors; unset means they report nothing, so leave them unset in dev
- `SENTRY_AUTH_TOKEN`: lets the web app's build upload its source maps to Sentry, and makes it write them; production's alone, so leave it unset in dev, where the build makes no source maps
- `ADMIN_EMAILS`: the administrator's email, comma-separated; `dev@example.com`, the seed's user, in dev. The API reads `.env` only as it starts, so restart it after changing this

Production's values, and the variables only production sets, are in `docs/runbook.md`. A new variable goes in both: here for dev, there for production, and in the wizard if a host needs it.

## Architecture

The plan for what's still to come is in `docs/architecture/plan.md`.

- **Frontend** (`apps/web/src/`): Vite, React 19, TypeScript, React Router (`router.tsx`), TanStack Query and the tRPC client (`providers.tsx`), and Tailwind. Signed-in pages sit inside `ProtectedRoute` and `Layout`, and the administrator's inside `AdminRoute` too (`components/routeGuards.tsx`); `/login`, `/register` and `/register/:inviteToken` are outside them. Editors save through `useAutosave` (`hooks/useAutosave.ts`): the whole draft, 800 ms after editing stops, one save at a time, retrying a failed one until it succeeds, unless `shouldRetry` says it can't (`refused`, as when signed out). Retrying stops once the page is left, and closing the tab asks first while an edit is unsaved. Each editor writes its save to the query cache before sending it, so reopening a question or game starts from the latest edit; `SaveIndicator` and `autosaveRefusal` are shared by both. The question editor (`pages/QuestionEditorPage.tsx`) shows its round type's own fields (`components/ConnectionsFields.tsx`, `components/WallFields.tsx`, `components/MissingVowelsFields.tsx`) above the shared explanation and difficulty; a wall has an explanation for each group instead of the shared one. A wall is written group by group, each a row of 4 clues (2 by 2 on a phone) with its connection and explanation beneath, a clue the same as another saying which, and once it's Ready it can be played beneath, with nothing saved (`components/WallPreview.tsx`): picking 4 clues locks a right group into a row, labelled by the order it was found, or clears a wrong one, and the last group fills in after three; only once all four are found, or shown by **Show solution**, does each get **Reveal connection**, which shows its connection and explanation, so they can be guessed first, as in the show. **Reshuffle** starts again. Tiles slide to their new places (`components/SlidingTiles.tsx`, for #18's audience wall too: it follows each by its `data-tile` whenever its `arrangement` changes, a class as only `getSnapshotBeforeUpdate` sees where they were), and move at once with reduced motion. A Missing Vowels phrase gets a puzzle, spaced at random, as its letters change, kept while only vowels, spaces or punctuation are typed; **Regenerate** spaces it again, a hand edit is upper-cased as typed and explained inline when its letters no longer fit, a phrase of vowels alone says it leaves nothing to play, and a preview shows the category and one puzzle at a time as the audience will see them. My Question Bank creates a question of each supported round type. The game builder (`pages/GameBuilderPage.tsx`) works out readiness from its draft with the engine's `gameReadiness`, so it never waits on a save, and takes each question's details from the bank's list. A round of a type sessions can't play yet (the engine's `playsInSessions`: Missing Vowels until #16, the Connecting Wall until #18) says so, as starting a session leaves it out, and Start is offered just when the engine's `sessionRounds` leaves a round to play, the rule the server's Snapshot follows too. Each round's **Add from bank** opens its bank picker (`components/BankPicker.tsx`), a tinted panel headed apart from the round that slides open and shut (`components/SlideOpen.tsx`, at once with reduced motion), which its toggle (then **Hide bank**), its close button or Escape closes, with focus back on the toggle; it stays open as questions are added, focus moving on to the next. A question's title, worked out from its content and never typed, gives it away, so wherever it's listed it shows as dots until asked, one at a time or all at once, shortened where it runs long, or says what's missing, such as "No connection yet" (`components/MaskedTitle.tsx`). Its Start session opens the team setup (`components/TeamSetup.tsx`): one team playing together or two competing, each named, suggested names filled in so a casual game starts at once; its Start saves the latest edit, then starts a session of what's Ready with those teams. The presenter (`pages/PresenterPage.tsx`, `/sessions/:sessionId`, headed Quizmaster view) opens covered until the host says only they can see it, and can be covered again. It shows every clue and the connection, marked Revealed or Hidden, and the explanation, a note only the host ever sees, as the question editor says beside it. One main button takes the engine's `nextAction`, its label following it, and pressing the next clue, the latest clue or the connection shows or hides it. Its Scores, shown even while covered, give each team its score, this question's verdict, Right (with the points the engine would give) and Wrong, Award, for points by hand, and Make correction, which adds points or takes them away; beneath, Undo stands beside the last 5 scoring decisions not voided, newest first. The question itself, the judging controls and the main button's label each come from its round type's own components (`components/ConnectionsPresenter.tsx`) through a switch on the round type, with no default so a missing case fails to typecheck; the rest of the page names no round type. It only renders the state the server returns, through `useHostedSession` (Live sync, below); its controls are enabled by the engine's `canTake`, so the rules live in one place. Its Timer, shown even while covered, counts down the question's time, with Start, Pause or Resume, Reset and Set, which gives it the seconds typed; a quarter of a second after its own countdown ends the presenter sends time's up (`hooks/useTimeUp.ts`), holding it while the host's action is being saved and quietly retrying one that fails; an action taken while it's being saved waits for it. Both screens count down themselves (`hooks/useSecondsLeft.ts`, `components/TimerFace.tsx`), by the server's clock (`hooks/useServerClock.ts`: worked out from the server's time in each update, keeping the least delayed heard, on `performance.now()`). Below, even while covered, it shows the Audience Identifier in large type and as a QR code (`qrcode.react`), copies its link, to open the audience screen in another window, and makes a new one once the host confirms. The audience screen (`pages/AudiencePage.tsx`, `/watch/:identifier`, outside `ProtectedRoute` and `Layout`) follows the `sessions.watch` subscription through `useLiveSession`, tidies a typed link such as `/watch/Frosty Toucan` to its identifier, shows the question through the same kind of switch (`components/ConnectionsAudience.tsx`), the scoreboard and, once the host has started it, the timer, and has no controls. Subscriptions go over `httpSubscriptionLink` (Server-Sent Events, with cookies), the rest over `httpBatchLink` (`providers.tsx`). A link into the question editor passes a back link in the router's location state (`lib/backTo.ts`), so a question opened from a game leads back to it. Lists are reordered with dnd-kit, as in Study Hall: a grip handle that drags, or moves from the keyboard with Space and the arrows, with spoken announcements (`components/SortableClues.tsx`, and `SortableQuestions.tsx` for a round's questions). shadcn/ui is configured (`components.json`, `cn` in `lib/utils.ts`) but has no components yet; add them with the shadcn CLI. Path alias `@/*` maps to `src/*`. The web app imports the API's router type from `api/app` for end-to-end types.
- **Backend** (`apps/api/src/`): Express 5, tRPC and Zod. `server.ts` starts it; `createApp` in `app.ts` takes its logger and error reporter (`observability.ts`: JSON lines to stdout, Sentry when configured), and the Prisma client, so tests pass stand-ins and their own schema. Accounts follow Study Hall's: bcrypt passwords (`auth/password.ts`), a random token in an HttpOnly `session_token` cookie naming an `AuthSession` (`context.ts` turns it into `ctx.user`), and Study Hall's limits on signing in and registering (`rateLimit.ts`). `protectedProcedure` needs someone signed in, and `adminProcedure` the administrator (`auth/admin.ts`, from `ADMIN_EMAILS`). `routers/auth.ts` registers through an Invite, used up in the transaction that makes the account; `routers/invites.ts` is the administrator's. Prisma is initialised in `db.ts` with the `@prisma/adapter-pg` driver adapter. Every procedure input must be validated with Zod. One long-running process, so it can hold Server-Sent Events connections (ADR-0001).
- **Game engine** (`packages/game/src/`): pure TypeScript with no I/O, DOM or Node APIs, imported by both apps as `game`. Its `package.json` exports `src/index.ts` directly, so there's no build step; relative imports inside it use `.js` extensions, as the API's NodeNext resolution needs. So far it holds `ROUND_TYPES`, `SUPPORTED_ROUND_TYPES` (the ones that can be written yet, so the only ones offered; each of milestone 3's tickets adds its own), `SESSION_ROUND_TYPES` (the ones a session can play yet; Missing Vowels joins with #16, the Connecting Wall with #18), how each of those is played (`roundPlay.ts`: one `ROUND_PLAY` entry per session round type, a `RoundPlay` with its question's play state as it opens, what its own actions do, refusing any other, its steps for the main button, how long its timer runs and its part of the Public View, so the reducer, the Public View and the Snapshot name no round type; Connections' is `connectionsPlay.ts`; a new one adds its entry, its actions to `hostActions.ts`'s `PlayAction`, and its cases in both screens' switches), each round type's content (`roundContent.ts`: one `ROUND_CONTENT` entry per supported round type, with its draft and playable schemas, a new question's content and its title, which `parseDraft`, `isPlayable`, `emptyContent` and `questionTitle` dispatch through, so the `questions` router names no round type; every save passes the draft; passing the playable makes a question playable, which the UI shows as Ready; `questionContentInput` types a save's content for the client, which `parseDraft` then checks against its question's own round type; a new round type adds its entry, and its fields in the editor's exhaustive switch), the Connections schemas (`connections.ts`), the Connecting Wall schemas and rules (`wall.ts`: 4 groups, each with 4 text clues, a connection and its own explanation; a playable wall has no two clues that read the same, capitals and invisible differences in spaces and accents aside, and `matchingClue` finds the other one; a `WallTile` is a clue by its group and place, so `shuffledWall` lays out the 16, its randomness passed in, and `selectedGroup` says which group 4 tiles are, if any; #18's Snapshot and reducer are to use both), the Missing Vowels schemas and text rules (`missingVowels.ts`: `puzzleLetters` upper-cases, folds accents and takes out A, E, I, O, U, spaces and punctuation, keeping Y and digits; `proposePuzzle` spaces them in random groups of 1 to 5, its randomness passed in; `puzzleProblem` says why an edited puzzle's letters, spaces aside, aren't the phrase's in order; a playable question's every puzzle fits its answer), `DIFFICULTIES`, `makeCodename` (`codenames.ts`), which takes its randomness as an argument, `makeAudienceIdentifier` and `normalizeAudienceIdentifier` (`audienceIdentifier.ts`: a codename as a link, such as `frosty-toucan`, and an identifier as typed, capitals ignored and spaces read as hyphens), `publicView` (`publicView.ts`: what the audience may see, built field by field: where play is, the scoreboard, each team's name and score, and the timer once the host has started it, with the question's own part, narrowed by `roundType`, built by its round type: for Connections the revealed clues and the connection once out; never the explanation or a team's id), `questionTitle` (what a question's author recognises it by: a Connections question's connection, the connections a wall has so far, joined with " · ", a Missing Vowels category), `gameReadiness` (`games.ts`: Ready once a game has questions and every one is playable, else the incomplete ones by codename), the game settings schema with the Custom defaults (`settings.ts`), `sessionTeamsSchema` (`teams.ts`: a session's teams as the host sets them up, one cooperative or two competing, each named differently, which the team setup form and `sessions.start` both check), `takeSnapshot` (`snapshot.ts`: a game's playable questions in their rounds and order, the rounds chosen by `sessionRounds`, which leaves out incomplete ones, rounds left empty and round types sessions can't play yet; `snapshotSchema` checks a stored Snapshot as it's read, both through `ROUND_CONTENT`'s playable schemas), and the session reducer (`session.ts`): `HostAction`s (`hostActions.ts`) checked by `hostActionSchema`, `applyAction`, which throws `InvalidActionError` for an action that can't be taken now, `canTake`, and `reduce(snapshot, settings, teams, log)`. The log's entries are `{ action, at }`, `at` being when the server took the action, in ms; `applyAction` and `canTake` take `at` too, and it's the only time the reducer sees. Teams are known to it by id from `initialState(snapshot, teams)`, held in the state with their scores, never in the Snapshot. The state's `play` is the current question's own, a union keyed on its round type (Connections' clues and connection revealed, and its verdicts); the rest is the same whatever is played, and `currentQuestion` gives the question with its play, narrowed together. So far it reveals the next clue and the connection, hides the latest clue or the connection again, moves to the next question in the round, judges a team's answer (`JUDGE_ANSWER`: right scores 5, 3, 2 or 1 for 1 to 4 clues showing, unless the settings turn scoring off, wrong scores nothing; each team at most once a question, none once one is right, none before a clue is out, and never revealing the connection; the points stay if a clue is hidden afterwards), awards points by hand (`AWARD_POINTS`, always allowed), corrects a score by hand (`CORRECT_SCORE`, -100 to 100 but not 0, which can leave it below zero) and undoes the latest scoring decision, a judgement, award or correction, not already voided (`UNDO`, leaving reveals and navigation alone), and `nextAction` gives the step the presenter's main button takes; the explanation is never revealed; moving between rounds is #11, steals milestone 4. The question's timer (`timer.ts`: `{ durationMs, remainingMs, startedAt }`, and `timeLeft` at a given time) waits at its round type's full time, 40 seconds for Connections; the host starts it, pauses it, resets it to its full time or sets what's left (1 second to 10 minutes, running or not), and `TIME_UP`, refused before the countdown's end by the log's times, stops it at nothing. `timerShown` is whether the audience sees it, from its first start until the next question, which gets a fresh one. Judging leaves it alone, and undo never voids its actions. `reduce` carries out undo, replaying the log without what it voids, so `applyAction`, which has only the state, doesn't take one. A stored session (`storedSession.ts`: its Snapshot, settings, saved state and Action Log, as the API reads them) takes every action, undo included, through `takeAction`, so the API never names one; `readState` gives its state, and `storeState` adds the version it's saved with. Raise `STATE_VERSION` with any change to the shape of `SessionState`: a state saved at another version is replayed from its log, except one from before teams, whose log may hold actions since dropped, so it keeps what it has and gains the rest as a new session would; a part that moves must be carried over there, as Connections' play was. The state's `decisions` lists those still counting, which `canTake` and the presenter read and the Public View never holds. Steals mustn't let voiding a decision make a later logged action invalid (see `reduce`). It will hold the other round types' content and scoring rules, and the rest of the Public View (media). The reducer must stay deterministic: no clocks, randomness or I/O inside it (ADR-0002).
- **Database**: PostgreSQL through Prisma; schema in `prisma/schema.prisma`, so far `User`, `AuthSession`, `Invite`, `Question` (its `content` JSON checked by its round type's schemas in the engine, `playable` and `title` worked out on every save, `codename` unique), `Game`, `Round` and `RoundEntry` (a game's ordered rounds of ordered references to questions, saved whole and replaced on each save; a game's ruleset and settings default to Custom's, with no UI until milestone 4), and `GameSession` (with its `audienceIdentifier`, unique; among unfinished sessions once they finish, #11), `SessionTeam` (a session's teams by name and order, made as it starts, whose ids the reducer knows them by; their tracked players are milestone 8) and `SessionAction`, config in `prisma.config.ts`. Every question, game and session procedure is scoped to its owner, and another author's is `NOT_FOUND`, the administrator included; a game can only hold its author's own questions, each in a round of its type. A game's readiness is worked out when it's read, never stored, as its questions change in the bank. A game's rounds are always read through `atOneMoment` (`routers/atOneMoment.ts`, one `RepeatableRead` transaction): Prisma reads them and their entries in separate queries, and a save landing between them would make it look empty. `GameSession` holds a session's game, ruleset, settings (the game's, with the competition the host chose at the start), Snapshot and cached state, and `SessionAction` its Action Log (`routers/sessions.ts`). `act` takes an action in one transaction: incrementing the session's `lastSequence` first locks its row, so actions sent at once are checked one after another, then it reads the session with its whole Action Log, stamps the action with the time, has the engine's `takeAction` work out the new state, appends the action with that sequence and time (`createdAt`, so a replay counts timers the same) and saves the state with its version, and once that's committed publishes it and replies with it and its sequence. Every read passes the engine's `readState` the same parts (`storedSelect`), which brings a state saved at an older version up to date; a read never saves it, the next action does. Login sessions are `AuthSession`; never an unqualified `Session`.
- **Live sync**: the server holds each session's state (ADR-0001). `act` and `newAudienceIdentifier` publish each saved change to an in-memory relay (`sessionUpdates.ts`): an action's state, with its sequence so a screen drops an older one, or a new identifier, kept apart so a late action's update can't bring an old identifier back. Two tRPC subscriptions, async generators over Server-Sent Events, follow it: `sessions.updates`, the author's, sends the full state and identifier; `sessions.watch`, signed out, finds the session by its identifier as typed and sends only the engine's `publicView`, so hidden clues, answers and explanations never reach the audience's browser. Every update also carries `serverTime`, the server's clock as it's sent, which each screen counts timers down by. Each listens before reading the session, so nothing saved in between is missed. A new identifier ends watchers of the old one with `NOT_FOUND`. Subscriptions ping every 10 s, so proxies keep them open, and a client that hears nothing for 25 s reconnects (`routers/trpc.ts`). Both screens follow their session through `useLiveSession` (`hooks/useLiveSession.ts`): its subscription's latest update, the server's clock, and its connection status: `connecting` (every reconnection too), `connected`, or `closed` when none will come, as at a link naming no session, which the audience screen says. The presenter's `useHostedSession` adds the newest state and the host's actions: it starts from `sessions.get`, and as `get`, `act`'s reply and every state `updates` sends carry their sequence, it keeps one only if it's newer than the one it holds, so a late reply never brings back an older state. It holds that itself, never in the query cache, so `get` isn't cached once the page is left. Actions are taken one at a time, another ignored meanwhile, after any time's up being saved, and shown only once saved. Neither screen shows a dropped connection yet: that's #13.
- **Hosting**: the web app on Vercel at `connect.beaudavenport.com`, the API and Postgres on Railway at `api.connect.beaudavenport.com`. Being subdomains of one domain lets the host-only `SameSite=Lax` login cookie work across them. Both report crashes to Sentry, tagged with the commit deployed as their release, and Vercel's build uploads the web app's source maps, then deletes them (`apps/web/vite.config.ts`). The web app sends its reports to `/relay` on its own origin, which a rewrite in `vercel.json`, before the catch-all, forwards to `only-connect-web` alone, as blockers refuse Sentry's address (`errorReports.ts`). Anything needed at run time must be a dependency, not a dev dependency: Railway installs with `NODE_ENV=production`. See `docs/runbook.md`.
- **Both apps and the engine use ES modules** (`"type": "module"`). The API runs TypeScript directly with `tsx`.

## Testing Patterns

- **API tests** that touch the database use `createTestPrisma()` from `apps/api/src/test-helpers.ts`: each suite gets its own Postgres schema, migrated, and drops it in `cleanup()`. Docker Compose's Postgres must be running.
- **Procedures**: call them through `appRouter.createCaller` with a context naming `ctx.user` (or null) and a `createTestPrisma()` client, as `routers/auth.test.ts` does; its caller records the cookies set and cleared. The rate limiters are module state, so each test uses its own emails and addresses.
- **The app over HTTP**: build it with `createApp`, passing a recording logger and error reporter and a `createTestPrisma()` client (`recordingApp` in `app.test.ts`), and call it with supertest. A mutation needs a JSON content type, even with no input (`.type('json')`). `createApp` reads `CORS_ORIGIN` and `NODE_ENV` as it's built, so stub them with `vi.stubEnv` before calling it, and `vi.unstubAllEnvs()` after. Study Hall's `createApp` also takes a `router`, so a test can make a procedure fail; add it back when a test needs it.
- **Web tests** use Vitest and React Testing Library, with tRPC hooks mocked (`vi.mock('@/lib/trpc')`, as in `RegisterPage.test.tsx` and `components/routeGuards.test.tsx`).
- **Subscriptions**: call them through `createCaller` too, which returns an async iterable; `following` in `routers/sessions.test.ts` takes its updates one at a time. Pass the caller a `signal` aborted after each test, as a screen closing would. A protected subscription refuses when called; one that can't find its session refuses at its first update.
- **Playwright** (`e2e/`): the `setup` project signs the seed's dev user in once and stores it (`e2e/.auth/`, ignored), as signing in is rate limited; a presenter's context loads it, and an audience's is a fresh one, signed out; `page.clock.install` gives one a wrong clock, as the timer's journey does. `e2e/audience.spec.ts` reads what the audience receives over Server-Sent Events through the Chrome DevTools Protocol (`Network.eventSourceMessageReceived`), so it runs in Chromium only. The journeys run side by side, each saving and starting the seed's one game, so one that only sometimes fails may be a race in the API: read what it answered in the trace's network log before blaming slow pages.
- **Races** between requests: use `readWhileWriting` from `test-helpers.ts`, as `games.test.ts`'s "a game being saved" does, and see the test fail before the fix. Callers that each write and then read fall into step and miss the race.
- **Engine tests** sit beside the code in `packages/game/src`, with no mocks: it's pure. Pass randomness in as values to make it predictable (`drawing` in `codenames.test.ts`); API tests that need given codenames mock `makeCodename` with `vi.mock('game')`, as `questions.test.ts` does, not `Math.random`, which Prisma's ids also draw on.
- **Hooks with timers**: `renderHook` under `StrictMode`, as the app runs, with fake timers, as `useAutosave.test.ts` does, or `useHostedSession.test.ts` with tRPC mocked, whose replies and updates arrive in the order the test says.
- **CI** (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request: typecheck, lint with a Prettier check, the game, web and API tests, and the Playwright journeys, each a job of its own sharing `.github/actions/setup`, the API tests and the journeys with a Postgres service (the journeys migrate and seed it, and upload Playwright's report when they fail). A failed journey is retried once, so a flaky one can pass: a run started by hand with `diagnose` changes only the journeys' job, to 10 runs of each with no retries. Keep it free of secrets; the repository is public.

## TDD Workflow

This project is an exercise in test-driven development. Follow the red-green-refactor cycle:

1. **Write a failing test** for the behavior you're about to implement
2. **Implement the minimal code** to make the test pass
3. **Refactor** while keeping tests green

TDD is most valuable for: the session reducer and its rules, the Public View (what it must never contain), question content schemas, the Missing Vowels text rules, permission and ownership rules, and API procedure behavior. Be more pragmatic for static presentational components and trivial layout code. Playwright covers only journeys across two windows (presenter and audience) that unit tests can't.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `bdav/only-connect`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default triage labels unchanged (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

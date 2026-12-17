# Phase 1 plan

How only-connect's private release is built: the stack, the architecture, the data model and the product decisions the PRD left open. What the product must do is in `docs/prd.md`; this doc says how, and settles what the PRD marks open for Phase 1. It was written from a grilling session on 2026-12-05. Decisions that are hard to reverse are also recorded as ADRs in `docs/adr/`. Work and its status live in GitHub issues and the Implementation Order in `CLAUDE.md`, never here.

Terms are defined in `GLOSSARY.md`.

## 1. Scope

This plan covers Phase 1 only. Phase 2 and public release are parked (§15), with notes on what Phase 1 must leave room for. Phase 1 is built in vertical slices: each ticket adds one ability you can see, across the database, API and UI, starting with a walking skeleton that proves live audience sync first.

## 2. Stack and repo

Study Hall's stack and hosting, so its tooling, CI, auth code and habits carry over:

- **pnpm monorepo**, Node 22, ES modules throughout, ESLint, Prettier, Husky and lint-staged as in Study Hall.
- **`apps/web`**: Vite, React 19, TypeScript, React Router, TanStack Query, Tailwind and shadcn/ui. Path alias `@/*`.
- **`apps/api`**: Express 5, tRPC and Zod, run with `tsx`. Every procedure input is validated with Zod.
- **`packages/game`**: pure TypeScript, no I/O, imported by both apps. It holds the question content schemas (draft and playable), the session reducer, the rules and settings, the public view, the Missing Vowels text rules and the codename generator.
- **Database**: PostgreSQL through Prisma (`@prisma/adapter-pg`), Docker Compose locally.
- **Media**: S3-compatible storage (Cloudflare R2), `sharp` for images and `ffmpeg` for audio, on the API server.
- **Hosting**: the web app on Vercel, the API and Postgres on Railway. The API is one long-running Node process, so it can hold Server-Sent Events connections and relay updates in memory.
- **Errors**: Sentry on both sides, off in dev.
- **Tests**: Vitest (the reducer, the API with a Postgres schema per suite, the web app with React Testing Library) and a small Playwright suite for journeys across two windows (§13).
- **CI**: GitHub Actions on every push to `main` and every PR: typecheck, lint, unit, API and Playwright tests. The repo is public, so CI holds no secrets.
- **Seed**: an idempotent script that creates a dev user and one complete Classic game. It is also the Playwright suite's fixture.

## 3. Sessions: an action log and a pure reducer

ADR-0002. A Session is an append-only log of host actions, and the server's own, each with a sequence number and a timestamp. The session's state is `reduce(snapshot, settings, teams, log)`, using a pure reducer in `packages/game`, where the log holds each action with the time the server took it, the only time the reducer sees. The cached state carries a version number: one saved at an older version is replayed from the log as it's read (except one from before teams, which keeps what it has, as its log may hold actions since dropped), and saved at the current version by the next action.

- **Server**: takes each action, undo included, through one engine function, `takeAction`, passing it the session as stored with its whole log; then appends it to the log and caches the resulting state on the session row, in one transaction. An action is accepted only if it's valid in the current state.
- **Round types**: each is played through its own module, its entry in `ROUND_PLAY`: its question's play state, its own actions and what they do, its steps for the presenter's main button, its timer's length and its part of the Public View. The scores, scoring decisions, undo, navigation and timer are the session's, the same for all of them.
- **Presenter**: renders from the state the server returns. It never applies actions itself.
- **Preview**: runs the same reducer in memory in the browser. It never calls the server, so it never saves history or records exposure.
- **Undo**: an `undo` action voids the latest scoring decision that isn't already voided (a judgement, an award or a score correction). It names that decision by its action's sequence, and is refused if another is the latest by then, so a stale tab, or two undos sent at once, never void one the host didn't see. The reducer replays the log without voided actions. Undo can be repeated, reaches back to earlier questions, and leaves reveals and navigation alone, those a judgement made included, as judging a wall's connection reveals it: a voided decision keeps what it showed the room. Once the session is finished nothing more is taken, undo included. A correction is an action apart from an award, adding or taking away 1 to 100 points, so statistics can tell fixes from bonus points; a score may go below zero.
- **Statistics**: worked out from the log afterwards (clues revealed, time to answer, points). Their definitions can change without migrating data.
- **Testing**: the reducer is where TDD pays off most, with a test for each rule.

Actions include, for example: choose a question (by symbol or in order), reveal the next clue, hide the latest clue or the connection again, judge an answer for a team, open a steal, reveal the answer, award or correct points, undo, start, pause, reset or set the timer, toggle a wall tile, advance to the next Missing Vowels phrase, skip, go to a question, play, pause or seek audio, enlarge an image, set the sound source, pause after interruption, and finish. Hiding takes back a reveal, as after a misclick; once an answer has been judged, hiding a clue leaves the points it scored, which are fixed by the clues showing as it's judged. The state keeps every question's play, so going back to one shows what the room has already seen, revealing and hiding nothing; its timer starts afresh, but for Missing Vowels, whose clock carries on from one category to the next within a round and starts afresh only as play arrives at the round from another (§7.2); showing a puzzle starts it if it's stopped with time left, so it runs whenever a puzzle is on screen, and at 0:00 it stays stopped. It has no Start: until a puzzle has started it the presenter's Pause is disabled, and after that Resume carries on after a pause or a reset, or on coming back to a category with puzzles out, while Reset and Set stay as corrections. A category's puzzles only go forward, revealed or not, as the room has seen them; its current phrase can be hidden again. Leaving a question, by the next question, going to another or finishing, completes it, and skipping marks it skipped; one skipped, returned to and left counts as completed. Skipping is refused on the last question, with none to move on to. A finished session is completed when every question was reached, else ended early. None of this depends on scores or verdicts. Within a question, or a Missing Vowels puzzle, each team is judged at most once, and once one is right, no more; judging never reveals the connection or the phrase, and awarding points by hand is always allowed.

## 4. Live sync and the audience screen

ADR-0001.

- **The server holds the state.** Every host action is a tRPC mutation. The server applies it, saves it, and publishes the new state to the session's subscribers.
- **The presenter** subscribes to the full state over tRPC's SSE subscription link, behind authentication. Every state it gets, as an update, an action's reply or a first read, carries its sequence number, and it keeps only the newest, whatever order they arrive in.
- **The audience** subscribes over SSE without signing in, and receives only the **Public View**: `publicView(snapshot, state)` in `packages/game`, worked out on the server. It holds revealed clues and answers, the current round and question, selection symbols, scores, timers and the media now playing. Hidden clues, answers, explanations and upcoming questions never reach the audience's browser.
- **An audience window on the same laptop** uses the same subscription as another device. There is no separate same-browser channel.
- **Relay**: an in-memory event emitter in the API process. If the API ever runs more than one instance, Postgres `LISTEN/NOTIFY` replaces it without changing the client.
- **Connection loss**: an action counts only once the server confirms it. While the presenter is disconnected it shows a "Reconnecting, controls paused" banner and disables controls, keeping the session on screen. Nothing is queued offline. An action whose answer never comes may have been saved, so the presenter sends that one again, with the same key, until it's answered, and the server never applies a key twice. The audience keeps what it last showed, with a quiet "Reconnecting…", and reconnects automatically, which reloads the full Public View. Either is back only once an update says how the session is now. Only a refusal from the server itself, such as a link that names no session, ends either's connection; the presenter then pauses its controls and offers Reload. Offline hosting isn't supported.
- **Deploys**: every session, state and view the screens are sent carries the version of its shape. A page that hears a version other than its build's reads none of it: the audience screen reloads itself, and the presenter pauses its controls and offers Reload, at most once a minute, as the two hosts finish at different times.

### Audience Identifier

Each session has a memorable **Audience Identifier**, such as `disgruntled-flamingo`, made by the codename generator (§6.3). It's unique among all sessions, so a finished one's link keeps showing its final scoreboard (reusing them is parked, §15). The audience URL is `/watch/<identifier>`. It ignores capitals and treats spaces as hyphens, so "Disgruntled Flamingo" typed on a TV remote works. The presenter view shows it in large type with a QR code. The host can regenerate it, which cuts off old links. After the session finishes, the link shows the final scoreboard. Security here is light by choice: a guessed identifier shows only what the room can already see.

An author can have any number of unfinished sessions, each with its own identifier. Phase 2 can reuse the identifier as the one players type to join a live game.

### Timers and audio

ADR-0001. A timer is stored as `{ durationMs, remainingMs, startedAt | null }`. Each screen counts down locally from the server's timestamp; no per-second ticks are sent. Starting, pausing, resetting, setting and reaching zero are actions in the log. Every update to a screen carries the server's time, which the screen corrects its own clock by. The presenter sends "time's up" a quarter of a second after its own countdown ends, and the server refuses one before the countdown's end by the log's times. Setting changes the time left, not the full time a reset goes back to. The audience sees no timer until the host starts it; it then stays, paused or run out, until play moves on, as each visit to a question gets a fresh one. Judging an answer leaves it alone.

Audio playback works the same way: `{ clipId, playing, positionMs, startedAt }`, with play, pause, replay and seek as actions. Enlarging an image is an action holding `{ enlargedClueId }`.

### Reopening after an interruption

Opening the presenter for an unfinished session appends a "pause after interruption" action, the server's own, which pauses every running timer and any audio at the remaining time and position from the last save: the time logged with the action before it. With nothing running, nothing is appended. The host resumes when the room is ready, and the presenter says it was paused as the page reopened. A presenter refresh therefore also pauses play, as the PRD's recovery check expects; a dropped connection doesn't (#13).

### Sound source

Each session has a **Sound Source**: the audience screen (the default) or the presenter laptop. It covers clue audio and theme sounds (countdown, reveal, round intros). Only that device plays sound; the other shows the controls or the playback position. The host can switch it during play; the switch is an action in the log. Browsers don't play sound before the user interacts with the page, so the selected device shows a one-time "Click to enable sound" prompt. In single-screen mode both are one device and the switch is hidden.

## 5. Data model

Planned Prisma models; the schema in `prisma/schema.prisma` becomes the truth once built. "Session" alone is never a model name: game sessions are `GameSession`, login sessions `AuthSession`.

- **`User`**: email, password hash, `disabledAt`. The administrator is whoever's email is in `ADMIN_EMAILS`.
- **`AuthSession`**: a login session (cookie).
- **`Invite`**: a single-use registration link with a random token, who created it, who used it and when, and `revokedAt`.
- **`Question`**: owner, `roundType` (`CONNECTIONS`, `SEQUENCES`, `WALL`, `MISSING_VOWELS`), `codename` (unique across all authors, never changes), `title` (worked out from `content` on every save, never typed, §6.1), optional `difficulty`, `content` (JSON, §6.1), `playable` (worked out from `content` on every save, stored for filtering), `mediaKinds` (also worked out on save, for the media filter), `archivedAt`.
- **`Tag`** and **`QuestionTag`**: an author's own tags.
- **`MediaAsset`**: an uploaded original, private to its owner, under a random key.
- **`MediaRendition`**: a cropped image or trimmed clip made from an asset, under its own random key. Question content refers to renditions. A rendition never changes and is never deleted while a snapshot refers to it.
- **`Game`**: owner, name, `ruleset` (`CLASSIC` or `CUSTOM`), default `settings` (JSON), `archivedAt`.
- **`Round`**: game, position, `type` (one of the four round types, or `MIXED` in Custom games), optional display name.
- **`RoundEntry`**: round, position, and the question it refers to. Deleting a question leaves the entry with no question: a visible "removed question" slot (§7.4).
- **`GameSession`**: owner, the game it was started from (none for a casual list made in the bank, or once the game is deleted), the game's name as it started (so History keeps it after the game is deleted, §7.4), `audienceIdentifier`, `ruleset`, `settings`, `snapshot` (JSON, §5.1), cached `state` (JSON), `soundSource`, `status` (`UNFINISHED`, `COMPLETED` or `ENDED_EARLY`), `startedAt`, `finishedAt`. The status and `finishedAt` are saved from the state, with the action that finishes it.
- **`SessionAction`**: session, sequence number, type, payload (JSON), the presenter's key (unique in the session, null for the server's own), timestamp. Which actions an undo voids isn't stored: replaying the log works it out.
- **`SessionTeam`** and **`SessionParticipant`**: a session's teams by name and order, and the tracked players on each.
- **`PlayerProfile`**: a name, who created it, and `mergedIntoId` after a merge (§11).
- **`Exposure`**: player, question, session (none for a manual correction), when first seen, and whether it's automatic or a manual correction (§11).

### 5.1 Snapshots

ADR-0003. Starting a session copies into it the content, order and round structure of every question it includes, with each question's id. Later edits to a question or game never change a session. Exposure and history still link to the question by id. Media renditions are referenced, not copied, and are kept for as long as a snapshot refers to them.

### 5.2 Retention

Sessions, their logs and their exposure records are kept forever. Nothing is deleted automatically.

## 6. Authoring

### 6.1 Question content

`content` is JSON checked by two Zod schemas per round type in `packages/game`:

- A loose **draft** schema that every save passes, so autosave never fails because a question is incomplete.
- A strict **playable** schema that decides whether the question is ready. A question becomes ready as soon as it passes; there is no publishing step.

Explanations are optional everywhere. An explanation is a note for the host, such as why the answer is right: the presenter always shows it, and it's never revealed to the audience, though the PRD had it revealable. The question editor says so beside the field. A wall has one for each group, and none for the wall as a whole. Two wall clues are the same when nobody could tell them apart: capitals, surrounding spaces, the number or kind of spaces inside, characters with no width, and how accents are encoded make no difference. The minimum to be playable:

| Round type      | Playable when it has                                                         |
| --------------- | ---------------------------------------------------------------------------- |
| Connections     | 4 clues and a connection                                                     |
| Sequences       | 3 clues, a 4th item and a rule                                               |
| Connecting Wall | 4 groups of 4 clues, each group with a connection, and no two clues the same |
| Missing Vowels  | A category and at least 1 phrase                                             |

A clue in Connections or Sequences, and a Sequence's 4th item, is text, a picture or audio. Wall clues and Missing Vowels are text only in Phase 1. Where there's no explanation, the presenter shows "No explanation".

A Sequence's **rule** says what orders its clues, such as "Planets in order from the Sun". It's required, and revealed to the audience as a connection is; the explanation stays the host's note.

A question's **title** is what its author recognises it by, worked out from its content by the engine's `questionTitle` and stored on every save, never typed. The PRD had an optional private title instead.

| Round type      | Title                                                             |
| --------------- | ----------------------------------------------------------------- |
| Connections     | The connection                                                    |
| Sequences       | The rule                                                          |
| Connecting Wall | The four group connections joined, shortened where space is tight |
| Missing Vowels  | The category                                                      |

A title gives the answer away, so wherever it's listed it shows as dots until asked. A question with none yet says what's missing, such as "No connection yet". The codename stays the identifier that's safe to show anyone.

### 6.2 Autosave

Questions and games save the whole draft through one tRPC mutation, debounced about 800 ms after editing stops. A quiet indicator shows Saving, Saved or Failed. A failed save retries and stays visibly failed until one succeeds. If the same item is open in two tabs, the latest save wins; there's no locking or merging.

### 6.3 Codenames

Every question gets a codename when it's created: an adjective and an animal, such as "Competitive Squirrel". Codenames are unique across all authors (Phase 2 mixes authors' questions) and never change, even when the question is edited. They're shown wherever content would spoil: session setup, history, the admin area and pre-flight warnings. The same generator makes Audience Identifiers.

### 6.4 Missing Vowels text rules

- Upper-case the phrase and fold accents (É becomes E).
- Remove A, E, I, O and U, spaces and punctuation. Keep Y and digits.
- Propose spacing by splitting the remaining letters into random groups of 1 to 5. The author can regenerate the spacing or edit it by hand.
- An edited puzzle is valid when, with spaces removed, it has exactly the same letters in the same order.
- Latin script only in Phase 1.

### 6.5 Media

ADR-0004.

- Authors upload pictures and audio from their device. The original goes to R2 under a random key, private to its author, kept so a crop or trim can be redone.
- Saving a crop or trim makes a **rendition** on the server: `sharp` for images, `ffmpeg` for audio. Metadata such as EXIF is stripped and filenames are dropped.
- The audience only ever receives renditions, and only once the clue is revealed. The Public View includes a media URL for a revealed clue only. The URL is an API route that checks the rendition is revealed in that session's current state, then redirects to a short-lived signed R2 URL.
- The presenter and previews load renditions through an author-only route.
- Formats, size and duration limits, and exact cropping controls are decided in a design session at the start of milestone 6.

## 7. Games, rounds and rulesets

### 7.1 Game builder

A game is ordered rounds of ordered question references. Authors create a game from the Classic template or empty, and add, remove, duplicate, rename and reorder rounds and questions. Questions can be created in place (they join the bank) or picked from the bank. The same question can be in many games and rounds.

A **Mixed Round** accepts questions of any type in any order, in Custom games only. A Custom game with exactly one mixed round is a **Casual List**: the builder and presenter hide all mention of rounds. The engine plays each question by its own type, so a mixed round needs no gameplay of its own.

Selecting several questions in the bank and pressing **Play** starts a session on a casual list made on the spot, without saving a game. **Play** on a single question does the same with one question. Both use the Custom defaults and count in history and exposure like any session.

### 7.2 Classic rules

Classic follows the TV show's mechanics, though not its look. Every Classic setting is fixed.

- **Teams**: exactly 2, competing. The host picks which team starts.
- **Choosing questions**: in Connections and Sequences the audience screen shows 6 **Selection Symbols**. The team whose turn it is picks one and the host clicks it. Walls are picked the same way from 2 symbols.
- **Connections**: 6 questions of 4 clues, teams taking turns, a 40-second timer. A correct answer scores 5, 3, 2 or 1 for 1, 2, 3 or 4 clues showing. If the team is wrong or time runs out, the other team sees all the clues and can steal for 1 point.
- **Sequences**: 6 questions. Teams see up to 3 clues and name the 4th, scoring 5, 3 or 2 for 1, 2 or 3 clues showing. Steals as in Connections.
- **Connecting Wall**: 2 walls, one per team, each 16 clues with a 2:30 timer. Once 2 groups are solved the team has 3 lives. Each group found scores 1, and each connection named right scores 1, as the host judges it, which reveals it to the room. As on the show, the 2-point bonus is for the whole wall: every group found by the team (the 4th resolving itself counts) and every connection named right, for a maximum of 10. It's scored with the judgement that completes it, so undoing that judgement voids it too; a wall laid out by Show solution never earns it. The host adjudicates alternative valid groupings by hand.
- **Missing Vowels**: 4 categories of 4 phrases and a 2-minute round timer. Teams answer when they like and the host clicks the team that answered. A correct answer scores +1. A wrong one scores −1, and the other team can then steal for +1.
- **Buzzing and the clock**: in Phase 1 teams buzz by speaking up. The host records a buzz by pressing that team's **Buzz**, a "team answered" action, which phone buzzers will report the same way in Phase 2 (§15). In Connections and Sequences the 40-second clock starts by itself as the first clue is revealed; a buzz stops it and fixes the points at the clues showing, and the host then judges Right or Wrong. Judging without a recorded buzz counts as one. A steal isn't timed. The wall's 2:30 starts as the wall appears and stops when it's solved or the lives run out; its connections are asked afterwards, untimed. Missing Vowels' 2-minute clock runs for the whole round; the host clicks the team that answered, as above. The host can still start, pause, reset or set any clock by hand.
- **Skipping**: only by host override.
- **Ties**: one extra Missing Vowels phrase; the first team to answer it correctly wins, and a wrong answer loses.
- The host can correct any score by hand and undo any scoring decision.

To confirm when milestone 4 is broken into tickets: whether recording a buzz is its own step before judging (proposed: yes, so the clock stops as the team speaks, not as the host decides), whether a buzz pauses Missing Vowels' round clock (proposed: no, as on the show), where the tie-break phrase comes from (proposed: an optional tie-break slot in the Classic template's Missing Vowels round, and a declared draw if it's empty), and whether a Missing Vowels category with other than 4 phrases is a Classic validation warning (proposed: yes).

### 7.3 Custom settings

Custom starts at casual defaults and can be started without opening **Advanced**. A game stores default settings, the host can change them at session start, and the session keeps what was chosen.

| Setting                  | Options                                        | Default     |
| ------------------------ | ---------------------------------------------- | ----------- |
| Competition              | Cooperative (1 team) or competitive (2 teams)  | Cooperative |
| Scoring                  | On or off                                      | On          |
| Timers                   | Off, traditional, or seconds per round type    | Off         |
| Choosing questions       | In order, or Selection Symbols                 | In order    |
| Turn-taking              | Flexible (host awards any team) or alternating | Flexible    |
| Steals                   | On or off                                      | Off         |
| Wall mistakes            | Unlimited or 3 lives                           | Unlimited   |
| Missing Vowels penalties | On or off                                      | Off         |
| Skipping                 | Allowed, or by host override only              | Allowed     |

Traditional timers start and stop as Classic's do (§7.2), as do timers of a set number of seconds; with timers off, the host can still run a question's timer by hand, as since #10, and showing a Missing Vowels puzzle still starts its round's clock (#16). Recording a buzz works whatever the timer setting.

Each question type keeps its traditional points whatever the game's structure: Connections 5/3/2/1, Sequences 5/3/2, walls by groups, connections and bonus, Missing Vowels +1. A cooperative team builds up one total. Switching between cooperative and competitive only changes the number of teams, 1 or 2: there's no game of 3 or 4 teams. The host chooses at session start, naming the team or teams. Classic requires 2 teams and its required structure; cooperative play is Custom only.

### 7.4 Incomplete, archived, deleted and duplicated questions and games

Questions and games are put away the same way. Archiving is the everyday action: one click, no confirmation, and an undo notice, since it can be undone. Deleting is permanent, so it asks first.

- **Pre-flight**: starting a session from a game with incomplete or removed questions lists them by codename. The host can fix them or **start anyway**; those questions are left out of the snapshot. Classic warns about the shortfall but still allows the start.
- **Archiving a question**: hides it from the bank and from adding to games. It stays in the games that already use it, and its history is kept. Archiving can be undone.
- **Deleting a question**: needs confirmation, and says which games use it. Afterwards each of those games shows a "removed question" slot, which counts as incomplete. Sessions that already happened keep their snapshot. Cancelling changes nothing.
- **Archiving a game**: moves it from My Games to its Archived view, which restores it. History still links to it, and it can still be played again.
- **Deleting a game**: from the Archived view, with confirmation; a draft that was never played can also be deleted from My Games, as Create Game makes one straight away. Its sessions keep their snapshot and the game's name, so History still lists them; playing one again replays its snapshot.
- **Duplicating a game**: the copy refers to the same questions; nothing is forked.
- **Duplicating a question**: an independent copy with a new codename.
- **Converting a question** between Connections and Sequences (#36): in place, so it keeps its id, codename, difficulty and explanation, and its exposure and history follow it. Its parts move by place: the first three clues stay, Connections' 4th clue is the Sequence's 4th item, and the connection is the rule. The editor asks first, naming the games holding it. Each of those keeps it where it was, marked out of place, which counts as incomplete until it's removed and added to a round of its new type; saving the game keeps it there, but never puts a question newly in a round of another type. Sessions that already happened keep their snapshot. Only Connections and Sequences convert.

## 8. Hosting

- **Dual-screen** (preferred): the presenter view holds all clues, answers, explanations, upcoming questions, navigation, scoring, timers and media controls. The audience screen is a separate window or another device at `/watch/<identifier>`.
- **Single-screen**: the laptop shows the audience view with a compact control bar (reveal, next, scoring, timer, media). Answers and hidden clues show only while the host holds **Peek**, and hide on release. **Show answer** reveals to everyone, as a reveal does in dual-screen mode.
- **Gameplay control**: the engine handles clue-based points, timer expiry, wall grouping and rule-driven progression. The host judges spoken answers, including defensible alternatives, and can reveal, accept or reject, award, navigate, skip, pause, resume or reset timers, undo scoring decisions, correct scores and override progression.

## 9. Navigation

Home is **My Games**, with Create Game and Play actions, each game's draft or ready status and an Archived view, plus links to My Question Bank and Play History. The admin area is separate, at `/admin`. Each game's page lists its own sessions, unfinished and finished, with their teams and scores: an unfinished one can be resumed, a finished one opened for its final scores, and the game played again as a new session, its team setup filled in from the latest one's. History (milestone 8) lists every game's.

## 10. Access and the admin area

- Registration needs a single-use invite link made by the administrator. Every registered user can author and host.
- The administrator is whoever's email is in `ADMIN_EMAILS`.
- Libraries, searches and filters show only the signed-in user's own questions and games, the administrator's included.
- The admin area, at `/admin` only: list users and disable or re-enable them; create, list and revoke invite links; browse every author's questions and games read-only; rename and merge Player Profiles. No impersonation and no editing of other authors' content.
- A signed-out guest can open `/watch/<identifier>` and see only the Public View.

## 11. Players, exposure and history

ADR-0005.

- **Player Profiles** are names, one list shared by every author while `PLAYER_PROFILES_SHARED` is true (a constant in one place in the code). Each records who created it. Making the site public flips the flag so each author sees only the profiles they created.
- **Teams** at session setup are either just names or contain tracked players. Tracking never blocks starting a session.
- **Exposure**: a tracked player is exposed to a question the first time its content appears on the audience screen in a session they're part of: the first clue of a Connections or Sequences question, or a wall or Missing Vowels category opening. Skipped or unreached questions don't count; a session that ends early counts what was shown. Previews never count.
- **Manual corrections**: an author can mark one of their questions as seen or unseen by a player. Corrections are stored apart from automatic records, so they can be undone.
- **Filtering** by exposure only ever searches the author's own bank. Nobody learns which of other authors' questions a player has seen.
- **Merging** profiles, in the admin area, combines their exposure records.
- **Statistics** are worked out from the action log. What each one counts, and its denominator, is decided in a design session at the start of milestone 8.

## 12. Theme

Phase 1 ships one **original** theme as a code module, `themes/default`: colour tokens, fonts, the set of Selection Symbols (geometric shapes, not hieroglyphs), sound effects, animation settings, round display names, and the game's name and logo. Replacing the branding means editing or swapping that module; there's no upload UI. Game logic never reads theme files, so changing the theme can't invalidate questions or games. Using original assets from the start avoids redoing them before a public release.

The audience screen is built for a TV: large type, high-contrast tiles, animated reveals, countdowns, round intros, the scoreboard and optional sound effects. Nothing is shown by colour alone; solved wall groups also differ by position and label.

## 13. Testing

TDD as in Study Hall: a failing test first, the least code to pass, then refactor. It matters most for the reducer and rules, the Public View (what it must never contain), the content schemas, the Missing Vowels text rules, permissions and ownership, and the API procedures. Be pragmatic with presentational components.

Playwright covers only what unit tests can't: journeys across two browser contexts (presenter and audience), drawn from the PRD's acceptance walkthrough, including an interruption and recovery. It runs in CI against the seed.

## 14. Milestones

The Implementation Order in `CLAUDE.md` lists the tickets. Milestones 1–3 have tickets; each later milestone starts with a session with the maintainer that breaks it into tickets, using this doc.

1. **Walking skeleton**: the scaffold, CI and deploy, sign-in with invite links, a text-only Connections question, a game of ordered rounds (each of one type), a session with the action log, presenter and audience over SSE with the Audience Identifier.
2. **Engine core**: teams, scoring, undo, the timer, overrides, and pausing on reopen (the PRD's recovery check, minus the wall).
3. **The other rounds**: Sequences, then Missing Vowels (with its spacing tools), then the Connecting Wall. Each is a full slice from authoring through play.
4. **Game builder and rulesets**: the Classic template and its validation; renaming, duplicating and reordering rounds; mixed rounds and casual lists; the settings and their UI, with automatic timers; Selection Symbols, steals and ties; pre-flight; preview; duplicating games; and archiving, restoring and deleting games.
5. **Bank**: search, filters, tags, codenames throughout, archiving, deleting and duplicating questions.
6. **Media**: the design session on limits first, then images (crop) and audio (trim) through to audience playback, and the Sound Source.
7. **Hosting modes**: single-screen with Peek, and opening an audience window from the presenter.
8. **History and exposure**: the design session on statistics first, then Player Profiles, exposure, filters, history and statistics.
9. **Theme and admin**: the original theme, audience polish (animations, sounds, round intros) and the admin area.
10. **Acceptance**: the PRD's full walkthrough, by hand and in the Playwright suite.

Until milestone 4, the reducer reads its rule parameters from a settings object holding the Custom defaults (§7.3), with tests for each value, and the host starts timers by hand.

## 15. Parked

Not built in Phase 1. What Phase 1 must leave room for is noted.

- **Phase 2: collaborative contributions and live assembly.** Codenames, spoiler-safe metadata and the Audience Identifier already exist. Questions have exactly one owner; nothing in Phase 1 assumes the host owns every question in a session.
- **Phase 2: spoiler-free presenter.** The Public View is already worked out on the server; a spoiler-free presenter is another projection of the same state.
- **Phase 2: phone buzzers.** The SSE relay can carry buzzes, and the reducer takes "a team answered" as an action whoever reports it.
- **Public release: import, export and sharing**, anonymous use with local storage, and original licensed branding. Theme assets are already original.
- **Reusing Audience Identifiers** once a session finishes, if they ever run short. It needs a partial unique index over unfinished sessions, written by hand in a migration as Prisma has none, and `sessions.watch` to choose between an unfinished session and finished ones at the same link. Until then a finished session keeps its own.
- **Future: paid accounts and cloud storage.** No commitment.

## 16. The PRD's open decisions

Where each Phase 1 decision the PRD left open was settled.

| PRD area                        | Decision                                                                 | Where                                       |
| ------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------- |
| Classic rules                   | The TV show's mechanics                                                  | §7.2 (two details confirmed at milestone 4) |
| Custom rules                    | Nine settings with casual defaults; traditional points per question type | §7.3                                        |
| Explanations                    | Optional everywhere; the host's note, never shown to the audience        | §6.1                                        |
| Question titles                 | Worked out from content, never typed                                     | §6.1                                        |
| Media formats and limits        | Design session at milestone 6                                            | §6.5                                        |
| Drafts in a game                | Warn and leave them out                                                  | §7.4                                        |
| Deleting a referenced question  | A visible removed slot; sessions keep their snapshot                     | §7.4                                        |
| Duplicating games and questions | Games keep references; questions are independent copies; both in Phase 1 | §7.4                                        |
| Missing Vowels text             | Y and digits kept, accents folded, Latin only, groups of 1–5             | §6.4                                        |
| Exposure                        | First appearance on the audience screen; manual corrections              | §11                                         |
| Statistics                      | Worked out from the log; definitions in a design session at milestone 8  | §11                                         |
| Retention                       | Forever                                                                  | §5.2                                        |
| Simultaneous sessions           | Any number per author                                                    | §4                                          |
| Reconnection                    | Actions count when confirmed; no offline queue                           | §4                                          |
| Timer recovery                  | Always reopen paused at the last saved remaining time                    | §4                                          |
| Session links                   | Memorable identifier, unique among all sessions, regenerable             | §4                                          |
| Theme assets and permissions    | One code module, changed in code                                         | §12                                         |
| Audio across devices            | Sound Source switch                                                      | §4                                          |

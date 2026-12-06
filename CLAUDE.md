# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

only-connect, a quizmaster toolkit: authors write original Only Connect–style questions (Connections, Sequences, Connecting Wall, Missing Vowels), assemble them into games, and host them live from a presenter view while a signed-out audience screen on a TV follows along. A pnpm monorepo with a React frontend (`apps/web`), an Express/tRPC backend (`apps/api`) and a pure shared game engine (`packages/game`), using Prisma with PostgreSQL. The stack and habits follow Study Hall's. The project follows a TDD-oriented development approach.

What the product must do is in `docs/prd.md`. How Phase 1 is built, and how the PRD's open decisions were settled, is in `docs/architecture/plan.md`; decisions that are hard to reverse are in `docs/adr/`; terms are in `GLOSSARY.md`.

## Implementation Order

**Completed: 0/20 planned issues**

When picking the next ticket, work the first unchecked ticket in this list whose blockers are all closed. Check a ticket's box in the commit that closes it, and update the completed count above to match the boxes. The issue's state on GitHub is the truth: when a box disagrees with it, fix the box.

A line marked "stop and ask" is a design, triage or setup session with the maintainer, not implementation: stop there and ask them to run it. Its box is checked when the session is done, and the tickets it produces join the order right after it, or where the line says. The sections after the current one are tentative: each design or triage session's commit updates the order to match what it decided.

1. Walking skeleton (`plan.md` §14)
   - [ ] #1 Scaffold the monorepo, with CI running typecheck, lint and tests
   - [ ] #2 Deploy the skeleton: the web app to Vercel, the API and Postgres to Railway (prepare the config and wizard, then the maintainer runs it; stop and ask)
   - [ ] #3 Register with an invite link, and sign in and out
   - [ ] #4 Write a text-only Connections question, saved as you type
   - [ ] #5 Build a game from rounds of questions
   - [ ] #6 Start a session and reveal a question's clues from the presenter
   - [ ] #7 Watch a session on the audience screen at its memorable link
2. Engine core
   - [ ] #8 Score Connections answers for teams on both screens
   - [ ] #9 Undo a scoring decision and correct a score by hand
   - [ ] #10 Run a question timer the audience can see
   - [ ] #11 Move between questions and rounds, skip, finish, and play a game again
   - [ ] #12 Reopen an interrupted session paused where it stopped
   - [ ] #13 Keep the presenter and audience going through a dropped connection
3. The other rounds
   - [ ] #14 Write and play a Sequences question
   - [ ] #15 Write a Missing Vowels question with generated spacing
   - [ ] #16 Play a Missing Vowels category
   - [ ] #17 Write a Connecting Wall
   - [ ] #18 Play a Connecting Wall
4. Game builder and rulesets
   - [ ] Break milestone 4 into tickets, confirming `plan.md` §7.2's tie-break and Missing Vowels count details (with the maintainer; stop and ask)
   - Tentative: the Classic template and its validation; renaming, duplicating and reordering rounds; mixed rounds and casual lists; settings and automatic timers; Selection Symbols, steals and ties; Pre-flight; preview; duplicating games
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

**Waiting on design or triage**, outside the order until a session gives them a slot: none.

Work planned and deliberately not being built is listed under Parked in `docs/architecture/plan.md` §15.

New tickets join this list, unchecked, when they're created, unless labelled `needs-triage`, which wait under Waiting on design or triage until a session gives them a slot.

Commit subjects stay plain sentences, with no issue-number prefix. Link a commit to its ticket with a trailer in the body: `Closes #N` on the commit that finishes it, and `Refs #N` on every other commit for it, including fixes after it's closed and planning commits (one `Refs` per issue).

## How to pace work: one ticket, one commit, then stop

- **Work one ticket at a time.** Finish it, commit it, then stop and wait for my review. Don't start the next ticket until I say so, even when the next one in the Implementation Order is unblocked.
- **Don't batch.** Don't do several tickets in one go, and don't fan out to parallel agents that are only reviewed at the end. Every ticket gets its own review stop.
- **Commit, but never push** unless I ask. Pushing is my call after I've reviewed.
- **Keep `README.md` current in the same commit.** When a ticket changes the stack, apps or packages, how sessions, live sync or media work, hosting, test tooling, or the setup and commands, update the README in that ticket's commit. Rewrite each planned part of its Architecture as what's built, update Status when a milestone completes, and fill in "Running it locally" with #1. Keep it short for outsiders; details belong in `plan.md`, the ADRs and here.
- **When you stop**, tell me briefly what changed, what you checked (tests, typecheck, lint, a browser check) and anything I should look at or decide. Then end your turn.
- **Fixes from my review go in new commits on the same ticket** (`Refs #N`), and then you stop again.
- **Tickets only I can verify** (for example the deployed app, or the audience screen on a TV or another device): commit the work with `Refs #N`, not `Closes`, and stop for my check. Once I confirm, make a separate small commit that ticks the ticket's box in CLAUDE.md, updates the completed count, says what I checked, and carries `Closes #N` (subject like "Check off <ticket's title>").
- **"Stop and ask" lines** in the Implementation Order are sessions with me, not work for you. When you reach one, stop and ask me to run it.

## Commands

Not written yet: #1 adds them, mirroring Study Hall's.

## Architecture

Planned in `docs/architecture/plan.md`; #1 replaces this summary with what's built.

- **Frontend** (`apps/web`): Vite, React 19, TypeScript, React Router, TanStack Query, Tailwind and shadcn/ui.
- **Backend** (`apps/api`): Express 5, tRPC and Zod. Every procedure input is validated with Zod. One long-running process, so it can hold Server-Sent Events connections (ADR-0001).
- **Game engine** (`packages/game`): pure TypeScript with no I/O: question content schemas, the session reducer, rules and settings, the Public View, the Missing Vowels text rules and the codename generator. The reducer stays deterministic: no clocks, randomness or I/O inside it (ADR-0002).
- **Database**: PostgreSQL through Prisma, Docker Compose locally. Game sessions are `GameSession` and login sessions `AuthSession`; never an unqualified `Session`.
- **Live sync**: the server holds each session's state. The presenter subscribes to the full state; the signed-out audience only ever receives the Public View, worked out on the server, so hidden clues and answers never reach its browser (ADR-0001).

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

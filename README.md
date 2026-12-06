# only-connect

A quizmaster toolkit for writing and hosting Only Connect–inspired quiz games. A quizmaster writes original questions for the four traditional rounds (Connections, Sequences, the Connecting Wall and Missing Vowels), assembles them into reusable games, and hosts them live for friends. Teams answer aloud. The quizmaster runs play from a presenter view, while an audience screen on a TV or second monitor follows along without anyone signing in.

It's a private, invitation-only app for one group of friends, and isn't affiliated with the television show.

## Status

Planning is done and nothing is built yet. Work is tracked in [GitHub issues](https://github.com/bdav/only-connect/issues), and the order they're worked in is the Implementation Order in [`CLAUDE.md`](CLAUDE.md). The first milestone is a walking skeleton: sign in, write a Connections question, put it in a game, host it, and see reveals appear on a signed-out audience screen.

## Architecture

Planned, and updated here as it's built:

- **`apps/web`**: Vite, React 19, TypeScript, React Router, TanStack Query, Tailwind and shadcn/ui. The authoring screens, the presenter view and the audience screen.
- **`apps/api`**: Express 5, tRPC and Zod, with Prisma and PostgreSQL. A single long-running process, so it can hold live connections open.
- **`packages/game`**: a pure TypeScript game engine shared by both apps. It holds the question schemas, the rules, the session reducer and the audience's view of a session.
- **Live sync**: the server holds each session's state. The presenter and the audience both subscribe over Server-Sent Events, and the audience only ever receives what has been revealed, so hidden clues and answers never reach its browser.
- **Sessions**: each playthrough is an append-only log of the host's actions, replayed through the engine. That gives saving after every action, resuming after an interruption, undo, and statistics.
- **Media**: pictures and audio are cropped and trimmed on the server and stored in Cloudflare R2. The audience gets only the cropped or trimmed file, and only after its clue is revealed.
- **Hosting**: the web app on Vercel, and the API and Postgres on Railway.
- **Tests**: Vitest for the engine, API and web app, and Playwright for journeys that need the presenter and audience open at once.

## Running it locally

Not possible yet: the scaffold (#1) adds the setup and commands here.

## Docs

| Doc | What it holds |
| --- | --- |
| [`docs/prd.md`](docs/prd.md) | What the product must do: requirements, phases and acceptance criteria |
| [`docs/architecture/plan.md`](docs/architecture/plan.md) | How Phase 1 is built: stack, architecture, data model, rules, milestones and what's parked |
| [`docs/adr/`](docs/adr/) | Decisions that are hard to reverse, and why |
| [`GLOSSARY.md`](GLOSSARY.md) | The terms the code and docs use |
| [`CLAUDE.md`](CLAUDE.md) | How work is planned, paced and committed in this repo |

# Parallel work

How this repo runs tickets in parallel with the `parallel-work` skill.

- **Ceiling**: at most 3 implementation agents at once.
- **Integration branch**: `main`, merged into with `--no-ff`. A reviewed branch is never rebased.
- **Priority**: the Implementation Order in `CLAUDE.md`. Readiness comes from GitHub's native blocked-by links. "Stop and ask" lines and tickets only the maintainer can do are never delegated.
- **Commits**: implementer commits carry `Refs #N`. The merge commit, "Merge <the ticket's change>", names the reviewed tip and carries `Refs #N`. The check-off commit, "Check off <title>", ticks the ticket's box in the Implementation Order and carries `Closes #N`: right after the merge, or after the maintainer's check for tickets only they can verify, saying what they checked. Implementers never edit the Implementation Order.

## Worktree setup

`scripts/worktree-setup.sh` provisions each worktree: `setup` takes a free slot N from 1 to 9, writes `.env`, installs, generates the Prisma client and creates the worktree's database; `teardown` drops that database. Tiers:

1. **Every worktree**: what `setup` does. Enough for `pnpm typecheck`, `pnpm lint` and `pnpm test`.
2. **Dev servers and e2e**: `pnpm db:deploy && pnpm db:seed`, then `pnpm dev` or `pnpm e2e`, all on the worktree's own ports and database.

| Resource        | In a worktree                                                                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dependencies    | `pnpm install --frozen-lockfile`, hard-linked from pnpm's shared store                                                                                                                       |
| Prisma client   | `pnpm db:generate`, into the worktree's own `node_modules`                                                                                                                                   |
| `.env`          | Generated from `.env.example` plus the slot's overrides; never copied from the main checkout. No Sentry DSN, so nothing reports                                                              |
| Ports           | API `3002+10N` (`PORT`), web app `5174+10N` (`WEB_PORT`), with `VITE_API_URL` to match. Playwright reads them, so it never reuses another checkout's servers                                 |
| Database        | `onlyconnect_wt_<worktree>` in Docker Compose's Postgres. API tests make their own schemas inside it; migrations, the seed and servers use it. The main checkout's database is never touched |
| Docker          | The one `only-connect` Compose project; `docker compose up -d` from a worktree finds it                                                                                                      |
| Browser and e2e | Chromium from the machine's Playwright cache; the stored login (`e2e/.auth`) and the API's rate limits are the worktree's own                                                                |
| Artifacts       | `test-results`, `playwright-report` and `dist` stay in the worktree                                                                                                                          |

## Checks

- **Implementer, before reporting ready**: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm test`; and `pnpm e2e` (tier 2) when the ticket changes the presenter's or audience's journeys or asks for one.
- **After integration**, in the main checkout: the same. For e2e, reuse the maintainer's running `pnpm dev` if there is one and leave it running; after merging a migration, run `pnpm db:deploy` first.

## Integration notes

- **Migrations**: Prisma applies them in folder order. A branch's migration must sort after every migration already on `main`; if it doesn't, rename its folder to a fresh timestamp on the branch while bringing it up to date, and show the maintainer.
- **Docs**: each Architecture paragraph in `CLAUDE.md` and `README.md` is one long line, so tickets that both update one conflict there. Combine both edits, and show the combined text.

# Runbook

How only-connect runs in production, for whoever operates it months from now. Setting up the hosts is #2, done by running `scripts/setup-production.sh`, which walks through every dashboard and checks the result. Re-run it with a stage number to pick up part-way: `./scripts/setup-production.sh 11`.

## Architecture

| Part     | Host    | Address                         | Region                 |
| -------- | ------- | ------------------------------- | ---------------------- |
| Web app  | Vercel  | `connect.beaudavenport.com`     | Vercel's edge          |
| API      | Railway | `api.connect.beaudavenport.com` | The same as Postgres's |
| Postgres | Railway | Only the API uses it            | The same as the API's  |

The Railway project, `only-connect-prod`, holds two services, `api` and `Postgres`, and lives in Study Hall's Pro workspace, so it shares that workspace's plan, backups and its $20 hard limit on spending. If the two apps together reach $20 in a month, Railway stops both until the next. Check the workspace's Usage page before adding anything heavy, like media processing (milestone 6).

Keep the API and Postgres in the same Railway region. Every query is a round trip between them, and Study Hall measured about 65 ms a round trip across regions against about a millisecond within one. Moving a service with a volume, as Postgres has, migrates the volume, and the database is down until that's done. Check after a move that backups and point-in-time recovery are still on.

The two addresses are subdomains of one domain, so they count as the same site. That's what lets the login cookie (HttpOnly, `SameSite=Lax`, host-only, `Secure` in production, as Study Hall's) reach the API from the web app with no cookie domain and no `SameSite=None`, Safari on iOS included. Vercel's and Railway's own addresses are separate sites, so sign-in wouldn't work across them: use the custom domains.

The API is one long-running Node process, started with `tsx` as in dev, with no compile step. The presenter and audience screens hold Server-Sent Events connections open to it, and it relays a session's updates in memory, which rules out serverless (ADR-0001).

## Environment variables

Secrets live only in the hosts' settings, with 1Password as the maintainer's own record. Nothing secret goes in the repository, which is public, or in the web app's build, which anyone can read.

**API, on Railway**

| Variable                 | What it does                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | `${{Postgres.DATABASE_URL}}`, Railway's reference to its Postgres. Also needed to run `prisma generate`, which doesn't connect    |
| `NODE_ENV`               | `production`. Makes the seed refuse to run, turns off CORS's localhost default, and skips dev dependencies on install             |
| `PORT`                   | The port to listen on, set by Railway. 3002 when unset                                                                            |
| `HOST`                   | Leave unset: the API then listens on every interface, as Railway's proxy needs. Outside production, unset means `127.0.0.1`       |
| `CORS_ORIGIN`            | The web app's address, `https://connect.beaudavenport.com`, with no trailing slash. Unset in production, no site can call the API |
| `ADMIN_EMAILS`           | The administrator's email, comma-separated for more than one. Unset, nobody is, and nobody can make invites. Read per request     |
| `SENTRY_DSN`             | Where the API reports server errors, `only-connect-api`'s. Unset, it reports nothing                                              |
| `RAILPACK_NODE_VERSION`  | `22`, as CI runs. Railway's builder reads it first, ahead of `engines.node` in `package.json`, which Vercel reads                 |
| `RAILWAY_GIT_COMMIT_SHA` | Set by Railway: the commit deployed. The API's reports to Sentry name it as their release                                         |

**Web app, on Vercel**

| Variable                | What it does                                                                                                                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`          | The API's tRPC address, `https://api.connect.beaudavenport.com/trpc`, `/trpc` included. Read at build time, so changing it needs a rebuild                                                                                                                                                                      |
| `VITE_SENTRY_DSN`       | Where the web app reports crashes, `only-connect-web`'s. Unset, it reports nothing. Read at build time, and public by design: a DSN can only send reports                                                                                                                                                       |
| `SENTRY_AUTH_TOKEN`     | A Sentry organization token, for Production only, marked Sensitive. The build uploads its source maps to `only-connect-web` with it, so crashes show their source, then deletes them, so the site serves none. Unset, the build makes no source maps. Secret: never in the repository, or in a `VITE_` variable |
| `VERCEL_GIT_COMMIT_SHA` | Set by Vercel, while Automatically expose System Environment Variables is on, as it is by default: the commit built. The build gives it to the web app, whose reports name it as their release                                                                                                                  |

## How a deploy runs

A push to `main` goes through these, in order. If one fails, the ones after it don't run, and the running version stays up. Other branches don't deploy.

1. **CI** runs typecheck, lint and the three packages' tests (`.github/workflows/ci.yml`). The hosts deploy only once it passes. CI is five jobs, so Vercel, which waits on named checks, names all five: `typecheck`, `lint`, `game-tests`, `web-tests` and `api-tests`. Railway can't name them (below). A new CI job goes in Vercel's checks too, and in the wizard's `CI_JOBS`.
2. **Install:** `pnpm install --frozen-lockfile`. With `NODE_ENV=production` this skips dev dependencies, so anything needed at run time, `tsx` and `prisma` included, has to be a dependency. `prepare` is `husky || true` because Husky is a dev dependency, and `postinstall` does nothing off macOS.
3. **Build:** `pnpm prisma generate`. There's nothing else to build: the engine, `packages/game`, is TypeScript that `tsx` runs as it is.
4. **Migrate:** `pnpm db:deploy`, Railway's pre-deploy step, runs `prisma migrate deploy`. A failed migration stops the deploy.
5. **Start:** `pnpm start`. Railway's health check waits for `/health` to answer `{"ok":true}`.

The two hosts finish at different times, and a screen left open keeps running the web app it loaded. Both screens go through the API's restart by themselves, reconnecting once it's back. When a push changes the shape of what they're sent (`SCREENS_VERSION` in `packages/game/src/screensVersion.ts`), an older page notices instead of crashing: the audience screen reloads itself, and the presenter pauses its controls and offers Reload, at most once a minute each, as a reload gets the same page until Vercel finishes too. Nothing saved is lost. A session being hosted is interrupted for those few minutes, so a quiet time is still kinder.

The web app's build on Vercel is:

```sh
DATABASE_URL=postgresql://unused pnpm prisma generate && pnpm --filter web build
```

Its output is `apps/web/dist`. The web app imports the API's types, so its typecheck needs the Prisma client generated. Generating never connects, so the URL is a placeholder, and Vercel holds no database address. The app routes in the browser, so every path, such as an audience link, `/watch/<identifier>`, has to serve `index.html`, with a rewrite. Before it, another rewrite forwards `/relay` to Sentry, for the web app's crash reports ([Logs and error reports](#logs-and-error-reports)). All of this is in `vercel.json`, which also deploys `main` alone, as there are no previews (`git.deploymentEnabled`). It names the branch rather than using an Ignored Build Step on `VERCEL_ENV`: Study Hall found that skipped every push to `main`.

With `SENTRY_AUTH_TOKEN` set, Sentry's Vite plugin (`apps/web/vite.config.ts`) writes hidden source maps, which no script names, uploads them with the scripts to `only-connect-web`, then deletes them from `dist`. A failed upload only warns, as unreadable frames are no reason to stop a deploy.

Railway's commands, region and Wait for CI are its services' settings, in its dashboard, not in the repository: `railway.json` stopped being read on 2026-12-01, and Wait for CI has no key in any config. The wizard's stages 4 and 5 list them.

Wait for CI can't be told which checks to wait for: it waits for every GitHub Actions check suite on the commit, and skips the deploy if any fails. So CI is the only thing that may run Actions on `main`'s commits. Anything else that does, a scheduled workflow included, can stop a deploy whose code passed CI. This is why Dependabot's security updates are off and only its alerts are on: its update jobs run as Actions on `main`'s latest commit, and fail for any alert they can't fix, which blocks the deploy.

Applied migrations are never edited or deleted, and `migrate dev` never runs in production. The seed refuses to run there.

## Backups

Railway backs up the database itself, as the Pro plan allows. Both are in the Postgres service's Backups tab:

- **Volume backups**, on a schedule of daily, weekly and monthly, or by hand with New backup. They're incremental, billed as volume storage.
- **Point-in-time recovery**, which archives Postgres's write-ahead log, so the database can go back to a chosen moment, like just before a bad `UPDATE`.

They live in Railway, so they don't survive the project: deleting a volume deletes its backups. Restoring a volume backup goes back over the database in place, staged as a new volume until you Deploy Changes; Study Hall's runbook has the steps, tried there once.

## Registering and inviting

Registering needs an invite link, which only the administrator can make, at `/admin/invites`. Each link registers one person and is then used up; an unused one can be revoked there. Links don't expire.

The one way in without an invite is an email in `ADMIN_EMAILS`, at `/register`, while no account has that email. That's how production's first administrator registers: set `ADMIN_EMAILS` on Railway, then register straight away, before anyone who knows the email could. Once the account exists, nobody else can register with it.

A login session lasts 7 days, in an HttpOnly cookie. Signing out ends that one alone, not those on other devices. Changing `ADMIN_EMAILS` takes effect on the next request; in dev, `.env` is read only when the API starts, so restart it.

## Limits

| What        | Limit                                             | Past it                                    |
| ----------- | ------------------------------------------------- | ------------------------------------------ |
| Signing in  | 10 per email and 30 per address, every 15 minutes | Told to wait, even with the right password |
| Registering | 10 per address, every 15 minutes                  | Told to wait                               |

Study Hall's limits, counted in memory in the one API process, so restarting it clears them all: that's also the fix if someone is locked out and can't wait. The address is `X-Real-IP` in production, which Railway documents as the client's remote IP, never `X-Forwarded-For`, which a client can write to. Study Hall's runbook has a check that Railway replaces a forged `X-Real-IP`.

## Logs and error reports

The API writes JSON lines to stdout, which Railway keeps. In dev they appear in the terminal running it.

- **Every request** logs one line once it's over: `method`, `route`, `userId` when someone is signed in, `status` and `durationMs`.
- **A server error** logs a second line, `"level":"error"`, with the tRPC `procedure`, its `code` and the `errorName`.

Logs never hold a body, a cookie, a token or a query string. `route` is the path alone, as a query string can hold a procedure's input. An error's message stays out too, as it can quote what caused it.

Every server error is also reported to Sentry's `only-connect-api`, with its message and stack, the procedure and the code. Nothing about the request goes with it: the integrations that would attach one are off. The web app reports uncaught errors and React render errors to `only-connect-web`, with the page's URL, and nothing else: no breadcrumbs, console messages or session pings. Both send nothing while their DSN is unset, so dev and tests never report.

The web app sends its reports to `/relay` on its own origin, not to Sentry, as ad and tracker blockers refuse Sentry's address (`ERR_BLOCKED_BY_CLIENT`), and would drop the crashes of anyone running one. A rewrite in `vercel.json` forwards `/relay` to `only-connect-web`'s envelope endpoint, so there's no code to run, and it keeps working while the API is down. It's no open relay: it reaches that one project, which anyone can send to with its public DSN, and Sentry refuses a report naming another project there. The path has no "sentry" in it, as filter lists match the word, and the reports go without cookies, so none the site sets one day reaches Sentry. Vercel passes the visitor's IP address on, so Sentry records it with each report, as it did before reports went through `/relay`, and counts the users a crash affects by it. Its Security & Privacy setting Prevent Storing of IP Addresses would stop that, but it's left off, so those counts stay. Moving to another Sentry project means editing the rewrite.

Every report names its release, the commit deployed: `RAILWAY_GIT_COMMIT_SHA` for the API, `VERCEL_GIT_COMMIT_SHA` for the web app. The web app's frames show its source, as each build uploads its source maps (above). To check both on the live site, or after replacing the token, re-run the wizard's stage 13: `./scripts/setup-production.sh 13`. To replace the token, make a new one in Sentry's Organization Tokens, put it on Vercel, redeploy, then revoke the old one.

A crash outside a request, such as one in the process itself, isn't reported: it shows in Railway's logs as the API restarts.

## Dependency alerts

Dependabot's alerts are on and its security updates off, as [How a deploy runs](#how-a-deploy-runs) says. Clear an alert by hand:

1. `pnpm update -r`, which updates every dependency within its range, then `pnpm audit` to see what's left.
2. For what's left, take a newer version of the direct dependency that pulls it in, a major one at a time.
3. Only then a pnpm override in `package.json`, listed here with why it's there and when it can go. There are none now.
4. An alert for code production never runs, like lint's, can be dismissed in GitHub instead, saying so.

Typecheck, lint, every package's tests and the web build must pass before it goes to `main`.

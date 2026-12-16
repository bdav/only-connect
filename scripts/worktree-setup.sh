#!/bin/bash
# Provisions a worktree for a ticket built in parallel
# (docs/agents/parallel-work.md). The worktree hook runs it from the
# worktree's root; run it by hand after a plain `git worktree add`.
#
#   scripts/worktree-setup.sh setup     install, .env, Prisma client, database
#   scripts/worktree-setup.sh teardown  drop the worktree's database
#
# Idempotent. Each worktree takes a free slot N from 1 to 9: the API on
# 3002+10N, the web app on 5174+10N, and its own database in Docker
# Compose's Postgres, so its migrations, seed and servers never touch the
# main checkout's. Dev servers and e2e need `pnpm db:deploy && pnpm db:seed`
# first; tests need only the empty database this makes.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() {
  echo "worktree-setup: $*" >&2
  exit 1
}

# Never the main checkout, whose .env is the developer's own
[ "$(git rev-parse --git-dir)" != "$(git rev-parse --git-common-dir)" ] ||
  fail "this is the main checkout; run it in a linked worktree"

name=$(basename "$PWD")
database="onlyconnect_wt_$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]' |
  sed -E 's/[^a-z0-9]+/_/g')"

# Runs SQL against .env.example's database, the one Docker Compose makes
sql() {
  local admin_url
  admin_url=$(sed -n 's/^DATABASE_URL=//p' .env.example)
  ADMIN_URL="$admin_url" SQL="$1" node --input-type=module -e '
    import pg from "pg";
    const client = new pg.Client({ connectionString: process.env.ADMIN_URL });
    await client.connect();
    try {
      const { rows } = await client.query(process.env.SQL);
      if (rows.length) console.log(JSON.stringify(rows));
    } finally {
      await client.end();
    }'
}

postgres_up() {
  sql 'SELECT 1' >/dev/null 2>&1
}

free_slot() {
  local n api web
  for n in 1 2 3 4 5 6 7 8 9; do
    api=$((3002 + 10 * n))
    web=$((5174 + 10 * n))
    if grep -qx "WORKTREE_SLOT=$n" ../*/.env 2>/dev/null; then continue; fi
    if lsof -nP -iTCP:"$api" -iTCP:"$web" -sTCP:LISTEN >/dev/null 2>&1; then
      continue
    fi
    echo "$n"
    return
  done
  fail "no free slot: every one from 1 to 9 is taken"
}

write_env() {
  local slot=$1 url
  url=$(sed -n 's/^DATABASE_URL=//p' .env.example | sed -E "s#/[^/]+\$#/$database#")
  {
    echo "# Written by scripts/worktree-setup.sh for this worktree, slot $slot"
    grep -v '^DATABASE_URL=' .env.example
    echo
    echo "WORKTREE_SLOT=$slot"
    echo "DATABASE_URL=$url"
    echo "PORT=$((3002 + 10 * slot))"
    echo "WEB_PORT=$((5174 + 10 * slot))"
    echo "VITE_API_URL=http://localhost:$((3002 + 10 * slot))/trpc"
  } >.env
}

setup() {
  command -v pnpm >/dev/null || fail "pnpm isn't on PATH"

  local slot
  slot=$(sed -n 's/^WORKTREE_SLOT=//p' .env 2>/dev/null || true)
  [ -n "$slot" ] || slot=$(free_slot)
  write_env "$slot"
  echo "Slot $slot: API on $((3002 + 10 * slot)), web app on $((5174 + 10 * slot)), database $database"

  pnpm install --frozen-lockfile
  pnpm db:generate

  if ! postgres_up; then
    docker compose up -d
    for _ in $(seq 30); do
      postgres_up && break
      sleep 1
    done
    postgres_up || fail "Postgres didn't come up"
  fi
  if ! sql "SELECT 1 FROM pg_database WHERE datname = '$database'" | grep -q .; then
    sql "CREATE DATABASE \"$database\""
    echo "Created database $database"
  fi
}

teardown() {
  if postgres_up; then
    sql "DROP DATABASE IF EXISTS \"$database\" WITH (FORCE)"
    echo "Dropped database $database"
  else
    fail "Postgres isn't running, so $database wasn't dropped"
  fi
}

case "${1:-}" in
setup) setup ;;
teardown) teardown ;;
*) fail "usage: scripts/worktree-setup.sh setup|teardown" ;;
esac

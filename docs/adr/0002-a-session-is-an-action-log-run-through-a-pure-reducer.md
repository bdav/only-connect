---
status: accepted
---

# A session is an action log run through a pure reducer

The PRD asks for saving after every meaningful action, resuming exactly where play stopped, undoing scoring decisions, overriding progression, and statistics such as clues revealed and time to answer. So a session is an append-only Action Log of host actions, each with a sequence number and timestamp, and its state is a pure reducer in `packages/game` applied to the session's Snapshot, teams, settings and log. The server applies each action, appends it and caches the resulting state in one transaction. Preview runs the same reducer in the browser without saving anything.

## Considered Options

- **A mutable state blob, with separate history tables for statistics**: rejected, because undo would need its own bookkeeping, statistics would have to be decided up front, and preview would need a second implementation of the rules.
- **Undo as a stack of previous states**: rejected, because voiding an action and replaying gives the same result, and keeps the log as the one record of what happened.

## Consequences

- Undo is an action that voids the latest scoring decision not already voided, naming it by its action's sequence so one sent from a stale screen is refused; the reducer replays the log without voided actions.
- Statistics are worked out from the log, so their definitions (still to be designed) can change without migrating data.
- Every rule is a reducer test, which is where TDD pays off most.
- The reducer must stay pure and deterministic: no clocks, randomness or I/O inside it. Times come from action timestamps, and the wall's shuffle is decided when the Snapshot is taken.

## Note (#12)

The log holds more than the host's actions: a timer running out, which the presenter reports, and actions the server takes itself, never the host, so far pausing a running timer as the presenter reopens after an interruption. It takes effect as of the action logged before it, so a replay gives the same. The decision itself is unchanged: the log is still the one record, run through the same reducer.

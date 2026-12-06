---
status: accepted
---

# Sessions snapshot their questions

Editing a question must update every game that uses it, while sessions already played keep the question as it was played. So starting a session copies the content, order and rounds of every included question into the session's Snapshot, along with each question's id. Games refer to live questions; sessions never do. Exposure and history link back to the question by id.

## Considered Options

- **Version every question and point sessions at a version**, as Study Hall versions cards: rejected, because nothing here needs to compare or restore versions, and a copy per session is simpler to read, test and keep consistent.
- **Copy-on-write when a played question is edited**: rejected, because it makes editing depend on play history.

## Consequences

- Later edits, archiving or deletion of a question never change a session.
- Media renditions are referenced, not copied, so a rendition is never changed or deleted while a Snapshot refers to it.
- Questions left out at Pre-flight, or removed from the game, are simply not in the Snapshot.

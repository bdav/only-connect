# only-connect

A quizmaster toolkit for writing original Only Connect–style questions, assembling them into games, and hosting them live for friends, with a presenter view and a synchronised audience screen.

## People

**Author**:
A registered user who owns questions and games and hosts sessions. Every registered user is an author.
_Avoid_: Creator, owner (except of a specific item)

**Host**:
The author running a session from the presenter view: revealing clues, judging spoken answers and awarding points.
_Avoid_: Quizmaster in code (fine in product copy), admin

**Administrator**:
The author whose email is in `ADMIN_EMAILS`. Manages users, invites and Player Profiles, and can browse all content, only in the admin area.
_Avoid_: Superuser, owner

**Guest**:
Anyone watching the audience screen without signing in.
_Avoid_: Viewer, spectator, anonymous user

**Player Profile**:
A name for someone who plays, used to track Exposure across sessions. Not an account. While `PLAYER_PROFILES_SHARED` is true, one list is shared by every author.
_Avoid_: Player account, participant (a Player Profile on a team in one session is a participant)

**Team**:
One or more players sharing a score in a session. A team can be just a name, with no tracked players.
_Avoid_: Side, group (a Group is part of a wall)

## Access

**Invite**:
A single-use link, `/register/<token>`, that the administrator makes so one person can register. Registering uses it up; an unused one can be revoked.
_Avoid_: Invitation code, signup link

## Content

**Question**:
A reusable item owned by one author, of one round type, which only converting it between Connections and Sequences changes. A Missing Vowels question is one category and its phrases; a Connecting Wall question is one wall.
_Avoid_: Puzzle, item, card

**Codename**:
A question's permanent, random, human-readable name, such as "Competitive Squirrel", unique across all authors and unrelated to its content. Used wherever content would spoil.
_Avoid_: ID, slug, nickname

**Title**:
What a question's author recognises it by, worked out from its content and never typed: a connection, a Sequence's rule, a wall's connections or a Missing Vowels category. It gives the answer away, so lists hide it until asked.
_Avoid_: Name, label

**Question Bank**:
All of an author's questions, whether or not they're in a game.
_Avoid_: Library (that's the home screen), collection

**Draft**:
A question that doesn't yet pass its round type's playable schema. Drafts save like any question but can't be played.
_Avoid_: Incomplete (fine in UI copy), unpublished

**Playable**:
A question that passes its round type's playable schema. It becomes playable as soon as it does; there's no publishing step.
_Avoid_: Published, ready (fine in UI copy), complete

**Clue**:
One shown element of a question: a Connections or Sequences clue, a Sequence's 4th item, or a wall tile. Text, a picture or audio.
_Avoid_: Hint, tile (except on the wall)

**Connection**:
What links a Connections question's clues, or a wall group's clues. The answer a team gives aloud.
_Avoid_: Answer (too broad), link

**Explanation**:
An optional note on a question, or on each group of a wall, for the host, such as why the answer is right. The presenter shows it; the audience never sees it.
_Avoid_: Rationale, notes

**Rule**:
What orders a Sequence's clues, such as "Planets in order from the Sun". Required, and revealed to the audience as a connection is.
_Avoid_: Rationale (that's the explanation)

**Answer** (of a Sequence):
A Sequence's 4th item and rule, which the host reveals together, as one step (`REVEAL_ANSWER`, "Reveal answer"). Not a team's answer, which is spoken and judged.

**Group**:
Four wall clues that share a connection. A wall has four.
_Avoid_: Set, category

**Phrase**:
One answer in a Missing Vowels question, shown to the audience as a Puzzle.
_Avoid_: Clue, answer

**Puzzle**:
A Missing Vowels phrase with its vowels and spaces removed and new spacing added.
_Avoid_: Prompt, clue

**Rendition**:
A cropped picture or trimmed audio clip made from an uploaded original. The audience only ever receives renditions.
_Avoid_: Version, derivative, file

## Games

**Authored Game**:
A reusable arrangement of rounds and questions with default settings. Not a playthrough.
_Avoid_: Quiz, playlist, session

**Round**:
An ordered list of questions in a game, of one round type or mixed, with an optional display name.
_Avoid_: Section, stage

**Out of place**:
A question in a round of another type than its own, as one converted since it was added to a game is. The game keeps it there, but isn't Ready until it's removed, and sessions leave it out.
_Avoid_: Misplaced, mismatched

**Mixed Round**:
A round accepting questions of any type, in Custom games only.
_Avoid_: Free round, any round

**Casual List**:
A Custom game with exactly one Mixed Round, shown without any mention of rounds. Also what selecting questions in the bank and pressing Play makes.
_Avoid_: Playlist, quick game

**Ruleset**:
Classic (the TV show's fixed mechanics) or Custom (casual defaults with adjustable settings).
_Avoid_: Mode, game type

**Competition**:
Whether a session is cooperative (one team) or competitive (two teams). The host chooses as the session starts. Classic is always competitive.
_Avoid_: Mode

**Selection Symbol**:
A shape on the audience screen that teams choose to pick the next question.
_Avoid_: Hieroglyph (the show's), icon

## Play

**Session**:
One playthrough, with its own teams, settings, Snapshot, Action Log and result. The model is `GameSession`; login sessions are `AuthSession`, and code never uses an unqualified `Session`.
_Avoid_: Game (that's the Authored Game), match, playthrough (fine in prose)

**Finished**:
A session in which nothing more can be done: completed, when every question was reached, or ended early. Until then it's unfinished.
_Avoid_: Closed, over (fine in UI copy), abandoned

**Skipped**:
A question play left by skipping it. Left any other way, or returned to and left again, it's completed.
_Avoid_: Passed, unplayed (one never reached is "not reached")

**Snapshot**:
The copy of every included question's content, order and rounds that a session takes when it starts. Later edits never change it.
_Avoid_: Version, copy

**Action Log**:
A session's append-only list of host actions, of timers running out, which the presenter reports, and of the server's own: pausing a running timer as the presenter reopens after an interruption. Its state is the reducer applied to the Snapshot and the log.
_Avoid_: Event log, history (that's Play History)

**Scoring Decision**:
A host action that sets points: a judgement (right or wrong), an award, or a correction. The only kind of action undo voids, the latest first. Points that follow from play itself, such as a wall's for each group found, aren't scoring decisions, and undo never touches them. A wall's bonus is part of the judgement that completes it, so undo voids it with that. Undo never takes back what a judgement showed the room, as judging a wall's connection reveals it.
_Avoid_: Score change, verdict (that's a judgement on the current question)

**Correction**:
A score put right by hand: points added to a team's score or taken away. Not an award, which gives bonus points.
_Avoid_: Adjustment, override, penalty

**Timer**:
The current question's countdown, which the host starts, pauses, resets or sets by hand; a Missing Vowels round's has no Start: it starts as a puzzle is shown and runs for the whole round, carrying on from one category to the next; nor has a wall's 2:30, which starts as the wall is shown, and stops as it's solved or its lives run out. The audience sees it once it's started. Running out, "time's up", is in the Action Log but isn't the host's decision, and undo never touches it.
_Avoid_: Clock (that's a device's), countdown (fine in prose)

**Public View**:
The part of a session's state the audience may see, worked out on the server. Hidden clues, answers, explanations and upcoming questions are never in it.
_Avoid_: Audience state, public state

**Audience Identifier**:
A session's memorable name, such as `disgruntled-flamingo`, used in its audience link `/watch/<identifier>`.
_Avoid_: Room code, join code, token

**Pre-flight**:
The check when starting a session from a game that lists incomplete or removed questions by codename, before the host fixes them or starts anyway.
_Avoid_: Validation (that's per question)

**Peek**:
Holding a button in single-screen mode to see answers and hidden clues, which hide again on release.
_Avoid_: Spoiler mode

**Sound Source**:
Which device plays a session's sound: the audience screen or the presenter laptop.
_Avoid_: Audio output, speaker

**Preview**:
Playing a question, round or game in the browser without saving anything or recording Exposure.
_Avoid_: Test play, dry run

## History

**Exposure**:
A record that a tracked player saw a question: the first time its content appeared on the audience screen in a session they were in, or a manual correction.
_Avoid_: Seen, used, spent, played

**Play History**:
An author's list of their unfinished and finished sessions and their results.
_Avoid_: Log, past games

**Theme**:
The replaceable presentation: colours, fonts, Selection Symbols, sounds, animations, round display names, and the game's name and logo. One code module in Phase 1.
_Avoid_: Skin, branding (fine in prose)

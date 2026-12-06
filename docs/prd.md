# Product Requirements Document: Only Connect–Inspired Quiz Game

**Status:** Functional requirements for implementation planning  
**Primary release:** Private, invitation-only application  
**Scope:** Product behavior, not technical architecture

## 1. Product vision

Enable a quizmaster to write original questions, assemble a reusable quiz, and host an entertaining in-person game for friends. Players discuss clues and answer aloud while the quizmaster controls the presentation, adjudicates answers, and manages scores. A television or projector is the preferred audience display, but a single laptop must also work.

The primary experience is a traditional quizmaster presenting a complete game they authored. Collaboration is an optional secondary experience, not a prerequisite for using the product. The application should also support casual puzzles, cooperative play and competitive play. It should feel like a modern game show rather than a recreation of a specific television production's branding.

### Product principles

- Human authors supply the intellectual content; the application assists with formatting, validation, shuffling and presentation. No AI authoring.
- Keep hosting simple: players need neither accounts nor phones for ordinary gameplay.
- Keep authored material private and avoid spoilers, including for the administrator.
- Reuse questions and games without destroying prior play history.
- Automate game mechanics while retaining quizmaster authority.
- Preserve a path to public release without building public infrastructure prematurely.

## 2. Release scope and decision status

| Milestone | Scope |
|---|---|
| Phase 1 — Private release | Invitation-only authentication; private question banks and authored games; four round types; picture and audio clues; flexible game builder; Classic and Custom rulesets; cooperative and competitive play; individual puzzle play; dual- and single-screen hosting; scoring, timers and overrides; autosave; session recovery and history; optional player exposure tracking; replaceable branding and assets. |
| Phase 2 — Expanded live play | Collaborative question contributions and live assembly; spoiler-free presenter mode; optional electronic phone buzzers. |
| Public release preparation | Import/export and portable sharing; anonymous authoring and play with local storage rather than server-hosted anonymous games; original or appropriately licensed public branding/assets. |
| Future consideration | Paid accounts or subscriptions offering cloud storage. No commitment to build. |
| Out of scope | AI-assisted authoring; social feeds, public profiles, following, messaging, comments, ratings, nested question folders, theme marketplace, general-purpose player-device gameplay controls, remote multiplayer as an initial release goal. |

Unless marked **proposed** or **open**, requirements below describe agreed product behavior. Proposed defaults are starting points, not finalized rules. Phase 2 requirements must be preserved for future implementation but need not be implemented in Phase 1. Do not select a framework, database, transport, hosting service or architecture solely on the basis of this PRD.

## 3. Product concepts and relationships

- **Author:** authenticated user who owns questions and games and may host sessions.
- **Question:** reusable, independently editable item owned by exactly one author. A Missing Vowels question represents one category and its collection of phrases; a Connecting Wall question represents one wall.
- **Question bank:** the author's private collection, including standalone and game-associated questions.
- **Authored game:** reusable arrangement of ordered rounds and questions, with game settings. It is not a playthrough.
- **Round:** ordered collection of questions of a particular round type, optionally given a custom display name.
- **Session:** one playthrough, with its own participants, rules, scores, progress, question content/version and results.
- **Player profile:** optional lightweight, reusable identity for tracking exposure across sessions; not an account requirement.
- **Team:** one or more players sharing a score during a session. Individual player tracking is optional even in team play.

Questions and authored games have a many-to-many relationship. Adding a question to a game does not remove it from the bank; removing it from a game does not delete it. Editing a question updates authored games referencing it for future sessions. Sessions retain their original question content and results, unaffected by later edits. Playing a question never consumes or globally marks it spent. Deletion of a referenced question requires confirmation; the exact post-confirmation reference policy is open.

## 4. Access, privacy and roles

### Phase 1

- Registration is invitation-only. The administrator controls who may register.
- Every registered user has equal authoring and hosting capabilities. Normal libraries, searches and filters show only the user's own authored questions and games.
- The administrator can manage users and inspect all authored content through a separate administration area. The administrator's ordinary library still shows only their own content, protecting them from spoilers.
- A signed-out guest can open an active session's audience link without an account. Audience access does not grant authoring, administration, scoring or reveal permissions.
- Unrevealed clues, answers and future questions must not be accessible through audience or player views before the appropriate reveal, not merely hidden visually.

### Phase 2 roles

A session can include a presenter (controls play), audience display (public game state), guest player (optional buzzer), and authenticated contributor (submits questions). A person may occupy multiple roles, including presenter/player in spoiler-free mode and contributor/player. Contributor access never grants access to other authors' private banks.

## 5. Navigation and primary workflows (Phase 1)

The default home/library experience emphasizes **My Games**, with clear Create Game and Play Game actions, draft/ready status, and access to My Question Bank and Play History. Administration is separate. Collaborative Play is a secondary entry point when Phase 2 ships; it must not complicate the normal authored-game workflow.

Primary workflow: create a game → write or select questions → preview → start session → present to friends → review history. Users may also open a standalone question directly from their bank for casual play, resume an unfinished session, or replay an authored game as a new session.

## 6. Question bank and authoring (Phase 1)

### 6.1 Editing and validation

- Create questions independently or directly within a game/round editor. Questions created within games automatically enter the author's bank.
- Autosave games and questions while editing. Display unobtrusive saving, saved and failed-to-save states. Successfully saved drafts survive refresh and reopening; failed saves must be distinguishable from successful ones.
- Permit incomplete drafts. A question becomes ready automatically when structurally valid; no separate publishing step. Preview incomplete questions without recording exposure or gameplay statistics.
- Identify incomplete questions before gameplay and prevent invalid questions from being presented. Whether to require repair or allow skipping is open.
- Preview individual questions, rounds and entire games. Preview media and progressive reveals without modifying real session history.
- Support question duplication as an independently editable copy (proposed convenience; standalone duplication timing remains open). Game duplication is part of the agreed flexible game builder.

### 6.2 Organization and spoiler-safe identity

- Search and filter by round type, media type, optional custom tags and exposure to selected tracked players. No nested folders initially.
- Give each question a stable, unique, human-readable, randomly generated codename unrelated to its content (e.g., Competitive Squirrel, Forest Enemy). Codenames are especially important in Phase 2 and may be generated in Phase 1.
- Allow an optional private descriptive title and estimated difficulty. Safe metadata for spoiler-free workflows may include codename, author, round type, media type, difficulty and exposure/history, but not clue text, thumbnails, category names or answers.
- Proposed: allow archiving questions to exclude them from new assembly without deleting history.

### 6.3 Media

Connections and Sequences support text, picture and audio clues, including mixed media within a question. A Sequence's fourth item may also be text, picture or audio. Missing Vowels is text-based. Multimedia walls are a possible extension, not a Phase 1 commitment.

Authors upload images/audio directly from their devices, crop images, choose audio start/end points and preview the result. During play, the presenter controls audio playback (play, pause, replay) on the audience device, and can enlarge images where needed. Do not reveal filenames or media metadata that could spoil answers. Media formats, file size/duration limits and exact image scaling controls are open. No full-fledged media editor is required.

## 7. Game builder (Phase 1)

- Create a game from a Classic template or an empty game.
- Add, remove, duplicate, rename and reorder rounds; include repeated round types or omit any round type.
- Allow custom round names (e.g., Music Connections).
- Add any number of questions to Custom rounds; create questions in place or select existing bank items. Reorder questions within rounds.
- Save incomplete games as drafts, show validation warnings and preview individual questions, rounds or the entire game.
- Duplicate an existing game. The proposed default is to retain references to reusable questions rather than silently fork them; confirm semantics during implementation planning.
- The Classic template supplies the traditional four-round arrangement and indicates missing required questions. Classic play validates required counts; Custom permits shorter or longer games and arbitrary ordering.

Examples of valid Custom games include three Connections questions plus one wall, a game consisting entirely of music Connections, or multiple differently named rounds of the same type. A complete television-length quiz must not be required for casual play.

## 8. Game configuration and rulesets (Phase 1)

Separate content source (authored game, individual puzzles, collaborative game in Phase 2), ruleset (Classic or Custom), and competition (cooperative or competitive). Enforce incompatible combinations: strictly faithful Classic play requires two teams and its required structure; cooperative play uses Custom. Do not require users to configure every setting before play.

Classic aims to reproduce the traditional mechanics, not necessarily the show's visual identity. Custom comes prepopulated with casual settings and can be started without opening advanced settings. The following settings are **proposed defaults**, not a finalized rules specification.

| Setting | Classic | Custom default |
|---|---|---|
| Round order | Connections, Sequences, Wall, Missing Vowels | Flexible; traditional if using template |
| Counts | Six Connections, six Sequences, two walls, multiple Missing Vowels categories | Flexible |
| Timers | Traditional limits | Off |
| Scoring | Traditional | Traditional where applicable |
| Teams | Two competitive teams | One cooperative team |
| Question selection | Unrevealed symbols | Sequential |
| Turn-taking | Enforced | Flexible |
| Stealing | Enabled | Disabled |
| Wall mistakes | Traditional limits | Unlimited |
| Missing Vowels penalties | Enabled | Disabled |
| Skipping | Restricted, with host override | Allowed |
| Late contributions (Phase 2) | Before play | Anytime |

Exact Classic counts for Missing Vowels, scoring, timing, turn-taking, stealing, penalties, wall bonuses and end/tie behavior require a detailed rules specification. The Custom configuration should expose meaningful variations without burdening the default flow.

## 9. Round requirements (Phase 1)

### 9.1 Connections

Authoring: exactly four ordered clues, intended connection, optional explanation and difficulty. Support text, image or audio per clue and drag/reorder or equivalent controls. Preview media and progressive reveal.

Gameplay: present clues one at a time, conceal remaining clues and answer, allow a verbal answer after any reveal, and have the presenter accept/reject it. Award points based on clues revealed and ruleset. The proposed traditional point schedule is 5/3/2/1; verify exact Classic rules including steals. Reveal remaining clues, intended connection and explanation when the presenter chooses. The presenter can accept defensible alternative answers.

### 9.2 Sequences

Authoring: three ordered clues, withheld fourth item and rationale/explanation. Support text, picture and audio, including the fourth item. Preview ordering and media.

Gameplay: reveal up to three clues in order; teams predict the fourth item aloud. Keep the fourth item and rationale hidden until the answer reveal. Presenter judges alternative answers satisfying the intended sequence. Proposed traditional points: 5/3/2 depending on clues revealed; verify exact Classic rules and steals.

### 9.3 Connecting Wall

Authoring: exactly four intended groups of four clues (16 total), each with its connection and optional explanation. Organize editing by intended group, automatically shuffle the wall, and offer a playable preview. Permit deliberate red herrings and overlapping categories; structural validation cannot guarantee a uniquely defensible complete solution, which remains the author's responsibility.

Gameplay:

- Display a shuffled 4×4 grid. Only the presenter selects and deselects tiles. Players discuss and verbally communicate their choices; no phone or shared-player control.
- Automatically evaluate a selection of four tiles against the authored groups. Correct groups lock together and are visually distinguished by color; incorrect selections clear and count as failed attempts under the ruleset.
- Enforce configured time and attempt limits; allow unlimited attempts in casual settings if configured.
- Automatically resolve the final group when the first three are solved. Preserve solved groups, selection, remaining attempts and timer state on interruption.
- Allow presenter to reveal unsolved groups. Players verbally identify each group's connection; presenter adjudicates.
- Calculate points for solved groups and correctly identified connections according to ruleset, including any applicable bonuses. Presenter can override scoring and reveal the solution.

Exact Classic wall limits, timing, bonuses and treatment of alternate valid partitions remain open.

### 9.4 Missing Vowels

Authoring: enter a category and multiple original answer phrases. Automatically remove vowels and original word boundaries and propose randomized spacing. Permit regenerating spacing repeatedly and manually editing it to improve difficulty. Validate that edited puzzle text preserves the correct remaining letters in the correct order. Preview the category and puzzle as the audience will see them. Save the category and its phrases as one reusable question-bank item. Exact treatment of Y, punctuation, digits, accents and non-English text is open.

Gameplay: display category and one puzzle at a time; hide its full answer. Players answer aloud and presenter adjudicates. Advance to subsequent phrases without revealing future answers. Apply timer, points and penalties according to the selected ruleset. Verbal/manual buzzing is the default; optional phone buzzers arrive in Phase 2.

## 10. Hosting and presentation (Phase 1)

### 10.1 Display modes

| Presenter view | Audience view |
|---|---|
| All clues, intended answers, explanations | Revealed clues and explicitly revealed answers/explanations |
| Upcoming questions, round navigation | Current round/question and selection symbols where applicable |
| Scoring, timer and override controls | Scoreboard and countdown |
| Media playback and wall selection controls | Selected images, audio and synchronized wall state |

Dual-screen is preferred: open a separate browser window for a second monitor or casting, or a session-specific audience link on another device. The audience can be signed out. All public state updates must stay synchronized with the session. Single-screen mode is also required: controls remain usable while unrevealed clues and answers stay hidden until the presenter explicitly requests them. This differs from Phase 2 spoiler-free collaborative hosting, where the presenter is also a potential player.

### 10.2 Gameplay control

The application handles clue-based point changes, timer expiration, correct/incorrect wall grouping and rule-driven progression. The presenter judges spoken answers and connections, including defensible alternatives. Provide controls to reveal clues and answers, accept/reject responses, award points, navigate questions/rounds, skip questions, pause/resume/reset timers, undo scoring decisions, manually correct scores and override normal progression. The scoreboard and countdown reflect presenter actions. No player account, phone, typed answer or electronic buzzer is required.

### 10.3 Session lifecycle

Start from an authored game or individual puzzle; choose applicable rules and teams, optionally select tracked participants, and open the audience display. Allow an interrupted session to be resumed, an existing authored game to be replayed as a fresh session, and completed results to be reviewed. The session preserves its own question versions, rules and order independently of later author edits.

## 11. Persistence, history and exposure (Phase 1)

Autosave session state after each meaningful action: score, revealed clues, timer state, wall progress, question order, completed questions and other state necessary to resume. Closing or refreshing the browser must not discard saved progress. Restore interrupted sessions paused, with remaining time and state preserved. Do not imply offline hosting is supported; connection-loss recovery beyond the last successful save is an open implementation decision.

Retain distinct results for each playthrough. Provide history of completed and unfinished sessions and the ability to resume unfinished sessions or start fresh.

Player tracking is optional and must never block starting a session. Lightweight reusable profiles need not be accounts. Freshness is relative to an audience: a previously played question remains eligible for new players. Record exposure when question content is actually presented, not when a question is assigned, queued or previewed. Support filtering by tracked players' exposure and proposed manual correction/override of exposure records. Exact treatment of partial reveals, skipped questions and partial sessions remains open.

**Proposed lightweight statistics** (collect automatically; no sophisticated analytics dashboard initially):

| Session | Question |
|---|---|
| Date, tracked participants, teams, final scores, duration, ruleset, completion status | Times played, exposed players, correct-answer rate, clues revealed, points awarded, time taken to answer |

Metric definitions, denominators and visibility of statistics for contributed questions remain open.

## 12. Visual identity and accessibility (Phase 1)

Use a modern interpretation of game-show presentation: conventional authoring/admin UI, functional information-dense presenter dashboard, polished theatrical audience display. Audience display uses large legible typography, high-contrast tiles, animated clue reveals, countdowns, round introductions, scoreboards and optional sound effects. Optimize for television viewing; ensure information remains understandable without color alone (proposed accessibility baseline).

Keep presentation identity replaceable without changing game logic or invalidating authored content:

- Game name, logo and branding.
- Hieroglyphics or alternative question-selection symbols (e.g., geometric or celestial icons).
- Color palette, typography, backgrounds and decorative graphics.
- Reveal and transition animations.
- Sound effects, countdown sounds and introductory music.
- Display names for round types.

No user-facing theme editor or marketplace initially. Public release must use original or appropriately licensed assets and avoid implying affiliation with the television show. Exact asset replacement permissions and asset inventory implementation remain open.

## 13. Collaborative gameplay (Phase 2)

Collaboration is optional and secondary to authored-game hosting. A host can assemble a game from multiple authors' questions without seeing their contents. A live game has a memorable, unique, randomly generated identifier (e.g., Disgruntled Flamingo).

### 13.1 Availability and ownership

Questions remain owned by their authors and private by default. Authors can explicitly flag questions as available for collaborative consumption. Merely owning a question or assigning it to an authored game never grants collaborative access. A question reserved for a full authored game must not be automatically poached. Authors may explicitly permit both authored-game use and collaborative availability; warn about potential exposure. Proposed: direct contribution of a private question to one session with explicit consent, without changing its ongoing availability. Contributors may withdraw unplayed submissions; played history remains intact.

### 13.2 Live contribution workflow

1. Presenter creates a collaborative session, chooses rules and teams, and opens the audience display.
2. Authenticated friends discover the active game or enter its memorable identifier. If several sessions are active, selection and discovery policy must be resolved.
3. Contributors browse only their own banks and use an **Add to current game** action to submit eligible questions. Explicit consent is required for direct private contributions.
4. Contributions populate a spoiler-safe queue. Show counts by round type and shortages so contributors know what is needed.
5. Presenter can reorder, skip or remove unplayed items by codename, without seeing question content. Authors may withdraw unplayed contributions.
6. In casual play, contributions may continue during gameplay. Classic mode validates sufficient content before starting. Exact late-contribution and queue locking rules are proposed defaults.

### 13.3 Alternative assembly (proposed)

Support manual selection by spoiler-safe codename and optional automatic selection from explicitly eligible questions. Automatic assembly may respect requested counts, balance authors, exclude questions already encountered by tracked players, and report shortages rather than silently selecting private material. The primary collaborative workflow is live author contributions, not advance assembly.

### 13.4 Spoiler-free presenter

Presenter controls reveal, timers, navigation, wall selection and scoring without access to unrevealed clues or answers. The question's author can verbally adjudicate responses while the presenter participates. A deliberate answer reveal displays the solution at the appropriate point. A conventional dedicated quizmaster remains an option. Detailed reveal permissions, handling absent authors, rotating adjudicators, and contributor/player conflicts remain open. Do not expose answers via previews, queue metadata, thumbnails or filenames.

## 14. Optional electronic buzzers (Phase 2)

Electronic buzzers enhance in-person play but are never mandatory. Players can join an active session as guests using its identifier or a QR code, select their team where applicable, and buzz from a minimal phone interface. No player account is required.

- Presenter can enable or disable buzzers at any time.
- The first registered buzz locks subsequent buzzes until the presenter reopens them; presenter sees the responding player/team.
- Presenter can clear a buzz, reopen buzzing, or manually select a responding player/team. Verbal buzzing remains available.
- Buzzing pauses the question timer where the ruleset calls for it.
- Players answer aloud. Phones do not display clues, accept typed answers, or control the Connecting Wall or other gameplay.
- Player access must not expose hidden clues or answers.

Exact eligibility, simultaneous-press ordering, latency handling, disconnect behavior and timer interactions require Phase 2 refinement. Do not claim network arrival order perfectly reflects physical reaction time.

## 15. Public release and portability (deferred)

Do not implement import/export or portable sharing in the private release. Revisit when preparing a public launch. Proposed public workflows: export a self-contained game including questions, answers, images and audio; import as a playable editable game; export/import a complete question bank; warn about spoilers in exported files. A round-trip test should compare question order, answers and media playback. Decide imported ownership, whether acquired questions differ from authored questions, and attribution across edits; full editing with original-author attribution was suggested but not approved. Standalone question duplication timing remains open.

Public anonymous users should retain games locally on their device without server-side hosting of their authored games. Returning anonymous users should be able to reopen their local work. Paid accounts/subscriptions offering cloud storage are a future possibility, not a commitment. Determine public branding, licensing and sharing/privacy policies before launch.

## 16. Acceptance criteria and walkthroughs

### Phase 1 functional checks

| Area | Observable acceptance criterion |
|---|---|
| Access | An invited user registers, creates questions/games and hosts. Ordinary library searches return only their own content. Administrator can inspect other content only in the separate admin area. |
| Guest display | A signed-out guest opens an active audience link, sees only public state and cannot operate authoring, scoring, reveal or admin controls. |
| Autosave | Create an incomplete question, reopen it after successful autosave, and recover its content. Failed saves are visibly distinguishable. Complete required fields and observe ready status without publishing. |
| Preview | Preview an incomplete question, round and game; no play history or exposure records are created. Invalid questions cannot enter gameplay. |
| Bank | Search and filter by round/media type, tags and player exposure. Create a question inside a game and find it in the bank. |
| Reuse | Add the same question to two games; remove it from one without deleting it; edit it and see future sessions use the updated version while previous sessions retain original content. Cancel a referenced-question deletion and verify references survive. |
| Game builder | Create a Classic template and a Custom game with omitted/repeated/reordered rounds, custom names and arbitrary counts. Duplicate and preview the game. Play a standalone question. |
| Custom defaults | Start a casual cooperative game without opening advanced settings. Switch to competitive play where compatible. |
| Media | Upload a picture and audio clip, crop/trim, preview, reveal the selected crop and play the chosen segment through the audience device under presenter control. |
| Connections | Reveal four clues progressively, adjudicate a verbal answer and award appropriate clue-based points; unrevealed content stays hidden. |
| Sequences | Reveal up to three clues; accept a predicted fourth item, including a defensible alternative; reveal intended fourth item and rationale only when requested. |
| Wall | Shuffle 16 tiles, select four as presenter, reject an incorrect group, lock a correct group, solve three groups and automatically resolve the fourth; adjudicate connections and score. |
| Missing Vowels | Enter category and phrases, generate and regenerate spacing, edit manually, reject an invalid consonant sequence, preview and play phrases one at a time. |
| Presentation | Open a separate audience window or another device; reveal clues, play media, update scores and timers and verify synchronized public state. Repeat from a single screen without premature answer exposure. |
| Overrides | Undo or correct a score, pause/reset a timer, skip a question and override progression; audience state reflects the decision. |
| Recovery | Reveal a clue, award points, advance to a wall, solve a group, interrupt while timer runs, reopen paused and verify score, reveal state, wall, order, completed questions and remaining time against last saved state. Resume and finish. |
| History | Replay the same authored game as a fresh session and verify earlier results remain intact. Complete a session without names; in a separate tracked session, present a question and locate it by player exposure. Previewing or queuing alone creates no exposure. |
| Branding | Replace selection symbols, visual identity or audio assets without altering gameplay logic or invalidating existing questions/games. |

### End-to-end private release walkthrough

An invited quizmaster authors questions for all four round types, including a cropped picture and trimmed audio clue. They leave a question incomplete, reopen it, preview it, finish it and assemble a valid Classic game. They reuse a question in a shorter Custom game. At the party, a signed-out guest opens the audience link on the TV. The quizmaster reveals clues, plays audio through the TV, adjudicates spoken answers, corrects a score and resumes an interrupted wall in a paused state. After the game, the quizmaster reviews the result, edits a reused question and hosts another session from a single laptop. The earlier session retains original content and scores. Both games use the edited question in future sessions, and the host can check exposure for returning tracked players.

### Phase 2 acceptance scenarios

- A host creates a live collaborative game with a memorable identifier. Two authenticated authors join and add questions from their own banks. Reserved private questions are not automatically selected. The host sees counts and codenames but not content, and can reorder the queue. An author withdraws an unplayed contribution. Casual contributions can continue during play.
- A spoiler-free presenter navigates and reveals a contributed question while its author adjudicates verbally. Neither audience nor presenter sees unrevealed content before the intended reveal.
- Two guest players join optional buzzers, select teams, and buzz. The first registered buzz locks the others. Presenter can clear/reopen or override the responding team. Disable buzzers and continue verbally. No phone can manipulate the wall.

## 17. Open decisions and implementation planning

These items are not authorization to invent product requirements silently. Resolve them at the relevant milestone; document assumptions and verify Classic rules before implementation.

| Area | Remaining decision |
|---|---|
| Classic rules | Verify exact question counts, scoring tables, clue and answer timing, turn order, steals, penalties, wall attempts/bonuses, end conditions and ties. |
| Custom rules | Finalize adjustable settings, default values, incompatible combinations and how traditional scoring adapts to nontraditional structures. Flexible structure itself is approved. |
| Authoring | Required versus optional explanations, exact media limits/formats, draft skipping versus mandatory repair, referenced-question deletion policy, game duplication reference semantics, standalone question duplication timing. |
| Missing Vowels | Character normalization, Y, punctuation, digits, accents, non-English text and random spacing algorithm. Automatic formatting and manual overrides are approved. |
| History | Exposure event granularity, skipped/partial questions, partial sessions, statistics denominators, correction workflow and retention. |
| Sessions | Multiple simultaneous sessions, reconnection and unsaved-state handling, timer recovery semantics, session link expiry and guest access controls. |
| Presentation | Exact theme asset inventory/permissions, audio behavior across devices and display synchronization failure handling. |
| Phase 2 | Contribution permissions and consent, discovery with multiple sessions, queue locking, adjudication, exposure visibility, buzzer eligibility/ordering and disconnect behavior. |
| Public release | Portable format, import ownership and attribution, anonymous storage limits, branding/licensing, optional paid cloud offering. |

Technical architecture, stack, database schema, API design, realtime transport, storage provider, deployment and implementation sequencing within each phase are intentionally not prescribed. Begin with Phase 1 and preserve the later-phase product requirements without prematurely implementing them.

---
status: accepted
---

# Player Profiles are shared across authors, behind a flag

The private release is for one group of friends, who will play in each other's games. If each author kept their own Player Profiles, the same friend would be entered again by every author. So Player Profiles are one list that every author can see and add to, while the constant `PLAYER_PROFILES_SHARED` (in one place in the code) is true. Each profile records who created it, so flipping the flag for a public release can show each author only their own.

## Considered Options

- **Each author keeps their own profiles**: rejected for now as duplicate data entry among friends; it's what the flag switches to.
- **Players as accounts**: rejected, because the PRD says players never need accounts.

## Consequences

- Exposure stays tied to an author's own questions: filtering by a player only searches your own bank, and nobody learns which of other authors' questions a player has seen.
- Two authors may each create "Sam", so the admin area can rename and merge profiles; merging combines their exposure records.
- Phase 2's contributor and public-release work must revisit this before the flag is flipped.

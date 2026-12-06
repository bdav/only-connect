---
status: accepted
---

# The audience only receives renditions, and only after reveal

Authors crop pictures and trim audio, and the PRD forbids exposing unrevealed content or metadata that could spoil an answer. A crop done with CSS, or a trim done by seeking, would still send the whole original to the guest's browser. So saving a crop or trim makes a **Rendition** on the server (`sharp` for images, `ffmpeg` for audio), stripped of metadata such as EXIF and stored under a random key without its filename. Originals stay private to their author, kept so a crop can be redone. The Public View holds a media URL only for a revealed clue; the URL is an API route that checks the rendition is revealed in that session's current state before redirecting to a short-lived signed URL.

## Considered Options

- **Crop with CSS and trim by seeking on the audience screen**: rejected, as above.
- **Crop and trim in the author's browser and upload the result**: rejected, because the original would then not be kept for re-editing unless uploaded too, and browser audio encoding is uneven.
- **Public media URLs under unguessable keys**: rejected, because the Public View would have to omit unrevealed URLs anyway, and a checked route costs little.

## Consequences

- The API server needs `ffmpeg` installed, and R2 credentials.
- A rendition never changes and is never deleted while a Snapshot refers to it.
- The presenter and previews load renditions through an author-only route.

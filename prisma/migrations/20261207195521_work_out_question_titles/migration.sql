-- A question's title is no longer typed: it's worked out from its content
-- on every save (the engine's questionTitle). This replaces every typed
-- title with what that works out, so far a Connections question's
-- connection without the spaces around it, or nothing while it's blank.
UPDATE "Question"
SET "title" = NULLIF(
  regexp_replace("content"->>'connection', '^\s+|\s+$', '', 'g'),
  ''
)
WHERE "roundType" = 'CONNECTIONS';

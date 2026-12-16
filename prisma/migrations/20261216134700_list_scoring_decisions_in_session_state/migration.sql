-- Sessions started before undo don't list their scoring decisions in their
-- saved state. They start with none, so they still open and play. Their
-- earlier decisions are still in the log: the first undo after a new one
-- replays it, and lists them again
UPDATE "GameSession"
SET "state" = "state" || '{"decisions": []}'::jsonb
WHERE NOT ("state" ? 'decisions');

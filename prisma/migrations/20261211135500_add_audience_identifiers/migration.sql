-- Each session gets an Audience Identifier, such as frosty-toucan, naming
-- its audience link /watch/<identifier>. Sessions started before this get
-- one from their id, which is unique; the host can make a memorable one
-- from the presenter.
ALTER TABLE "GameSession" ADD COLUMN "audienceIdentifier" TEXT;

UPDATE "GameSession" SET "audienceIdentifier" = 'session-' || "id";

ALTER TABLE "GameSession" ALTER COLUMN "audienceIdentifier" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "GameSession_audienceIdentifier_key" ON "GameSession"("audienceIdentifier");

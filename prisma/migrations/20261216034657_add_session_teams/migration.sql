-- CreateTable
CREATE TABLE "SessionTeam" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "SessionTeam_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionTeam_sessionId_position_key" ON "SessionTeam"("sessionId", "position");

-- AddForeignKey
ALTER TABLE "SessionTeam" ADD CONSTRAINT "SessionTeam_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sessions started before teams have none, and no verdicts on their
-- current question, so they still open and play, without a scoreboard
UPDATE "GameSession"
SET "state" = "state" || '{"teams": [], "verdicts": []}'::jsonb
WHERE NOT ("state" ? 'teams');

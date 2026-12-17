-- AlterTable
ALTER TABLE "SessionAction" ADD COLUMN     "key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SessionAction_sessionId_key_key" ON "SessionAction"("sessionId", "key");


-- CreateEnum
CREATE TYPE "GameSessionStatus" AS ENUM ('UNFINISHED', 'COMPLETED', 'ENDED_EARLY');

-- AlterTable
ALTER TABLE "GameSession" ADD COLUMN     "finishedAt" TIMESTAMP(3),
ADD COLUMN     "status" "GameSessionStatus" NOT NULL DEFAULT 'UNFINISHED';

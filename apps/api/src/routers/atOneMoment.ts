import { type Prisma, type PrismaClient } from '@prisma/client';

/**
 * Reads with every query seeing the database as it was at one moment. One
 * Prisma read of a game runs a query each for the game, its rounds, their
 * entries and their questions, and a save replaces the rounds: one that
 * lands between two of those queries would leave the game looking empty.
 */
export function atOneMoment<T>(
  prisma: PrismaClient,
  read: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(read, { isolationLevel: 'RepeatableRead' });
}

import { type PrismaClient } from '@prisma/client';
import { prisma } from './db.js';

export type Context = {
  prisma: PrismaClient;
};

/** Creates each request's tRPC context. */
export async function createContext(): Promise<Context> {
  return { prisma };
}

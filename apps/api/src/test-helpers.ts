import { config } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { execSync } from 'child_process';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';

export const projectRoot = fileURLToPath(new URL('../../..', import.meta.url));
config({ path: `${projectRoot}.env` });

function uniqueTestName() {
  return `test_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

function applyMigrations(databaseUrl: string) {
  execSync(`pnpm prisma migrate deploy`, {
    cwd: projectRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

/**
 * Creates an isolated test database using a unique Postgres schema.
 * Each test suite gets its own schema that is dropped on teardown.
 */
export function createTestPrisma() {
  const schemaName = uniqueTestName();
  const baseUrl = process.env.DATABASE_URL!;

  // Create the schema and apply migrations
  applyMigrations(`${baseUrl}?schema=${schemaName}`);

  const prisma = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: baseUrl },
      { schema: schemaName },
    ),
  });

  return {
    prisma,
    schemaName,
    async cleanup() {
      await prisma.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
      );
      await prisma.$disconnect();
    },
  };
}

/** For `readWhileWriting`'s tests, with room for CI's slower machines. */
export const RACE_TIMEOUT_MS = 30_000;

/**
 * Runs `read` time after time while `write` runs over and over beside it, so
 * that reads fall at every point of a write, and returns what each read. For
 * races between requests: callers that each write and then read fall into
 * step and miss them. Give
 * the test `RACE_TIMEOUT_MS`.
 */
export async function readWhileWriting<T>(
  write: () => Promise<unknown>,
  read: () => Promise<T>,
  times = 100,
): Promise<T[]> {
  let reading = true;
  const writing = (async () => {
    while (reading) await write();
  })();
  const reads: T[] = [];
  try {
    for (let time = 0; time < times; time++) reads.push(await read());
  } finally {
    reading = false;
    await writing;
  }
  return reads;
}

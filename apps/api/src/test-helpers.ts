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

import { afterAll, describe, expect, it } from 'vitest';
import { createTestPrisma } from './test-helpers.js';

describe('createTestPrisma', () => {
  const first = createTestPrisma();
  const second = createTestPrisma();
  afterAll(async () => {
    await first.cleanup();
    await second.cleanup();
  });

  async function schemasNamed(name: string) {
    const rows = await first.prisma.$queryRaw<{ schema_name: string }[]>`
      SELECT schema_name FROM information_schema.schemata
      WHERE schema_name = ${name}`;
    return rows.length;
  }

  it('gives each suite a schema of its own, with the migrations applied', async () => {
    expect(first.schemaName).not.toBe(second.schemaName);
    expect(await schemasNamed(first.schemaName)).toBe(1);
    expect(await schemasNamed(second.schemaName)).toBe(1);

    const migrationsTables = await first.prisma.$queryRaw<unknown[]>`
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = ${first.schemaName}
        AND table_name = '_prisma_migrations'`;
    expect(migrationsTables).toHaveLength(1);
  });

  it('drops the schema on cleanup', async () => {
    const throwaway = createTestPrisma();
    await throwaway.cleanup();

    expect(await schemasNamed(throwaway.schemaName)).toBe(0);
  });
});

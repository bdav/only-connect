import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { createTestPrisma } from '../test-helpers.js';
import { type SignedInUser } from '../context.js';
import { appRouter } from './index.js';

let prisma: PrismaClient;
let cleanup: () => Promise<void>;

beforeAll(() => {
  ({ prisma, cleanup } = createTestPrisma());
});

afterAll(async () => {
  await cleanup();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function callerFor(user: SignedInUser | null) {
  return appRouter.createCaller({ prisma, user, authSessionToken: null });
}

let emails = 0;
async function makeUser(email = `user${++emails}@example.com`) {
  const user = await prisma.user.create({
    data: { email, passwordHash: 'unused' },
  });
  return { id: user.id, email: user.email };
}

describe('invites, for the administrator alone', () => {
  it('refuses a signed-in user who is not the administrator', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'admin@example.com');
    const user = await makeUser();

    await expect(callerFor(user).invites.create()).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(callerFor(user).invites.listUnused()).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      callerFor(user).invites.revoke({ id: 'any' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('asks a signed-out visitor to sign in', async () => {
    await expect(callerFor(null).invites.create()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('lets the administrator make invites and see the unused ones', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'Boss@Example.com');
    const admin = await makeUser('boss@example.com');

    const first = await callerFor(admin).invites.create();
    const second = await callerFor(admin).invites.create();

    expect(first.token).not.toBe(second.token);
    const unused = await callerFor(admin).invites.listUnused();
    expect(unused.map((invite) => invite.token)).toEqual(
      expect.arrayContaining([first.token, second.token]),
    );
  });

  it('drops a revoked invite from the unused ones', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'chief@example.com');
    const admin = await makeUser('chief@example.com');
    const invite = await callerFor(admin).invites.create();

    await callerFor(admin).invites.revoke({ id: invite.id });

    const unused = await callerFor(admin).invites.listUnused();
    expect(unused.map((listed) => listed.id)).not.toContain(invite.id);
  });

  it('leaves a used invite as it was when it is revoked', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'head@example.com');
    const admin = await makeUser('head@example.com');
    const invite = await callerFor(admin).invites.create();
    const registrant = await makeUser();
    await prisma.invite.update({
      where: { id: invite.id },
      data: { usedAt: new Date(), usedById: registrant.id },
    });

    await callerFor(admin).invites.revoke({ id: invite.id });

    const stored = await prisma.invite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(stored.revokedAt).toBeNull();
    expect(stored.usedById).toBe(registrant.id);
  });
});

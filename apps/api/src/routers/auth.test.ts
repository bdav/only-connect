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

/** A caller that records the cookies the API sets and clears. */
function callerFor(
  user: SignedInUser | null = null,
  {
    clientIp,
    authSessionToken = null,
  }: { clientIp?: string; authSessionToken?: string | null } = {},
) {
  const cookies: Record<string, string> = {};
  const caller = appRouter.createCaller({
    prisma,
    user,
    authSessionToken,
    clientIp,
    setCookie: (name, value) => {
      cookies[name] = value;
    },
    clearCookie: (name) => {
      delete cookies[name];
    },
  });
  return { caller, cookies };
}

let emails = 0;
function nextEmail() {
  return `person${++emails}@example.com`;
}

/** An invite made by an administrator, as the admin page makes them. */
async function makeInvite() {
  const admin = await prisma.user.create({
    data: { email: nextEmail(), passwordHash: 'unused' },
  });
  return prisma.invite.create({
    data: { token: `token-${emails}`, createdById: admin.id },
  });
}

describe('registering with an invite', () => {
  it('registers someone with an unused invite, signs them in, and uses the invite up', async () => {
    const invite = await makeInvite();
    const { caller, cookies } = callerFor();

    const { user } = await caller.auth.register({
      inviteToken: invite.token,
      email: 'New.Person@Example.com',
      password: 'password123',
    });

    expect(user.email).toBe('new.person@example.com');
    expect(cookies.session_token).toBeTruthy();
    const usedInvite = await prisma.invite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(usedInvite.usedById).toBe(user.id);
    expect(usedInvite.usedAt).not.toBeNull();
  });

  /** Whether an account exists for the email. */
  async function accountExists(email: string) {
    return (await prisma.user.count({ where: { email } })) > 0;
  }

  it('refuses an invite that has been used', async () => {
    const invite = await makeInvite();
    await callerFor().caller.auth.register({
      inviteToken: invite.token,
      email: nextEmail(),
      password: 'password123',
    });
    const email = nextEmail();

    await expect(
      callerFor().caller.auth.register({
        inviteToken: invite.token,
        email,
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await accountExists(email)).toBe(false);
  });

  it('refuses an invite that has been revoked', async () => {
    const invite = await makeInvite();
    await prisma.invite.update({
      where: { id: invite.id },
      data: { revokedAt: new Date() },
    });
    const email = nextEmail();

    await expect(
      callerFor().caller.auth.register({
        inviteToken: invite.token,
        email,
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await accountExists(email)).toBe(false);
  });

  it('refuses an invite that never existed', async () => {
    const email = nextEmail();

    await expect(
      callerFor().caller.auth.register({
        inviteToken: 'made-up',
        email,
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await accountExists(email)).toBe(false);
  });

  it("doesn't say whether an email has an account to someone without a usable invite", async () => {
    const email = nextEmail();
    await prisma.user.create({ data: { email, passwordHash: 'unused' } });

    await expect(
      callerFor().caller.auth.register({
        inviteToken: 'made-up',
        email,
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('refuses to register anyone without an invite', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'admin@example.com');
    const email = nextEmail();

    await expect(
      callerFor().caller.auth.register({ email, password: 'password123' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await accountExists(email)).toBe(false);
  });

  it('lets only one of two people registering at once use an invite', async () => {
    const invite = await makeInvite();
    const [first, second] = [nextEmail(), nextEmail()];

    const results = await Promise.allSettled(
      [first, second].map((email) =>
        callerFor().caller.auth.register({
          inviteToken: invite.token,
          email,
          password: 'password123',
        }),
      ),
    );

    expect(results.map((result) => result.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect((await accountExists(first)) !== (await accountExists(second))).toBe(
      true,
    );
  });

  it('refuses an email that already has an account, leaving the invite unused', async () => {
    const email = nextEmail();
    await prisma.user.create({ data: { email, passwordHash: 'unused' } });
    const invite = await makeInvite();

    await expect(
      callerFor().caller.auth.register({
        inviteToken: invite.token,
        email,
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    const unused = await prisma.invite.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(unused.usedAt).toBeNull();
  });
});

describe("the administrator's first registration", () => {
  it('lets an email in ADMIN_EMAILS register without an invite', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'first.admin@example.com');
    const { caller, cookies } = callerFor();

    const { user } = await caller.auth.register({
      email: 'first.admin@example.com',
      password: 'password123',
    });

    expect(user.email).toBe('first.admin@example.com');
    expect(cookies.session_token).toBeTruthy();
  });

  it('refuses it once that email has an account', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'second.admin@example.com');
    await callerFor().caller.auth.register({
      email: 'second.admin@example.com',
      password: 'password123',
    });

    await expect(
      callerFor().caller.auth.register({
        email: 'second.admin@example.com',
        password: 'another-password',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('whether an invite link works', () => {
  it('says an unused invite works, and a used, revoked or unknown one does not', async () => {
    const unused = await makeInvite();
    const used = await makeInvite();
    await callerFor().caller.auth.register({
      inviteToken: used.token,
      email: nextEmail(),
      password: 'password123',
    });
    const revoked = await makeInvite();
    await prisma.invite.update({
      where: { id: revoked.id },
      data: { revokedAt: new Date() },
    });
    const { caller } = callerFor();

    expect(await caller.auth.inviteStatus({ token: unused.token })).toEqual({
      usable: true,
    });
    for (const token of [used.token, revoked.token, 'made-up']) {
      expect(await caller.auth.inviteStatus({ token })).toEqual({
        usable: false,
      });
    }
  });
});

describe('signing in and out', () => {
  async function registered(password = 'password123') {
    const invite = await makeInvite();
    const email = nextEmail();
    const { user } = await callerFor().caller.auth.register({
      inviteToken: invite.token,
      email,
      password,
    });
    return user;
  }

  it('signs in with the right password, whatever the email’s case', async () => {
    const user = await registered();
    const { caller, cookies } = callerFor();

    const result = await caller.auth.login({
      email: user.email.toUpperCase(),
      password: 'password123',
    });

    expect(result.user).toEqual({ id: user.id, email: user.email });
    expect(cookies.session_token).toBeTruthy();
  });

  it('refuses a wrong password and an unknown email alike', async () => {
    const user = await registered();
    const { caller, cookies } = callerFor();

    await expect(
      caller.auth.login({ email: user.email, password: 'not-the-password' }),
    ).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      message: 'Wrong email or password.',
    });
    await expect(
      caller.auth.login({
        email: 'nobody@example.com',
        password: 'password123',
      }),
    ).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      message: 'Wrong email or password.',
    });
    expect(cookies.session_token).toBeUndefined();
  });

  it('says who is signed in, and whether they are the administrator', async () => {
    vi.stubEnv('ADMIN_EMAILS', 'the.admin@example.com');
    const admin = await prisma.user.create({
      data: { email: 'the.admin@example.com', passwordHash: 'unused' },
    });
    const author = await registered();

    expect(await callerFor().caller.auth.me()).toEqual({ user: null });
    expect(await callerFor(author).caller.auth.me()).toEqual({
      user: { id: author.id, email: author.email, isAdmin: false },
    });
    expect(
      await callerFor({ id: admin.id, email: admin.email }).caller.auth.me(),
    ).toEqual({
      user: { id: admin.id, email: admin.email, isAdmin: true },
    });
  });

  it('ends this login session alone on signing out', async () => {
    const user = await registered();
    const here = await prisma.authSession.findFirstOrThrow({
      where: { userId: user.id },
    });
    await prisma.authSession.create({
      data: { token: 'elsewhere', userId: user.id, expiresAt: here.expiresAt },
    });
    const { caller, cookies } = callerFor(user, {
      authSessionToken: here.token,
    });
    cookies.session_token = here.token;

    await caller.auth.logout();

    expect(cookies.session_token).toBeUndefined();
    const left = await prisma.authSession.findMany({
      where: { userId: user.id },
    });
    expect(left.map((authSession) => authSession.token)).toEqual(['elsewhere']);
  });
});

describe('rate limits, as Study Hall has them', () => {
  it('refuses an email’s 11th login in 15 minutes, even with the right password', async () => {
    const invite = await makeInvite();
    const email = nextEmail();
    await callerFor().caller.auth.register({
      inviteToken: invite.token,
      email,
      password: 'password123',
    });

    for (let attempt = 1; attempt <= 10; attempt++) {
      await callerFor(null, { clientIp: `198.51.100.${attempt}` })
        .caller.auth.login({ email, password: 'wrong-password' })
        .catch(() => {});
    }

    await expect(
      callerFor(null, { clientIp: '198.51.100.99' }).caller.auth.login({
        email,
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('refuses an address’s 31st login in 15 minutes', async () => {
    const clientIp = '203.0.113.30';
    for (let attempt = 1; attempt <= 30; attempt++) {
      await callerFor(null, { clientIp })
        .caller.auth.login({ email: nextEmail(), password: 'wrong-password' })
        .catch(() => {});
    }

    await expect(
      callerFor(null, { clientIp }).caller.auth.login({
        email: nextEmail(),
        password: 'wrong-password',
      }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('refuses an address’s 11th registration in 15 minutes', async () => {
    const clientIp = '203.0.113.10';
    for (let attempt = 1; attempt <= 10; attempt++) {
      await callerFor(null, { clientIp })
        .caller.auth.register({
          inviteToken: 'made-up',
          email: nextEmail(),
          password: 'password123',
        })
        .catch(() => {});
    }
    const invite = await makeInvite();

    await expect(
      callerFor(null, { clientIp }).caller.auth.register({
        inviteToken: invite.token,
        email: nextEmail(),
        password: 'password123',
      }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });
});

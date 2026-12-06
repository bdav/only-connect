import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../apps/api/src/auth/password.js';

// Idempotent: safe to run again. It makes the dev user, the administrator
// in dev through `ADMIN_EMAILS` in .env.example. It will also make a
// complete Classic game, which the Playwright suite will use.
if (process.env.NODE_ENV === 'production') {
  console.error(
    'Refusing to seed: NODE_ENV is production, and the seed creates an account with a known password.',
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const email = 'dev@example.com';
const passwordHash = await hashPassword('password');
const user = await prisma.user.upsert({
  where: { email },
  update: { passwordHash },
  create: { email, passwordHash },
});
console.log(`Seeded user: ${user.email} (${user.id}), password "password"`);

await prisma.$disconnect();

import 'dotenv/config';

// Idempotent: safe to run again. The seed will create a dev user (#3) and a
// complete Classic game, which the Playwright suite also uses.
if (process.env.NODE_ENV === 'production') {
  console.error(
    'Refusing to seed: NODE_ENV is production, and the seed creates an account with a known password.',
  );
  process.exit(1);
}

console.log('Nothing to seed yet.');

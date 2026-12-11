import { Prisma } from '@prisma/client';

const ATTEMPTS = 10;

/** Whether saving failed because a unique name was already given. */
function isTaken(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/**
 * Runs `save`, which draws a random name such as a codename and saves it,
 * again with a new draw while the name it drew was already taken.
 */
export async function withFreshName<T>(save: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await save();
    } catch (error) {
      if (!isTaken(error) || attempt === ATTEMPTS) throw error;
    }
  }
}

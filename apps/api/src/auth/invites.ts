import { type Prisma } from '@prisma/client';

/** What makes an invite usable: nobody has used it, and it isn't revoked. */
export const USABLE_INVITE = {
  usedAt: null,
  revokedAt: null,
} satisfies Prisma.InviteWhereInput;

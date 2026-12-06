import { type PrismaClient } from '@prisma/client';
import { clientIpOf, type ClientRequest } from './rateLimit.js';

export type SignedInUser = { id: string; email: string };

export type Context = {
  prisma: PrismaClient;
  /** Who's signed in, from the login session in the request's cookie. */
  user: SignedInUser | null;
  /** That login session's token, so signing out ends this one alone. */
  authSessionToken: string | null;
  /** The client's address. Only available in HTTP context. */
  clientIp?: string;
  /** Set a cookie on the response. Only available in HTTP context. */
  setCookie?: (name: string, value: string, options: CookieOptions) => void;
  /** Clear a cookie on the response. Only available in HTTP context. */
  clearCookie?: (name: string, options: CookieOptions) => void;
};

export type CookieOptions = {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'strict' | 'lax' | 'none';
  /** Cookie max-age in milliseconds. Express converts to seconds for the Set-Cookie header. */
  maxAge?: number;
  path?: string;
};

export const AUTH_SESSION_COOKIE = 'session_token';
export const AUTH_SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Creates each request's tRPC context, signing in whoever the
 * `session_token` cookie's unexpired login session belongs to.
 */
export async function createContext(
  {
    req,
    res,
  }: {
    req: ClientRequest & { cookies?: Record<string, string> };
    res: {
      cookie: (name: string, value: string, options: CookieOptions) => void;
      clearCookie: (name: string, options: CookieOptions) => void;
    };
  },
  prisma: PrismaClient,
): Promise<Context> {
  const token = req.cookies?.[AUTH_SESSION_COOKIE];
  let user: SignedInUser | null = null;

  if (token) {
    const authSession = await prisma.authSession.findUnique({
      where: { token },
      include: { user: true },
    });

    if (authSession && authSession.expiresAt > new Date()) {
      user = { id: authSession.user.id, email: authSession.user.email };
    }
  }

  return {
    prisma,
    user,
    authSessionToken: token ?? null,
    clientIp: clientIpOf(req),
    setCookie: (name, value, options) => res.cookie(name, value, options),
    clearCookie: (name, options) => res.clearCookie(name, options),
  };
}

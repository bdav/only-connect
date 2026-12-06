import express, { type ErrorRequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { type PrismaClient } from '@prisma/client';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import { appRouter } from './routers/index.js';
import { createContext } from './context.js';
import { type ErrorReporter, type Logger } from './observability.js';

export function createApp({
  log,
  reportError,
  prisma,
}: {
  log: Logger;
  reportError: ErrorReporter;
  /** The database each request's context uses. Tests pass their own schema's. */
  prisma: PrismaClient;
}) {
  const app = express();

  function recordServerError(procedure: string, code: string, failure: Error) {
    log({
      level: 'error',
      message: 'server error',
      procedure,
      code,
      errorName: failure.name,
    });
    reportError(failure, { procedure, code });
  }

  // The path alone: a query string can hold a procedure's input. On close,
  // which also comes when a client leaves a subscription
  app.use((req, res, next) => {
    const { method, path: route } = req;
    const startedAt = performance.now();
    res.once('close', () => {
      log({
        level: 'info',
        message: 'request',
        method,
        route,
        userId: res.locals.userId ?? null,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
    next();
  });

  const localhost = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const corsOrigin =
    process.env.CORS_ORIGIN ||
    (process.env.NODE_ENV === 'production' ? false : localhost);
  app.use(cors({ origin: corsOrigin, credentials: true }));

  app.use(express.json());
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use(
    '/trpc',
    createExpressMiddleware({
      router: appRouter,
      createContext: async (options) => {
        const context = await createContext(options, prisma);
        options.res.locals.userId = context.user?.id;
        return context;
      },
      onError: ({ error, path, req }) => {
        if (getHTTPStatusCodeFromError(error) < 500) return;

        const procedure = path ?? req.url.split('?')[0]!.slice(1);
        recordServerError(procedure, error.code, error.cause ?? error);
      },
    }),
  );

  // Instead of Express's own, which prints errors to stderr, and the message
  // of a body that won't parse quotes the body
  const handleError: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error);

    const status: number = error.status ?? 500;
    if (status >= 500) {
      recordServerError(req.path, 'INTERNAL_SERVER_ERROR', error);
    }
    res.status(status).json({
      error: { message: status < 500 ? 'Bad request' : 'Something went wrong' },
    });
  };
  app.use(handleError);

  return app;
}

export type AppRouter = typeof appRouter;

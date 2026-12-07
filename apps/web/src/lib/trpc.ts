import { createTRPCReact } from '@trpc/react-query';
import { type inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from 'api/app';

export const trpc = createTRPCReact<AppRouter>();

/** What each procedure returns, such as `RouterOutputs['games']['list']`. */
export type RouterOutputs = inferRouterOutputs<AppRouter>;

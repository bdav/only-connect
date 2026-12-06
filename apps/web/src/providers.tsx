import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink } from '@trpc/client';
import { useState, type PropsWithChildren } from 'react';
import { trpc } from './lib/trpc';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3002/trpc';

/** Sends cookies to the API, which is on another origin. */
const withCredentials: typeof fetch = (url, options) =>
  fetch(url, { ...options, credentials: 'include' });

export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient());
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [httpBatchLink({ url: API_URL, fetch: withCredentials })],
    }),
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}

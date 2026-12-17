import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink, httpSubscriptionLink, splitLink } from '@trpc/client';
import { useState, type PropsWithChildren } from 'react';
import { trpc } from './lib/trpc';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3002/trpc';

/** Sends cookies to the API, which is on another origin. */
const withCredentials: typeof fetch = (url, options) =>
  fetch(url, { ...options, credentials: 'include' });

export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Otherwise one made offline is held until the browser is back
          // online, as nothing ever is here (ADR-0001): it's to fail at once,
          // for whatever made it to show
          queries: {
            networkMode: 'always',
            // Which that would turn off
            refetchOnReconnect: true,
          },
          mutations: { networkMode: 'always' },
        },
      }),
  );
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        // Subscriptions over Server-Sent Events, the rest batched (ADR-0001)
        splitLink({
          condition: (op) => op.type === 'subscription',
          true: httpSubscriptionLink({
            url: API_URL,
            eventSourceOptions: { withCredentials: true },
          }),
          false: httpBatchLink({ url: API_URL, fetch: withCredentials }),
        }),
      ],
    }),
  );

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}

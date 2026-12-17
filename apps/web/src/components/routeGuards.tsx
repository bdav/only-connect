import { Navigate, Outlet } from 'react-router-dom';
import { retryDelay } from '@/lib/retry';
import { trpc } from '@/lib/trpc';

/**
 * Its pages are for signed-in users: anyone else is sent to sign in, but
 * only once the server says so, never because it can't be reached.
 */
export function ProtectedRoute() {
  const me = trpc.auth.me.useQuery(undefined, { retry: true, retryDelay });

  if (!me.data) {
    if (!me.failureCount) return null;
    return (
      <p role="status" className="mt-24 text-center text-neutral-600">
        Can&apos;t reach the server. Trying again…
      </p>
    );
  }
  if (!me.data.user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

/**
 * Its pages are the administrator's: anyone else signed in is sent to My
 * Games. It sits inside `ProtectedRoute`, which handles everyone signed out.
 */
export function AdminRoute() {
  const me = trpc.auth.me.useQuery();

  if (me.isPending) return null;
  if (!me.data?.user?.isAdmin) return <Navigate to="/" replace />;
  return <Outlet />;
}

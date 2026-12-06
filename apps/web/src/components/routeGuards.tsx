import { Navigate, Outlet } from 'react-router-dom';
import { trpc } from '@/lib/trpc';

/** Its pages are for signed-in users: anyone else is sent to sign in. */
export function ProtectedRoute() {
  const me = trpc.auth.me.useQuery();

  if (me.isPending) return null;
  if (!me.data?.user) return <Navigate to="/login" replace />;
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

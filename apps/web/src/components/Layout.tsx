import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { trpc } from '@/lib/trpc';

/** The signed-in pages' frame: navigation, who's signed in, and signing out. */
export function Layout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = trpc.auth.me.useQuery();
  const logout = trpc.auth.logout.useMutation({
    onSuccess: async () => {
      // Drop everything cached for the account that signed out
      await queryClient.resetQueries();
      navigate('/login');
    },
  });
  const user = me.data?.user;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <header className="mb-8 flex flex-wrap items-center gap-4 border-b border-neutral-200 pb-4">
        <Link to="/" className="font-semibold">
          only-connect
        </Link>
        <nav className="flex gap-4 text-sm">
          <Link to="/">My Games</Link>
          <Link to="/questions">My Question Bank</Link>
          {user?.isAdmin && <Link to="/admin/invites">Invites</Link>}
        </nav>
        <span className="ml-auto text-sm text-neutral-600">{user?.email}</span>
        <button
          type="button"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
          className="text-sm underline"
        >
          Sign out
        </button>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { AuthForm } from '@/components/AuthForm';
import { trpc } from '@/lib/trpc';

export default function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = trpc.auth.me.useQuery();
  const login = trpc.auth.login.useMutation({
    onSuccess: async () => {
      // What's cached is from before signing in
      await queryClient.resetQueries();
      navigate('/');
    },
  });

  if (me.data?.user) return <Navigate to="/" replace />;

  return (
    <main className="mx-auto max-w-sm space-y-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <AuthForm
        passwordAutoComplete="current-password"
        submitLabel="Sign in"
        pendingLabel="Signing in…"
        isPending={login.isPending}
        error={login.isError ? login.error.message : undefined}
        onSubmit={(details) => login.mutate(details)}
      />
      <p className="text-sm text-neutral-600">
        New here? Registering needs an invite link: open the one you were sent.
      </p>
    </main>
  );
}

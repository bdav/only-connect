import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { AuthForm } from '@/components/AuthForm';
import { trpc } from '@/lib/trpc';

/**
 * Registers through an invite link, `/register/<token>`. Without a token
 * only the administrator's email can register, which the API decides.
 */
export default function RegisterPage() {
  const { inviteToken } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = trpc.auth.me.useQuery();
  const inviteStatus = trpc.auth.inviteStatus.useQuery(
    { token: inviteToken ?? '' },
    { enabled: inviteToken !== undefined },
  );
  const register = trpc.auth.register.useMutation({
    onSuccess: async () => {
      // What's cached is from before signing in
      await queryClient.resetQueries();
      navigate('/');
    },
  });

  if (me.data?.user) return <Navigate to="/" replace />;

  let body;
  if (inviteToken !== undefined && inviteStatus.isPending) {
    body = <p className="text-neutral-600">Checking your invite…</p>;
  } else if (inviteToken !== undefined && !inviteStatus.data?.usable) {
    body = (
      <p>
        This invite link has been used, revoked or never existed. Ask for a new
        one, or{' '}
        <Link to="/login" className="underline">
          sign in
        </Link>
        .
      </p>
    );
  } else {
    body = (
      <>
        {inviteToken === undefined && (
          <p className="text-sm text-neutral-600">
            Registering needs an invite link. Ask whoever runs this site for
            one.
          </p>
        )}
        <AuthForm
          passwordAutoComplete="new-password"
          submitLabel="Register"
          pendingLabel="Registering…"
          isPending={register.isPending}
          error={register.isError ? register.error.message : undefined}
          onSubmit={(details) => register.mutate({ inviteToken, ...details })}
        />
      </>
    );
  }

  return (
    <main className="mx-auto max-w-sm space-y-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">Register</h1>
      {body}
      <p className="text-sm text-neutral-600">
        Already registered?{' '}
        <Link to="/login" className="underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}

import { trpc } from '@/lib/trpc';

function inviteLink(token: string) {
  return `${window.location.origin}/register/${token}`;
}

/** The administrator's single-use invite links: make, copy and revoke. */
export default function AdminInvitesPage() {
  const utils = trpc.useUtils();
  const unused = trpc.invites.listUnused.useQuery();
  const create = trpc.invites.create.useMutation({
    onSuccess: () => utils.invites.listUnused.invalidate(),
  });
  const revoke = trpc.invites.revoke.useMutation({
    onSuccess: () => utils.invites.listUnused.invalidate(),
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">Invites</h1>
      <p className="mt-2 text-neutral-600">
        Each link registers one person, then stops working.
      </p>
      <button
        type="button"
        onClick={() => create.mutate()}
        disabled={create.isPending}
        className="mt-4 rounded-md bg-neutral-900 px-4 py-2 text-white disabled:opacity-50"
      >
        Make an invite link
      </button>

      <h2 className="mt-8 text-lg font-semibold">Unused links</h2>
      {unused.isPending && <p className="mt-2 text-neutral-600">Loading…</p>}
      {unused.data?.length === 0 && (
        <p className="mt-2 text-neutral-600">None.</p>
      )}
      <ul className="mt-2 space-y-3">
        {unused.data?.map((invite) => (
          <li
            key={invite.id}
            className="flex flex-wrap items-center gap-3 rounded-md border border-neutral-200 p-3"
          >
            <code className="min-w-0 flex-1 break-all text-sm">
              {inviteLink(invite.token)}
            </code>
            <span className="text-sm text-neutral-600">
              Made {new Date(invite.createdAt).toLocaleDateString()}
            </span>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(inviteLink(invite.token))
              }
              className="rounded-md border border-neutral-300 px-3 py-1 text-sm"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={() => revoke.mutate({ id: invite.id })}
              disabled={revoke.isPending}
              className="rounded-md border border-red-300 px-3 py-1 text-sm text-red-700"
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

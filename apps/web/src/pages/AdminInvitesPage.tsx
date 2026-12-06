import { useEffect, useState } from 'react';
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
    // Wait for the list, so the link stays marked until it's gone
    onSuccess: () => utils.invites.listUnused.invalidate(),
  });
  const [copied, setCopied] = useState<{ id: string; ok: boolean } | null>(
    null,
  );

  // Says how copying went for a moment, then goes back to "Copy"
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy(invite: { id: string; token: string }) {
    try {
      await navigator.clipboard.writeText(inviteLink(invite.token));
      setCopied({ id: invite.id, ok: true });
    } catch {
      // The link is on the page to select by hand
      setCopied({ id: invite.id, ok: false });
    }
  }

  function copyLabel(id: string) {
    if (copied?.id !== id) return 'Copy';
    return copied.ok ? 'Copied' : "Couldn't copy";
  }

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
        className="mt-4 rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        {create.isPending ? 'Making a link…' : 'Make an invite link'}
      </button>

      <h2 className="mt-8 text-lg font-semibold">Unused links</h2>
      {unused.isPending && <p className="mt-2 text-neutral-600">Loading…</p>}
      {unused.data?.length === 0 && (
        <p className="mt-2 text-neutral-600">None.</p>
      )}
      <ul className="mt-2 space-y-3">
        {unused.data?.map((invite) => {
          const revoking =
            revoke.isPending && revoke.variables?.id === invite.id;
          return (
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
                onClick={() => void copy(invite)}
                className="w-28 rounded-md border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 active:bg-neutral-200"
              >
                {copyLabel(invite.id)}
              </button>
              <button
                type="button"
                onClick={() => revoke.mutate({ id: invite.id })}
                disabled={revoking}
                className="w-24 rounded-md border border-red-300 px-3 py-1 text-sm text-red-700 hover:bg-red-50 active:bg-red-100 disabled:opacity-60"
              >
                {revoking ? 'Revoking…' : 'Revoke'}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

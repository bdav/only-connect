import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminInvitesPage from './AdminInvitesPage';

const trpc = vi.hoisted(() => ({
  useUtils: vi.fn(),
  invites: {
    listUnused: { useQuery: vi.fn() },
    create: { useMutation: vi.fn() },
    revoke: { useMutation: vi.fn() },
  },
}));

vi.mock('@/lib/trpc', () => ({ trpc }));

const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  trpc.useUtils.mockReturnValue({
    invites: { listUnused: { invalidate: vi.fn() } },
  });
  trpc.invites.listUnused.useQuery.mockReturnValue({
    data: [{ id: 'invite-1', token: 'abc', createdAt: new Date() }],
    isPending: false,
  });
  trpc.invites.create.useMutation.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
  });
  trpc.invites.revoke.useMutation.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
  });
});

describe('AdminInvitesPage', () => {
  it('copies an invite link, and says so', async () => {
    // After userEvent.setup(), which installs jsdom's clipboard
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
    writeText.mockResolvedValue(undefined);
    render(<AdminInvitesPage />);

    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/register/abc`,
    );
    expect(
      await screen.findByRole('button', { name: 'Copied' }),
    ).toBeInTheDocument();
  });

  it('says so when the browser refuses to copy', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
    writeText.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    render(<AdminInvitesPage />);

    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(
      await screen.findByRole('button', { name: "Couldn't copy" }),
    ).toBeInTheDocument();
  });
});

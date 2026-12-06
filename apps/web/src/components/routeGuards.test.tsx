import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminRoute, ProtectedRoute } from './routeGuards';

const me = vi.hoisted(() => ({ useQuery: vi.fn() }));

vi.mock('@/lib/trpc', () => ({
  trpc: { auth: { me } },
}));

function signedInAs(user: { email: string; isAdmin: boolean } | null) {
  me.useQuery.mockReturnValue({
    data: { user: user && { id: 'user-1', ...user } },
    isPending: false,
  });
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>Sign-in page</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<p>My Games page</p>} />
          <Route element={<AdminRoute />}>
            <Route path="/admin/invites" element={<p>Invites page</p>} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  me.useQuery.mockReset();
});

describe('pages for signed-in users', () => {
  it('sends a signed-out visitor to sign in', () => {
    signedInAs(null);

    renderAt('/');

    expect(screen.getByText('Sign-in page')).toBeInTheDocument();
    expect(screen.queryByText('My Games page')).not.toBeInTheDocument();
  });

  it('shows a signed-in user the page', () => {
    signedInAs({ email: 'author@example.com', isAdmin: false });

    renderAt('/');

    expect(screen.getByText('My Games page')).toBeInTheDocument();
  });

  it('shows nothing while it checks who is signed in', () => {
    me.useQuery.mockReturnValue({ data: undefined, isPending: true });

    renderAt('/');

    expect(screen.queryByText('My Games page')).not.toBeInTheDocument();
    expect(screen.queryByText('Sign-in page')).not.toBeInTheDocument();
  });
});

describe('admin pages', () => {
  it('sends a user who is not the administrator to My Games', () => {
    signedInAs({ email: 'author@example.com', isAdmin: false });

    renderAt('/admin/invites');

    expect(screen.getByText('My Games page')).toBeInTheDocument();
    expect(screen.queryByText('Invites page')).not.toBeInTheDocument();
  });

  it('sends a signed-out visitor to sign in', () => {
    signedInAs(null);

    renderAt('/admin/invites');

    expect(screen.getByText('Sign-in page')).toBeInTheDocument();
  });

  it('shows the administrator the page', () => {
    signedInAs({ email: 'admin@example.com', isAdmin: true });

    renderAt('/admin/invites');

    expect(screen.getByText('Invites page')).toBeInTheDocument();
  });
});

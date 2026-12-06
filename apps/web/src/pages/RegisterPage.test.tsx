import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RegisterPage from './RegisterPage';

const auth = vi.hoisted(() => ({
  me: { useQuery: vi.fn() },
  inviteStatus: { useQuery: vi.fn() },
  register: { useMutation: vi.fn() },
}));

vi.mock('@/lib/trpc', () => ({ trpc: { auth } }));

const register = vi.fn();

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/register/:inviteToken" element={<RegisterPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.me.useQuery.mockReturnValue({ data: { user: null } });
  auth.register.useMutation.mockReturnValue({
    mutate: register,
    isPending: false,
    isError: false,
  });
});

describe('RegisterPage', () => {
  it('refuses an invite link that has been used, revoked or never existed', () => {
    auth.inviteStatus.useQuery.mockReturnValue({
      data: { usable: false },
      isPending: false,
    });

    renderAt('/register/spent-token');

    expect(
      screen.getByText(
        /this invite link has been used, revoked or never existed/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('registers through a usable invite link, sending its token', async () => {
    auth.inviteStatus.useQuery.mockReturnValue({
      data: { usable: true },
      isPending: false,
    });
    renderAt('/register/good-token');

    await userEvent.type(screen.getByLabelText('Email'), 'new@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'password123');
    await userEvent.click(screen.getByRole('button', { name: 'Register' }));

    expect(register).toHaveBeenCalledWith({
      inviteToken: 'good-token',
      email: 'new@example.com',
      password: 'password123',
    });
  });

  it('says registering needs an invite link when it has none', () => {
    auth.inviteStatus.useQuery.mockReturnValue({
      data: undefined,
      isPending: false,
    });

    renderAt('/register');

    expect(
      screen.getByText(/registering needs an invite link/i),
    ).toBeInTheDocument();
  });
});

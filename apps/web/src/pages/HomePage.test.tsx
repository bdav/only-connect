import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from './HomePage';

const healthCheck = vi.hoisted(() => ({
  useQuery: vi.fn(),
}));

vi.mock('@/lib/trpc', () => ({
  trpc: { healthCheck },
}));

describe('HomePage', () => {
  beforeEach(() => {
    healthCheck.useQuery.mockReset();
  });

  it('says the API is healthy, with the round types it knows', () => {
    healthCheck.useQuery.mockReturnValue({
      data: {
        ok: true,
        roundTypes: ['CONNECTIONS', 'SEQUENCES', 'WALL', 'MISSING_VOWELS'],
      },
      isPending: false,
      isError: false,
    });

    render(<HomePage />);

    expect(screen.getByText('API: healthy')).toBeInTheDocument();
    expect(
      screen.getByText(/the API knows 4 round types/i),
    ).toBeInTheDocument();
  });

  it('says so while the API is being checked', () => {
    healthCheck.useQuery.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
    });

    render(<HomePage />);

    expect(screen.getByText('API: checking…')).toBeInTheDocument();
  });

  it("says when the API can't be reached", () => {
    healthCheck.useQuery.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
    });

    render(<HomePage />);

    expect(screen.getByText('API: unreachable')).toBeInTheDocument();
  });

  it('lists the four round types from the game engine', () => {
    healthCheck.useQuery.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
    });

    render(<HomePage />);

    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['CONNECTIONS', 'SEQUENCES', 'WALL', 'MISSING_VOWELS']);
  });
});

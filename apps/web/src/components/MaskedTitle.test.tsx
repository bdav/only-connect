import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MaskedTitle } from './MaskedTitle';

describe('MaskedTitle', () => {
  it('hides a title until asked, then shows it with a way to hide it again', async () => {
    const user = userEvent.setup();
    render(
      <MaskedTitle
        title="Rocky planets"
        roundType="CONNECTIONS"
        codename="Frosty Toucan"
        showAll={false}
      />,
    );
    expect(screen.queryByText('Rocky planets')).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Show the title of Frosty Toucan' }),
    );
    expect(screen.getByText('Rocky planets')).toBeInTheDocument();

    // The shown title is itself the button that hides it
    await user.click(
      screen.getByRole('button', {
        name: 'Rocky planets. Hide the title of Frosty Toucan',
      }),
    );
    expect(screen.queryByText('Rocky planets')).not.toBeInTheDocument();
  });

  it('shows every title, with nothing to press, while all are shown', () => {
    render(
      <MaskedTitle
        title="Rocky planets"
        roundType="CONNECTIONS"
        codename="Frosty Toucan"
        showAll
      />,
    );

    expect(screen.getByText('Rocky planets')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('hides one shown on its own once all are shown and hidden again', async () => {
    const user = userEvent.setup();
    const title = (showAll: boolean) => (
      <MaskedTitle
        title="Rocky planets"
        roundType="CONNECTIONS"
        codename="Frosty Toucan"
        showAll={showAll}
      />
    );
    const { rerender } = render(title(false));
    await user.click(
      screen.getByRole('button', { name: 'Show the title of Frosty Toucan' }),
    );

    rerender(title(true));
    rerender(title(false));

    expect(screen.queryByText('Rocky planets')).not.toBeInTheDocument();
  });

  it('says what a question with no title yet is missing, with nothing to press', () => {
    render(
      <MaskedTitle
        title={null}
        roundType="CONNECTIONS"
        codename="Frosty Toucan"
        showAll={false}
      />,
    );

    expect(screen.getByText('No connection yet')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps a click to show it from also opening the row it sits in', async () => {
    const user = userEvent.setup();
    const openRow = vi.fn();
    render(
      <div onClick={openRow}>
        <MaskedTitle
          title="Rocky planets"
          roundType="CONNECTIONS"
          codename="Frosty Toucan"
          showAll={false}
        />
      </div>,
    );

    await user.click(
      screen.getByRole('button', { name: 'Show the title of Frosty Toucan' }),
    );

    expect(openRow).not.toHaveBeenCalled();
  });
});

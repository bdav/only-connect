import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TeamSetup } from './TeamSetup';

const onStart = vi.fn();
const onCancel = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});

function renderSetup({ starting = false, lastTeams = [] as string[] } = {}) {
  const user = userEvent.setup();
  render(
    <TeamSetup
      lastTeams={lastTeams}
      leftOut={[]}
      onStart={onStart}
      onCancel={onCancel}
      starting={starting}
    />,
  );
  return user;
}

const start = () => screen.getByRole('button', { name: 'Start playing' });

describe('TeamSetup', () => {
  it('starts cooperatively by default, with one team to name', async () => {
    const user = renderSetup();

    expect(screen.getByRole('radio', { name: /one team/ })).toBeChecked();
    const name = screen.getByRole('textbox', { name: 'Team name' });
    await user.clear(name);
    await user.type(name, 'The Quizzards');
    await user.click(start());

    expect(onStart).toHaveBeenCalledWith({
      competition: 'COOPERATIVE',
      teamNames: ['The Quizzards'],
    });
  });

  it('names two teams to compete', async () => {
    const user = renderSetup();

    await user.click(screen.getByRole('radio', { name: /two teams/ }));
    const second = screen.getByRole('textbox', { name: 'Team 2' });
    await user.clear(second);
    await user.type(second, ' Larks ');
    await user.click(start());

    expect(onStart).toHaveBeenCalledWith({
      competition: 'COMPETITIVE',
      teamNames: ['Team 1', 'Larks'],
    });
  });

  it("starts from the last session's teams, with names to suggest for the other way", async () => {
    const user = renderSetup({ lastTeams: ['Wrens', 'Finches'] });

    expect(screen.getByRole('radio', { name: /two teams/ })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Team 1' })).toHaveValue(
      'Wrens',
    );
    expect(screen.getByRole('textbox', { name: 'Team 2' })).toHaveValue(
      'Finches',
    );
    await user.click(screen.getByRole('radio', { name: /one team/ }));
    expect(screen.getByRole('textbox', { name: 'Team name' })).toHaveValue(
      'Everyone',
    );
    cleanup();

    renderSetup({ lastTeams: ['The Quizzards'] });
    expect(screen.getByRole('radio', { name: /one team/ })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Team name' })).toHaveValue(
      'The Quizzards',
    );
  });

  it('needs every team named, each differently', async () => {
    const user = renderSetup();
    await user.click(screen.getByRole('radio', { name: /two teams/ }));
    const first = screen.getByRole('textbox', { name: 'Team 1' });
    const second = screen.getByRole('textbox', { name: 'Team 2' });

    await user.clear(second);
    expect(screen.getByText('Name every team.')).toBeInTheDocument();
    expect(start()).toBeDisabled();

    await user.type(second, 'team 1');
    expect(
      screen.getByText('Give each team its own name.'),
    ).toBeInTheDocument();
    expect(start()).toBeDisabled();

    await user.clear(first);
    await user.type(first, 'Owls');
    expect(start()).toBeEnabled();
  });

  it('waits while the session starts', () => {
    renderSetup({ starting: true });

    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
  });

  it('can be closed without starting', async () => {
    const user = renderSetup();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
  });
});

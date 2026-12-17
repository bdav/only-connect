import { useState } from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SortableClues, type CluePlace } from './SortableClues';

const text = (value: string) => ({ kind: 'text' as const, text: value });

const sequencePlaces: CluePlace[] = [
  { label: 'Clue 1' },
  { label: 'Clue 2' },
  { label: 'Clue 3' },
  { label: '4th item', dashed: true },
];

const changes = vi.fn();

/** The row as an editor holds it, taking each change it makes. */
function Row({ places = sequencePlaces }: { places?: CluePlace[] }) {
  const [clues, setClues] = useState(
    ['Mercury', 'Venus', 'Earth', 'Mars'].slice(0, places.length).map(text),
  );
  return (
    <SortableClues
      clues={clues}
      places={places}
      onChange={(changed) => {
        changes(changed.map((clue) => clue.text));
        setClues(changed);
      }}
    />
  );
}

// jsdom lays nothing out, so each place is given a box of its own in a row,
// as the browser would, for dnd-kit to measure where a clue can move to
const realRect = Element.prototype.getBoundingClientRect;
beforeEach(() => {
  changes.mockClear();
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const place = this.closest('[data-place]');
    const index = Number(place?.getAttribute('data-place') ?? 0);
    return DOMRect.fromRect({ x: index * 120, y: 0, width: 100, height: 40 });
  };
});
afterEach(() => {
  Element.prototype.getBoundingClientRect = realRect;
});

/** Picks a clue up by its grip, moves it by the arrows given, and drops it. */
async function move(grip: string, ...arrows: string[]) {
  const user = userEvent.setup();
  screen.getByRole('button', { name: grip }).focus();
  await user.keyboard(' ');
  for (const arrow of arrows) await user.keyboard(`{${arrow}}`);
  await user.keyboard(' ');
  // dnd-kit hands focus back on the next frame
  await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
}

const placeLabels = () =>
  within(screen.getByRole('list')).getAllByText(/^(Clue \d|4th item)$/);
/** A place's frame, beneath its label, which stays put as clues move. */
const frameOf = (label: string) =>
  screen.getByText(label, { selector: 'label' }).nextElementSibling!;
/** Every clue's field, wherever it is. */
const fields = () =>
  screen.getAllByRole('textbox').map((field) => field.parentElement!);
const valueIn = (label: string) =>
  (screen.getByRole('textbox', { name: label }) as HTMLInputElement).value;

it('moves a clue to another place from the keyboard, the places keeping their labels', async () => {
  render(<Row />);

  await move('Move clue 1', 'ArrowRight');

  expect(changes).toHaveBeenLastCalledWith([
    'Venus',
    'Mercury',
    'Earth',
    'Mars',
  ]);
  expect(placeLabels().map((label) => label.textContent)).toEqual([
    'Clue 1',
    'Clue 2',
    'Clue 3',
    '4th item',
  ]);
  expect(valueIn('Clue 1')).toBe('Venus');
  expect(valueIn('Clue 2')).toBe('Mercury');
});

it("keeps a Connections question's 4 labels in their places too", async () => {
  render(
    <Row
      places={[1, 2, 3, 4].map((number) => ({ label: `Clue ${number}` }))}
    />,
  );

  await move('Move clue 4', 'ArrowLeft');

  expect(placeLabels().map((label) => label.textContent)).toEqual([
    'Clue 1',
    'Clue 2',
    'Clue 3',
    'Clue 4',
  ]);
  expect(valueIn('Clue 3')).toBe('Mars');
  expect(valueIn('Clue 4')).toBe('Earth');
  expect(frameOf('Clue 4')).not.toHaveClass('border-dashed');
});

it('moves any clue into the last place, and the one there out of it', async () => {
  render(<Row />);

  await move('Move clue 3', 'ArrowRight');

  expect(valueIn('4th item')).toBe('Earth');
  expect(valueIn('Clue 3')).toBe('Mars');
  expect(
    screen.getByRole('button', { name: 'Move 4th item' }),
  ).toBeInTheDocument();
});

it('says where a moved clue was dropped, by its place', async () => {
  render(<Row />);

  await move('Move clue 2', 'ArrowRight', 'ArrowRight');

  expect(changes).toHaveBeenLastCalledWith([
    'Mercury',
    'Earth',
    'Mars',
    'Venus',
  ]);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Venus dropped into 4th item.',
  );
});

it('keeps the focus on the grip of the clue moved, in its new place', async () => {
  render(<Row />);

  await move('Move clue 1', 'ArrowRight');

  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Move clue 2' }),
  );
});

it("frames the 4th item's place dashed, never a clue's field", async () => {
  render(<Row />);

  expect(frameOf('4th item')).toHaveClass('border-dashed');
  expect(frameOf('Clue 3')).not.toHaveClass('border-dashed');
  for (const field of fields()) expect(field).not.toHaveClass('border-dashed');

  await move('Move clue 3', 'ArrowRight');

  expect(frameOf('4th item')).toHaveClass('border-dashed');
  for (const field of fields()) expect(field).not.toHaveClass('border-dashed');
});

describe('while a clue is moved', () => {
  /** Picks a clue up by its grip and moves it, without dropping it. */
  async function hold(grip: string, ...arrows: string[]) {
    const user = userEvent.setup();
    screen.getByRole('button', { name: grip }).focus();
    await user.keyboard(' ');
    for (const arrow of arrows) await user.keyboard(`{${arrow}}`);
  }
  const box = (label: string) =>
    screen.getByRole('textbox', { name: label }).parentElement!;
  const place = (label: string) => box(label).parentElement!;

  afterEach(() => vi.unstubAllGlobals());

  it('lifts it, and outlines the place it would drop into', async () => {
    render(<Row />);

    await hold('Move clue 1', 'ArrowRight');

    expect(box('Clue 1')).toHaveClass('shadow-lg');
    expect(place('Clue 2')).toHaveClass('outline-2');
    expect(place('Clue 1')).not.toHaveClass('outline-2');
    expect(place('Clue 3')).not.toHaveClass('outline-2');
  });

  it('keeps the dashed frame still on its place, as clues are dragged into it or out of it', async () => {
    render(<Row />);
    await hold('Move clue 1', 'ArrowRight', 'ArrowRight', 'ArrowRight');
    expect(frameOf('4th item')).toHaveClass('border-dashed');
    for (const field of fields())
      expect(field).not.toHaveClass('border-dashed');
    cleanup();

    render(<Row />);
    await hold('Move 4th item', 'ArrowLeft');
    expect(frameOf('4th item')).toHaveClass('border-dashed');
    expect(frameOf('Clue 3')).not.toHaveClass('border-dashed');
    for (const field of fields())
      expect(field).not.toHaveClass('border-dashed');
  });

  it('slides the others aside, or moves them at once with reduced motion', async () => {
    render(<Row />);
    await hold('Move clue 1', 'ArrowRight');
    expect(box('Clue 2').style.transition).not.toBe('');
    cleanup();

    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }));
    render(<Row />);
    await hold('Move clue 1', 'ArrowRight');
    expect(box('Clue 2').style.transition).toBe('');
  });
});

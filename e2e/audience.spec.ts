import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { PRESENTER_LOGIN } from './presenter.js';

// The seed's game: its first question, the planets
const clues = ['Mercury', 'Venus', 'Earth', 'Mars'];
const connection = 'Rocky planets';
const explanation = 'The four inner planets of the Solar System';

// A reveal reaches the audience within a second (#7)
const promptly = { timeout: 1_000 };

/** The team setup, opened in its dialog from a game's page. */
async function openTeams(presenter: Page) {
  await presenter.getByRole('button', { name: 'Start session' }).click();
  return presenter.getByRole('form', { name: 'Teams' });
}

/**
 * The seed's dev user, signed in, starting a session of one of the seed's
 * games, its first unless said, with two teams competing: the Owls and the
 * Larks.
 */
async function startSession(browser: Browser, gameId = 'seed-game') {
  const context = await browser.newContext({ storageState: PRESENTER_LOGIN });
  const presenter = await context.newPage();
  await presenter.goto(`/games/${gameId}`);
  const teams = await openTeams(presenter);
  await teams.getByRole('radio', { name: /two teams/ }).check();
  await teams.getByRole('textbox', { name: 'Team 1' }).fill('Owls');
  await teams.getByRole('textbox', { name: 'Team 2' }).fill('Larks');
  await teams.getByRole('button', { name: 'Start playing' }).click();
  await expect(
    presenter.getByRole('heading', { name: 'Quizmaster view' }),
  ).toBeVisible();
  return presenter;
}

/** The identifier the presenter shows, such as frosty-toucan. */
async function audienceIdentifier(presenter: Page) {
  const link = presenter.getByRole('region', { name: 'Audience view' });
  const shown = await link.textContent();
  return /\/watch\/([a-z]+-[a-z]+)/.exec(shown ?? '')![1]!;
}

/** "Frosty Toucan", as a guest might type frosty-toucan on a TV remote. */
const typedOnATv = (identifier: string) =>
  identifier
    .split('-')
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ');

test('the audience follows the presenter, and sees nothing hidden', async ({
  browser,
}) => {
  const presenter = await startSession(browser);
  const identifier = await audienceIdentifier(presenter);

  // A context of its own, so the audience is signed out
  const audience = await (await browser.newContext()).newPage();
  const sent: string[] = [];
  const cdp = await audience.context().newCDPSession(audience);
  await cdp.send('Network.enable');
  cdp.on('Network.eventSourceMessageReceived', ({ data }) => sent.push(data));
  const apiCalls: string[] = [];
  audience.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/trpc/')) apiCalls.push(url.pathname);
  });

  await audience.goto(`/watch/${typedOnATv(identifier)}`);
  await expect(audience).toHaveURL(`/watch/${identifier}`);
  await expect(audience.getByText('Question 1 of 2')).toBeVisible();
  const audienceClues = audience.getByRole('list', { name: 'Clues' });
  const audienceConnection = audience.getByRole('region', {
    name: 'Connection',
  });

  await presenter
    .getByRole('button', { name: 'Show clues and answers' })
    .click();
  await presenter.getByRole('button', { name: 'Reveal clue 1' }).click();
  await expect(audienceClues.getByText('Mercury')).toBeVisible(promptly);

  await presenter.getByRole('button', { name: 'Clue 1: Mercury' }).click();
  await expect(audienceClues.getByText('Mercury')).toBeHidden(promptly);

  await presenter.getByRole('button', { name: 'Reveal clue 1' }).click();
  await presenter.getByRole('button', { name: 'Reveal clue 2' }).click();
  await expect(audienceClues.getByText('Venus')).toBeVisible(promptly);

  // Up to now, the connection was never sent, nor any clue still hidden
  const beforeTheConnection = sent.join('\n');
  expect(beforeTheConnection).toContain('Venus');
  expect(beforeTheConnection).not.toContain(connection);
  expect(await audience.content()).not.toContain(connection);

  await presenter
    .getByRole('button', { name: `Connection: ${connection}` })
    .click();
  await expect(audienceConnection).toHaveText(connection, promptly);
  await presenter
    .getByRole('button', { name: `Connection: ${connection}` })
    .click();
  await expect(audienceConnection).toHaveText('', promptly);

  const everythingSent = sent.join('\n');
  for (const hidden of [clues[2]!, clues[3]!, explanation]) {
    expect(everythingSent).not.toContain(hidden);
    expect(await audience.content()).not.toContain(hidden);
  }
  // The audience only watches: no controls, and no other procedure called
  await expect(audience.getByRole('button')).toHaveCount(0);
  await expect(audience.getByRole('link')).toHaveCount(0);
  await expect(audience.getByRole('textbox')).toHaveCount(0);
  expect(new Set(apiCalls)).toEqual(new Set(['/trpc/sessions.watch']));
});

test('a new audience link cuts off the old one', async ({ browser }) => {
  const presenter = await startSession(browser);
  const old = await audienceIdentifier(presenter);
  const audience = await (await browser.newContext()).newPage();
  await audience.goto(`/watch/${old}`);
  await expect(audience.getByText('Question 1 of 2')).toBeVisible();

  const link = presenter.getByRole('region', { name: 'Audience view' });
  await link.getByRole('button', { name: 'New link' }).click();
  await link.getByRole('button', { name: 'Make a new link' }).click();
  await expect(link).not.toContainText(old);

  await expect(audience.getByText(/No quiz is showing/)).toBeVisible();
  const identifier = await audienceIdentifier(presenter);
  await audience.goto(`/watch/${identifier}`);
  await expect(audience.getByText('Question 1 of 2')).toBeVisible();
});

test('a right answer after 2 clues scores 3, on the audience screen too', async ({
  browser,
}) => {
  const presenter = await startSession(browser);
  const identifier = await audienceIdentifier(presenter);
  const audience = await (await browser.newContext()).newPage();
  await audience.goto(`/watch/${identifier}`);
  const audienceScores = audience.getByRole('region', { name: 'Scores' });
  await expect(audienceScores).toContainText('Owls');
  await expect(audienceScores).toContainText('Larks');

  await presenter
    .getByRole('button', { name: 'Show clues and answers' })
    .click();
  await presenter.getByRole('button', { name: 'Reveal clue 1' }).click();
  const scores = presenter.getByRole('region', { name: 'Scores' });
  const owls = scores.getByRole('group', { name: 'Owls' });
  const larks = scores.getByRole('group', { name: 'Larks' });
  await owls.getByRole('button', { name: 'Wrong' }).click();
  await expect(owls).toContainText('Wrong this question');
  await presenter.getByRole('button', { name: 'Reveal clue 2' }).click();
  await larks.getByRole('button', { name: 'Right +3' }).click();

  await expect(larks).toContainText('Right this question, +3');
  await expect(
    audienceScores.getByRole('listitem').filter({ hasText: 'Larks' }),
  ).toHaveText(/Larks\s*3/, promptly);
  await expect(
    audienceScores.getByRole('listitem').filter({ hasText: 'Owls' }),
  ).toHaveText(/Owls\s*0/);
  // Judging never gives the connection away; the host reveals it
  expect(await audience.content()).not.toContain(connection);
});

test('undoing a judgement, then a correction, restores the scores on both screens', async ({
  browser,
}) => {
  const presenter = await startSession(browser);
  const identifier = await audienceIdentifier(presenter);
  const audience = await (await browser.newContext()).newPage();
  await audience.goto(`/watch/${identifier}`);
  const audienceOwls = audience
    .getByRole('region', { name: 'Scores' })
    .getByRole('listitem')
    .filter({ hasText: 'Owls' });
  await expect(audienceOwls).toHaveText(/Owls\s*0/);

  await presenter
    .getByRole('button', { name: 'Show clues and answers' })
    .click();
  await presenter.getByRole('button', { name: 'Reveal clue 1' }).click();
  const scores = presenter.getByRole('region', { name: 'Scores' });
  const owls = scores.getByRole('group', { name: 'Owls' });
  const decisions = scores.getByRole('list', {
    name: 'Recent scoring decisions',
  });
  const undo = scores.getByRole('button', { name: 'Undo' });

  await owls
    .getByRole('spinbutton', { name: 'Correction for Owls' })
    .fill('-2');
  await owls.getByRole('button', { name: 'Make correction' }).click();
  await expect(audienceOwls).toHaveText(/Owls\s*-2/, promptly);
  await owls.getByRole('button', { name: 'Right +5' }).click();
  await expect(audienceOwls).toHaveText(/Owls\s*3/, promptly);
  await expect(decisions.getByRole('listitem')).toHaveText([
    /Owls: right, \+5/,
    /Owls: correction, −2/,
  ]);

  await undo.click();
  await expect(audienceOwls).toHaveText(/Owls\s*-2/, promptly);
  await expect(owls).toContainText('-2');
  await expect(owls).not.toContainText('Right this question');
  await expect(decisions.getByRole('listitem')).toHaveText([
    /Owls: correction, −2/,
  ]);

  await undo.click();
  await expect(audienceOwls).toHaveText(/Owls\s*0/, promptly);
  await expect(undo).toBeDisabled();
  // Only the scores went back: the clue is still out
  await expect(audience.getByRole('list', { name: 'Clues' })).toContainText(
    'Mercury',
  );
});

/**
 * When a screen's timer showed each thing it has, from now on, by this
 * test's clock, so neither screen's own clock matters.
 */
async function timerShownAt(page: Page) {
  const shownAt = new Map<string, number>();
  await page.exposeFunction('timerShows', (shown: string) => {
    if (!shownAt.has(shown)) shownAt.set(shown, Date.now());
  });
  await page.getByRole('timer').evaluate((timer) => {
    const { timerShows } = window as unknown as {
      timerShows: (shown: string) => void;
    };
    new MutationObserver(() => timerShows(timer.textContent ?? '')).observe(
      timer,
      { characterData: true, childList: true, subtree: true },
    );
  });
  return shownAt;
}

test("a 40-second timer counts down in step on both screens, to time's up, though the audience's clock is wrong", async ({
  browser,
}) => {
  const presenter = await startSession(browser);
  const identifier = await audienceIdentifier(presenter);
  const audience = await (await browser.newContext()).newPage();
  // Runs on from there, 7 minutes fast
  await audience.clock.install({ time: Date.now() + 7 * 60_000 });
  await audience.goto(`/watch/${identifier}`);
  await expect(audience.getByText('Question 1 of 2')).toBeVisible();
  const audienceTimer = audience.getByRole('timer');
  await expect(audienceTimer).toHaveCount(0);

  const controls = presenter.getByRole('region', { name: 'Timer' });
  const press = (name: string) =>
    controls.getByRole('button', { name, exact: true }).click();
  await expect(controls.getByRole('timer')).toHaveText('0:40');
  await press('Start');
  await expect(audienceTimer).toHaveText(/0:(40|39)/, promptly);

  const onPresenter = await timerShownAt(presenter);
  const onAudience = await timerShownAt(audience);
  for (const second of ['0:38', '0:37', '0:36']) {
    for (const shownAt of [onPresenter, onAudience]) {
      await expect.poll(() => shownAt.has(second)).toBe(true);
    }
    const apart = onAudience.get(second)! - onPresenter.get(second)!;
    expect(Math.abs(apart), `apart at ${second}`).toBeLessThan(500);
  }

  await press('Pause');
  await expect(controls.getByRole('button', { name: 'Resume' })).toBeVisible();
  const paused = await controls.getByRole('timer').textContent();
  await expect(audienceTimer).toHaveText(paused!, promptly);
  await press('Reset');
  await expect(audienceTimer).toHaveText('0:40', promptly);
  await controls.getByRole('spinbutton', { name: 'Seconds left' }).fill('2');
  await press('Set');
  await expect(audienceTimer).toHaveText('0:02', promptly);

  await press('Resume');
  await expect(controls.getByRole('timer')).toHaveText("Time's up");
  await expect(audienceTimer).toHaveText("Time's up", promptly);
});

test('a game plays across its rounds, out of order and to a finish, then is played again', async ({
  browser,
}) => {
  const presenter = await startSession(browser);
  const identifier = await audienceIdentifier(presenter);
  const sessionPath = new URL(presenter.url()).pathname;
  const audience = await (await browser.newContext()).newPage();
  await audience.goto(`/watch/${identifier}`);
  await expect(audience.getByText(/Round 1.*Question 1 of 2/)).toBeVisible();
  const audienceClues = audience.getByRole('list', { name: 'Clues' });
  const press = (name: string | RegExp) =>
    presenter.getByRole('button', { name }).click();

  // The first question is left partway, with a clue and its connection out
  await press('Show clues and answers');
  await press('Reveal clue 1');
  await presenter
    .getByRole('group', { name: 'Owls' })
    .getByRole('button', { name: 'Right +5' })
    .click();
  await press(`Connection: ${connection}`);
  await press(/Seed Beta/);
  await expect(audience.getByText(/Round 1.*Question 2 of 2/)).toBeVisible(
    promptly,
  );
  await expect(audienceClues).not.toContainText('Mercury');

  // Skipping a round's last question moves into the next round
  await press('Skip');
  await expect(audience.getByText(/Round 2.*Question 1 of 1/)).toBeVisible(
    promptly,
  );
  const round1 = presenter.getByRole('list', { name: 'Round 1: Connections' });
  await expect(round1.getByRole('listitem')).toHaveText([
    /Seed Alpha.*Completed/,
    /Seed Beta.*Skipped/,
  ]);

  // Back to the first, as it was left on both screens
  await press(/Seed Alpha/);
  await expect(audienceClues.getByText('Mercury')).toBeVisible(promptly);
  await expect(audienceClues.getByText('Venus')).toHaveCount(0);
  await expect(audience.getByRole('region', { name: 'Connection' })).toHaveText(
    connection,
  );
  await expect(
    presenter.getByRole('button', { name: 'Reveal clue 2' }),
  ).toBeVisible();

  // The main button finishes after the last question
  await press(/Seed Gamma/);
  for (const clue of [1, 2, 3, 4]) await press(`Reveal clue ${clue}`);
  await press('Reveal connection');
  const finish = presenter.getByRole('button', { name: 'Finish', exact: true });
  const confirming = presenter.getByRole('dialog', {
    name: 'Finish the session?',
  });
  await finish.click();
  // Not on the button that can't be undone
  await expect(
    confirming.getByRole('button', { name: 'Cancel' }),
  ).toBeFocused();
  await presenter.keyboard.press('Escape');
  await expect(confirming).toHaveCount(0);
  await expect(finish).toBeFocused();
  await finish.click();
  await confirming.getByRole('button', { name: 'Finish session' }).click();
  await expect(presenter.getByText('Finished · Completed')).toBeVisible();
  const finalScores = audience.getByRole('heading', { name: 'Final scores' });
  await expect(finalScores).toBeVisible(promptly);
  await expect(
    audience.getByRole('region', { name: 'Scores' }).getByRole('listitem'),
  ).toHaveText([/Owls\s*5/, /Larks\s*0/]);

  // Played again from its game's page
  await presenter.getByRole('link', { name: 'Seeded game' }).click();
  const listedAt = (path: string) =>
    presenter
      .getByRole('region', { name: 'Sessions' })
      .getByRole('listitem')
      .filter({ has: presenter.locator(`a[href="${path}"]`) });
  await expect(listedAt(sessionPath)).toContainText(
    /Completed.*Owls 5 · Larks 0/,
  );
  // The setup takes the focus, and gives it back however it's cancelled
  const startAgain = presenter.getByRole('button', { name: 'Start session' });
  const dialog = presenter.getByRole('dialog', { name: 'Start a session' });
  for (const cancel of [
    () => dialog.getByRole('button', { name: 'Cancel' }).click(),
    () => presenter.keyboard.press('Escape'),
    () => presenter.mouse.click(5, 5),
  ]) {
    const form = await openTeams(presenter);
    await expect(form.locator(':focus')).toBeVisible();
    await cancel();
    await expect(dialog).toHaveCount(0);
    await expect(startAgain).toBeFocused();
  }
  const teams = await openTeams(presenter);
  await teams.getByRole('radio', { name: /two teams/ }).check();
  await teams.getByRole('button', { name: 'Start playing' }).click();
  await expect(
    presenter.getByRole('heading', { name: 'Quizmaster view' }),
  ).toBeVisible();
  const againPath = new URL(presenter.url()).pathname;
  expect(againPath).not.toBe(sessionPath);
  const again = await audienceIdentifier(presenter);
  expect(again).not.toBe(identifier);
  const audienceAgain = await audience.context().newPage();
  await audienceAgain.goto(`/watch/${again}`);
  await expect(
    audienceAgain.getByText(/Round 1.*Question 1 of 2/),
  ).toBeVisible();
  const cluesAgain = audienceAgain.getByRole('list', { name: 'Clues' });
  await expect(cluesAgain).not.toContainText('Mercury');
  await press('Show clues and answers');
  await press('Reveal clue 1');
  await expect(cluesAgain.getByText('Mercury')).toBeVisible(promptly);

  // Played in order this time, from one round into the next
  await press(/Seed Beta/);
  for (const clue of [1, 2, 3, 4]) await press(`Reveal clue ${clue}`);
  await press('Reveal connection');
  await press('Next round');
  await expect(audienceAgain.getByText(/Round 2.*Question 1 of 1/)).toBeVisible(
    promptly,
  );
  await press('Reveal clue 1');

  // The new one can be resumed, and the first still has its result
  await presenter.getByRole('link', { name: 'Seeded game' }).click();
  await expect(listedAt(sessionPath)).toContainText(
    /Completed.*Owls 5 · Larks 0/,
  );
  await listedAt(againPath)
    .getByRole('link', { name: /Resume/ })
    .click();
  await press('Show clues and answers');
  await expect(
    presenter.getByRole('button', { name: 'Reveal clue 2' }),
  ).toBeVisible();
  await audience.reload();
  await expect(finalScores).toBeVisible();
});

/** A timer's face, such as 0:37, in seconds. */
function inSeconds(shown: string | null) {
  const [minutes, seconds] = (shown ?? '').split(':').map(Number);
  return minutes! * 60 + seconds!;
}

test('a presenter closed partway through a wall reopens paused as last saved, plays on to a finish, then the game is played again', async ({
  browser,
}) => {
  const presenter = await startSession(browser, 'seed-wall-game');
  const identifier = await audienceIdentifier(presenter);
  const sessionPath = new URL(presenter.url()).pathname;
  const audience = await (await browser.newContext()).newPage();
  await audience.goto(`/watch/${identifier}`);
  await expect(audience.getByText(/Round 1.*Question 1 of 1/)).toBeVisible();
  const audienceScores = audience
    .getByRole('region', { name: 'Scores' })
    .getByRole('listitem');
  const audienceTimer = audience.getByRole('timer');
  const audienceTiles = audience.getByRole('list', { name: 'Tiles' });
  const press = (name: string | RegExp) =>
    presenter.getByRole('button', { name, exact: true }).click();

  // A clue revealed and points awarded on the Connections question
  await press('Show clues and answers');
  await press('Reveal clue 1');
  await expect(audience.getByRole('list', { name: 'Clues' })).toContainText(
    'Io',
    promptly,
  );
  const larks = presenter.getByRole('group', { name: 'Larks' });
  await larks.getByRole('spinbutton', { name: 'Points for Larks' }).fill('2');
  await larks.getByRole('button', { name: 'Award' }).click();
  await expect(audienceScores).toHaveText([/Owls\s*0/, /Larks\s*2/], promptly);

  // On to the wall, which the Owls play: shown, it starts its 2:30
  await presenter.getByRole('button', { name: /Seed Epsilon/ }).click();
  await expect(audience.getByText(/Round 2: Connecting Wall/)).toBeVisible(
    promptly,
  );
  await press('Owls play the wall');
  await expect(audience.getByText('Owls play the wall')).toBeVisible(promptly);
  await press('Show the wall');
  await expect(audienceTiles.getByRole('listitem')).toHaveCount(16, promptly);
  const timer = presenter.getByRole('region', { name: 'Timer' });
  await expect(timer.getByRole('timer')).toHaveText('2:27', {
    timeout: 5_000,
  });

  // Two groups found, so 3 lives, then a wrong four costs one, and a tile
  // is left selected: the last save before the presenter closes
  const tiles = presenter.getByRole('group', { name: 'Tiles to group' });
  for (const text of ['Trent', 'Severn', 'Thames', 'Tyne']) {
    await tiles.getByRole('button', { name: text, exact: true }).click();
  }
  await expect(presenter.getByRole('group', { name: 'Group 1' })).toBeVisible();
  for (const text of ['John', 'Stephen', 'Harold', 'Alfred']) {
    await tiles.getByRole('button', { name: text, exact: true }).click();
  }
  await expect(presenter.getByRole('group', { name: 'Group 2' })).toBeVisible();
  for (const text of ['Lump', 'Cheap', 'Brie', 'Edam']) {
    await tiles.getByRole('button', { name: text, exact: true }).click();
  }
  await expect(
    presenter.getByText('1 failed attempt · 2 lives left'),
  ).toBeVisible();
  await tiles.getByRole('button', { name: 'Melon', exact: true }).click();
  await expect(audienceTiles).toContainText('Melon, selected', promptly);
  const lastSaved = inSeconds(await timer.getByRole('timer').textContent());

  const signedIn = presenter.context();
  await presenter.close();
  // The audience's countdown runs on meanwhile
  await expect
    .poll(async () => inSeconds(await audienceTimer.textContent()), {
      timeout: 10_000,
    })
    .toBeLessThanOrEqual(lastSaved - 3);

  const reopened = await signedIn.newPage();
  await reopened.goto(sessionPath);
  const timerAgain = reopened.getByRole('region', { name: 'Timer' });
  await expect(timerAgain).toContainText('Paused when this page reopened');
  const paused = (await timerAgain.getByRole('timer').textContent())!;
  expect(Math.abs(inSeconds(paused) - lastSaved)).toBeLessThanOrEqual(1);
  await expect(audienceTimer).toHaveText(paused, promptly);
  // And stays there on both screens until the host resumes
  await reopened.waitForTimeout(1_500);
  await expect(timerAgain.getByRole('timer')).toHaveText(paused);
  await expect(audienceTimer).toHaveText(paused);
  // Everything else as last saved, on both screens: the scores, the groups
  // found, the selection, the mistakes and lives
  await reopened
    .getByRole('button', { name: 'Show clues and answers' })
    .click();
  await expect(
    reopened.getByRole('region', { name: 'Scores' }).getByRole('group'),
  ).toHaveText([/Owls.*2/, /Larks.*2/]);
  await expect(audienceScores).toHaveText([/Owls\s*2/, /Larks\s*2/]);
  for (const screen of [reopened, audience]) {
    await expect(screen.getByRole('group', { name: 'Group 1' })).toContainText(
      /Trent.*Severn.*Thames.*Tyne/,
    );
    await expect(screen.getByRole('group', { name: 'Group 2' })).toContainText(
      /John.*Stephen.*Harold.*Alfred/,
    );
    await expect(screen.getByRole('group', { name: 'Group 3' })).toHaveCount(0);
  }
  await expect(
    reopened
      .getByRole('group', { name: 'Tiles to group' })
      .getByRole('button', { pressed: true }),
  ).toHaveText(['Melon']);
  await expect(
    reopened.getByText('1 failed attempt · 2 lives left'),
  ).toBeVisible();
  await expect(audienceTiles.getByRole('listitem')).toHaveCount(8);
  await expect(audienceTiles).toContainText('Melon, selected');
  await expect(audience.getByText('2 lives left')).toBeVisible();
  await expect(audience.getByText('1 failed attempt')).toBeVisible();
  await expect(
    reopened
      .getByRole('list', { name: 'Round 1: Connections' })
      .getByRole('listitem'),
  ).toHaveText([/Seed Delta.*Completed/]);
  await expect(
    reopened
      .getByRole('list', { name: 'Round 2: Connecting Wall' })
      .getByRole('listitem'),
  ).toHaveText([/Seed Epsilon.*Now/]);

  // Resumed, it counts down from there, then the session is finished
  await timerAgain.getByRole('button', { name: 'Resume' }).click();
  await expect(timerAgain).not.toContainText('Paused when this page reopened');
  await expect
    .poll(async () => inSeconds(await audienceTimer.textContent()))
    .toBeLessThan(inSeconds(paused));

  // The Owls find a third group, which resolves the fourth, 1 point each
  const tilesAgain = reopened.getByRole('group', { name: 'Tiles to group' });
  for (const text of ['Lump', 'Cheap', 'Mile']) {
    await tilesAgain.getByRole('button', { name: text, exact: true }).click();
  }
  await expect(audienceScores).toHaveText([/Owls\s*4/, /Larks\s*2/], promptly);
  // Then name each connection in its row, which reveals it to the room, the
  // 4th right completing the bonus
  const audienceGroup = (name: string) =>
    audience.getByRole('group', { name, exact: true });
  for (const [row, connection, points] of [
    ['Group 1', 'Rivers', '+1'],
    ['Group 2', 'Kings', '+1'],
    ['Group 3', 'Fruit anagrams', '+1'],
    ['Group 4', 'Cheeses', '+3'],
  ] as const) {
    const named = reopened.getByRole('group', { name: row, exact: true });
    await expect(audienceGroup(row)).not.toContainText(connection);
    await named.getByRole('button', { name: `Correct ${points}` }).click();
    await expect(named).toContainText(`Named right, ${points}`);
    await expect(audienceGroup(row)).toContainText(connection, promptly);
  }
  await expect(audienceScores).toHaveText([/Owls\s*10/, /Larks\s*2/], promptly);
  // Undoing that judgement takes the bonus with it, leaving Cheeses out
  await reopened
    .getByRole('region', { name: 'Scores' })
    .getByRole('button', { name: 'Undo' })
    .first()
    .click();
  await expect(audienceScores).toHaveText([/Owls\s*7/, /Larks\s*2/], promptly);
  await expect(audienceGroup('Group 4')).toContainText('Cheeses');

  // The clue revealed before the wall is still out, and only it, on both
  // screens
  await reopened.getByRole('button', { name: /Seed Delta/ }).click();
  await expect(
    reopened.getByRole('list', { name: 'Clues' }).getByRole('listitem'),
  ).toHaveText([
    /Io.*Revealed/,
    /Europa.*Hidden/,
    /Ganymede.*Hidden/,
    /Callisto.*Hidden/,
  ]);
  const audienceClues = audience.getByRole('list', { name: 'Clues' });
  await expect(audienceClues).toContainText('Io', promptly);
  await expect(audienceClues).not.toContainText('Europa');
  await reopened.getByRole('button', { name: 'Finish session' }).click();
  await reopened
    .getByRole('dialog', { name: 'Finish the session?' })
    .getByRole('button', { name: 'Finish session' })
    .click();
  await expect(reopened.getByText('Finished · Completed')).toBeVisible();
  await expect(
    audience.getByRole('heading', { name: 'Final scores' }),
  ).toBeVisible(promptly);
  await expect(audienceScores).toHaveText([/Owls\s*7/, /Larks\s*2/]);

  // Played again, leaving the first one's result as it was
  const first = /Completed.*Owls 7 · Larks 2/;
  const listedAt = (path: string) =>
    reopened
      .getByRole('region', { name: 'Sessions' })
      .getByRole('listitem')
      .filter({ has: reopened.locator(`a[href="${path}"]`) });
  await reopened.getByRole('link', { name: 'Seeded wall game' }).click();
  await expect(listedAt(sessionPath)).toContainText(first);
  const teams = await openTeams(reopened);
  await teams.getByRole('radio', { name: /two teams/ }).check();
  await teams.getByRole('button', { name: 'Start playing' }).click();
  await expect(
    reopened.getByRole('heading', { name: 'Quizmaster view' }),
  ).toBeVisible();
  const againPath = new URL(reopened.url()).pathname;
  expect(againPath).not.toBe(sessionPath);
  await reopened
    .getByRole('button', { name: 'Show clues and answers' })
    .click();
  await reopened.getByRole('button', { name: 'Reveal clue 1' }).click();
  await reopened.getByRole('link', { name: 'Seeded wall game' }).click();
  await expect(listedAt(sessionPath)).toContainText(first);
  await expect(listedAt(againPath)).toContainText(/Unfinished/);
});

/**
 * A network between screens and the API that the test can drop, as
 * Playwright's own going offline leaves an open subscription be.
 */
async function networkToTheApi(...screens: Page[]) {
  const apiPort = Number(process.env.PORT) || 3002;
  const open = new Set<Socket>();
  let up = true;
  const network = createServer((screen) => {
    if (!up) return void screen.destroy();
    const api = connect(apiPort, '127.0.0.1');
    for (const [from, to] of [
      [screen, api],
      [api, screen],
    ] as const) {
      open.add(from);
      from.pipe(to);
      // One end going takes the other with it
      from.on('error', () => {});
      from.on('close', () => {
        open.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((listening) =>
    network.listen(0, '127.0.0.1', listening),
  );
  const { port } = network.address() as AddressInfo;
  for (const screen of screens) {
    await screen.route('**/trpc/**', (route) => {
      const url = new URL(route.request().url());
      url.port = String(port);
      return route.continue({ url: url.href });
    });
  }
  return {
    drop: () => {
      up = false;
      for (const socket of open) socket.destroy();
    },
    restore: () => {
      up = true;
    },
    close: () => {
      for (const socket of open) socket.destroy();
      network.close();
    },
  };
}

test('both screens come back by themselves once a dropped network does, with nothing taken twice', async ({
  browser,
}) => {
  const presenter = await startSession(browser);
  const identifier = await audienceIdentifier(presenter);
  const audience = await (await browser.newContext()).newPage();
  const network = await networkToTheApi(presenter, audience);
  await presenter.reload();
  await audience.goto(`/watch/${identifier}`);
  const audienceClues = audience.getByRole('list', { name: 'Clues' });
  const main = (name: string) => presenter.getByRole('button', { name });
  const banner = presenter.getByText('Reconnecting, controls paused');
  const indicator = audience.getByText('Reconnecting…');
  await main('Show clues and answers').click();
  await main('Reveal clue 1').click();
  await expect(audienceClues).toContainText('Mercury');
  // Neither is loaded again from here on
  for (const page of [presenter, audience]) {
    await page.evaluate(() => Object.assign(window, { still: 'here' }));
  }

  network.drop();

  await expect(banner).toBeVisible();
  await expect(main('Reveal clue 2')).toBeDisabled();
  await expect(main('End session early')).toBeDisabled();
  await expect(presenter.getByRole('list', { name: 'Clues' })).toContainText(
    /Mercury\s*Revealed/,
  );
  await expect(indicator).toBeVisible();
  await expect(audienceClues).toContainText('Mercury');

  network.restore();

  await expect(banner).toBeHidden({ timeout: 15_000 });
  await expect(indicator).toBeHidden({ timeout: 15_000 });
  await main('Reveal clue 2').click();
  await expect(audienceClues).toContainText('Venus', promptly);

  // Drops again just as the server has saved an action, so its reply is lost
  const taken: string[] = [];
  await presenter.route('**/trpc/sessions.act*', async (route) => {
    taken.push(route.request().postData() ?? '');
    if (taken.length > 1) return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await main('Reveal clue 3').click();
  await expect(banner).toBeVisible();
  await expect(audienceClues).toContainText('Earth');

  await expect(banner).toBeHidden();
  await expect(main('Reveal clue 4')).toBeEnabled();
  await expect(audienceClues).not.toContainText('Mars');
  // The same action, key and all
  expect(taken).toHaveLength(2);
  expect(taken[1]).toBe(taken[0]);
  for (const page of [presenter, audience]) {
    expect(await page.evaluate(() => 'still' in window)).toBe(true);
  }
  network.close();
});

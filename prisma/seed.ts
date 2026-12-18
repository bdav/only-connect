import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../apps/api/src/auth/password.js';
import {
  CUSTOM_DEFAULT_SETTINGS,
  questionTitle,
  type ConnectionsContent,
  type QuestionContent,
  type SupportedRoundType,
} from '../packages/game/src/index.js';

// Idempotent: safe to run again. It makes the dev user, the administrator
// in dev through `ADMIN_EMAILS` in .env.example, and games of theirs ready
// to play, which the Playwright suite starts its sessions from. Running it
// again puts the games back as they were. A complete Classic game replaces it
// with milestone 4.
if (process.env.NODE_ENV === 'production') {
  console.error(
    'Refusing to seed: NODE_ENV is production, and the seed creates an account with a known password.',
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const email = 'dev@example.com';
const passwordHash = await hashPassword('password');
const user = await prisma.user.upsert({
  where: { email },
  update: { passwordHash },
  create: { email, passwordHash },
});
console.log(`Seeded user: ${user.email} (${user.id}), password "password"`);

const text = (value: string) => ({ kind: 'text' as const, text: value });

// Fixed ids and codenames outside the generator's words, so seeding again
// finds them and never takes a codename an author's question could draw
const rounds: {
  id: string;
  codename: string;
  content: ConnectionsContent;
}[][] = [
  [
    {
      id: 'seed-question-planets',
      codename: 'Seed Alpha',
      content: {
        clues: [text('Mercury'), text('Venus'), text('Earth'), text('Mars')],
        connection: 'Rocky planets',
        explanation: 'The four inner planets of the Solar System',
      },
    },
    {
      id: 'seed-question-colours',
      codename: 'Seed Beta',
      content: {
        clues: [text('Red'), text('Orange'), text('Yellow'), text('Green')],
        connection: 'Colours of the rainbow',
        explanation: 'The first four, in order',
      },
    },
  ],
  [
    {
      id: 'seed-question-trees',
      codename: 'Seed Gamma',
      content: {
        clues: [text('Ash'), text('Elm'), text('Oak'), text('Yew')],
        connection: 'Trees with three letters',
        explanation: '',
      },
    },
  ],
];
for (const question of rounds.flat()) {
  const fields = {
    ownerId: user.id,
    roundType: 'CONNECTIONS' as const,
    codename: question.codename,
    title: questionTitle('CONNECTIONS', question.content),
    content: question.content,
    playable: true,
  };
  await prisma.question.upsert({
    where: { id: question.id },
    update: fields,
    create: { id: question.id, ...fields },
  });
}

const gameId = 'seed-game';
const game = {
  ownerId: user.id,
  name: 'Seeded game',
  settings: CUSTOM_DEFAULT_SETTINGS,
};
await prisma.$transaction([
  prisma.game.upsert({
    where: { id: gameId },
    update: game,
    create: { id: gameId, ...game },
  }),
  prisma.round.deleteMany({ where: { gameId } }),
  ...rounds.map((questions, position) =>
    prisma.round.create({
      data: {
        gameId,
        position,
        type: 'CONNECTIONS',
        entries: {
          create: questions.map((question, position) => ({
            position,
            questionId: question.id,
          })),
        },
      },
    }),
  ),
]);
console.log(`Seeded game: ${game.name}, at /games/${gameId}`);

// A second game, a Connections round, then a wall, with 3 lives, which the
// journey through an interrupted wall plays
const group = (connection: string, ...clues: string[]) => ({
  clues: clues.map(text),
  connection,
  explanation: '',
});
const wallRounds: {
  type: SupportedRoundType;
  questions: {
    id: string;
    codename: string;
    content: QuestionContent<SupportedRoundType>;
  }[];
}[] = [
  {
    type: 'CONNECTIONS',
    questions: [
      {
        id: 'seed-question-moons',
        codename: 'Seed Delta',
        content: {
          clues: [
            text('Io'),
            text('Europa'),
            text('Ganymede'),
            text('Callisto'),
          ],
          connection: 'Moons of Jupiter',
          explanation: 'The Galilean moons',
        },
      },
    ],
  },
  {
    type: 'WALL',
    questions: [
      {
        id: 'seed-question-wall',
        codename: 'Seed Epsilon',
        content: {
          groups: [
            group('Rivers', 'Trent', 'Severn', 'Thames', 'Tyne'),
            group('Kings', 'John', 'Stephen', 'Harold', 'Alfred'),
            group('Fruit anagrams', 'Lump', 'Cheap', 'Melon', 'Mile'),
            group('Cheeses', 'Brie', 'Edam', 'Feta', 'Gouda'),
          ],
        },
      },
    ],
  },
];
for (const { type, questions } of wallRounds) {
  for (const question of questions) {
    const fields = {
      ownerId: user.id,
      roundType: type,
      codename: question.codename,
      title: questionTitle(type, question.content),
      content: question.content,
      playable: true,
    };
    await prisma.question.upsert({
      where: { id: question.id },
      update: fields,
      create: { id: question.id, ...fields },
    });
  }
}

const wallGameId = 'seed-wall-game';
const wallGame = {
  ownerId: user.id,
  name: 'Seeded wall game',
  settings: {
    ...CUSTOM_DEFAULT_SETTINGS,
    wallMistakes: 'THREE_LIVES' as const,
  },
};
await prisma.$transaction([
  prisma.game.upsert({
    where: { id: wallGameId },
    update: wallGame,
    create: { id: wallGameId, ...wallGame },
  }),
  prisma.round.deleteMany({ where: { gameId: wallGameId } }),
  ...wallRounds.map(({ type, questions }, position) =>
    prisma.round.create({
      data: {
        gameId: wallGameId,
        position,
        type,
        entries: {
          create: questions.map((question, position) => ({
            position,
            questionId: question.id,
          })),
        },
      },
    }),
  ),
]);
console.log(`Seeded game: ${wallGame.name}, at /games/${wallGameId}`);

await prisma.$disconnect();

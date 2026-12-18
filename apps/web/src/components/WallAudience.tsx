import { type QuestionView } from 'game';
import { SlidingTiles } from '@/components/SlidingTiles';
import { FOUND_COLOURS, UNFOUND_COLOUR } from '@/lib/wallColours';

const TILE =
  'flex min-h-24 min-w-0 items-center justify-center rounded-lg p-2 text-center text-3xl font-semibold';

/**
 * A Connecting Wall on the audience screen: who plays it, then its tiles in
 * their places, those selected marked, and each group found sliding into the
 * next row, coloured and labelled by the order found, with its connection
 * beneath once out. Only the Public View's tiles, by their places on the
 * wall, so nothing here says which group a tile still to be grouped is in.
 */
export function WallAudience({ view }: { view: QuestionView<'WALL'> }) {
  const { groups, tiles, failedAttempts, lives, frozen } = view;
  return (
    <div className="mt-6">
      <div className="flex min-h-10 flex-wrap items-baseline justify-between gap-x-6 text-2xl">
        <p className="font-semibold">
          {view.team && `${view.team} play the wall`}
        </p>
        {view.shown && (
          <p className="flex gap-x-6 text-neutral-600">
            {frozen && (
              <span className="font-semibold text-neutral-900">
                {frozen === 'TIME_UP' ? "Time's up" : 'Out of lives'}
              </span>
            )}
            {lives !== null && (
              <span>
                {lives} {lives === 1 ? 'life' : 'lives'} left
              </span>
            )}
            <span>
              {failedAttempts} failed attempt{failedAttempts === 1 ? '' : 's'}
            </span>
          </p>
        )}
      </div>
      <SlidingTiles
        arrangement={groups.map(({ clues }) => clues[0]?.tile).join()}
        className="mt-4 space-y-3"
      >
        {groups.map(({ found, clues, connection }, order) => (
          <div
            key={clues[0]?.tile}
            role="group"
            aria-label={`Group ${order + 1}${found ? '' : ', not found'}`}
            className={`rounded-lg border-4 p-2 ${
              found ? FOUND_COLOURS[order] : UNFOUND_COLOUR
            }`}
          >
            <p className="px-1 pb-2 text-xl font-semibold">
              {found ? `Group ${order + 1}` : 'Not found'}
            </p>
            <ul className="grid grid-cols-4 gap-3">
              {clues.map(({ tile, text }) => (
                <li
                  key={tile}
                  data-tile={tile}
                  className={`${TILE} z-10 min-h-20 bg-white`}
                >
                  <span className="min-w-0 break-words">{text}</span>
                </li>
              ))}
            </ul>
            <p className="min-h-10 pt-2 text-center text-3xl font-bold">
              {connection}
            </p>
          </div>
        ))}
        {(tiles.length > 0 || !view.shown) && (
          <ul aria-label="Tiles" className="grid grid-cols-4 gap-3">
            {view.shown
              ? tiles.map(({ tile, text, selected }) => (
                  <li
                    key={tile}
                    data-tile={tile}
                    className={`${TILE} border-4 ${
                      selected
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-300 bg-neutral-100'
                    }`}
                  >
                    <span className="min-w-0 break-words">{text}</span>
                    {selected && <span className="sr-only">, selected</span>}
                  </li>
                ))
              : // The wall's places, empty until it's shown
                Array.from({ length: 16 }, (_, place) => (
                  <li
                    key={place}
                    className={`${TILE} border-4 border-dashed border-neutral-300 bg-neutral-50`}
                  />
                ))}
          </ul>
        )}
      </SlidingTiles>
    </div>
  );
}

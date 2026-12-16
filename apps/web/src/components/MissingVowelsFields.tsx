import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, RefreshCw, X } from 'lucide-react';
import {
  MAX_PHRASES,
  proposePuzzle,
  puzzleLetters,
  puzzleProblem,
  type MissingVowelsContent,
} from 'game';

type Phrase = MissingVowelsContent['phrases'][number];
type Update = (content: MissingVowelsContent) => MissingVowelsContent;

let nextKey = 0;
/** Ids for the phrases, so each keeps its row as others are removed. Never saved. */
const freshKeys = (count: number) =>
  Array.from({ length: count }, () => `phrase-key-${nextKey++}`);

const withPhrase =
  (index: number, change: (phrase: Phrase) => Phrase): Update =>
  (content) => ({
    ...content,
    phrases: content.phrases.map((phrase, at) =>
      at === index ? change(phrase) : phrase,
    ),
  });

/**
 * A Missing Vowels question's category and phrases, as its editor shows
 * them. Each phrase gets a puzzle, its letters spaced at random, as it's
 * typed; the author can regenerate the spacing, or edit it by hand, and is
 * told when an edit no longer fits the phrase. A preview shows the category
 * and each puzzle as the audience will see them.
 */
export function MissingVowelsFields({
  content,
  onChange,
}: {
  content: MissingVowelsContent;
  onChange: (update: Update) => void;
}) {
  const { phrases } = content;
  const [keys, setKeys] = useState(() => freshKeys(phrases.length));
  if (keys.length !== phrases.length) setKeys(freshKeys(phrases.length));
  // The phrase the preview shows, which follows the one being edited
  const [previewing, setPreviewing] = useState(0);
  const shown = Math.min(previewing, phrases.length - 1);

  const textInputs = useRef(new Map<string, HTMLInputElement>());
  const addButton = useRef<HTMLButtonElement>(null);
  // Where focus goes once a phrase is added or removed. A new object each
  // time, so focus moves even to the same place as before
  const [focusNext, setFocusNext] = useState<
    { to: 'phrase'; key: string } | { to: 'add' } | null
  >(null);
  useEffect(() => {
    if (!focusNext) return;
    if (focusNext.to === 'add') addButton.current?.focus();
    else textInputs.current.get(focusNext.key)?.focus();
  }, [focusNext]);

  function setText(index: number, text: string) {
    // Drawn here, as an update must give the same result each time it runs
    const proposed = proposePuzzle(text, Math.random);
    onChange(
      withPhrase(index, (phrase) => ({
        text,
        // Typing a vowel, a space or a stop leaves the letters, so the
        // spacing, whether generated or edited by hand, stays. Changing a
        // letter starts again, as the old puzzle no longer fits
        puzzle:
          puzzleLetters(text) === puzzleLetters(phrase.text)
            ? phrase.puzzle
            : proposed,
      })),
    );
  }

  function setPuzzle(index: number, input: HTMLInputElement) {
    // Capitals as typed, with the caret left where it was, as React would
    // move it to the end once the value it's given differs from the input's
    const { selectionStart, selectionEnd } = input;
    const puzzle = input.value.toUpperCase();
    if (puzzle !== input.value) {
      input.value = puzzle;
      input.setSelectionRange(selectionStart, selectionEnd);
    }
    onChange(withPhrase(index, (phrase) => ({ ...phrase, puzzle })));
  }

  function regenerate(index: number) {
    const proposed = proposePuzzle(phrases[index]!.text, Math.random);
    onChange(withPhrase(index, (phrase) => ({ ...phrase, puzzle: proposed })));
  }

  function addPhrase() {
    const [key] = freshKeys(1);
    setKeys([...keys, key!]);
    setPreviewing(phrases.length);
    setFocusNext({ to: 'phrase', key: key! });
    onChange((current) => ({
      ...current,
      phrases: [...current.phrases, { text: '', puzzle: '' }],
    }));
  }

  function removePhrase(index: number) {
    setKeys(keys.filter((_, at) => at !== index));
    setFocusNext({ to: 'add' });
    onChange((current) => ({
      ...current,
      phrases: current.phrases.filter((_, at) => at !== index),
    }));
  }

  return (
    <>
      <div>
        <label htmlFor="category" className="block font-medium">
          Category
        </label>
        <input
          id="category"
          value={content.category}
          onChange={(e) => {
            const category = e.target.value;
            onChange((current) => ({ ...current, category }));
          }}
          maxLength={500}
          className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="font-medium">Phrases</legend>
        <p className="text-sm text-neutral-600">
          Each phrase&apos;s puzzle is its letters without vowels, spaces or
          punctuation, spaced again at random. Regenerate the spacing, or edit
          it by hand, keeping the letters as they are.
        </p>
        {phrases.length === 0 && (
          <p className="text-sm text-neutral-600">No phrases yet.</p>
        )}
        <ol className="space-y-3">
          {phrases.map((phrase, index) => {
            const key = keys[index]!;
            const number = index + 1;
            const problem = puzzleProblem(phrase.text, phrase.puzzle);
            // A phrase of vowels leaves nothing to play, and its puzzle
            // nothing to get wrong, so it's the phrase that says so
            const noLetters =
              phrase.text.trim() !== '' && !puzzleLetters(phrase.text);
            return (
              <li
                key={key}
                onFocus={() => setPreviewing(index)}
                className="grid gap-2 rounded-md border border-neutral-200 p-3 sm:grid-cols-2"
              >
                <div>
                  <label
                    htmlFor={`${key}-text`}
                    className="block text-sm font-medium"
                  >
                    Phrase {number}
                  </label>
                  <input
                    ref={(input) => {
                      if (input) textInputs.current.set(key, input);
                      else textInputs.current.delete(key);
                    }}
                    id={`${key}-text`}
                    value={phrase.text}
                    onChange={(e) => setText(index, e.target.value)}
                    aria-describedby={
                      noLetters ? `${key}-no-letters` : undefined
                    }
                    maxLength={200}
                    className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2"
                  />
                  {noLetters && (
                    <p
                      id={`${key}-no-letters`}
                      className="mt-1 text-sm text-red-700"
                    >
                      No letters are left once its vowels are out, so it
                      can&apos;t be played.
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor={`${key}-puzzle`}
                    className="block text-sm font-medium"
                  >
                    <span className="sr-only">Phrase {number}</span> Puzzle
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      id={`${key}-puzzle`}
                      value={phrase.puzzle}
                      onChange={(e) => setPuzzle(index, e.target)}
                      aria-invalid={problem ? true : undefined}
                      aria-describedby={problem ? `${key}-problem` : undefined}
                      maxLength={1000}
                      spellCheck={false}
                      autoComplete="off"
                      className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2 font-mono tracking-wider aria-invalid:border-red-600"
                    />
                    <button
                      type="button"
                      onClick={() => regenerate(index)}
                      disabled={!puzzleLetters(phrase.text)}
                      aria-label={`Regenerate phrase ${number} puzzle`}
                      title="Regenerate the spacing"
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2 text-sm hover:bg-neutral-50 disabled:opacity-50"
                    >
                      <RefreshCw className="size-4" aria-hidden />
                      <span className="hidden sm:inline">Regenerate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removePhrase(index)}
                      aria-label={`Remove phrase ${number}`}
                      title="Remove this phrase"
                      className="flex size-10 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </div>
                  {problem && (
                    <p
                      id={`${key}-problem`}
                      className="mt-1 text-sm text-red-700"
                    >
                      {problem}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <button
          ref={addButton}
          type="button"
          onClick={addPhrase}
          disabled={phrases.length >= MAX_PHRASES}
          className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-50"
        >
          <Plus className="size-4" aria-hidden />
          Add a phrase
        </button>
      </fieldset>

      <Preview
        category={content.category}
        phrases={phrases}
        shown={shown}
        onShow={setPreviewing}
      />
    </>
  );
}

/** The category and one puzzle, as the audience screen shows them, never the phrase. */
function Preview({
  category,
  phrases,
  shown,
  onShow,
}: {
  category: string;
  phrases: Phrase[];
  shown: number;
  onShow: (index: number) => void;
}) {
  const puzzle = phrases[shown]?.puzzle.trim();
  return (
    <section
      aria-labelledby="preview-heading"
      className="rounded-md border border-neutral-200 bg-neutral-100 p-3"
    >
      <h2 id="preview-heading" className="text-sm font-medium">
        As the audience will see it
      </h2>
      <div className="mt-2 rounded-md bg-white p-6 text-center">
        <p className="text-xl text-neutral-600">
          {category.trim() || (
            <span className="text-neutral-400">No category yet</span>
          )}
        </p>
        <p
          className={`mt-4 flex min-h-20 items-center justify-center rounded-lg border-2 p-4 text-3xl font-semibold tracking-wider whitespace-pre-wrap ${
            puzzle
              ? 'border-neutral-900'
              : 'border-dashed border-neutral-300 bg-neutral-50'
          }`}
        >
          {puzzle}
        </p>
      </div>
      {phrases.length > 0 && (
        <div className="mt-2 flex items-center justify-center gap-2 text-sm text-neutral-700">
          <button
            type="button"
            onClick={() => onShow(shown - 1)}
            disabled={shown === 0}
            aria-label="Previous phrase"
            className="rounded-md p-1 hover:bg-neutral-200 disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <span>
            Phrase {shown + 1} of {phrases.length}
          </span>
          <button
            type="button"
            onClick={() => onShow(shown + 1)}
            disabled={shown === phrases.length - 1}
            aria-label="Next phrase"
            className="rounded-md p-1 hover:bg-neutral-200 disabled:opacity-40"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </section>
  );
}

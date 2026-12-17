import {
  questionStatus,
  type HostAction,
  type SessionQuestionStatus,
  type SessionState,
  type Snapshot,
} from 'game';
import { type HostControls } from '@/lib/hostControls';
import { ROUND_TYPE_LABELS } from '@/lib/questionLabels';

const STATUS_LABELS: Record<SessionQuestionStatus, string> = {
  NOT_REACHED: 'Not reached',
  CURRENT: 'Now',
  COMPLETED: 'Completed',
  SKIPPED: 'Skipped',
};

/**
 * A session's rounds and questions, by codename, with where each stands.
 * Pressing one goes to it, if it can be. Shown even while covered, as it
 * gives nothing away.
 */
export function SessionQuestions({
  snapshot,
  state,
  can,
  take,
}: HostControls & {
  snapshot: Snapshot;
  state: SessionState;
}) {
  return (
    <section aria-labelledby="questions" className="mt-8">
      <h2 id="questions" className="text-sm text-neutral-600">
        Questions
      </h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        {snapshot.rounds.map((round, roundIndex) => {
          const headingId = `questions-round-${roundIndex}`;
          return (
            <div key={roundIndex}>
              <h3 id={headingId} className="font-medium">
                Round {roundIndex + 1}: {ROUND_TYPE_LABELS[round.type]}
              </h3>
              <ol aria-labelledby={headingId} className="mt-1 space-y-1">
                {round.questions.map((question, questionIndex) => {
                  const place = { round: roundIndex, question: questionIndex };
                  const status = questionStatus(state, place);
                  const goTo: HostAction = { type: 'GO_TO_QUESTION', ...place };
                  const current = status === 'CURRENT';
                  const content = (
                    <>
                      <span className="min-w-0 break-words">
                        <span className="text-neutral-600">
                          Question {questionIndex + 1}:
                        </span>{' '}
                        {question.codename}
                      </span>{' '}
                      <span
                        className={
                          current
                            ? 'shrink-0 font-medium'
                            : 'shrink-0 text-neutral-600'
                        }
                      >
                        {STATUS_LABELS[status]}
                      </span>
                    </>
                  );
                  const itemClass = `flex w-full items-baseline justify-between gap-3 rounded-md px-3 py-1.5 text-left text-sm ring-1 ${
                    current
                      ? 'bg-neutral-100 ring-neutral-900'
                      : 'ring-neutral-200'
                  }`;
                  return (
                    <li
                      key={question.id}
                      aria-current={current ? 'step' : undefined}
                    >
                      {state.result === null ? (
                        <button
                          type="button"
                          onClick={() => void take(goTo)}
                          disabled={!can(goTo)}
                          className={`${itemClass} enabled:hover:bg-neutral-100`}
                        >
                          {content}
                        </button>
                      ) : (
                        <div className={itemClass}>{content}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}

import { useState } from 'react';
import { STOPPED, answerShape, messageOf } from '../../server/shapes.ts';
import type { Answer, RunDetails } from '../../server/shapes.ts';
import { api, send } from './api.ts';
import { Failed, Fold, Odds, count } from './bits.tsx';
import { Composer } from './chat.tsx';
import { InOtherApps } from './endpoint.tsx';
import { Icon } from './icons.tsx';
import { Progress } from './progress.tsx';

export const PLACES: Record<RunDetails['where'], string> = {
  mac: 'on this Mac',
  prime: 'at Prime Intellect',
  fireworks: 'at Fireworks',
  together: 'at Together AI',
  tinker: 'at Tinker',
};
const LOGOS = { prime: 'prime.jpg', fireworks: 'fireworks.svg', together: 'together.svg', tinker: 'tinker.png' };
/** The logo of where a model was trained. This Mac has the sign it has under Training Providers. */
export const PlaceLogo = ({ where }: { where: RunDetails['where'] }) =>
  where === 'mac' ? (
    <span className="tile">
      <Icon name="train" />
    </span>
  ) : (
    <span className="tile is-logo">
      <img src={`/logos/${LOGOS[where]}`} alt="" />
    </span>
  );
const same = (a: string, b: string) => a.trim() === b.trim();
export function Training({ run }: { run: RunDetails }) {
  const [error, fail] = useState<string | null>(null),
    { progress, settings } = run,
    at = progress?.phase === 'training' ? progress.step : 0,
    tasks = settings.technique === 'agent_rl',
    { kept } = run;
  // Before a rejection sampling trains, the model answers the training prompts itself.
  const own =
    progress?.phase === 'sampling'
      ? 'Answering the training prompts'
      : progress?.phase === 'grading'
        ? 'Grading the answers'
        : null;
  // A test on the way: the training stands still while the model answers.
  const round = run.rounds.at(-1),
    testing = run.status === 'running' && round && round.done < round.of ? round : null,
    bar = run.status === 'running' && run.where !== 'prime' && run.where !== 'together';
  const stopped = run.status === 'failed' && run.error === STOPPED;
  const says = {
    prepared: 'Not started',
    failed: stopped ? `You stopped it${at ? ` at step ${at} of ${settings.max_steps}` : ''}` : 'Ended without a model',
    trained: 'Trained',
    running:
      run.where === 'prime' || run.where === 'together'
        ? `Training ${PLACES[run.where]}`
        : !progress
          ? 'Getting the model ready'
          : own !== null
            ? `${own}${progress.of ? `, ${progress.done ?? 0} of ${progress.of}` : ''}`
            : progress.phase === 'training' && !testing
              ? `Step ${at} of ${settings.max_steps}${typeof progress.reward === 'number' && !run.points.length ? `, reward ${progress.reward.toFixed(2)}` : ''}`
              : `${tasks ? 'Working on the test tasks' : 'Answering the test rows'} ${progress.phase === 'training' ? `at step ${testing?.step ?? at}` : `${progress.phase} the training`}${testing ? `, ${testing.done} of ${testing.of}` : ''}`,
  }[run.status];
  return (
    <>
      <div className="live">
        <p className="text">
          {says}. {run.id}{' '}
          {run.continues && `${run.status === 'failed' ? 'went' : 'goes'} on from ${run.continues.run} and `}
          {run.status === 'failed' ? 'was learning' : 'learns'} from{' '}
          {count(run.examples, tasks ? 'task' : settings.technique === 'rejection_sampling' ? 'prompt' : 'example')} of{' '}
          {run.dataset}.
          {kept &&
            kept.kept > 0 &&
            ` ${kept.passed} of ${count(kept.asked, 'answer')} were good enough. ${kept.kept} are left without copies, to ${kept.solved} of ${count(kept.prompts, 'prompt')}.`}
        </p>
        {run.status === 'running' && run.where !== 'prime' && (
          <button
            type="button"
            className="btn"
            onClick={() => void send(`/runs/${run.id}/stop`).catch((error_: unknown) => fail(messageOf(error_)))}
          >
            Stop the training
          </button>
        )}
        {bar && (
          <div className="bar">
            <i
              style={{
                width: `${(100 * (progress?.phase === 'after' ? settings.max_steps : at)) / settings.max_steps}%`,
              }}
            />
          </div>
        )}
      </div>
      <Failed error={error ?? (stopped ? null : run.error)} />
      <Progress run={run} />
    </>
  );
}
/** What the model says before and after the training, side by side and without a verdict. */
const Pair = ({ before, after, odds, right }: Answer & { right?: string }) => (
  <div className="pair">
    {(
      [
        ['Before training', before, odds?.before],
        ['After training', after, odds?.after],
      ] as const
    ).map(([name, said, all]) => (
      <section key={name}>
        <h3>
          {name}
          {right !== undefined && (same(said, right) ? ', the same as the record' : ', different')}
        </h3>
        {all ? <Odds odds={all} /> : <div className="value">{said || '(nothing)'}</div>}
      </section>
    ))}
  </div>
);
export function TryIt({ run }: { run: RunDetails }) {
  const [text, setText] = useState(''),
    [asked, set] = useState<{ prompt: string; said?: Answer } | null>(null);
  // Loading takes longer than answering, so it starts with the first letter.
  const write = (next: string) => {
    if (!text && next) {
      send(`/runs/${run.id}/ready`, {}).catch(() => undefined);
    }
    setText(next);
  };
  const ask = async (prompt: string) => {
    set({ prompt });
    try {
      set({ prompt, said: await api(`/runs/${run.id}/ask`, answerShape, { text: prompt }) });
    } catch (error) {
      set(null);
      throw error;
    }
  };
  const tests = run.tests ?? [],
    known = tests.some((t) => t.right),
    right = (which: 'before' | 'after') => tests.filter((t) => same(t[which], t.right)).length;
  const away = run.asking === null && (
    <p className="text">
      {run.id} is trained and lies {PLACES[run.where]}. {run.refused ?? 'It cannot be asked from here yet.'}
    </p>
  );
  if (run.tests === null && away) {
    return away;
  }
  return (
    <>
      {away || <Composer hint="Write what the model should answer" text={text} setText={write} onSend={ask} />}
      {run.asking !== null && run.asking > 0 && (
        <p className="soft">
          A question of a page costs at most about ${run.asking.toFixed(2)} {PLACES[run.where]}. The model answers
          twice, as it was before the training and as it is now.
        </p>
      )}
      {asked && (
        <article className="card case">
          <div className="value">{asked.prompt}</div>
          {asked.said ? (
            <Pair {...asked.said} />
          ) : (
            <p className="now" role="status">
              <span className="shimmer">Answering</span>
            </p>
          )}
        </article>
      )}
      {!away && (
        <Fold name="Use it in other apps">
          <InOtherApps id={run.id} place={PLACES[run.where]} here={run.where === 'mac'} />
        </Fold>
      )}
      <section>
        <h3>Test rows</h3>
        {tests.length === 0 ? (
          <p className="soft">The dataset had no test rows, so nothing was measured.</p>
        ) : (
          <>
            <p>
              {known &&
                `The same answer as the record: ${right('before')} of ${tests.length} before training${run.continues ? `, as ${run.continues.run}` : ''}, ${right('after')} of ${tests.length} after. `}
              The model never saw these rows.
            </p>
            <div className="tests">
              {tests.map((t, n) => (
                <article className="card case" key={n}>
                  <div className="value">{t.prompt}</div>
                  {known ? (
                    <>
                      <p className="soft">The record says: {t.right}</p>
                      <Pair {...t} />
                    </>
                  ) : (
                    <Pair before={t.before} after={t.after} />
                  )}
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}

import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { chatShape, choicesShape, runDetailsShape, runsShape } from '../../server/shapes.ts';
import type { PastTraining as Past, Run } from '../../server/shapes.ts';
import { api, useApi } from './api.ts';
import { Failed, count, day } from './bits.tsx';
import { Composer } from './chat.tsx';
import { ChooseModel } from './choose-model.tsx';
import type { Chosen } from './choose-model.tsx';
import { Deletable } from './deletable.tsx';
import { Sheet, Tabs, Title } from './edit.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';
import { PLACES, PlaceLogo, TryIt } from './run.tsx';
import { World, useWallpaper } from './wallpaper.tsx';

const EXAMPLES = [
  'Read a customer message and say what it is about',
  'Tell whether a GitHub commit is malicious',
  'A cooking expert that has creative recipe ideas',
];
export function NewChat() {
  const [chosen, choose] = useState<Chosen>(),
    wallpaper = useWallpaper(),
    { data: choices } = useApi('/choices', choicesShape);
  const [text, set] = useState(''),
    own = text.trim() !== '' && !EXAMPLES.includes(text);
  const field = (hint: string) => (
    <Composer
      big
      hint={hint}
      text={text}
      setText={set}
      onSend={async (t) => {
        const chat = await api('/chats', chatShape, { text: t, ...chosen });
        go(`/chats/${chat.id}`);
      }}
    >
      {choices && (
        <ChooseModel
          all={choices}
          value={chosen ?? { model: choices[0].id, effort: choices[0].effort }}
          onChange={choose}
        />
      )}
    </Composer>
  );
  if (wallpaper) {
    return (
      <div className="home">
        <World it={wallpaper} text={text} setText={set}>
          {field('What should yours do?')}
        </World>
      </div>
    );
  }
  return (
    <div className="home">
      <div className="home-in">
        <h1>What should a model do for you?</h1>
        <p className="home-lead">
          The agents compare existing models on your job, build a dataset with you, and train a model of your own on it.
        </p>
        {field('Describe the job in your own words')}
        <p className={own ? 'examples-name is-off' : 'examples-name'}>Or put in an example</p>
        <ul className={own ? 'examples is-off' : 'examples'}>
          {EXAMPLES.map((x) => (
            <li key={x}>
              <button
                type="button"
                disabled={own}
                onClick={() => {
                  set(x);
                  document.querySelector('textarea')?.focus();
                }}
              >
                {x}
                <Icon name="fill" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
const TECHNIQUES = {
  sft: 'Supervised fine-tuning',
  rl: 'Reinforcement learning',
  opd: 'On-policy distillation',
  agent_rl: 'Agent RL',
  rejection_sampling: 'Rejection sampling',
};
const TABS = [
  ['details', 'Details'],
  ['try', 'Try it'],
] as const;
export function Models({ id, tab }: { id: string | undefined; tab: string | undefined }) {
  const { data, error, reload } = useApi('/models', runsShape, 30_000),
    it = data?.find((m) => m.id === id);
  return (
    <div className="plain">
      <div className="plain-in">
        <header className="title">
          <h1>Models</h1>
        </header>
        <Failed error={error} />
        {data?.length === 0 && <p className="soft">No trained models yet.</p>}
        <div className="rows">
          {data?.map((m) => (
            <Deletable
              key={m.id}
              name={m.id}
              path={`/models/${m.id}`}
              question={
                m.where === 'mac'
                  ? 'Delete this model? It cannot be brought back.'
                  : `Delete this model here? What lies ${PLACES[m.where]} stays there.`
              }
              onDeleted={reload}
            >
              <Link to={`/models/${m.id}`} className="row">
                <PlaceLogo where={m.where} />
                <span className="row-main">
                  <b>{m.id}</b>
                  <span className="soft">
                    {m.base_model}, trained {PLACES[m.where]} on{' '}
                    {count(
                      m.examples,
                      m.settings.technique === 'agent_rl'
                        ? 'task'
                        : m.settings.technique === 'rejection_sampling'
                          ? 'prompt'
                          : 'example',
                    )}{' '}
                    from {m.dataset}
                  </span>
                </span>
                <span className="row-end">{m.finished && day(m.finished)}</span>
              </Link>
            </Deletable>
          ))}
        </div>
        {id !== undefined && data && (
          <Sheet name="Model" onClose={() => go('/models')}>
            {it ? (
              <Model key={it.id} it={it} tab={tab === 'try' ? 'try' : 'details'} />
            ) : (
              <p className="soft">There is no such model.</p>
            )}
          </Sheet>
        )}
      </div>
    </div>
  );
}
type Facts = ReadonlyArray<readonly [string, ReactNode]>;
/** What is not known is not shown. */
const List = ({ facts }: { facts: Facts }) => (
  <dl className="facts">
    {facts.map(
      ([name, value]) =>
        value && (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </Fragment>
        ),
    )}
  </dl>
);
function Model({ it, tab }: { it: Run; tab: (typeof TABS)[number][0] }) {
  return (
    <>
      <Title name={it.id} icon={<PlaceLogo where={it.where} />} />
      <Tabs all={TABS} now={tab} onOpen={(to) => go(`/models/${it.id}${to === 'try' ? '/try' : ''}`)} />
      {tab === 'try' ? <Try id={it.id} /> : <Details it={it} />}
    </>
  );
}
/** The same as the step Try it of a project. */
function Try({ id }: { id: string }) {
  const { data, error } = useApi(`/runs/${id}`, runDetailsShape);
  return (
    <>
      <Failed error={error} />
      {data && <TryIt run={data} />}
    </>
  );
}
/** What it takes to use a model, and then each training it went through. */
function Details({ it }: { it: Run }) {
  const { made } = it,
    lora = made?.lora,
    trainings = made?.trainings ?? [];
  return (
    <>
      <List
        facts={[
          ['Where', PLACES[it.where]],
          ['Name there', made?.name && <code>{made.name}</code>],
          ['Folder', made?.folder && <code>{made.folder}</code>],
          ['Base model', <code key="base">{made?.base ?? it.base_model}</code>],
          ['Revision', made?.revision && <code>{made.revision}</code>],
          [
            'Weights',
            lora &&
              `LoRA, rank ${lora.rank}${lora.layers === undefined ? '' : `, ${lora.layers} layers`}${lora.scale === undefined ? '' : `, scale ${lora.scale}`}`,
          ],
          ['Chat format', made?.format && <code>{made.format}</code>],
          ['Instructions', made?.system],
        ]}
      />
      {trainings.length > 0 && (
        <section className="part">
          <h2>{trainings.length === 1 ? 'Training' : 'Trainings'}</h2>
          <div className="tests">
            {trainings.map((t, n) => (
              <PastTraining key={t.run} it={t} number={trainings.length === 1 ? null : n + 1} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
function PastTraining({
  it: { where, job, dataset, version, examples, settings, finished, programs },
  number,
}: {
  it: Past;
  number: number | null;
}) {
  const {
    technique = 'sft',
    max_steps,
    batch_size,
    learning_rate,
    seq_len,
    teacher_model,
    samples,
    graders,
    threshold,
  } = settings;
  return (
    <article className="card">
      <b>
        {number !== null && `${number}. `}
        {TECHNIQUES[technique]}
      </b>
      <List
        facts={[
          ['Trained', `${PLACES[where]}${finished ? `, ${day(finished)}` : ''}`],
          ['Training there', job && <code>{job}</code>],
          [
            'Dataset',
            <>
              <Link to={`/datasets/${dataset}`} className="link">
                {dataset}
              </Link>
              {version && `, version ${version.number}`},{' '}
              {count(
                examples,
                technique === 'agent_rl' ? 'task' : technique === 'rejection_sampling' ? 'prompt' : 'example',
              )}
            </>,
          ],
          ['Teacher', teacher_model],
          [
            'Learned from',
            technique === 'rejection_sampling' &&
              `its own answers, ${samples} to each prompt, that ${graders ? `got at least ${threshold} from ${graders.join(', ')}` : 'equal the record'}`,
          ],
          ['Rewarded by', technique === 'rl' && (graders ? graders.join(', ') : 'the answer in the record')],
          ['Settings', `${count(max_steps, 'step')}, batch ${batch_size}, learning rate ${learning_rate}`],
          ['Longest text', count(seq_len, 'token')],
          ['Programs', programs?.join(', ')],
        ]}
      />
    </article>
  );
}

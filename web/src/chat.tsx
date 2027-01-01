import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { agentsShape, datasetsShape, messageOf, runDetailsShape, stringIn } from '../../server/shapes.ts';
import type { ChatInfo } from '../../server/shapes.ts';
import { Conversations, mainOf, send, useApi, useConversations } from './api.ts';
import { DatasetBody } from './datasets.tsx';
import { Icon } from './icons.tsx';
import { Face, sizeOf } from './map.tsx';
import type { Marks } from './marks.ts';
import { Training, TryIt } from './run.tsx';
import { STEPS, finishedOf, jobsNow } from './steps.ts';
import type { StepId } from './steps.ts';
import { Board, JobRow, JobView, Talk, allJobs, doing } from './work.tsx';

/** Stays at the end while something is written, unless the person scrolled up. */
function Scroll({ children, follow, className }: { children: ReactNode; follow: unknown; className: string }) {
  const box = useRef<HTMLDivElement>(null),
    end = useRef(true);
  useLayoutEffect(() => {
    if (end.current && box.current) {
      box.current.scrollTop = box.current.scrollHeight;
    }
  }, [follow]);
  return (
    <div
      className={className}
      ref={box}
      onScroll={(e) => {
        const b = e.currentTarget;
        end.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80;
      }}
    >
      {children}
    </div>
  );
}

export function Composer({
  onSend,
  onStop,
  busy = false,
  hint,
  big = false,
  text,
  setText,
  children,
}: {
  onSend: (text: string) => Promise<void>;
  onStop?: () => void;
  busy?: boolean;
  hint: string;
  big?: boolean;
  text: string;
  setText: (text: string) => void;
  children?: ReactNode;
}) {
  const [error, fail] = useState<string | null>(null),
    [sending, setSending] = useState(false),
    area = useRef<HTMLTextAreaElement>(null);
  const typed = text.trim() !== '';
  useLayoutEffect(() => {
    const a = area.current;
    if (a) {
      a.style.height = 'auto';
      a.style.height = `${a.scrollHeight}px`;
    }
  }, [text]);
  const submit = async () => {
    if (!typed || sending) {
      return;
    }
    setSending(true);
    fail(null);
    try {
      await onSend(text);
      setText('');
    } catch (error_) {
      fail(messageOf(error_));
    } finally {
      setSending(false);
    }
  };
  return (
    <form
      className={big ? 'box is-big' : 'box'}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <textarea
        ref={area}
        autoFocus
        aria-label="Message"
        rows={big ? 2 : 1}
        value={text}
        placeholder={hint}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <div className="box-foot">
        {children}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {busy && onStop && (
          <button type="button" className="go is-quiet" onClick={onStop}>
            <Icon name="stop" />
            Stop
          </button>
        )}
        <button
          type="submit"
          className={typed ? 'go is-ready' : 'go'}
          disabled={!typed || sending}
          aria-label={big ? 'Start' : 'Send'}
          aria-busy={sending || undefined}
        >
          {typed && big && 'Start'}
          <Icon name="up" />
        </button>
      </div>
    </form>
  );
}

/** In the order they are shown. */
const TABS: Array<StepId | 'team'> = ['goal', 'team', 'dataset', 'training', 'benchmark', 'try'],
  nameOf = (step: StepId) => STEPS.find(([id]) => id === step)?.[1];
type Beside =
  | { kind: 'team' }
  | { kind: 'job'; call: string }
  | { kind: 'step'; step: StepId }
  | { kind: 'dataset'; name: string; task?: string | undefined; scores?: boolean }
  | null;
export function ChatPage({ id, info }: { id: string; info: ChatInfo | undefined }) {
  const all = useConversations(id),
    { items, live, ready } = mainOf(all),
    { data: agents } = useApi('/team', agentsShape);
  const [beside, show] = useState<Beside>({ kind: 'team' }),
    [error, fail] = useState<string | null>(null),
    [text, setText] = useState('');
  const given = useMemo(() => allJobs(items, live, (conversation) => all.get(conversation)), [items, live, all]),
    agent = (which: string) => agents?.find((a) => a.id === which);
  const act = (path: string, body: unknown = {}) => {
    fail(null);
    send(`/chats/${id}/${path}`, body).catch((error_: unknown) => fail(messageOf(error_)));
  };
  const dataset = (name: string) => show({ kind: 'dataset', name });
  const told = useMemo(
      () =>
        finishedOf(
          items,
          (call) => all.get(given.find((j) => j.call === call)?.conversation ?? Number.NaN)?.items ?? [],
        ),
      [items, given, all],
    ),
    { data: run, error: gone } = useApi(told.run ? `/runs/${told.run}` : null, runDetailsShape, 3000);
  const jobs = useMemo(() => jobsNow(given, run, (conversation) => all.get(conversation)), [given, run, all]),
    job = beside?.kind === 'job' ? jobs.find((j) => j.call === beside.call) : undefined,
    working = jobs.filter((j) => j.state === 'working');
  const done = run?.status === 'trained' ? { ...told, training: { result: '', name: run.id } } : told;
  const card = (call: string) => {
    const it = jobs.find((j) => j.call === call);
    return it && <JobRow card job={it} agent={agent(it.agent)} onOpen={() => show({ kind: 'job', call })} />;
  };
  const pane = useRef<HTMLDivElement>(null),
    where = JSON.stringify(beside),
    [marks, mark] = useState<Record<string, Marks>>({}),
    [sent, keep] = useState<Record<string, string>>({});
  // What was marked in a dataset goes to the lead as a message of the person. What was sent last is kept, so that the same is not sent twice.
  const say = (name: string, said: string) => {
    fail(null);
    send(`/chats/${id}/messages`, { text: said }).then(
      () => keep((all) => ({ ...all, [name]: said })),
      (error_: unknown) => fail(messageOf(error_)),
    );
  };
  useEffect(() => {
    pane.current?.scrollTo(0, 0);
  }, [where]);
  const questions = [
    { who: null, agent: undefined, calls: live.calls },
    ...jobs.flatMap((j) =>
      j.conversation === null
        ? []
        : [{ who: agent(j.agent)?.name ?? j.agent, agent: j.agent, calls: all.get(j.conversation)?.live.calls ?? [] }],
    ),
  ].flatMap(({ who, agent: from, calls }) =>
    calls
      .filter((c) => c.status === 'sleeping' && c.task !== null && stringIn(c.details, 'question'))
      .map((c) => ({ ...c, who, from })),
  );
  const made = new Set(
    new Set(
      items.flatMap((i) =>
        i.type === 'assistant'
          ? i.blocks.flatMap((b) =>
              b.type === 'text' ? [...b.text.matchAll(/`([a-z0-9][a-z0-9-]+)`/g)].map((m) => m[1]) : [],
            )
          : [],
      ),
    ),
  );
  const { data: known } = useApi('/datasets', datasetsShape, 4000),
    ours = (known ?? []).filter((d) => made.has(d.name) || jobs.some((j) => j.task.includes(d.name)));
  // Everything the project holds is a tab, once there is something in it.
  const files = [
      ...new Set(
        [
          done.dataset?.name,
          run?.dataset,
          ...ours.map((d) => d.name),
          beside?.kind === 'dataset' && !beside.scores ? beside.name : null,
        ].filter((name) => typeof name === 'string'),
      ),
    ],
    measured = done.benchmark?.name;
  const holds: Record<StepId, boolean> = {
    goal: Boolean(done.goal),
    benchmark: Boolean(done.benchmark),
    dataset: files.length > 0 || Boolean(done.dataset),
    training: Boolean(told.run ?? done.training),
    try: run?.status === 'trained' || Boolean(done.try),
  };
  const tab: StepId | 'team' =
    beside?.kind === 'step'
      ? beside.step
      : beside?.kind === 'dataset'
        ? beside.scores
          ? 'benchmark'
          : 'dataset'
        : 'team';
  const open = (step: StepId) => {
    if (step === 'dataset' && files.length) {
      dataset(files[0]);
    } else if (step === 'benchmark' && measured) {
      show({ kind: 'dataset', name: measured, scores: true });
    } else {
      show({ kind: 'step', step });
    }
  };
  const held = useMemo(
    () => new Map((known ?? []).map((d) => [d.name, { size: sizeOf(d.kind, d.size), origins: d.origins }])),
    [known],
  );
  return (
    <Conversations value={all}>
      <div className={beside ? 'project has-pane' : 'project'}>
        <header className="head">
          <h1>{info?.title}</h1>
          {!beside && (
            <button
              type="button"
              className="tool"
              aria-label="Show the team"
              title="Show the team"
              onClick={() => show({ kind: 'team' })}
            >
              <Icon name="side" />
            </button>
          )}
        </header>
        <main className="conversation">
          <Scroll className="conversation-scroll" follow={[items, live]}>
            <div className="talk">
              <Talk
                items={items}
                live={live}
                who="Lead"
                onDataset={dataset}
                nameOf={(id) => agent(id)?.name ?? id}
                job={card}
              />
              {questions.map((c) => (
                <section className="card asks" key={c.task} data-who={c.from}>
                  {c.who && (
                    <b className="who">
                      <Face />
                      {c.who}
                    </b>
                  )}
                  <p className="card-question">{stringIn(c.details, 'question')}</p>
                  <div className="buttons">
                    <button
                      type="button"
                      className="btn is-main"
                      onClick={() => act('approve', { task: c.task, yes: true })}
                    >
                      Yes, start it
                    </button>
                    <button type="button" className="btn" onClick={() => act('approve', { task: c.task, yes: false })}>
                      No
                    </button>
                  </div>
                </section>
              ))}
              {live.note && <p className="error">{live.note}</p>}
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </Scroll>
          <div className="foot">
            {ready &&
              (questions.length ? (
                <p className="now is-you">
                  <i className="dot" />A question waits for you
                </p>
              ) : live.busy || working.length ? (
                <p className="now">
                  <i className="dot is-on" />
                  <span className="shimmer">
                    {live.busy
                      ? doing(items, live)
                      : `${working.map((j) => agent(j.agent)?.name).join(' and ')} ${working.length === 1 ? 'is' : 'are'} working`}
                  </span>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      show(working.length === 1 ? { kind: 'job', call: working[0].call } : { kind: 'team' })
                    }
                  >
                    See the work
                  </button>
                </p>
              ) : null)}
            <Composer
              busy={live.busy || working.length > 0}
              hint={
                live.busy || working.length ? 'Add something while they work' : 'Ask, or say what should be different'
              }
              text={text}
              setText={setText}
              onStop={() => act('stop')}
              onSend={(t) => send(`/chats/${id}/messages`, { text: t })}
            />
          </div>
        </main>
        {beside && (
          <aside className="pane" aria-label="Beside the conversation">
            <header className="pane-bar">
              <div className="tabs">
                {TABS.map((step) =>
                  step === 'team' ? (
                    <button
                      type="button"
                      key={step}
                      aria-pressed={tab === 'team'}
                      onClick={() => show({ kind: 'team' })}
                    >
                      Team{working.length > 0 && <i className="dot is-on" />}
                    </button>
                  ) : (
                    holds[step] && (
                      <button type="button" key={step} aria-pressed={tab === step} onClick={() => open(step)}>
                        {nameOf(step)}
                        {step === 'training' && run?.status === 'running' && <i className="dot is-on" />}
                      </button>
                    )
                  ),
                )}
              </div>
              <button type="button" className="tool" aria-label="Close" title="Close" onClick={() => show(null)}>
                <Icon name="cross" />
              </button>
            </header>
            <div className="pane-scroll" ref={pane}>
              {beside.kind === 'step' ? (
                <div className="pane-in">
                  <header className="title">
                    <h2>{nameOf(beside.step)}</h2>
                  </header>
                  {run && beside.step === 'training' ? (
                    <Training run={run} />
                  ) : run && beside.step === 'try' ? (
                    <TryIt key={run.id} run={run} />
                  ) : (
                    <p className="text">{done[beside.step]?.result || gone}</p>
                  )}
                </div>
              ) : beside.kind === 'dataset' ? (
                <>
                  {tab === 'dataset' && files.length > 1 && (
                    <div className="tabs is-files">
                      {files.map((name) => (
                        <button
                          type="button"
                          key={name}
                          aria-pressed={beside.name === name}
                          onClick={() => dataset(name)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  <DatasetBody
                    key={`${beside.name} ${beside.scores ?? false}`}
                    name={beside.name}
                    scores={beside.scores ?? false}
                    task={beside.task}
                    onTask={(task) => show({ kind: 'dataset', name: beside.name, task })}
                    judging={{
                      marks: marks[beside.name],
                      mark: (now) => mark((all) => ({ ...all, [beside.name]: now })),
                      told: sent[beside.name],
                      tell: (said) => say(beside.name, said),
                    }}
                  />
                </>
              ) : (
                <>
                  {job && job.conversation !== null && (
                    <JobView
                      key={job.call}
                      job={job}
                      agent={agent(job.agent)}
                      card={card}
                      onBack={() => show({ kind: 'team' })}
                      onDataset={dataset}
                    />
                  )}
                  {/* Behind one piece of work the team stays as it was left: how its map was zoomed, moved and opened. */}
                  {agents && (
                    <Activity mode={job && job.conversation !== null ? 'hidden' : 'visible'}>
                      <Board
                        agents={agents}
                        jobs={jobs}
                        items={items}
                        live={live}
                        held={held}
                        onOpen={(j) => show({ kind: 'job', call: j.call })}
                        onDataset={dataset}
                      />
                    </Activity>
                  )}
                </>
              )}
            </div>
          </aside>
        )}
      </div>
    </Conversations>
  );
}

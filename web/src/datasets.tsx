import { Fragment, useEffect, useRef, useState } from 'react';
import { datasetPageShape, datasetsShape, taskFileShape, taskPageShape } from '../../server/shapes.ts';
import type { From, Hub } from '../../server/shapes.ts';
import { useApi } from './api.ts';
import { Back, Failed, Fold, Text, cell, count, day } from './bits.tsx';
import { Deletable } from './deletable.tsx';
import { Badge, Tabs } from './edit.tsx';
import { Icon } from './icons.tsx';
import { History } from './history.tsx';
import { Link } from './main.tsx';
import { NO_MARKS, tellOf } from './marks.ts';
import type { Marks } from './marks.ts';
import { Scoreboard } from './scoreboard.tsx';
import { Suggested } from './suggested.tsx';

const Checked = ({ check }: { check: { passed: boolean } | null }) =>
  check ? (
    <span className={`status ${check.passed ? 'is-good' : 'is-failed'}`}>
      <Icon name={check.passed ? 'tick' : 'cross'} size={14} />
      {check.passed ? 'Check passed' : 'Check failed'}
    </span>
  ) : (
    <span className="status">Not checked yet</span>
  );

const pageOf = ({ hub, id, version }: From) =>
  hub === 'harbor'
    ? `https://hub.harborframework.com/datasets/${id}`
    : `https://huggingface.co/datasets/${id}/tree/${version}`;

const TYPES = [
  ['all', 'All'],
  ['table', 'Tables'],
  ['harbor', 'Tasks'],
] as const;
export function Datasets() {
  const { data, error, reload } = useApi('/datasets', datasetsShape, 4000),
    [type, turn] = useState<(typeof TYPES)[number][0]>('all');
  const [text, set] = useState(''),
    [query, ask] = useState(''),
    [only, filter] = useState<Hub | null>(null),
    wanted = text.trim();
  useEffect(() => {
    const timer = setTimeout(() => ask(wanted), 300);
    return () => clearTimeout(timer);
  }, [wanted]);
  const of = (id: typeof type) => data?.filter((d) => id === 'all' || d.kind === id) ?? [],
    words = wanted.toLowerCase().split(/\s+/);
  // An imported dataset is also found by its name on the hub, and by the link to it.
  const fits = ({ name, description, from }: { name: string; description: string; from?: From }) => {
    const about = `${name} ${description} ${from?.id ?? ''}`.toLowerCase();
    return (
      words.every((w) => about.includes(w)) ||
      (from !== undefined && wanted.startsWith('http') && `${wanted}/`.includes(`/${from.id}/`))
    );
  };
  const shown = wanted ? of('all').filter(fits) : of(type);
  return (
    <div className="plain">
      <div className="plain-in">
        <header className="title">
          <h1>Datasets</h1>
        </header>
        <div className="find">
          <input
            type="search"
            autoFocus
            spellCheck={false}
            aria-label="Search datasets"
            placeholder="Search, or paste a link"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
        </div>
        <Failed error={error} />
        {!wanted && data?.length === 0 && <p className="soft">No datasets yet. Search for one, or ask in a chat.</p>}
        {!wanted && data && data.length > 0 && (
          <Tabs all={TYPES.map(([id, label]) => [id, `${label} ${of(id).length}`] as const)} now={type} onOpen={turn} />
        )}
        {!wanted && data && data.length > 0 && !shown.length && <p className="soft">None yet.</p>}
        {shown.length > 0 && (
          <div className="rows">
            {shown.map((d) => (
              <Deletable
                key={d.name}
                name={d.name}
                path={`/datasets/${d.name}`}
                question="Delete this dataset, with its history and scores? Models trained on it stay."
                onDeleted={reload}
              >
                <Link className="row" to={`/datasets/${d.name}`}>
                  <span className="tile">
                    <Icon name={d.kind === 'table' ? 'data' : 'model'} />
                  </span>
                  <span className="row-main">
                    <span className="badges">
                      <b>{d.name}</b>
                      <Badge>{d.kind === 'table' ? 'Table' : 'Tasks'}</Badge>
                    </span>
                    <span className="soft">{d.description}</span>
                  </span>
                  <span className="row-end">
                    {count(d.size, d.kind === 'table' ? 'row' : 'task')}
                    <small>{day(d.created)}</small>
                  </span>
                  <Icon name="right" />
                </Link>
              </Deletable>
            ))}
          </div>
        )}
        {wanted && query && <Suggested key={query} query={query} only={only} onOnly={filter} />}
      </div>
    </div>
  );
}

/** Beside a chat the person says of each row whether it is right. The chat keeps the marks, so that a look at the team loses none. */
export interface Judging {
  marks: Marks | undefined;
  mark: (marks: Marks) => void;
  /** Sends the marks to the lead, as a message of the person. */ tell: (text: string) => void;
  /** What was sent last. */ told: string | undefined;
}
/** A table this small is a sample to go through: beside a chat it opens on its first row. */
const SMALL = 20;
/** The buttons stand at the foot of the pane, so the pane must not jump to where the line would be without that. */
const focusQuietly = (it: HTMLInputElement | null) => it?.focus({ preventScroll: true });
/** A long text shows nine lines until it is asked for. It counts as long only when that hides more than a line or two. */
const short = (text: string) => text.length <= 60 && !text.includes('\n'),
  long = (text: string) => text.length > 900 || text.split('\n').length > 12;

/** A dataset as it lies beside a conversation, and on a page of its own. */
export function DatasetBody({
  name,
  task,
  scores = false,
  onTask,
  onBack,
  judging,
}: {
  name: string;
  /** Shows the scoreboard in its place. */ scores?: boolean;
  task: string | undefined;
  onTask: (task: string | undefined) => void;
  onBack?: () => void;
  judging?: Judging;
}) {
  // `open`: nothing chosen yet, a row, or all rows.
  const [offset, move] = useState(0),
    [open, show] = useState<string | null>(),
    [full, unfold] = useState<string | null>(null),
    [view, look] = useState<'history' | null>(null);
  const { data, error } = useApi(`/datasets/${name}?offset=${offset}`, datasetPageShape, 4000);
  const table = data?.kind === 'table' ? data : null,
    { columns, total, rows } = table ?? { columns: [], total: 0, rows: [] };
  const chosen = open === undefined && judging && total <= SMALL ? rows[0]?.id : open,
    at = rows.findIndex((r) => r.id === chosen),
    row = at < 0 ? undefined : rows[at];
  const marks = judging?.marks ?? NO_MARKS,
    shown = task || view || scores ? undefined : row?.id;
  useEffect(() => {
    if (judging && shown !== undefined && !marks.seen.includes(shown)) {
      judging.mark({ ...marks, seen: [...marks.seen, shown] });
    }
  }, [judging, marks, shown]);
  // A new row starts at its top, also when the last one was read to its end.
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.parentElement?.scrollTo(0, 0);
  }, [shown]);
  if (task) {
    return <TaskView key={task} dataset={name} task={task} onBack={() => onTask(undefined)} />;
  }
  if (view === 'history') {
    return <History dataset={name} onBack={() => look(null)} />;
  }
  if (scores && data) {
    return <Scoreboard dataset={name} kind={data.kind} judging={judging} />;
  }
  if (row) {
    // A column with longer texts gets a part of its own, in every row alike. What is short in all rows stands in one line above them, so that a short answer is seen at once.
    const texts = columns.filter((c) => rows.some((r) => !short(cell(r[c])))),
      parts = texts.length ? texts : columns,
      facts = columns.filter((c) => !parts.includes(c) && cell(row[c]) !== '');
    const wrong = marks.wrong[row.id],
      last = at === rows.length - 1,
      message = tellOf(name, total, marks),
      sent = judging?.told === message,
      bad = Object.keys(marks.wrong).length,
      { [row.id]: _, ...others } = marks.wrong;
    const previous = (
        <button type="button" className="btn" disabled={at === 0} onClick={() => show(rows[at - 1].id)}>
          Previous
        </button>
      ),
      where = (
        <span className="soft">
          {offset + at + 1} of {total.toLocaleString('en-US')}
        </span>
      );
    return (
      <div className="pane-in is-row" ref={card}>
        <Back to={judging ? `All rows of ${name}` : 'All rows'} onClick={() => show(null)} />
        <article className="card case">
          <header>
            <b>Row {row.id.slice(1)}</b>
            <span className="soft">
              {row.sources.length ? (
                <>
                  From{' '}
                  {row.sources.map((s, n) => (
                    <Fragment key={s}>
                      {n > 0 && ', '}
                      {s.startsWith('https://') ? (
                        <a href={s} target="_blank" rel="noreferrer">
                          {s}
                        </a>
                      ) : (
                        s
                      )}
                    </Fragment>
                  ))}
                </>
              ) : (
                'No record behind it'
              )}
            </span>
          </header>
          {facts.length > 0 && (
            <p className="facts">
              {facts.map((c) => (
                <span key={c}>
                  <i>{c}</i> {cell(row[c])}
                </span>
              ))}
            </p>
          )}
          {parts.map((c) => {
            const text = cell(row[c]),
              cut = c !== 'answer' && full !== row.id && long(text);
            return (
              <section key={c}>
                <h3>{c}</h3>
                <div className={cut ? 'value is-cut' : 'value'}>{text}</div>
                {cut && (
                  <button type="button" className="link" onClick={() => unfold(row.id)}>
                    Show all
                  </button>
                )}
              </section>
            );
          })}
        </article>
        {judging ? (
          <div className="row-foot judge">
            {wrong !== undefined && (
              <input
                className="note"
                ref={focusQuietly}
                aria-label="What is wrong"
                placeholder="What is wrong? You can leave this empty."
                value={wrong}
                onChange={(e) => judging.mark({ ...marks, wrong: { ...marks.wrong, [row.id]: e.target.value } })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !last) {
                    show(rows[at + 1].id);
                  }
                }}
              />
            )}
            <div className="pager">
              <div>
                {previous}
                {where}
              </div>
              <div>
                <button
                  type="button"
                  className="btn is-not"
                  aria-pressed={wrong !== undefined}
                  onClick={() =>
                    judging.mark({ ...marks, wrong: wrong === undefined ? { ...marks.wrong, [row.id]: '' } : others })
                  }
                >
                  Not right
                </button>
                <button
                  type="button"
                  className={last ? 'btn' : 'btn is-main'}
                  disabled={last}
                  onClick={() => show(rows[at + 1].id)}
                >
                  Next
                </button>
              </div>
            </div>
            <div className="sum">
              <span>
                {marks.seen.length.toLocaleString('en-US')} of {total.toLocaleString('en-US')} looked at
                {bad > 0 && `, ${bad} not right`}
              </span>
              <button
                type="button"
                className={last && !sent ? 'btn is-main' : 'btn'}
                disabled={sent}
                onClick={() => judging.tell(message)}
              >
                {sent ? 'Sent to the lead' : 'Send to the lead'}
              </button>
            </div>
          </div>
        ) : (
          <div className="row-foot">
            <div className="pager">
              {previous}
              {where}
              <button type="button" className="btn" disabled={last} onClick={() => show(rows[at + 1].id)}>
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="pane-in is-wide">
      {onBack && <Back to="Datasets" onClick={onBack} />}
      <header className="title">
        <div className="title-line">
          <h2>{name}</h2>
          <div className="buttons">
            <button type="button" className="btn" onClick={() => look('history')}>
              History
            </button>
          </div>
        </div>
        {data && <p>{data.description}</p>}
        {data && (
          <p>
            {data.kind === 'table' ? count(total, 'row') : count(data.tasks.length, 'task')}. Made on{' '}
            {day(data.created)}.
            {data.kind === 'harbor'
              ? ' Graded by its own tests.'
              : data.graded && ` Graded by ${data.graded.join(', ') || 'exact answer'}.`}
            {data.from && (
              <>
                {' '}
                Read from{' '}
                <a className="link" href={pageOf(data.from)} target="_blank" rel="noreferrer">
                  {data.from.hub === 'harbor' ? 'Harbor Hub' : 'Hugging Face'}, version{' '}
                  {data.from.version.replace('sha256:', '').slice(0, 7)}
                </a>
              </>
            )}
          </p>
        )}
        {!data && !error && <p className="soft shimmer">Reading</p>}
      </header>
      <Failed error={error} />
      {table &&
        (total === 0 ? (
          <p className="soft">No rows yet. They appear here as they are added.</p>
        ) : (
          <>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Row</th>
                    {columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                    <th>From</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} onClick={() => show(r.id)}>
                      <td>
                        <button type="button" className="soft" aria-label={`Open row ${r.id.slice(1)}`}>
                          {r.id.slice(1)}
                        </button>
                      </td>
                      {columns.map((c) => (
                        <td key={c}>
                          <div>{cell(r[c])}</div>
                        </td>
                      ))}
                      <td>
                        <div className="soft">{r.sources.join(', ')}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {total > 100 && (
              <div className="pager">
                <button type="button" className="btn" disabled={offset === 0} onClick={() => move(offset - 100)}>
                  Previous
                </button>
                <span className="soft">
                  {offset + 1} to {Math.min(offset + 100, total)} of {total.toLocaleString('en-US')}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={offset + 100 >= total}
                  onClick={() => move(offset + 100)}
                >
                  Next
                </button>
              </div>
            )}
            {table.spread.length > 0 && (
              <div className="folds">
                {table.spread.map(({ column, values }) => (
                  <Fold
                    key={column}
                    name={`How many of each ${column}`}
                    open={column === 'answer' || table.spread.length === 1}
                  >
                    <ul className="bars">
                      {values.map(([value, n]) => (
                        <li key={value}>
                          <span>{value || '(empty)'}</span>
                          <i>
                            <i style={{ width: `${(n / values[0][1]) * 100}%` }} />
                          </i>
                          <b>{n.toLocaleString('en-US')}</b>
                        </li>
                      ))}
                    </ul>
                  </Fold>
                ))}
              </div>
            )}
          </>
        ))}
      {data?.kind === 'harbor' &&
        (data.tasks.length === 0 ? (
          <p className="soft">No tasks yet. They appear here as they are written.</p>
        ) : (
          <div className="rows">
            {data.tasks.map((t) => (
              <button type="button" className="row" key={t.name} onClick={() => onTask(t.name)}>
                <span className="row-main">
                  <b>{t.title}</b>
                  <span className="soft">{t.description || t.name}</span>
                </span>
                <Checked check={t.check} />
                <Icon name="right" />
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}

function TaskView({ dataset, task, onBack }: { dataset: string; task: string; onBack: () => void }) {
  const { data, error } = useApi(`/datasets/${dataset}/tasks/${task}`, taskPageShape, 4000);
  const [file, pick] = useState<string | null>(null),
    title = data && /^#\s+(.+)$/m.exec(data.readme)?.[1];
  return (
    <div className="pane-in is-wide">
      <Back to="All tasks" onClick={onBack} />
      <Failed error={error} />
      {data && (
        <>
          <header className="title with-status">
            <div>
              <h2>{title ?? task}</h2>
              {title && <p>{task}</p>}
              {data.description && <p>{data.description}</p>}
            </div>
            <Checked check={data.check} />
          </header>
          <div className="task">
            <nav className="files" aria-label="Files">
              <button type="button" aria-pressed={file === null} onClick={() => pick(null)}>
                Overview
              </button>
              <Branch files={data.files} under="" file={file} pick={pick} />
            </nav>
            {file !== null ? (
              <FileView key={file} dataset={dataset} task={task} file={file} />
            ) : (
              <div className="task-main">
                {data.readme ? (
                  <Text>{data.readme.replace(/^#\s+.+\n?/m, '')}</Text>
                ) : (
                  !data.description && <p className="soft">This task has no description.</p>
                )}
                {data.instructions.map(({ step, text }) => (
                  <Fold
                    className="card case"
                    key={step}
                    open
                    name={
                      <>
                        <b>What the agent is told</b>
                        {step && <span className="soft"> {step}</span>}
                      </>
                    }
                  >
                    {text ? <Text>{text}</Text> : <p className="soft">The instruction is not written yet.</p>}
                  </Fold>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** The files of one folder, folders first. Folders are open from the start: a task has few files. */
function Branch({
  files,
  under,
  file,
  pick,
}: {
  files: Array<string>;
  under: string;
  file: string | null;
  pick: (file: string) => void;
}) {
  const here = files.flatMap((f) => (f.startsWith(under) ? [f.slice(under.length)] : [])),
    folders = [...new Set(here.flatMap((f) => (f.includes('/') ? [f.slice(0, f.indexOf('/'))] : [])))];
  return (
    <ul>
      {folders.map((name) => (
        <li key={`${name}/`}>
          <Fold name={name} open>
            <Branch files={files} under={`${under}${name}/`} file={file} pick={pick} />
          </Fold>
        </li>
      ))}
      {here.flatMap((name) =>
        name.includes('/')
          ? []
          : [
              <li key={name}>
                <button type="button" aria-pressed={file === under + name} onClick={() => pick(under + name)}>
                  <Icon name="sheet" size={14} />
                  <span>{name}</span>
                </button>
              </li>,
            ],
      )}
    </ul>
  );
}
function FileView({ dataset, task, file }: { dataset: string; task: string; file: string }) {
  const { data, error } = useApi(
    `/datasets/${dataset}/tasks/${task}/file?path=${encodeURIComponent(file)}`,
    taskFileShape,
    4000,
  );
  return (
    <div className="task-main">
      <h3>{file}</h3>
      <Failed error={error} />
      {data && (data.text ? <pre className="code">{data.text}</pre> : <p className="soft">This file is empty.</p>)}
    </div>
  );
}

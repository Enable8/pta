import { Fragment, useEffect, useState } from 'react';
import { datasetPageShape, datasetsShape, taskFileShape, taskPageShape } from '../../server/shapes.ts';
import type { From, Hub } from '../../server/shapes.ts';
import { useApi } from './api.ts';
import { Back, Failed, Fold, Text, cell, count, day } from './bits.tsx';
import { Deletable } from './deletable.tsx';
import { Badge, Tabs } from './edit.tsx';
import { Icon } from './icons.tsx';
import { History } from './history.tsx';
import { Link } from './main.tsx';
import { Scoreboard } from './scoreboard.tsx';
import { Suggested } from './suggested.tsx';

const Checked = ({ check }: { check: { passed: boolean } | null }) => (check ? <span className={`status ${check.passed ? 'is-good' : 'is-failed'}`}><Icon name={check.passed ? 'tick' : 'cross'} size={14} />{check.passed ? 'Check passed' : 'Check failed'}</span> : <span className="status">Not checked yet</span>);

const pageOf = ({ hub, id, version }: From) => (hub === 'harbor' ? `https://hub.harborframework.com/datasets/${id}` : `https://huggingface.co/datasets/${id}/tree/${version}`);

const TYPES = [['all', 'All'], ['table', 'Tables'], ['harbor', 'Tasks']] as const;
export function Datasets() {
  const { data, error, reload } = useApi('/datasets', datasetsShape, 4000), [type, turn] = useState<typeof TYPES[number][0]>('all');
  const [text, set] = useState(''), [query, ask] = useState(''), [only, filter] = useState<Hub | null>(null), wanted = text.trim();
  useEffect(() => { const timer = setTimeout(() => ask(wanted), 300); return () => clearTimeout(timer); }, [wanted]);
  const of = (id: typeof type) => data?.filter((d) => id === 'all' || d.kind === id) ?? [], words = wanted.toLowerCase().split(/\s+/);
  // An imported dataset is also found by its name on the hub, and by the link to it.
  const fits = ({ name, description, from }: { name: string; description: string; from?: From }) => { const about = `${name} ${description} ${from?.id ?? ''}`.toLowerCase(); return words.every((w) => about.includes(w)) || (from !== undefined && wanted.startsWith('http') && `${wanted}/`.includes(`/${from.id}/`)); };
  const shown = wanted ? of('all').filter(fits) : of(type);
  return (
    <div className="plain"><div className="plain-in"><header className="title"><h1>Datasets</h1></header>
      <div className="find"><input type="search" autoFocus spellCheck={false} aria-label="Search datasets" placeholder="Search, or paste a link" value={text} onChange={(e) => set(e.target.value)} /></div><Failed error={error} />
      {!wanted && data?.length === 0 && <p className="soft">No datasets yet. Search for one, or ask in a chat.</p>}
      {!wanted && data && data.length > 0 && <Tabs all={TYPES.map(([id, label]) => [id, `${label} ${of(id).length}`] as const)} now={type} onOpen={turn} />}
      {!wanted && data && data.length > 0 && !shown.length && <p className="soft">None yet.</p>}
      {shown.length > 0 && <div className="rows">{shown.map((d) => <Deletable key={d.name} name={d.name} path={`/datasets/${d.name}`} question="Delete this dataset, with its history and scores? Models trained on it stay." onDeleted={reload}><Link className="row" to={`/datasets/${d.name}`}><span className="tile"><Icon name={d.kind === 'table' ? 'data' : 'model'} /></span><span className="row-main"><span className="badges"><b>{d.name}</b><Badge>{d.kind === 'table' ? 'Table' : 'Tasks'}</Badge></span><span className="soft">{d.description}</span></span><span className="row-end">{count(d.size, d.kind === 'table' ? 'row' : 'task')}<small>{day(d.created)}</small></span><Icon name="right" /></Link></Deletable>)}</div>}
      {wanted && query && <Suggested key={query} query={query} only={only} onOnly={filter} />}
    </div></div>
  );
}

/** A dataset as it lies beside a conversation, and on a page of its own. */
export function DatasetBody({ name, task, scores = false, onTask, onBack }: { name: string; /** Opens on the scoreboard. */ scores?: boolean; task: string | undefined; onTask: (task: string | undefined) => void; onBack?: () => void }) {
  const [offset, move] = useState(0), [open, show] = useState<string | null>(null), [view, look] = useState<'history' | 'scores' | null>(scores ? 'scores' : null);
  const { data, error } = useApi(`/datasets/${name}?offset=${offset}`, datasetPageShape, 4000);
  if (task) { return <TaskView key={task} dataset={name} task={task} onBack={() => onTask(undefined)} />; }
  if (view === 'history') { return <History dataset={name} onBack={() => look(null)} />; }
  if (view === 'scores' && data) { return <Scoreboard dataset={name} kind={data.kind} onBack={() => look(null)} />; }
  const table = data?.kind === 'table' ? data : null, { columns, total, rows } = table ?? { columns: [], total: 0, rows: [] }, at = rows.findIndex((r) => r.id === open), row = at < 0 ? undefined : rows[at];
  if (row) { return (
    <div className="pane-in">
      <Back to="All rows" onClick={() => show(null)} />
      <article className="card case">
        <header><b>Row {row.id.slice(1)}</b><span className="soft">{row.sources.length ? <>From {row.sources.map((s, n) => <Fragment key={s}>{n > 0 && ', '}{s.startsWith('https://') ? <a href={s} target="_blank" rel="noreferrer">{s}</a> : s}</Fragment>)}</> : 'No record behind it'}</span></header>
        {columns.map((c) => <section key={c}><h3>{c}</h3><div className="value">{cell(row[c])}</div></section>)}
      </article>
      <div className="pager"><button type="button" className="btn" disabled={at === 0} onClick={() => show(rows[at - 1].id)}>Previous</button><span className="soft">{offset + at + 1} of {total.toLocaleString('en-US')}</span><button type="button" className="btn" disabled={at === rows.length - 1} onClick={() => show(rows[at + 1].id)}>Next</button></div>
    </div>
  ); }
  return (
    <div className="pane-in is-wide">
      {onBack && <Back to="Datasets" onClick={onBack} />}
      <header className="title"><div className="title-line"><h2>{name}</h2><div className="buttons"><button type="button" className="btn" onClick={() => look('history')}>History</button>{data?.scorable && <button type="button" className="btn" onClick={() => look('scores')}>Scoreboard</button>}</div></div>{data && <p>{data.description}</p>}{data && <p>{data.kind === 'table' ? count(total, 'row') : count(data.tasks.length, 'task')}. Made on {day(data.created)}.{data.kind === 'harbor' ? ' Graded by its own tests.' : data.graded && ` Graded by ${data.graded.join(', ') || 'exact answer'}.`}{data.from && <> Read from <a className="link" href={pageOf(data.from)} target="_blank" rel="noreferrer">{data.from.hub === 'harbor' ? 'Harbor Hub' : 'Hugging Face'}, version {data.from.version.replace('sha256:', '').slice(0, 7)}</a></>}</p>}{!data && !error && <p className="soft shimmer">Reading</p>}</header><Failed error={error} />
      {table && (total === 0 ? <p className="soft">No rows yet. They appear here as they are added.</p> : <>
        <div className="table"><table>
          <thead><tr><th>Row</th>{columns.map((c) => <th key={c}>{c}</th>)}<th>From</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} onClick={() => show(r.id)}><td><button type="button" className="soft" aria-label={`Open row ${r.id.slice(1)}`}>{r.id.slice(1)}</button></td>{columns.map((c) => <td key={c}><div>{cell(r[c])}</div></td>)}<td><div className="soft">{r.sources.join(', ')}</div></td></tr>)}</tbody>
        </table></div>
        {total > 100 && <div className="pager"><button type="button" className="btn" disabled={offset === 0} onClick={() => move(offset - 100)}>Previous</button><span className="soft">{offset + 1} to {Math.min(offset + 100, total)} of {total.toLocaleString('en-US')}</span><button type="button" className="btn" disabled={offset + 100 >= total} onClick={() => move(offset + 100)}>Next</button></div>}
        {table.spread.length > 0 && <div className="folds">{table.spread.map(({ column, values }) => <Fold key={column} name={`How many of each ${column}`} open={column === 'answer' || table.spread.length === 1}><ul className="bars">{values.map(([value, n]) => <li key={value}><span>{value || '(empty)'}</span><i><i style={{ width: `${(n / values[0][1]) * 100}%` }} /></i><b>{n.toLocaleString('en-US')}</b></li>)}</ul></Fold>)}</div>}
      </>)}
      {data?.kind === 'harbor' && (data.tasks.length === 0 ? <p className="soft">No tasks yet. They appear here as they are written.</p>
        : <div className="rows">{data.tasks.map((t) => <button type="button" className="row" key={t.name} onClick={() => onTask(t.name)}><span className="row-main"><b>{t.title}</b><span className="soft">{t.description || t.name}</span></span><Checked check={t.check} /><Icon name="right" /></button>)}</div>)}
    </div>
  );
}

function TaskView({ dataset, task, onBack }: { dataset: string; task: string; onBack: () => void }) {
  const { data, error } = useApi(`/datasets/${dataset}/tasks/${task}`, taskPageShape, 4000);
  const [file, pick] = useState<string | null>(null), title = data && /^#\s+(.+)$/m.exec(data.readme)?.[1];
  return (
    <div className="pane-in is-wide">
      <Back to="All tasks" onClick={onBack} /><Failed error={error} />
      {data && <><header className="title with-status"><div><h2>{title ?? task}</h2>{title && <p>{task}</p>}{data.description && <p>{data.description}</p>}</div><Checked check={data.check} /></header>
        <div className="task"><nav className="files" aria-label="Files"><button type="button" aria-pressed={file === null} onClick={() => pick(null)}>Overview</button><Branch files={data.files} under="" file={file} pick={pick} /></nav>
        {file !== null ? <FileView key={file} dataset={dataset} task={task} file={file} /> : <div className="task-main">
        {data.readme ? <Text>{data.readme.replace(/^#\s+.+\n?/m, '')}</Text> : !data.description && <p className="soft">This task has no description.</p>}
        {data.instructions.map(({ step, text }) => <Fold className="card case" key={step} open name={<><b>What the agent is told</b>{step && <span className="soft"> {step}</span>}</>}>{text ? <Text>{text}</Text> : <p className="soft">The instruction is not written yet.</p>}</Fold>)}</div>}</div></>}
    </div>
  );
}

/** The files of one folder, folders first. Folders are open from the start: a task has few files. */
function Branch({ files, under, file, pick }: { files: Array<string>; under: string; file: string | null; pick: (file: string) => void }) {
  const here = files.flatMap((f) => (f.startsWith(under) ? [f.slice(under.length)] : [])), folders = [...new Set(here.flatMap((f) => (f.includes('/') ? [f.slice(0, f.indexOf('/'))] : [])))];
  return (
    <ul>
      {folders.map((name) => <li key={`${name}/`}><Fold name={name} open><Branch files={files} under={`${under}${name}/`} file={file} pick={pick} /></Fold></li>)}
      {here.flatMap((name) => (name.includes('/') ? [] : [<li key={name}><button type="button" aria-pressed={file === under + name} onClick={() => pick(under + name)}><Icon name="sheet" size={14} /><span>{name}</span></button></li>]))}
    </ul>
  );
}
function FileView({ dataset, task, file }: { dataset: string; task: string; file: string }) {
  const { data, error } = useApi(`/datasets/${dataset}/tasks/${task}/file?path=${encodeURIComponent(file)}`, taskFileShape, 4000);
  return <div className="task-main"><h3>{file}</h3><Failed error={error} />{data && (data.text ? <pre className="code">{data.text}</pre> : <p className="soft">This file is empty.</p>)}</div>;
}

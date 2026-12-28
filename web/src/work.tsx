import { useMemo } from 'react';
import { fieldIn, isObject, numberIn, stringIn } from '../../server/shapes.ts';
import type { Agent, Block, Item, Live } from '../../server/shapes.ts';
import { useConversation } from './api.ts';
import { Back, Fold, Text, count } from './bits.tsx';
import { Icon } from './icons.tsx';

type Call = Extract<Block, { type: 'call' }>;
type Result = Extract<Item, { type: 'result' }>;
export interface Job { call: string; agent: string; title: string; task: string; conversation: number | null; state: 'working' | 'done' | 'failed' }

const WORDS: Record<string, [doing: string, done: string]> = {
  shell: ['Running', 'Ran'], web_search: ['Searching the web', 'Searched the web'], finish_step: ['Finishing the step', 'Finished the step'], delegate: ['Handing over work', 'Handed over work'], read_skill: ['Reading the skill', 'Read the skill'], list_systems: ['Looking at the systems', 'Looked at the systems'], search_records: ['Searching', 'Searched'], count_values: ['Counting', 'Counted'], read_records: ['Reading', 'Read'],
  list_datasets: ['Looking at the datasets', 'Looked at the datasets'], create_dataset: ['Creating', 'Created'], read_rows: ['Reading rows of', 'Read rows of'], import_records: ['Copying records into', 'Copied records into'], import_file: ['Copying a file into', 'Copied a file into'], add_rows: ['Adding rows to', 'Added rows to'],
  update_rows: ['Changing rows of', 'Changed rows of'], remove_rows: ['Removing rows from', 'Removed rows from'], split_rows: ['Splitting', 'Split'], profile_dataset: ['Counting what is in', 'Counted what is in'], list_tasks: ['Looking at the tasks of', 'Looked at the tasks of'],
  read_task: ['Reading the task', 'Read the task'], write_task: ['Writing the task', 'Wrote the task'], check_task: ['Testing the task', 'Tested the task'], remove_task: ['Removing the task', 'Removed the task'], prepare_training: ['Preparing the training', 'Prepared the training'], list_models: ['Looking at the models', 'Looked at the models'], score_models: ['Scoring models on', 'Scored models on'], start_training: ['Asking you about the training', 'Asked you about the training'],
};
const SYSTEMS: Record<string, string> = { gmail: 'Gmail', outlook: 'Outlook', slack: 'Slack', salesforce: 'Salesforce', zendesk: 'Zendesk', sap: 'SAP', workday: 'Workday', github: 'GitHub', confluence: 'Confluence', notion: 'Notion', linear: 'Linear', servicenow: 'ServiceNow' };
export function phrase({ name, args }: Call, done: boolean): string {
  // A tool of an MCP server (`toolNames` in server/mcp.ts).
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? [];
  if (tool !== undefined) { return `${done ? 'Used' : 'Using'} ${tool} at ${server}`; }
  const word = WORDS[name]?.[done ? 1 : 0] ?? name, system = SYSTEMS[String(args['system'])] ?? '';
  const filter = [args['text'] && `“${String(args['text'])}”`, ...Object.values(isObject(args['where']) ? args['where'] : {})].filter(Boolean).join(', ');
  if (name === 'search_records') { return `${word} ${system}${filter ? ` for ${filter}` : ''}`; }
  if (name === 'count_values') { return `${word} each ${String(args['field'] ?? 'value')} in ${system}`; }
  if (name === 'read_records') { const sources = fieldIn(args, 'sources'), n = Array.isArray(sources) ? sources.length : 0; return `${word} ${count(n, 'record')} in full`; }
  if (name === 'shell') { const command = String(args['command'] ?? '').split('\n')[0]; return `${word} ${command.length > 80 ? `${command.slice(0, 80)}…` : command}`; }
  const about = args['step'] ?? args['task'] ?? args['dataset'] ?? args['name'] ?? args['skill'] ?? args['training'];
  return `${word}${typeof about === 'string' && name !== 'delegate' ? ` ${about}` : ''}`;
}
export const resultsOf = (items: Array<Item>) => new Map(items.flatMap((i) => (i.type === 'result' ? [[i.call, i] as const] : [])));

/** Every piece of work the lead handed out, read from its own conversation. */
export function jobsOf(items: Array<Item>, live: Live): Array<Job> {
  const results = resultsOf(items);
  return items.flatMap((i) => (i.type !== 'assistant' ? [] : i.blocks.flatMap((b): Array<Job> => {
    if (b.type !== 'call' || b.name !== 'delegate') { return []; }
    const result = results.get(b.id), running = live.calls.find((c) => c.id === b.id);
    return [{ call: b.id, agent: String(b.args['agent']), title: String(b.args['title'] ?? ''), task: String(b.args['task'] ?? ''), conversation: numberIn(result?.details ?? running?.details, 'conversation') ?? null, state: result ? (result.failed ? 'failed' : 'done') : live.busy ? 'working' : 'failed' }];
  })));
}
export function doing(items: Array<Item>, live: Live): string {
  const last = [...items.flatMap((i) => (i.type === 'assistant' ? i.blocks : [])), ...live.blocks].at(-1);
  if (last?.type === 'call' && (live.calls.length || live.blocks.length)) { return phrase(last, false); }
  return live.blocks.at(-1)?.type === 'text' ? 'Writing' : 'Thinking';
}
export const Status = ({ state }: { state: Job['state'] | 'rests' }) => (
  <span className={`status is-${state}`}>{state === 'done' ? <Icon name="tick" size={14} /> : state === 'failed' ? <Icon name="cross" size={14} /> : <i className="dot" />}{{ working: 'Working', done: 'Done', failed: 'Stopped', rests: 'Ready' }[state]}</span>
);

function CallLine({ call, result, running, onDataset }: { call: Call; result: Result | undefined; running: boolean; onDataset: (name: string) => void }) {
  const dataset = stringIn(result?.details, 'dataset');
  return (
    <Fold className={result?.failed ? 'step is-failed' : 'step'} name={<span className={!result && running ? 'shimmer' : ''}>{phrase(call, !!result)}{result?.failed ? ', which failed' : ''}</span>}>
      {dataset && !result?.failed && <button type="button" className="link" onClick={() => onDataset(dataset)}>Open {dataset}</button>}
      <pre>{JSON.stringify(call.args, null, 2)}</pre>{result && <pre>{result.text}</pre>}
    </Fold>
  );
}

type Part = { key: string; type: 'said' | 'text' | 'error'; text: string } | { key: string; type: 'steps'; steps: Array<{ key: string; block: Exclude<Block, { type: 'text' }> }> } | { key: string; type: 'job'; call: Call };
/** Words stay as they are. What was done between them becomes one line that opens. */
function partsOf(items: Array<Item>, live: Live): Array<Part> {
  const parts: Array<Part> = [];
  const add = (block: Block, key: string) => {
    if (block.type === 'text') { if (block.text.trim()) { parts.push({ key, type: 'text', text: block.text }); } return; }
    if (block.type === 'call' && block.name === 'delegate') { parts.push({ key, type: 'job', call: block }); return; }
    const last = parts.at(-1);
    if (last?.type === 'steps') { last.steps.push({ key, block }); } else { parts.push({ key, type: 'steps', steps: [{ key, block }] }); }
  };
  for (const item of items) {
    if (item.type === 'user') { parts.push({ key: `${item.id}`, type: 'said', text: item.text }); }
    if (item.type === 'assistant') { item.blocks.forEach((b, n) => add(b, `${item.id}-${n}`)); if (item.error) { parts.push({ key: `${item.id}-e`, type: 'error', text: item.error }); } }
  }
  live.blocks.forEach((b, n) => add(b, `live-${n}`));
  return parts;
}
/** What the steps were about, each thing named once. */
const sumUp = (blocks: Array<Block>): string => {
  const calls = blocks.filter((b) => b.type === 'call'), kinds = [...new Set(calls.map((c) => (c.name === 'search_records' || c.name === 'count_values' ? `${c.name === 'search_records' ? 'Searched' : 'Counted in'} ${SYSTEMS[String(c.args['system'])] ?? ''}` : phrase(c, true))))];
  const [first = 'Thought about it', ...rest] = kinds;
  return [first, ...rest.map((k) => k[0].toLowerCase() + k.slice(1))].slice(0, 3).join(', ') + (kinds.length > 3 ? ` and ${count(kinds.length - 3, 'more thing')}` : '');
};

export function Talk({ items, live, who, job, onDataset, flat = false }: { items: Array<Item>; live: Live; who: string; job?: (call: string) => React.ReactNode; onDataset: (name: string) => void; /** Shows every step instead of one line for several. */ flat?: boolean }) {
  const results = useMemo(() => resultsOf(items), [items]), parts = partsOf(items, live);
  const step = ({ key, block }: { key: string; block: Block }) => block.type === 'call' ? <CallLine key={key} call={block} result={results.get(block.id)} running={live.busy} onDataset={onDataset} />
    : block.type === 'thinking' && block.text.trim() ? <Fold key={key} className="step" name="Thought about it"><p className="thought">{block.text}</p></Fold> : null;
  return parts.map((p, n) => {
    if (p.type === 'said') { return flat ? <Fold key={p.key} className="brief" name="The task it was given"><Text>{p.text}</Text></Fold> : <div className="said" key={p.key}>{p.text}</div>; }
    if (p.type === 'text') { return <div className="spoke" key={p.key}>{!flat && parts.slice(0, n).findLast((x) => x.type === 'said' || x.type === 'text')?.type === 'said' && <b className="who">{who}</b>}<Text>{p.text}</Text></div>; }
    if (p.type === 'error') { return <p className="error" key={p.key}>{p.text}</p>; }
    if (p.type === 'job') { return <div key={p.key}>{job?.(p.call.id)}</div>; }
    if (p.type !== 'steps') { return null; }
    const calls = p.steps.filter((s) => s.block.type === 'call');
    if (flat || calls.length < 2) { return <div className="steps" key={p.key}>{p.steps.map(step)}</div>; }
    return <Fold key={p.key} className="step" name={<>{sumUp(p.steps.map((s) => s.block))} <span className="soft steps-n">{count(calls.length, 'step')}</span></>}><div className="steps">{p.steps.map(step)}</div></Fold>;
  });
}

const spent = (usd: number) => (usd < 0.01 ? 'less than $0.01' : `about $${usd.toFixed(2)}`);
const stepsIn = (items: Array<Item>) => items.reduce((n, i) => n + (i.type === 'result' ? 1 : 0), 0);

/** One piece of work, with what happens in it right now. In the conversation it is a card, on the board a row. */
export function JobRow({ job, agent, onOpen, card = false }: { job: Job; agent: Agent | undefined; onOpen: () => void; card?: boolean }) {
  const { items, live, ready } = useConversation(job.conversation);
  return (
    <button type="button" className={card ? 'job is-card' : 'job'} onClick={onOpen} disabled={job.conversation === null}>
      <span className="job-main">
        <b>{agent?.name ?? job.agent}</b><span>{job.title}</span>
        {job.state === 'working' && <span className="shimmer">{ready ? doing(items, live) : 'Starting'}</span>}
        {ready && job.conversation !== null && <small>{count(stepsIn(items), 'step')}, {spent(live.cost)} at list prices</small>}
      </span>
      <Status state={job.state} /><Icon name="right" />
    </button>
  );
}
export function Board({ agents, jobs, items, live, onOpen }: { agents: Array<Agent>; jobs: Array<Job>; items: Array<Item>; live: Live; onOpen: (job: Job) => void }) {
  const agent = (id: string) => agents.find((a) => a.id === id), lead = agent('lead');
  const now = jobs.filter((j) => j.state === 'working'), before = jobs.filter((j) => j.state !== 'working').reverse(), free = agents.filter((a) => a.id !== 'lead' && !jobs.some((j) => j.agent === a.id));
  return (
    <div className="pane-in">
      <header className="title"><h2>{now.length ? `${count(now.length, 'agent')} at work` : live.busy ? 'The lead is at work' : jobs.length ? 'Nobody is working right now' : 'The team is ready'}</h2></header>
      <div className="rows">
        <div className="job"><span className="job-main"><b>{lead?.name}</b><span>The conversation with you</span>{live.busy && <span className="shimmer">{now.length ? `Waiting for ${now.map((j) => agent(j.agent)?.name.toLowerCase()).join(' and ')}` : doing(items, live)}</span>}<small>{count(stepsIn(items), 'step')}, {spent(live.cost)} at list prices</small></span><Status state={live.busy ? 'working' : 'rests'} /></div>
        {now.map((j) => <JobRow key={j.call} job={j} agent={agent(j.agent)} onOpen={() => onOpen(j)} />)}
      </div>
      {before.length > 0 && <section><h3>Earlier work</h3><div className="rows">{before.map((j) => <JobRow key={j.call} job={j} agent={agent(j.agent)} onOpen={() => onOpen(j)} />)}</div></section>}
      {free.length > 0 && <section><h3>{jobs.length ? 'Not needed so far' : 'Who can help'}</h3><div className="rows">{free.map((a) => <div className="job" key={a.id}><span className="job-main"><b>{a.name}</b><span className="soft">{a.description}</span></span></div>)}</div></section>}
    </div>
  );
}
export function JobView({ job, agent, onBack, onDataset }: { job: Job; agent: Agent | undefined; onBack: () => void; onDataset: (name: string) => void }) {
  const { items, live } = useConversation(job.conversation);
  return (
    <div className="pane-in">
      <Back to="The team" onClick={onBack} />
      <header className="title with-status"><div><h2>{job.title}</h2><p>{agent?.name}, {count(stepsIn(items), 'step')}, {spent(live.cost)} at list prices</p></div><Status state={job.state} /></header>
      <div className="talk is-flat"><Talk items={items} live={live} who={agent?.name ?? ''} onDataset={onDataset} flat />{live.busy && <p className="now"><i className="dot is-on" /><span className="shimmer">{doing(items, live)}</span></p>}{live.note && <p className="error">{live.note}</p>}</div>
    </div>
  );
}

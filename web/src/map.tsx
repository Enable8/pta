import { useContext } from 'react';
import type { ReactNode } from 'react';
import { stringIn } from '../../server/shapes.ts';
import type { Agent, Item, Live } from '../../server/shapes.ts';
import { Conversations, useConversation } from './api.ts';
import type { Conversation } from './api.ts';
import { count } from './bits.tsx';
import { kindOf, touchedBy, touchedIn } from './touched.ts';
import type { Kind, Thing } from './touched.ts';
import { doing } from './work.tsx';
import type { Job } from './work.tsx';

type State = Kind | 'think' | 'waits' | 'asks' | 'rests' | 'done' | 'failed';
/** What is under way right now, and with what. */
interface Now { state: State; things: Array<Thing> }
function nowOf({ items, live }: Pick<Conversation, 'items' | 'live'>): Now {
  if (live.calls.some((c) => c.status === 'sleeping' && stringIn(c.details, 'question'))) { return { state: 'asks', things: [] }; }
  const calls = [...items.flatMap((i) => (i.type === 'assistant' ? i.blocks : [])), ...live.blocks].flatMap((b) => (b.type === 'call' && live.calls.some((c) => c.id === b.id) ? [b] : []));
  const last = calls.at(-1);
  return last ? { state: kindOf(last), things: calls.flatMap(touchedBy) } : { state: 'think', things: [] };
}
/** The mark as an agent: its six bars move by what the agent does. */
export const Bars = () => <svg className="bars" width="22" height="20" viewBox="0 0 22 20" aria-hidden="true" focusable="false">{[0, 1, 2, 3, 4, 5].map((n) => <rect key={n} x={1 + (n % 3) * 7.5} y={n < 3 ? 1 : 11} width="5" height="8" rx="1" />)}</svg>;
export const Face = () => <span className="face"><Bars /></span>;

const ROW = 58, THING = 52;
/** Drawn 100 wide and stretched to its column. */
const line = (from: number, to: number) => `M0 ${from}C50 ${from} 50 ${to} 100 ${to}`;
const Lines = ({ height, children }: { height: number; children: ReactNode }) => <svg className="lines" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">{children}</svg>;
/** Who works with what: the lead, the work it handed out, and the systems and datasets that work touches. A line moves while something is under way. */
export function TeamMap({ agents, jobs, items, live, sizes, onOpen, onDataset }: { agents: Array<Agent>; jobs: Array<Job>; items: Array<Item>; live: Live; sizes: ReadonlyMap<string, string>; onOpen: (job: Job) => void; onDataset: (name: string) => void }) {
  const all = useContext(Conversations), lead: Now = live.busy ? nowOf({ items, live }) : { state: jobs.some((j) => j.state === 'working') ? 'waits' : 'rests', things: [] };
  const work = jobs.map((job) => {
    const it = job.conversation === null ? undefined : all.get(job.conversation), rest: Now = { state: job.state === 'working' ? 'think' : job.state === 'watching' ? 'waits' : job.state, things: [] };
    return { job, touched: it ? touchedIn(it.items) : [], now: it && job.state === 'working' ? nowOf(it) : rest };
  });
  const from = work.length ? work : [{ touched: touchedIn(items), now: lead }];
  const things = [...new Map(from.flatMap((w) => [...w.touched, ...w.now.things]).map((t) => [t.name, t])).values()].sort((a, b) => Number(a.dataset) - Number(b.dataset));
  const height = Math.max(work.length * ROW, things.length * THING, 96), at = (n: number, of: number) => (height * (n + .5)) / of;
  const uses = (w: (typeof from)[number], t: Thing) => w.now.things.some((x) => x.name === t.name);
  return (
    <div className={work.length ? 'map' : 'map is-lead'} style={{ height }}>
      <div className={`node is-lead is-${lead.state}`}><Bars /><b>{agents.find((a) => a.id === 'lead')?.name ?? 'Lead'}</b></div>
      {work.length > 0 && <Lines height={height}>{work.map(({ job }, n) => <path key={job.call} data-who={job.agent} d={line(height / 2, at(n, work.length))} />)}</Lines>}
      {work.length > 0 && <div className="nodes">{work.map(({ job, now }) => <Node key={job.call} job={job} state={now.state} agent={agents.find((a) => a.id === job.agent)?.name ?? job.agent} onOpen={() => onOpen(job)} />)}</div>}
      <Lines height={height}>{from.flatMap((w, n) => things.map((t, m) => (uses(w, t) || w.touched.some((x) => x.name === t.name)) && <path key={`${n} ${t.name}`} data-who={'job' in w ? w.job.agent : undefined} className={!uses(w, t) ? '' : w.now.state === 'write' ? 'is-on' : 'is-on is-back'} d={line(at(n, from.length), at(m, things.length))} />))}</Lines>
      <div className="things">{things.map((t) => {
        const on = from.some((w) => uses(w, t)) ? 'thing is-on' : 'thing', size = sizes.get(t.name);
        return t.dataset && size !== undefined ? <button type="button" key={t.name} className={on} title={t.name} onClick={() => onDataset(t.name)}><b>{t.name}</b><small>{size}</small></button> : <div key={t.name} className={on} title={t.name}><b>{t.name}</b></div>;
      })}</div>
    </div>
  );
}
function Node({ job, state, agent, onOpen }: { job: Job; state: State; agent: string; onOpen: () => void }) {
  const { items, live, ready } = useConversation(job.conversation);
  const says = job.at ? `Watching, ${job.at.toLowerCase()}` : { asks: 'Asks you', done: `${agent}, done`, failed: `${agent}, stopped` }[state as string] ?? (ready ? doing(items, live) : 'Starting');
  return <button type="button" data-who={job.agent} className={`node is-${state}`} title={`${agent}: ${job.title}`} onClick={onOpen} disabled={job.conversation === null}><Bars /><span><b>{job.title || agent}</b><small>{says}</small></span></button>;
}
export const sizeOf = (kind: 'table' | 'harbor', size: number) => count(size, kind === 'harbor' ? 'task' : 'row');

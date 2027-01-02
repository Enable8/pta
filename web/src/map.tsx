import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { stringIn } from '../../server/shapes.ts';
import type { Agent, Item, Live } from '../../server/shapes.ts';
import { Conversations, useConversation } from './api.ts';
import type { Conversation } from './api.ts';
import { count } from './bits.tsx';
import { Icon } from './icons.tsx';
import { DARK, PLACES, kindOf, touchedBy, touchedIn } from './touched.ts';
import type { Kind, Thing } from './touched.ts';
import { doing } from './work.tsx';
import type { Job } from './work.tsx';

type State = Kind | 'think' | 'waits' | 'asks' | 'rests' | 'done' | 'failed';
/** What is under way right now, and with what. */
interface Now {
  state: State;
  things: Array<Thing>;
}
function nowOf({ items, live }: Pick<Conversation, 'items' | 'live'>): Now {
  if (live.calls.some((c) => c.status === 'sleeping' && stringIn(c.details, 'question'))) {
    return { state: 'asks', things: [] };
  }
  if (live.calls.some((c) => stringIn(c.details, 'waitsFor'))) {
    return { state: 'waits', things: [] };
  }
  const calls = [...items.flatMap((i) => (i.type === 'assistant' ? i.blocks : [])), ...live.blocks].flatMap((b) =>
    b.type === 'call' && live.calls.some((c) => c.id === b.id) ? [b] : [],
  );
  const last = calls.at(-1);
  return last ? { state: kindOf(last), things: calls.flatMap(touchedBy) } : { state: 'think', things: [] };
}
/** The mark as an agent: its six bars move by what the agent does. */
export const Bars = () => (
  <svg className="bars" width="22" height="20" viewBox="0 0 22 20" aria-hidden="true" focusable="false">
    {[0, 1, 2, 3, 4, 5].map((n) => (
      <rect key={n} x={1 + (n % 3) * 7.5} y={n < 3 ? 1 : 11} width="5" height="8" rx="1" />
    ))}
  </svg>
);
export const Face = () => (
  <span className="face">
    <Bars />
  </span>
);

/** Work that is done has one line, so that all of it has room. */
const ROW = 58,
  DONE = 32,
  THING = 52;
/** Drawn 100 wide and stretched to its column. */
const line = (from: number, to: number) => `M0 ${from}C50 ${from} 50 ${to} 100 ${to}`;
const Lines = ({ height, children }: { height: number; children: ReactNode }) => (
  <svg className="lines" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
    {children}
  </svg>
);
/** How close the map comes, and how far a press has to move before it drags the map instead of opening what is under it. */
const CLOSEST = 2,
  DRAG = 4;
/** All of the map shows at first. A pinch, the wheel with ctrl or the buttons bring it closer, and scrolling or dragging moves it. */
function useZoom(height: number) {
  const frame = useRef<HTMLDivElement>(null),
    press = useRef<{ x: number; y: number; far: boolean } | null>(null),
    [whole, setWhole] = useState(1),
    [own, setOwn] = useState(0),
    zoom = Math.max(own, whole);
  useLayoutEffect(() => {
    const measure = () => {
      if (frame.current) {
        setWhole(Math.min(1, Number.parseFloat(getComputedStyle(frame.current).maxHeight) / height) || 1);
      }
    };
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, [height]);
  /** What is under that point of the window stays under it. Without a point it is the middle. */
  const to = (next: number, x?: number, y?: number) => {
    const el = frame.current;
    if (!el) {
      return;
    }
    const box = el.getBoundingClientRect(),
      px = (x ?? box.left + box.width / 2) - box.left,
      py = (y ?? box.top + box.height / 2) - box.top,
      k = Math.min(CLOSEST, Math.max(whole, next));
    // Smaller than life the map keeps its width, and only what is on it shrinks.
    const left = ((el.scrollLeft + px) * Math.max(1, k)) / Math.max(1, zoom) - px,
      top = ((el.scrollTop + py) * k) / zoom - py;
    flushSync(() => setOwn(k > whole ? k : 0));
    el.scrollTo(left, top);
  };
  // React listens to the wheel in a way that cannot keep the browser from zooming the whole page.
  const wheel = useEffectEvent((e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      to(zoom * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) / 100), e.clientX, e.clientY);
    }
  });
  useEffect(() => {
    const el = frame.current;
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => el?.removeEventListener('wheel', wheel);
  }, []);
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      press.current = e.pointerType === 'mouse' && e.button === 0 ? { x: e.clientX, y: e.clientY, far: false } : null;
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const from = press.current,
        x = e.clientX - (from?.x ?? 0),
        y = e.clientY - (from?.y ?? 0);
      if (!from || e.buttons !== 1) {
        press.current = null;
        return;
      }
      if (!from.far && Math.abs(x) + Math.abs(y) <= DRAG) {
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.scrollBy(-x, -y);
      press.current = { x: e.clientX, y: e.clientY, far: true };
    },
    onClickCapture: (e: MouseEvent) => {
      if (press.current?.far) {
        e.stopPropagation();
      }
      press.current = null;
    },
  };
  return {
    frame,
    drag,
    zoom,
    closer: zoom < CLOSEST ? () => to(zoom * 1.5) : undefined,
    further: zoom > whole ? () => to(zoom / 1.5) : undefined,
  };
}
/** How much a dataset holds, and where that came from: a hub, connected systems by their id, or `web`. */
export interface Held {
  size: string;
  origins: Array<string>;
}
const IDS = new Map(Object.entries(PLACES).map(([id, name]) => [name, id]));
/** The logo of a system or a hub, and a globe for the web. What the person connected besides has the sign it has under Connectors. */
const Sign = ({ id }: { id: string | undefined }) =>
  id === 'web' ? (
    <Icon name="web" />
  ) : id !== undefined && id in PLACES ? (
    <img src={`/logos/${id}.svg`} className={DARK.has(id) ? 'dark-ink' : ''} alt="" />
  ) : (
    <Icon name="server" />
  );
/** More ended work of one kind of agent than this is one node, which opens when it is pressed. */
const MANY = 3;
interface Work {
  job: Job;
  touched: Array<Thing>;
  now: Now;
}
/** A node of the middle column: one piece of work, or a pile of the ended work of one kind of agent. */
interface Row {
  key: string;
  who?: string;
  work?: Work;
  pile?: Array<Work>;
  open?: boolean;
  touched: Array<Thing>;
  now: Now;
  high: number;
}
const ended = ({ now }: Work) => now.state === 'done' || now.state === 'failed';
const rowOf = (w: Work): Row => ({
  key: w.job.call,
  who: w.job.agent,
  work: w,
  touched: w.touched,
  now: w.now,
  high: w.now.state === 'done' ? DONE : ROW,
});
/** Who works with what: the lead, all the work it handed out, and the systems and datasets that work touches. A line moves while something is under way. */
export function TeamMap({
  agents,
  jobs,
  items,
  live,
  held,
  tools,
  onOpen,
  onDataset,
}: {
  agents: Array<Agent>;
  jobs: Array<Job>;
  items: Array<Item>;
  live: Live;
  held: ReadonlyMap<string, Held>;
  /** Where its buttons go, so that they never lie on the map. */ tools: HTMLElement | null;
  onOpen: (job: Job) => void;
  onDataset: (name: string) => void;
}) {
  const all = useContext(Conversations),
    lead: Now = live.busy
      ? nowOf({ items, live })
      : { state: jobs.some((j) => j.state === 'working') ? 'waits' : 'rests', things: [] };
  const work = jobs.map((job): Work => {
    const it = job.conversation === null ? undefined : all.get(job.conversation),
      rest: Now = {
        state: job.state === 'working' ? 'think' : job.state === 'watching' ? 'waits' : job.state,
        things: [],
      };
    return { job, touched: it ? touchedIn(it.items) : [], now: it && job.state === 'working' ? nowOf(it) : rest };
  });
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set()),
    [picked, pick] = useState<string | null>(null);
  const rows = work.flatMap((w): Array<Row> => {
    const who = w.job.agent,
      pile = ended(w) ? work.filter((x) => ended(x) && x.job.agent === who) : [],
      open = opened.has(who);
    if (pile.length <= MANY) {
      return [rowOf(w)];
    }
    // The pile stands where its first piece of work was. Open, the rest follows it there.
    return pile[0] !== w
      ? []
      : [
          {
            key: `all ${who}`,
            who,
            pile,
            open,
            touched: open ? [] : pile.flatMap((x) => x.touched),
            now: { state: 'done', things: [] },
            high: ROW,
          },
          ...(open ? pile.map(rowOf) : []),
        ];
  });
  const from: Array<Row> = rows.length ? rows : [{ key: 'lead', touched: touchedIn(items), now: lead, high: 0 }];
  const things = [
    ...new Map(from.flatMap((r) => [...r.touched, ...r.now.things]).map((t) => [t.name, t])).values(),
  ].sort((a, b) => Number(a.dataset) - Number(b.dataset));
  const sum = rows.reduce((n, r) => n + r.high, 0),
    height = Math.max(sum, things.length * THING, 96),
    at = (n: number, of: number) => (height * (n + 0.5)) / of;
  /** The middle of each node, from the top. Without any, the lead stands there alone. */
  const tops = rows.map((_, n) => rows.slice(0, n).reduce((a, r) => a + r.high, 0)),
    ys = rows.length ? rows.map((r, n) => (height * (tops[n] + r.high / 2)) / sum) : [height / 2];
  const uses = (r: Row, t: Thing) => r.now.things.some((x) => x.name === t.name),
    linked = (r: Row, t: Thing) => uses(r, t) || r.touched.some((x) => x.name === t.name);
  /** What the pointer or the keyboard is on. Its lines stand out, for a pile those of all its work, and the others step back. */
  const look = (e: { currentTarget: Element }) =>
    pick(e.currentTarget.querySelector('[data-key]:is(:hover, :focus-visible)')?.getAttribute('data-key') ?? null);
  const lit = (...keys: Array<string>) => (picked !== null && keys.includes(picked) ? ' is-picked' : ''),
    nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const { frame, drag, zoom, closer, further } = useZoom(height);
  return (
    <div className="map-view" ref={frame} {...drag}>
      {tools &&
        createPortal(
          <>
            <button type="button" aria-label="Zoom out" title="Zoom out" disabled={!further} onClick={further}>
              <Icon name="minus" />
            </button>
            <button type="button" aria-label="Zoom in" title="Zoom in" disabled={!closer} onClick={closer}>
              <Icon name="plus" />
            </button>
          </>,
          tools,
        )}
      <div
        className={`map${rows.length ? '' : ' is-lead'}${picked === null ? '' : ' has-picked'}`}
        style={{ height, zoom, width: `${Math.max(1, zoom) * 100}%` }}
        onPointerOver={look}
        onPointerLeave={look}
        onFocus={look}
        onBlur={look}
      >
        <div className={`node is-lead is-${lead.state}`}>
          <Bars />
          <b>{nameOf('lead')}</b>
        </div>
        {rows.length > 0 && (
          <Lines height={height}>
            {rows.map((r, n) => (
              <path key={r.key} data-who={r.who} className={lit(r.key, `all ${r.who}`)} d={line(height / 2, ys[n])} />
            ))}
          </Lines>
        )}
        {rows.length > 0 && (
          <div className="nodes" style={{ gridTemplateRows: rows.map((r) => `minmax(0, ${r.high}fr)`).join(' ') }}>
            {rows.map(({ key, who = '', work: w, pile = [], open }) => {
              const stopped = pile.filter((x) => x.now.state === 'failed').length;
              return w ? (
                <Node key={key} job={w.job} state={w.now.state} agent={nameOf(who)} onOpen={() => onOpen(w.job)} />
              ) : (
                <button
                  type="button"
                  key={key}
                  data-key={key}
                  data-who={who}
                  className="node is-pile"
                  aria-expanded={open}
                  onClick={() =>
                    setOpened((was) => {
                      const next = new Set(was);
                      if (!next.delete(who)) {
                        next.add(who);
                      }
                      return next;
                    })
                  }
                >
                  <Bars />
                  <span>
                    <b>{nameOf(who)}</b>
                    <small>
                      {count(pile.length, 'piece')} of work
                      {stopped > 0 && <span className="error">, {stopped} stopped</span>}
                    </small>
                  </span>
                  <Icon name={open ? 'down' : 'right'} />
                </button>
              );
            })}
          </div>
        )}
        <Lines height={height}>
          {from.flatMap((r, n) =>
            things.map(
              (t, m) =>
                linked(r, t) && (
                  <path
                    key={`${r.key} ${t.name}`}
                    data-who={r.who}
                    className={`${!uses(r, t) ? '' : r.now.state === 'write' ? 'is-on' : 'is-on is-back'}${lit(r.key, `all ${r.who}`, `thing ${t.name}`)}`}
                    d={line(ys[n], at(m, things.length))}
                  />
                ),
            ),
          )}
        </Lines>
        <div className="things">
          {things.map((t) => {
            const on = from.some((r) => uses(r, t)) ? 'thing is-on' : 'thing',
              it = held.get(t.name);
            return t.dataset && it ? (
              <button
                type="button"
                key={t.name}
                data-key={`thing ${t.name}`}
                className={on}
                title={t.name}
                onClick={() => onDataset(t.name)}
              >
                <b>{t.name}</b>
                <small>
                  {it.origins.length > 0 && (
                    <span className="came" title={`Data from: ${it.origins.map((id) => PLACES[id] ?? id).join(', ')}`}>
                      {it.origins.map((id) => (
                        <Sign key={id} id={id} />
                      ))}
                    </span>
                  )}
                  {it.size}
                </small>
              </button>
            ) : (
              <div key={t.name} data-key={`thing ${t.name}`} className={on} title={t.name}>
                {!t.dataset && <Sign id={IDS.get(t.name)} />}
                <b>{t.name}</b>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
function Node({ job, state, agent, onOpen }: { job: Job; state: State; agent: string; onOpen: () => void }) {
  const { items, live, ready } = useConversation(job.conversation);
  const says = job.at
    ? `Watching, ${job.at.toLowerCase()}`
    : ({ asks: 'Asks you', done: `${agent}, done`, failed: `${agent}, stopped` }[state as string] ??
      (ready ? doing(items, live) : 'Starting'));
  return (
    <button
      type="button"
      data-key={job.call}
      data-who={job.agent}
      className={`node is-${state}`}
      title={`${agent}: ${job.title}`}
      onClick={onOpen}
      disabled={job.conversation === null}
    >
      <Bars />
      <span>
        <b>{job.title || agent}</b>
        <small>{says}</small>
      </span>
    </button>
  );
}
export const sizeOf = (kind: 'table' | 'harbor', size: number) => count(size, kind === 'harbor' ? 'task' : 'row');

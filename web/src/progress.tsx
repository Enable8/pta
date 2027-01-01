import { useEffect, useRef, useState } from 'react';
import type { RunDetails } from '../../server/shapes.ts';

type Over = { kind: 'round' | 'note' | 'step'; at: number } | null;
interface Look {
  width: number;
  /** Where the last step is, the same in both charts. */ end: number;
  over: Over;
  point: (over: Over) => void;
}
interface Mark {
  step: number;
  text: string;
}

const LEFT = 40,
  TOP = 8;
const percent = (share: number) => `${Math.round(share * 100)}%`;
const tidy = (n: number) => String(Math.round(n * 10) / 10);
const write = (v: number) =>
  v !== 0 && Math.abs(v) < 0.01 ? (Math.abs(v) < 0.0001 ? 'below 0.0001' : v.toFixed(4)) : v.toFixed(2);
const when = (step: number) => (step === 0 ? 'Before training' : `Step ${step}`);
/** The Wilson interval, 95%: where the true share may lie after so few rows. */
function between(right: number, of: number): [number, number] {
  const z = 1.96,
    p = right / of,
    d = 1 + (z * z) / of,
    middle = (p + (z * z) / (2 * of)) / d,
    half = (z / d) * Math.sqrt((p * (1 - p)) / of + (z * z) / (4 * of * of));
  return [Math.max(0, middle - half), Math.min(1, middle + half)];
}
/** Three to five round lines around the values, zero always among them. A value may stand a little past the outer ones. */
function ticksOf(low: number, high: number): Array<number> {
  const rough = ((high - low) * 0.94 || 1) / 2,
    ten = 10 ** Math.floor(Math.log10(rough)),
    step = ([1, 2, 2.5, 3, 5, 10].find((n) => n * ten >= rough) ?? 10) * ten;
  const past = (high - low) * 0.06,
    first = Math.min(0, Math.floor((low + past) / step + 1e-9)),
    last = Math.max(0, first + 1, Math.ceil((high - past) / step - 1e-9));
  return Array.from({ length: last - first + 1 }, (_, n) => Number(((first + n) * step).toPrecision(12)));
}
/** Marks that would touch stand beside each other. A thin line still leads to the step of each. */
function spread(places: Array<number>, right: number): Array<number> {
  const at = places.map((x) => x);
  for (let n = 1; n < at.length; n += 1) {
    at[n] = Math.max(at[n], at[n - 1] + 19);
  }
  for (let n = at.length - 1; n >= 0; n -= 1) {
    at[n] = Math.min(at[n], n === at.length - 1 ? right : at[n + 1] - 19);
  }
  return at;
}
function Marks({
  notes,
  x,
  right,
  top,
  base,
  over,
  point,
}: { notes: Array<Mark>; x: (step: number) => number; right: number; top: number; base: number } & Pick<
  Look,
  'over' | 'point'
>) {
  const at = spread(
    notes.map((n) => x(n.step)),
    right,
  );
  return notes.map((n, i) => (
    <g
      key={i}
      tabIndex={0}
      role="img"
      className={over?.kind === 'note' && over.at === i ? 'is-over' : ''}
      aria-label={`Note ${i + 1}, step ${n.step}: ${n.text}`}
      onPointerEnter={() => point({ kind: 'note', at: i })}
      onPointerLeave={() => point(null)}
      onFocus={() => point({ kind: 'note', at: i })}
      onBlur={() => point(null)}
    >
      <path className="drop" d={`M${x(n.step)} ${top}V${base}L${at[i]} ${base + 6}`} />
      <circle className="badge" cx={at[i]} cy={base + 13} r="8" />
      <text className="badge-n" x={at[i]} y={base + 16.5} textAnchor="middle">
        {i + 1}
      </text>
    </g>
  ));
}

const SHOWN = 3;
/** The dotted lines: what the model before the training and a few existing ones got on the same rows. */
function namesOf(run: RunDetails, width: number) {
  const others = run.lines.filter((l) => l.of > 0).sort((a, b) => b.right / b.of - a.right / a.of),
    untrained = run.rounds.find((r) => r.step === 0 && r.of > 0 && r.done >= r.of),
    of = run.rounds[0]?.of,
    most = width < 420 ? 18 : 24;
  return [
    ...others.slice(0, SHOWN),
    ...(untrained ? [{ ...untrained, name: run.continues?.run ?? 'Untrained' }] : []),
  ].map((l) => ({
    ...l,
    says: `${l.name.length > most ? `${l.name.slice(0, most - 1)}…` : l.name}, ${tidy(l.right)}${l.of === of ? '' : ` of ${l.of}`}`,
  }));
}
/** Every test on the benchmark during the training, with the interval it leaves open, and what other models got on the same rows. */
function Rounds({ run, notes, width, end, over, point }: { run: RunDetails; notes: Array<Mark> } & Look) {
  const steps = run.settings.max_steps,
    tasks = run.settings.technique === 'agent_rl',
    done = run.rounds.filter((r) => r.of > 0 && r.done >= r.of).sort((a, b) => a.step - b.step);
  const names = namesOf(run, width),
    others = run.lines.filter((l) => l.of > 0).length;
  const H = 236,
    FOOT = 44,
    x = (step: number) => LEFT + (step / steps) * (end - LEFT),
    y = (share: number) => TOP + (1 - share) * (H - TOP - FOOT),
    base = y(0);
  const refs = names.map((l) => ({ ...l, y: y(l.right / l.of), at: 0 })).sort((a, b) => a.y - b.y);
  refs.forEach((r, n) => {
    r.at = n ? Math.max(r.y, refs[n - 1].at + 14) : r.y;
  });
  // At the bottom there is no room to move down, so those above make room.
  for (let n = refs.length - 1; n >= 0; n -= 1) {
    refs[n].at = Math.min(refs[n].at, n === refs.length - 1 ? base : refs[n + 1].at - 14);
  }
  const dots = done.map((r) => ({ ...r, cx: x(r.step), cy: y(r.right / r.of), span: between(r.right, r.of) })),
    last = dots.at(-1),
    at = over?.kind === 'round' ? dots.find((d) => d.step === over.at) : undefined;
  const under = last && y(last.span[0]) + 15 < base - 2;
  return (
    <figure className="curve">
      <figcaption>
        {tasks ? 'Tasks solved on the benchmark' : 'Right answers on the benchmark'}
        <span>
          {last ? others > SHOWN && `Shown: the ${SHOWN} highest of ${others} measured models` : 'No test yet'}
        </span>
      </figcaption>
      <svg
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        role="group"
        aria-label={tasks ? 'Tasks solved by training step' : 'Right answers by training step'}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line className="grid" x1={LEFT} x2={end} y1={y(v)} y2={y(v)} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">
              {percent(v)}
            </text>
          </g>
        ))}
        {[...new Set((end - LEFT < 220 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((v) => Math.round(v * steps)))].map(
          (s) => (
            <text key={s} x={x(s)} y={H - 4} textAnchor="middle">
              {s === 0 ? 'before' : s}
            </text>
          ),
        )}
        {refs.map((r, n) => (
          <g key={n}>
            <title>{`${r.name}: ${tidy(r.right)} of ${r.of}`}</title>
            <line className="ref" x1={LEFT} x2={end} y1={r.y} y2={r.y} />
            {Math.abs(r.at - r.y) > 5 && <path className="lead" d={`M${end + 1} ${r.y}L${end + 7} ${r.at}`} />}
            <text x={end + 10} y={r.at + 4}>
              {r.says}
            </text>
          </g>
        ))}
        <Marks notes={notes} x={x} right={end} top={y(1)} base={base} over={over} point={point} />
        {dots.map((d) => (
          <line key={d.step} className="whisk" x1={d.cx} x2={d.cx} y1={y(d.span[1])} y2={y(d.span[0])} />
        ))}
        <polyline className="path-of" points={dots.map((d) => `${d.cx},${d.cy}`).join(' ')} />
        {dots.map((d) => (
          <g
            key={d.step}
            tabIndex={0}
            role="img"
            aria-label={`${when(d.step)}: ${tidy(d.right)} of ${d.of}, 95% interval ${percent(d.span[0])} to ${percent(d.span[1])}`}
            onPointerEnter={() => point({ kind: 'round', at: d.step })}
            onPointerLeave={() => point(null)}
            onFocus={() => point({ kind: 'round', at: d.step })}
            onBlur={() => point(null)}
          >
            <circle className="hit" cx={d.cx} cy={d.cy} r="14" />
            <circle className="spot" cx={d.cx} cy={d.cy} r="4.5" />
          </g>
        ))}
        {last && (
          <text
            className="newest"
            x={last.cx}
            y={under ? y(last.span[0]) + 15 : y(last.span[1]) - 7}
            textAnchor={last.cx < LEFT + 24 ? 'start' : last.cx > end - 24 ? 'end' : 'middle'}
          >
            {tidy(last.right)} of {last.of}
          </text>
        )}
      </svg>
      {at && (
        <div className="tip is-below" style={{ left: `clamp(110px, ${at.cx}px, calc(100% - 110px))`, top: at.cy + 30 }}>
          <b>
            {tidy(at.right)} of {at.of} {tasks ? 'solved' : 'right'}
          </b>
          <span>
            {when(at.step)}, 95% interval {percent(at.span[0])} to {percent(at.span[1])}
          </span>
        </div>
      )}
    </figure>
  );
}

/** One number of every step, as it came, and the mean of the last five. A step without a number leaves a gap. */
function Steps({ run, notes, width, end, over, point }: { run: RunDetails; notes: Array<Mark> } & Look) {
  const { technique = 'sft', max_steps: steps } = run.settings,
    reward = technique === 'rl' || technique === 'agent_rl',
    name = reward ? 'Reward in practice' : technique === 'opd' ? 'Gap to the teacher' : 'Loss';
  const values = run.points.map((p) => ({ step: p.step, value: reward ? p.reward : p.loss })),
    known = values.flatMap(({ step, value }) => (typeof value === 'number' ? [{ step, value }] : [])),
    lost = values.filter((v) => v.value === null);
  if (!known.length && !lost.length) {
    return null;
  }
  const low = known.reduce((n, v) => Math.min(n, v.value), 0),
    high = known.reduce((n, v) => Math.max(n, v.value), 0),
    ticks = reward && low >= 0 && high <= 1 ? [0, 0.5, 1] : ticksOf(low, high),
    floor = ticks[0],
    roof = ticks.at(-1) ?? 1,
    first = values[0].step,
    newest = values.at(-1)?.step ?? first;
  const H = notes.length ? 126 : 104,
    FOOT = notes.length ? 30 : 8,
    x = (step: number) => LEFT + (step / steps) * (end - LEFT),
    y = (v: number) => TOP + ((roof - v) / (roof - floor)) * (H - TOP - FOOT);
  const means = known.map(({ step }, n) => {
    const some = known.slice(Math.max(0, n - 4), n + 1).filter((v) => v.step > step - 5);
    return { step, mean: some.reduce((all, v) => all + v.value, 0) / some.length };
  });
  const pieces = means.reduce<Array<typeof means>>((all, m, n) => {
    if (n && m.step === means[n - 1].step + 1) {
      all.at(-1)?.push(m);
    } else {
      all.push([m]);
    }
    return all;
  }, []);
  const last = means.at(-1),
    n = over?.kind === 'step' ? values.findIndex((v) => v.step === over.at) : -1,
    at = values[n],
    mean = at && means.find((m) => m.step === at.step)?.mean,
    choose = (to: number) => point({ kind: 'step', at: values[Math.min(values.length - 1, Math.max(0, to))].step });
  return (
    <figure className="curve is-steps">
      <figcaption>
        {name}
        <span>Dots: each step. Line: mean of the last 5{lost.length > 0 && '. ×: not a number'}</span>
      </figcaption>
      <svg height={H} viewBox={`0 0 ${width} ${H}`} role="group" aria-label={name}>
        {ticks.map((v) => (
          <g key={v}>
            <line className="grid" x1={LEFT} x2={end} y1={y(v)} y2={y(v)} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {known.map((v) => (
          <circle key={v.step} className="raw" cx={x(v.step)} cy={y(v.value)} r={steps > 300 ? 1.2 : 1.8} />
        ))}
        {lost.map((v) => (
          <path key={v.step} className="lost" d={`M${x(v.step) - 2.5} ${y(floor) - 2.5}l5 5m0 -5l-5 5`} />
        ))}
        {pieces.map((p) =>
          p.length > 1 ? (
            <polyline
              key={p[0].step}
              className="path-of"
              points={p.map((m) => `${x(m.step)},${y(m.mean)}`).join(' ')}
            />
          ) : (
            <circle key={p[0].step} className="alone" cx={x(p[0].step)} cy={y(p[0].mean)} r="1.4" />
          ),
        )}
        {last && (
          <text className="newest" x={x(last.step) + 8} y={y(last.mean) + (last.step < newest ? -8 : 4)}>
            {write(last.mean)}
          </text>
        )}
        {at && (
          <>
            <line className="at" x1={x(at.step)} x2={x(at.step)} y1={TOP} y2={y(floor)} />
            {typeof at.value === 'number' && <circle className="spot" cx={x(at.step)} cy={y(at.value)} r="4" />}
          </>
        )}
        <rect
          className="hit"
          x={LEFT}
          y={0}
          width={Math.max(0, end - LEFT)}
          height={y(floor) + 4}
          tabIndex={0}
          role="slider"
          aria-label={`${name}, step`}
          aria-valuemin={first}
          aria-valuemax={newest}
          aria-valuenow={at?.step ?? newest}
          aria-valuetext={
            at
              ? `Step ${at.step}: ${typeof at.value === 'number' ? write(at.value) : 'no number'}`
              : last
                ? `Step ${last.step}, mean of the last 5: ${write(last.mean)}`
                : 'No number yet'
          }
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect(),
              step = ((e.clientX - box.left) / box.width) * steps;
            choose(
              values.reduce(
                (best, v, i) => (Math.abs(v.step - step) < Math.abs(values[best].step - step) ? i : best),
                0,
              ),
            );
          }}
          onPointerLeave={() => point(null)}
          onFocus={() => choose(n < 0 ? values.length - 1 : n)}
          onBlur={() => point(null)}
          onKeyDown={(e) => {
            const to = { ArrowLeft: n - 1, ArrowRight: n + 1, Home: 0, End: values.length - 1 }[e.key];
            if (to !== undefined) {
              e.preventDefault();
              choose(to);
            }
          }}
        />
        <Marks notes={notes} x={x} right={end} top={TOP} base={y(floor)} over={over} point={point} />
      </svg>
      {at && (
        <div
          className="tip"
          style={{
            left: `clamp(80px, ${x(at.step)}px, calc(100% - 80px))`,
            top: y(typeof at.value === 'number' ? at.value : floor) + 22,
          }}
        >
          <b>{typeof at.value === 'number' ? write(at.value) : 'Not a number'}</b>
          <span>
            Step {at.step}
            {mean !== undefined && `, mean of 5: ${write(mean)}`}
          </span>
        </div>
      )}
    </figure>
  );
}

/** How a training goes, drawn from what it wrote down. Each part is there only when there is something to show. */
export function Progress({ run }: { run: RunDetails }) {
  const box = useRef<HTMLDivElement>(null),
    [width, measure] = useState(0),
    [over, point] = useState<Over>(null);
  const notes = run.notes.map((n) => n).sort((a, b) => a.step - b.step),
    any = run.rounds.length + run.points.length + notes.length > 0;
  useEffect(() => {
    if (!box.current) {
      return;
    }
    const watch = new ResizeObserver(([entry]) => measure(Math.floor(entry.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [any]);
  if (!any) {
    return null;
  }
  const look = {
    width,
    end: width - Math.max(66, ...(run.rounds.length ? namesOf(run, width).map((l) => l.says.length * 5.9 + 14) : [])),
    over,
    point,
  };
  return (
    <div className="curves" ref={box}>
      {width > 0 && run.rounds.length > 0 && <Rounds run={run} notes={notes} {...look} />}
      {width > 0 && <Steps run={run} notes={run.rounds.length ? [] : notes} {...look} />}
      {notes.length > 0 && (
        <section>
          <h3>Notes of the trainer</h3>
          <ol className="notes">
            {notes.map((n, i) => (
              <li
                key={i}
                className={over?.kind === 'note' && over.at === i ? 'is-over' : ''}
                onPointerEnter={() => point({ kind: 'note', at: i })}
                onPointerLeave={() => point(null)}
              >
                <span className="n">{i + 1}</span>
                <div>
                  {n.text}
                  <small>{when(n.step)}</small>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

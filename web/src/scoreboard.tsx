import { useState } from 'react';
import { scoreboardShape } from '../../server/shapes.ts';
import type { Graded, Kind, Place } from '../../server/shapes.ts';
import { useApi } from './api.ts';
import type { Judging } from './datasets.tsx';
import { Failed, Fold } from './bits.tsx';
import { Icon } from './icons.tsx';
import { Logo, LogoAt } from './logo.tsx';
import { Link } from './main.tsx';

const gradeOf = ({ name, weights = {} }: Graded, place: Place) => {
  const all = Object.entries(place.answers?.[name] ?? {}).map(([asked, good]) => ({
    good,
    counts: weights[asked] ?? 1,
  }));
  return all.reduce((sum, a) => sum + a.good * a.counts, 0) / (all.reduce((sum, a) => sum + a.counts, 0) || 1);
};
const Weight = ({ of = 1 }: { of?: number | undefined }) => (of === 1 ? null : <span className="soft"> × {of}</span>);
const percent = (share: number) => `${Math.round(share * 100)}%`;
const time = (seconds: number) =>
  seconds < 10
    ? `${seconds.toFixed(1)} s`
    : seconds < 90
      ? `${Math.round(seconds)} s`
      : `${(seconds / 60).toFixed(1)} min`;
const money = (usd: number) => (usd > 0 && usd < 0.01 ? `$${usd.toPrecision(2)}` : `$${usd.toFixed(2)}`);
const pickOf = (p: Place) => `I pick ${p.name} (${p.model}) as the base model.`;

/** How models did on a dataset: success against cost and against time, and a table with the best first. */
export function Scoreboard({
  dataset,
  kind,
  judging,
}: {
  dataset: string;
  kind: Kind;
  /** In a chat a base model can be picked. */ judging: Pick<Judging, 'tell' | 'told'> | undefined;
}) {
  const { data, error } = useApi(`/datasets/${dataset}/scores`, scoreboardShape, 4000),
    [chosen, choose] = useState<number | null>(null),
    [over, point] = useState<string | null>(null);
  const shown = data?.versions.find((v) => v.number === chosen) ?? data?.versions[0],
    places = shown?.places ?? [],
    prompts = Map.groupBy(
      places.filter((p) => p.instructions),
      (p) => p.instructions,
    );
  // One answer costs too little to read, so a table counts a thousand.
  const many = kind === 'table' ? 1000 : 1,
    one = kind === 'table' ? 'row' : 'task',
    costName = kind === 'table' ? 'Cost of 1,000 rows' : 'Cost of a task',
    timeName = `Time for a ${one}`;
  const picks = judging && shown?.bases.length ? judging : null;
  return (
    <div className="pane-in is-wide">
      <header className="title">
        <div className="title-line">
          <h2>Scoreboard</h2>
          {data && data.versions.length > 1 && shown && (
            <label className="choose">
              <select aria-label="Version" value={shown.number} onChange={(e) => choose(Number(e.target.value))}>
                {data.versions.map((v) => (
                  <option key={v.number} value={v.number}>
                    Version {v.number}
                  </option>
                ))}
              </select>
              <Icon name="down" size={12} />
            </label>
          )}
        </div>
        {data && shown && (
          <p>
            Measured on version {shown.number}
            {shown.number === data.newest ? '' : `. The dataset is at version ${data.newest} now`}.
          </p>
        )}
      </header>
      <Failed error={error} />
      {data && !shown && (
        <p className="soft">
          No model has been measured yet. Ask for it in a chat, for example “Compare Sonnet and Haiku on {dataset}”.
        </p>
      )}
      {shown && (
        <>
          <div className="plots">
            <Plot
              name={`Success and ${costName.toLowerCase()}`}
              places={places}
              value={(p) => p.cost * many}
              write={money}
              over={over}
              point={point}
            />
            <Plot
              name={`Success and ${timeName.toLowerCase()}`}
              places={places}
              value={(p) => p.seconds}
              write={time}
              over={over}
              point={point}
            />
          </div>
          <div className="table is-scores">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Success</th>
                  <th>{costName}</th>
                  <th>{timeName}</th>
                  <th>{kind === 'table' ? 'Rows' : 'Tasks'}</th>
                  {picks && <th aria-label="Train a model of your own from it" />}
                </tr>
              </thead>
              <tbody>
                {places.map((p) => (
                  <tr
                    key={p.model}
                    className={over === p.model ? 'is-over' : ''}
                    onPointerEnter={() => point(p.model)}
                    onPointerLeave={() => point(null)}
                  >
                    <td>
                      <span className="model-of">
                        <Logo id={p.model} />
                        {p.name}
                        {shown.recommended === p.model && <span className="soft">Recommended</span>}
                      </span>
                    </td>
                    <td>{percent(p.success)}</td>
                    <td>{money(p.cost * many)}</td>
                    <td>{time(p.seconds)}</td>
                    <td>{p.cases}</td>
                    {picks && (
                      <td>
                        {shown.bases.includes(p.model) && (
                          <button
                            type="button"
                            aria-label={`Train ${p.name}`}
                            className={shown.recommended === p.model ? 'btn is-main' : 'btn'}
                            disabled={picks.told === pickOf(p)}
                            onClick={() => picks.tell(pickOf(p))}
                          >
                            {picks.told === pickOf(p) ? 'Picked' : 'Train'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {prompts.size > 0 && (
            <div className="folds">
              {[...prompts].map(([said, told]) => (
                <Fold
                  key={said}
                  name={`The prompt of ${told.map((p) => p.name).join(', ')}${told[0].given ? `: ${told[0].given}` : ''}`}
                >
                  <pre className="code">{said}</pre>
                </Fold>
              ))}
            </div>
          )}
          {shown.graders.length > 0 && (
            <div className="table is-scores">
              <table>
                <thead>
                  <tr>
                    <th>Grader</th>
                    {places.map((p) => (
                      <th key={p.model}>{p.name}</th>
                    ))}
                  </tr>
                </thead>
                {shown.graders.map((g) => {
                  const asked = [...new Set(places.flatMap((p) => Object.keys(p.answers?.[g.name] ?? {})))];
                  return (
                    <tbody key={g.name}>
                      <tr>
                        <td>
                          <Link className="link" to={`/graders/${g.name}`}>
                            {g.name}
                          </Link>{' '}
                          <span className="soft">{g.model ?? 'Code'}</span>
                          <Weight of={g.weight ?? (asked.length === 1 ? g.weights?.[asked[0]] : 1)} />
                        </td>
                        {places.map((p) => (
                          <td key={p.model}>{percent(gradeOf(g, p))}</td>
                        ))}
                      </tr>
                      {asked.length > 1 &&
                        asked.map((q) => (
                          <tr key={q} className="is-part">
                            <td>
                              {q}
                              <Weight of={g.weights?.[q]} />
                            </td>
                            {places.map((p) => (
                              <td key={p.model}>{percent(p.answers?.[g.name]?.[q] ?? 0)}</td>
                            ))}
                          </tr>
                        ))}
                    </tbody>
                  );
                })}
              </table>
            </div>
          )}
          {shown.recommended !== undefined && (
            <p className="soft">
              Recommended is the open model with the highest success before training. Where others are too close to it
              to tell apart, it is the fastest of them.
            </p>
          )}
          <p className="soft">
            {shown.graders.length
              ? 'Success is the mean of all questions, and × 3 counts three times. A script counts as one question. What grading costs is not included.'
              : kind === 'table'
                ? 'Success is the share of rows with the same answer as the record.'
                : 'Success is the mean score the tests gave.'}{' '}
            Cost is at list prices; a model on this Mac costs nothing to ask.
          </p>
        </>
      )}
    </div>
  );
}

const W = 440,
  H = 270,
  LEFT = 40,
  RIGHT = 16,
  TOP = 14,
  BOTTOM = 28;
/** Round steps from zero to just past the largest value. */
function ticksTo(most: number): Array<number> {
  if (most <= 0) {
    return [0, 1];
  }
  const rough = most / 3,
    ten = 10 ** Math.floor(Math.log10(rough)),
    step = ([1, 2, 5, 10].find((n) => n * ten >= rough) ?? 10) * ten;
  return Array.from({ length: Math.ceil((most * 1.02) / step) + 1 }, (_, n) => n * step);
}
interface PlotProps {
  name: string;
  places: Array<Place>;
  value: (place: Place) => number;
  write: (value: number) => string;
  over: string | null;
  point: (model: string | null) => void;
}
function Plot({ name, places, value, write, over, point }: PlotProps) {
  const ticks = ticksTo(Math.max(...places.map(value))),
    end = ticks.at(-1) ?? 1;
  const x = (v: number) => LEFT + (v / end) * (W - LEFT - RIGHT),
    y = (share: number) => TOP + (1 - share) * (H - TOP - BOTTOM);
  // The higher model is named first. A name that would touch another one moves down, and is left to the pointer when there is no room.
  const taken = places.map((p) => ({ x: x(value(p)) - 13, y: y(p.success), w: 26, apart: 18 }));
  const dots = places.map((p) => {
    const cx = x(value(p)),
      cy = y(p.success),
      w = p.name.length * 6.4,
      left = cx + 17 + w > W;
    const spot = [0, 14, -14, 28, -28]
      .map((off) => ({ x: left ? cx - 17 - w : cx + 17, y: cy + off, w, apart: 13 }))
      .find(
        (s) =>
          s.y > TOP - 6 &&
          s.y < H - BOTTOM &&
          taken.every((t) => Math.abs(t.y - s.y) >= t.apart || t.x + t.w <= s.x || s.x + s.w <= t.x),
      );
    if (spot) {
      taken.push(spot);
    }
    return { p, cx, cy, left, label: spot?.y ?? null };
  });
  const at = dots.find((d) => d.p.model === over);
  return (
    <figure className="plot">
      <figcaption>{name}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${name}. The table below has the same numbers.`}>
        {[0, 0.25, 0.5, 0.75, 1].map((share) => (
          <g key={share}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(share)} y2={y(share)} />
            <text x={LEFT - 8} y={y(share) + 4} textAnchor="end">
              {percent(share)}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 8} textAnchor="middle">
            {write(t)}
          </text>
        ))}
        {dots.map(({ p, cx, cy, left, label }) => (
          <g
            key={p.model}
            className={over === null || over === p.model ? 'dot-of' : 'dot-of is-dim'}
            tabIndex={0}
            role="img"
            aria-label={`${p.name}: ${percent(p.success)}, ${write(value(p))}`}
            onPointerEnter={() => point(p.model)}
            onPointerLeave={() => point(null)}
            onFocus={() => point(p.model)}
            onBlur={() => point(null)}
          >
            <circle className="hit" cx={cx} cy={cy} r="16" />
            <rect className="logo-tile" x={cx - 11} y={cy - 11} width="22" height="22" rx="5" />
            <LogoAt id={p.model} x={cx} y={cy} />
            {label !== null && (
              <text className="named" x={left ? cx - 17 : cx + 17} y={label + 4} textAnchor={left ? 'end' : 'start'}>
                {p.name}
              </text>
            )}
          </g>
        ))}
      </svg>
      {at && (
        <div
          className={at.cy < H / 2 ? 'tip is-below' : 'tip'}
          style={{ left: `${(at.cx / W) * 100}%`, top: `${(at.cy / H) * 100}%` }}
        >
          <b>
            {percent(at.p.success)}, {write(value(at.p))}
          </b>
          <span>{at.p.name}</span>
        </div>
      )}
    </figure>
  );
}

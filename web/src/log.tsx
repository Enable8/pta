import { useState } from 'react';
import { logShape } from '../../server/shapes.ts';
import type { Agent, Log as Lines } from '../../server/shapes.ts';
import { useApi } from './api.ts';
import { Failed } from './bits.tsx';
import { when } from './history.tsx';

const PAGE = 50;
/** What the agents did at one connector, the newest first. `at`: its address without the page, such as `search/exa`. */
export function Log({ at, agents }: { at: string; agents: ReadonlyArray<Agent> | null }) {
  const [offset, move] = useState(0),
    { data, error } = useApi(`/log/${at}?offset=${offset}`, logShape, 4000),
    total = data?.total ?? 0;
  return (
    <section className="part">
      <Failed error={error} />
      {data && total === 0 && <p className="soft">No agent has used it yet.</p>}
      <div className="rows">
        {data?.rows.map((it, n) => (
          <Line
            key={total - offset - n}
            it={it}
            agent={agents?.find((a) => a.id === it.agent)?.name ?? it.agent}
            searched={at.startsWith('search/')}
          />
        ))}
      </div>
      {total > PAGE && (
        <div className="pager">
          <button type="button" className="btn" disabled={offset === 0} onClick={() => move(offset - PAGE)}>
            Newer
          </button>
          <span className="soft">
            {offset + 1} to {Math.min(offset + PAGE, total)} of {total.toLocaleString('en-US')}
          </span>
          <button type="button" className="btn" disabled={offset + PAGE >= total} onClick={() => move(offset + PAGE)}>
            Older
          </button>
        </div>
      )}
    </section>
  );
}
/** Long commands show two lines until they are pressed. */
function Line({
  it: { at, tool, text, got, ok },
  agent,
  searched,
}: {
  it: Lines['rows'][number];
  agent: string;
  searched: boolean;
}) {
  const [open, show] = useState(false);
  return (
    <button type="button" className="row log-line" aria-expanded={open} onClick={() => show(!open)}>
      <span className="row-main">
        <b>{searched ? text : tool}</b>
        {!searched && text && <code className={open ? '' : 'is-short'}>{text}</code>}
        {(got || !ok) && <span className={ok ? 'soft' : 'error'}>{got ?? 'Failed'}</span>}
      </span>
      <span className="row-end">
        <span>{agent}</span>
        <span>{when(at)}</span>
      </span>
    </button>
  );
}

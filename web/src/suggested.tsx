import { useState } from 'react';
import { hubSearchShape, madeShape, messageOf, partsShape } from '../../server/shapes.ts';
import type { Hub, HubDataset, Part } from '../../server/shapes.ts';
import { api, useApi } from './api.ts';
import { Failed, count } from './bits.tsx';
import { Icon } from './icons.tsx';
import { go } from './main.tsx';

const HUBS = [
  ['huggingface', 'Hugging Face', 'huggingface.svg'],
  ['harbor', 'Harbor Hub', 'harbor.svg'],
  ['kaggle', 'Kaggle', 'kaggle.svg'],
] as const;
/** Where a dataset has its original page. */
const PAGES: Record<Hub, string> = {
  huggingface: 'https://huggingface.co/datasets/',
  harbor: 'https://hub.harborframework.com/datasets/',
  kaggle: 'https://www.kaggle.com/datasets/',
};
const MOST = 30,
  keyOf = (it: HubDataset) => `${it.hub}/${it.id}`;
/** The public datasets that fit a text, or the one that a link leads to. */
export function Suggested({
  query,
  only,
  onOnly,
}: {
  query: string;
  /** The one hub to show, or all. */ only: Hub | null;
  onOnly: (hub: Hub | null) => void;
}) {
  const [busy, wait] = useState<string | null>(null),
    [parts, offer] = useState<{ id: string; all: Array<Part> } | null>(null),
    [failed, fail] = useState<string | null>(null);
  // A link names its hub, so one question is enough for it, and there is nothing to filter.
  const link = /^https?:/.test(query),
    path = (hub: Hub) => (hub === 'huggingface' || !link ? `/hubs/${hub}?q=${encodeURIComponent(query)}` : null);
  // Each hub answers in its own time, and one that fails does not hold up the others.
  const face = useApi(path('huggingface'), hubSearchShape),
    harbor = useApi(path('harbor'), hubSearchShape),
    kaggle = useApi(path('kaggle'), hubSearchShape);
  const answers = [face, harbor, kaggle].flatMap((a, n) => {
      const [hub, name] = HUBS[n];
      return path(hub) !== null && (link || only === null || only === hub) ? [{ ...a, hub, name }] : [];
    }),
    waiting = answers.some((a) => !a.data && !a.error);
  const found = answers
    .flatMap(
      ({ data }) =>
        data?.found.flatMap((it, n) => {
          const fit = data.fits[n] ?? 0;
          return fit < data.least ? [] : [{ it, fit }];
        }) ?? [],
    )
    .sort((a, b) => b.fit - a.fit)
    .slice(0, MOST)
    .map(({ it }) => it);
  const searched = [...new Set(answers.flatMap(({ data }) => data?.searched ?? []))];
  const take = async (it: HubDataset, part?: string) => {
    wait(keyOf(it));
    fail(null);
    try {
      if (it.hub === 'huggingface' && part === undefined) {
        const all = await api(`/hubs/huggingface/parts?id=${encodeURIComponent(it.id)}`, partsShape);
        if (all.length > 1) {
          offer({ id: it.id, all });
          return;
        }
      }
      const { name } = await api(`/hubs/${it.hub}`, madeShape, { id: it.id, part });
      // The person may have gone elsewhere in the meantime.
      if (location.pathname === '/datasets') {
        go(`/datasets/${name}`);
      }
    } catch (error_) {
      fail(messageOf(error_));
    } finally {
      wait(null);
    }
  };
  return (
    <section className="part" aria-busy={waiting}>
      <div className="title-line">
        <h2>
          <span className={waiting ? 'shimmer' : undefined}>Suggested</span>
          {searched.length > 0 && ` for ${searched.join(', ')}`}
        </h2>
        {!link && (
          <div className="tabs" role="group" aria-label="Source">
            <button type="button" aria-pressed={only === null} onClick={() => onOnly(null)}>
              All
            </button>
            {HUBS.map(([id, name, logo]) => (
              <button type="button" key={id} aria-pressed={only === id} onClick={() => onOnly(id)}>
                <img src={`/logos/${logo}`} alt="" />
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      <Failed error={failed} />
      {answers.map(({ hub, name, error }) => (
        <Failed key={hub} error={error && `${name}: ${error}`} />
      ))}
      {!waiting && found.length === 0 && answers.some((a) => a.data) && <p className="soft">Nothing found.</p>}
      <ul className="cards is-found">
        {found.map((it) => {
          const [, hub, logo] = HUBS.find(([id]) => id === it.hub) ?? HUBS[0],
            own = busy === keyOf(it),
            cut = it.id.indexOf('/');
          return (
            <li className="tile-card" key={keyOf(it)}>
              <div className="tile-card-top">
                <a className="whole" href={`${PAGES[it.hub]}${it.id}`} title={it.id} target="_blank" rel="noreferrer">
                  {it.id.slice(cut + 1)}
                </a>
                <img src={`/logos/${logo}`} alt={hub} title={hub} />
                {cut > 0 && <small>{it.id.slice(0, cut)}</small>}
              </div>
              <p className="soft">{it.description || 'No description'}</p>
              {it.hub === 'huggingface' && parts?.id === it.id && (
                <label className="choose">
                  <select
                    autoFocus
                    aria-label={`Part of ${it.id}`}
                    value=""
                    disabled={busy !== null}
                    onChange={(e) => void take(it, e.target.value)}
                  >
                    <option value="" disabled>
                      {own ? 'Importing' : 'Choose a part'}
                    </option>
                    {parts.all.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}, {count(p.rows, 'row')}
                      </option>
                    ))}
                  </select>
                  <Icon name="down" size={12} />
                </label>
              )}
              <div className="found-end">
                <small>{it.facts.join(' · ')}</small>
                {it.hub !== 'kaggle' && (
                  <button
                    type="button"
                    className="add"
                    disabled={busy !== null}
                    aria-label={`Import ${it.id}`}
                    data-tip={own ? 'Importing' : 'Import'}
                    onClick={() => void take(it)}
                  >
                    {own ? <i className="dot is-on" /> : <Icon name="plus" />}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

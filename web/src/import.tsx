import { useEffect, useState } from 'react';
import { hubSearchShape, madeShape, messageOf, partsShape } from '../../server/shapes.ts';
import type { Hub, HubDataset, Part } from '../../server/shapes.ts';
import { api, useApi } from './api.ts';
import { Back, Failed, count } from './bits.tsx';
import { Icon } from './icons.tsx';
import { go } from './main.tsx';

const HUBS = [['huggingface', 'Hugging Face', 'huggingface.svg'], ['harbor', 'Harbor Hub', 'harbor.png'], ['kaggle', 'Kaggle', 'kaggle.svg']] as const;
/** Where a dataset has its original page. */
const PAGES: Record<Hub, string> = { huggingface: 'https://huggingface.co/datasets/', harbor: 'https://hub.harborframework.com/datasets/', kaggle: 'https://www.kaggle.com/datasets/' };
const MOST = 30, keyOf = (it: HubDataset) => `${it.hub}/${it.id}`;
export function Import() {
  const [text, set] = useState(''), [query, ask] = useState('');
  const [busy, wait] = useState<string | null>(null), [parts, offer] = useState<{ id: string; all: Array<Part> } | null>(null), [failed, fail] = useState<string | null>(null);
  useEffect(() => { const timer = setTimeout(() => ask(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  // Without a text, Hugging Face shows what is popular. A link names its hub, so one question is enough for it.
  const path = (hub: Hub) => (hub === 'huggingface' || (query && !/^https?:/.test(query)) ? `/hubs/${hub}?q=${encodeURIComponent(query)}` : null);
  // Each hub answers in its own time, and one that fails does not hold up the others.
  const face = useApi(path('huggingface'), hubSearchShape), harbor = useApi(path('harbor'), hubSearchShape), kaggle = useApi(path('kaggle'), hubSearchShape);
  const answers = [face, harbor, kaggle], waiting = answers.some((a, n) => path(HUBS[n][0]) !== null && !a.data && !a.error);
  const found = answers.flatMap(({ data }) => data?.found.map((it, n) => ({ it, fit: data.fits[n] ?? 0 })) ?? []).sort((a, b) => b.fit - a.fit).slice(0, MOST).map(({ it }) => it);
  const searched = [...new Set(answers.flatMap(({ data }) => data?.searched ?? []))];
  const take = async (it: HubDataset, part?: string) => {
    wait(keyOf(it)); fail(null);
    try {
      if (it.hub === 'huggingface' && part === undefined) {
        const all = await api(`/hubs/huggingface/parts?id=${encodeURIComponent(it.id)}`, partsShape);
        if (all.length > 1) { offer({ id: it.id, all }); return; }
      }
      const { name } = await api(`/hubs/${it.hub}`, madeShape, { id: it.id, part });
      // The person may have gone elsewhere in the meantime.
      if (location.pathname === '/import') { go(`/datasets/${name}`); }
    } catch (error_) { fail(messageOf(error_)); } finally { wait(null); }
  };
  return (
    <div className="plain"><div className="plain-in is-wide"><Back to="Datasets" onClick={() => go('/datasets')} /><header className="title"><h1>Import a dataset</h1></header>
      <div className="find"><input type="search" autoFocus spellCheck={false} aria-label="Search datasets" placeholder="Search, or paste a link" value={text} onChange={(e) => { set(e.target.value); offer(null); fail(null); }} /></div>
      <Failed error={failed} />{answers.map(({ error }, n) => <Failed key={HUBS[n][0]} error={error && `${HUBS[n][1]}: ${error}`} />)}
      {waiting && <p className="soft shimmer">Searching</p>}{!waiting && found.length === 0 && answers.some((a) => a.data) && <p className="soft">Nothing found.</p>}
      {searched.length > 0 && <p className="soft">Searched for {searched.join(', ')}</p>}
      <ul className="connectors is-found">{found.map((it) => { const [, name, logo] = HUBS.find(([id]) => id === it.hub) ?? HUBS[0], own = busy === keyOf(it); return (
        <li key={keyOf(it)}>
          <div><b><a className="whole" href={`${PAGES[it.hub]}${it.id}`} target="_blank" rel="noreferrer">{it.id}</a></b><p>{it.description || 'No description'}</p><p>{it.facts.join(' · ')}</p>
            {it.hub === 'huggingface' && parts?.id === it.id && <label className="choose"><select autoFocus aria-label={`Part of ${it.id}`} value="" disabled={busy !== null} onChange={(e) => void take(it, e.target.value)}><option value="" disabled>{own ? 'Importing' : 'Choose a part'}</option>{parts.all.map((p) => <option key={p.name} value={p.name}>{p.name}, {count(p.rows, 'row')}</option>)}</select><Icon name="down" size={12} /></label>}</div>
          <img src={`/logos/${logo}`} alt={name} title={name} />
          {it.hub !== 'kaggle' && <button type="button" className="add" disabled={busy !== null} aria-label={`Import ${it.id}`} data-tip={own ? 'Importing' : 'Import'} onClick={() => void take(it)}>{own ? <i className="dot is-on" /> : <Icon name="plus" />}</button>}</li>); })}</ul>
    </div></div>
  );
}

import { useEffect, useState } from 'react';
import { hubSearchShape, madeShape, messageOf, partsShape } from '../../server/shapes.ts';
import type { Hub, HubDataset, Part } from '../../server/shapes.ts';
import { api, useApi } from './api.ts';
import { Back, Failed, count } from './bits.tsx';
import { Icon } from './icons.tsx';
import { go } from './main.tsx';

const HUBS = [['huggingface', 'Hugging Face', 'huggingface.svg'], ['harbor', 'Harbor Hub', 'harbor.png']] as const;
/** Where a dataset has its original page. */
const PAGES: Record<Hub, string> = { huggingface: 'https://huggingface.co/datasets/', harbor: 'https://hub.harborframework.com/datasets/' };
export function Import() {
  const [hub, choose] = useState<Hub>('huggingface'), [text, set] = useState(''), [query, ask] = useState('');
  const [busy, wait] = useState<string | null>(null), [parts, offer] = useState<{ id: string; all: Array<Part> } | null>(null), [failed, fail] = useState<string | null>(null);
  useEffect(() => { const timer = setTimeout(() => ask(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const { data, error } = useApi(`/hubs/${hub}?q=${encodeURIComponent(query)}`, hubSearchShape);
  const take = async (it: HubDataset, part?: string) => {
    wait(it.id); fail(null);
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
      <div className="find"><div className="tabs">{HUBS.map(([id, name, logo]) => <button type="button" key={id} aria-pressed={hub === id} onClick={() => { choose(id); offer(null); fail(null); }}><img src={`/logos/${logo}`} alt="" />{name}</button>)}</div>
        <input type="search" autoFocus spellCheck={false} aria-label="Search datasets" placeholder="Search, or paste a link" value={text} onChange={(e) => set(e.target.value)} /></div>
      <Failed error={failed ?? error} />
      {!data && !error && <p className="soft shimmer">Searching</p>}{data?.found.length === 0 && <p className="soft">Nothing found.</p>}
      {data && data.searched.length > 0 && <p className="soft">Searched for {data.searched.join(', ')}</p>}
      <ul className="connectors">{data?.found.map((it) => (
        <li key={it.id}><img src={`/logos/${HUBS.find(([id]) => id === it.hub)?.[2]}`} alt="" />
          <div><b><a className="whole" href={`${PAGES[it.hub]}${it.id}`} target="_blank" rel="noreferrer">{it.id}</a></b><p>{it.description || 'No description'}</p><p>{it.facts.join(' · ')}</p>
            {parts?.id === it.id && <label className="choose"><select autoFocus aria-label={`Part of ${it.id}`} value="" disabled={busy !== null} onChange={(e) => void take(it, e.target.value)}><option value="" disabled>{busy === it.id ? 'Importing' : 'Choose a part'}</option>{parts.all.map((p) => <option key={p.name} value={p.name}>{p.name}, {count(p.rows, 'row')}</option>)}</select><Icon name="down" size={12} /></label>}</div>
          <button type="button" className="add" disabled={busy !== null} aria-label={`Import ${it.id}`} data-tip={busy === it.id ? 'Importing' : 'Import'} onClick={() => void take(it)}>{busy === it.id ? <i className="dot is-on" /> : <Icon name="plus" />}</button></li>))}</ul>
    </div></div>
  );
}

import { useState } from 'react';
import { messageOf, providersShape } from '../../server/shapes.ts';
import type { About, Provider } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Back, Failed, Text } from './bits.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';

const FACTS = [['weights', 'What is trained'], ['models', 'Models'], ['data', 'Data'], ['price', 'Price'], ['result', 'Trained model'], ['agents', 'Usable from here']] as const;
const WORDS: Record<string, string> = { SFT: 'learns from examples', DPO: 'learns from pairs of a better and a worse answer', ORPO: 'like DPO, with learning from examples in the same step', RL: 'learns by practice that is scored', distillation: 'learns from a stronger model' };
const Name = ({ id, name, about: { meta } }: { id: string; name: string; about: About }) => <Link className="provider-name" to={`/providers/${id}`}><b>{name}</b><span className="soft">{meta['techniques']}<i>·</i>{meta['models']}</span></Link>;

function Details({ name, about: { meta, body } }: { name: string; about: About }) {
  return (
    <div className="plain"><div className="plain-in"><Back to="Training Providers" onClick={() => go('/providers')} /><header className="title"><h1>{name}</h1></header>
      <dl className="facts"><dt>Techniques</dt><dd>{meta['techniques'].split(', ').map((t) => <div key={t}>{t[0].toUpperCase() + t.slice(1)} <span className="soft">{WORDS[t]}</span></div>)}</dd>{FACTS.map(([key, label]) => [<dt key={key}>{label}</dt>, <dd key={`${key}-is`}>{meta[key]}</dd>])}</dl>
      <article className="card case"><Text>{body}</Text></article></div></div>
  );
}

function Row({ it, reload }: { it: Provider; reload: () => void }) {
  const [open, show] = useState(false), [key, set] = useState(''), [busy, wait] = useState(false), [error, fail] = useState<string | null>(null);
  const act = async (work: () => Promise<void>) => {
    wait(true); fail(null);
    try { await work(); set(''); show(false); reload(); } catch (error_) { fail(messageOf(error_)); } finally { wait(false); }
  };
  return (
    <div className="provider">
      <div className="provider-line">
        <span className="tile"><img src={`/logos/${it.logo}`} alt="" /></span><Name {...it} />
        {it.connected ? <><span className="status"><Icon name="tick" size={14} />{it.connected === 'env' ? `Connected by ${it.env}` : 'Connected'}</span>{it.connected === 'key' && <button type="button" className="btn" disabled={busy} onClick={() => void act(() => send(`/providers/${it.id}`, undefined, 'DELETE'))}>Disconnect</button>}</>
          : !open && <button type="button" className="btn" aria-label={`Connect ${it.name}`} onClick={() => show(true)}>Connect</button>}
      </div>
      {open && !it.connected && (
        <form onSubmit={(e) => { e.preventDefault(); void act(() => send(`/providers/${it.id}`, { key })); }}>
          <input type="password" autoFocus autoComplete="off" spellCheck={false} aria-label={`API key of ${it.name}`} placeholder="Paste your API key" value={key} onChange={(e) => set(e.target.value)} />
          <button type="submit" className="btn is-main" disabled={busy || !key.trim()}>{busy ? 'Checking' : 'Connect'}</button><button type="button" className="btn" onClick={() => { show(false); set(''); fail(null); }}>Cancel</button>
          <a className="link" href={it.keys} target="_blank" rel="noreferrer">Get a key</a>
          {it.about.meta['agents'] === 'Not yet' && <p className="soft">The agents cannot train here yet. So far they train locally or at Prime Intellect.</p>}
        </form>
      )}
      <Failed error={error} />
    </div>
  );
}
export function Providers({ id }: { id: string | undefined }) {
  const { data, error, reload } = useApi('/providers', providersShape);
  const one = id === 'local' ? data && { name: 'Local', about: data.local.about } : data?.hosted.find((it) => it.id === id);
  if (one) { return <Details {...one} />; }
  return <div className="plain"><div className="plain-in"><header className="title"><h1>Training Providers</h1></header><Failed error={error} /><div className="rows">{data && <div className="provider"><div className="provider-line"><span className="tile is-local"><Icon name="train" /></span><Name id="local" name="Local" about={data.local.about} /><span className={data.local.missing ? 'status is-failed' : 'status'}><Icon name={data.local.missing ? 'cross' : 'tick'} size={14} />{data.local.missing ?? 'Ready on this Mac'}</span></div></div>}{data?.hosted.map((it) => <Row key={it.id} it={it} reload={reload} />)}</div></div></div>;
}

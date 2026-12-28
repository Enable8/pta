import { useState } from 'react';
import type { ReactNode } from 'react';
import { messageOf, providersShape, searchProvidersShape } from '../../server/shapes.ts';
import type { About, Provider } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Back, Failed, Text } from './bits.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';

const FACTS = [['weights', 'What is trained'], ['models', 'Models'], ['data', 'Data'], ['price', 'Price'], ['result', 'Trained model'], ['agents', 'Usable from here']] as const;
const WORDS: Record<string, string> = { SFT: 'learns from examples', DPO: 'learns from pairs of a better and a worse answer', ORPO: 'like DPO, with learning from examples in the same step', RL: 'learns by practice that is scored', distillation: 'learns from a stronger model' };
const Name = ({ id, name, about: { meta } }: { id: string; name: string; about: About }) => <Link className="provider-name" to={`/providers/${id}`}><b>{name}</b><span className="soft">{meta['techniques']}<i>·</i>{meta['models']}</span></Link>;

function Details({ name, about: { meta, body }, children }: { name: string; about: About; children: ReactNode }) {
  return (
    <div className="plain"><div className="plain-in"><Back to="Training Providers" onClick={() => go('/providers')} />{children}
      <dl className="facts" aria-label={name}><dt>Techniques</dt><dd>{meta['techniques'].split(', ').map((t) => <div key={t}>{t[0].toUpperCase() + t.slice(1)} <span className="soft">{WORDS[t]}</span></div>)}</dd>{FACTS.map(([key, label]) => [<dt key={key}>{label}</dt>, <dd key={`${key}-is`}>{meta[key]}</dd>])}</dl>
      <article className="card case"><Text>{body}</Text></article></div></div>
  );
}

/** Either the button to connect, or the sign with a button that forgets the key. A key from the environment is not ours to forget. */
function Row({ it, path = 'providers', label, reload, whole = false }: { it: Omit<Provider, 'about'>; path?: string; label: ReactNode; reload: () => void; whole?: boolean }) {
  const full = whole || path !== 'providers', [open, show] = useState(false), [key, set] = useState(''), [busy, wait] = useState(false), [error, fail] = useState<string | null>(null);
  const act = async (work: () => Promise<void>) => {
    wait(true); fail(null);
    try { await work(); set(''); show(false); reload(); } catch (error_) { fail(messageOf(error_)); } finally { wait(false); }
  };
  return (
    <div className={whole ? 'provider is-whole' : 'provider'}>
      <div className="provider-line">
        <span className="tile"><img src={`/logos/${it.logo}`} alt="" /></span>{label}
        {it.connected ? <span className="status"><Icon name="tick" size={14} />{full && it.connected === 'env' ? `Connected by ${it.env}` : 'Connected'}</span>
          : !open && <button type="button" className="btn" aria-label={`Connect ${it.name}`} onClick={() => show(true)}>Connect</button>}
        {it.connected === 'key' && <button type="button" className="btn" aria-label={`Disconnect ${it.name}`} disabled={busy} onClick={() => void act(() => send(`/${path}/${it.id}`, undefined, 'DELETE'))}>Disconnect</button>}
      </div>
      {open && !it.connected && (
        <form onSubmit={(e) => { e.preventDefault(); void act(() => send(`/${path}/${it.id}`, { key })); }}>
          <input type="password" autoFocus autoComplete="off" spellCheck={false} aria-label={`API key of ${it.name}`} placeholder="Paste your API key" value={key} onChange={(e) => set(e.target.value)} />
          <button type="submit" className="btn is-main" disabled={busy || !key.trim()}>{busy ? 'Checking' : 'Connect'}</button><button type="button" className="btn" onClick={() => { show(false); set(''); fail(null); }}>Cancel</button>
          <a className="link" href={it.keys} target="_blank" rel="noreferrer">Get a key</a>
        </form>
      )}
      <Failed error={error} />
    </div>
  );
}
function Local({ missing, about, whole = false }: { missing: string | null; about: About; whole?: boolean }) {
  return <div className={whole ? 'provider is-whole' : 'provider'}><div className="provider-line"><span className="tile is-local"><Icon name="train" /></span>{whole ? <h1 className="provider-name">Local</h1> : <Name id="local" name="Local" about={about} />}<span className={missing ? 'status is-failed' : 'status'}><Icon name={missing ? 'cross' : 'tick'} size={14} />{missing ?? 'Ready on this Mac'}</span></div></div>;
}
export function Providers({ id }: { id: string | undefined }) {
  const { data, error, reload } = useApi('/providers', providersShape), one = data?.hosted.find((it) => it.id === id);
  if (data && id === 'local') { return <Details name="Local" about={data.local.about}><Local {...data.local} whole /></Details>; }
  if (one) { return <Details {...one}><Row key={one.id} it={one} label={<h1 className="provider-name">{one.name}</h1>} reload={reload} whole /></Details>; }
  return <div className="plain"><div className="plain-in"><header className="title"><h1>Training Providers</h1></header><Failed error={error} /><div className="rows">{data && <Local {...data.local} />}{data?.hosted.toSorted((a, b) => Number(b.connected !== null) - Number(a.connected !== null)).map((it) => <Row key={it.id} it={it} label={<Name {...it} />} reload={reload} />)}</div></div></div>;
}
/** These have no page of their own, so everything is on the row. */
export function KeyPage({ path, title }: { path: 'search' | 'sandboxes'; title: string }) {
  const { data, error, reload } = useApi(`/${path}`, searchProvidersShape);
  return <div className="plain"><div className="plain-in"><header className="title"><h1>{title}</h1></header><Failed error={error} /><div className="rows">{data?.map((it) => <Row key={it.id} it={it} path={path} label={<div className="provider-name"><b>{it.name}</b><span className="soft">{it.about}<i>·</i>{it.price}</span></div>} reload={reload} />)}</div></div></div>;
}

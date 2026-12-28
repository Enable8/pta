import Nango, { AuthError } from '@nangohq/frontend';
import { useEffect, useRef, useState } from 'react';
import { connectShape, connectorPages, messageOf } from '../../server/shapes.ts';
import type { Connect, ConnectorPage } from '../../server/shapes.ts';
import { api, send, useApi } from './api.ts';
import { Failed } from './bits.tsx';
import { Icon } from './icons.tsx';

const DARK = new Set(['github', 'zendesk', 'workday', 'notion']);
/** People paste whole addresses. */
const host = (text: string) => text.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/s, '').replace(/\.zendesk\.com$/i, '');

/** The window of the system opens from here. What a person types goes from the browser to Nango, not to our server. */
async function connect({ token, integration, host: at }: Connect, c: ConnectorPage, typed: Record<string, string>): Promise<void> {
  const params: Record<string, string> = {}, login: Record<string, string> = {};
  for (const ask of c.asks) { if (ask.login) { login[ask.id] = typed[ask.id] ?? ''; } else { params[ask.id] = host(typed[ask.id] ?? ''); } }
  const nango = new Nango({ connectSessionToken: token, host: at });
  try {
    if (!Object.keys(login).length) { await nango.auth(integration, { params, detectClosedAuthWindow: true }); return; }
    const { username, password, client_id, client_secret } = login;
    const credentials = username !== undefined && password !== undefined ? { username, password } : client_id !== undefined && client_secret !== undefined ? { client_id, client_secret } : { type: 'TWO_STEP' as const, ...login };
    await nango.auth(integration, { params, credentials });
  } catch (error) {
    // Some systems hide their window from us, which looks the same as closing it. The list tells how it went.
    if (error instanceof AuthError && error.type === 'window_closed') { return; }
    throw error instanceof AuthError && error.type === 'blocked_by_browser' ? new Error('Your browser blocked the window. Allow pop-ups for this page and try again.') : error;
  }
}

function Row({ c, reload }: { c: ConnectorPage; reload: () => void }) {
  const [open, show] = useState(false), [typed, type] = useState<Record<string, string>>({}), [busy, wait] = useState(false), [error, fail] = useState<string | null>(null);
  const ticket = useRef<Promise<Connect> | null>(null);
  // Asked for before the click: a browser opens a window only right after one.
  const prepare = () => { if (!c.added && !ticket.current) { ticket.current = api(`/connectors/${c.id}`, connectShape, {}); ticket.current.catch(() => { ticket.current = null; }); setTimeout(() => { ticket.current = null; }, 600_000); } return ticket.current; };
  const act = async (work: () => Promise<void>) => {
    wait(true); fail(null);
    try { await work(); show(false); type({}); } catch (error_) { fail(messageOf(error_)); } finally { ticket.current = null; wait(false); reload(); }
  };
  const add = () => act(async () => { const it = await prepare(); if (it) { await connect(it, c, typed); } });
  const press = () => { if (c.added) { void act(() => send(`/connectors/${c.id}`, undefined, 'DELETE')); } else if (c.asks.length) { show(!open); fail(null); } else { void add(); } };
  const does = busy ? 'Waiting' : `${c.added ? 'Remove' : 'Add'} ${c.name}`;
  return (
    <li onPointerEnter={() => void prepare()} onFocus={() => void prepare()}><img src={`/logos/${c.id}.svg`} className={DARK.has(c.id) ? 'dark-ink' : ''} alt="" />
      <div><b>{c.name}</b><p>{c.description}</p>
        {open && !c.added && (
          <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
            {c.asks.map((ask, i) => <label key={ask.id}><span>{ask.name}</span><input type={ask.secret ? 'password' : 'text'} autoFocus={i === 0} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={ask.example} value={typed[ask.id] ?? ''} onChange={(e) => type({ ...typed, [ask.id]: e.target.value })} /></label>)}
            <span><button type="submit" className="btn is-main" disabled={busy || c.asks.some((ask) => !typed[ask.id]?.trim())}>{busy ? 'Waiting' : 'Connect'}</button><button type="button" className="btn" onClick={() => { show(false); type({}); fail(null); }}>Cancel</button></span>
          </form>
        )}
        <Failed error={error} /></div>
      <button type="button" className={c.added ? 'add is-added' : 'add'} disabled={busy} aria-label={does} data-tip={does} onClick={press}>{busy ? <i className="dot is-on" /> : <><Icon name={c.added ? 'tick' : 'plus'} />{c.added && <Icon name="cross" />}</>}</button></li>
  );
}
/** Holds the place of the list until Nango has answered. */
const Waiting = () => <><p className="unseen" role="status">Loading connectors</p><ul className="connectors is-waiting" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <li key={i}><i /><div><b /><p /></div></li>)}</ul></>;
export function Connectors() {
  const { data, error, reload } = useApi('/connectors', connectorPages);
  const waiting = !data && !error;
  // Asking again throws away the answer on its way, so not before the first one is here.
  useEffect(() => { if (waiting) { return; } addEventListener('focus', reload); return () => removeEventListener('focus', reload); }, [reload, waiting]);
  return <div className="plain"><div className="plain-in is-wide"><header className="title"><h1>Connectors</h1></header><Failed error={error} />{data ? <ul className="connectors">{data.map((c) => <Row key={c.id} c={c} reload={reload} />)}</ul> : waiting && <Waiting />}</div></div>;
}

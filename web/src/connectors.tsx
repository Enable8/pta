import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { connectorsShape, mcpAddedShape, mcpLoginShape, mcpShape } from '../../server/shapes.ts';
import type { Connector, McpServer } from '../../server/shapes.ts';
import { api, send, useApi } from './api.ts';
import { Failed, Fold, count } from './bits.tsx';
import { Choose, Field, SaveBar, Sheet, Sure, Switch, Title, UsedBy, useAct, useAgents } from './edit.tsx';
import { when } from './history.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';
import { Params } from './params.tsx';

const DARK = new Set(['github', 'zendesk', 'workday', 'notion']);
/** Where a system sends the person back to after the login. An app that is registered there has to name it. */
const BACK = `${location.origin.replace('//localhost', '//127.0.0.1')}/signed-in/mcp`;

export function Connectors({ id }: { id: string | undefined }) {
  const all = useApi('/connectors', connectorsShape), { data: added, error, reload } = useApi('/mcp', mcpShape), team = useAgents(), server = added?.find((s) => s.id === id), [adding, add] = useState(false);
  return (
    <div className="plain"><div className="plain-in is-wide"><Title name="Connectors"><button type="button" className="btn" onClick={() => add(true)}>Add your own</button></Title><Failed error={all.error ?? error} />
      {all.data && added && <ul className="connectors">
        {all.data.map((c) => <Row key={c.id} c={c} server={added.find((s) => s.id === c.id)} reload={reload} />)}
        {added.filter((s) => !all.data?.some((c) => c.id === s.id)).map((s) => <Row key={s.id} server={s} reload={reload} />)}
      </ul>}
      {adding && <Sheet name="New connector" onClose={() => add(false)}><Title name="Add your own" text="Any MCP server on the web" /><Add onDone={() => { add(false); reload(); }} onCancel={() => add(false)} /></Sheet>}
      {id !== undefined && added && <Sheet name="Connector" onClose={() => go('/connectors')}>{server ? <One key={server.id} server={server} logo={all.data?.find((c) => c.id === server.id)?.id} team={team} reload={reload} /> : <p className="soft">It is not added.</p>}</Sheet>}
    </div></div>
  );
}

/** Asks the server for something that can need a login, and stays until the person has signed in. */
function useLogin() {
  const on = useRef(true);
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  return async (path: string, body: unknown, needed: boolean): Promise<void> => {
    // Opened before anything is asked: a browser opens a window only right after a click.
    const at = needed ? window.open('about:blank', '', 'width=560,height=760') : null;
    try {
      const { login } = await api(path, mcpAddedShape, body);
      if (!login) { return; }
      if (!at) { throw new Error('Your browser blocked the window. Allow pop-ups for this page and try again.'); }
      at.location.href = login.url;
      // Some login pages hide their window from us, which looks the same as closing it. So only the server is asked.
      while (on.current) {
        await new Promise((next) => { setTimeout(next, 1000); });
        const { done, error } = await api(`/mcp/logins/${login.state}`, mcpLoginShape);
        if (error !== null) { throw new Error(error); }
        if (done) { return; }
      }
    } finally { at?.close(); }
  };
}

/** Without an id it is a server that the person brought, which has no logo. */
const Logo = ({ id }: { id: string | undefined }) => id === undefined ? <span className="own-logo"><Icon name="server" size={20} /></span> : <img src={`/logos/${id}.svg`} className={DARK.has(id) ? 'dark-ink' : ''} alt="" />;

/** One system. `c` is missing for a server that the person brought. */
function Row({ c, server, reload }: { c?: Connector; server?: McpServer | undefined; reload: () => void }) {
  const [open, show] = useState(false), [typed, type] = useState<Record<string, string>>({}), { busy, error, act } = useAct(), ask = useLogin();
  const name = c?.name ?? server?.name ?? '', asks = c?.asks ?? [], does = busy ? 'Waiting' : `${server ? 'Remove' : 'Add'} ${name}`;
  const fields = [...(asks.includes('address') ? [['url', 'Address', c?.example]] : []), ...(asks.includes('client') ? [['client_id', 'Client ID'], ['client_secret', 'Client secret, if it has one']] : [])] as const;
  const add = () => act(async () => { await ask('/mcp', { connector: c?.id, ...typed }, true); show(false); type({}); reload(); });
  const press = () => { if (server) { void act(async () => { await send(`/mcp/${server.id}`, undefined, 'DELETE'); reload(); }); } else if (asks.length) { show(!open); } else { void add(); } };
  const submit = (e: FormEvent) => { e.preventDefault(); void add(); };
  return (
    <li><Logo id={c?.id} />
      <div><b>{server ? <Link to={`/connectors/${server.id}`} className="whole">{name}</Link> : name}</b><p>{c?.description ?? server?.url}</p>
        {open && !server && (
          <form onSubmit={submit}>
            {asks.includes('client') && <small>Register an app at {name} first, with the callback <code>{BACK}</code></small>}
            {fields.map(([id = '', label, example], i) => <label key={id}><span>{label}</span><input type={id === 'client_secret' ? 'password' : 'text'} autoFocus={i === 0} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={example} value={typed[id] ?? ''} onChange={(e) => type({ ...typed, [id]: e.target.value })} /></label>)}
            <span><button type="submit" className="btn is-main" disabled={busy || fields.some(([id = '']) => id !== 'client_secret' && !typed[id]?.trim())}>{busy ? 'Waiting' : 'Connect'}</button><button type="button" className="btn" onClick={() => { show(false); type({}); }}>Cancel</button></span>
          </form>
        )}
        <Failed error={error ?? server?.error ?? null} /></div>
      <button type="button" className={server ? 'add is-added' : 'add'} disabled={busy} aria-label={does} data-tip={does} onClick={press}>{busy ? <i className="dot is-on" /> : <><Icon name={server ? 'tick' : 'plus'} />{server && <Icon name="cross" />}</>}</button></li>
  );
}

function Add({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [url, setUrl] = useState(''), [how, choose] = useState<'oauth' | 'key'>('oauth'), keyed = how === 'key', [key, setKey] = useState(''), [header, setHeader] = useState('Authorization'), { busy, error, act } = useAct(), ask = useLogin();
  return (
    <form className="fields is-new" aria-label="Add server" onSubmit={(e) => { e.preventDefault(); void act(async () => { await ask('/mcp', { url: url.trim(), ...(keyed ? { key: key.trim(), header: header.trim() } : null) }, !keyed); onDone(); }); }}>
      <Field name="Address" type="url" code autoFocus example="https://mcp.example.com/mcp" value={url} onChange={setUrl} />
      <Choose name="Login" value={how} all={[['oauth', 'OAuth'], ['key', 'Key']]} onChange={choose} />
      {keyed && <div className="pair-of"><Field name="Key" type="password" value={key} onChange={setKey} /><Field name="Header for the key" code value={header} onChange={setHeader} /></div>}
      <div className="buttons"><button type="submit" className="btn is-main" disabled={busy || !url.trim() || (keyed && (!key.trim() || !header.trim()))}>{busy ? 'Waiting' : keyed ? 'Add' : 'Sign in'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div><Failed error={error} />
    </form>
  );
}

function One({ server, logo, team, reload }: { server: McpServer; logo: string | undefined; team: ReturnType<typeof useAgents>; reload: () => void }) {
  const [draft, set] = useState<{ name?: string; url?: string; header?: string; key?: string }>({}), { busy, error, act } = useAct(), path = `/mcp/${server.id}`, ask = useLogin(), now = { ...server, ...draft };
  const changed = draft.key !== undefined || now.name !== server.name || now.url !== server.url || now.header !== server.header;
  return (
    <>
      <Title name={server.name} icon={<Logo id={logo} />} text={server.checked === null ? undefined : `Checked ${when(server.checked)}`}><div className="buttons"><button type="button" className="btn" disabled={busy} onClick={() => void act(async () => { try { await send(`${path}/refresh`, {}); } finally { reload(); } })}>{busy ? 'Waiting' : 'Refresh'}</button><Sure name="Remove" question="Remove this server?" busy={busy} onYes={() => void act(async () => { await send(path, undefined, 'DELETE'); go('/connectors'); reload(); })} /></div></Title>
      <Failed error={error ?? (server.error === null ? null : `It did not answer: ${server.error}`)} />
      {server.signed && server.error !== null && <button type="button" className="btn is-main is-start" disabled={busy} onClick={() => void act(async () => { try { await ask(`${path}/login`, {}, true); } finally { reload(); } })}>{busy ? 'Waiting' : 'Sign in again'}</button>}
      <div className="turn is-lined"><span>Ask me before each call</span><Switch on={server.ask} name="Ask me before each call" disabled={busy} onTurn={() => void act(async () => { await send(path, { ask: !server.ask }, 'PATCH'); reload(); })} /></div>
      <p className="soft">The agents that are turned on here can read from it.</p>
      <UsedBy kind="mcp" name={server.id} team={team} />
      <section className="part"><h2>{count(server.tools.length, 'tool')}</h2>{server.tools.length > 0 && <div className="folds">{server.tools.map((t) => <Fold key={t.name} name={<>{t.name}{!t.reads && <span className="soft at">Off, not marked as read-only</span>}</>}><p className="soft">{t.description || 'The server says nothing about it.'}</p><Params schema={t.schema} /></Fold>)}</div>}</section>
      {!server.nango && <section className="part"><h2>Connection</h2>
        <form className="fields" onSubmit={(e) => { e.preventDefault(); void act(async () => { await send(path, draft, 'PATCH'); set({}); reload(); }); }}>
          <div className="pair-of"><Field name="Name" value={now.name} onChange={(name) => set({ ...draft, name })} /><Field name="Address" type="url" code value={now.url} onChange={(url) => set({ ...draft, url })} /></div>
          <div className="pair-of"><Field name="Key" type="password" example={server.keyed ? 'Saved. Type to replace it' : server.signed ? 'Signed in, needs none' : 'None'} value={draft.key ?? ''} onChange={(key) => { const { key: _, ...rest } = draft; set(key ? { ...rest, key } : rest); }} hint={server.keyed && (draft.key === '' ? 'The saved key will be removed.' : draft.key === undefined && <button type="button" className="link" onClick={() => set({ ...draft, key: '' })}>Remove the key</button>)} /><Field name="Header for the key" code value={now.header} onChange={(header) => set({ ...draft, header })} /></div>
          {changed && <SaveBar busy={busy} disabled={!now.name.trim() || !now.url.trim() || !now.header.trim()} onUndo={() => set({})} />}
        </form></section>}
    </>
  );
}

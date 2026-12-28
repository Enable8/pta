import { useState } from 'react';
import { mcpShape } from '../../server/shapes.ts';
import type { McpServer } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Failed, Fold, count } from './bits.tsx';
import { AgentTicks, Badge, Card, Field, Page, SaveBar, Sheet, Sure, Switch, Title, UsedBy, useAct, useAgents } from './edit.tsx';
import { when } from './history.tsx';
import { Icon } from './icons.tsx';
import { go } from './main.tsx';

export function Mcp({ id }: { id: string | undefined }) {
  const { data, error, reload } = useApi('/mcp', mcpShape), team = useAgents(), server = data?.find((s) => s.id === id), [adding, add] = useState(false);
  return (
    <Page><Title name="MCP" text="Servers on the web that give agents more tools" /><Failed error={error ?? team.error} />
      <ul className="cards">
        <li><button type="button" className="add-card" onClick={() => add(true)}><Icon name="plus" size={20} />Add server</button></li>
        {data?.map((s) => <Card key={s.id} to={`/mcp/${s.id}`} name={s.name} icon={<Icon name="server" />} text={s.url} marks={<span className="far">{s.error === null ? <Badge quiet>{count(s.tools.length, 'tool')}</Badge> : <span className="status is-failed"><Icon name="cross" size={14} />No answer</span>}</span>}><AgentTicks kind="mcp" name={s.id} team={team} /></Card>)}
      </ul>
      {adding && <Sheet name="New server" onClose={() => add(false)}><Title name="Add server" /><Add onDone={() => { add(false); reload(); }} onCancel={() => add(false)} /></Sheet>}
      {id !== undefined && data && <Sheet name="MCP server" onClose={() => go('/mcp')}>{server ? <One key={server.id} server={server} team={team} reload={reload} /> : <p className="soft">There is no such server.</p>}</Sheet>}
    </Page>
  );
}

function Add({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [url, setUrl] = useState(''), [key, setKey] = useState(''), [header, setHeader] = useState('Authorization'), { busy, error, act } = useAct();
  return (
    <form className="fields is-new" aria-label="Add server" onSubmit={(e) => { e.preventDefault(); void act(async () => { await send('/mcp', { url: url.trim(), ...(key.trim() ? { key: key.trim(), header: header.trim() } : null) }); onDone(); }); }}>
      <Field name="Address" type="url" code autoFocus example="https://mcp.example.com/mcp" value={url} onChange={setUrl} />
      <div className="pair-of"><Field name="Key, if it needs one" type="password" value={key} onChange={setKey} /><Field name="Header for the key" code value={header} onChange={setHeader} /></div>
      <div className="buttons"><button type="submit" className="btn is-main" disabled={busy || !url.trim() || (key.trim() !== '' && !header.trim())}>{busy ? 'Connecting' : 'Add'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div><Failed error={error} />
    </form>
  );
}

function One({ server, team, reload }: { server: McpServer; team: ReturnType<typeof useAgents>; reload: () => void }) {
  const [draft, set] = useState<{ name?: string; url?: string; header?: string; key?: string }>({}), { busy, error, act } = useAct(), path = `/mcp/${server.id}`, now = { ...server, ...draft };
  const changed = draft.key !== undefined || now.name !== server.name || now.url !== server.url || now.header !== server.header;
  return (
    <>
      <Title name={server.name} text={server.checked === null ? undefined : `Checked ${when(server.checked)}`}><div className="buttons"><button type="button" className="btn" disabled={busy} onClick={() => void act(async () => { try { await send(`${path}/refresh`, {}); } finally { reload(); } })}>{busy ? 'Waiting' : 'Refresh'}</button><Sure name="Remove" question="Remove this server?" busy={busy} onYes={() => void act(async () => { await send(path, undefined, 'DELETE'); go('/mcp'); reload(); })} /></div></Title>
      <Failed error={error ?? (server.error === null ? null : `It did not answer: ${server.error}`)} />
      <div className="turn is-lined"><span>Ask me before each call</span><Switch on={server.ask} name="Ask me before each call" disabled={busy} onTurn={() => void act(async () => { await send(path, { ask: !server.ask }, 'PATCH'); reload(); })} /></div>
      <UsedBy kind="mcp" name={server.id} team={team} />
      <section className="part"><h2>{count(server.tools.length, 'tool')}</h2>{server.tools.length > 0 && <div className="folds">{server.tools.map((t) => <Fold key={t.name} name={t.name}><p className="soft">{t.description || 'The server says nothing about it.'}</p></Fold>)}</div>}</section>
      <section className="part"><h2>Connection</h2>
        <form className="fields" onSubmit={(e) => { e.preventDefault(); void act(async () => { await send(path, draft, 'PATCH'); set({}); reload(); }); }}>
          <div className="pair-of"><Field name="Name" value={now.name} onChange={(name) => set({ ...draft, name })} /><Field name="Address" type="url" code value={now.url} onChange={(url) => set({ ...draft, url })} /></div>
          <div className="pair-of"><Field name="Key" type="password" example={server.keyed ? 'Saved. Type to replace it' : 'None'} value={draft.key ?? ''} onChange={(key) => { const { key: _, ...rest } = draft; set(key ? { ...rest, key } : rest); }} hint={server.keyed && (draft.key === '' ? 'The saved key will be removed.' : draft.key === undefined && <button type="button" className="link" onClick={() => set({ ...draft, key: '' })}>Remove the key</button>)} /><Field name="Header for the key" code value={now.header} onChange={(header) => set({ ...draft, header })} /></div>
          {changed && <SaveBar busy={busy} disabled={!now.name.trim() || !now.url.trim() || !now.header.trim()} onUndo={() => set({})} />}
        </form></section>
    </>
  );
}

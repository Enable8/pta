import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './style.css';
import { accountShape, chatsShape, messageOf, signInShape } from '../../server/shapes.ts';
import type { ChatInfo } from '../../server/shapes.ts';
import { Agents } from './agents.tsx';
import { api, send, useApi } from './api.ts';
import { Failed, count, day } from './bits.tsx';
import { Connectors } from './connectors.tsx';
import { ChatPage } from './chat.tsx';
import { DatasetBody, Datasets } from './datasets.tsx';
import { Import } from './import.tsx';
import { Icon, Mark } from './icons.tsx';
import { KeyPage, Providers } from './providers.tsx';
import { Mcp } from './mcp.tsx';
import { Models, NewChat } from './pages.tsx';
import { Skills } from './skills.tsx';
import { Tools } from './tools.tsx';

export function go(path: string): void { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }
const usePath = () => useSyncExternalStore((changed) => { addEventListener('popstate', changed); return () => removeEventListener('popstate', changed); }, () => location.pathname);
export const Link = ({ to, className, children, current }: { to: string; className?: string; children: ReactNode; current?: boolean }) => (
  <a href={to} className={className} aria-current={current ? 'page' : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) { return; } e.preventDefault(); go(to); }}>{children}</a>
);

const TABS = [['datasets', 'Datasets', 'data'], ['models', 'Models', 'model'], ['connectors', 'Connectors', 'plug'], ['providers', 'Training Providers', 'train'], ['search', 'Search Providers', 'search'], ['sandboxes', 'Sandboxes', 'shell'], ['agents', 'Agents', 'agent'], ['skills', 'Skills', 'sheet'], ['tools', 'Tools', 'tool'], ['mcp', 'MCP', 'server']] as const;
const says = ({ state, agents, created }: ChatInfo) => (state === 'asks' ? 'Waiting for you' : state === 'working' ? (agents ? `${count(agents, 'agent')} working` : 'The lead is working') : day(created));
function Project({ chat, current, onDeleted }: { chat: ChatInfo; current: boolean; onDeleted: () => void }) {
  const [asks, ask] = useState(false), [busy, setBusy] = useState(false), [error, fail] = useState<string | null>(null);
  const remove = async () => { setBusy(true); fail(null); try { await send(`/chats/${chat.id}`, undefined, 'DELETE'); onDeleted(); } catch (error_) { fail(messageOf(error_)); setBusy(false); } };
  if (asks) {
    return <div className="chat-entry chat-delete" role="group" aria-label={`Delete ${chat.title}`}><span className="chat-name">{chat.title}</span><span className="soft">Delete this project? Its datasets and models stay.</span><Failed error={error} />
      <div className="buttons"><button type="button" className="btn" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting' : 'Delete'}</button><button type="button" className="btn" autoFocus disabled={busy} onClick={() => { ask(false); fail(null); }}>Keep</button></div></div>;
  }
  return <div className="chat-row"><Link to={`/chats/${chat.id}`} className="chat-entry" current={current}><span className="chat-name">{chat.title}</span><span className={`chat-status is-${chat.state}`}>{chat.state !== 'rests' && <i className={chat.state === 'working' ? 'dot is-on' : 'dot'} />}{says(chat)}</span></Link>
    <button type="button" className="tool" aria-label={`More for ${chat.title}`} aria-haspopup="menu" popoverTarget={`menu-${chat.id}`}><Icon name="more" /></button>
    <div id={`menu-${chat.id}`} className="menu" role="menu" popover="auto" onBeforeToggle={(e) => { const at = e.currentTarget.previousElementSibling?.getBoundingClientRect(); if (at) { e.currentTarget.style.left = `${at.right + 10}px`; e.currentTarget.style.top = `${Math.min(at.top - 4, innerHeight - 52)}px`; } }} onToggle={(e) => { if (e.newState === 'open') { e.currentTarget.querySelector('button')?.focus(); } }}>
      <button type="button" role="menuitem" className="is-bad" onClick={() => ask(true)}>Delete</button></div></div>;
}
const LOGINS = { google: 'Google', github: 'GitHub' };
/** Google lets nobody sign in inside an app, so there the browser of the person does it (`server/app.ts`). */
const IN_APP = navigator.userAgent.includes('Electron');
function SignIn({ logins }: { logins: ReadonlyArray<keyof typeof LOGINS> }) {
  const [error, fail] = useState<string | null>(null), [waiting, wait] = useState(false), { data } = useApi(waiting ? '/account' : null, accountShape, 1500);
  useEffect(() => { if (data?.name) { location.reload(); } }, [data]);
  const start = async (provider: string) => {
    try {
      if (IN_APP) { await send('/app/sign-in', {}); wait(true); window.open(`/app/sign-in/${provider}`); return; }
      const { url } = await api('/auth/sign-in/social', signInShape, { provider, callbackURL: '/' }); location.href = url;
    } catch (error_) { fail(messageOf(error_)); }
  };
  return <div className="sign-in"><Mark size={28} /><h1>Groundwork</h1>{waiting && <p className="soft">Finish in your browser</p>}{logins.map((id) => <button key={id} type="button" className="btn" onClick={() => void start(id)}>Continue with {LOGINS[id]}</button>)}<Failed error={error} /></div>;
}
function Start() {
  const { data, error } = useApi('/account', accountShape);
  if (!data) { return <Failed error={error} />; }
  return data.logins.length && data.name === null ? <SignIn logins={data.logins} /> : <App name={data.name} />;
}
function App({ name }: { name: string | null }) {
  const path = usePath(), [, tab, first, second] = path.split('/').map(decodeURIComponent);
  const { data: chats, reload } = useApi('/chats', chatsShape, 3000);
  return (
    <div className="app">
      <nav className="side" aria-label="Main">
        <Link to="/" className="brand"><Mark size={20} />Groundwork</Link>
        <div className="entries"><Link to="/" className="entry" current={!tab}><Icon name="plus" />New project</Link>
          {TABS.map(([id, name, icon]) => <Link key={id} to={`/${id}`} className="entry" current={tab === id || (tab === 'import' && id === 'datasets')}><Icon name={icon} />{name}</Link>)}</div>
        {!!chats?.length && <div className="chats"><h2>Projects</h2>{chats.map((c) => <Project key={c.id} chat={c} current={first === c.id} onDeleted={() => { reload(); if (location.pathname === `/chats/${c.id}`) { go('/'); } }} />)}</div>}
        {name !== null && <div className="account"><span>{name}</span><button type="button" className="soft" onClick={() => void send(IN_APP ? '/app/sign-out' : '/auth/sign-out', {}).then(() => location.assign('/'))}>Sign out</button></div>}
      </nav>
      <div className="page">
        {tab === 'chats' && first ? <ChatPage key={first} id={first} info={chats?.find((c) => c.id === first)} />
          : tab === 'datasets' ? (first ? <div className="plain"><DatasetBody key={first} name={first} task={second} onTask={(task) => go(`/datasets/${first}${task ? `/${task}` : ''}`)} onBack={() => go('/datasets')} /></div> : <Datasets />)
          : tab === 'import' ? <Import /> : tab === 'models' ? <Models /> : tab === 'connectors' ? <Connectors /> : tab === 'providers' ? <Providers id={first} /> : tab === 'search' ? <KeyPage key="search" path="search" title="Search Providers" /> : tab === 'sandboxes' ? <KeyPage key="sandboxes" path="sandboxes" title="Sandboxes" /> : tab === 'agents' ? <Agents id={first} tab={second} /> : tab === 'skills' ? <Skills id={first} tab={second} /> : tab === 'tools' ? <Tools name={first} /> : tab === 'mcp' ? <Mcp id={first} /> : <NewChat />}
      </div>
    </div>
  );
}
const root = document.getElementById('root');
if (!root) { throw new Error('The page has no place for the app.'); }
createRoot(root).render(<Start />);

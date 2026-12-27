import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './style.css';
import { chatsShape } from '../../server/shapes.ts';
import type { ChatInfo } from '../../server/shapes.ts';
import { useApi } from './api.ts';
import { count, day } from './bits.tsx';
import { ChatPage } from './chat.tsx';
import { DatasetBody, Datasets } from './datasets.tsx';
import { Icon, Mark } from './icons.tsx';
import { Providers } from './providers.tsx';
import { Connectors, Models, NewChat, Skills } from './pages.tsx';

export function go(path: string): void { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }
const usePath = () => useSyncExternalStore((changed) => { addEventListener('popstate', changed); return () => removeEventListener('popstate', changed); }, () => location.pathname);
export const Link = ({ to, className, children, current }: { to: string; className?: string; children: ReactNode; current?: boolean }) => (
  <a href={to} className={className} aria-current={current ? 'page' : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) { return; } e.preventDefault(); go(to); }}>{children}</a>
);

const TABS = [['datasets', 'Datasets', 'data'], ['models', 'Models', 'model'], ['connectors', 'Connectors', 'plug'], ['providers', 'Training Providers', 'train'], ['skills', 'Skills', 'sheet']] as const;
const says = ({ state, agents, created }: ChatInfo) => (state === 'asks' ? 'Waiting for you' : state === 'working' ? (agents ? `${count(agents, 'agent')} working` : 'The lead is working') : day(created));
function App() {
  const path = usePath(), [, tab, first, second] = path.split('/').map(decodeURIComponent);
  const { data: chats } = useApi('/chats', chatsShape, 3000);
  return (
    <div className="app">
      <nav className="side" aria-label="Main">
        <Link to="/" className="brand"><Mark size={20} />Groundwork</Link>
        <div className="entries"><Link to="/" className="entry" current={!tab}><Icon name="plus" />New project</Link>
          {TABS.map(([id, name, icon]) => <Link key={id} to={`/${id}`} className="entry" current={tab === id}><Icon name={icon} />{name}</Link>)}</div>
        {!!chats?.length && <div className="chats"><h2>Projects</h2>{chats.map((c) => <Link key={c.id} to={`/chats/${c.id}`} className="chat-entry" current={first === c.id}><span className="chat-name">{c.title}</span><span className={`chat-status is-${c.state}`}>{c.state !== 'rests' && <i className={c.state === 'working' ? 'dot is-on' : 'dot'} />}{says(c)}</span></Link>)}</div>}
      </nav>
      <div className="page">
        {tab === 'chats' && first ? <ChatPage key={first} id={first} info={chats?.find((c) => c.id === first)} />
          : tab === 'datasets' ? (first ? <div className="plain"><DatasetBody key={first} name={first} task={second} onTask={(task) => go(`/datasets/${first}${task ? `/${task}` : ''}`)} onBack={() => go('/datasets')} /></div> : <Datasets />)
          : tab === 'models' ? <Models /> : tab === 'connectors' ? <Connectors /> : tab === 'providers' ? <Providers id={first} /> : tab === 'skills' ? <Skills id={first} /> : <NewChat />}
      </div>
    </div>
  );
}
const root = document.getElementById('root');
if (!root) { throw new Error('The page has no place for the app.'); }
createRoot(root).render(<App />);

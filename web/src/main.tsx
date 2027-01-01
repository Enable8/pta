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
import { Deletable } from './deletable.tsx';
import { Graders } from './graders.tsx';
import { Icon, Mark } from './icons.tsx';
import { LocalModels } from './local-models.tsx';
import { Providers } from './providers.tsx';
import { Models, NewChat } from './pages.tsx';
import { Skills } from './skills.tsx';
import { Tools } from './tools.tsx';
import { Settings } from './wallpaper.tsx';

export function go(path: string): void {
  history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}
const usePath = () =>
  useSyncExternalStore(
    (changed) => {
      addEventListener('popstate', changed);
      return () => removeEventListener('popstate', changed);
    },
    () => location.pathname,
  );
export const Link = ({
  to,
  className,
  children,
  current,
}: {
  to: string;
  className?: string;
  children: ReactNode;
  current?: boolean;
}) => (
  <a
    href={to}
    className={className}
    aria-current={current ? 'page' : undefined}
    onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) {
        return;
      }
      e.preventDefault();
      go(to);
    }}
  >
    {children}
  </a>
);

const TABS = [
  ['datasets', 'Datasets', 'data'],
  ['graders', 'Graders', 'grade'],
  ['models', 'Models', 'model'],
  ['local-models', 'Local Models', 'server'],
  ['connectors', 'Connectors', 'plug'],
  ['providers', 'Training Providers', 'train'],
  ['agents', 'Agents', 'agent'],
  ['skills', 'Skills', 'sheet'],
  ['tools', 'Tools', 'tool'],
] as const;
const says = ({ state, agents, created, training }: ChatInfo) =>
  state === 'asks'
    ? 'Waiting for you'
    : state === 'working'
      ? agents
        ? `${count(agents, 'agent')} working`
        : 'The lead is working'
      : training
        ? 'Training'
        : day(created);
const Project = ({ chat, current, onDeleted }: { chat: ChatInfo; current: boolean; onDeleted: () => void }) => (
  <Deletable
    name={chat.title}
    path={`/chats/${chat.id}`}
    question="Delete this project? Its datasets and models stay."
    onDeleted={onDeleted}
  >
    <Link to={`/chats/${chat.id}`} className="chat-entry" current={current}>
      <span className="chat-name">{chat.title}</span>
      <span className={`chat-status is-${chat.state}`}>
        {(chat.state !== 'rests' || chat.training) && <i className={chat.state === 'asks' ? 'dot' : 'dot is-on'} />}
        {says(chat)}
      </span>
    </Link>
  </Deletable>
);
const LOGINS = { google: 'Google', github: 'GitHub' };
/** Google lets nobody sign in inside an app, so there the browser of the person does it (`server/app.ts`). */
const IN_APP = navigator.userAgent.includes('Electron');
function SignIn({ logins }: { logins: ReadonlyArray<keyof typeof LOGINS> }) {
  const [error, fail] = useState<string | null>(null),
    [waiting, wait] = useState(false),
    { data } = useApi(waiting ? '/account' : null, accountShape, 1500);
  useEffect(() => {
    if (data?.name) {
      location.reload();
    }
  }, [data]);
  const start = async (provider: string) => {
    try {
      if (IN_APP) {
        await send('/app/sign-in', {});
        wait(true);
        window.open(`/app/sign-in/${provider}`);
        return;
      }
      const { url } = await api('/auth/sign-in/social', signInShape, { provider, callbackURL: '/' });
      location.href = url;
    } catch (error_) {
      fail(messageOf(error_));
    }
  };
  return (
    <div className="sign-in">
      <Mark size={28} />
      <h1>PTA</h1>
      {waiting && <p className="soft">Finish in your browser</p>}
      {logins.map((id) => (
        <button key={id} type="button" className="btn" onClick={() => void start(id)}>
          Continue with {LOGINS[id]}
        </button>
      ))}
      <Failed error={error} />
    </div>
  );
}
function Start() {
  const { data, error } = useApi('/account', accountShape);
  if (!data) {
    return <Failed error={error} />;
  }
  return data.logins.length && data.name === null ? <SignIn logins={data.logins} /> : <App name={data.name} />;
}
function App({ name }: { name: string | null }) {
  const path = usePath(),
    [, tab, first, second, ...rest] = path.split('/').map(decodeURIComponent);
  const [settings, setSettings] = useState(false),
    { data: chats, reload } = useApi('/chats', chatsShape, 3000);
  return (
    <div className="app">
      <nav className="side" aria-label="Main">
        <Link to="/" className="brand">
          <Mark size={20} />
          PTA
        </Link>
        <div className="entries">
          <Link to="/" className="entry" current={!tab}>
            <Icon name="plus" />
            New project
          </Link>
          {TABS.map(([id, name, icon]) => (
            <Link key={id} to={`/${id}`} className="entry" current={tab === id}>
              <Icon name={icon} />
              {name}
            </Link>
          ))}
          <button type="button" className="entry" aria-haspopup="dialog" onClick={() => setSettings(true)}>
            <Icon name="settings" />
            Settings
          </button>
        </div>
        {!!chats?.length && (
          <div className="chats">
            <h2>Projects</h2>
            {chats.map((c) => (
              <Project
                key={c.id}
                chat={c}
                current={first === c.id}
                onDeleted={() => {
                  reload();
                  if (location.pathname === `/chats/${c.id}`) {
                    go('/');
                  }
                }}
              />
            ))}
          </div>
        )}
        {name !== null && (
          <div className="account">
            <span>{name}</span>
            <button
              type="button"
              className="soft"
              onClick={() =>
                void send(IN_APP ? '/app/sign-out' : '/auth/sign-out', {}).then(() => location.assign('/'))
              }
            >
              Sign out
            </button>
          </div>
        )}
      </nav>
      <div className="page">
        {tab === 'chats' && first ? (
          <ChatPage key={first} id={first} info={chats?.find((c) => c.id === first)} />
        ) : tab === 'datasets' ? (
          first ? (
            <div className="plain">
              <DatasetBody
                key={first}
                name={first}
                task={second}
                onTask={(task) => go(`/datasets/${first}${task ? `/${task}` : ''}`)}
                onBack={() => go('/datasets')}
              />
            </div>
          ) : (
            <Datasets />
          )
        ) : tab === 'graders' ? (
          <Graders name={first} />
        ) : tab === 'models' ? (
          <Models id={first} tab={second} />
        ) : tab === 'local-models' ? (
          <LocalModels />
        ) : tab === 'connectors' ? (
          <Connectors id={first} second={second} />
        ) : tab === 'providers' ? (
          <Providers id={first} />
        ) : tab === 'agents' ? (
          <Agents id={first} tab={second} />
        ) : tab === 'skills' ? (
          <Skills id={first} tab={second} file={[second, ...rest].join('/')} />
        ) : tab === 'tools' ? (
          <Tools name={first} />
        ) : (
          <NewChat />
        )}
        {!tab && (
          <button
            type="button"
            className="tool settings-open"
            aria-label="Settings"
            title="Settings"
            aria-haspopup="dialog"
            onClick={() => setSettings(true)}
          >
            <Icon name="settings" />
          </button>
        )}
        {settings && <Settings onClose={() => setSettings(false)} />}
      </div>
    </div>
  );
}
const root = document.getElementById('root');
if (!root) {
  throw new Error('The page has no place for the app.');
}
createRoot(root).render(<Start />);

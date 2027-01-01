import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { messageOf, providersShape } from '../../server/shapes.ts';
import type { About, Provider } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Back, Failed, Text } from './bits.tsx';
import { useLogin } from './connectors.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';

const FACTS = [
  ['weights', 'What is trained'],
  ['models', 'Models'],
  ['data', 'Data'],
  ['price', 'Price'],
  ['result', 'Trained model'],
  ['agents', 'Usable from here'],
] as const;
const WORDS: Record<string, string> = {
  SFT: 'learns from examples',
  DPO: 'learns from pairs of a better and a worse answer',
  ORPO: 'like DPO, with learning from examples in the same step',
  RL: 'learns by practice that is scored',
  distillation: 'learns from a stronger model',
};
const Name = ({ id, name, about: { meta } }: { id: string; name: string; about: About }) => (
  <Link className="provider-name" to={`/providers/${id}`}>
    <b>{name}</b>
    <span className="soft">
      {meta['techniques']}
      <i>·</i>
      {meta['models']}
    </span>
  </Link>
);

function Details({ name, about: { meta, body }, children }: { name: string; about: About; children: ReactNode }) {
  return (
    <div className="plain">
      <div className="plain-in">
        <Back to="Training Providers" onClick={() => go('/providers')} />
        {children}
        <dl className="facts" aria-label={name}>
          <dt>Techniques</dt>
          <dd>
            {meta['techniques'].split(', ').map((t) => (
              <div key={t}>
                {t[0].toUpperCase() + t.slice(1)} <span className="soft">{WORDS[t]}</span>
              </div>
            ))}
          </dd>
          {FACTS.map(([key, label]) => [<dt key={key}>{label}</dt>, <dd key={`${key}-is`}>{meta[key]}</dd>])}
        </dl>
        <article className="card case">
          <Text>{body}</Text>
        </article>
      </div>
    </div>
  );
}

/** Either the button to connect, or the sign with a button that forgets the key. A key from the environment is not ours to forget. Where the provider signs in through the browser, Connect opens its page and waits for the approval there; a key can still be pasted. */
function Row({
  it,
  label,
  reload,
  whole = false,
}: {
  it: Omit<Provider, 'about'>;
  label: ReactNode;
  reload: () => void;
  whole?: boolean;
}) {
  const [open, show] = useState(false),
    [key, set] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState<string | null>(null);
  const act = async (work: () => Promise<void>) => {
    wait(true);
    fail(null);
    try {
      await work();
      set('');
      show(false);
      reload();
    } catch (error_) {
      fail(messageOf(error_));
    } finally {
      wait(false);
    }
  };
  // `away`: the person is at the provider's page. Each sign-in has a number, so one that was given up stops asking.
  const [away, leave] = useState(false),
    turn = useRef(0),
    login = useLogin();
  const stop = () => {
    turn.current += 1;
    leave(false);
  };
  const signIn = async () => {
    const mine = (turn.current += 1),
      gone = () => turn.current !== mine;
    leave(true);
    fail(null);
    // After a sign-in that failed, a key can still be pasted.
    try {
      await login(`/providers/${it.id}/sign-in`, {}, true, gone);
      if (!gone()) {
        reload();
      }
    } catch (error_) {
      if (!gone()) {
        fail(messageOf(error_));
        show(true);
      }
    } finally {
      if (!gone()) {
        leave(false);
      }
    }
  };
  return (
    <div className={whole ? 'provider is-whole' : 'provider'}>
      <div className="provider-line">
        <span className="tile is-logo">
          <img src={`/logos/${it.logo}`} alt="" />
        </span>
        {label}
        {it.connected ? (
          <span className="status">
            <Icon name="tick" size={14} />
            {whole && it.connected === 'env' ? `Connected by ${it.env}` : 'Connected'}
          </span>
        ) : (
          !open &&
          !away && (
            <button
              type="button"
              className="btn"
              aria-label={`Connect ${it.name}`}
              onClick={() => (it.signIn ? void signIn() : show(true))}
            >
              Connect
            </button>
          )
        )}
        {it.connected === 'key' && (
          <button
            type="button"
            className="btn"
            aria-label={`Disconnect ${it.name}`}
            disabled={busy}
            onClick={() => void act(() => send(`/providers/${it.id}`, undefined, 'DELETE'))}
          >
            Disconnect
          </button>
        )}
      </div>
      {away && !it.connected && (
        <div className="provider-wait">
          <span className="soft">Approve the sign-in at {it.name}.</span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              stop();
              show(true);
            }}
          >
            Paste a key instead
          </button>
          <button type="button" className="btn" onClick={stop}>
            Cancel
          </button>
        </div>
      )}
      {open && !it.connected && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => send(`/providers/${it.id}`, { key }));
          }}
        >
          <input
            type="password"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-label={`API key of ${it.name}`}
            placeholder="Paste your API key"
            value={key}
            onChange={(e) => set(e.target.value)}
          />
          <button type="submit" className="btn is-main" disabled={busy || !key.trim()}>
            {busy ? 'Checking' : 'Connect'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              show(false);
              set('');
              fail(null);
            }}
          >
            Cancel
          </button>
          <a className="link" href={it.keys} target="_blank" rel="noreferrer">
            Get a key
          </a>
        </form>
      )}
      <Failed error={error} />
    </div>
  );
}
function Local({ missing, about, whole = false }: { missing: string | null; about: About; whole?: boolean }) {
  return (
    <div className={whole ? 'provider is-whole' : 'provider'}>
      <div className="provider-line">
        <span className="tile">
          <Icon name="train" />
        </span>
        {whole ? <h1 className="provider-name">Local</h1> : <Name id="local" name="Local" about={about} />}
        <span className={missing ? 'status is-failed' : 'status'}>
          <Icon name={missing ? 'cross' : 'tick'} size={14} />
          {missing ?? 'Ready on this Mac'}
        </span>
      </div>
    </div>
  );
}
export function Providers({ id }: { id: string | undefined }) {
  const { data, error, reload } = useApi('/providers', providersShape),
    one = data?.hosted.find((it) => it.id === id);
  if (data && id === 'local') {
    return (
      <Details name="Local" about={data.local.about}>
        <Local {...data.local} whole />
      </Details>
    );
  }
  if (one) {
    return (
      <Details {...one}>
        <Row key={one.id} it={one} label={<h1 className="provider-name">{one.name}</h1>} reload={reload} whole />
      </Details>
    );
  }
  return (
    <div className="plain">
      <div className="plain-in">
        <header className="title">
          <h1>Training Providers</h1>
        </header>
        <Failed error={error} />
        <div className="rows">
          {data && <Local {...data.local} />}
          {data?.hosted
            .toSorted((a, b) => Number(b.connected !== null) - Number(a.connected !== null))
            .map((it) => (
              <Row key={it.id} it={it} label={<Name {...it} />} reload={reload} />
            ))}
        </div>
      </div>
    </div>
  );
}

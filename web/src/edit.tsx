import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { agentShape, agentsShape, messageOf, patchShape, versionsShape } from '../../server/shapes.ts';
import type { Agent, AgentEdit } from '../../server/shapes.ts';
import { api, send, useApi } from './api.ts';
import { Failed, Fold, count } from './bits.tsx';
import { Patch, when } from './history.tsx';
import { Icon } from './icons.tsx';
import { Link } from './main.tsx';

/** What Agents, Skills, Tools and MCP have in common. */
export function useAct() {
  const [busy, wait] = useState(false),
    [error, fail] = useState<string | null>(null);
  const act = async (work: () => Promise<void>): Promise<void> => {
    wait(true);
    fail(null);
    try {
      await work();
    } catch (error_) {
      fail(messageOf(error_));
    } finally {
      wait(false);
    }
  };
  return { busy, error, act };
}
export const Page = ({ children }: { children: ReactNode }) => (
  <div className="plain">
    <div className="plain-in is-cards">{children}</div>
  </div>
);
/** One thing, over the page it was opened from. What is typed and not saved keeps it open, except for the cross. */
export function Sheet({ name, onClose, children }: { name: string; onClose: () => void; children: ReactNode }) {
  const at = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const it = at.current;
    it?.showModal();
    (it?.querySelector<HTMLElement>('.is-new input') ?? it)?.focus();
    return () => it?.close();
  }, []);
  const leave = () => {
    if (!at.current?.querySelector('.save, .is-new')) {
      onClose();
    }
  };
  return (
    <dialog
      ref={at}
      tabIndex={-1}
      className="sheet"
      aria-label={name}
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          leave();
        }
      }}
    >
      <div className="sheet-in">
        <div className="sheet-bar">
          <span className="soft">{name}</span>
          <button type="button" className="tool" aria-label="Close" onClick={onClose}>
            <Icon name="cross" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export const Badge = ({ children, quiet = false }: { children: ReactNode; quiet?: boolean }) => (
  <span className={quiet ? 'badge is-quiet' : 'badge'}>{children}</span>
);
/** The whole card opens. Buttons and boxes in it still answer for themselves. */
export const Card = ({
  to,
  name,
  code = false,
  icon,
  marks,
  text,
  children,
}: {
  to: string;
  name: string;
  code?: boolean;
  icon?: ReactNode;
  marks?: ReactNode;
  text: string;
  children?: ReactNode;
}) => (
  <li className="tile-card">
    <div className="tile-card-top">
      {icon}
      <Link to={to} className={code ? 'whole is-code' : 'whole'}>
        {name}
      </Link>
      {marks}
    </div>
    <p className="soft">{text}</p>
    {children}
  </li>
);
export const Title = ({
  name,
  icon,
  text,
  children,
}: {
  name: string;
  icon?: ReactNode;
  text?: string;
  children?: ReactNode;
}) => (
  <header className="title">
    <div className="title-line">
      {icon ? (
        <div className="with-logo">
          {icon}
          <h1>{name}</h1>
        </div>
      ) : (
        <h1>{name}</h1>
      )}
      {children}
    </div>
    {text && <p>{text}</p>}
  </header>
);
export const usedText = (calls: number, last: string | null) =>
  last === null ? 'Not used yet' : `${count(calls, 'call')}, last ${when(last)}`;

export type Kind = 'tools' | 'skills' | 'mcp' | 'messages';
/** The agents, and one way to change them. A change shows at once and is sent in turn, so quick clicks do not undo each other. */
export function useAgents() {
  const { data, error, reload } = useApi('/team', agentsShape),
    [changed, show] = useState<ReadonlyMap<string, Agent>>(new Map()),
    [failed, fail] = useState<string | null>(null);
  const newest = useRef(new Map<string, Agent>()),
    line = useRef<Promise<unknown>>(Promise.resolve());
  const put = (id: string, agent: Agent | null) => {
    if (agent) {
      newest.current.set(id, agent);
    } else {
      newest.current.delete(id);
    }
    show(new Map(newest.current));
  };
  const change = async (id: string, edit: (agent: Agent) => AgentEdit): Promise<boolean> => {
    const before = newest.current.get(id) ?? data?.find((a) => a.id === id);
    if (!before) {
      return false;
    }
    const what = edit(before),
      next = { ...before, ...what };
    put(id, next);
    fail(null);
    const sent = line.current.then(() => api(`/team/${id}`, agentShape, what, 'PATCH'));
    line.current = sent.catch(() => null);
    try {
      const saved = await sent;
      if (newest.current.get(id) === next) {
        put(id, saved);
      }
      return true;
    } catch (error_) {
      put(id, null);
      fail(messageOf(error_));
      reload();
      return false;
    }
  };
  const turn = (id: string, kind: Kind, name: string) =>
    void change(id, (a) => ({
      [kind]: a[kind].includes(name) ? a[kind].filter((n) => n !== name) : [...a[kind], name],
    }));
  return {
    agents: data?.map((a) => changed.get(a.id) ?? a) ?? null,
    error: failed ?? error,
    change,
    turn,
    again: (id: string) => {
      put(id, null);
      reload();
    },
  };
}

export function Switch({
  on,
  name,
  onTurn,
  disabled = false,
}: {
  on: boolean;
  name: string;
  onTurn: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={on}
      aria-label={name}
      disabled={disabled}
      onClick={onTurn}
    >
      <i />
    </button>
  );
}
export const SwitchRow = ({
  name,
  text,
  on,
  onTurn,
  children,
}: {
  name: string;
  text?: ReactNode;
  on: boolean;
  onTurn: () => void;
  children?: ReactNode;
}) => (
  <div className="row">
    <span className="row-main">
      <b>{name}</b>
      {text && <span className="soft is-short">{text}</span>}
    </span>
    {children}
    <Switch on={on} name={name} onTurn={onTurn} />
  </div>
);

/** Which agents have this tool, skill or server. */
export function UsedBy({ kind, name, team }: { kind: Kind; name: string; team: ReturnType<typeof useAgents> }) {
  return (
    <section className="part">
      <h2>Agents</h2>
      <Failed error={team.error} />
      <div className="rows">
        {team.agents?.map((a) => (
          <SwitchRow key={a.id} name={a.name} on={a[kind].includes(name)} onTurn={() => team.turn(a.id, kind, name)} />
        ))}
      </div>
    </section>
  );
}
/** The same on a card, as boxes to tick. */
export const AgentTicks = ({ kind, name, team }: { kind: Kind; name: string; team: ReturnType<typeof useAgents> }) => (
  <fieldset className="agent-ticks">
    <legend className="soft">Agents</legend>
    {team.agents?.map((a) => (
      <label key={a.id}>
        <input type="checkbox" checked={a[kind].includes(name)} onChange={() => team.turn(a.id, kind, name)} />
        {a.name}
      </label>
    ))}
  </fieldset>
);
export const usersOf = (agents: ReadonlyArray<Agent> | null, kind: Kind, name: string) =>
  agents
    ?.filter((a) => a[kind].includes(name))
    .map((a) => a.name)
    .join(', ') ?? '';

/** Asks once more in the same place. */
export function Sure({
  name,
  question,
  onYes,
  busy = false,
}: {
  name: string;
  question: string;
  onYes: () => void;
  busy?: boolean;
}) {
  const [asks, ask] = useState(false);
  if (!asks) {
    return (
      <button type="button" className="btn" onClick={() => ask(true)}>
        {name}
      </button>
    );
  }
  return (
    <div className="sure" role="group" aria-label={question}>
      <span className="soft">{question}</span>
      <button type="button" className="btn" disabled={busy} onClick={onYes}>
        {name}
      </button>
      <button type="button" className="btn" autoFocus disabled={busy} onClick={() => ask(false)}>
        Keep
      </button>
    </div>
  );
}
export const Tabs = <T extends string>({
  all,
  now,
  onOpen,
}: {
  all: ReadonlyArray<readonly [T, string]>;
  now: T;
  onOpen: (id: T) => void;
}) => (
  <div className="tabs is-page">
    {all.map(([id, name]) => (
      <button key={id} type="button" aria-pressed={id === now} onClick={() => onOpen(id)}>
        {name}
      </button>
    ))}
  </div>
);

export function Field({
  name,
  value,
  onChange,
  hint,
  example,
  area = false,
  code = false,
  ...rest
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  example?: string;
  area?: boolean;
  code?: boolean;
  type?: 'text' | 'password' | 'number' | 'url';
  min?: number;
  max?: number;
  step?: 'any';
  autoFocus?: boolean;
  readOnly?: boolean;
  required?: boolean;
}) {
  const id = useId(),
    shared = {
      ...rest,
      id,
      value,
      placeholder: example,
      spellCheck: !code,
      autoComplete: 'off',
      className: code ? 'is-code' : undefined,
      'aria-describedby': hint ? `${id}-hint` : undefined,
    };
  return (
    <div className="field">
      <label htmlFor={id}>{name}</label>
      {area ? (
        <textarea {...shared} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...shared} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
export function Choose<T extends string>({
  name,
  value,
  all,
  onChange,
}: {
  name: string;
  value: T;
  all: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{name}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          const found = all.find(([it]) => it === e.target.value);
          if (found) {
            onChange(found[0]);
          }
        }}
      >
        {all.map(([it, label]) => (
          <option key={it} value={it}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
/** There only while something is not saved. */
export const SaveBar = ({
  busy,
  onUndo,
  disabled = false,
}: {
  busy: boolean;
  onUndo: () => void;
  disabled?: boolean;
}) => (
  <div className="save">
    <span className="soft">Not saved</span>
    <button type="button" className="btn" disabled={busy} onClick={onUndo}>
      Undo
    </button>
    <button type="submit" className="btn is-main" disabled={busy || disabled}>
      {busy ? 'Saving' : 'Save'}
    </button>
  </div>
);

/** A new agent or skill starts with a name and what it is for. */
export function NewForm({
  what,
  example,
  onMake,
  onCancel,
}: {
  what: string;
  example: string;
  onMake: (name: string, description: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(''),
    [description, describe] = useState(''),
    { busy, error, act } = useAct();
  return (
    <form
      className="fields is-new"
      aria-label={`New ${what}`}
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => onMake(name.trim(), description.trim()));
      }}
    >
      <Field name="Name" value={name} onChange={setName} autoFocus />
      <Field name="What it is for" example={example} value={description} onChange={describe} />
      <div className="buttons">
        <button type="submit" className="btn is-main" disabled={busy || !name.trim() || !description.trim()}>
          {busy ? 'Creating' : 'Create'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <Failed error={error} />
    </form>
  );
}

/** `path`: of the agent or the skill. */
export function Versions({ path, onBack }: { path: string; onBack: () => void }) {
  const { data, error, reload } = useApi(`${path}/versions`, versionsShape),
    { busy, error: failed, act } = useAct();
  return (
    <section>
      <Failed error={failed ?? error} />
      {data?.length === 0 && <p className="soft">Nothing was changed yet.</p>}
      {!!data?.length && (
        <div className="folds">
          {data.map((v, n) => (
            <Fold
              key={v.id}
              name={
                <>
                  {v.what}
                  <span className="soft at">
                    Version {v.number}, {when(v.at)}
                  </span>
                </>
              }
            >
              <Change path={`${path}/versions/${v.id}`} />
              {n > 0 && (
                <button
                  type="button"
                  className="btn is-start"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await send(`${path}/versions/${v.id}`, {});
                      reload();
                      onBack();
                    })
                  }
                >
                  Go back to this version
                </button>
              )}
            </Fold>
          ))}
        </div>
      )}
    </section>
  );
}
function Change({ path }: { path: string }) {
  const { data, error } = useApi(path, patchShape);
  return (
    <>
      <Failed error={error} />
      {data && <Patch text={data.patch} />}
    </>
  );
}

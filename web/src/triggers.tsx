import { useState } from 'react';
import { toolsShape, triggersShape } from '../../server/shapes.ts';
import type { Trigger, TriggerEdit } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Failed, count } from './bits.tsx';
import { Choose, Field, Sure, Switch, useAct } from './edit.tsx';
import { when } from './history.tsx';
import { Link } from './main.tsx';

const EVENTS = [
  ['schedule', 'On a schedule'],
  ['project', 'You start a project'],
  ['dataset', 'A dataset is finished'],
  ['training', 'A training ends'],
  ['call', 'A tool is called'],
] as const;
const PLACES = [
  ['one', 'Always in the same project'],
  ['new', 'In a new project each time'],
] as const;
const TIMES = [
  ['15', 'Every 15 minutes'],
  ['30', 'Every 30 minutes'],
  ['60', 'Every hour'],
  ['360', 'Every 6 hours'],
  ['1440', 'Every day'],
  ['10080', 'Every week'],
] as const;
const every = (minutes: number) =>
  TIMES.find(([n]) => Number(n) === minutes)?.[1] ?? `Every ${count(minutes, 'minute')}`;
const nameOf = ({ on, minutes, tools }: Trigger) =>
  on === 'schedule'
    ? every(minutes)
    : on === 'call'
      ? `When ${tools.join(' or ')} is called`
      : `When ${(EVENTS.find(([id]) => id === on)?.[1] ?? on).replace(/^[AY]/, (c) => c.toLowerCase())}`;
const editOf = ({ on, minutes, tools, message, where, enabled }: Trigger): TriggerEdit => ({
  on,
  minutes,
  tools,
  message,
  where,
  enabled,
});
const FRESH: TriggerEdit = { on: 'schedule', minutes: 1440, tools: [], message: '', where: 'one', enabled: true };

export function Triggers({ agent }: { agent: string }) {
  const { data, error, reload } = useApi(`/team/${agent}/triggers`, triggersShape, 10_000),
    [open, show] = useState<string | null>(null),
    { busy, error: failed, act } = useAct();
  const save = async (path: string, edit: TriggerEdit, method: string) => {
    await send(path, edit, method);
    show(null);
    reload();
  };
  return (
    <section className="part">
      <p className="soft">A trigger starts this agent without you. What costs money still asks in the project.</p>
      <Failed error={failed ?? error} />
      {!!data?.length && (
        <div className="rows">
          {data.map((t) =>
            open === t.id ? (
              <Form
                key={t.id}
                first={editOf(t)}
                onCancel={() => show(null)}
                onSave={(edit) => save(`/triggers/${t.id}`, edit, 'PATCH')}
              >
                <Sure
                  name="Delete"
                  question="Delete this trigger?"
                  busy={busy}
                  onYes={() =>
                    void act(async () => {
                      await send(`/triggers/${t.id}`, undefined, 'DELETE');
                      show(null);
                      reload();
                    })
                  }
                />
              </Form>
            ) : (
              <div className="row" key={t.id}>
                <button type="button" className="row-main" onClick={() => show(t.id)}>
                  <b>{nameOf(t)}</b>
                  <span className="soft is-short">{t.message}</span>
                </button>
                <span className="row-end">
                  {t.last === null ? (
                    'Not run yet'
                  ) : t.chat === null ? (
                    when(t.last)
                  ) : (
                    <Link className="link" to={`/chats/${t.chat}`}>
                      {when(t.last)}
                    </Link>
                  )}
                </span>
                <Switch
                  on={t.enabled}
                  name={nameOf(t)}
                  disabled={busy}
                  onTurn={() =>
                    void act(() => save(`/triggers/${t.id}`, { ...editOf(t), enabled: !t.enabled }, 'PATCH'))
                  }
                />
              </div>
            ),
          )}
        </div>
      )}
      {open === 'new' ? (
        <Form
          first={FRESH}
          onCancel={() => show(null)}
          onSave={(edit) => save(`/team/${agent}/triggers`, edit, 'POST')}
        />
      ) : (
        <button type="button" className="btn is-start" onClick={() => show('new')}>
          New trigger
        </button>
      )}
    </section>
  );
}

function Form({
  first,
  onSave,
  onCancel,
  children,
}: {
  first: TriggerEdit;
  onSave: (edit: TriggerEdit) => Promise<void>;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  const [it, set] = useState(first),
    { busy, error, act } = useAct(),
    { data: tools } = useApi(it.on === 'call' ? '/tools' : null, toolsShape);
  const times = TIMES.some(([n]) => Number(n) === it.minutes)
    ? TIMES
    : [...TIMES, [String(it.minutes), every(it.minutes)] as const];
  const tick = (name: string) =>
    set({ ...it, tools: it.tools.includes(name) ? it.tools.filter((n) => n !== name) : [...it.tools, name] });
  return (
    <form
      className="card fields"
      aria-label="Trigger"
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => onSave(it));
      }}
    >
      <div className="pair-of">
        <Choose name="When" value={it.on} all={EVENTS} onChange={(on) => set({ ...it, on })} />
        {it.on === 'schedule' && (
          <Choose<string>
            name="How often"
            value={String(it.minutes)}
            all={times}
            onChange={(n) => set({ ...it, minutes: Number(n) })}
          />
        )}
      </div>
      {it.on === 'call' && (
        <fieldset className="ticks">
          <legend>Which tools</legend>
          {tools?.map((t) => (
            <label key={t.name}>
              <input type="checkbox" checked={it.tools.includes(t.name)} onChange={() => tick(t.name)} />
              {t.name}
            </label>
          ))}
        </fieldset>
      )}
      <Field
        name="What the agent is told"
        area
        example="Look at the newest dataset and list rows that look wrong"
        value={it.message}
        onChange={(message) => set({ ...it, message })}
      />
      <Choose name="Where it works" value={it.where} all={PLACES} onChange={(where) => set({ ...it, where })} />
      <div className="buttons">
        <button
          type="submit"
          className="btn is-main"
          disabled={busy || !it.message.trim() || (it.on === 'call' && !it.tools.length)}
        >
          {busy ? 'Saving' : 'Save'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <span className="far">{children}</span>
      </div>
      <Failed error={error} />
    </form>
  );
}

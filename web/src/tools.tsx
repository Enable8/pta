import { useState } from 'react';
import { toolsShape } from '../../server/shapes.ts';
import type { CustomTool, ToolRow } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Failed, count } from './bits.tsx';
import {
  Badge,
  Card,
  Choose,
  Field,
  Page,
  SaveBar,
  Sheet,
  Sure,
  Switch,
  Tabs,
  Title,
  UsedBy,
  useAct,
  useAgents,
  usedText,
  usersOf,
} from './edit.tsx';
import { Icon } from './icons.tsx';
import { go } from './main.tsx';
import { Params } from './params.tsx';

const KINDS = [
  ['command', 'Shell command'],
  ['script', 'Python script'],
  ['http', 'HTTP request'],
] as const;
const METHODS = (['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => [m, m] as const);
const TYPES = [
  ['string', 'Text'],
  ['number', 'Number'],
  ['boolean', 'Yes or no'],
] as const;
const FRESH: CustomTool = {
  name: '',
  description: '',
  kind: 'http',
  parameters: [],
  text: '',
  method: 'GET',
  url: '',
  header: 'Authorization',
  ask: true,
  seconds: 60,
};

const SIDES = [
  ['built-in', 'Built in'],
  ['own', 'Yours'],
] as const;
export function Tools({ name }: { name: string | undefined }) {
  const { data, error, reload } = useApi('/tools', toolsShape),
    team = useAgents(),
    tool = data?.find((t) => t.name === name),
    [making, make] = useState(false),
    [query, find] = useState(''),
    [side, turn] = useState<(typeof SIDES)[number][0]>('built-in');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean),
    users = (t: ToolRow) => team.agents?.filter((a) => a.tools.includes(t.name)) ?? [];
  const found =
      data?.filter((t) => {
        const all = `${t.name} ${t.description} ${usersOf(team.agents, 'tools', t.name)}`.toLowerCase();
        return words.every((w) => all.includes(w));
      }) ?? [],
    own = found.filter((t) => t.custom),
    built = found.filter((t) => !t.custom),
    shown = side === 'own' ? own : built;
  return (
    <Page>
      <Title name="Tools">
        <div className="buttons">
          <input
            type="search"
            className="seek"
            aria-label="Search tools"
            placeholder="Search name, description, agent"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
          <button type="button" className="btn is-main" onClick={() => make(true)}>
            New tool
          </button>
        </div>
      </Title>
      <Failed error={error ?? team.error} />
      <Tabs
        all={SIDES.map(([id, label]) => [id, `${label} ${id === 'own' ? own.length : built.length}`] as const)}
        now={side}
        onOpen={turn}
      />
      {data && !shown.length && <p className="soft">{words.length ? 'No tool matches here.' : 'None yet.'}</p>}
      <ul className="cards">
        {shown.map((t) => (
          <Card
            key={t.name}
            to={`/tools/${t.name}`}
            name={t.name}
            code
            text={t.description}
            marks={
              <>
                {t.custom && <Badge>{KINDS.find(([id]) => id === t.custom?.kind)?.[1]}</Badge>}
                <span className="far">
                  <Badge quiet>{count(t.calls, 'call')}</Badge>
                </span>
              </>
            }
          >
            <div className="badges">
              {users(t).map((a) => (
                <Badge key={a.id}>{a.name}</Badge>
              ))}
              {team.agents && !users(t).length && <span className="soft is-quiet">No agent uses it</span>}
            </div>
          </Card>
        ))}
      </ul>
      {making && (
        <Sheet name="New tool" onClose={() => make(false)}>
          <Title name="New tool" />
          <div className="is-new">
            <ToolForm
              first={FRESH}
              keyed={false}
              taken={data?.map((t) => t.name) ?? []}
              onSaved={(made) => {
                make(false);
                turn('own');
                reload();
                go(`/tools/${made}`);
              }}
              onCancel={() => make(false)}
            />
          </div>
        </Sheet>
      )}
      {name !== undefined && data && (
        <Sheet name="Tool" onClose={() => go('/tools')}>
          {tool ? (
            <One key={tool.name} tool={tool} team={team} reload={reload} />
          ) : (
            <p className="soft">There is no such tool.</p>
          )}
        </Sheet>
      )}
    </Page>
  );
}

function One({ tool, team, reload }: { tool: ToolRow; team: ReturnType<typeof useAgents>; reload: () => void }) {
  const { busy, error, act } = useAct();
  return (
    <>
      <Title name={tool.name} text={usedText(tool.calls, tool.last)}>
        {tool.custom && (
          <Sure
            name="Delete"
            question="Delete this tool?"
            busy={busy}
            onYes={() =>
              void act(async () => {
                await send(`/tools/${tool.name}`, undefined, 'DELETE');
                go('/tools');
                reload();
              })
            }
          />
        )}
      </Title>
      <Failed error={error} />
      {tool.custom ? (
        <ToolForm
          key={JSON.stringify([tool.custom, tool.keyed])}
          first={tool.custom}
          keyed={tool.keyed}
          onSaved={reload}
        />
      ) : (
        <>
          <p>{tool.description}</p>
          <section className="part">
            <h2>Parameters</h2>
            <Params schema={tool.schema} />
          </section>
        </>
      )}
      <UsedBy kind="tools" name={tool.name} team={team} />
    </>
  );
}

/** `taken`: only for a new tool, which still gets its name. The key only goes in: nobody can read it here again. */
function ToolForm({
  first,
  keyed,
  taken,
  onSaved,
  onCancel,
}: {
  first: CustomTool;
  keyed: boolean;
  taken?: ReadonlyArray<string>;
  onSaved: (name: string) => void;
  onCancel?: () => void;
}) {
  const [it, put] = useState(first),
    [key, type] = useState<string | null>(null),
    { busy, error, act } = useAct(),
    set = (edit: Partial<CustomTool>) => put({ ...it, ...edit });
  const http = it.kind === 'http',
    body = http && it.method !== 'GET' && it.method !== 'DELETE',
    used = taken?.includes(it.name) === true;
  const right =
    /^[a-z][a-z0-9_]{0,40}$/.test(it.name) &&
    !used &&
    it.description.trim() !== '' &&
    (http ? !!it.url?.trim() : it.text.trim() !== '') &&
    it.parameters.every((p) => /^[a-z][a-z0-9_]*$/.test(p.name)) &&
    new Set(it.parameters.map((p) => p.name)).size === it.parameters.length &&
    it.seconds >= 1;
  const change = (at: number, edit: Partial<CustomTool['parameters'][number]>) =>
    set({ parameters: it.parameters.map((p, n) => (n === at ? { ...p, ...edit } : p)) });
  const save = () =>
    act(async () => {
      await send(`/tools/${it.name}`, { tool: it, ...(key === null ? null : { key: key.trim() }) });
      onSaved(it.name);
    });
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="pair-of">
        {taken && (
          <Field
            name="Name"
            code
            autoFocus
            example="look_up_order"
            hint={used ? 'There is a tool with this name.' : 'Small letters, digits and _'}
            value={it.name}
            onChange={(name) => set({ name })}
          />
        )}
        <Choose name="What it does" value={it.kind} all={KINDS} onChange={(kind) => set({ kind })} />
      </div>
      <Field
        name="Description"
        hint="Agents read this to decide when to use it."
        value={it.description}
        onChange={(description) => set({ description })}
      />
      <fieldset className="params">
        <legend>Parameters</legend>
        {it.parameters.map((p, n) => (
          <div className="param" key={n}>
            <input
              className="is-code"
              aria-label={`Name of parameter ${n + 1}`}
              placeholder="name"
              spellCheck={false}
              autoFocus={!p.name}
              value={p.name}
              onChange={(e) => change(n, { name: e.target.value })}
            />
            <input
              aria-label={`What parameter ${n + 1} is`}
              placeholder="What it is"
              value={p.description}
              onChange={(e) => change(n, { description: e.target.value })}
            />
            <select
              aria-label={`Type of parameter ${n + 1}`}
              value={p.type}
              onChange={(e) => change(n, { type: TYPES.find(([id]) => id === e.target.value)?.[0] })}
            >
              {TYPES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <label>
              <input type="checkbox" checked={p.required} onChange={(e) => change(n, { required: e.target.checked })} />
              Required
            </label>
            <button
              type="button"
              className="tool"
              aria-label={`Remove parameter ${n + 1}`}
              onClick={() => set({ parameters: it.parameters.filter((_, m) => m !== n) })}
            >
              <Icon name="cross" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn is-start"
          onClick={() =>
            set({ parameters: [...it.parameters, { name: '', description: '', type: 'string', required: true }] })
          }
        >
          Add parameter
        </button>
      </fieldset>
      {http && (
        <div className="pair-of is-url">
          <Choose name="Method" value={it.method ?? 'GET'} all={METHODS} onChange={(method) => set({ method })} />
          <Field
            name="Address"
            code
            example="https://api.example.com/orders/{order}"
            hint="{name} stands for a parameter."
            value={it.url ?? ''}
            onChange={(url) => set({ url })}
          />
        </div>
      )}
      {body && (
        <Field
          name="Body"
          area
          code
          example={'{"order": "{order}"}'}
          value={it.text}
          onChange={(text) => set({ text })}
        />
      )}
      {http && (
        <div className="pair-of">
          <Field
            name="Key, if it needs one"
            type="password"
            example={keyed && key === null ? 'Saved. Type to replace it' : ''}
            hint={
              keyed &&
              (key === '' ? (
                'The saved key will be removed.'
              ) : (
                <button type="button" className="link" onClick={() => type(key === null ? '' : null)}>
                  {key === null ? 'Remove the key' : 'Keep the saved key'}
                </button>
              ))
            }
            value={key ?? ''}
            onChange={(text) => type(text || (keyed ? null : ''))}
          />
          <Field
            name="Header for the key"
            code
            value={it.header ?? 'Authorization'}
            onChange={(header) => set({ header })}
          />
        </div>
      )}
      {!http && (
        <Field
          name={it.kind === 'command' ? 'Command' : 'Script'}
          area
          code
          example={
            it.kind === 'command'
              ? 'curl -s https://example.com/{page} | head -50'
              : 'import json, sys\ngiven = json.loads(sys.argv[1])\nprint(given["page"])'
          }
          hint={
            it.kind === 'command'
              ? '{name} stands for a parameter. It runs in the agent’s sandbox at Daytona, not on this computer.'
              : 'Parameters come as JSON in sys.argv[1]. It runs in the agent’s sandbox at Daytona, not on this computer.'
          }
          value={it.text}
          onChange={(text) => set({ text })}
        />
      )}
      <Field
        name="Stop after, in seconds"
        type="number"
        min={1}
        max={120}
        value={it.seconds ? String(it.seconds) : ''}
        onChange={(n) => set({ seconds: Math.trunc(Number(n)) })}
      />
      <div className="turn">
        <span>Ask me before each call</span>
        <Switch on={it.ask} name="Ask me before each call" onTurn={() => set({ ask: !it.ask })} />
      </div>
      <Failed error={error} />
      {onCancel ? (
        <div className="buttons">
          <button type="submit" className="btn is-main" disabled={busy || !right}>
            {busy ? 'Creating' : 'Create'}
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : (
        (key !== null || JSON.stringify(it) !== JSON.stringify(first)) && (
          <SaveBar
            busy={busy}
            disabled={!right}
            onUndo={() => {
              put(first);
              type(null);
            }}
          />
        )
      )}
    </form>
  );
}

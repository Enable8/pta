import { useState } from 'react';
import { agentShape, choicesShape, mcpShape, skillsShape, toolsShape } from '../../server/shapes.ts';
import type { Agent, AgentEdit } from '../../server/shapes.ts';
import { api, send, useApi } from './api.ts';
import { Failed, count } from './bits.tsx';
import { ChooseModel } from './choose-model.tsx';
import {
  Badge,
  Card,
  Field,
  NewForm,
  Page,
  SaveBar,
  Sheet,
  Sure,
  SwitchRow,
  Tabs,
  Title,
  Versions,
  useAct,
  useAgents,
} from './edit.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';
import { Triggers } from './triggers.tsx';

type Team = ReturnType<typeof useAgents>;
const TABS = [
  ['prompt', 'Prompt'],
  ['tools', 'Tools'],
  ['skills', 'Skills'],
  ['mcp', 'Connectors'],
  ['messages', 'Messages'],
  ['triggers', 'Triggers'],
  ['history', 'History'],
] as const;

const ORIGINS = { 'built-in': 'Built-in', changed: 'Changed', own: 'Custom' } as const;
export function Agents({ id, tab }: { id: string | undefined; tab: string | undefined }) {
  const team = useAgents(),
    { agents, error } = team,
    agent = agents?.find((a) => a.id === id),
    [making, make] = useState(false);
  return (
    <Page>
      <Title name="Agents">
        <button type="button" className="btn is-main" onClick={() => make(true)}>
          New agent
        </button>
      </Title>
      <Failed error={error} />
      <ul className="cards">
        {agents?.map((a) => (
          <Card
            key={a.id}
            to={`/agents/${a.id}`}
            name={a.name}
            icon={<Icon name="agent" />}
            text={a.description}
            marks={<Badge quiet={a.origin === 'built-in'}>{ORIGINS[a.origin]}</Badge>}
          >
            <div className="badges">
              <Badge>{count(a.tools.length, 'tool')}</Badge>
              <Badge>{count(a.skills.length, 'skill')}</Badge>
              <Badge>{a.mcp.length} MCP</Badge>
            </div>
          </Card>
        ))}
      </ul>
      {making && (
        <Sheet name="New agent" onClose={() => make(false)}>
          <NewForm
            what="agent"
            example="Checks new rows for mistakes"
            onCancel={() => make(false)}
            onMake={async (name, description) => {
              const made = await api('/team', agentShape, { name, description });
              make(false);
              team.again(made.id);
              go(`/agents/${made.id}`);
            }}
          />
        </Sheet>
      )}
      {id !== undefined && agents && (
        <Sheet name="Agent" onClose={() => go('/agents')}>
          {agent ? (
            <One key={agent.id} agent={agent} tab={TABS.find(([it]) => it === tab)?.[0] ?? 'prompt'} team={team} />
          ) : (
            <p className="soft">There is no such agent.</p>
          )}
        </Sheet>
      )}
    </Page>
  );
}

function One({ agent, tab, team }: { agent: Agent; tab: (typeof TABS)[number][0]; team: Team }) {
  // Kept here, so that a look at another tab does not lose what was typed.
  const [draft, set] = useState<AgentEdit>({}),
    { busy, error, act } = useAct(),
    own = agent.origin === 'own';
  const open = (it: string) => go(`/agents/${agent.id}${it === 'prompt' ? '' : `/${it}`}`);
  const remove = () =>
    act(async () => {
      await send(`/team/${agent.id}`, undefined, 'DELETE');
      set({});
      team.again(agent.id);
      if (own) {
        go('/agents');
      }
    });
  return (
    <>
      <Title name={agent.name} text={agent.description}>
        {agent.origin !== 'built-in' && (
          <Sure
            key={agent.origin}
            name={own ? 'Delete' : 'Reset'}
            question={own ? 'Delete this agent?' : 'Go back to the built-in agent?'}
            busy={busy}
            onYes={() => void remove()}
          />
        )}
      </Title>
      <Tabs all={TABS} now={tab} onOpen={open} />
      <Failed error={error ?? team.error} />
      {tab === 'prompt' ? (
        <Texts agent={agent} draft={draft} set={set} team={team} />
      ) : tab === 'tools' ? (
        <ToolSwitches agent={agent} team={team} />
      ) : tab === 'skills' ? (
        <SkillSwitches agent={agent} team={team} />
      ) : tab === 'mcp' ? (
        <ServerSwitches agent={agent} team={team} />
      ) : tab === 'messages' ? (
        <MessageSwitches agent={agent} team={team} />
      ) : tab === 'triggers' ? (
        <Triggers agent={agent.id} />
      ) : (
        <Versions
          path={`/team/${agent.id}`}
          onBack={() => {
            set({});
            team.again(agent.id);
          }}
        />
      )}
    </>
  );
}

function Texts({
  agent,
  draft,
  set,
  team,
}: {
  agent: Agent;
  draft: AgentEdit;
  set: (draft: AgentEdit) => void;
  team: Team;
}) {
  const { data: models } = useApi('/models-for-agents', choicesShape),
    [busy, wait] = useState(false);
  const now = { ...agent, ...draft },
    type = (edit: AgentEdit) => set({ ...draft, ...edit });
  const changed =
    now.name !== agent.name ||
    now.description !== agent.description ||
    now.model !== agent.model ||
    now.effort !== agent.effort ||
    now.prompt !== agent.prompt ||
    now.turns !== agent.turns;
  const known = models ?? [],
    choices = known.some((m) => m.id === now.model)
      ? known
      : [{ id: now.model, name: now.model.split('/').at(-1) ?? now.model, efforts: [] }, ...known];
  const save = async () => {
    wait(true);
    if (await team.change(agent.id, () => draft)) {
      set({});
    }
    wait(false);
  };
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field name="Prompt" area code value={now.prompt} onChange={(prompt) => type({ prompt })} />
      <div className="pair-of">
        <Field name="Name" value={now.name} onChange={(name) => type({ name })} />
        <div className="field">
          <label htmlFor="agent-model">Model</label>
          <ChooseModel
            id="agent-model"
            all={choices}
            value={{ model: now.model, effort: now.effort ?? undefined }}
            onChange={({ model, effort }) => type({ model, effort: effort ?? null })}
          />
        </div>
      </div>
      <Field
        name="What it is for"
        hint="The lead reads this to decide whom to ask."
        value={now.description}
        onChange={(description) => type({ description })}
      />
      <Field
        name="Most rounds of tools in one run"
        type="number"
        min={1}
        max={500}
        value={now.turns ? String(now.turns) : ''}
        onChange={(text) => type({ turns: Math.trunc(Number(text)) })}
      />
      {(changed || busy) && (
        <SaveBar
          busy={busy}
          disabled={!now.name.trim() || !now.description.trim() || !now.prompt.trim() || now.turns < 1}
          onUndo={() => set({})}
        />
      )}
    </form>
  );
}

function ToolSwitches({ agent, team }: { agent: Agent; team: Team }) {
  const { data, error } = useApi('/tools', toolsShape),
    own = data?.filter((t) => t.custom) ?? [];
  const list = (tools: typeof own) => (
    <div className="rows">
      {tools.map((t) => (
        <SwitchRow
          key={t.name}
          name={t.name}
          text={t.description}
          on={agent.tools.includes(t.name)}
          onTurn={() => team.turn(agent.id, 'tools', t.name)}
        />
      ))}
    </div>
  );
  return (
    <>
      <Failed error={error} />
      {data && (
        <>
          <section className="part">
            <h2>Yours</h2>
            {own.length ? (
              list(own)
            ) : (
              <p className="soft">
                None yet.{' '}
                <Link className="link" to="/tools">
                  Make one under Tools
                </Link>
              </p>
            )}
          </section>
          <section className="part">
            <h2>Built in</h2>
            {list(data.filter((t) => !t.custom))}
          </section>
        </>
      )}
    </>
  );
}
function SkillSwitches({ agent, team }: { agent: Agent; team: Team }) {
  const { data, error } = useApi('/skills', skillsShape);
  return (
    <>
      <Failed error={error} />
      <div className="rows">
        {data?.skills.map((s) => (
          <SwitchRow
            key={s.id}
            name={s.name}
            text={s.description}
            on={agent.skills.includes(s.id)}
            onTurn={() => team.turn(agent.id, 'skills', s.id)}
          />
        ))}
      </div>
    </>
  );
}
function MessageSwitches({ agent, team }: { agent: Agent; team: Team }) {
  return (
    <>
      <p className="soft">
        {agent.id === 'lead'
          ? 'Whom it can write to by itself. It can always answer.'
          : 'Whom it can write to. It waits for the answer.'}
      </p>
      <div className="rows">
        {team.agents
          ?.filter((a) => a.id !== agent.id)
          .map((a) => (
            <SwitchRow
              key={a.id}
              name={a.name}
              text={a.description}
              on={agent.messages.includes(a.id)}
              onTurn={() => team.turn(agent.id, 'messages', a.id)}
            />
          ))}
      </div>
    </>
  );
}
function ServerSwitches({ agent, team }: { agent: Agent; team: Team }) {
  const { data, error } = useApi('/mcp', mcpShape);
  return (
    <>
      <Failed error={error} />
      {data?.length === 0 && (
        <p className="soft">
          No connectors yet.{' '}
          <Link className="link" to="/connectors">
            Add one under Connectors
          </Link>
        </p>
      )}
      <div className="rows">
        {data?.map((s) => (
          <SwitchRow
            key={s.id}
            name={s.name}
            text={`${count(s.tools.length, 'tool')}${s.ask ? ', asks you before each call' : ''}`}
            on={agent.mcp.includes(s.id)}
            onTurn={() => team.turn(agent.id, 'mcp', s.id)}
          />
        ))}
      </div>
    </>
  );
}

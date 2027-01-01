import { useState } from 'react';
import { skillShape, skillsShape } from '../../server/shapes.ts';
import type { Skill, SkillEdit } from '../../server/shapes.ts';
import { api, send, useApi } from './api.ts';
import { Back, Copy, Failed, Fold, Text, count } from './bits.tsx';
import {
  Badge,
  Field,
  NewForm,
  SaveBar,
  Sheet,
  Sure,
  Tabs,
  Title,
  UsedBy,
  Versions,
  useAct,
  useAgents,
  usedText,
} from './edit.tsx';
import { when } from './history.tsx';
import { Icon } from './icons.tsx';
import { Link, go } from './main.tsx';

const TABS = [
  ['text', 'Text'],
  ['agents', 'Agents'],
  ['history', 'History'],
] as const;

type Known = Pick<Skill, 'id' | 'calls' | 'last'>;
/** The library: its skills on the left, and on the right one of them, or how all are used. */
export function Skills({ id, tab, file }: { id: string | undefined; tab: string | undefined; file: string }) {
  const { data, error, reload } = useApi('/skills', skillsShape),
    team = useAgents(),
    skill = data?.skills.find((s) => s.id === id),
    opened = skill?.files.find((f) => f.path === file),
    [making, make] = useState(false);
  return (
    <div className="library">
      <nav className="library-list" aria-label="Skills">
        <h1>
          <Link to="/skills">Skills</Link>
        </h1>
        <button type="button" className="btn" onClick={() => make(true)}>
          New skill
        </button>
        {data?.skills.map((s) => (
          <Link key={s.id} to={`/skills/${s.id}`} className="entry" current={s.id === id}>
            <Icon name="sheet" />
            <span>{s.name}</span>
            {s.calls > 0 && <Badge quiet>{s.calls}</Badge>}
          </Link>
        ))}
      </nav>
      <div className="plain" key={`${id}/${opened?.path}`}>
        <div className="plain-in">
          <Failed error={error ?? team.error} />
          {data &&
            (id === undefined ? (
              <Overview skills={data.skills} missed={data.missed} />
            ) : skill && opened ? (
              <>
                <Back to={skill.name} onClick={() => go(`/skills/${skill.id}`)} />
                <article className="card skill">
                  <Text>{opened.body}</Text>
                </article>
              </>
            ) : skill ? (
              <One skill={skill} tab={TABS.find(([it]) => it === tab)?.[0] ?? 'text'} team={team} reload={reload} />
            ) : (
              <p className="soft">There is no such skill.</p>
            ))}
        </div>
      </div>
      {making && (
        <Sheet name="New skill" onClose={() => make(false)}>
          <NewForm
            what="skill"
            example="How we label complaints. Read it before labelling."
            onCancel={() => make(false)}
            onMake={async (name, description) => {
              const made = await api('/skills', skillShape, { name, description });
              make(false);
              reload();
              go(`/skills/${made.id}`);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
function Overview({ skills, missed }: { skills: ReadonlyArray<Skill>; missed: ReadonlyArray<Known> }) {
  const used = skills.filter((s) => s.calls > 0),
    unused = skills.filter((s) => !s.calls),
    most = used.toSorted((a, b) => b.calls - a.calls).slice(0, 8),
    top = most[0]?.calls ?? 1;
  const facts = [
    [skills.length, 'Skills'],
    [used.reduce((sum, s) => sum + s.calls, 0), 'Times read'],
    [unused.length, 'Not used yet'],
    [missed.length, 'Asked for, but not there'],
  ] as const;
  return (
    <>
      <Title name="Overview" />
      <dl className="stats">
        {facts.map(([n, name]) => (
          <div key={name}>
            <dd>{n}</dd>
            <dt>{name}</dt>
          </div>
        ))}
      </dl>
      {most.length > 0 && (
        <section className="part">
          <h2>Read most</h2>
          <ul className="ranks">
            {most.map((s) => (
              <li key={s.id}>
                <Link to={`/skills/${s.id}`}>{s.name}</Link>
                <i>
                  <i style={{ width: `${(s.calls / top) * 100}%` }} />
                </i>
                <span className="soft">
                  {count(s.calls, 'time')}, last {when(s.last ?? '')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {unused.length > 0 && (
        <section className="part">
          <h2>Not used yet</h2>
          <div className="badges">
            {unused.map((s) => (
              <Link key={s.id} className="badge" to={`/skills/${s.id}`}>
                {s.name}
              </Link>
            ))}
          </div>
        </section>
      )}
      {missed.length > 0 && (
        <section className="part">
          <h2>Asked for, but not there</h2>
          <div className="rows">
            {missed.map((s) => (
              <div className="row" key={s.id}>
                <span className="row-main">{s.id}</span>
                <span className="row-end">{usedText(s.calls, s.last)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** The skill as a page to read. Its source and the fields to edit it take the same place. */
function One({
  skill,
  tab,
  team,
  reload,
}: {
  skill: Skill;
  tab: (typeof TABS)[number][0];
  team: ReturnType<typeof useAgents>;
  reload: () => void;
}) {
  const [draft, set] = useState<SkillEdit>({}),
    { busy, error, act } = useAct(),
    now = { ...skill, ...draft },
    path = `/skills/${skill.id}`;
  const [view, see] = useState<'read' | 'source' | 'edit'>('read'),
    source = `---\nname: ${now.name}\ndescription: ${now.description}\n---\n${now.body}`;
  const changed = now.name !== skill.name || now.description !== skill.description || now.body !== skill.body,
    fresh = () => {
      set({});
      reload();
    };
  return (
    <>
      <Title name={skill.name} text={usedText(skill.calls, skill.last)}>
        <div className="buttons">
          {skill.origin === 'changed' && (
            <Sure
              name="Reset"
              question="Go back to the built-in skill?"
              busy={busy}
              onYes={() =>
                void act(async () => {
                  await send(`${path}/reset`, {});
                  fresh();
                })
              }
            />
          )}
          <Sure
            name="Delete"
            question="Delete this skill?"
            busy={busy}
            onYes={() =>
              void act(async () => {
                await send(path, undefined, 'DELETE');
                go('/skills');
                reload();
              })
            }
          />
        </div>
      </Title>
      <Tabs all={TABS} now={tab} onOpen={(it) => go(it === 'text' ? path : `${path}/${it}`)} />
      <Failed error={error} />
      {tab === 'agents' ? (
        <UsedBy kind="skills" name={skill.id} team={team} />
      ) : tab === 'history' ? (
        <Versions path={path} onBack={fresh} />
      ) : (
        <form
          className="fields"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await api(path, skillShape, draft, 'PATCH');
              fresh();
              see('read');
            });
          }}
        >
          <div className="card skill">
            <div className="skill-tools">
              <Copy text={source} />
              <button
                type="button"
                className="tool"
                aria-label="Source"
                title="Source"
                aria-pressed={view === 'source'}
                onClick={() => see(view === 'source' ? 'read' : 'source')}
              >
                <Icon name="code" />
              </button>
              <button
                type="button"
                className="tool"
                aria-label="Edit"
                title="Edit"
                aria-pressed={view === 'edit'}
                onClick={() => see(view === 'edit' ? 'read' : 'edit')}
              >
                <Icon name="pen" />
              </button>
            </div>
            {view === 'source' ? (
              <ol className="source">
                {source.split('\n').map((line, n) => (
                  <li key={n}>{line}</li>
                ))}
              </ol>
            ) : view === 'edit' ? (
              <>
                <Field name="Name" value={now.name} onChange={(name) => set({ ...draft, name })} />
                <Field
                  name="When to read it"
                  hint="Agents see only this until they open the skill."
                  value={now.description}
                  onChange={(description) => set({ ...draft, description })}
                />
                <Field name="Text" area code value={now.body} onChange={(body) => set({ ...draft, body })} />
              </>
            ) : (
              <>
                <Fold name="Frontmatter">
                  <dl className="front">
                    <dt>name</dt>
                    <dd>{now.name}</dd>
                    <dt>description</dt>
                    <dd>{now.description}</dd>
                  </dl>
                </Fold>
                <Text
                  components={{
                    a: ({ href, children }) =>
                      skill.files.some((f) => f.path === href) ? (
                        <Link to={`${path}/${href}`}>{children}</Link>
                      ) : (
                        <a href={href}>{children}</a>
                      ),
                  }}
                >
                  {now.body}
                </Text>
              </>
            )}
          </div>
          {changed && (
            <SaveBar
              busy={busy}
              disabled={!now.name.trim() || !now.description.trim() || !now.body.trim()}
              onUndo={() => set({})}
            />
          )}
        </form>
      )}
    </>
  );
}

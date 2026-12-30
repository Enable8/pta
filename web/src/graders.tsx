import { useState } from 'react';
import { gradersShape } from '../../server/shapes.ts';
import type { Grader, Question } from '../../server/shapes.ts';
import { send, useApi } from './api.ts';
import { Failed, count } from './bits.tsx';
import { Badge, Card, Choose, Field, Page, SaveBar, Sheet, Sure, Title, useAct } from './edit.tsx';
import { go } from './main.tsx';

const TYPES = [['noul', 'Yes or no'], ['score', 'Score'], ['choice', 'Choice']] as const;
type Models = ReadonlyArray<{ id: string; name: string }>;
const maker = (name: string) => name.replace(/^[^:]+: /, '');

const fresh = (model: string): Grader => ({ name: '', description: '', model, prompt: 'The task:\n{prompt}\n\nThe answer:\n{generated}', questions: { good: { type: 'noul', instructions: '' } } });
export function Graders({ name }: { name: string | undefined }) {
  const { data, error, reload } = useApi('/graders', gradersShape, 4000), [making, make] = useState(false), it = data?.graders.find((g) => g.name === name);
  return (
    <Page><Title name="Graders" text="How good is a free text? A decision model reads it and answers questions."><button type="button" className="btn is-main" disabled={!data?.models.length} onClick={() => make(true)}>New grader</button></Title><Failed error={error} />
      {data?.graders.length === 0 && <p className="soft">None yet. Make one here, or ask for one in a chat.</p>}
      <ul className="cards">{data?.graders.map((g) => <Card key={g.name} to={`/graders/${g.name}`} name={g.name} text={g.description} marks={<Badge>{maker(data.models.find((m) => m.id === g.model)?.name ?? g.model)}</Badge>}><div className="badges">{Object.keys(g.questions).map((q) => <Badge key={q} quiet>{q}</Badge>)}</div></Card>)}</ul>
      {making && data && <Sheet name="New grader" onClose={() => make(false)}><Title name="New grader" /><div className="is-new"><GraderForm first={fresh(data.models[0]?.id ?? '')} models={data.models} taken={data.graders.map((g) => g.name)} onSaved={(made) => { make(false); reload(); go(`/graders/${made}`); }} onCancel={() => make(false)} /></div></Sheet>}
      {name !== undefined && data && <Sheet name="Grader" onClose={() => go('/graders')}>{it ? <One key={it.name} it={it} models={data.models} reload={reload} /> : <p className="soft">There is no such grader.</p>}</Sheet>}
    </Page>
  );
}
function One({ it, models, reload }: { it: Grader; models: Models; reload: () => void }) {
  const { busy, error, act } = useAct();
  return <>
    <Title name={it.name} text={count(Object.keys(it.questions).length, 'question')}><Sure name="Delete" question="Delete this grader? Scores stay." busy={busy} onYes={() => void act(async () => { await send(`/graders/${it.name}`, undefined, 'DELETE'); go('/graders'); reload(); })} /></Title><Failed error={error} />
    <GraderForm key={JSON.stringify(it)} first={it} models={models} onSaved={reload} />
  </>;
}

/** A question while it is typed: its levels or options are lines of text. */
interface Draft { name: string; type: Question['type']; instructions: string; lines: string; right: string; noul?: { true: string; false: string } | undefined }
const draftOf = ([name, q]: [string, Question]): Draft => ({ name, type: q.type, instructions: q.instructions, right: q.type === 'choice' ? q.right : '', lines: q.type === 'score' ? q.criteria.join('\n') : q.type === 'choice' ? Object.entries(q.criteria).map(([option, means]) => (option === means ? option : `${option}: ${means}`)).join('\n') : '', ...(q.type === 'noul' && q.criteria ? { noul: q.criteria } : null) });
const linesIn = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);
const optionsIn = (text: string) => linesIn(text).map((l): [string, string] => { const at = l.indexOf(':'); return at > 0 ? [l.slice(0, at).trim(), l.slice(at + 1).trim()] : [l, l]; });
const questionOf = ({ type, instructions, lines, right, noul }: Draft): Question => (type === 'noul' ? { type, instructions, ...(noul ? { criteria: noul } : null) } : type === 'score' ? { type, instructions, criteria: linesIn(lines) } : { type, instructions, criteria: Object.fromEntries(optionsIn(lines)), right: right || (optionsIn(lines)[0]?.[0] ?? '') });

/** `taken`: only for a new grader, which still gets its name. */
function GraderForm({ first, models, taken, onSaved, onCancel }: { first: Grader; models: Models; taken?: ReadonlyArray<string>; onSaved: (name: string) => void; onCancel?: () => void }) {
  const start = () => Object.entries(first.questions).map(draftOf), [it, put] = useState(first), [asks, ask] = useState(start), { busy, error, act } = useAct();
  const set = (edit: Partial<Grader>) => put({ ...it, ...edit }), change = (at: number, edit: Partial<Draft>) => ask(asks.map((q, n) => (n === at ? { ...q, ...edit } : q)));
  const used = taken?.includes(it.name) === true, names = asks.map((q) => q.name.trim()), made: Grader = { ...it, questions: Object.fromEntries(asks.map((q) => [q.name.trim(), questionOf(q)])) };
  const right = /^[a-z0-9][a-z0-9-]{0,63}$/.test(it.name) && !used && it.prompt.includes('{generated}') && asks.length > 0 && new Set(names).size === names.length && asks.every((q) => q.name.trim() && q.instructions.trim() && (q.type === 'noul' || linesIn(q.lines).length > 1));
  return (
    <form className="fields" onSubmit={(e) => { e.preventDefault(); void act(async () => { await send(`/graders/${made.name}`, made); onSaved(made.name); }); }}>
      <div className="pair-of">{taken && <Field name="Name" autoFocus example="sounds-like-me" hint={used ? 'There is a grader with this name.' : 'Small letters, digits and hyphens'} value={it.name} onChange={(name) => set({ name })} />}<Choose name="Decision model" value={it.model} all={[...(models.some((m) => m.id === it.model) ? [] : [[it.model, it.model] as const]), ...models.map((m) => [m.id, maker(m.name)] as const)]} onChange={(model) => set({ model })} /></div>
      <Field name="What it is for" value={it.description} onChange={(description) => set({ description })} />
      <Field name="Prompt" area hint="{generated} is the text to grade, {prompt} the task it was written for." value={it.prompt} onChange={(prompt) => set({ prompt })} />
      {asks.map((q, n) => <fieldset className="card ask" key={n} aria-label={`Question ${n + 1}`}>
        <div className="pair-of"><Field name={`Question ${n + 1}`} example="same_writer" value={q.name} onChange={(name) => change(n, { name })} /><Choose name="Answer" value={q.type} all={TYPES} onChange={(type) => change(n, { type })} /></div>
        <Field name="What to ask" hint={q.type === 'noul' ? 'Yes has to be the good answer.' : undefined} value={q.instructions} onChange={(instructions) => change(n, { instructions })} />
        {q.type !== 'noul' && <Field name={q.type === 'score' ? 'Levels' : 'Options'} area hint={q.type === 'score' ? 'One on each line, from the worst to the best.' : 'One on each line, such as “english: Written in English”.'} value={q.lines} onChange={(lines) => change(n, { lines })} />}
        {q.type === 'choice' && optionsIn(q.lines).length > 0 && <Choose name="Good answer" value={optionsIn(q.lines).some(([o]) => o === q.right) ? q.right : optionsIn(q.lines)[0][0]} all={optionsIn(q.lines).map(([o]) => [o, o] as const)} onChange={(good) => change(n, { right: good })} />}
        {asks.length > 1 && <button type="button" className="btn is-start" onClick={() => ask(asks.filter((_, m) => m !== n))}>Remove</button>}</fieldset>)}
      {asks.length < 10 && <button type="button" className="btn is-start" onClick={() => ask([...asks, { name: '', type: 'noul', instructions: '', lines: '', right: '' }])}>Add question</button>}<Failed error={error} />
      {onCancel ? <div className="buttons"><button type="submit" className="btn is-main" disabled={busy || !right}>{busy ? 'Creating' : 'Create'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
        : JSON.stringify(made) !== JSON.stringify(first) && <SaveBar busy={busy} disabled={!right} onUndo={() => { put(first); ask(start()); }} />}
    </form>
  );
}

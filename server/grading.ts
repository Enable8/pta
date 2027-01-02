import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { arr, compile, num, obj, str } from '@earendil-works/pi-schema';
import { readJson, readJsonl, toJsonl, writeJson } from './files.ts';
import { codeIn, deciderHere, gradeAll, gradedOf, graderOf, isCode, mayGrade, together } from './graders.ts';
import type { Grade, RunCode, Written } from './graders.ts';
import { modelOf, several } from './models.ts';
import { awayAt, deleteSandbox, isOpen, openSandbox } from './sandbox.ts';
import type { Sandbox } from './sandbox.ts';
import { about, mostToGrade } from './scores.ts';
import { grader, messageOf, open } from './shapes.ts';
import type { Asking, Grader, Row, Settings } from './shapes.ts';
import { file, getRun, listRuns, trainsHere } from './training.ts';
import type { Where } from './training.ts';

/**
 * The graders of a rejection sampling. The training is a process of its own without the logins of the person, so it writes what the model answered
 * to answers.json and waits, and this server adds one line to grades.jsonl for each. Both are files, so a restart of the server loses nothing.
 */
const graders = compile(arr(grader)),
  answers = compile(arr(obj({ row: num(), said: str() }))),
  examples = compile(obj({ messages: arr(obj({ role: str(), content: str() }, open)) }, open)),
  rows = compile(obj({ id: str(), sources: arr(str()) }, open));
const AT_ONCE = 48;
const onMac = (it: Grader): boolean => !isCode(it) && deciderHere(it.model) !== undefined;
/** The graders as they are now. The run keeps them, so that it is graded as the person was told. */
export function gradersFor({ graders: names, threshold }: Settings, where: Where): Array<Grader> {
  if (!names) {
    return [];
  }
  if (!names.length || threshold === undefined || !(threshold > 0 && threshold <= 1)) {
    throw new Error('Name at least one grader, and a threshold above 0 and at most 1.');
  }
  const all = [...new Set(names)].map(graderOf),
    here = all.find(onMac);
  if (where === 'mac' && here) {
    throw new Error(
      `The grader ${here.name} asks a model on this Mac, and there is no room for it beside the one that is trained. Take another grader, or train at a provider.`,
    );
  }
  mayGrade(all);
  return all;
}
export const keepGraders = (id: string, all: ReadonlyArray<Grader>): void => {
  if (all.length) {
    writeJson(file(id, 'graders.json'), all);
  }
};
const gradersOf = (id: string): Array<Grader> => readJson(file(id, 'graders.json'), graders) ?? [];
const promptsOf = (id: string): Array<string> =>
  readJsonl(file(id, 'dataset/train.jsonl'), examples).map(
    (e) => e.messages.findLast((m) => m.role === 'user')?.content ?? '',
  );

/** Said before a yes: who grades, what that costs at most and where the answers go. Empty without graders. */
export function gradingOf(id: string): string {
  const all = gradersOf(id),
    { samples = 1, max_tokens = 0 } = getRun(id).settings;
  if (!all.length) {
    return '';
  }
  const asks = all.filter((g): g is Asking => !isCode(g) && !onMac(g)),
    lengths = promptsOf(id).flatMap((p) => Array.from({ length: samples }, () => p.length + 3 * max_tokens));
  const most = asks.reduce((sum, g) => sum + mostToGrade(g, lengths), 0),
    code = all.some(isCode) ? awayAt() : null,
    places = [...new Set([...asks.map((g) => modelOf(g.model).provider), ...(code ? [code.name] : [])])].join(', ');
  const costs = [
    ...(asks.length ? [`at most about $${Math.max(most, 0.01).toFixed(2)} at list prices`] : []),
    ...(code ? [`at most $${code.dollars.toFixed(2)} an hour for the sandbox`] : []),
  ].join(' and ');
  return ` The answers are graded by ${all.map((g) => `${g.name} (${isCode(g) ? 'code' : about(g.model).name})`).join(', ')}. ${costs ? `That costs ${costs} on top, and sends the prompts${code ? ', their rows' : ''} and the answers to ${places}.` : 'That costs nothing more and sends nothing away.'} PTA has to stay open until they are graded.`;
}

/** Opens a sandbox when a script needs one, and deletes it after the work. */
async function withCode<T>(work: (run: RunCode) => Promise<T>): Promise<T> {
  let sandbox: Sandbox | null = null;
  // One ends by itself after an hour.
  try {
    return await work(
      codeIn(async () => {
        if (!sandbox || !(await isOpen(sandbox))) {
          sandbox = await openSandbox();
        }
        return sandbox;
      }),
    );
  } finally {
    const it = sandbox as Sandbox | null;
    if (it) {
      await deleteSandbox(it.id, it.at).catch(() => undefined);
    }
  }
}
const rowsOf = (id: string): Array<Row> => readJsonl(file(id, 'rows.jsonl'), rows);
/** A script that is broken shows it here, before the model answered anything. */
export async function tryScripts(id: string, run?: RunCode): Promise<void> {
  const scripts = gradersOf(id).filter(isCode),
    [row] = rowsOf(id),
    [prompt] = promptsOf(id);
  if (!scripts.length || !row) {
    return;
  }
  const text: Written = { id: row.id, prompt: prompt ?? '', generated: 'A first try.', row },
    work = async (code: RunCode) => {
      for (const it of scripts) {
        await gradeAll(it, [text], code);
      }
    };
  await (run ? work(run) : withCode(work));
}

/** A model that gives no grade for one text says nothing about the others. A script that fails is broken. */
async function gradesBy(it: Grader, texts: ReadonlyArray<Written>, run: RunCode): Promise<Array<Grade | Error>> {
  return isCode(it)
    ? gradeAll(it, texts, run)
    : several(texts, onMac(it) ? 1 : 6, async (text) => {
        try {
          return (await gradeAll(it, [text], run))[0];
        } catch (error) {
          return new Error(messageOf(error));
        }
      });
}
async function grade(id: string, run: RunCode): Promise<void> {
  const all = gradersOf(id),
    texts = readJson(file(id, 'answers.json'), answers) ?? [],
    path = file(id, 'grades.jsonl'),
    source = rowsOf(id),
    prompts = promptsOf(id);
  const done = (): number => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').length - 1 : 0);
  for (let at = done(); at < texts.length && getRun(id).status === 'running'; at = done()) {
    const some = texts.slice(at, at + AT_ONCE).map(({ row, said }): Written => ({
        id: source[row].id,
        prompt: prompts[row],
        generated: said,
        row: source[row],
      })),
      given: Array<{ name: string; grades: Array<Grade | Error> }> = [];
    for (const it of all) {
      given.push({ name: it.name, grades: await gradesBy(it, some, run) });
    }
    const scores = some.map((_, n) => {
      const own = given.flatMap(({ name, grades }) => {
        const it = grades[n];
        return it instanceof Error ? [] : [[name, it.answers] as const];
      });
      return own.length === all.length ? together(all.map(gradedOf), Object.fromEntries(own)) : null;
    });
    const wrong = given.flatMap((g) => g.grades).find((g) => g instanceof Error);
    // Not one in so many: the grader cannot be asked at all.
    if (wrong && scores.every((s) => s === null) && (at === 0 || scores.length === AT_ONCE)) {
      throw wrong;
    }
    appendFileSync(path, toJsonl(scores.map((score) => ({ score }))));
  }
}
const busy = new Set<string>();
/** Grades what a training waits for. Two models at once do not fit on this Mac, so a grader there waits until no other training runs. */
export async function gradeWaiting(run?: RunCode): Promise<void> {
  await Promise.all(
    listRuns()
      .filter((r) => r.status === 'running' && r.settings.graders)
      .map(async ({ id }) => {
        const key = file(id, '');
        if (busy.has(key) || !existsSync(file(id, 'answers.json')) || (trainsHere() && gradersOf(id).some(onMac))) {
          return;
        }
        busy.add(key);
        try {
          await (run ? grade(id, run) : withCode((code) => grade(id, code)));
        } catch (error) {
          appendFileSync(file(id, 'grades.jsonl'), toJsonl([{ error: messageOf(error).slice(-1000) }]));
        } finally {
          busy.delete(key);
        }
      }),
  );
}

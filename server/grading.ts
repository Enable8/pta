import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { arr, compile, num, obj, str } from '@earendil-works/pi-schema';
import { readJson, readJsonl, toJsonl, writeJson } from './files.ts';
import { deciderHere, gradeAll, gradedOf, graderOf, isCode, mayGrade, together } from './graders.ts';
import type { Grade, Written } from './graders.ts';
import { modelOf, several } from './models.ts';
import { about, mostToGrade } from './scores.ts';
import { grader, messageOf, open } from './shapes.ts';
import type { Asking, Grader, Row, Settings } from './shapes.ts';
import { file, getRun, listRuns, trainsHere } from './training.ts';
import type { Where } from './training.ts';

/**
 * The graders of a rejection sampling or of rl. The training is a process of its own without the logins of the person, so it writes what the model answered
 * to answers.json and waits, in rl in every step, and this server adds one line to grades.jsonl for each. Both are files, so a restart of the server loses nothing.
 */
const graders = compile(arr(grader)),
  answers = compile(arr(obj({ row: num(), said: str() }))),
  examples = compile(obj({ messages: arr(obj({ role: str(), content: str() }, open)) }, open)),
  rows = compile(obj({ id: str(), sources: arr(str()) }, open));
const AT_ONCE = 48;
const onMac = (it: Grader): boolean => !isCode(it) && deciderHere(it.model) !== undefined;
/** The graders as they are now. The run keeps them, so that it is graded as the person was told. */
export function gradersFor({ graders: names, threshold, technique }: Settings, where: Where): Array<Grader> {
  if (!names) {
    return [];
  }
  if (!names.length) {
    throw new Error('Name at least one grader, or leave graders out.');
  }
  // In rl the points themselves are the reward.
  if (technique !== 'rl' && (threshold === undefined || !(threshold > 0 && threshold <= 1))) {
    throw new Error('With graders, name a threshold above 0 and at most 1.');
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

/** Whether a prompt or an answer leaves this computer to be graded. */
export const sendsAway = (id: string): boolean => gradersOf(id).some((g) => !isCode(g) && !onMac(g));
/** Said before a yes: who grades, what that costs at most and where the answers go. Empty without graders. */
export function gradingOf(id: string): string {
  const all = gradersOf(id),
    { technique, samples = 1, max_tokens = 0, max_steps, batch_size } = getRun(id).settings,
    practises = technique === 'rl';
  if (!all.length) {
    return '';
  }
  const asks = all.filter((g): g is Asking => !isCode(g) && !onMac(g)),
    prompts = promptsOf(id),
    // In rl the prompts come again and again, so the cost is that of a mean prompt for every answer.
    mean = Math.ceil(prompts.reduce((sum, p) => sum + p.length, 0) / Math.max(1, prompts.length)),
    lengths = practises
      ? Array.from({ length: max_steps * batch_size * samples }, () => mean + 3 * max_tokens)
      : prompts.flatMap((p) => Array.from({ length: samples }, () => p.length + 3 * max_tokens));
  const most = asks.reduce((sum, g) => sum + mostToGrade(g, lengths), 0),
    places = [...new Set(asks.map((g) => modelOf(g.model).provider))].join(', ');
  return ` The answers are graded by ${all.map((g) => `${g.name} (${isCode(g) ? 'code' : about(g.model).name})`).join(', ')}. ${asks.length ? `That costs at most about $${Math.max(most, 0.01).toFixed(2)} at list prices on top, and sends the prompts and the answers to ${places}.` : 'That costs nothing more and sends nothing away.'} PTA has to stay open until ${practises ? 'the training is over' : 'they are graded'}.`;
}

const rowsOf = (id: string): Array<Row> => readJsonl(file(id, 'rows.jsonl'), rows);
/** A script that is broken shows it here, before the model answered anything. */
export async function tryScripts(id: string): Promise<void> {
  const scripts = gradersOf(id).filter(isCode),
    [row] = rowsOf(id),
    [prompt] = promptsOf(id);
  if (!scripts.length || !row) {
    return;
  }
  for (const it of scripts) {
    await gradeAll(it, [{ id: row.id, prompt: prompt ?? '', generated: 'A first try.', row }]);
  }
}

/** A model that gives no grade for one text says nothing about the others. A script that fails is broken. */
async function gradesBy(it: Grader, texts: ReadonlyArray<Written>): Promise<Array<Grade | Error>> {
  return isCode(it)
    ? gradeAll(it, texts)
    : several(texts, onMac(it) ? 1 : 6, async (text) => {
        try {
          return (await gradeAll(it, [text]))[0];
        } catch (error) {
          return new Error(messageOf(error));
        }
      });
}
async function grade(id: string): Promise<void> {
  const all = gradersOf(id),
    practises = getRun(id).settings.technique === 'rl',
    path = file(id, 'grades.jsonl'),
    source = rowsOf(id),
    prompts = promptsOf(id);
  const done = (): number => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').length - 1 : 0);
  let lost = 0;
  while (getRun(id).status === 'running') {
    const texts = readJson(file(id, 'answers.json'), answers) ?? [],
      at = done();
    if (at >= texts.length || (trainsHere() && all.some(onMac))) {
      if (!practises) {
        return;
      }
      // The next step brings more.
      await setTimeout(500);
      continue;
    }
    const some = texts.slice(at, at + AT_ONCE).map(({ row, said }): Written => ({
        id: source[row].id,
        prompt: prompts[row],
        generated: said,
        row: source[row],
      })),
      given: Array<{ name: string; grades: Array<Grade | Error> }> = [];
    for (const it of all) {
      given.push({ name: it.name, grades: await gradesBy(it, some) });
    }
    const scores = some.map((_, n) => {
      const own = given.flatMap(({ name, grades }) => {
        const it = grades[n];
        return it instanceof Error ? [] : [[name, it.answers] as const];
      });
      return own.length === all.length ? together(all.map(gradedOf), Object.fromEntries(own)) : null;
    });
    const wrong = given.flatMap((g) => g.grades).find((g) => g instanceof Error);
    lost = scores.every((s) => s === null) ? lost + scores.length : 0;
    // Not one in so many: the grader cannot be asked at all.
    if (wrong && lost > 0 && (at === 0 || lost >= AT_ONCE)) {
      throw wrong;
    }
    appendFileSync(path, toJsonl(scores.map((score) => ({ score }))));
  }
}
const busy = new Set<string>();
/** Grades what a training waits for. Two models at once do not fit on this Mac, so a grader there waits until no other training runs. */
export async function gradeWaiting(): Promise<void> {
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
          await grade(id);
        } catch (error) {
          appendFileSync(file(id, 'grades.jsonl'), toJsonl([{ error: messageOf(error).slice(-1000) }]));
        } finally {
          busy.delete(key);
        }
      }),
  );
}

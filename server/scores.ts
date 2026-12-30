import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AssistantMessage, Context, Message } from '@earendil-works/pi-ai';
import { arr, compile, obj, oneOf, str } from '@earendil-works/pi-schema';
import { answerColumns, datasetVersions, getDataset, listTasks, plain, readRows, scoresFile } from './datasets.ts';
import { readJson, writeJson } from './files.ts';
import { decider, deciders, grade, graderOf, markOf } from './graders.ts';
import { modelOf, models } from './models.ts';
import { solveTask } from './run.ts';
import { messageOf, read, scoresShape } from './shapes.ts';
import type { Grader, Place, Score, ScoreCase } from './shapes.ts';
import { LEAD } from './team.ts';
import { answersOf, testRows, trainedModels } from './training.ts';

/** At most so many rows of a table, tokens in one answer, and dollars for one model on one task. */
const MOST_ROWS = 200, MOST_TOKENS = 2000, MOST_DOLLARS = 2;

const local = (model: string): string | null => (model.startsWith('mac/') ? model.slice(4) : null);
function known(id: string) {
  const { provider, modelId } = modelOf(id), found = models.getModel(provider, modelId);
  if (!found) { throw new Error(`There is no model "${id}".`); }
  return found;
}
const about = (id: string) => decider(id) ?? known(id);
export const candidates = (): Array<{ id: string; type: 'llm' | 'decision' | 'trained here'; input: number; output: number }> => [
  ...[...new Set([LEAD.model, ...LEAD.models])].map((id) => { const { cost } = known(id); return { id, type: 'llm' as const, input: cost.input, output: cost.output }; }),
  ...deciders().map(({ id, cost }) => ({ id, type: 'decision' as const, input: cost.input, output: cost.output })),
  ...trainedModels().flatMap((r) => (r.where === 'mac' ? [{ id: `mac/${r.id}`, type: 'trained here' as const, input: 0, output: 0 }] : [])),
];

export interface Order { dataset: string; models: ReadonlyArray<string>; instructions?: string | undefined; prompt_column?: string | undefined; answer_column?: string | undefined; grader?: string | undefined }
interface Case { id: string; prompt: string; right: string }
const text = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) ?? '');
interface Plan { dataset: string; models: ReadonlyArray<string>; version: string; question: string; table: { cases: Array<Case>; allowed: Array<string>; instructions: string } | null; /** Free text. */ texts: { cases: Array<Case>; instructions: string; grader: Grader } | null }

const priced = (most: number, sent: string, to: ReadonlyArray<string>) => (to.length ? `It costs at most about $${Math.max(most, 0.01).toFixed(2)} at list prices, usually far less, and sends ${sent} to ${[...new Set(to.map((m) => modelOf(m).provider))].join(' and ')}.` : 'It costs nothing and no record leaves this computer.');
/** Works out what would be asked and what it costs at most. Nothing is sent. */
export function prepareScores({ dataset, models: wanted, instructions = '', prompt_column, answer_column, grader: graded }: Order): Plan {
  const { kind } = getDataset(dataset), able = new Set(candidates().map((c) => c.id)), unknown = wanted.find((m) => !able.has(m));
  if (!wanted.length || unknown !== undefined) { throw new Error(unknown === undefined ? 'Name at least one model.' : `"${unknown}" cannot be measured. See list_models.`); }
  const plan = { dataset, models: wanted, version: datasetVersions(dataset)[0].id, table: null, texts: null }, names = wanted.map(nameOf).join(', '), paid = wanted.filter((m) => local(m) === null);
  if (kind === 'harbor') {
    if (paid.length < wanted.length) { throw new Error('Models trained on this Mac cannot work on Harbor tasks yet.'); }
    if (wanted.some((m) => local(m) === null && decider(m))) { throw new Error('Decision models only pick an answer, so they cannot work on Harbor tasks.'); }
    const tasks = listTasks(dataset), bad = tasks.filter((t) => !t.check?.passed);
    if (!tasks.length || bad.length) { throw new Error(tasks.length ? `These tasks have not passed their check: ${bad.map((t) => t.name).join(', ')}.` : 'There are no tasks yet.'); }
    return { ...plan, question: `Measure ${names} on ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} of ${dataset}? Each model stops when a task has cost $${MOST_DOLLARS}, so it costs at most about $${(tasks.length * paid.length * MOST_DOLLARS).toFixed(2)} at list prices. It can take up to an hour.` };
  }
  const rows = readRows(dataset), fits = answerColumns(rows);
  if (graded === undefined && (answer_column === undefined || !fits.includes(answer_column))) { throw new Error(fits.length ? `answer_column has to be one of: ${fits.join(', ')}. For free text, name a grader.` : 'No column of this dataset holds a short list of answers. Free text needs a grader.'); }
  if (prompt_column === undefined || prompt_column === answer_column) { throw new Error('Name the prompt_column.'); }
  const tests = testRows(dataset), cases = tests.slice(0, MOST_ROWS).map((r) => ({ id: r.id, prompt: text(r[prompt_column]), right: answer_column === undefined ? '' : text(r[answer_column]) })), short = graded === undefined;
  if (!cases.length || cases.some((c) => !c.prompt || (short && !c.right))) { throw new Error('There are no rows, or some have an empty prompt or answer.'); }
  const allowed = short && answer_column !== undefined ? [...new Set(rows.map((r) => text(r[answer_column])))].filter(Boolean).sort() : [], many = `${cases.length} ${tests.length < rows.length ? 'test rows' : 'rows'} of ${dataset}`;
  const most = paid.map(about).reduce((sum, { cost }) => sum + cases.reduce((all, c) => all + ((c.prompt.length + instructions.length + 2 * allowed.join('\n').length + 200) / 3) * cost.input + MOST_TOKENS * cost.output, 0) / 1e6, 0);
  if (short) { return { ...plan, table: { cases, allowed, instructions }, question: `Measure ${names} on ${many}? ${priced(most, 'the rows', paid)}` }; }
  const grader = graderOf(graded), by = about(grader.model);
  if (wanted.some((m) => local(m) === null && decider(m))) { throw new Error('Decision models write no text, so a grader has nothing to read.'); }
  const grading = (wanted.length * cases.reduce((all, c) => all + (grader.prompt.length + c.prompt.length + JSON.stringify(grader.questions).length + 300) / 3 + MOST_TOKENS, 0) * by.cost.input) / 1e6;
  return { ...plan, texts: { cases, instructions, grader }, question: `Measure ${names} on ${many}? The grader ${grader.name} reads each text with ${by.name}. ${priced(most + grading, 'the rows, the prompt of the grader and what the models write', [...paid, grader.model])}` };
}
function nameOf(model: string): string { return local(model) ?? about(model).name; }

const textOf = (message: AssistantMessage) => message.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('');
async function complete(model: string, context: Context, maxTokens: number, signal?: AbortSignal): Promise<AssistantMessage> {
  const message = await models.completeSimple(known(model), context, { maxTokens, maxRetries: 4, ...(signal ? { signal } : null) });
  if (message.stopReason === 'error' || message.stopReason === 'aborted') { throw new Error(message.errorMessage ?? 'The model did not answer.'); }
  return message;
}
/** Runs `work` on all items, a few at a time, and keeps their order. The first failure ends it. */
async function several<A, B>(items: ReadonlyArray<A>, most: number, work: (item: A) => Promise<B>): Promise<Array<B>> {
  const done: Array<B> = [], queue = [...items.entries()];
  await Promise.all(Array.from({ length: most }, async () => { for (let next = queue.shift(); next; next = queue.shift()) { try { done[next[0]] = await work(next[1]); } catch (error) { queue.length = 0; throw error; } } }));
  return done;
}

const compared = ({ id, right }: Case, said: string, cost: number, seconds: number): ScoreCase => ({ id, score: plain(said) === plain(right) ? 1 : 0, said: said.slice(0, 500), cost, seconds });
const systemOf = (instructions: string) => `${instructions ? `${instructions}\n\n` : ''}Write only the answer itself, with nothing before or after it.`;
/** Each model writes a text for every row, and the grader says how good it is. The grader is not told which model wrote. */
async function onTexts(model: string, { cases, instructions, grader }: NonNullable<Plan['texts']>, signal?: AbortSignal): Promise<Array<ScoreCase>> {
  const run = local(model), own = run === null ? null : await answersOf(run, cases.map((c) => [{ role: 'user', content: c.prompt }]));
  const graded = async ({ id, prompt }: Case, said: string, cost: number, seconds: number): Promise<ScoreCase> => { const answers = await grade(grader, prompt, said, signal); return { id, said, cost, seconds, answers, score: mean(Object.values(answers)) }; };
  return several(cases.map((c, n) => ({ c, mine: own?.[n] })), 6, async ({ c, mine }) => {
    if (mine) { return graded(c, mine.said, 0, mine.seconds); }
    const start = performance.now(), message = await complete(model, { systemPrompt: systemOf(instructions), messages: [{ role: 'user', content: c.prompt, timestamp: Date.now() }] }, MOST_TOKENS, signal);
    return graded(c, textOf(message), message.usage.cost.total, (performance.now() - start) / 1000);
  });
}
async function onTable(model: string, { cases, allowed, instructions }: NonNullable<Plan['table']>, signal?: AbortSignal): Promise<Array<ScoreCase>> {
  const run = local(model);
  if (run !== null) { const said = await answersOf(run, cases.map((c) => [{ role: 'user', content: c.prompt }])); return cases.map((c, n) => compared(c, said[n].said, 0, said[n].seconds)); }
  // A model that was not trained on the answers has to be told which there are.
  const decides = decider(model);
  if (decides) {
    const answer = { type: 'choice' as const, instructions: instructions || 'Which of these answers fits the text?', criteria: Object.fromEntries(allowed.map((a) => [a, a])) };
    return several(cases, 6, async (c) => {
      const start = performance.now(), { stopReason, errorMessage, answers, usage } = await models.classify(decides, { state: { text: c.prompt }, questions: { answer } }, { maxRetries: 4, ...(signal ? { signal } : null) }), said = answers['answer'];
      if (stopReason !== 'stop' || said?.type !== 'choice') { throw new Error(errorMessage ?? 'The model did not answer.'); }
      if (!usage) { throw new Error('The model did not say how much it read, so its cost is not known.'); }
      return compared(c, said.choice, usage.cost.total, (performance.now() - start) / 1000);
    });
  }
  const systemPrompt = `${instructions ? `${instructions}\n\n` : ''}Answer with exactly one of these lines, copied as it is and with nothing else:\n\n${allowed.join('\n')}`;
  return several(cases, 6, async (c) => {
    const start = performance.now(), message = await complete(model, { systemPrompt, messages: [{ role: 'user', content: c.prompt, timestamp: Date.now() }] }, MOST_TOKENS, signal);
    return compared(c, textOf(message), message.usage.cost.total, (performance.now() - start) / 1000);
  });
}

const asked = compile(arr(obj({ role: oneOf(['user', 'assistant']), content: str() })));
/** Lets solver.py ask one model, on this computer only and for as long as `work` runs. The login stays here. */
async function bridged<T>(model: string, signal: AbortSignal | undefined, work: (url: string, key: string) => Promise<T>): Promise<{ result: T; cost: number; said: string; failure: string | null }> {
  const key = randomUUID(), { api, provider, id } = known(model), usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  let cost = 0, said = '', failure: string | null = null;
  const reply = async (body: string): Promise<string> => {
    // An answer without a script ends the work, and the task is judged as it stands.
    if (cost >= MOST_DOLLARS) { return `The limit of $${MOST_DOLLARS} is reached.`; }
    const messages = read(asked, JSON.parse(body), 'The request of the solver').map(({ role, content }): Message => (role === 'user' ? { role, content, timestamp: 0 } : { role, content: [{ type: 'text', text: content }], api, provider, model: id, usage, stopReason: 'stop', timestamp: 0 }));
    const message = await complete(model, { messages }, 16_000, signal);
    cost += message.usage.cost.total; said = textOf(message);
    return said;
  };
  const server = createServer((request, response) => {
    const answer = (status: number, value: unknown) => { response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value)); };
    if (request.headers.authorization !== `Bearer ${key}`) { answer(401, 'Not allowed.'); return; }
    let body = '';
    request.setEncoding('utf8').on('data', (part: string) => { body += part; }).on('end', () => { reply(body).then((value) => answer(200, value), (error: unknown) => { failure = messageOf(error); answer(500, failure); }); });
  });
  await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
  try {
    const at = server.address();
    if (at === null || typeof at === 'string') { throw new Error('The model cannot be offered to Harbor.'); }
    const result = await work(`http://127.0.0.1:${at.port}/`, key);
    return { result, cost, said, failure };
  } finally { server.close(); }
}
const onTasks = (model: string, dataset: string, signal?: AbortSignal): Promise<Array<ScoreCase>> => several(listTasks(dataset), 3, async ({ name }) => {
  const { result, cost, said, failure } = await bridged(model, signal, (url, key) => solveTask(dataset, name, url, key, signal));
  // A login that ran out or a broken container says nothing about the model.
  if (failure !== null || result.reward === null) { throw new Error(`${name}: ${failure ?? result.note}`); }
  return { id: name, score: result.reward, said: said.slice(0, 500), cost, seconds: result.seconds };
});

const mean = (numbers: ReadonlyArray<number>) => numbers.reduce((a, b) => a + b, 0) / numbers.length;
function placeOf({ cases, ...score }: Score): Place {
  const names = [...new Set(cases.flatMap((c) => Object.keys(c.answers ?? {})))];
  return { ...score, cases: cases.length, success: mean(cases.map((c) => c.score)), cost: mean(cases.map((c) => c.cost)), seconds: mean(cases.map((c) => c.seconds)), ...(names.length ? { answers: Object.fromEntries(names.map((name) => [name, mean(cases.flatMap((c) => c.answers?.[name] ?? []))])) } : null) };
}
const scoresOf = (dataset: string): Array<Score> => readJson(scoresFile(dataset), scoresShape) ?? [];

type Result = (Place & { examples?: Array<Pick<ScoreCase, 'id' | 'said' | 'answers'>> }) | { model: string; failed: string };
/** One model after the other, each saved when it is done. One that fails is reported and leaves no score. */
export async function score({ dataset, models: wanted, version, table, texts }: Plan, signal?: AbortSignal): Promise<Array<Result>> {
  const results: Array<Result> = [];
  for (const model of wanted) {
    signal?.throwIfAborted();
    try {
      const cases = await (table ? onTable(model, table, signal) : texts ? onTexts(model, texts, signal) : onTasks(model, dataset, signal)), made = { model, name: nameOf(model), at: new Date().toISOString(), version, ...(texts ? { grader: { name: texts.grader.name, model: texts.grader.model, mark: markOf(texts.grader) } } : null), cases };
      // It may have been deleted while the model answered.
      getDataset(dataset);
      writeJson(scoresFile(dataset), [...scoresOf(dataset).filter((s) => s.model !== model || s.version !== version || s.grader?.mark !== made.grader?.mark), made]);
      // Whoever asked can see what the grader says about a few texts, because a grader can be wrong.
      results.push({ ...placeOf(made), ...(texts ? { examples: cases.slice(0, 5).map(({ id, said, answers }) => ({ id, said, answers })) } : null) });
    } catch (error) { results.push({ model, failed: messageOf(error).slice(-1500) }); }
  }
  return results;
}
/** The scores of each version that has any, the newest first. Those of another grader cannot be compared, so only the last one counts. The best model leads; of two equals the cheaper one. */
export function scoreboard(dataset: string) {
  const versions = datasetVersions(dataset), scores = scoresOf(dataset);
  return { newest: versions[0].number, versions: versions.flatMap(({ id, number }) => {
    const all = scores.filter((s) => s.version === id), grader = all.at(-1)?.grader, places = all.filter((s) => s.grader?.mark === grader?.mark).map(placeOf).sort((a, b) => b.success - a.success || a.cost - b.cost);
    return places.length ? [{ number, places, ...(grader ? { grader: { name: grader.name, model: decider(grader.model)?.name ?? grader.model } } : null) }] : [];
  }) };
}

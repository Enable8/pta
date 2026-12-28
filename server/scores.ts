import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AssistantMessage, ClassifierApi, ClassifierModel, Context, Message } from '@earendil-works/pi-ai';
import { arr, compile, obj, oneOf, str } from '@earendil-works/pi-schema';
import { answerColumns, datasetVersions, getDataset, listTasks, readRows, scoresFile } from './datasets.ts';
import { readJson, writeJson } from './files.ts';
import { modelOf, models } from './models.ts';
import { solveTask } from './run.ts';
import { messageOf, read, scoresShape } from './shapes.ts';
import type { Place, Score, ScoreCase } from './shapes.ts';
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
/** A decision model picks one of the answers it is given, and writes no text. */
function decider(id: string): ClassifierModel<ClassifierApi> | undefined { const { provider, modelId } = modelOf(id); return models.getModelOfType('classifier', provider, modelId); }
const about = (id: string) => decider(id) ?? known(id);
export const candidates = (): Array<{ id: string; type: 'llm' | 'decision' | 'trained here'; input: number; output: number }> => [
  ...[...new Set([LEAD.model, ...LEAD.models])].map((id) => { const { cost } = known(id); return { id, type: 'llm' as const, input: cost.input, output: cost.output }; }),
  // A name with "~" stands for another model each month, and what a free one costs is not what it will cost in use.
  ...models.getModelsOfType('classifier').filter((m) => !m.id.startsWith('~') && m.cost.input > 0).map((m) => ({ id: `${m.provider}/${m.id}`, type: 'decision' as const, input: m.cost.input, output: m.cost.output })),
  ...trainedModels().flatMap((r) => (r.where === 'mac' ? [{ id: `mac/${r.id}`, type: 'trained here' as const, input: 0, output: 0 }] : [])),
];

export interface Order { dataset: string; models: ReadonlyArray<string>; instructions?: string | undefined; prompt_column?: string | undefined; answer_column?: string | undefined }
interface Case { id: string; prompt: string; right: string }
const text = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) ?? '');
interface Plan { dataset: string; models: ReadonlyArray<string>; version: string; question: string; table: { cases: Array<Case>; allowed: Array<string>; instructions: string } | null }

/** Works out what would be asked and what it costs at most. Nothing is sent. */
export function prepareScores({ dataset, models: wanted, instructions = '', prompt_column, answer_column }: Order): Plan {
  const { kind } = getDataset(dataset), able = new Set(candidates().map((c) => c.id)), unknown = wanted.find((m) => !able.has(m));
  if (!wanted.length || unknown !== undefined) { throw new Error(unknown === undefined ? 'Name at least one model.' : `"${unknown}" cannot be measured. See list_models.`); }
  const plan = { dataset, models: wanted, version: datasetVersions(dataset)[0].id }, names = wanted.map(nameOf).join(', '), paid = wanted.filter((m) => local(m) === null);
  if (kind === 'harbor') {
    if (paid.length < wanted.length) { throw new Error('Models trained on this Mac cannot work on Harbor tasks yet.'); }
    if (wanted.some((m) => local(m) === null && decider(m))) { throw new Error('Decision models only pick an answer, so they cannot work on Harbor tasks.'); }
    const tasks = listTasks(dataset), bad = tasks.filter((t) => !t.check?.passed);
    if (!tasks.length || bad.length) { throw new Error(tasks.length ? `These tasks have not passed their check: ${bad.map((t) => t.name).join(', ')}.` : 'There are no tasks yet.'); }
    return { ...plan, table: null, question: `Measure ${names} on ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} of ${dataset}? Each model stops when a task has cost $${MOST_DOLLARS}, so it costs at most about $${(tasks.length * paid.length * MOST_DOLLARS).toFixed(2)} at list prices. It can take up to an hour.` };
  }
  const rows = readRows(dataset), fits = answerColumns(rows);
  if (answer_column === undefined || !fits.includes(answer_column)) { throw new Error(fits.length ? `answer_column has to be one of: ${fits.join(', ')}.` : 'No column of this dataset holds a short list of answers, so models cannot be scored on it.'); }
  if (prompt_column === undefined || prompt_column === answer_column) { throw new Error('Name the prompt_column.'); }
  const tests = testRows(dataset);
  const cases = tests.slice(0, MOST_ROWS).map((r) => ({ id: r.id, prompt: text(r[prompt_column]), right: text(r[answer_column]) }));
  if (cases.some((c) => !c.prompt || !c.right)) { throw new Error('Some of the rows have an empty prompt or answer.'); }
  const allowed = [...new Set(rows.map((r) => text(r[answer_column])))].filter(Boolean).sort();
  const most = paid.map(about).reduce((sum, { cost }) => sum + cases.reduce((all, c) => all + ((c.prompt.length + instructions.length + 2 * allowed.join('\n').length + 200) / 3) * cost.input + MOST_TOKENS * cost.output, 0) / 1e6, 0);
  const price = paid.length ? `It costs at most about $${Math.max(most, 0.01).toFixed(2)} at list prices, usually far less, and sends the rows to ${[...new Set(paid.map((m) => modelOf(m).provider))].join(' and ')}.` : 'It costs nothing and no record leaves this computer.';
  return { ...plan, table: { cases, allowed, instructions }, question: `Measure ${names} on ${cases.length} ${tests.length < rows.length ? 'test rows' : 'rows'} of ${dataset}? ${price}` };
}
function nameOf(model: string): string { return local(model) ?? about(model).name; }

const plain = (text: string) => text.trim().toLowerCase().replaceAll(/^["'`*\s]+|["'`*.\s]+$/g, '');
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

const judged = ({ id, right }: Case, said: string, cost: number, seconds: number): ScoreCase => ({ id, score: plain(said) === plain(right) ? 1 : 0, said: said.slice(0, 500), cost, seconds });
async function onTable(model: string, { cases, allowed, instructions }: NonNullable<Plan['table']>, signal?: AbortSignal): Promise<Array<ScoreCase>> {
  const run = local(model);
  if (run !== null) { const said = await answersOf(run, cases.map((c) => c.prompt)); return cases.map((c, n) => judged(c, said[n].said, 0, said[n].seconds)); }
  // A model that was not trained on the answers has to be told which there are.
  const decides = decider(model);
  if (decides) {
    const answer = { type: 'choice' as const, instructions: instructions || 'Which of these answers fits the text?', criteria: Object.fromEntries(allowed.map((a) => [a, a])) };
    return several(cases, 6, async (c) => {
      const start = performance.now(), { stopReason, errorMessage, answers, usage } = await models.classify(decides, { state: { text: c.prompt }, questions: { answer } }, { maxRetries: 4, ...(signal ? { signal } : null) }), said = answers['answer'];
      if (stopReason !== 'stop' || said?.type !== 'choice') { throw new Error(errorMessage ?? 'The model did not answer.'); }
      if (!usage) { throw new Error('The model did not say how much it read, so its cost is not known.'); }
      return judged(c, said.choice, usage.cost.total, (performance.now() - start) / 1000);
    });
  }
  const systemPrompt = `${instructions ? `${instructions}\n\n` : ''}Answer with exactly one of these lines, copied as it is and with nothing else:\n\n${allowed.join('\n')}`;
  return several(cases, 6, async (c) => {
    const start = performance.now(), message = await complete(model, { systemPrompt, messages: [{ role: 'user', content: c.prompt, timestamp: Date.now() }] }, MOST_TOKENS, signal);
    return judged(c, textOf(message), message.usage.cost.total, (performance.now() - start) / 1000);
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
const placeOf = ({ cases, ...score }: Score): Place => ({ ...score, cases: cases.length, success: mean(cases.map((c) => c.score)), cost: mean(cases.map((c) => c.cost)), seconds: mean(cases.map((c) => c.seconds)) });
const scoresOf = (dataset: string): Array<Score> => readJson(scoresFile(dataset), scoresShape) ?? [];

/** One model after the other, each saved when it is done. One that fails is reported and leaves no score. */
export async function score({ dataset, models: wanted, version, table }: Plan, signal?: AbortSignal): Promise<Array<Place | { model: string; failed: string }>> {
  const results: Array<Place | { model: string; failed: string }> = [];
  for (const model of wanted) {
    signal?.throwIfAborted();
    try {
      const cases = await (table ? onTable(model, table, signal) : onTasks(model, dataset, signal)), made = { model, name: nameOf(model), at: new Date().toISOString(), version, cases };
      // It may have been deleted while the model answered.
      getDataset(dataset);
      writeJson(scoresFile(dataset), [...scoresOf(dataset).filter((s) => s.model !== model || s.version !== version), made]);
      results.push(placeOf(made));
    } catch (error) { results.push({ model, failed: messageOf(error).slice(-1500) }); }
  }
  return results;
}
/** The scores of each version that has any, the newest first. The best model leads; of two equals the cheaper one. */
export function scoreboard(dataset: string) {
  const versions = datasetVersions(dataset), scores = scoresOf(dataset);
  return { newest: versions[0].number, versions: versions.flatMap(({ id, number }) => {
    const places = scores.filter((s) => s.version === id).map(placeOf).sort((a, b) => b.success - a.success || a.cost - b.cost);
    return places.length ? [{ number, places }] : [];
  }) };
}

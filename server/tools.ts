import { AssistantEntry, configure, defineExtension, defineSignal, defineTool } from '@earendil-works/pi-durable';
import type { ToolRegistration } from '@earendil-works/pi-durable';
import { arr, bool, int, map, num, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
import { connectors, find, listConnectors, records, search } from './connectors.ts';
import { TASK_FILES, addRows, createDataset, importRecords, listDatasets, listTasks, missingFiles, profile, readRows, readTask, readTaskFile, removeRows, removeTask, split, updateRows, writeTask } from './datasets.ts';
import { checkTask } from './run.ts';
import { instructions, skills, team } from './team.ts';
import type { Role } from './team.ts';
import { missing } from './mac.ts';
import { modelOf } from './models.ts';
import { IDS, about } from './providers.ts';
import { candidates, prepareScores, score } from './scores.ts';
import { json } from './shapes.ts';
import type { JsonObject, JsonValue } from './shapes.ts';
import { connected, getRun, prepare, question, start } from './training.ts';

const say = (text: string) => ({ output: [{ type: 'text' as const, text }] });
const show = (value: unknown) => say(JSON.stringify(value, null, 1));
const cut = (value: JsonValue, most: number): JsonValue => (typeof value === 'string' && value.length > most ? `${value.slice(0, most)} [...]` : value);
const short = (row: JsonObject, most = 400): JsonObject => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cut(v, most)]));

export const setup = (role: Role, model = role.model) => ({ model: modelOf(model), tools: role.tools.map(toolNamed), instructions: instructions(role), maxTurns: 80 });

const delegate = defineTool({
  name: 'delegate',
  description: 'Give a teammate a self-contained piece of work and get their report. They see only what you write here. Call it several times in one turn to let teammates work at the same time.',
  parameters: obj({ agent: oneOf(team.map((r) => r.id)), title: str({ description: 'What it is, in at most six words' }), task: str({ description: 'Everything they need: goal, dataset name, columns, what to report back' }) }),
  // A rerun after a crash finds the same conversation and the same request again.
  replay: 'safe',
  async execute({ agent, title, task }, api, context) {
    const role = team.find((r) => r.id === agent);
    if (!role) { throw new Error(`There is no teammate "${agent}".`); }
    const child = await api.commit(async (tx) => {
      const existing = (await tx.scanConversations({ ownerTaskId: api.taskId }, 1)).items[0];
      if (existing) { return existing.id; }
      const created = await tx.createConversation({ ownership: { kind: 'task', taskId: api.taskId } });
      await configure(tx, created.id, setup(role));
      return created.id;
    }, context);
    const details = { conversation: child, agent, title };
    await api.details(details, context);
    const handle = await api.conversation(child, context);
    if (!handle) { throw new Error(`The conversation with ${role.name} is gone.`); }
    const settled = await (await handle.submit({ type: 'input', content: task, requestId: `delegate:${api.taskId}` }, context)).wait(context);
    if (settled.status !== 'done' || settled.type !== 'input') { throw new Error(`${role.name} did not finish: ${settled.status === 'unanswered' ? settled.reason : settled.status}. What they saved so far is kept.`); }
    const entry = await api.commit((tx) => tx.entry(AssistantEntry, settled.answer), context);
    const answer = entry?.model?.[0];
    if (answer?.role !== 'assistant') { throw new Error(`${role.name} gave no answer. What they saved so far is kept.`); }
    return { ...say(answer.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('')), details };
  },
});

const readSkill = defineTool({
  name: 'read_skill', description: 'Read one of your skills in full.', parameters: obj({ skill: str() }), replay: 'safe',
  async execute({ skill }) {
    const found = skills.find((s) => s.id === skill);
    if (!found) { throw new Error(`There is no skill "${skill}".`); }
    return say(found.body);
  },
});

const finishStep = defineTool({
  name: 'finish_step', description: 'Record that a step of the project is finished: the goal, or the dataset. Training finishes by itself. The person sees the steps at the top of the chat. Finishing a step again opens the steps after it.',
  parameters: obj({ step: oneOf(['goal', 'dataset']), result: str({ description: 'What came out, in one or two plain sentences for the person' }), name: opt(str({ description: 'The dataset. Leave out for the goal' })) }), replay: 'safe',
  async execute({ step, name }) {
    if (step === 'dataset') { const it = listDatasets().find((d) => d.name === name); if (!it?.size) { throw new Error('Name a dataset that has rows or tasks.'); } }
    return say('Recorded.');
  },
});

// Systems of record

const where = opt(map(str(), { description: 'Fields that must be equal, for example {"reason": "Recipe problem"}' }));
const listSystems = defineTool({
  name: 'list_systems', description: 'The connected systems of record: how many records, their types, their fields, and an example of each type.', parameters: obj({}), replay: 'safe',
  async execute() {
    return show(listConnectors().filter((c) => c.added).map((c) => {
      const all = records(c.id);
      return { system: c.id, records: all.length, types: [...new Set(all.map((r) => r.type))].map((type) => { const same = all.filter((r) => r.type === type); return { type, count: same.length, example: short(same[0], 160) }; }) };
    }));
  },
});
const searchRecords = defineTool({
  name: 'search_records', description: 'Search one system. Every word of `text` must occur in a record. Returns the number of matches and one page of shortened records.',
  parameters: obj({ system: oneOf(connectors.map((c) => c.id)), text: opt(str()), where, offset: opt(int()), limit: opt(int({ description: 'At most 50. Default 20' })) }), replay: 'safe',
  async execute({ system, text, where, offset = 0, limit = 20 }) {
    const found = search(system, { text, where });
    return show({ matches: found.length, offset, records: found.slice(offset, offset + Math.min(limit, 50)).map((r) => short(r, 300)) });
  },
});
const countValues = defineTool({
  name: 'count_values', description: 'How often each value of one field occurs among the matching records. Shows the 40 most common.',
  parameters: obj({ system: oneOf(connectors.map((c) => c.id)), field: str(), text: opt(str()), where }), replay: 'safe',
  async execute({ system, field, text, where }) {
    const counts = new Map<string, number>();
    for (const row of search(system, { text, where })) { const value = String(row[field] ?? '(empty)').slice(0, 120); counts.set(value, (counts.get(value) ?? 0) + 1); }
    return show(Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]).slice(0, 40)));
  },
});
const readRecords = defineTool({
  name: 'read_records', description: 'Read up to 10 records in full. Name them as system:id.', parameters: obj({ sources: arr(str()) }), replay: 'safe',
  async execute({ sources }) { return show(sources.slice(0, 10).map((s) => find(s) ?? `${s} does not exist`)); },
});

// Datasets

const dataset = str({ description: 'Name of the dataset' });
const listDatasetsTool = defineTool({ name: 'list_datasets', description: 'All data', parameters: obj({}), replay: 'safe', async execute() { return show(listDatasets()); } });
const createDatasetTool = defineTool({
  name: 'create_dataset', description: 'Create an empty dataset. "table" holds rows with columns. "harbor" holds RL tasks in the Harbor format.',
  parameters: obj({ name: str({ description: 'Lowercase letters, digits and hyphens' }), kind: oneOf(['table', 'harbor']), description: str({ description: 'One plain sentence' }) }),
  async execute({ name, kind, description }) { createDataset(name, kind, description); return { ...say(`Created ${name}.`), details: { dataset: name } }; },
});
const readRowsTool = defineTool({
  name: 'read_rows', description: 'Read rows of a table dataset. Long values are shortened unless you name rows by id.',
  parameters: obj({ dataset, ids: opt(arr(str())), offset: opt(int()), limit: opt(int({ description: 'At most 50. Default 20' })) }), replay: 'safe',
  async execute({ dataset, ids, offset = 0, limit = 20 }) {
    const rows = readRows(dataset);
    return show({ total: rows.length, rows: ids ? rows.filter((r) => ids.includes(r.id)).slice(0, 20) : rows.slice(offset, offset + Math.min(limit, 50)).map((r) => short(r, 500)) });
  },
});
const importRecordsTool = defineTool({
  name: 'import_records', description: 'Turn matching records into rows by code, without retyping them. `columns` maps a column to a template, for example {"prompt": "{subject}\\n\\n{text}", "answer": "{issue}"}. Records with an empty field, and records already in the dataset, are skipped. Use this whenever the text or the answer stands in the records.',
  parameters: obj({ dataset, system: oneOf(connectors.map((c) => c.id)), text: opt(str()), where, ids: opt(arr(str())), columns: map(str()), limit: int({ description: 'At most 2000' }) }),
  async execute({ dataset, system, text, where, ids, columns, limit }) {
    const { added, skipped } = importRecords(dataset, system, { text, where, ids }, columns, Math.min(limit, 2000));
    return { ...say(`Added ${added.length} rows, skipped ${skipped}. First row:\n${JSON.stringify(added[0] ? short(added[0]) : null)}`), details: { dataset } };
  },
});
const addRowsTool = defineTool({
  name: 'add_rows', description: 'Add rows that you wrote yourself, based on records. Every row names the records it rests on, as system:id. Use an empty list only when no record stands behind a row, and say so in your report.',
  parameters: obj({ dataset, rows: arr(obj({ data: map(json), sources: arr(str()) })) }),
  async execute({ dataset, rows }) { const made = addRows(dataset, rows); return { ...say(`Added ${made.length} rows: ${made[0]?.id} to ${made.at(-1)?.id}.`), details: { dataset } }; },
});
const updateRowsTool = defineTool({
  name: 'update_rows', description: 'Change or add columns of existing rows. Columns you do not name stay.',
  parameters: obj({ dataset, rows: arr(obj({ id: str(), data: map(json) })) }),
  async execute({ dataset, rows }) { return { ...say(`Changed ${updateRows(dataset, rows)} rows.`), details: { dataset } }; },
});
const removeRowsTool = defineTool({
  name: 'remove_rows', description: 'Remove rows by id.', parameters: obj({ dataset, ids: arr(str()) }),
  async execute({ dataset, ids }) { return { ...say(`Removed ${removeRows(dataset, ids)} rows.`), details: { dataset } }; },
});
const splitRows = defineTool({
  name: 'split_rows', description: 'Mark rows as train or test in the column "split". Rows with the same value in `group_by`, or the same source, never land on both sides.',
  parameters: obj({ dataset, test_share: num({ description: 'Between 0.05 and 0.5' }), group_by: opt(str()) }),
  async execute({ dataset, test_share, group_by }) {
    if (test_share < 0.05 || test_share > 0.5) { throw new Error('test_share has to be between 0.05 and 0.5.'); }
    const { train, test } = split(dataset, test_share, group_by);
    return { ...say(`${train} rows to train on, ${test} rows to test.`), details: { dataset } };
  },
});
const profileDataset = defineTool({
  name: 'profile_dataset', description: 'Facts about a table dataset, counted by code: values per column, empty cells, lengths, exact copies, possible personal data, rows without a source.', parameters: obj({ dataset }), replay: 'safe',
  async execute({ dataset }) { return say(profile(dataset)); },
});

// Harbor tasks

const task = str({ description: 'Name of the task: lowercase letters, digits and hyphens' });
const readTasks = defineTool({ name: 'list_tasks', description: 'The tasks of a Harbor dataset and whether each passed its check.', parameters: obj({ dataset }), replay: 'safe', async execute({ dataset }) { return show(listTasks(dataset)); } });
const readTaskTool = defineTool({
  name: 'read_task', description: 'All files of one task.', parameters: obj({ dataset, task }), replay: 'safe',
  async execute({ dataset, task }) { const t = readTask(dataset, task); return show({ sources: t.sources, check: t.check, files: Object.fromEntries(t.files.map((f) => [f, cut(readTaskFile(dataset, task, f), 6000)])) }); },
});
const writeTaskTool = defineTool({
  name: 'write_task', description: `Create a task or replace some of its files. A finished task has ${TASK_FILES.join(', ')}. README.md is for people, instruction.md is what the trained agent gets.`,
  parameters: obj({ dataset, task, files: arr(obj({ path: str(), content: str() })), sources: arr(str(), { description: 'The records it rests on, as system:id' }) }),
  async execute({ dataset, task, files, sources }) {
    writeTask(dataset, task, files, sources);
    const left = missingFiles(dataset, task);
    return { ...say(left.length ? `Saved. Still missing: ${left.join(', ')}` : 'Saved. All files are there. Check it with check_task.'), details: { dataset } };
  },
});
const checkTasks = defineTool({
  name: 'check_task', description: 'Run a task with Harbor in Docker. It passes when the reference solution earns reward 1 and doing nothing earns less. Takes a minute or more.', parameters: obj({ dataset, task }), replay: 'safe',
  async execute({ dataset, task }, _api, context) { const { passed, report } = await checkTask(dataset, task, context.abortSignal); return { ...say(`${passed ? 'Passed' : 'Failed'}.\n${report}`), details: { dataset } }; },
});
const removeTaskTool = defineTool({
  name: 'remove_task', description: 'Remove one task.', parameters: obj({ dataset, task }),
  async execute({ dataset, task }) { removeTask(dataset, task); return { ...say(`Removed ${task}.`), details: { dataset } }; },
});

// Training

const readProvider = defineTool({
  name: 'read_provider', description: 'What a training provider can do: techniques, models, data, price, and whether training there works from here yet. "local" is this Mac.', parameters: obj({ provider: oneOf(IDS) }), replay: 'safe',
  async execute({ provider }) { return show(about(provider)); },
});
const prepareTraining = defineTool({
  name: 'prepare_training', description: 'Write the training file and the settings, for this Mac or for Prime Intellect. Nothing starts, leaves this computer or is paid. Rows whose "split" is "test" are kept out of the training.',
  parameters: obj({ name: str({ description: 'Lowercase letters, digits and hyphens. The trained model gets this name' }), where: oneOf(['mac', 'prime']), dataset, base_model: str({ description: 'Hugging Face id, for example Qwen/Qwen3-4B. This Mac always uses its own Qwen3 4B' }), prompt_column: str(), answer_column: str(), system_prompt: opt(str()), max_steps: int(), learning_rate: num(), batch_size: int(), seq_len: int() }),
  async execute({ max_steps, learning_rate, batch_size, seq_len, ...order }) {
    const it = prepare({ ...order, settings: { max_steps, learning_rate, batch_size, seq_len } });
    return say(`Prepared "${it.id}" with ${it.examples} examples. ${connected(it.where) ? 'It can be started with start_training.' : it.where === 'mac' ? `This computer cannot train. ${missing()}.` : 'Prime Intellect is not connected, so it cannot be started yet. The person can connect it on the page Training Providers.'}`);
  },
});
export const Approval = defineSignal({ name: 'groundwork.approval', version: 1, schema: obj({ yes: bool() }) });
const startTraining = defineTool({
  name: 'start_training', description: 'Ask the person to approve a prepared training, then start it. The person sees the question with two buttons.',
  parameters: obj({ training: str() }),
  async execute({ training: id }, api, context) {
    const it = getRun(id);
    if (!connected(it.where)) { throw new Error(it.where === 'mac' ? `This computer cannot train. ${missing()}.` : 'Prime Intellect is not connected. The person can connect it on the page Training Providers. The prepared files stay.'); }
    const answer = await api.readSignal(Approval, 'answer', context);
    if (!answer) {
      await api.details({ question: await question(id) }, context);
      return { kind: 'sleep' as const, signals: [Approval.key('answer')] };
    }
    if (answer.kind !== 'value' || !answer.value.yes) { return say('The person said no. Nothing was started.'); }
    const started = await start(id);
    return say(`Started${started.where === 'prime' ? `. Prime Intellect calls the run ${started.provider_run}` : ' on this Mac'}. The person sees its progress under the step Training, and can use the model under Try it when it is trained. You are not told when it ends.`);
  },
});

// Scores

const scoreModels = defineTool({
  name: 'score_models', description: 'Measure how models do on a dataset: success, cost and time. The person sees the price and two buttons first, and the result under Scoreboard of the dataset. Models answer the test rows of a table, or work on every Harbor task in Docker. In the result, success is a share, and cost (dollars) and seconds are averages for one row or task. Only for a table whose answers are a short list of values, and for Harbor datasets. Takes minutes.',
  parameters: obj({ dataset, models: arr(str(), { description: 'Ids from list_models' }), prompt_column: opt(str({ description: 'Table only: what the model reads' })), answer_column: opt(str({ description: 'Table only: the right answer' })) }),
  async execute(order, api, context) {
    const plan = prepareScores(order), answer = await api.readSignal(Approval, 'answer', context);
    if (!answer) {
      await api.details({ question: plan.question }, context);
      return { kind: 'sleep' as const, signals: [Approval.key('answer')] };
    }
    if (answer.kind !== 'value' || !answer.value.yes) { return say('The person said no. Nothing was measured.'); }
    return { ...show(await score(plan, context.abortSignal)), details: { dataset: order.dataset } };
  },
});
const listModels = defineTool({ name: 'list_models', description: 'The models that score_models can measure, with their list prices in dollars per million tokens. Those that start with "mac/" were trained here.', parameters: obj({}), replay: 'safe', async execute() { return show(candidates()); } });

const all: ReadonlyArray<ToolRegistration> = [
  delegate, readSkill, finishStep, listSystems, searchRecords, countValues, readRecords, listDatasetsTool, createDatasetTool, readRowsTool, importRecordsTool, addRowsTool, updateRowsTool, removeRowsTool, splitRows, profileDataset,
  readTasks, readTaskTool, writeTaskTool, checkTasks, removeTaskTool, readProvider, prepareTraining, startTraining, listModels, scoreModels,
];
export const Tools = defineExtension({ name: 'groundwork', tools: all });
function toolNamed(name: string): ToolRegistration {
  const found = all.find((t) => t.name === name);
  if (!found) { throw new Error(`An agent names the tool "${name}", which does not exist.`); }
  return found;
}

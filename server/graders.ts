import { createHash } from 'node:crypto';
import type { ClassifierAnswer, ClassifierApi, ClassifierModel, ClassifierQuestion } from '@earendil-works/pi-ai';
import { compile, arr } from '@earendil-works/pi-schema';
import { readJson, safeName, writeJson } from './files.ts';
import { modelOf, models } from './models.ts';
import { grader, graderShape, read } from './shapes.ts';
import type { Grader, Question } from './shapes.ts';
import { mine } from './who.ts';

/** A grader says how good a free text is: a decision model reads its prompt, with the text in it, and answers its questions. */
const FILE = () => mine('graders.json'), storedShape = compile(arr(grader)), MOST_QUESTIONS = 10;
export const listGraders = (): Array<Grader> => readJson(FILE(), storedShape) ?? [];
export function graderOf(name: string): Grader { const it = listGraders().find((g) => g.name === name); if (!it) { throw new Error(`There is no grader "${name}".`); } return it; }

/** A decision model picks one of the answers it is given, and writes no text. */
export function decider(id: string): ClassifierModel<ClassifierApi> | undefined { const { provider, modelId } = modelOf(id); return models.getModelOfType('classifier', provider, modelId); }
/** A name with "~" stands for another model each month, and what a free one costs is not what it will cost in use. */
export const deciders = () => models.getModelsOfType('classifier').filter((m) => !m.id.startsWith('~') && m.cost.input > 0).map((m) => ({ id: `${m.provider}/${m.id}`, name: m.name, cost: m.cost }));

function wrongWith(q: Question): string | null {
  if (!q.instructions.trim()) { return 'asks nothing'; }
  if (q.type === 'score' && (q.criteria.length < 2 || q.criteria.length > 10 || q.criteria.some((c) => !c.trim()))) { return 'needs 2 to 10 levels, from the worst to the best'; }
  return q.type === 'choice' && (Object.keys(q.criteria).length < 2 || !Object.hasOwn(q.criteria, q.right)) ? 'needs at least 2 options, and `right` has to be one of them' : null;
}
export function saveGrader(name: string, given: unknown): Grader {
  const it = read(graderShape, given, 'The grader'), questions = Object.entries(it.questions);
  if (it.name !== safeName(name)) { throw new Error('A grader keeps its name.'); }
  if (!decider(it.model)) { throw new Error(`"${it.model}" is not a decision model.`); }
  if (!it.prompt.includes('{generated}')) { throw new Error('The prompt has to say {generated} where the text of the model belongs.'); }
  if (!questions.length || questions.length > MOST_QUESTIONS) { throw new Error(`A grader asks 1 to ${MOST_QUESTIONS} questions.`); }
  for (const [asked, q] of questions) { const wrong = asked.trim() ? wrongWith(q) : 'needs a name'; if (wrong !== null) { throw new Error(`The question "${asked}" ${wrong}.`); } }
  const all = listGraders(), at = all.findIndex((g) => g.name === name);
  writeJson(FILE(), at < 0 ? [...all, it] : all.with(at, it));
  return it;
}
export const removeGrader = (name: string): void => writeJson(FILE(), listGraders().filter((g) => g.name !== name));
/** Changes with everything that can change a grade, so that only grades of the same grader are compared. */
export const markOf = ({ model, prompt, questions }: Grader): string => createHash('sha256').update(JSON.stringify([model, prompt, questions])).digest('hex').slice(0, 16);

/** How good an answer is: a noul counts when it leans to yes, a choice when it is the right one, and a score by its place between the worst level and the best. */
function worth(question: Question, answer: ClassifierAnswer | undefined): number {
  if (question.type === 'noul' && answer?.type === 'bool') { return answer.probability >= 0.5 ? 1 : 0; }
  if (question.type === 'choice' && answer?.type === 'choice') { return answer.choice === question.right ? 1 : 0; }
  if (question.type === 'score' && answer?.type === 'score') { return answer.score / (question.criteria.length - 1); }
  throw new Error('The grader left a question open.');
}
/** The decision model is not told what counts as right. */
function asking(q: Question): ClassifierQuestion {
  const { instructions } = q;
  return q.type === 'noul' ? { type: 'bool', instructions, criteria: q.criteria ?? { true: 'Yes', false: 'No' } } : q.type === 'score' ? { type: 'score', instructions, criteria: q.criteria } : { type: 'choice', instructions, criteria: q.criteria };
}
/** From 0 to 1 for each question. */
export async function grade({ model, prompt, questions }: Grader, asked: string, generated: string, signal?: AbortSignal): Promise<Record<string, number>> {
  const by = decider(model), named = Object.entries(questions);
  if (!by) { throw new Error(`"${model}" is not offered any more.`); }
  // In one go, so that a blank inside of what is filled in stays as it is.
  const text = prompt.replaceAll(/\{(prompt|generated)\}/g, (_, blank: string) => (blank === 'prompt' ? asked : generated));
  const { stopReason, errorMessage, answers } = await models.classify(by, { state: { text }, questions: Object.fromEntries(named.map(([name, q]) => [name, asking(q)])) }, { maxRetries: 4, ...(signal ? { signal } : null) });
  if (stopReason !== 'stop') { throw new Error(errorMessage ?? 'The grader did not answer.'); }
  return Object.fromEntries(named.map(([name, q]) => [name, worth(q, answers[name])]));
}

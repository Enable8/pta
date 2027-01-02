import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { arr, compile, obj, opt, str } from '@earendil-works/pi-schema';
import { readJson, readJsonl, safeName, toJsonl, writeJson } from './files.ts';
import { deleteSandbox, deleteVolume, fileIn, openSandbox, openVolume, putFile } from './sandbox.ts';
import type { Sandbox } from './sandbox.ts';
import { anObject, fieldAt, isObject, read, recordShape, stringIn } from './shapes.ts';
import type { JsonObject, JsonValue, RecordRow } from './shapes.ts';
import { mine } from './who.ts';

/**
 * Records that agents keep lie where the sandboxes are, on one volume for each project, as files that no agent retyped. Here is only
 * which file holds which record. The name of a file is the hash of what the server wrote, so a changed one is noticed.
 */
const FOLDER = '/project';
const home = (chat: string, file: string) => mine('chats', safeName(chat), file);
const keptShape = compile(obj({ system: str(), file: str(), ids: arr(str()) })),
  /** `at`: the provider of the sandboxes. A project stays where its records are. */
  volumeShape = compile(obj({ id: str(), at: opt(str()), sandboxes: arr(str()) }));
const kept = (chat: string) => readJsonl(home(chat, 'kept.jsonl'), keptShape);
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 32);

type Volume = { id: string; at: string };
const opening = new Map<string, Promise<Volume>>();
/** Teammates that open their sandboxes at the same time get the same volume. */
async function volumeOf(chat: string): Promise<Volume> {
  const file = home(chat, 'volume.json'),
    known = readJson(file, volumeShape);
  if (known) {
    return { id: known.id, at: known.at ?? 'daytona' };
  }
  const going =
    opening.get(file) ??
    (async () => {
      const volume = await openVolume(`pta-${chat}`);
      writeJson(file, { ...volume, sandboxes: [] });
      return volume;
    })().finally(() => opening.delete(file));
  opening.set(file, going);
  return going;
}
/** A sandbox that has the records of the project. */
export async function openWithRecords(chat: string): Promise<Sandbox> {
  const volume = await volumeOf(chat),
    sandbox = await openSandbox({ ...volume, path: FOLDER }),
    file = home(chat, 'volume.json');
  writeJson(file, { ...volume, sandboxes: [...(readJson(file, volumeShape)?.sandboxes ?? []), sandbox.id] });
  return sandbox;
}
/** Before a project is deleted. Its records go first, because afterwards nobody knows where they are. */
export async function forgetRecords(chat: string): Promise<void> {
  const known = readJson(home(chat, 'volume.json'), volumeShape);
  if (!known) {
    return;
  }
  await Promise.all(known.sandboxes.map((id) => deleteSandbox(id, known.at)));
  await deleteVolume(known.id, known.at);
}

/** `list`: where the items stand in the answer. `id`: the field that names an item. `argument`: what the call was given names it. */
export const keepShape = obj({
  list: opt(
    str({
      description:
        'Where the items stand in the answer, for example "issues" or "data.items". Leave out when the answer is the list or the one item',
    }),
  ),
  id: opt(str({ description: 'The field that names an item, for example "identifier". Its source is then system:id' })),
  argument: opt(
    str({ description: 'Instead of `id`, when the answer is one item: the argument of this call that names it' }),
  ),
});
export interface Keep {
  list?: string | undefined;
  id?: string | undefined;
  argument?: string | undefined;
}
function rowsIn(
  data: JsonValue | undefined,
  text: string,
  tool: string,
  args: JsonObject,
  { list, id, argument }: Keep,
): Array<RecordRow> {
  if (argument !== undefined) {
    const named = args[argument],
      it = list ? fieldAt(data, list) : data;
    if (typeof named !== 'string' && typeof named !== 'number') {
      throw new Error(`This call has no "${argument}" that names the item.`);
    }
    return [{ ...(isObject(it) ? it : { text }), id: String(named), type: tool }];
  }
  if (id === undefined) {
    throw new Error('Say in `keep` which field names an item: `id`.');
  }
  if (data === undefined) {
    throw new Error('The answer is text and not JSON. It can only be kept with `argument`.');
  }
  const it = list ? fieldAt(data, list) : data,
    items = Array.isArray(it) ? it.filter(isObject) : isObject(it) ? [it] : null;
  if (!items) {
    throw new Error(
      `There are no items${list ? ` at "${list}"` : ''} in the answer.${isObject(data) ? ` It has: ${Object.keys(data).join(', ')}.` : ''}`,
    );
  }
  return items.map((item) => {
    const named = fieldAt(item, id);
    if (typeof named !== 'string' && typeof named !== 'number') {
      throw new Error(`The items have no "${id}". They have: ${Object.keys(item).join(', ')}.`);
    }
    return { ...item, id: String(named), type: stringIn(item, 'type') ?? tool };
  });
}
/** Writes what a system answered to the volume, without a model in between. */
export async function keepRecords(
  chat: string,
  sandbox: Sandbox,
  system: string,
  tool: string,
  args: JsonObject,
  answer: { data: JsonValue | undefined; text: string },
  how: Keep,
): Promise<{ kept: number; file: string | null; first: RecordRow | null }> {
  const rows = rowsIn(answer.data, answer.text, tool, args, how);
  if (!rows.length) {
    return { kept: 0, file: null, first: null };
  }
  const text = toJsonl(rows),
    file = `${system}/${hash(text)}.jsonl`,
    index = home(chat, 'kept.jsonl');
  await putFile(sandbox, `${FOLDER}/${file}`, text);
  mkdirSync(dirname(index), { recursive: true });
  appendFileSync(index, toJsonl([{ system, file, ids: rows.map((r) => r.id) }]));
  return { kept: rows.length, file: `${FOLDER}/${file}`, first: rows[0] };
}

const AT_ONCE = 16;
/** The records behind sources such as `linear:ENG-1`, as the system gave them. One that came several times keeps the fields of all. */
export async function recordsOf(
  chat: string,
  sandbox: Sandbox | null,
  sources: ReadonlyArray<string>,
): Promise<Map<string, RecordRow>> {
  const wanted = new Set(sources),
    files = [
      ...new Map(
        kept(chat)
          .filter(({ system, ids }) => ids.some((id) => wanted.has(`${system}:${id}`)))
          .map((it) => [it.file, it]),
      ).values(),
    ],
    here = new Set(files.flatMap(({ system, ids }) => ids.map((id) => `${system}:${id}`)));
  const without = [...wanted].filter((source) => !here.has(source));
  if (without.length) {
    throw new Error(
      `These records were not kept in this project: ${without.slice(0, 5).join(', ')}. Name them as system:id, and get them first with a tool of the system and \`keep\`.`,
    );
  }
  if (!files.length) {
    return new Map();
  }
  if (!sandbox) {
    throw new Error(NOT_OPEN);
  }
  const texts = new Map<string, string>(),
    queue = [...files];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        const text = await fileIn(sandbox, `${FOLDER}/${it.file}`);
        if (!it.file.endsWith(`/${hash(text)}.jsonl`)) {
          queue.length = 0;
          throw new Error(
            `${FOLDER}/${it.file} was changed after it was written, so it proves nothing. Get these records again.`,
          );
        }
        texts.set(it.file, text);
      }
    }),
  );
  const found = new Map<string, RecordRow>();
  for (const { system, file } of files) {
    for (const line of (texts.get(file) ?? '').split('\n').filter(Boolean)) {
      const row = read(recordShape, JSON.parse(line), file),
        source = `${system}:${row.id}`;
      if (wanted.has(source)) {
        found.set(source, { ...found.get(source), ...row });
      }
    }
  }
  return found;
}
export const NOT_OPEN = 'You have no open sandbox. Open one with shell, then call this again.';

/** The parameters of a tool of a system, with `keep` beside them. */
export function withKeep(schema: JsonValue, what: string): JsonObject {
  const it = read(anObject, schema, what),
    properties = it['properties'];
  return {
    ...it,
    type: 'object',
    properties: {
      ...(isObject(properties) ? properties : null),
      keep: read(
        anObject,
        {
          ...keepShape,
          description:
            'Keeps the items of the answer as records of the project, exactly as they come, in a file under /project. Look at one answer without it first',
        },
        what,
      ),
    },
  };
}

import { arr, compile, obj, str } from '@earendil-works/pi-schema';
import { readJsonlText, toJsonl } from './files.ts';
import { fileIn, putFile, runIn } from './sandbox.ts';
import type { Sandbox } from './sandbox.ts';

/**
 * A dataset as a folder in the sandbox of one agent. The files travel as a list of paths and contents and not as an
 * archive, so what comes back can hold no links, and this server decides about each path before it writes.
 */
export type Files = Map<string, Buffer>;
const HOME = '/tmp/datasets',
  packed = compile(obj({ path: str(), data: str() })),
  names = compile(arr(str()));
export const folderOf = (name: string): string => `${HOME}/${name}`;
const travels = (name: string) => `${HOME}/.${name}.jsonl`;
export const pack = (files: Files): string =>
  toJsonl([...files].map(([path, bytes]) => ({ path, data: bytes.toString('base64') })));
export const unpack = (text: string): Files =>
  new Map(
    readJsonlText(text, packed, 'What came from the sandbox').map(({ path, data }) => [
      path,
      Buffer.from(data, 'base64'),
    ]),
  );

/** What was in the folder before goes to `<folder>.old`, so nobody loses work by mounting again. */
export const OPEN = `import base64, json, os, shutil, sys
folder, file = sys.argv[1:]
shutil.rmtree(folder + '.old', ignore_errors=True)
if os.path.exists(folder): os.rename(folder, folder + '.old')
os.makedirs(folder)
for line in open(file):
    it = json.loads(line)
    path = os.path.join(folder, it['path'])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as out: out.write(base64.b64decode(it['data']))
os.remove(file)
`;
export const CLOSE = `import base64, json, os, sys
folder, file, *wanted = sys.argv[1:]
paths = []
for name in json.loads(wanted[0]):
    top = os.path.join(folder, name)
    if os.path.islink(top): sys.exit('Links are not allowed: ' + name)
    if os.path.isfile(top): paths.append(top)
    for at, folders, files in os.walk(top):
        for one in folders + files:
            if os.path.islink(os.path.join(at, one)): sys.exit('Links are not allowed: ' + os.path.relpath(os.path.join(at, one), folder))
        paths += [os.path.join(at, one) for one in files]
with open(file, 'w') as out:
    for path in sorted(paths):
        with open(path, 'rb') as one: out.write(json.dumps({'path': os.path.relpath(path, folder), 'data': base64.b64encode(one.read()).decode()}) + '\\n')
`;
async function python(sandbox: Sandbox, script: string, ...args: Array<string>): Promise<void> {
  const said = await runIn(sandbox, `python3 - ${args.map((a) => `'${a}'`).join(' ')} <<'PTA'\n${script}PTA`, 120);
  if (!/^Exit code 0\b/.test(said)) {
    throw new Error(`The files could not be moved. ${said.slice(0, 1000)}`);
  }
}
export async function putFolder(sandbox: Sandbox, name: string, files: Files): Promise<void> {
  await putFile(sandbox, travels(name), pack(files));
  await python(sandbox, OPEN, folderOf(name), travels(name));
}
/** Only the files and folders with these names: what else an agent left there does not belong to the dataset. */
export async function takeFolder(sandbox: Sandbox, name: string, wanted: ReadonlyArray<string>): Promise<Files> {
  if (!names.check(wanted) || wanted.some((w) => !/^[\w.]+$/.test(w))) {
    throw new Error('These names cannot be asked for.');
  }
  await python(sandbox, CLOSE, folderOf(name), travels(name), JSON.stringify(wanted));
  return unpack(await fileIn(sandbox, travels(name)));
}

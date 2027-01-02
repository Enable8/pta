import { compile, num, arr, nullable, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import type { Box, Provider } from './sandbox.ts';
import { anObject, open, read, stringIn } from './shapes.ts';

const API = 'https://api.daytona.com',
  CORES = 1,
  GIB = 2;
/** Minutes until it is deleted, and minutes without a command. Daytona keeps both, so it also ends when this server is gone. */
const MINUTES = 60,
  IDLE = 15;
/** List prices from daytona.com/pricing on 28 December 2026, dollars per hour. It cannot use more than its limits, and its disk is free. */
const DOLLARS = CORES * 0.0706 + GIB * 0.0113;
/** List price of a volume, dollars for a GiB and month. */
const KEPT_DOLLARS = 0.08;
const at = (...path: Array<string>) => [API, ...path.map(encodeURIComponent)].join('/'),
  within = ({ id, url }: Box, what: string) => `${url}/${encodeURIComponent(id)}/${what}`;

const ask = (key: string, url: string, method = 'GET', body?: unknown, seconds = 30, form?: FormData) =>
  fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(body === undefined ? null : { 'content-type': 'application/json' }),
    },
    ...(form ? { body: form } : body === undefined ? null : { body: JSON.stringify(body) }),
    redirect: 'error',
    signal: AbortSignal.timeout(seconds * 1000),
  });

const createdShape = compile(obj({ id: str(), toolbox_proxy_url: str() }, open)),
  stateShape = compile(obj({ status: str() }, open)),
  volumeShape = compile(obj({ id: str() }, open));
const ranShape = compile(
  obj(
    {
      state: str(),
      exitCode: opt(nullable(num())),
      reason: opt(nullable(str())),
      logs: opt(nullable(obj({ frames: arr(obj({ data: str() }, open)) }, open))),
    },
    open,
  ),
);
async function answer<T>(response: Response, shape: Validator<T>): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      `Daytona: ${(anObject.check(body) ? stringIn(body, 'message') : undefined) ?? 'no reason given'} (${response.status})`,
    );
  }
  return read(shape, body, 'The answer of Daytona');
}

/** One that is gone already is as good as deleted. */
const gone = async (response: Response) => {
  if (!response.ok && response.status !== 404) {
    await answer(response, anObject);
  }
};

export const DAYTONA: Provider = {
  id: 'daytona',
  name: 'Daytona',
  logo: 'daytona.png',
  keys: 'https://app.daytona.com/dashboard/keys',
  env: 'DAYTONA_API_KEY',
  about: 'A shell for each agent, away from this computer',
  price: `at most $${DOLLARS.toFixed(2)} an hour, $${KEPT_DOLLARS.toFixed(2)} per GB a month for kept records, $100 free to start`,
  dollars: DOLLARS,
  check: async (key) => (await ask(key, at('api-keys', 'current'))).status,
  async open(key, volume) {
    const { id, toolbox_proxy_url: url } = await answer(
      await ask(key, at('sandboxes'), 'POST', {
        cpu: 0.5,
        cores_max: CORES,
        memory_mib: 1024,
        memory_max_mib: GIB * 1024,
        persistent: false,
        labels: { app: 'pta' },
        create_timeout_seconds: 120,
        lifecycle_policy: {
          timeout_seconds: MINUTES * 60,
          on_timeout: 'delete',
          idle_expiry_seconds: IDLE * 60,
          on_idle_timeout: 'delete',
        },
        ...(volume ? { volumes: [{ volume: volume.id, mount_path: volume.path }] } : null),
      }),
      createdShape,
    );
    try {
      // The key goes along to this address.
      if (!url.startsWith('https://')) {
        throw new Error('Daytona named an address that is not encrypted.');
      }
      const { status } = await answer(
        await ask(key, `${at('sandboxes', id)}?wait=running&timeout_ms=60000`, 'GET', undefined, 70),
        stateShape,
      );
      if (status !== 'running') {
        throw new Error(`The sandbox did not start. Daytona says: ${status}.`);
      }
    } catch (error) {
      await ask(key, at('sandboxes', id), 'DELETE').catch(() => null);
      throw error;
    }
    return { id, url };
  },
  async isOpen(key, { id }) {
    const response = await ask(key, at('sandboxes', id));
    return response.status !== 404 && (await answer(response, stateShape)).status === 'running';
  },
  async run(key, box, command, seconds) {
    const most = seconds * 1000,
      { state, exitCode, reason, logs } = await answer(
        await ask(
          key,
          within(box, `processes?waitMs=${most + 2000}&logs=text`),
          'POST',
          { shellCommand: command, timeoutMs: most },
          seconds + 15,
        ),
        ranShape,
      );
    return {
      end: state !== 'terminal' ? 'running' : reason === 'timed_out' ? 'stopped' : (exitCode ?? null),
      text: logs?.frames.map((f) => f.data).join('') ?? '',
    };
  },
  async read(key, box, path, most) {
    const response = await ask(
      key,
      within(box, `files/download?path=${encodeURIComponent(path)}`),
      'GET',
      undefined,
      120,
    );
    if (!response.ok) {
      await answer(response, anObject);
    }
    const parts: Array<Uint8Array> = [];
    let bytes = 0;
    for await (const part of response.body ?? []) {
      bytes += part.length;
      if (bytes > most) {
        return null;
      }
      parts.push(part);
    }
    return Buffer.concat(parts).toString('utf8');
  },
  async write(key, box, path, text) {
    const form = new FormData();
    form.append('file', new Blob([text]), 'file');
    const response = await ask(
      key,
      within(box, `files/upload?path=${encodeURIComponent(path)}`),
      'POST',
      undefined,
      120,
      form,
    );
    if (!response.ok) {
      await answer(response, anObject);
    }
  },
  async remove(key, id) {
    const there = await ask(key, at('sandboxes', id));
    if (there.status === 404 || (await answer(there, stateShape)).status === 'deleted') {
      return;
    }
    await gone(await ask(key, at('sandboxes', id), 'DELETE'));
  },
  /** A bucket one, because there every sandbox sees the same files at once. */
  async openVolume(key, name) {
    const made = await ask(key, at('volumes'), 'POST', { name, type: 'bucket' });
    // Made before, and this server ended before it could note the id.
    return (await answer(made.status === 409 ? await ask(key, at('volumes', name)) : made, volumeShape)).id;
  },
  async removeVolume(key, id) {
    // It takes a few seconds until Daytona has let go of the sandboxes that had it.
    for (let turn = 0; turn < 10; turn++) {
      const response = await ask(key, at('volumes', id), 'DELETE');
      if (response.status !== 409) {
        return gone(response);
      }
      await new Promise((later) => {
        setTimeout(later, 2000);
      });
    }
    throw new Error('Daytona has not let go of the records of this project yet. Delete it again in a minute.');
  },
};

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Provider } from './sandbox.ts';
import { messageOf } from './shapes.ts';

/**
 * Sandboxes in Docker on this computer. A container gets no files and no keys of it. It has internet, but what stands in
 * private networks is closed to it, because there it would reach the servers of this computer, and this app among them.
 */
const IMAGE = `FROM python:3.13-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git iptables jq && rm -rf /var/lib/apt/lists/* && useradd --create-home agent && install -d -o agent -g agent /project
USER agent
WORKDIR /home/agent
`;
const TAG = `pta-sandbox:${createHash('sha256').update(IMAGE).digest('hex').slice(0, 12)}`;
/** Set from outside with rights that the container itself does not have, so nothing in it can take it back. Names are still looked up. */
const CLOSE = `iptables -A OUTPUT -o lo -j ACCEPT
for server in $(sed -n 's/^nameserver //p' /etc/resolv.conf); do
  for kind in udp tcp; do iptables -A OUTPUT -d "$server" -p $kind --dport 53 -j ACCEPT; done
done
for net in 10.0.0.0/8 100.64.0.0/10 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16; do iptables -A OUTPUT -d $net -j REJECT; done`;
/** Seconds until a container ends by itself, also when this server is gone. */
const LIFE = 3600,
  MOST_OUTPUT = 5_000_000;
/** The command comes as a file, since it can be long. What it prints goes to one too, so a program it leaves behind holds nothing up. */
const RUN = `at=$(mktemp -d) && cat > "$at/do"
timeout -k 2 "$1" bash "$at/do" > "$at/out" 2>&1 < /dev/null
code=$?
head -c ${MOST_OUTPUT} "$at/out"
rm -rf "$at"
exit $code`;

/** `code` is null when Docker itself could not be asked. */
const ask = (args: ReadonlyArray<string>, seconds = 30, given = '', most = MOST_OUTPUT * 2) =>
  new Promise<{ code: number | null; out: string; said: string }>((done) => {
    const child = execFile('docker', [...args], { timeout: seconds * 1000, maxBuffer: most }, (error, out, said) => {
      const code = error ? error.code : 0;
      done({
        code: typeof code === 'number' ? code : null,
        out,
        // A command that fails without a word is no fault of Docker.
        said: said.trim() || (typeof code === 'number' ? '' : messageOf(error)),
      });
    });
    child.stdin?.on('error', () => undefined).end(given);
  });
async function done(...given: Parameters<typeof ask>): Promise<string> {
  const { code, out, said } = await ask(...given);
  if (code !== 0) {
    throw new Error(`Docker: ${said.slice(-1000)}`);
  }
  return out;
}
async function ready(): Promise<void> {
  // Without a server it can still end well and name no version.
  const { code, out, said } = await ask(['version', '--format', '{{.Server.Version}}'], 10);
  if (!/^\d/.test(out)) {
    throw new Error(
      code === null && said.includes('ENOENT') ? 'Install Docker first.' : 'Docker does not run. Start it first.',
    );
  }
}
let building: Promise<unknown> | null = null;
/** Made once, which takes about a minute. */
async function image(): Promise<void> {
  if ((await ask(['image', 'inspect', TAG])).code !== 0) {
    await (building ??= done(['build', '--quiet', '--tag', TAG, '-'], 900, IMAGE).finally(() => {
      building = null;
    }));
  }
}
const isGone = (said: string) => /no such/i.test(said);

export const DOCKER: Provider = {
  id: 'docker',
  name: 'Docker',
  logo: 'docker.svg',
  keys: 'https://docs.docker.com/get-started/get-docker/',
  env: '',
  here: true,
  about: 'A shell for each agent, on this computer',
  price: 'Free',
  dollars: 0,
  async check() {
    await ready();
    await image();
    return 200;
  },
  async open(_, volume) {
    await ready();
    await image();
    const id = (
      await done([
        'run',
        '--detach',
        '--rm',
        '--init',
        '--label=app=pta',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        '--sysctl=net.ipv6.conf.all.disable_ipv6=1',
        '--memory=2g',
        '--memory-swap=2g',
        '--cpus=1',
        '--pids-limit=512',
        ...(volume ? [`--mount=type=volume,source=${volume.id},target=${volume.path}`] : []),
        TAG,
        'sleep',
        String(LIFE),
      ])
    ).trim();
    try {
      await done(['exec', '--privileged', '--user', '0', id, 'sh', '-ec', CLOSE]);
    } catch (error) {
      await ask(['rm', '--force', id]);
      throw error;
    }
    return { id, url: '' };
  },
  async isOpen(_, { id }) {
    const { code, out, said } = await ask(['inspect', '--type', 'container', '--format', '{{.State.Running}}', id]);
    if (code !== 0 && !isGone(said)) {
      await ready();
      throw new Error(`Docker: ${said}`);
    }
    return out.trim() === 'true';
  },
  async run(_, { id }, command, seconds) {
    const start = performance.now(),
      { code, out, said } = await ask(
        ['exec', '--interactive', id, 'bash', '-c', RUN, '-', String(seconds)],
        seconds + 15,
        command,
      );
    // What the command says is in `out`. This comes from Docker.
    if (code === null || (code !== 0 && said && !out)) {
      throw new Error(`Docker: ${said.slice(-1000)}`);
    }
    return {
      end: (code === 124 || code === 137) && performance.now() - start >= seconds * 1000 ? 'stopped' : code,
      text: out,
    };
  },
  async read(_, { id }, path, most) {
    const text = await done(['exec', id, 'head', '-c', String(most + 1), '--', path], 120, '', most + 2);
    return Buffer.byteLength(text) > most ? null : text;
  },
  async write(_, { id }, path, text) {
    await done(
      ['exec', '--interactive', id, 'sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', '-', path],
      120,
      text,
    );
  },
  async remove(_, id) {
    const { code, said } = await ask(['rm', '--force', id]);
    if (code !== 0 && !isGone(said)) {
      throw new Error(`Docker: ${said}`);
    }
  },
  async openVolume(_, name) {
    await ready();
    return (await done(['volume', 'create', '--label', 'app=pta', name])).trim();
  },
  async removeVolume(_, id) {
    await ready();
    await done(['volume', 'rm', '--force', id]);
  },
};

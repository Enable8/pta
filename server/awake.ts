import { spawn } from 'node:child_process';
import { atWork } from './chats.ts';
import { listRuns } from './training.ts';
import { everyone } from './who.ts';

/** Whether a sleeping Mac would hold something up. Prime Intellect trains without us. */
export const needed = async (): Promise<boolean> =>
  (
    await Promise.all(
      everyone(async () => listRuns().some((r) => r.status === 'running' && r.where !== 'prime') || (await atWork())),
    )
  ).some(Boolean);
/** Called every minute. Each hold lasts two and ends by itself, so nothing keeps the Mac awake after a crash, and a loop can go from one training to the next. */
export async function stayAwake(): Promise<void> {
  if (process.platform === 'darwin' && (await needed())) {
    spawn('caffeinate', ['-i', '-t', '120'], { stdio: 'ignore' })
      .on('error', () => undefined)
      .unref();
  }
}

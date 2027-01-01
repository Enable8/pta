import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Hono } from 'hono';
import { DATA, readJson, writeJson } from './files.ts';
import type { openLogin } from './login.ts';
import { read, signInShape, texts } from './shapes.ts';
import { LOGINS } from './who.ts';

/** The secret between the desktop app and the server it started. Without it nobody gets the login that is kept here. */
const SECRET = process.env['PTA_APP'] ?? '',
  FILE = join(DATA, 'app-login.json');
const isApp = (headers: Headers) => SECRET !== '' && headers.get('x-pta-app') === SECRET;
let cookie = readJson(FILE, texts)?.['cookie'] ?? '',
  waiting = false;

/** Who asks: a browser shows its cookie, and for the app it is the one kept here. */
export const headersOf = ({ headers }: Request): Headers => (isApp(headers) ? new Headers({ cookie }) : headers);

/** Google and GitHub let people sign in only in a browser. So the app opens one, and the login that comes back is kept for the app. */
export function signInFor(app: Hono, login: Awaited<ReturnType<typeof openLogin>>, home: string): void {
  app.post('/api/app/sign-in', (c) => {
    if (!isApp(c.req.raw.headers)) {
      return c.json({ error: 'Not allowed.' }, 403);
    }
    waiting = true;
    return c.json({});
  });
  app.post('/api/app/sign-out', async (c) => {
    if (!isApp(c.req.raw.headers)) {
      return c.json({ error: 'Not allowed.' }, 403);
    }
    await login.api.signOut({ headers: headersOf(c.req.raw) }).catch(() => undefined);
    cookie = '';
    rmSync(FILE, { force: true });
    return c.json({});
  });
  app.get('/app/sign-in/:provider', async (c) => {
    const provider = LOGINS.find((id) => id === c.req.param('provider'));
    if (!waiting || !provider) {
      return c.text('Start this from the app.', 400);
    }
    const answer = await login.api.signInSocial({
      body: { provider, callbackURL: `${home}/app/signed-in` },
      headers: c.req.raw.headers,
      asResponse: true,
    });
    const { url } = read(signInShape, await answer.json(), 'The answer of the login');
    const headers = new Headers({ location: url });
    for (const it of answer.headers.getSetCookie()) {
      headers.append('set-cookie', it);
    }
    return new Response(null, { status: 302, headers });
  });
  app.get('/app/signed-in', async (c) => {
    // Only an app that asked gets the login, and only once.
    if (!waiting || !(await login.api.getSession({ headers: c.req.raw.headers }))) {
      return c.text('Signing in did not work. Start it again from the app.', 400);
    }
    waiting = false;
    // Cookies do not look at the port, so those of other programs on this computer come along. They are not ours to keep.
    cookie = (c.req.header('cookie') ?? '')
      .split('; ')
      .filter((it) => it.startsWith('better-auth.'))
      .join('; ');
    writeJson(FILE, { cookie }, 0o600);
    return c.text('You are signed in. Go back to PTA.');
  });
}

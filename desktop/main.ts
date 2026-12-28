import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { BrowserWindow, app, dialog, shell } from 'electron';

/** Groundwork as an app: it starts the server on the Node inside Electron, and shows its pages in a window. */
const ROOT = resolve(import.meta.dirname, '..'), SECRET = randomUUID();

/** The only port that Google sends people back to, because it is registered there. */
const PORT = 4320;
const isFree = (port: number): Promise<boolean> => new Promise((done) => {
  const probe = createServer().once('error', () => done(false));
  probe.listen(port, '127.0.0.1', () => { probe.close(() => done(true)); });
});

async function start(): Promise<void> {
  // Two servers would also work on the same data at the same time.
  if (!(await isFree(PORT))) { dialog.showErrorBox('Groundwork is already running', `Something else uses port ${PORT}, most likely "npm start". Stop it, then open the app again.`); app.quit(); return; }
  const home = `http://127.0.0.1:${PORT}`;
  // The server ends when its input closes, so it never outlives the app, not even after a crash.
  const server = spawn(process.execPath, [join(ROOT, 'server/main.ts')], { cwd: ROOT, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(PORT), GROUNDWORK_APP: SECRET }, stdio: ['pipe', 'inherit', 'pipe'] });
  let said = '';
  server.stderr.setEncoding('utf8').on('data', (text: string) => { process.stderr.write(text); said = (said + text).slice(-1500); });
  server.once('exit', () => { dialog.showErrorBox('The server of Groundwork stopped', said); app.quit(); });
  app.once('will-quit', () => { server.removeAllListeners('exit'); server.stdin.end(); });
  for (;;) {
    try { await fetch(`${home}/api/account`); open(home); return; } catch { await new Promise((next) => { setTimeout(next, 100); }); }
  }
}
const outside = (url: string): void => { if (/^https?:/.test(url)) { void shell.openExternal(url); } };

function open(home: string): void {
  const window = new BrowserWindow({ width: 1280, height: 820, minWidth: 900, minHeight: 560, title: 'Groundwork', autoHideMenuBar: true }), { webContents } = window;
  webContents.session.webRequest.onBeforeSendHeaders({ urls: [`${home}/*`] }, ({ requestHeaders }, go) => go({ requestHeaders: { ...requestHeaders, 'x-groundwork-app': SECRET } }));
  webContents.on('will-navigate', (event) => { if (new URL(event.url).origin !== home) { event.preventDefault(); outside(event.url); } });
  // Links open in the browser of the person. An empty window is the login of a connector: the browser gets its page, and closing the window gives up.
  webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank') { return { action: 'allow', overrideBrowserWindowOptions: { width: 360, height: 140, parent: window, resizable: false, minimizable: false, fullscreenable: false, autoHideMenuBar: true } }; }
    outside(url);
    return { action: 'deny' };
  });
  webContents.on('did-create-window', (login) => {
    login.webContents.on('will-navigate', (event) => { event.preventDefault(); outside(event.url); });
    void login.webContents.executeJavaScript(`document.title = 'Groundwork'; document.body.style = 'font: 14px system-ui; padding: 16px; color-scheme: light dark'; document.body.textContent = 'Finish in your browser. Close this window to stop.';`);
  });
  void window.loadURL(home);
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { const [window] = BrowserWindow.getAllWindows(); window?.restore(); window?.focus(); });
  app.on('window-all-closed', () => app.quit());
  // Not awaited here: Electron gets ready only after this file has run to its end.
  void app.whenReady().then(start);
} else { app.quit(); }

import { letters } from './letters.js';
import { clamp, hex, pixels, rng, still } from './pixels.js';

export const PILLS = [['writes like you', 'Write emails the way I write them'], ['checks invoices', 'Check every invoice against its order'], ['answers customers', 'Answer customers the way our team does'], ['sums up messages', 'Sum up long messages in three lines'], ['spots bad code', 'Tell whether a code change is malicious']];
const rnd = Math.round;

/** "A model that ..." in our own letters. The second line changes on its own, and follows what is typed or picked. */
export function headline(root) {
  const HOT = hex(root.dataset.hot ?? '#d9570a'), q = rng(9); let dots = [], since = 0, phrase = '', now = 0, turn = 0, typed = '';
  const says = root.querySelector('.says'), INK = hex(root.dataset.ink ?? '#112f49'), LONGEST = 124, LINE = 14; let first = [];
  const cell = () => { const d = devicePixelRatio || 1; return Math.max(1, Math.floor(Math.min(says.clientWidth / LONGEST, innerHeight < 700 ? 3.5 : innerHeight < 900 ? 4 : 5) * d) / d); }, tall = () => { says.style.height = (LINE + 13) * cell() + 'px'; };
  tall(); addEventListener('resize', tall);
  const set = (str, at) => { phrase = str; const to = letters(str, word.w, LINE), old = dots, n = Math.max(to.length, old.length); since = now; dots = Array.from({ length: n }, (_, i) => { const a = old[Math.floor(i * old.length / n)], b = to[Math.floor(i * to.length / n)]; return { x: a ? a.tx : b[0], y: a ? a.ty : b[1] - 8, tx: b[0], ty: b[1], wait: at ? -1 : b[0] / word.w * .24 + q() * .08, hop: (q() - .5) * 18 }; }); };
  const word = pixels(says.firstElementChild, cell, (w) => { first = letters('A model that', w, 0); if (phrase) set(phrase, true); }, (t) => { now = t; word.clear(); for (const [x, y] of first) word.px(x, y, INK); for (const d of dots) { const u = still ? 1 : clamp((t - since - d.wait) / .32), e = 1 - (1 - u) ** 3; word.px(rnd(d.x + (d.tx - d.x) * e), rnd(d.y + (d.ty - d.y) * e + Math.sin(e * Math.PI) * d.hop), HOT); } });
  const guess = (v) => PILLS.findIndex(([, t]) => t === v) + 1 || (/writ|like me/i.test(v) ? 1 : /invoice|bill|order/i.test(v) ? 2 : /customer|support|ticket|answer/i.test(v) ? 3 : /sum|short|notes/i.test(v) ? 4 : /code|malicious|bug/i.test(v) ? 5 : 0), next = () => { const n = typed ? guess(typed) : turn % PILLS.length + 1, str = n ? PILLS[n - 1][0] : 'learns your job'; if (str !== phrase) set(str); word.repaint(); };
  word.start(); next(); const timer = still ? 0 : setInterval(() => { if (!typed && !document.hidden) { turn++; next(); } }, 2600);
  return { typed: (v) => { typed = v; next(); }, stop: () => { word.stop(); clearInterval(timer); removeEventListener('resize', tall); } };
}

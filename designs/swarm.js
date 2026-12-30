// One simulated run that all three pages show in their own way.
const INK = hex('#343b45'), GREY = hex('#b4b8bf'), SOFT = hex('#dfe1e4'), YOU = hex('#ee7a1f'), HOT = hex('#ffb066'), PAPER = hex('#ffffff'), DARK = hex('#15181d');
const JOB = new URLSearchParams(location.search).get('job') || 'Check every invoice against its order';
const AGENTS = { lead: ['Lead', 'Plans the work'], connect: ['Connectors', 'Opens your systems'], collect: ['Collector', 'Gathers the data'], review: ['Reviewer', 'Cleans the data'], bench: ['Benchmark', 'Writes the test'], infer: ['Inference', 'Runs the models'], gpu: ['GPU', 'Finds the machines'], train: ['Trainer', 'Trains your model'] }, IDS = Object.keys(AGENTS);
// who, from, for how long, what it says, what it leaves behind, how many, who gets it
const ASK = 21, END = 37, PLAN = [
  ['lead', 0, 3, 'Turning your prompt into a plan', 'Plan ready', 0, ['connect', 'bench', 'gpu']],
  ['connect', 3, 4, 'Opening Gmail, SAP and Slack, read only', '3 systems open', 3, ['collect']],
  ['bench', 3.4, 8, 'Writing test cases with right answers', '120 test cases', 120, ['infer']],
  ['gpu', 3.8, 6.5, 'Comparing price and speed of 4 providers', 'GPU found', 4, ['train']],
  ['collect', 7, 10, 'Gathering real examples', '1,240 examples', 1240, ['review']],
  ['review', 9.4, 11, 'Removing private data, copies and mistakes', '1,086 examples kept', 1086, ['train']],
  ['infer', 11.4, 8, 'Giving 4 of today’s models the test', '4 models tested', 480, ['lead']],
  ['train', ASK, 9, 'Training on your examples', 'Model trained', 0, ['infer']],
  ['infer', ASK + 9, 4.5, 'Giving your model the same test', 'Same test done', 120, ['lead']],
  ['lead', ASK + 13.5, 2.5, 'Putting the results side by side', 'Results ready', 0, []]].map(([id, s, d, say, out, n, to]) => ({ id, s, e: s + d, say, out, n, to }));
const nameOf = (id) => AGENTS[id][0], fmt = (n) => Math.round(n).toLocaleString('en-US');
let T = still ? ASK : 0, yes = false, asked = false;
function stateOf(id) {
  const mine = PLAN.filter((p) => p.id === id), now = mine.find((p) => T >= p.s && T < p.e && (p.s < ASK || yes)), last = mine.filter((p) => T >= p.e).at(-1), next = mine.find((p) => p !== now && p.s >= T);
  if (now) { const p = (T - now.s) / (now.e - now.s); return { mode: 'work', p, say: now.say, count: now.n > 9 ? fmt(now.n * p) : id === 'train' ? Math.floor(p * 100) + '%' : '', task: now }; }
  if (next && !last) { const from = PLAN.findLast((p) => p.to.includes(id) && p.e <= next.s + .01 && T < p.e) ?? PLAN.find((p) => p.to.includes(id)); return { mode: 'wait', p: 0, say: id === 'train' && T >= ASK - .5 ? 'Waits for your yes' : 'Waits for ' + nameOf(from.id), count: '' }; }
  return { mode: 'done', p: 1, say: last?.out ?? '', count: '', task: last };
}
/** The head of an agent: 19 wide, 15 high, plus what it holds. (x, y) is the middle of its lower edge. */
const TOOLS = { lead: ['####.', '#..#.', '####.', '#....', '#....', '#....'], connect: ['.#.#.', '.#.#.', '#####', '#####', '.###.', '..#..'], collect: ['#####', '#...#', '#####', '#...#', '#...#', '#####'], review: ['.##..', '#..#.', '#..#.', '.##..', '...#.', '....#'], bench: ['#####', '#...#', '#.#.#', '##..#', '#...#', '#####'], infer: ['..##.', '.##..', '####.', '..##.', '.##..', '.#...'], gpu: ['.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.....'], train: ['..#..', '.###.', '#####', '#.#.#', '##.##', '.###.'] };
function bot(s, x, y, id, mode, t, look = 0) {
  x = Math.round(x); y = Math.round(y - (mode === 'work' ? Math.abs(Math.sin(t * 5 + x)) * 1.4 : 0)); const off = mode === 'wait', line = off ? GREY : INK;
  for (let j = 0; j < 14; j++) for (let i = -10; i <= 10; i++) { const u = Math.abs(i) / 10.5, v = Math.abs(j - 6.5) / 7.5; if (u ** 5 + v ** 5 > 1) continue; const edge = u ** 5 + v ** 5 > .62; s.px(x + i, y - 14 + j, edge || bayer(x + i, y + j) < (i + 6) / 26 + (j - 7) / 40 ? line : PAPER); }
  for (let j = 0; j < 7; j++) for (let i = -7; i <= 7; i++) if (!((j === 0 || j === 6) && Math.abs(i) === 7)) s.px(x + i, y - 11 + j, off ? GREY : DARK);
  const lx = Math.round(look * 2 + (mode === 'work' ? Math.sin(t * 2 + x) : 0)), eye = off ? PAPER : YOU, blink = !still && (t + x) % 3.7 < .12; for (const e of [-4, 3]) for (let i = 0; i < 2; i++) { if (off || blink) s.px(x + e + i, y - 7, eye); else if (mode === 'done') { s.px(x + e + i, y - 9, eye); s.px(x + e + (i ? 2 : -1), y - 8, eye); } else for (let j = 0; j < 3; j++) s.px(x + e + i + lx, y - 9 + j, eye); }
  for (let j = 0; j < 3; j++) s.px(x, y - 17 + j, line); const lit = mode === 'work' ? Math.sin(t * 8 + x) > -.2 : mode === 'ask'; for (const [a, b] of [[0, -18], [-1, -19], [0, -19], [1, -19], [0, -20]]) s.px(x + a, y + b, lit ? YOU : line);
  TOOLS[id].forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') s.px(x + 13 + i, y - 8 + j, off ? GREY : YOU); }));
}
/** The model: a cube that closes from the ground up. */
function cube(s, x, base, C, built, tall = 1.1) {
  x = Math.round(x); base = Math.round(base); const full = Math.round(C * tall), H = Math.round(full * built), top = base - H;
  if (built < .99) { for (let i = -C; i <= C; i += 2) { s.px(x + i, base - full - (C - Math.abs(i)) / 2, GREY); s.px(x + i, base - full + (C - Math.abs(i)) / 2, GREY); s.px(x + i, base + (C - Math.abs(i)) / 2, GREY); } for (let k = 0; k < full; k += 2) { s.px(x - C, base - k, GREY); s.px(x + C, base - k, GREY); s.px(x, base + C / 2 - k, GREY); } }
  if (H > 0) for (let i = -C; i <= C; i++) { const e = Math.abs(i) / 2; for (let k = 0; k < H; k++) { const Y = Math.floor(base + C / 2 - e - k); if (bayer(x + i, Y) < (i < 0 ? .48 : .88)) s.px(x + i, Y, INK); else s.px(x + i, Y, PAPER); } const a = Math.ceil(top - C / 2 + e), b = Math.floor(top + C / 2 - e); for (let Y = a; Y <= b; Y++) s.px(x + i, Y, e + Math.abs(Y - top) < C * .27 ? YOU : bayer(x + i, Y) < .16 || Y === a || Y === b ? INK : PAPER); }
}
const rect = (s, x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.px(Math.round(x) + i, Math.round(y) + j, c); };
const packet = (s, x, y, big) => rect(s, x - (big ? 2 : 1), y - (big ? 2 : 1), big ? 4 : 2, big ? 4 : 2, YOU);
const built = () => T < ASK ? 0 : clamp((T - ASK) / 9);
/** Header, the one question, and the clock. draw(states) runs whenever words may have changed. */
function run(draw) {
  $('#head').innerHTML = '<div><h1></h1><p id="sum"></p></div><span class="sample">Sample run</span><button type="button" id="again">Replay</button>'; $('#head h1').textContent = JOB; document.title = JOB;
  const ask = $('#ask'), reset = () => { T = 0; yes = asked = false; }; $('#again').onclick = reset; let last = performance.now(), mode = '';
  const show = (m) => { if (m === mode) return; mode = m; ask.hidden = !m; if (m === 'ask') ask.innerHTML = '<b>Start training?</b><p>1,086 examples are ready. About $18 and 40 minutes at Fireworks.</p><div><button type="button" class="go" id="yes">Yes, train it</button><button type="button" class="no" id="no">Not now</button></div>';
    if (m === 'later') ask.innerHTML = '<b>Everything is kept.</b><p>Nothing was spent. Start training whenever you like.</p><div><button type="button" class="go" id="yes">Train it now</button></div>';
    if (m === 'end') ask.innerHTML = '<b>Your model is ready.</b><p>It took the same test as today’s models. See them side by side.</p><div><button type="button" class="go" id="try">Try your model</button></div>';
    if ($('#yes')) $('#yes').onclick = () => { yes = true; }; if ($('#no')) $('#no').onclick = () => show('later'); if ($('#try')) $('#try').onclick = () => { $('#try').textContent = 'This is a design preview'; }; };
  const beat = () => { const now = performance.now(), dt = Math.min(.25, (now - last) / 1000); last = now; if (!document.hidden) T = Math.min(yes ? END : ASK, T + dt); if (T >= ASK && !yes) { if (mode !== 'later') show('ask'); } else show(T >= END ? 'end' : '');
    const st = Object.fromEntries(IDS.map((id) => [id, stateOf(id)])), busy = IDS.filter((i) => st[i].mode === 'work').length; $('#sum').textContent = T >= END ? 'All agents are done' : !yes && T >= ASK ? 'Waiting for you' : `${busy} of 8 agents at work`; draw(st); };
  beat(); setInterval(beat, 80);
}

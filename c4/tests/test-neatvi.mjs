// test-neatvi.mjs -- make test-neatvi (README.md here): script.mjs's keys to
// gcc's vi under a pty (hostvi.py) and to C4IX's /bin/vi in each of C4IX's
// terminals, whose screens must be gcc's at each step:
//   page      the page's console: C4IX on libjs, its output through
//             src/c4bb/web/panels.js's Terminal
//   desktop   the desktop's Terminal (textgrid.c): vi from the Go menu's
//             Accessories > Text Editor (vi), its window then made smaller
//   c4pc      the c4pc console: c4pc-host's vterm.h (--vt-live), with the MMU,
//             as the PC's GRUB entries start C4IX (fork: :r !)
// gcc's output is drawn by panels.js's Terminal at each step, at the size the
// terminal has. In each terminal :q must leave the shell's screen as it was (the
// alternate screen), and the file vi wrote must be gcc's, byte for byte (crc32).
// The page's console also runs ex (/bin/ex, vi by another name) on the file.
//
//   node ports/neatvi/c4/tests/test-neatvi.mjs [page] [desktop] [c4pc]   (from c4's root)

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, openSync, closeSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMachine, boot } from '../../../../libjs/boot.js';
import { STOP } from '../../../../libjs/c4m.js';
import { GuiDevice, CMD } from '../../../../libjs/gui-device.js';
import { typeBytes } from '../../../../libjs/keys.js';
import { requireSlot } from '../../../../libjs/hostlock.mjs';
import { Terminal } from '../../../../src/c4bb/web/panels.js';
import { steps, QUIT, FILE } from './script.mjs';

requireSlot('test-neatvi');
const C4 = fileURLToPath(new URL('../../../../', import.meta.url));
const HERE = fileURLToPath(new URL('.', import.meta.url));
const IMAGES = join(C4, 'src/c4bb/images');
const T = join(C4, '.neatvi/t');
rmSync(T, { recursive: true, force: true });
mkdirSync(T, { recursive: true });
const only = process.argv.slice(2);
const want = name => !only.length || only.includes(name);
// the desktop's Terminal made 10 columns narrower and 5 rows shorter, before :q
const RESIZE = { dc: -10, dr: -5 };
const PROMPT = /c4ix(@c4ix)?:\/\$ ?$/;

let fails = 0;
const check = (cond, what, extra = '') => {
  console.log(`test-neatvi: ${what} ${cond ? 'OK' : 'FAILED'}${!cond && extra ? '\n  ' + String(extra).slice(-1500).replace(/\n/g, '\n  ') : ''}`);
  if (!cond) fails++;
  return cond;
};
const nap = new Int32Array(new SharedArrayBuffer(4));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const crc32 = b => {
  let c = -1;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ((c ^ -1) >>> 0).toString(16).padStart(8, '0');
};

// ---- gcc's vi, the reference: its screen after each step, as panels.js's
// Terminal draws it at the size the terminal had, and the file it wrote
// (its last step :q, so that it ends). argv0 ex runs it as ex, on FILE: the
// main run's.
function reference(name, rows, cols, list, argv0 = 'vi') {
  const dir = join(T, `host-${name}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(T, `${name}.steps.json`), JSON.stringify(list));
  let vi = join(C4, '.neatvi/host/vi'), args = [];
  if (argv0 !== 'vi') {
    vi = join(T, argv0);
    execFileSync('ln', ['-sf', join(C4, '.neatvi/host/vi'), vi]);
    writeFileSync(join(dir, FILE), readFileSync(join(T, 'host-main', FILE)));
    args = [FILE];
  }
  execFileSync('python3', ['-I', join(HERE, 'hostvi.py'), vi, dir, String(rows), String(cols), join(T, `${name}.steps.json`), join(T, `${name}.host.json`), ...args],
    { stdio: 'inherit', timeout: 300000 });
  const run = JSON.parse(readFileSync(join(T, `${name}.host.json`), 'utf8'));
  // a screen at each mark: the terminal's size from the size steps before it
  const screens = [];
  let r = rows, c = cols, term = new Terminal(null, r, c), fed = 0;
  for (; fed < run.start; fed++) term.write(run.out.charCodeAt(fed));
  term.flush();
  const start = term.screenText().split('\n').slice(0, r);
  list.forEach((s, i) => {
    if (s.size) {
      // a new grid: what vi draws after SIGWINCH is all of it
      [r, c] = s.size;
      term = new Terminal(null, r, c);
    }
    for (; fed < run.marks[i]; fed++) term.write(run.out.charCodeAt(fed));
    term.flush();
    screens.push(term.screenText().split('\n').slice(0, r));
  });
  let file = null;
  try { file = readFileSync(join(dir, FILE)); } catch {}
  return { start, screens, file, run };
}
const show = (rows, title) => `${title}:\n` + rows.map((l, i) => `${String(i).padStart(2)}|${l}`).join('\n');
const sameRows = (a, b) => a && b && a.length === b.length && a.every((l, i) => l === b[i]);
const diff = (w, g) => {
  if (!g) return 'no screen';
  const out = [];
  for (let i = 0; i < Math.max(w.length, g.length); i++) if (w[i] !== g[i]) out.push(`row ${i}\n    want ${JSON.stringify(w[i])}\n    got  ${JSON.stringify(g[i])}`);
  return out.slice(0, 8).join('\n');
};

// ---- one terminal's run. io: { type(keys), screen() -> rows, wait(cond, ms) -> bool (async),
// resize() }
async function drive(name, io, ref, list) {
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (s.size) await io.resize(s.size); else io.type(s.keys);
    const ok = await io.wait(() => sameRows(ref.screens[i], io.screen()), s.ms || 120000);
    writeFileSync(join(T, `${name}-${i}.got`), (io.screen() || []).join('\n') + '\n');
    writeFileSync(join(T, `${name}-${i}.want`), ref.screens[i].join('\n') + '\n');
    if (!check(ok, `${name}: ${s.what || 'resized to ' + s.size}, the screen is gcc's`, diff(ref.screens[i], io.screen()))) return false;
  }
  return true;
}

// The shell's screen before vi and after: the line vi was typed on and those
// above it as they were, a prompt after it. A console that does not echo
// what is typed (the page's, which the page echoes) has the prompt alone there.
function restored(before, after, cmd) {
  let p = before.length - 1;
  while (p > 0 && !PROMPT.test(before[p])) p--;
  const line = before[p] + ' ' + cmd;
  let k = after.length - 2;
  while (k >= 0 && !(after[k] === line || (after[k] === before[p] && PROMPT.test(after[k + 1] || '')))) k--;
  if (k < 0) return `no line ${JSON.stringify(line)}`;
  for (let j = 1; j <= Math.min(k, p); j++) if (after[k - j] !== before[p - j]) return `row ${k - j}: ${JSON.stringify(after[k - j])}, was ${JSON.stringify(before[p - j])}`;
  if (!PROMPT.test(after[k + 1] || '')) return `no prompt after it: ${JSON.stringify(after[k + 1])}`;
  return '';
}

// A Terminal that vi was started in (the Go menu's entry typed it at its
// shell): the line it was typed on, a prompt after it, and nothing of vi's
function restoredNew(after) {
  let k = after.length - 1;
  while (k >= 0 && !/\$ vi$/.test(after[k])) k--;
  if (k < 0) return 'no line where vi was typed';
  if (!PROMPT.test(after[k + 1] || '')) return `no prompt after it: ${JSON.stringify(after[k + 1])}`;
  const left = after.filter(l => /fruit|pear|the end|piped/.test(l));
  return left.length ? `vi's text is still there: ${left.join(' | ')}` : '';
}

// The whole of a terminal's test, given its io: vi typed at the prompt (or
// started by start(), in a Terminal of its own), its first screen, the
// steps, :q, the screen as it was, crc32
async function session(name, io, ref, list, start) {
  const before = io.screen();
  if (start) await start(); else io.type('vi\n');
  // a run that fails leaves vi, without saving, for what is tested next
  const giveUp = async () => { io.type('\x1b:q!\n'); await io.wait(() => PROMPT.test((io.screen() || []).filter(l => l).pop() || ''), 60000); };
  if (!check(await io.wait(() => sameRows(ref.start, io.screen()), 180000), `${name}: vi starts, its first screen gcc's`,
             diff(ref.start, io.screen()))) return giveUp();
  const ok = await drive(name, io, ref, list);
  if (!ok) return giveUp();
  io.type(QUIT);
  // waited for whole: the screen vi gives back ends in the prompt vi was typed
  // at, so a prompt there is not yet the shell's next one
  let why = 'no screen';
  await io.wait(() => { const s = io.screen(); if (s) why = start ? restoredNew(s) : restored(before, s, 'vi'); return !why; }, 120000);
  check(!why, `${name}: :q leaves the shell's screen as it was`, why + '\n' + show(io.screen() || [], 'the screen'));
  io.type(`crc32 ${FILE}\n`);
  const re = new RegExp(`^([0-9a-f]{8}) (\\d+) ${FILE.replace('.', '\\.')}$`);
  let m = null;
  await io.wait(() => (m = (io.screen() || []).map(l => re.exec(l)).filter(Boolean).pop()), 60000);
  const host = ref.file ? `${crc32(ref.file)} ${ref.file.length}` : 'no file';
  check(m && `${m[1]} ${m[2]}` === host, `${name}: ${FILE} is gcc's, byte for byte (crc32 ${host})`, m ? m[0] : (io.screen() || []).join('\n'));
}

// ---- the disk as the page serves it: lazily
const index = JSON.parse(readFileSync(join(IMAGES, 'disk/index.json'), 'utf8'));
class LazyDisk extends Map {
  constructor(idx) { super(); this.sizes = new Map(idx.map(e => [e[0], e[1]])); }
  has(n) { return super.has(n) || this.sizes.has(n); }
  get(n) {
    if (super.has(n)) return super.get(n);
    if (!this.sizes.has(n)) return undefined;
    const b = new Uint8Array(readFileSync(join(IMAGES, 'disk', n)));
    super.set(n, b);
    return b;
  }
}
const drives = () => {
  const store = new Map();
  return [{ files: new LazyDisk(index), writable: false, sink: null },
          { files: store, writable: true, sink: (n, b) => store.set(n, b), remove: n => store.delete(n) }];
};
// a machine on libjs, run until cond() or ms of real time
function libjs(opts) {
  const out = [];
  const vm = createMachine({ arenaMb: 64, drives: drives(), onByte: b => { out.push(b); opts.onByte && opts.onByte(b); }, ...opts.machine });
  boot(vm, new Uint8Array(readFileSync(join(IMAGES, 'c4ix32.c4r'))), ['c4ix32.c4r']);
  const m = { vm, halted: false, text: () => Buffer.from(out).toString('latin1') };
  m.run = () => {
    const r = vm.run(2e6);
    if (r === STOP.HALT || vm.dev.halted) m.halted = true;
    if (r === STOP.SLEEP) Atomics.wait(nap, 0, 0, 2);
    opts.pump && opts.pump();
  };
  m.until = (cond, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end && !m.halted) { if (cond()) return true; m.run(); }
    return !!cond();
  };
  return m;
}
// the console's boot: the prompt, and the root archive unpacked
function booted(name, m, type) {
  if (!check(m.until(() => /c4ix(@c4ix)?:\/\$/.test(m.text()), 600000), `${name}: C4IX boots`, m.text().slice(-400))) return false;
  const unpack = (/unpacking c4ix-root\.tgz in the background as task (\d+)/.exec(m.text()) || [])[1];
  if (unpack) {
    const n = m.text().length;
    type(`wait ${unpack}\n`);
    m.until(() => /c4ix(@c4ix)?:\/\$ ?$/.test(m.text().slice(n).trimEnd() + ' '), 600000);
  }
  return true;
}

const list = steps.slice();
const ref = reference('main', 25, 80, [...list, { keys: QUIT }]);
check(ref.run.status === 0 && ref.file, `gcc's vi: ${ref.screens.length} screens, ${ref.file ? ref.file.length : 'no'} bytes written, exit status ${ref.run.status}`);

// ---- the page's console
if (want('page')) {
  const term = new Terminal(null, 25, 80);
  const m = libjs({ onByte: b => term.write(b) });
  const io = {
    type: s => typeBytes(m.vm, new TextEncoder().encode(s)),
    screen: () => { term.flush(); return term.screenText().split('\n').slice(0, 25); },
    wait: async (cond, ms) => m.until(cond, ms),
  };
  if (booted('page', m, io.type)) {
    await session('page', io, ref, list);
    // ex: /bin/ex is vi, in ex's mode by its name; what it prints is gcc's ex's
    const exSteps = [{ keys: '2,3p\n' }, { keys: 'q\n' }];
    const exref = reference('ex', 25, 80, exSteps, 'ex');
    // gcc's ex ran on its own copy of the main run's nv.c. Its lines must be on
    // the screen, below what was there: what it says first, then what it printed
    // (what was typed left out: a console that does not echo has not got it)
    const typed = new Set(exSteps.map(s => s.keys.trim()));
    const said = rows => { const s = io.screen(); return rows.filter(l => l.trim() && !typed.has(l.trim())).every(l => s.includes(l)); };
    const printed = exref.screens[0];
    io.type(`ex ${FILE}\n`);
    let okEx = await io.wait(() => said(exref.start), 120000);
    io.type('2,3p\n');
    okEx = okEx && await io.wait(() => said(printed), 120000);
    io.type('q\n');
    check(okEx && await io.wait(() => PROMPT.test(io.screen().filter(l => l).pop() || ''), 60000),
      'page: ex prints lines 2 and 3 as gcc\'s ex does, and q ends it', show(printed, 'want') + '\n' + show(io.screen(), 'got'));
  }
}

// ---- the c4pc console: c4pc-host, its screen read back as it changes
if (want('c4pc')) {
  const vt = join(T, 'c4pc.vt');
  const log = openSync(join(T, 'c4pc.log'), 'w');
  const p = spawn(join(C4, 'c4pc-host'), ['-i', '--mmu', '-hz', '200', '-m', '64', '--vt-live', vt, '-d', join(IMAGES, 'disk'), join(IMAGES, 'c4ix32.c4r')],
    { cwd: C4, stdio: ['pipe', log, log] });
  let exited = false;
  p.on('exit', () => { exited = true; });
  const read = () => { try { return readFileSync(vt, 'latin1').split('\n'); } catch { return null; } };
  const io = {
    type: s => p.stdin.write(Buffer.from(s, 'latin1')),
    screen: () => { const l = read(); return l && l.length > 25 ? l.slice(0, 25) : null; },
    wait: async (cond, ms) => {
      const end = Date.now() + ms;
      while (Date.now() < end && !exited) { if (cond()) return true; await sleep(100); }
      return !!cond();
    },
  };
  const ok = await io.wait(() => (io.screen() || []).some(l => PROMPT.test(l)), 600000);
  if (check(ok, 'c4pc: C4IX boots on c4pc-host', readFileSync(join(T, 'c4pc.log'), 'latin1').slice(-400))) {
    const log0 = () => readFileSync(join(T, 'c4pc.log'), 'latin1');
    const unpack = (/unpacking c4ix-root\.tgz in the background as task (\d+)/.exec(log0()) || [])[1];
    if (unpack) {
      io.type(`wait ${unpack}\n`);
      const done = new RegExp(`^\\[${unpack}\\] done`);
      await io.wait(() => { const l = (io.screen() || []).filter(l => l); return l.some(x => done.test(x)) && PROMPT.test(l.pop() || ''); }, 600000);
    }
    await session('c4pc', io, ref, list);
  }
  io.type('shutdown\n');
  await io.wait(() => exited, 60000);
  if (!exited) p.kill('SIGKILL');
  closeSync(log);
}

// ---- the desktop's Terminal: vi from its Go menu entry
if (want('desktop')) {
  let SW = 800, SH = 600;
  const TASK_H = 30;
  const gui = new GuiDevice({ w: 640, h: 480 });
  // the last frame presented, as test-desktop reads it, but a rectangle drawn
  // over a string covers it within a frame too (one window over another)
  let frame = [], cur = [], rects = [], curRects = [], clip = null;
  const within = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
  const cut = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y }; };
  const pump = () => {
    const words = gui.drain();
    let sized = null;
    for (let i = 0; words && i < words.length; i += words[i]) {
      const t = words[i + 1];
      if (t === CMD.CLEAR) { cur = []; curRects = []; }
      if (t === CMD.CLIP) clip = { x: words[i + 2], y: words[i + 3], w: words[i + 4], h: words[i + 5] };
      if (t === CMD.NOCLIP) clip = null;
      if (t === CMD.RECT) {
        const r = { x: words[i + 2], y: words[i + 3], w: words[i + 4], h: words[i + 5], rgb: words[i + 6] };
        const v = clip ? cut(r, clip) : r;
        if (v.w > 0 && v.h > 0) {
          cur = cur.filter(s => !within(v, s.x, s.y));
          curRects = curRects.filter(q => !(within(v, q.x, q.y) && within(v, q.x + q.w - 1, q.y + q.h - 1)));
        }
        curRects.push(r);
      }
      if (t === CMD.TEXT2) {
        const n = words[i + 8];
        let s = '';
        for (let k = 0; k < n; k++) s += String.fromCharCode((words[i + 9 + (k >> 2)] >>> ((k & 3) * 8)) & 0xff);
        if (!clip || within(clip, words[i + 2], words[i + 3])) cur.push({ x: words[i + 2], y: words[i + 3], s, adv: words[i + 7] });
      }
      if (t === CMD.PRESENT) { frame = cur.slice(); rects = curRects.slice(); }
      if (t === CMD.SIZE) sized = { w: words[i + 2], h: words[i + 3] };
    }
    if (sized && (sized.w !== gui.w || sized.h !== gui.h)) { gui.event({ kind: 'resize', ...sized }); SW = sized.w; SH = sized.h; }
  };
  const m = libjs({ machine: { gui }, pump });
  const ev = e => { gui.event(e); m.run(); };
  const click = (x, y) => { ev({ kind: 'move', x, y, buttons: 0 }); ev({ kind: 'down', x, y, button: 0 }); ev({ kind: 'up', x, y, button: 0 }); };
  const drag = (x0, y0, x1, y1) => {
    ev({ kind: 'move', x: x0, y: y0, buttons: 0 }); ev({ kind: 'down', x: x0, y: y0, button: 0 });
    for (let k = 1; k <= 4; k++) ev({ kind: 'move', x: x0 + ((x1 - x0) * k) / 4, y: y0 + ((y1 - y0) * k) / 4, buttons: 1 });
    ev({ kind: 'up', x: x1, y: y1, button: 0 });
  };
  const has = re => frame.some(t => typeof re === 'string' ? t.s.trimEnd() === re : re.test(t.s));
  const clickText = s => { const t = frame.filter(t => typeof s === 'string' ? t.s.trimEnd() === s : s.test(t.s)).pop(); if (!t) return false; click(t.x + 5, t.y + 5); return true; };
  // a byte as the key that types it
  const key = ch => {
    const named = { '\n': 13, '\x1b': 27, '\t': 9 };
    const code = named[ch] ?? ch.toUpperCase().charCodeAt(0);
    ev({ kind: 'keydown', code, char: ch === '\n' ? 10 : ch === '\x1b' ? 0 : ch.charCodeAt(0), mods: 0 });
  };
  // vi's Terminal's grid: its scroll bar (16 wide, as tall as its rows), the one
  // that came with its window (its top, viY, stays where it is when the window's
  // corner is dragged), and its text's left edge x0. The desktop's own Terminal,
  // its shell ended, stays open beside it.
  const bars = () => rects.filter(r => r.w === 16 && r.rgb === 0xe0e0e0 && (r.h - 4) % 16 === 0);
  let viY = null;
  const bar = () => bars().filter(r => r.y === viY).pop();
  let x0 = null;
  const grid = () => {
    const b = bar();
    if (!b || x0 === null) return null;
    const rows = (b.h - 4) / 16, cols = (b.x - 2 - x0) / 8, y0 = b.y + 2;
    const g = Array.from({ length: rows }, () => new Array(cols).fill(' '));
    for (const t of frame) {
      if (t.adv !== 8 || t.x < x0 || t.y <= y0 || t.y >= y0 + rows * 16) continue;
      const r = (t.y - 1 - y0) / 16, c = (t.x - x0) / 8;
      if (r !== Math.floor(r) || c !== Math.floor(c)) continue;
      for (let k = 0; k < t.s.length && c + k < cols; k++) g[r][c + k] = t.s[k];
    }
    return g.map(r => r.join('').trimEnd());
  };
  const io = {
    type: s => { for (const ch of s) key(ch); },
    screen: grid,
    wait: async (cond, ms) => m.until(cond, ms),
    resize: async ([r, c]) => {
      const b = bar(), cx = b.x + 16 + 2, cy = b.y + b.h + 2;
      drag(cx, cy, cx + RESIZE.dc * 8, cy + RESIZE.dr * 16);
    },
  };
  if (booted('desktop', m, s => typeBytes(m.vm, new TextEncoder().encode(s)))) {
    typeBytes(m.vm, new TextEncoder().encode('mkdir /etc\n'));
    typeBytes(m.vm, new TextEncoder().encode('echo scheme 0 bg -1 wall 1 saver 0 wait 5 > /etc/desktop.cfg\n'));
    typeBytes(m.vm, new TextEncoder().encode('desktop\n'));
    check(m.until(() => /desktop: running on the display/.test(m.text()), 600000), 'desktop: the desktop starts', m.text().slice(-400));
    const first = m.until(() => frame.some(t => /c4ix(@c4ix)?:\/\$/.test(t.s)), 600000);
    // its own Terminal closed, so vi's is the only one
    if (first) { io.type('exit\n'); m.until(() => !frame.some(t => /c4ix(@c4ix)?:\/\$/.test(t.s)), 60000); }
    click(20, SH - TASK_H + 12);
    m.until(() => has('Accessories'), 60000);
    clickText('Accessories');
    const entry = m.until(() => has('Text Editor (vi)'), 60000);
    check(entry, 'desktop: Go > Accessories has Text Editor (vi)', frame.map(t => t.s).join(' | ').slice(0, 800));
    if (entry) {
      // the size the Terminal will have before :q, for gcc's run
      const dlist = [...list, { size: [25 + RESIZE.dr, 80 + RESIZE.dc] }];
      const dref = reference('desktop', 25, 80, [...dlist, { keys: QUIT }]);
      process.on('exit', () => writeFileSync(join(T, 'desktop-frame.json'), JSON.stringify({ x0, bar: bar(), frame }, null, 0)));
      await session('desktop', io, dref, dlist, async () => {
        // a Terminal of its own, at 80 columns: its grid's left edge from its scroll bar
        const had = new Set(bars().map(r => `${r.x},${r.y}`));
        clickText('Text Editor (vi)');
        m.until(() => bars().some(r => !had.has(`${r.x},${r.y}`) && r.h === 25 * 16 + 4), 120000);
        const b0 = bars().find(r => !had.has(`${r.x},${r.y}`));
        viY = b0 ? b0.y : null;
        x0 = b0 ? b0.x - 80 * 8 - 2 : null;
        // its text starts there: vi's ~ and the shell's prompt are in the first column
        const firstCol = () => frame.some(t => t.adv === 8 && t.s.trim() && t.x === x0 && t.y > b0.y && t.y < b0.y + b0.h);
        check(b0 && b0.h === 25 * 16 + 4 && m.until(firstCol, 120000), `desktop: vi's Terminal is 25 by 80`,
              b0 ? `scroll bar ${JSON.stringify(b0)}` : 'no new scroll bar');
      });
    }
  }
}

console.log(fails ? `test-neatvi: ${fails} FAILED (the screens are in .neatvi/t)` : 'test-neatvi: OK');
process.exit(fails ? 1 : 0);

// Go section definition for the game shell: names, rules text, options, lessons, puzzles and
// statistics.
import * as engine from './engine.js';
import { createBoard } from './board.js';
import { UNITS } from './lessons.js';
import { BANK } from './puzzle-bank.js';
import { extraRoute } from './classics-view.js';

const THEMES = {
  capture: { name: 'Capture', blurb: 'Take stones that are short of liberties.',
    prompt: 'Capture the marked stones (they show a ring). Find the move that takes them, now or by force.', hint: 'Count the liberties of the target. Which move takes the last one, or leaves it no escape?', success: 'Captured.' },
  ladder: { name: 'Ladders and nets', blurb: 'Chase a stone to the edge, or wrap it in a net.',
    prompt: 'The ringed stones can be captured by force. Find the first move.', hint: 'Give atari from the side that drives the stones toward your own stones or the edge, or close the net one point away.', success: 'They can\'t escape.' },
  save: { name: 'Save your stones', blurb: 'Rescue stones in danger.',
    prompt: 'Your ringed stones are in danger. Save them.', hint: 'Look for a move that gives them more liberties, connects them to safety, or captures an attacker.', success: 'Saved: they can\'t be captured now.' },
  double: { name: 'Double atari', blurb: 'Threaten two groups at once.',
    prompt: 'Put two of your opponent\'s groups in atari with one stone.', hint: 'Find a point next to two groups that each have two liberties.', success: 'Double atari: only one group can be saved.' },
  life: { name: 'Life and death', blurb: 'Make two eyes, or stop them.',
    prompt: 'Read out the life and death of the ringed group.', hint: 'Look for the point that decides whether the eye space splits into two eyes.', success: 'Correct.' },
};

const bankStep = (p) => {
  const t = THEMES[p.theme];
  return {
    id: p.id, theme: p.theme, level: p.level, title: t.name, origin: 'From a bot game',
    setup: p.setup,
    stages: [{ prompt: p.prompt || t.prompt, goal: p.goal, answer: p.accept[0], accept: p.accept, hint: t.hint, success: t.success }],
  };
};

// 16 looks per puzzle: the 8 symmetries of the square board, with the colours as they are or swapped.
const COLS = 'ABCDEFGHJ';
function tf(name, look) {
  const N = 9;
  let c = COLS.indexOf(name[0]), r = Number(name.slice(1)) - 1;
  if (look & 1) c = N - 1 - c;
  if (look & 2) r = N - 1 - r;
  if (look & 4) [r, c] = [c, r];
  return COLS[c] + (r + 1);
}
function transformGoal(g, look) {
  if (!g) return g;
  if (g.all) return { all: g.all.map((x) => transformGoal(x, look)) };
  const out = { ...g };
  for (const k of ['target', 'a', 'b']) if (out[k]) out[k] = tf(out[k], look);
  if (out.points) out.points = out.points.map((x) => tf(x, look));
  return out;
}
function puzzleLook(item, prog) {
  if (item.source !== 'bank') return null;
  const looks = prog.looks || (prog.looks = {});
  const last = looks[item.id];
  let look;
  do { look = Math.floor(Math.random() * 16); } while (look === last && last !== undefined);
  looks[item.id] = look;
  const sym = look & 7, swap = look & 8;
  const st = item.step, s = st.setup;
  const map = (a) => (a || []).map((x) => tf(x, sym));
  const setup = swap
    ? { gold: map(s.blue), blue: map(s.gold), toMove: s.toMove === 'gold' ? 'blue' : 'gold', last: s.last && tf(s.last, sym) }
    : { gold: map(s.gold), blue: map(s.blue), toMove: s.toMove, last: s.last && tf(s.last, sym) };
  const stages = st.stages.map((g) => ({ ...g, goal: transformGoal(g.goal, sym), answer: tf(g.answer, sym), accept: map(g.accept) }));
  return { step: { ...st, setup, stages }, note: look === 0 ? '' : `${sym ? 'turned or mirrored' : 'as it was'}${swap ? ', colours swapped' : ''}` };
}

const GOAL_FAIL = {
  capture: 'Those stones can still escape after that.', captureNow: 'That doesn\'t capture them.', atari: 'That doesn\'t put them in atari (or your own stone would be captured).',
  save: 'They can still be captured after that.', connect: 'That doesn\'t connect them.', cut: 'They can still connect.',
  doubleAtari: 'That doesn\'t make a double atari.', points: 'Not that one.',
};

function statsExtras(entries, { esc }) {
  if (!entries.length) return '';
  const rows = entries.map((e) => ({ e, s: engine.gameStats(e.moves, e.you, e.options) }));
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const line = (label, value) => `<div class="stat-row" style="display:flex;justify-content:space-between;gap:10px"><span>${esc(label)}</span><b class="mono">${value}</b></div>`;
  const games = rows.length;
  const saves = sum((r) => r.s.saves), missed = sum((r) => r.s.missedSaves);
  const counted = rows.filter((r) => r.s.margin !== null);
  const avgMargin = counted.length ? (counted.reduce((a, r) => a + r.s.margin, 0) / counted.length) : null;
  const by = (f) => { const m = new Map(); for (const r of rows) { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r.e); } return m; };
  const rec = (list) => { const w = list.filter((e) => e.result === 'win').length; return `${w}–${list.length - w} · ${Math.round((100 * w) / list.length)}%`; };
  return `
    <section class="card"><h2 style="font-size:20px">Captures</h2><div class="stat-rows">
      ${line('Stones you captured per game', (sum((r) => r.s.captured) / games).toFixed(1))}
      ${line('Stones you lost per game', (sum((r) => r.s.lost) / games).toFixed(1))}
      ${line('Ataris you played per game', (sum((r) => r.s.ataris) / games).toFixed(1))}
      ${line('Groups in atari you saved', saves + missed ? `${saves} of ${saves + missed} (${Math.round((100 * saves) / (saves + missed))}%)` : '—')}
    </div><p class="muted" style="margin:10px 0 0;font-size:13px">"Groups in atari" counts your groups of two or more stones left with one liberty.</p></section>
    <section class="card"><h2 style="font-size:20px">Counting</h2><div class="stat-rows">
      ${line('Games counted (not resigned)', `${counted.length} of ${games}`)}
      ${line('Average margin when counted', avgMargin === null ? '—' : `${avgMargin > 0 ? '+' : ''}${avgMargin.toFixed(1)} points`)}
      ${[...by((r) => r.s.scoring).entries()].map(([k, list]) => line(`${k === 'area' ? 'Area' : 'Territory'} scoring`, rec(list))).join('')}
      ${[...by((r) => r.s.handicap).entries()].sort((a, b) => a[0] - b[0]).map(([k, list]) => line(k >= 2 ? `${k}-stone handicap` : 'Even games', rec(list))).join('')}
    </div></section>`;
}

export const GO = {
  id: 'go',
  name: 'Go',
  aka: 'Surround territory',
  tagline: 'Surround more of the board than your opponent. Stones that run out of liberties are captured.',
  intro: 'Take turns placing stones on the points where the lines cross. Surround empty areas to make territory, and capture stones by taking away all their liberties. This section plays on the 9×9 board, the usual board for learning.',
  learnIntro: 'Eleven units from the first capture to counting a finished game: liberties, connecting, illegal points, life and death, ko, territory, capturing techniques, good shape, eye shapes, capturing races and ko fights. Each lesson explains one idea with diagrams, most add puzzles, and many end with a practice game.',
  rules: [
    'The board is a grid of lines; stones go on the points where lines cross, not in the squares. This section uses the 9×9 board.',
    'Gold plays the part of Black and moves first; Blue plays White. Players take turns placing one stone. Stones never move.',
    'The empty points next to a stone (up, down, left, right) are its liberties. Stones of one colour that touch along the lines form a chain and share their liberties.',
    'A chain with no liberties left is captured and removed. The capturing move\'s captures happen first, so a move that captures is always allowed.',
    'Suicide is not allowed: you can\'t play a stone that would have no liberties unless it captures something.',
    'Ko: you may not make a move that repeats an earlier position of the whole board. In practice: after a single stone is captured in a ko, the other player must play elsewhere before taking back.',
    'Instead of playing you may pass. When both players pass in a row, the game ends: stones that can\'t avoid capture are agreed dead and removed, and the game is counted. If you can\'t agree, resume play and settle it on the board.',
    'Area scoring (Chinese and AGA style): your stones on the board plus the empty points they surround. Territory scoring (Japanese style): the empty points you surround plus the stones you captured, including dead stones removed at the end; the eyes of groups in seki count for nobody.',
    'Komi: Blue gets 7.5 points under area scoring or 6.5 under territory scoring for moving second. The half point means there are no ties.',
    'Handicap: a weaker player takes Gold and starts with extra stones on fixed points (C3, G7, G3, C7, then E5); Blue then moves first and komi is 0.5. Under area scoring Blue also gets one point per handicap stone.',
    'Points are named by column (A–J, without I) and row (1–9 from the bottom), so C3 is near the bottom-left corner.',
  ],
  notes: 'Go (also called Baduk in Korea and Weiqi in China) is more than 2,500 years old. This app is not affiliated with any Go association or publisher; the lessons and puzzles are original.',
  sources: [
    ['American Go Association: rules of Go (full text)', 'https://www.cs.cmu.edu/~wjh/go/rules/AGA.html'],
    ['British Go Association: comparison of rule sets', 'https://www.britgo.org/rules/compare.html'],
    ['Sensei\'s Library: a wiki on Go strategy, shapes and terms', 'https://senseis.xmp.net/'],
    ['John Tromp: the logical rules of Go', 'https://tromp.github.io/go.html'],
    ['Janice Kim and Jeong Soo-hyun, Learn to Play Go, Volume 1 (Good Move Press)', null],
  ],
  sideNote: 'Gold moves first and plays the part of Black; Blue gets komi to make up for it.',
  sideStatNote: 'With komi, Gold and Blue have nearly equal chances in an even game.',
  cellWord: 'point',
  randomSideFromUnit: 7,
  showLegal: false,
  engine,
  board: { create: (host, handlers, options) => createBoard(host, handlers, { ...options, boardSize: 9 }) },
  defaultOptions: { scoring: 'area', handicap: 0, hcapFor: 'you' },
  setupOptions: [
    { key: 'scoring', label: 'Scoring', sub: 'Area: stones plus surrounded points (simplest). Territory: surrounded points plus prisoners. Results are almost always the same.', choices: [['area', 'Area (Chinese)'], ['territory', 'Territory (Japanese)']] },
    { key: 'handicap', label: 'Handicap stones', sub: 'Extra Gold stones at the start for the weaker side. On 9×9 each stone is worth a lot: try 2 or 3 if a bot wins easily.', choices: [[0, 'None'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [9, '9 (first games)']] },
    { key: 'hcapFor', label: 'Who gets the handicap', sub: 'The side with the handicap stones plays Gold. Ignored in an even game.', choices: [['you', 'You'], ['bot', 'The bot']] },
  ],
  sideFromOptions: (o) => (o.handicap >= 2 ? (o.hcapFor === 'bot' ? 'p2' : 'p1') : null),
  optionsText: (o) => (o.captureGo ? `9×9 · capture game: first to capture ${o.captureGo === 1 ? 'a stone' : o.captureGo + ' stones'} wins` : `9×9 · ${o.scoring === 'territory' ? 'territory' : 'area'} scoring${o.handicap >= 2 ? ` · ${o.handicap}-stone handicap` : ''}`),
  levelBlurbs: {
    1: 'Plays loosely and often leaves stones in atari. Learn the rules and practise capturing here.',
    2: 'Plays a few hundred quick games in its head per move; still makes beginner mistakes.',
    3: 'Thinks for about half a second per move and rarely misses a simple capture.',
    4: 'A full second of search: solid shape and sensible life and death.',
    5: 'The longest search (about three seconds per move). A real challenge for a beginner.',
  },
  extraActions: (s) => (s.over || s.scoring ? [] : [{ label: s.history.length && s.history[s.history.length - 1].move === -1 ? 'Pass (the game ends and is counted)' : 'Pass', move: -1 }]),
  forcedText: (m, who) => (m === -1 ? `${who} passed.` : m === engine.DONE ? 'The game was counted.' : m === engine.RESUME ? 'Play resumed.' : m >= engine.DEAD ? 'Marked stones as dead or alive.' : 'Resigned.'),
  lessons: UNITS,
  puzzleBank: BANK.map(bankStep),
  bankLabel: 'Bot games',
  themes: { ...Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, { name: v.name, blurb: v.blurb }])), lesson: { name: 'Lesson puzzles', blurb: 'The puzzles from the lessons.' } },
  puzzleIntro: () => `${BANK.length} puzzles from bot games on the 9×9 board, plus every lesson puzzle. Each answer was checked by reading the position out to the end, and puzzles come back turned, mirrored or with the colours swapped when you replay them.`,
  puzzleLook,
  goalFail: (goal) => (goal.all ? 'Not quite.' : GOAL_FAIL[goal.kind] || 'Not quite.'),
  statsExtras,
  extraRoute,
  extraLinks: [['/classics', 'Classic games: professional 9×9 games and Honinbo Shusaku']],
};

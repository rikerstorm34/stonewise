// Go rules for a 9×9 board (no DOM). Points are numbered 0..80, row by row from the top-left.
//
// Rules (one engine for both scoring systems):
//   - A stone or chain with no liberties is captured; the mover's captures happen first.
//   - Suicide is not allowed. Ko: a move may not repeat any earlier whole-board position
//     (positional superko, which includes the simple ko).
//   - Two passes in a row start the scoring phase: dead stones are marked (special moves
//     DEAD+p toggle the group at p), then DONE counts the game, or RESUME goes back to playing.
//   - Area scoring (Chinese/AGA-style): stones on the board + empty points surrounded by them.
//     Territory scoring (Japanese-style): surrounded empty points + prisoners (captured during
//     play and dead stones removed at the end); eyes of groups in seki count for nobody.
//   - Komi 7.5 (area) or 6.5 (territory) for White in an even game; 0.5 with handicap stones,
//     and under area scoring White also gets 1 point per handicap stone.
// In this app Gold plays the part of Black (moves first) and Blue the part of White.

export const N = 9, NN = N * N;
export const EMPTY = 0, GOLD = 1, BLUE = 2;
export const PASS = -1, RESIGN = 97, RESUME = 98, DONE = 99, DEAD = 100;
export const other = (p) => (p === GOLD ? BLUE : GOLD);
export const COLUMNS = 'ABCDEFGHJ';
export const KOMI = { area: 7.5, territory: 6.5 };
// Handicap points: 2 = G7 + C3, 3 = + G3, 4 = + C7, 5 = + E5; 6–9 add the side points (teaching handicap).
export const HANDICAP_POINTS = ['G7', 'C3', 'G3', 'C7', 'E5', 'C5', 'G5', 'E3', 'E7'];

export const NB = Array.from({ length: NN }, (_, i) => {
  const r = Math.floor(i / N), c = i % N, out = [];
  if (r > 0) out.push(i - N);
  if (c < N - 1) out.push(i + 1);
  if (r < N - 1) out.push(i + N);
  if (c > 0) out.push(i - 1);
  return out;
});

export function pointName(i) {
  if (i === PASS) return 'pass';
  if (i === RESIGN) return 'resign';
  if (i === RESUME) return 'resume';
  if (i === DONE) return 'count';
  if (i >= DEAD) return 'dead ' + pointName(i - DEAD);
  return COLUMNS[i % N] + (N - Math.floor(i / N));
}
export function parsePoint(name) {
  const s = String(name).trim().toUpperCase();
  if (s === 'PASS') return PASS;
  const c = COLUMNS.indexOf(s[0]), r = Number(s.slice(1));
  if (c < 0 || !(r >= 1 && r <= N)) return null;
  return (N - r) * N + c;
}

const HANDICAP_TABLE = {
  2: ['G7', 'C3'], 3: ['G7', 'C3', 'G3'], 4: ['G7', 'C3', 'G3', 'C7'], 5: ['G7', 'C3', 'G3', 'C7', 'E5'],
  6: ['G7', 'C3', 'G3', 'C7', 'C5', 'G5'], 7: ['G7', 'C3', 'G3', 'C7', 'C5', 'G5', 'E5'],
  8: ['G7', 'C3', 'G3', 'C7', 'C5', 'G5', 'E3', 'E7'], 9: ['G7', 'C3', 'G3', 'C7', 'C5', 'G5', 'E3', 'E7', 'E5'],
};
export const handicapPoints = (n) => (HANDICAP_TABLE[n] || []).map(parsePoint);

export function komiFor(o = {}) {
  const scoring = o.scoring === 'territory' ? 'territory' : 'area';
  const h = o.handicap || 0;
  const komi = h >= 2 ? 0.5 : Number.isFinite(o.komi) ? o.komi : KOMI[scoring];
  const comp = h >= 2 && scoring === 'area' ? h : 0;
  return { scoring, komi, comp, handicap: h };
}

const key = (board) => String.fromCharCode.apply(null, board);

export function newGame(o = {}) {
  const board = new Int8Array(NN);
  const h = o.handicap || 0;
  for (const p of handicapPoints(h)) board[p] = GOLD;
  const s = {
    n: N, board, toMove: h >= 2 ? BLUE : GOLD, ko: -1, passes: 0, prisoners: { [GOLD]: 0, [BLUE]: 0 },
    scoring: false, dead: new Set(), over: null, history: [], seen: new Map(), opts: { ...komiFor(o), captureGo: o.captureGo || 0 }, lastPasser: 0,
  };
  s.seen.set(key(board), 1);
  return s;
}

export function cloneState(s) {
  return {
    ...s, board: s.board.slice(), prisoners: { ...s.prisoners }, dead: new Set(s.dead), history: s.history.slice(),
    seen: new Map(s.seen), opts: { ...s.opts }, over: s.over ? { ...s.over } : null,
  };
}

/** The chain at p and its liberties. */
export function chainAt(board, p) {
  const col = board[p];
  const stones = [p], libs = new Set(), seen = new Uint8Array(NN);
  seen[p] = 1;
  for (let k = 0; k < stones.length; k++) {
    for (const q of NB[stones[k]]) {
      if (board[q] === EMPTY) libs.add(q);
      else if (board[q] === col && !seen[q]) { seen[q] = 1; stones.push(q); }
    }
  }
  return { stones, libs: [...libs], colour: col };
}

/** Place a stone on a copy of the board: returns { board, captured } or null if suicide. */
export function tryPlace(board, p, col) {
  if (board[p] !== EMPTY) return null;
  const b = board.slice();
  b[p] = col;
  const opp = other(col), captured = [];
  for (const q of NB[p]) {
    if (b[q] === opp) {
      const ch = chainAt(b, q);
      if (ch.libs.length === 0) for (const x of ch.stones) { b[x] = EMPTY; captured.push(x); }
    }
  }
  if (!captured.length && chainAt(b, p).libs.length === 0) return null;
  return { board: b, captured };
}

export function illegalReason(s, m) {
  if (s.over) return 'The game is over.';
  if (s.scoring) {
    if (m === DONE || m === RESUME) return null;
    if (m >= DEAD && m < DEAD + NN) return s.board[m - DEAD] === EMPTY ? 'Tap a stone to mark its group dead or alive.' : null;
    return 'Mark the dead stones, then count the game, or resume play.';
  }
  if (m === PASS || m === RESIGN) return null;
  if (!(m >= 0 && m < NN)) return 'Not a point on the board.';
  if (s.board[m] !== EMPTY) return 'That point is taken.';
  const r = tryPlace(s.board, m, s.toMove);
  if (!r) return 'Suicide: that stone would have no liberties and capture nothing.';
  if (s.seen.has(key(r.board))) return m === s.ko ? 'Ko: you can\'t take back right away. Play somewhere else first (a ko threat), then you may retake.' : 'That would repeat an earlier position of the whole board (ko rule).';
  return null;
}

/** Points of the group containing p (same-coloured stones connected through stones). */
export const groupOf = (board, p) => chainAt(board, p).stones;

export function play(s, m) {
  const why = illegalReason(s, m);
  if (why) throw new Error(why + ' (' + pointName(m) + ')');
  const prev = { board: s.board.slice(), toMove: s.toMove, ko: s.ko, passes: s.passes, prisoners: { ...s.prisoners }, scoring: s.scoring, dead: new Set(s.dead), over: s.over, lastPasser: s.lastPasser };
  const rec = { move: m, player: s.toMove, prev, captured: [] };
  if (s.scoring) {
    if (m === RESUME) { s.scoring = false; s.dead = new Set(); s.passes = 0; }
    else if (m === DONE) { s.over = score(s); s.over.reason = 'count'; }
    else {
      const p = m - DEAD;
      const g = groupOf(s.board, p);
      const nowDead = !s.dead.has(p);
      for (const x of g) { if (nowDead) s.dead.add(x); else s.dead.delete(x); }
    }
    s.history.push(rec);
    return rec;
  }
  if (m === RESIGN) {
    s.over = { winner: other(s.toMove), reason: 'resign', text: `${s.toMove === GOLD ? 'Gold' : 'Blue'} resigned` };
  } else if (m === PASS) {
    s.passes++;
    s.ko = -1;
    s.lastPasser = s.toMove;
    s.toMove = other(s.toMove);
    if (s.passes >= 2) { s.scoring = true; s.dead = new Set(); }
  } else {
    const r = tryPlace(s.board, m, s.toMove);
    s.board = r.board;
    rec.captured = r.captured;
    s.prisoners[s.toMove] += r.captured.length;
    // Simple-ko point (for the message): a single stone captured by a single stone with one liberty.
    s.ko = -1;
    if (r.captured.length === 1) {
      const ch = chainAt(s.board, m);
      if (ch.stones.length === 1 && ch.libs.length === 1) s.ko = r.captured[0];
    }
    s.passes = 0;
    s.toMove = other(s.toMove);
    const k = key(s.board);
    s.seen.set(k, (s.seen.get(k) || 0) + 1);
    // Capture game (for beginners): the first to capture the agreed number of stones wins.
    const mover = other(s.toMove);
    if (s.opts.captureGo && s.prisoners[mover] >= s.opts.captureGo) {
      s.over = { winner: mover, reason: 'capture', text: `${mover === GOLD ? 'Gold' : 'Blue'} captured ${s.prisoners[mover] === 1 ? 'a stone' : s.prisoners[mover] + ' stones'} first` };
    }
  }
  s.history.push(rec);
  return rec;
}

export function undo(s) {
  const rec = s.history.pop();
  if (!rec) return null;
  if (rec.move >= 0 && rec.move < NN) {
    const k = key(s.board);
    const c = s.seen.get(k) || 0;
    if (c <= 1) s.seen.delete(k); else s.seen.set(k, c - 1);
  }
  Object.assign(s, { board: rec.prev.board, toMove: rec.prev.toMove, ko: rec.prev.ko, passes: rec.prev.passes, prisoners: rec.prev.prisoners, scoring: rec.prev.scoring, dead: rec.prev.dead, over: rec.prev.over, lastPasser: rec.prev.lastPasser });
  return rec;
}

export function legalPoints(s) {
  const out = [];
  for (let i = 0; i < NN; i++) if (s.board[i] === EMPTY && !illegalReason(s, i)) out.push(i);
  return out;
}

// ---------------------------------------------------------------------------
// Counting

/** Empty regions: [{ points, borders: Set of colours }]. `board` should already have dead stones removed. */
export function regions(board) {
  const seen = new Uint8Array(NN), out = [];
  for (let i = 0; i < NN; i++) {
    if (board[i] !== EMPTY || seen[i]) continue;
    const pts = [i], borders = new Set();
    seen[i] = 1;
    for (let k = 0; k < pts.length; k++) {
      for (const q of NB[pts[k]]) {
        if (board[q] === EMPTY) { if (!seen[q]) { seen[q] = 1; pts.push(q); } } else borders.add(board[q]);
      }
    }
    out.push({ points: pts, borders });
  }
  return out;
}

/**
 * Seki (approximately): living chains that share liberties with living enemy chains which
 * neither side can fill without being captured. Returns the set of chain stones in seki.
 */
export function sekiStones(board) {
  const inSeki = new Set();
  for (const reg of regions(board)) {
    if (reg.borders.size !== 2 || reg.points.length > 2) continue;
    // Chains of both colours touching this shared region, each with very few liberties.
    const chains = new Map();
    for (const p of reg.points) for (const q of NB[p]) if (board[q] !== EMPTY && !chains.has(q)) { const ch = chainAt(board, q); for (const x of ch.stones) chains.set(x, ch); }
    const list = [...new Set(chains.values())];
    const short = list.filter((ch) => ch.libs.length <= 3);
    const cols = new Set(short.map((ch) => ch.colour));
    if (cols.size === 2 && short.every((ch) => {
      // Filling one shared liberty would leave the filler's chain in atari: neither wants to.
      return ch.libs.length >= 2 && ch.libs.length - reg.points.length <= 1;
    })) for (const ch of short) for (const x of ch.stones) inSeki.add(x);
  }
  return inSeki;
}

/**
 * Score with the given dead stones (default: s.dead). Returns { gold, blue, winner, margin, text,
 * territory: { [GOLD]: [...], [BLUE]: [...] }, neutral: [...], detail }.
 */
export function score(s, dead = s.dead) {
  const { scoring, komi, comp } = s.opts;
  const b = s.board.slice();
  const deadBy = { [GOLD]: 0, [BLUE]: 0 };       // dead stones of each colour
  for (const p of dead) if (b[p] !== EMPTY) { deadBy[b[p]]++; b[p] = EMPTY; }
  const terr = { [GOLD]: [], [BLUE]: [] }, neutral = [];
  const seki = scoring === 'territory' ? sekiStones(b) : new Set();
  for (const reg of regions(b)) {
    if (reg.borders.size === 1) {
      const c = [...reg.borders][0];
      // Under territory scoring, eyes of a group in seki are not territory.
      const nextToSeki = seki.size && reg.points.some((p) => NB[p].some((q) => seki.has(q)));
      if (nextToSeki) neutral.push(...reg.points); else terr[c].push(...reg.points);
    } else neutral.push(...reg.points);
  }
  const stones = { [GOLD]: 0, [BLUE]: 0 };
  for (let i = 0; i < NN; i++) if (b[i] !== EMPTY) stones[b[i]]++;
  let g, w, detail;
  if (scoring === 'area') {
    g = stones[GOLD] + terr[GOLD].length;
    w = stones[BLUE] + terr[BLUE].length + komi + comp;
    detail = { gold: { stones: stones[GOLD], territory: terr[GOLD].length }, blue: { stones: stones[BLUE], territory: terr[BLUE].length, komi, comp } };
  } else {
    const capG = s.prisoners[GOLD] + deadBy[BLUE], capB = s.prisoners[BLUE] + deadBy[GOLD];
    g = terr[GOLD].length + capG;
    w = terr[BLUE].length + capB + komi;
    detail = { gold: { territory: terr[GOLD].length, prisoners: capG }, blue: { territory: terr[BLUE].length, prisoners: capB, komi } };
  }
  const winner = g > w ? GOLD : w > g ? BLUE : 0;
  const margin = Math.abs(g - w);
  const text = winner ? `${winner === GOLD ? 'Gold' : 'Blue'} wins by ${margin} (${fmt(g)} to ${fmt(w)}, ${scoring} scoring)` : `A draw, ${fmt(g)} each`;
  return { winner, gold: g, blue: w, margin, text, territory: terr, neutral, detail, scoring };
}
const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

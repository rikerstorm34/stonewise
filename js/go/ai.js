// Go bots for 9×9 (no DOM): Monte Carlo tree search with RAVE, priors from simple Go
// knowledge, and fast "playouts" (random games with a light policy: capture, escape atari,
// answer near the last move, never fill your own eye). Also: ownership maps, dead-stone
// estimates and position analysis for the review.
//
// The playout board uses an 11×11 padded grid (border = 3) with chains kept as circular
// linked lists and "pseudo-liberties" (count, sum, sum of squares), which makes atari
// detection O(1).
import { N, NN, EMPTY, GOLD, BLUE, PASS, other, illegalReason, NB, chainAt, score as scoreGame, play as rulesPlay, cloneState } from './rules.js';

const W = N + 2, WW = W * W, BORDER = 3;
const toP = (i) => (Math.floor(i / N) + 1) * W + (i % N) + 1;      // 0..80 -> padded
const toI = (p) => (Math.floor(p / W) - 1) * N + (p % W) - 1;      // padded -> 0..80
const DIRS = [-W, 1, W, -1];
const DIAG = [-W - 1, -W + 1, W - 1, W + 1];
const NEIGH8 = [...DIRS, ...DIAG];
const ONBOARD = [];
for (let i = 0; i < NN; i++) ONBOARD.push(toP(i));

// Third/fourth line (good opening points) and first line (usually bad early).
const LINE = new Int8Array(WW);
for (const p of ONBOARD) { const r = Math.floor(p / W) - 1, c = (p % W) - 1; LINE[p] = Math.min(r, c, N - 1 - r, N - 1 - c) + 1; }

class Board {
  constructor() {
    this.col = new Int8Array(WW).fill(BORDER);
    this.next = new Int16Array(WW);
    this.head = new Int16Array(WW);
    this.libs = new Int16Array(WW);
    this.sum = new Int32Array(WW);
    this.sq = new Int32Array(WW);
    this.size = new Int16Array(WW);
    this.ko = 0;
    this.toMove = GOLD;
    this.last = 0;
    this.last2 = 0;
    this.empties = new Int16Array(NN);
    this.where = new Int16Array(WW).fill(-1);
    this.nEmpty = 0;
    this.captured = 0;
    for (const p of ONBOARD) this.col[p] = EMPTY;
  }
  static from(s) {
    const b = new Board();
    for (let i = 0; i < NN; i++) if (s.board[i] !== EMPTY) b.put(toP(i), s.board[i]);
    b.rebuildEmpties();
    b.toMove = s.toMove;
    b.ko = s.ko >= 0 ? toP(s.ko) : 0;
    const h = s.history;
    for (let k = h.length - 1, n = 0; k >= 0 && n < 2; k--) {
      const m = h[k].move;
      if (m >= 0 && m < NN) { if (n === 0) b.last = toP(m); else b.last2 = toP(m); n++; } else if (m === PASS) n++; else break;
    }
    return b;
  }
  copyFrom(o) {
    this.col.set(o.col); this.next.set(o.next); this.head.set(o.head); this.libs.set(o.libs);
    this.sum.set(o.sum); this.sq.set(o.sq); this.size.set(o.size); this.empties.set(o.empties); this.where.set(o.where);
    this.nEmpty = o.nEmpty; this.ko = o.ko; this.toMove = o.toMove; this.last = o.last; this.last2 = o.last2; this.captured = 0;
  }
  rebuildEmpties() {
    this.nEmpty = 0;
    this.where.fill(-1);
    for (const p of ONBOARD) if (this.col[p] === EMPTY) { this.where[p] = this.nEmpty; this.empties[this.nEmpty++] = p; }
  }
  addLib(h, p) { this.libs[h]++; this.sum[h] += p; this.sq[h] += p * p; }
  remLib(h, p) { this.libs[h]--; this.sum[h] -= p; this.sq[h] -= p * p; }
  inAtari(h) { const l = this.libs[h]; return l > 0 && l * this.sq[h] === this.sum[h] * this.sum[h]; }
  atariLib(h) { return this.sum[h] / this.libs[h]; }
  // Put a stone without any legality checks (setup); captures are handled.
  put(p, c) {
    this.col[p] = c; this.head[p] = p; this.next[p] = p; this.size[p] = 1;
    this.libs[p] = 0; this.sum[p] = 0; this.sq[p] = 0;
    for (const d of DIRS) { const q = p + d; if (this.col[q] === EMPTY) this.addLib(p, q); }
    for (const d of DIRS) {
      const q = p + d, cq = this.col[q];
      if (cq === GOLD || cq === BLUE) this.remLib(this.head[q], p);
    }
    for (const d of DIRS) { const q = p + d; if (this.col[q] === c && this.head[q] !== this.head[p]) this.merge(this.head[p], this.head[q]); }
    let cap = 0, capAt = 0;
    const opp = other(c);
    for (const d of DIRS) {
      const q = p + d;
      if (this.col[q] === opp && this.libs[this.head[q]] === 0) { capAt = q; cap += this.remove(this.head[q]); }
    }
    this.captured = cap;
    return cap === 1 ? capAt : 0;
  }
  merge(a, b) {
    // Merge chain b into chain a (keep the bigger one as head).
    if (this.size[a] < this.size[b]) { const t = a; a = b; b = t; }
    this.libs[a] += this.libs[b]; this.sum[a] += this.sum[b]; this.sq[a] += this.sq[b]; this.size[a] += this.size[b];
    let x = b;
    do { this.head[x] = a; x = this.next[x]; } while (x !== b);
    const na = this.next[a]; this.next[a] = this.next[b]; this.next[b] = na;
  }
  remove(h) {
    let n = 0, x = h;
    const stones = [];
    do { stones.push(x); x = this.next[x]; } while (x !== h);
    for (const s of stones) { this.col[s] = EMPTY; this.where[s] = this.nEmpty; this.empties[this.nEmpty++] = s; n++; }
    for (const s of stones) for (const d of DIRS) { const q = s + d, cq = this.col[q]; if (cq === GOLD || cq === BLUE) this.addLib(this.head[q], s); }
    return n;
  }
  removeEmpty(p) {
    const k = this.where[p], lastP = this.empties[--this.nEmpty];
    this.empties[k] = lastP; this.where[lastP] = k; this.where[p] = -1;
  }
  /** Fast legality (simple ko only). */
  legal(p, c) {
    if (this.col[p] !== EMPTY || p === this.ko) return false;
    const opp = other(c);
    for (const d of DIRS) {
      const q = p + d, cq = this.col[q];
      if (cq === EMPTY) return true;
      if (cq === c && !(this.inAtari(this.head[q]))) return true;
      if (cq === opp && this.inAtari(this.head[q])) return true;
    }
    return false;
  }
  /** A true eye of c: every neighbour is c (or edge) and enough diagonals are c. */
  isEye(p, c) {
    for (const d of DIRS) { const cq = this.col[p + d]; if (cq !== c && cq !== BORDER) return false; }
    let bad = 0, edge = 0;
    for (const d of DIAG) { const cq = this.col[p + d]; if (cq === BORDER) edge = 1; else if (cq === other(c)) bad++; }
    return bad + edge < 2;
  }
  /** Liberties the chain at p would have after c plays p (true count, stops counting past `cap`). */
  libsAfter(p, c, cap = 3) {
    const mark = this.mark || (this.mark = new Int32Array(WW));
    const stamp = (this.stamp = (this.stamp || 0) + 1);
    let n = 0;
    for (const d of DIRS) { const q = p + d; if (this.col[q] === EMPTY && mark[q] !== stamp) { mark[q] = stamp; n++; } }
    if (n > cap) return n;
    const opp = other(c);
    mark[p] = stamp;
    for (const d of DIRS) {
      const q = p + d, cq = this.col[q];
      if (cq === c) {
        const h = this.head[q];
        if (mark[h] === -stamp) continue;
        mark[h] = -stamp;
        let x = h;
        do {
          for (const e of DIRS) { const y = x + e; if (this.col[y] === EMPTY && mark[y] !== stamp) { mark[y] = stamp; if (++n > cap) return n; } }
          x = this.next[x];
        } while (x !== h);
      } else if (cq === opp && this.inAtari(this.head[q])) {
        // Capturing frees the captured stones next to p.
        if (mark[q] !== stamp) { mark[q] = stamp; if (++n > cap) return n; }
      }
    }
    return n;
  }
  play(p) {
    const c = this.toMove;
    if (p === 0) { this.ko = 0; this.last2 = this.last; this.last = 0; this.toMove = other(c); return; }
    this.removeEmpty(p);
    const capAt = this.put(p, c);
    // Simple ko: single stone captured by a single stone that is now in atari.
    this.ko = capAt && this.size[this.head[p]] === 1 && this.libs[this.head[p]] === 1 ? capAt : 0;
    this.last2 = this.last; this.last = p;
    this.toMove = other(c);
  }
  /** Area score from Gold's point of view (stones + one-colour surrounded points). */
  areaScore() {
    let g = 0, b = 0;
    for (const p of ONBOARD) {
      const c = this.col[p];
      if (c === GOLD) g++; else if (c === BLUE) b++;
      else {
        let sg = 0, sb = 0;
        for (const d of DIRS) { const q = this.col[p + d]; if (q === GOLD) sg = 1; else if (q === BLUE) sb = 1; }
        if (sg && !sb) g++; else if (sb && !sg) b++;
      }
    }
    return g - b;
  }
  owner(p) {
    const c = this.col[p];
    if (c === GOLD || c === BLUE) return c;
    let sg = 0, sb = 0;
    for (const d of DIRS) { const q = this.col[p + d]; if (q === GOLD) sg = 1; else if (q === BLUE) sb = 1; }
    return sg && !sb ? GOLD : sb && !sg ? BLUE : 0;
  }
}

// ---------------------------------------------------------------------------
// Playout policy

function rnd32(rng) { return (rng() * 4294967296) >>> 0; }

/** Moves that answer the last move: capture a chain in atari next to it, or save own chains in atari. */
function tacticalMoves(b, out) {
  out.length = 0;
  const c = b.toMove, opp = other(c), last = b.last;
  if (!last) return out;
  // Own chains put in atari by the last move: capture an adjacent attacker in atari, or extend.
  for (const d of DIRS) {
    const q = last + d;
    if (b.col[q] !== c) continue;
    const h = b.head[q];
    if (!b.inAtari(h)) continue;
    // Capture an attacker chain in atari that touches this chain.
    let x = h;
    do {
      for (const e of DIRS) { const y = x + e; if (b.col[y] === opp && b.inAtari(b.head[y])) { const l = b.atariLib(b.head[y]); if (b.legal(l, c)) out.push(l); } }
      x = b.next[x];
    } while (x !== h);
    const l = b.atariLib(h);
    if (b.legal(l, c) && b.libsAfter(l, c) >= 2) out.push(l);
  }
  // Capture the last-moved chain or neighbours of it that are in atari.
  if (b.col[last] === opp && b.inAtari(b.head[last])) { const l = b.atariLib(b.head[last]); if (b.legal(l, c)) out.push(l); }
  for (const d of DIRS) {
    const q = last + d;
    if (b.col[q] === opp && b.inAtari(b.head[q])) { const l = b.atariLib(b.head[q]); if (b.legal(l, c)) out.push(l); }
  }
  return out;
}

/** A few 3×3 shapes around the last move (simplified MoGo patterns): hane, cut, block. */
function patternMoves(b, out) {
  out.length = 0;
  const last = b.last;
  if (!last) return out;
  const c = b.toMove, opp = other(c);
  for (const d of NEIGH8) {
    const p = last + d;
    if (b.col[p] !== EMPTY || !b.legal(p, c)) continue;
    let own = 0, theirs = 0;
    for (const e of DIRS) { const q = b.col[p + e]; if (q === c) own++; else if (q === opp) theirs++; }
    let dOwn = 0, dTheirs = 0;
    for (const e of DIAG) { const q = b.col[p + e]; if (q === c) dOwn++; else if (q === opp) dTheirs++; }
    // Cut (between two enemy stones) or hane/block (contact while touching own stones),
    // as long as it isn't a self-atari.
    if ((theirs >= 2 || (theirs >= 1 && (own >= 1 || dOwn >= 1))) && b.libsAfter(p, c, 2) >= 2) out.push(p);
  }
  return out;
}

const tac = [], pat = [];
function playoutMove(b, rng) {
  const c = b.toMove;
  tacticalMoves(b, tac);
  if (tac.length) return tac[rnd32(rng) % tac.length];
  if (rng() < 0.6) { patternMoves(b, pat); if (pat.length) return pat[rnd32(rng) % pat.length]; }
  // Random legal move that is not an own eye and not a big self-atari.
  let n = b.nEmpty;
  while (n > 0) {
    const k = rnd32(rng) % n, p = b.empties[k];
    if (b.legal(p, c) && !b.isEye(p, c)) {
      let emptyNb = 0;
      for (const d of DIRS) if (b.col[p + d] === EMPTY) emptyNb++;
      if (emptyNb >= 2) return p;
      const libs = b.libsAfter(p, c, 2);
      if (libs >= 2) return p;
      // Self-atari: allow only single-stone throw-ins.
      let big = false;
      for (const d of DIRS) if (b.col[p + d] === c) big = true;
      if (!big) return p;
    }
    // Swap out and shrink.
    n--;
    const t = b.empties[k]; b.empties[k] = b.empties[n]; b.empties[n] = t;
    b.where[b.empties[k]] = k; b.where[b.empties[n]] = n;
  }
  return 0;
}

/**
 * Play out a random game. Returns the final area score (Gold minus Blue, no komi) and fills
 * amaf[p] with the colour that first played p (if amaf given).
 */
function playout(b, rng, amaf, own) {
  let passes = 0, moves = 0;
  while (passes < 2 && moves < 3 * NN) {
    const p = playoutMove(b, rng);
    if (p === 0) passes++; else { passes = 0; if (amaf && !amaf[p]) amaf[p] = b.toMove; }
    b.play(p);
    moves++;
  }
  if (own) for (const p of ONBOARD) { const o = b.owner(p); if (o === GOLD) own[p]++; else if (o === BLUE) own[p]--; }
  return b.areaScore();
}

// ---------------------------------------------------------------------------
// Tree search

class Node {
  constructor(move, player) {
    this.move = move;          // padded point, 0 = pass
    this.player = player;      // who played `move`
    this.n = 0; this.w = 0;    // visits and reward for `player` (mostly winning, a little margin)
    this.wins = 0;             // plain wins, for reporting chances
    this.an = 0; this.aw = 0;  // AMAF
    this.pn = 0; this.pw = 0;  // prior (virtual visits)
    this.children = null;
  }
}

/** Heuristic prior for a candidate move: [virtual visits, virtual win rate]. */
function prior(b, p, c, early) {
  if (p === 0) return [20, 0.1];
  let v = 0.5;
  const opp = other(c);
  // Captures and atari escapes.
  for (const d of DIRS) {
    const q = p + d, cq = b.col[q];
    if (cq === opp && b.inAtari(b.head[q])) v += 0.25 + Math.min(0.2, b.size[b.head[q]] * 0.05);
    if (cq === c && b.inAtari(b.head[q])) v += 0.2;
  }
  const libs = b.libsAfter(p, c, 2);
  if (libs <= 1) v -= 0.3;                 // self-atari
  if (b.isEye(p, c)) v -= 0.4;
  if (early) { if (LINE[p] === 1) v -= 0.2; else if (LINE[p] === 3 || LINE[p] === 5) v += 0.1; }
  else if (LINE[p] === 1) v -= 0.05;
  // Near the last two moves.
  if (b.last && Math.abs((p % W) - (b.last % W)) <= 1 && Math.abs(Math.floor(p / W) - Math.floor(b.last / W)) <= 1) v += 0.08;
  return [10, Math.max(0.02, Math.min(0.98, v))];
}

function expand(node, b, rootLegal) {
  const c = b.toMove;
  const early = b.nEmpty > NN - 10;
  const kids = [];
  for (let k = 0; k < b.nEmpty; k++) {
    const p = b.empties[k];
    if (rootLegal ? !rootLegal.has(p) : !b.legal(p, c)) continue;
    if (b.isEye(p, c)) continue;
    const ch = new Node(p, c);
    const [pn, pv] = prior(b, p, c, early);
    ch.pn = pn; ch.pw = pn * pv;
    kids.push(ch);
  }
  const pass = new Node(0, c);
  const [pn, pv] = prior(b, 0, c, early);
  pass.pn = pn; pass.pw = pn * pv;
  kids.push(pass);
  node.children = kids;
}

const RAVE_K = 600;
function select(node) {
  let best = null, bv = -1;
  const logN = Math.log(node.n + 1);
  for (const ch of node.children) {
    const n = ch.n + ch.pn, q = n ? (ch.w + ch.pw) / n : 0.5;
    const beta = ch.an ? Math.sqrt(RAVE_K / (3 * (ch.n + 1) + RAVE_K)) : 0;
    const aq = ch.an ? ch.aw / ch.an : 0.5;
    const v = (1 - beta) * q + beta * aq + 0.15 * Math.sqrt(logN / (n + 1));
    if (v > bv) { bv = v; best = ch; }
  }
  return best;
}

/**
 * Search from state s. opts: { playouts, timeMs, rng }. Returns { root, ownership, playouts, komiGold }.
 * Wins are judged with the game's komi (and handicap compensation) under area counting;
 * under territory rules one point less komi is used, as the two counts differ by about a point.
 */
export function search(s, { playouts = 2000, timeMs = Infinity, rng = Math.random } = {}) {
  const base = Board.from(s);
  const { komi, comp, scoring } = s.opts;
  const komiBlue = komi + comp - (scoring === 'territory' ? 1 : 0);
  const root = new Node(base.last, other(base.toMove));
  const rootLegal = new Set();
  for (let i = 0; i < NN; i++) if (s.board[i] === EMPTY && !illegalReason(s, i)) rootLegal.add(toP(i));
  expand(root, base, rootLegal);
  const b = new Board();
  const own = new Float64Array(WW);
  const amaf = new Int8Array(WW);
  const path = [];
  const t0 = Date.now();
  let done = 0;
  while (done < playouts && (done % 64 !== 0 || Date.now() - t0 < timeMs)) {
    b.copyFrom(base);
    amaf.fill(0);
    path.length = 0;
    let node = root;
    path.push(node);
    let passes = 0;
    while (node.children && passes < 2) {
      node = select(node);
      if (node.move === 0) passes++; else { passes = 0; if (!amaf[node.move]) amaf[node.move] = node.player; }
      b.play(node.move);
      path.push(node);
    }
    if (!node.children && node.n >= 2 && passes < 2) {
      expand(node, b, null);
      const ch = select(node);
      if (ch) { if (ch.move && !amaf[ch.move]) amaf[ch.move] = ch.player; b.play(ch.move); path.push(ch); node = ch; }
    }
    const sc = passes >= 2 ? b.areaScore() : playout(b, rng, amaf, own);
    const margin = sc - komiBlue;               // for Gold
    const winner = margin > 0 ? GOLD : BLUE;
    // Reward: winning matters most, but a bigger margin is a little better, so the bot keeps
    // playing good moves when far ahead and keeps fighting when far behind.
    const rGold = (winner === GOLD ? 0.6 : 0) + 0.4 * (0.5 + 0.5 * Math.tanh(margin / 8));
    const rBlue = (winner === BLUE ? 0.6 : 0) + 0.4 * (0.5 - 0.5 * Math.tanh(margin / 8));
    for (const nd of path) {
      nd.n++;
      nd.w += nd.player === GOLD ? rGold : rBlue;
      if (nd.player === winner) nd.wins++;
      if (nd.children) for (const ch of nd.children) {
        if (ch.move && amaf[ch.move] === ch.player) { ch.an++; ch.aw += ch.player === GOLD ? rGold : rBlue; }
      }
    }
    done++;
  }
  const ownership = new Float64Array(NN);
  if (done) for (let i = 0; i < NN; i++) ownership[i] = own[toP(i)] / done;
  return { root, ownership, playouts: done, komiBlue };
}

/** Root moves sorted by visits: [{ move (0..80 or PASS), visits, winrate (for the mover) }]. */
function rootStats(root) {
  return root.children.filter((c) => c.n > 0).sort((a, b) => b.n - a.n)
    .map((c) => ({ move: c.move ? toI(c.move) : PASS, visits: c.n, winrate: c.wins / c.n, value: c.w / c.n }));
}

// ---------------------------------------------------------------------------
// Bots

export const LEVELS = {
  1: { playouts: 120, temp: 0.35, blunder: 0.3 },
  2: { playouts: 700, temp: 0.15, blunder: 0.1 },
  3: { playouts: 4000, timeMs: 450, temp: 0.04, blunder: 0 },
  4: { playouts: 20000, timeMs: 1200, temp: 0, blunder: 0 },
  5: { playouts: 60000, timeMs: 3000, temp: 0, blunder: 0 },
};

/** Should the player to move pass? (opponent passed and the count already wins, or nothing useful is left) */
function passIsGood(s, res, me) {
  const h = s.history;
  const oppPassed = h.length && h[h.length - 1].move === PASS;
  const dead = deadFromOwnership(s, res.ownership);
  const sc = scoreGame(s, dead);
  const winsNow = sc.winner === me;
  if (oppPassed && winsNow) return true;
  // Late game: every useful point is settled (each empty point clearly owned, no stones in doubt).
  let unsettled = 0;
  for (let i = 0; i < NN; i++) if (Math.abs(res.ownership[i]) < 0.8) unsettled++;
  return unsettled === 0 && (winsNow || oppPassed);
}

/** Capture game (first capture wins): simple tactics instead of counting territory. */
function captureGoMove(s, level, rng) {
  const me = s.toMove, opp = other(me);
  const legal = [];
  for (let i = 0; i < NN; i++) if (s.board[i] === EMPTY && !illegalReason(s, i)) legal.push(i);
  if (!legal.length) return PASS;
  const libsAfter = (p, col) => { const t = cloneState(s); t.toMove = col; try { rulesPlay(t, p); } catch { return 0; } return chainAt(t.board, p).libs.length; };
  const chainsOf = (col) => { const seen = new Set(), out = []; for (let i = 0; i < NN; i++) if (s.board[i] === col && !seen.has(i)) { const c = chainAt(s.board, i); c.stones.forEach((x) => seen.add(x)); out.push(c); } return out; };
  // 1. Capture.
  const caps = chainsOf(opp).filter((c) => c.libs.length === 1 && legal.includes(c.libs[0]));
  const careless = level === 1 && rng() < 0.25;
  if (caps.length && !careless) return caps.sort((a, b) => b.stones.length - a.stones.length)[0].libs[0];
  // 2. Save own stones in atari.
  if (!(level === 1 && rng() < 0.4)) {
    for (const c of chainsOf(me).filter((c) => c.libs.length === 1)) {
      const l = c.libs[0];
      if (legal.includes(l) && libsAfter(l, me) >= 2) return l;
    }
  }
  // 3. Atari, preferring ones the opponent can't escape.
  const ataris = [];
  for (const c of chainsOf(opp).filter((c) => c.libs.length === 2)) for (const l of c.libs) if (legal.includes(l) && libsAfter(l, me) >= 2) ataris.push(l);
  if (ataris.length && rng() < (level === 1 ? 0.5 : 0.85)) return ataris[Math.floor(rng() * ataris.length)];
  // 4. A safe move near the action (not a self-atari).
  const near = legal.filter((p) => NB[p].some((q) => s.board[q] !== EMPTY) && libsAfter(p, me) >= 3);
  const pool = near.length ? near : legal.filter((p) => libsAfter(p, me) >= 2);
  return (pool.length ? pool : legal)[Math.floor(rng() * (pool.length ? pool.length : legal.length))];
}

/** Captures of enemy chains in atari that could escape by extending (biggest first). */
function rescuableCaptures(s) {
  const me = s.toMove, opp = other(me), seen = new Set(), out = [];
  for (let i = 0; i < NN; i++) {
    if (s.board[i] !== opp || seen.has(i)) continue;
    const ch = chainAt(s.board, i);
    ch.stones.forEach((x) => seen.add(x));
    if (ch.libs.length !== 1) continue;
    const l = ch.libs[0];
    if (illegalReason(s, l)) continue;
    // Could they run? Extending at the liberty would give two or more liberties.
    const t = cloneState(s);
    t.toMove = opp;
    let runs = false;
    try { rulesPlay(t, l); runs = chainAt(t.board, l).libs.length >= 2; } catch { runs = false; }
    if (runs) out.push({ l, n: ch.stones.length });
  }
  return out.sort((a, b) => b.n - a.n).map((x) => x.l);
}

export function chooseMove(s, level = 3, rng = Math.random) {
  if (s.opts.captureGo) return captureGoMove(s, level, rng);
  const cfg = LEVELS[level] || LEVELS[3];
  const me = s.toMove;
  const res = search(s, { playouts: cfg.playouts, timeMs: cfg.timeMs ?? Infinity, rng });
  const stats = rootStats(res.root);
  if (!stats.length) return PASS;
  if (passIsGood(s, res, me)) return PASS;
  let pick = stats[0];
  const moves = stats.filter((m) => m.move !== PASS);
  // Weaker levels: choose among the well-visited moves with some randomness, and sometimes
  // play a natural-looking but weaker move (a "beginner mistake").
  if (cfg.temp > 0 && moves.length) {
    const top = moves.slice(0, 8);
    const ws = top.map((m) => Math.exp((m.value - top[0].value) / cfg.temp) * Math.sqrt(m.visits));
    let r = rng() * ws.reduce((a, x) => a + x, 0);
    pick = top[top.length - 1];
    for (let k = 0; k < top.length; k++) { r -= ws[k]; if (r <= 0) { pick = top[k]; break; } }
    if (rng() < cfg.blunder && top.length > 2) pick = top[1 + Math.floor(rng() * Math.min(4, top.length - 1))];
  }
  if (pick.move === PASS && moves.length && !passIsGood(s, res, me)) pick = moves[0];
  // Take stones in atari that could otherwise run away, when that is about as good as the
  // search's choice (levels 2+). Random playouts undervalue these captures.
  if (level >= 2) {
    const cap = rescuableCaptures(s);
    if (cap.length) {
      const st = stats.find((m) => m.move === cap[0]);
      if (!st || st.value >= stats[0].value - 0.04 - 0.5 / Math.sqrt(st.visits)) pick = st || { move: cap[0] };
    }
  }
  // Don't play inside your own settled territory: pass instead.
  if (pick.move !== PASS) {
    const o = res.ownership[pick.move] * (me === GOLD ? 1 : -1);
    if (o > 0.92 && NB[pick.move].every((q) => s.board[q] === me || (s.board[q] === EMPTY && res.ownership[q] * (me === GOLD ? 1 : -1) > 0.92))) {
      const sc = scoreGame(s, deadFromOwnership(s, res.ownership));
      if (sc.winner === me) return PASS;
    }
  }
  return pick.move;
}

// ---------------------------------------------------------------------------
// Ownership, dead stones, analysis

/** Average ownership per point from random playouts (+1 Gold, −1 Blue). */
export function ownership(s, playouts = 1500, rng = Math.random) {
  const base = Board.from(s);
  const b = new Board();
  const own = new Float64Array(WW);
  for (let k = 0; k < playouts; k++) { b.copyFrom(base); playout(b, rng, null, own); }
  const out = new Float64Array(NN);
  for (let i = 0; i < NN; i++) out[i] = own[toP(i)] / playouts;
  return out;
}

/** Stones that are probably dead: whole chains whose points mostly end up owned by the opponent. */
export function deadFromOwnership(s, own) {
  const dead = new Set(), seen = new Uint8Array(NN);
  for (let i = 0; i < NN; i++) {
    if (s.board[i] === EMPTY || seen[i]) continue;
    const ch = chainAt(s.board, i);
    for (const x of ch.stones) seen[x] = 1;
    const sign = s.board[i] === GOLD ? 1 : -1;
    const avg = ch.stones.reduce((a, x) => a + own[x] * sign, 0) / ch.stones.length;
    if (avg < -0.3) for (const x of ch.stones) dead.add(x);
  }
  return dead;
}

export function estimateDead(s, playouts = 2000, rng = Math.random) {
  return [...deadFromOwnership(s, ownership(s, playouts, rng))];
}

/**
 * Analysis of a position for the review: best move, chances (for the player to move) of the
 * best and of the played move, top alternatives, ownership.
 */
export function analysePosition(s, played = null, { timeMs = 700, playouts = 12000, rng = Math.random } = {}) {
  if (s.over || s.scoring) return null;
  const me = s.toMove;
  const res = search(s, { playouts, timeMs, rng });
  const stats = rootStats(res.root);
  if (!stats.length) return null;
  const best = stats[0];
  let playedStat = played === null ? null : stats.find((m) => m.move === played) || null;
  let playedChance = playedStat && playedStat.visits >= 30 ? playedStat.winrate : null;
  if (played !== null && played < NN && playedChance === null) {
    // The played move got few visits: evaluate it directly with a short search after it.
    try {
      const t = cloneState(s);
      rulesPlay(t, played);
      const r2 = search(t, { playouts: Math.min(3000, playouts / 3), timeMs: timeMs / 3, rng });
      const st2 = rootStats(r2.root);
      if (st2.length) playedChance = 1 - st2[0].winrate;
    } catch { /* illegal or special */ }
  }
  return {
    best: best.move, bestChance: best.winrate, playedChance,
    top: stats.slice(0, 4).map((m) => ({ move: m.move, chance: m.winrate, visits: m.visits })),
    ownership: Array.from(res.ownership, (x) => Math.round(x * 100) / 100),
    mover: me,
  };
}

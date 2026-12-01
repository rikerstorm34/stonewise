// Tactical reading for Go puzzles (no DOM): can a group be captured, can it live?
//
// solveCapture(board, target, toMove, ko) reads out whether the attacker can capture the chain
// at `target`, by full search over a small set of candidate moves:
//   - "enclosed" fights (life and death): every empty point the group can reach without
//     crossing the attacker's wall, if there are few enough (≤ 14);
//   - open fights (ladders, nets, chases): the target's liberties and second liberties, plus
//     captures of attacking stones that are themselves short of liberties.
// The defender wins when the group can't be captured: it gets many liberties (open fights),
// becomes unconditionally alive (Benson's algorithm), or the attacker runs out of moves.
// Positions repeat-checked along the line (no cycles), and the simple ko is respected.
import { NN, EMPTY, GOLD, BLUE, NB, other, chainAt, tryPlace, pointName, illegalReason, play as rulesPlay, cloneState } from './rules.js';

const ESCAPE_LIBS = 4;
/** How many searches ran out of budget (their answer is a guess). The puzzle builder checks this. */
export const budget = { exhausted: 0 };
const REGION_LIMIT = 14;

/** Benson's algorithm: chains of `col` that are unconditionally alive. Returns a Set of stones. */
export function bensonAlive(board, col) {
  // Regions: connected sets of points that are not `col`.
  const regionOf = new Int16Array(NN).fill(-1), regions = [];
  for (let i = 0; i < NN; i++) {
    if (board[i] === col || regionOf[i] >= 0) continue;
    const id = regions.length, pts = [i];
    regionOf[i] = id;
    for (let k = 0; k < pts.length; k++) for (const q of NB[pts[k]]) if (board[q] !== col && regionOf[q] < 0) { regionOf[q] = id; pts.push(q); }
    regions.push({ pts, empties: pts.filter((p) => board[p] === EMPTY), alive: true });
  }
  const chainId = new Int16Array(NN).fill(-1), chainList = [];
  for (let i = 0; i < NN; i++) {
    if (board[i] !== col || chainId[i] >= 0) continue;
    const ch = chainAt(board, i);
    for (const x of ch.stones) chainId[x] = chainList.length;
    chainList.push({ ...ch, libSet: new Set(ch.libs), alive: true });
  }
  // Which chains border each region.
  for (const r of regions) {
    r.chains = new Set();
    for (const p of r.pts) for (const q of NB[p]) if (chainId[q] >= 0) r.chains.add(chainId[q]);
  }
  let changed = true;
  while (changed) {
    changed = false;
    // A chain needs two "vital" regions: all of whose empty points are its liberties.
    for (let c = 0; c < chainList.length; c++) {
      const ch = chainList[c];
      if (!ch.alive) continue;
      let vital = 0;
      for (const r of regions) {
        if (!r.alive || !r.chains.has(c)) continue;
        if (r.empties.every((p) => ch.libSet.has(p))) vital++;
      }
      if (vital < 2) { ch.alive = false; changed = true; }
    }
    // A region is removed if it borders a removed chain.
    for (const r of regions) {
      if (!r.alive) continue;
      for (const c of r.chains) if (!chainList[c].alive) { r.alive = false; changed = true; break; }
    }
  }
  const out = new Set();
  for (const ch of chainList) if (ch.alive) for (const x of ch.stones) out.add(x);
  return out;
}

const key = (b, toMove, ko) => String.fromCharCode.apply(null, b) + toMove + ko;

/** Empty points the target can reach through empty points (null if more than the limit). */
function enclosedRegion(board, target) {
  const ch = chainAt(board, target);
  const seen = new Uint8Array(NN), pts = [];
  for (const l of ch.libs) { seen[l] = 1; pts.push(l); }
  for (let k = 0; k < pts.length; k++) {
    for (const q of NB[pts[k]]) {
      if (seen[q]) continue;
      // Spread through empty points, and through the defender's own stones (their liberties count too).
      if (board[q] === EMPTY) { seen[q] = 1; pts.push(q); if (pts.length > REGION_LIMIT) return null; }
      else if (board[q] === ch.colour) {
        seen[q] = 1;
        for (const l of chainAt(board, q).libs) if (!seen[l]) { seen[l] = 1; pts.push(l); if (pts.length > REGION_LIMIT) return null; }
      }
    }
  }
  return pts;
}

function candidates(board, target, region, attackerMoves, depth) {
  const ch = chainAt(board, target);
  const out = new Set();
  if (region) for (const p of region) out.add(p);
  else if (attackerMoves) {
    // Chasing: take a liberty; early on also the points next to the liberties (a net).
    for (const l of ch.libs) out.add(l);
    if (ch.libs.length === 2 && depth < 4) for (const l of ch.libs) for (const q of NB[l]) if (board[q] === EMPTY) out.add(q);
  } else {
    // Running: extend from a liberty.
    for (const l of ch.libs) out.add(l);
  }
  // Attacking chains next to the target that are short of liberties: capture or atari them.
  const opp = other(ch.colour), seen = new Set();
  for (const x of ch.stones) for (const q of NB[x]) {
    if (board[q] !== opp || seen.has(q)) continue;
    const a = chainAt(board, q);
    for (const y of a.stones) seen.add(y);
    // The defender may also fight back: in a capturing race it fills the attacker's liberties.
    if (a.libs.length <= (attackerMoves ? 1 : Math.max(2, ch.libs.length + 1))) for (const l of a.libs) out.add(l);
  }
  return [...out];
}

/**
 * Can the attacker (the colour that is not the target's) capture the chain at `target`?
 * toMove: who moves now. ko: point that may not be played now (or -1). Returns true/false.
 */
export function solveCapture(board, target, toMove, ko = -1, { maxDepth = 30, nodeLimit = 12000 } = {}) {
  const defender = board[target];
  if (defender === EMPTY) return true;
  const attacker = other(defender);
  const region = enclosedRegion(board, target);
  const tt = new Map();
  const path = new Set();
  let nodes = 0;

  // Returns true if the attacker wins from here.
  function rec(b, mover, koPt, depth) {
    if (b[target] !== defender) return true;
    const ch = chainAt(b, target);
    if (!region && ch.libs.length >= ESCAPE_LIBS) return false;
    if (!region && mover === attacker && ch.libs.length >= 3 && depth > 0) return false; // ran free
    if (depth >= maxDepth || ++nodes > nodeLimit) { if (nodes === nodeLimit + 1 || depth >= maxDepth) budget.exhausted++; return false; }
    if (region && ch.libs.length >= 2 && bensonAlive(b, defender).has(target)) return false;
    const k = key(b, mover, koPt);
    const hit = tt.get(k);
    if (hit !== undefined && hit.depth <= depth) return hit.win;
    if (path.has(k)) return mover !== attacker; // a cycle counts against the side that repeats
    path.add(k);
    let live = null;
    if (region) {
      // The enclosed area plus any empty point next to it (e.g. where a throw-in was captured).
      const set = new Set(region);
      for (const p of region) for (const q of NB[p]) set.add(q);
      live = [...set];
    }
    const cands = candidates(b, target, live, mover === attacker, depth).filter((p) => b[p] === EMPTY && p !== koPt);
    // Order: atari on the target / liberties of the target first.
    const libSet = new Set(ch.libs);
    cands.sort((p, q) => (libSet.has(q) ? 1 : 0) - (libSet.has(p) ? 1 : 0));
    let win;
    if (mover === attacker) {
      win = false;
      for (const p of cands) {
        const r = tryPlace(b, p, attacker);
        if (!r) continue;
        const nk = r.captured.length === 1 && chainAt(r.board, p).stones.length === 1 && chainAt(r.board, p).libs.length === 1 ? r.captured[0] : -1;
        if (rec(r.board, defender, nk, depth + 1)) { win = true; break; }
      }
    } else {
      // Defender: any move that holds; passing is allowed too.
      win = true;
      for (const p of cands) {
        const r = tryPlace(b, p, defender);
        if (!r) continue;
        const nk = r.captured.length === 1 && chainAt(r.board, p).stones.length === 1 && chainAt(r.board, p).libs.length === 1 ? r.captured[0] : -1;
        if (!rec(r.board, attacker, nk, depth + 1)) { win = false; break; }
      }
      if (win && ch.libs.length >= 2) win = rec(b, attacker, -1, depth + 1); // pass
    }
    path.delete(k);
    tt.set(k, { win, depth });
    return win;
  }
  return rec(board, toMove, ko, 0);
}

// ---------------------------------------------------------------------------
// Puzzle goals
//
//   points   { points: ['C3', …] }                     the move is one of these
//   captureNow { target: 'E5' }                        captures the chain at target with this move
//   capture  { target: 'E5' }                          captures the chain at target now or by force
//   atari    { target: 'E5' }                          puts that chain in atari (without self-atari)
//   save     { target: 'E5' }                          the chain at target can no longer be captured
//   connect  { a: 'C3', b: 'E3' }                      the two stones end up in one chain
//   cut      { a: 'C3', b: 'E3' }                      opponent's stones a and b can no longer connect (now)
//   doubleAtari                                         two enemy chains in atari at once
//   all      { all: [goal, …] }

function afterPlay(s, m) {
  if (illegalReason(s, m)) return null;
  const t = cloneState(s);
  const rec = rulesPlay(t, m);
  return { t, rec };
}

export function checkGoal(s, m, goal) {
  if (goal.all) return goal.all.every((g) => checkGoal(s, m, g));
  if (!(m >= 0 && m < NN)) return false;
  const a = afterPlay(s, m);
  if (!a) return false;
  const { t, rec } = a;
  const me = s.toMove, opp = other(me);
  const P = (n) => { const c = 'ABCDEFGHJ'.indexOf(n[0].toUpperCase()), r = Number(n.slice(1)); return (9 - r) * 9 + c; };
  switch (goal.kind) {
    case 'points': return goal.points.includes(pointName(m));
    case 'capture': {
      const tg = P(goal.target);
      if (s.board[tg] !== opp) return false;
      if (t.board[tg] !== opp) return true;
      return solveCapture(t.board, tg, opp, t.ko, goal.search || {});
    }
    case 'captureNow': {
      const tg = P(goal.target);
      return s.board[tg] === opp && t.board[tg] !== opp;
    }
    case 'atari': {
      const tg = P(goal.target);
      if (t.board[tg] !== opp) return false;
      const mine = chainAt(t.board, m);
      return chainAt(t.board, tg).libs.length === 1 && (mine.libs.length >= 2 || rec.captured.length > 0);
    }
    case 'save': {
      const tg = P(goal.target);
      if (t.board[tg] !== me) return false;
      return !solveCapture(t.board, tg, opp, t.ko, goal.search || {});
    }
    case 'connect': return t.board[P(goal.a)] === me && chainAt(t.board, P(goal.a)).stones.includes(P(goal.b));
    case 'cut': {
      const A = P(goal.a), B = P(goal.b);
      if (t.board[A] !== opp || t.board[B] !== opp) return false;
      if (chainAt(t.board, A).stones.includes(B)) return false;
      // They can't join with one move either.
      for (let p = 0; p < NN; p++) {
        if (t.board[p] !== EMPTY) continue;
        const r = tryPlace(t.board, p, opp);
        if (r && chainAt(r.board, A).stones.includes(B) && !illegalAfter(t, p)) return false;
      }
      return true;
    }
    case 'doubleAtari': {
      const hit = new Set();
      for (const q of NB[m]) if (t.board[q] === opp) { const c = chainAt(t.board, q); if (c.libs.length === 1) hit.add(Math.min(...c.stones)); }
      return hit.size >= 2 && chainAt(t.board, m).libs.length >= 2;
    }
    default: return false;
  }
}
const illegalAfter = (t, p) => !!illegalReason(t, p);

export function goalSolutions(s, goal) {
  const out = [];
  for (let p = 0; p < NN; p++) if (s.board[p] === EMPTY && checkGoal(s, p, goal)) out.push(p);
  return out;
}

export { GOLD, BLUE };

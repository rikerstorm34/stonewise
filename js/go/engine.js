// Go (9×9) for the shared game shell (js/games/shell.js). No DOM.
import {
  N, NN, EMPTY, GOLD, BLUE, PASS, RESIGN, RESUME, DONE, DEAD, NB, other, newGame, cloneState,
  play as playMove, undo as undoMove, illegalReason as why, pointName, parsePoint, chainAt, score, legalPoints, komiFor,
} from './rules.js';
import { chooseMove as botMove, analysePosition, estimateDead as estimate } from './ai.js';
import { checkGoal as goalCheck, goalSolutions } from './tactics.js';

export { PASS, RESUME, DONE, DEAD };
export const COLOUR = { [GOLD]: 'Gold', [BLUE]: 'Blue' };
const list = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const stonesWord = (n) => (n === 1 ? 'stone' : `${n} stones`);   // "your stone", "your 3 stones"
const some = (n) => (n === 1 ? 'a stone' : `${n} stones`);        // "captures a stone"

export const newState = (o = {}) => newGame(o);
// -2 can only come from a record saved before point 78 got its own character: it is G1.
const fixOld = (m) => (m === -2 ? 78 : m);
export function replay(moves, o = {}) {
  const s = newState(o);
  for (const m of moves) playMove(s, fixOld(m));
  return s;
}
export const clone = cloneState;
export const legalMoves = (s) => (s.over || s.scoring ? [] : legalPoints(s).concat([PASS]));
export const illegalReason = why;
export const play = (s, m) => playMove(s, fixOld(m));
export const undo = (s) => undoMove(s);
export const toMove = (s) => s.toMove;
export const isOver = (s) => !!s.over;
export const inScoring = (s) => !!s.scoring && !s.over;
export const moveName = (m) => pointName(fixOld(m));
export const parseMove = (name) => parsePoint(name);
export function lastMove(s) {
  for (let k = s.history.length - 1; k >= 0; k--) {
    const m = s.history[k].move;
    if (m >= 0 && m < NN) return s.board[m] !== EMPTY ? m : null;
    if (m === PASS || m >= RESIGN) return null;
  }
  return null;
}
export const forcedMove = () => null;
export const scorePreview = (s) => score(s);

export function outcome(s) {
  const o = s.over;
  if (!o) return null;
  if (o.reason === 'resign') return { winner: o.winner, text: `${o.text}. ${COLOUR[o.winner]} wins.` };
  return { winner: o.winner, text: o.text };
}

export function playerInfo(s, p) {
  if (s.scoring || s.over) {
    const sc = s.over && s.over.gold !== undefined ? s.over : score(s);
    const v = p === GOLD ? sc.gold : sc.blue;
    return `${Number.isInteger(v) ? v : v.toFixed(1)} POINTS`;
  }
  const c = s.prisoners[p];
  return `${c} CAPTURED`;
}

export const chooseMove = (s, level) => botMove(s, level);
export function analyse(s, played = null) {
  if (s.over || s.scoring || (played !== null && (played >= RESIGN))) return null;
  return analysePosition(s, played, { timeMs: 650, playouts: 9000 });
}
export const estimateDead = (s) => estimate(s, 2500);

/** Board overlay for the scoring phase and finished games: dead stones and territory. */
export function scoringOverlay(s) {
  if (!s.scoring && !(s.over && s.over.reason === 'count')) return {};
  const sc = s.over && s.over.territory ? s.over : score(s);
  return { dead: [...s.dead], territory: sc.territory };
}

// ---------------------------------------------------------------------------
// Liberties and chains (for the coach)

function chains(board, colour) {
  const seen = new Uint8Array(NN), out = [];
  for (let i = 0; i < NN; i++) {
    if (board[i] !== colour || seen[i]) continue;
    const ch = chainAt(board, i);
    for (const x of ch.stones) seen[x] = 1;
    out.push(ch);
  }
  return out;
}
const names = (pts) => list(pts.slice().sort((a, b) => a - b).map(pointName));
const where = (ch) => (ch.stones.length <= 3 ? names(ch.stones) : `${pointName(ch.stones[0])} (${ch.stones.length} stones)`);

/** After `m`, the chain at m and its liberties (null if illegal). */
function afterMove(s, m) {
  if (why(s, m)) return null;
  const t = cloneState(s);
  const rec = playMove(t, m);
  return { t, rec, ch: m >= 0 && m < NN ? chainAt(t.board, m) : null };
}

/** Can `colour` capture this chain right now (it is in atari and the capture is legal)? */
const captureAt = (s, ch) => (ch.libs.length === 1 && !why(s, ch.libs[0]) ? ch.libs[0] : null);

// ---------------------------------------------------------------------------
// Coach

export function coachNotes(s, you, oppName = 'Your opponent') {
  if (s.over || s.scoring || s.toMove !== you) return [];
  const opp = other(you), notes = [];
  const h = s.history;
  const last = h.length ? h[h.length - 1].move : null;
  if (last === PASS) {
    notes.push({ kind: 'opportunity', tag: 'Pass', title: `${oppName} passed`, points: [], reveal: false,
      text: 'If you pass too, the game ends and is counted. Before you do, check that every border is closed and none of your stones can be captured. If there is still a useful move, play it.' });
  }
  // Your stones in atari.
  const mine = chains(s.board, you), theirs = chains(s.board, opp);
  for (const ch of mine.filter((c) => c.libs.length === 1).sort((a, b) => b.stones.length - a.stones.length).slice(0, 2)) {
    const lib = ch.libs[0];
    const ext = afterMove(s, lib);
    const canRun = ext && ext.ch && ext.ch.libs.length >= 2;
    notes.push({ kind: 'threat', tag: 'Atari', title: `Your ${stonesWord(ch.stones.length)} at ${where(ch)} can be captured`,
      text: canRun ? `${oppName} captures at ${pointName(lib)} next move. Extend there to gain liberties, capture one of the attacking stones, or decide the stones aren't worth saving.`
        : `${oppName} can capture at ${pointName(lib)}. Running there would leave just one liberty again, so look for a capture that saves them, or let them go and play elsewhere.`,
      points: [lib] });
  }
  // Their stones in atari.
  for (const ch of theirs.filter((c) => c.libs.length === 1).sort((a, b) => b.stones.length - a.stones.length).slice(0, 2)) {
    const at = captureAt(s, ch);
    if (at === null) continue;
    notes.push({ kind: 'opportunity', tag: 'Capture', title: `You can capture ${some(ch.stones.length)}`, reveal: true,
      text: `${oppName}'s ${ch.stones.length === 1 ? 'stone' : 'stones'} at ${where(ch)} ${ch.stones.length === 1 ? 'has' : 'have'} one liberty left. Capturing removes ${ch.stones.length === 1 ? 'it' : 'them'} from the board.`, points: [at] });
  }
  // Double atari.
  if (!notes.some((n) => n.tag === 'Capture')) {
    for (let p = 0; p < NN; p++) {
      if (s.board[p] !== EMPTY) continue;
      const a = afterMove(s, p);
      if (!a || !a.ch || a.ch.libs.length < 2) continue;
      const hit = new Set();
      for (const q of NB[p]) if (a.t.board[q] === opp) { const c = chainAt(a.t.board, q); if (c.libs.length === 1) hit.add(c.stones[0]); }
      if (hit.size >= 2) {
        notes.push({ kind: 'opportunity', tag: 'Double atari', title: 'A double atari is possible', reveal: true,
          text: 'One stone can put two of the opponent\'s groups in atari at once. They can only save one.', points: [p] });
        break;
      }
    }
  }
  // Short of liberties: your chains with two liberties next to the last move.
  if (last !== null && last >= 0 && last < NN) {
    for (const ch of mine.filter((c) => c.libs.length === 2 && c.stones.some((x) => NB[x].includes(last))).slice(0, 1)) {
      notes.push({ kind: 'threat', tag: 'Liberties', title: `Your ${stonesWord(ch.stones.length)} at ${where(ch)} ${ch.stones.length === 1 ? 'is' : 'are'} down to two liberties`, reveal: false,
        text: `One more ${oppName} stone puts ${ch.stones.length === 1 ? 'it' : 'them'} in atari. Consider adding liberties (${names(ch.libs)}) or connecting to friendly stones.`, points: ch.libs });
    }
  }
  // Ko.
  if (s.ko >= 0 && why(s, s.ko)) {
    notes.push({ kind: 'threat', tag: 'Ko', title: `You can't retake the ko at ${pointName(s.ko)} yet`, reveal: false,
      text: 'Taking back at once would repeat the position. Play a threat somewhere else that your opponent must answer; then you may retake.', points: [] });
  }
  return notes;
}

/** A question to confirm before passing while the game is still open. */
export function moveWarning(s, m, oppName = 'Your opponent') {
  if (m !== PASS || s.over || s.scoring) return null;
  const open = score(s).neutral.length;
  const h = s.history;
  const ends = h.length && h[h.length - 1].move === PASS;
  if (open > 8) return `${ends ? `${oppName} passed, so passing now ends the game and it is counted. ` : ''}There are still ${open} points that belong to nobody yet. Pass anyway?`;
  if (ends) return `${oppName} passed: if you pass too, the game ends and is counted. Pass?`;
  return null;
}

export function previewWarning(s, m, oppName = 'Your opponent') {
  if (m === PASS) return null;
  const a = afterMove(s, m);
  if (!a || !a.ch) return null;
  const me = s.toMove;
  const captured = a.rec.captured.length;
  if (a.ch.libs.length === 1 && !(captured && a.ch.stones.length === 1)) {
    return `Careful: after this ${a.ch.stones.length === 1 ? 'stone has' : `your ${a.ch.stones.length} stones have`} only one liberty. ${oppName} can capture at ${pointName(a.ch.libs[0])}.`;
  }
  if (NB[m].every((q) => s.board[q] === me) && !captured) return 'This fills one of your own eyes. Groups need two eyes to live: only do this if you mean to.';
  return null;
}

// ---------------------------------------------------------------------------
// Review explanations

export function explain(s, m, a, rank, oppName) {
  const me = s.toMove, opp = other(me);
  const tags = new Set();
  const pos = [], neg = [];
  if (m === PASS) {
    if (rank >= 3) { neg.push(`Passing gave something away: ${a && a.best >= 0 ? pointName(a.best) : 'a move'} was still worth playing.`); tags.add('Ending the game'); }
    return { text: rank >= 3 ? neg.join(' ') : 'Passed: nothing left worth playing.', tags: [...tags] };
  }
  if (m >= RESIGN) return { text: m === DONE ? 'The game was counted.' : m === RESUME ? 'Play resumed to settle which stones are dead.' : 'Marked stones as dead or alive.', tags: [] };
  const mineBefore = chains(s.board, me).filter((c) => c.libs.length === 1);
  const theirsBefore = chains(s.board, opp).filter((c) => c.libs.length === 1 && captureAt(s, c) !== null);
  const r = afterMove(s, m);
  if (!r) return { text: '', tags: [] };
  const { t, rec, ch } = r;
  if (rec.captured.length) pos.push(`Captures ${some(rec.captured.length)}.`);
  const saved = mineBefore.filter((c) => c.stones.every((x) => t.board[x] === me) && chainAt(t.board, c.stones[0]).libs.length >= 2);
  if (saved.length) pos.push(`Gets ${saved.length === 1 && saved[0].stones.length === 1 ? 'the stone' : 'stones'} at ${where(saved[0])} out of atari.`);
  const newAtari = chains(t.board, opp).filter((c) => c.libs.length === 1 && c.stones.some((x) => NB[x].includes(m)));
  if (newAtari.length >= 2) pos.push('Double atari: two groups in atari at once.');
  else if (newAtari.length === 1 && !rec.captured.length) pos.push(`Puts ${some(newAtari[0].stones.length)} in atari.`);
  if (ch && ch.libs.length === 1 && !(rec.captured.length && ch.stones.length === 1)) { neg.push(`Leaves your ${stonesWord(ch.stones.length)} in atari: ${oppName} can capture at ${pointName(ch.libs[0])}.`); tags.add('Liberties'); }
  if (rank >= 3) {
    const missedCap = theirsBefore.filter((c) => !rec.captured.includes(c.stones[0]));
    if (missedCap.length && a && a.best === captureAt(s, missedCap[0])) { neg.push(`Missed capturing ${some(missedCap[0].stones.length)} at ${where(missedCap[0])}.`); tags.add('Capturing'); }
    const unsaved = mineBefore.filter((c) => !saved.includes(c) && c.stones.length >= 2);
    if (unsaved.length && a && unsaved[0].libs.includes(a.best)) { neg.push(`Your ${stonesWord(unsaved[0].stones.length)} at ${where(unsaved[0])} were in atari and could be saved.`); tags.add('Saving stones'); }
    if (!neg.length && a && a.best >= 0) {
      // Bigger elsewhere: territory or a weak group.
      const own = a.ownership || [];
      const sign = me === GOLD ? 1 : -1;
      const settled = own.length && Math.abs(own[m]) > 0.85;
      neg.push(settled ? `That point was already settled. ${pointName(a.best)} was bigger.` : `${pointName(a.best)} was the bigger move.`);
      tags.add(settled ? 'Big points' : 'Reading');
      if (own.length && own[a.best] * sign < -0.2) tags.add('Life and death');
    }
  }
  const text = rank >= 3 ? [...neg, ...pos].join(' ') : [...pos, ...neg].join(' ') || (rank === 0 ? 'The engine\'s choice too.' : 'A solid move.');
  return { text, tags: [...tags] };
}

// ---------------------------------------------------------------------------
// Lessons and puzzles

/**
 * A position for a lesson or puzzle: { gold: ['C3', …], blue: [...], toMove: 'gold'|'blue',
 * moves: 'C3 D4 …' (played from an empty board instead), scoring, handicap }.
 */
export function setupPosition(spec, o = {}) {
  const s = newGame({ scoring: spec.scoring || o.scoring, handicap: 0 });
  if (spec.moves !== undefined) {
    for (const nm of spec.moves.split(/\s+/).filter(Boolean)) playMove(s, parsePoint(nm));
    return s;
  }
  for (const c of spec.gold || []) s.board[parsePoint(c)] = GOLD;
  for (const c of spec.blue || []) s.board[parsePoint(c)] = BLUE;
  s.toMove = spec.toMove === 'blue' ? BLUE : GOLD;
  if (spec.ko) s.ko = parsePoint(spec.ko);
  s.seen = new Map([[String.fromCharCode.apply(null, s.board), 1]]);
  if (spec.ko) {
    // The opponent has just taken a ko: retaking at `ko` would recreate the position before
    // their capture (their capturing stone gone, our stone back on the ko point), so mark
    // that position as already seen.
    const ko = parsePoint(spec.ko);
    const capturer = NB[ko].find((q) => s.board[q] === other(s.toMove) && chainAt(s.board, q).stones.length === 1 && chainAt(s.board, q).libs.length === 1);
    if (capturer !== undefined) {
      const b = s.board.slice();
      b[capturer] = EMPTY; b[ko] = s.toMove;
      s.seen.set(String.fromCharCode.apply(null, b), 1);
    }
  }
  return s;
}

export const checkGoal = (s, m, goal) => goalCheck(s, m, goal);
export const solutions = (s, goal) => goalSolutions(s, goal).map(pointName);

// ---------------------------------------------------------------------------
// Statistics for one game, from your side.

export function gameStats(moves, you, o = {}) {
  const s = newState(o);
  const opp = other(you);
  let captured = 0, lost = 0, ataris = 0, saves = 0, missedSaves = 0, passes = 0;
  for (const mv of moves) {
    const m = fixOld(mv);
    const p = s.toMove;
    if (s.scoring || m >= RESIGN) { playMove(s, m); continue; }
    if (p === you && m >= 0) {
      const inAtari = chains(s.board, you).filter((c) => c.libs.length === 1 && c.stones.length >= 2);
      const rec = playMove(s, m);
      captured += rec.captured.length;
      if (chains(s.board, opp).some((c) => c.libs.length === 1 && c.stones.some((x) => NB[x].includes(m)))) ataris++;
      for (const c of inAtari) { if (s.board[c.stones[0]] === you && chainAt(s.board, c.stones[0]).libs.length >= 2) saves++; else missedSaves++; }
      continue;
    }
    const rec = playMove(s, m);
    if (m === PASS && p === you) passes++;
    if (p === opp) lost += rec.captured.length;
  }
  const k = komiFor(o);
  const over = s.over;
  const margin = over && over.gold !== undefined ? (you === GOLD ? over.gold - over.blue : over.blue - over.gold) : null;
  return { captured, lost, ataris, saves, missedSaves, passes, scoring: k.scoring, handicap: k.handicap, margin, endedBy: over ? over.reason : null, length: moves.length };
}

export { score, GOLD, BLUE, EMPTY, N, NN, plural };

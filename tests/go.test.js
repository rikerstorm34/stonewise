import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/go/rules.js';
import * as E from '../js/go/engine.js';
import { chooseMove, estimateDead, LEVELS } from '../js/go/ai.js';
import { solveCapture, bensonAlive } from '../js/go/tactics.js';
import { UNITS } from '../js/go/lessons.js';
import { BANK } from '../js/go/puzzle-bank.js';

const P = R.parsePoint;
const game = (moves, o = {}) => { const s = R.newGame(o); for (const m of moves) R.play(s, typeof m === 'string' ? P(m) : m); return s; };
let seed = 7;
const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test('names: columns A–J without I, rows from the bottom', () => {
  assert.equal(R.pointName(0), 'A9');
  assert.equal(R.pointName(80), 'J1');
  assert.equal(P('E5'), 40);
  assert.equal(P('C3'), 6 * 9 + 2);
  assert.equal(P('I5'), null);
});

test('capture, prisoners and the capturing move goes first', () => {
  const s = game(['E5', 'E6', 'A1', 'D5', 'A2', 'F5', 'A3', 'E4']);
  assert.equal(s.board[P('E5')], R.EMPTY);
  assert.equal(s.prisoners[R.BLUE], 1);
  // A move into an eye that captures is legal even with no liberties of its own.
  const t = E.setupPosition({ gold: ['A3', 'B3', 'C2', 'C1', 'D3'], blue: ['A2', 'B2', 'B1'], toMove: 'gold' });
  assert.equal(R.illegalReason(t, P('A1')), null);
  R.play(t, P('A1'));
  assert.equal(t.prisoners[R.GOLD], 3);
});

test('suicide is illegal', () => {
  const s = E.setupPosition({ gold: ['A3', 'B3', 'C1'], blue: ['A2', 'B2', 'B1'], toMove: 'gold' });
  assert.match(R.illegalReason(s, P('A1')), /Suicide/);
});

test('ko: no immediate retake; allowed after a threat elsewhere', () => {
  const s = E.setupPosition({ gold: ['D5', 'E6', 'E4'], blue: ['E5', 'F6', 'G5', 'F4'], toMove: 'gold' });
  R.play(s, P('F5'));
  assert.match(R.illegalReason(s, P('E5')), /Ko/);
  R.play(s, P('A9'));
  R.play(s, P('J1'));
  assert.equal(R.illegalReason(s, P('E5')), null);
  // A lesson position can start with a ko already taken.
  const t = E.setupPosition({ gold: ['D5', 'E6', 'E4', 'F5'], blue: ['F6', 'G5', 'F4'], toMove: 'blue', ko: 'E5' });
  assert.match(R.illegalReason(t, P('E5')), /Ko/);
});

test('undo restores everything', () => {
  const s = game(['E5', 'E6', 'A1', 'D5', 'A2', 'F5', 'A3']);
  const before = JSON.stringify([Array.from(s.board), s.prisoners, s.toMove]);
  R.play(s, P('E4'));
  R.undo(s);
  assert.equal(JSON.stringify([Array.from(s.board), s.prisoners, s.toMove]), before);
  assert.equal(R.illegalReason(s, P('E4')), null);
});

test('two passes start counting; dead stones, area and territory scores', () => {
  // Gold owns the left four columns, Blue the right four; a dead Blue stone sits in Gold's area.
  const gold = ['D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1'];
  const blue = ['E9', 'E8', 'E7', 'E6', 'E5', 'E4', 'E3', 'E2', 'E1', 'B5'];
  for (const scoring of ['area', 'territory']) {
    const s = E.setupPosition({ gold, blue, toMove: 'gold', scoring });
    R.play(s, R.PASS); R.play(s, R.PASS);
    assert.ok(s.scoring);
    R.play(s, R.DEAD + P('B5'));
    assert.ok(s.dead.has(P('B5')));
    R.play(s, R.DONE);
    const sc = s.over;
    if (scoring === 'area') { assert.equal(sc.gold, 36); assert.equal(sc.blue, 45 + 7.5); }
    else { assert.equal(sc.gold, 27 + 1); assert.equal(sc.blue, 36 + 6.5); }
    assert.equal(sc.winner, R.BLUE);
  }
  // Resume goes back to playing.
  const t = game([R.PASS, R.PASS]);
  R.play(t, R.RESUME);
  assert.ok(!t.scoring);
  assert.equal(R.illegalReason(t, P('E5')), null);
});

test('handicap stones, komi and who moves first', () => {
  const s = R.newGame({ handicap: 3, scoring: 'area' });
  assert.deepEqual(['G7', 'C3', 'G3'].map((x) => s.board[P(x)]), [R.GOLD, R.GOLD, R.GOLD]);
  assert.equal(s.toMove, R.BLUE);
  assert.deepEqual([s.opts.komi, s.opts.comp], [0.5, 3]);
  assert.deepEqual([R.komiFor({ scoring: 'territory', handicap: 2 }).komi, R.komiFor({ scoring: 'territory', handicap: 2 }).comp], [0.5, 0]);
  assert.equal(R.handicapPoints(5).length, 5);
  assert.equal(R.handicapPoints(9).length, 9);
});

test('capture game ends at the first capture', () => {
  const s = game(['E5', 'E6', 'A1', 'D5', 'A2', 'F5', 'A3', 'E4'], { captureGo: 1 });
  assert.equal(s.over.winner, R.BLUE);
  assert.equal(s.over.reason, 'capture');
});

test('reading: ladders, breakers, life and death, Benson', () => {
  const lad = E.setupPosition({ gold: ['D5', 'E6', 'F4'], blue: ['E5'], toMove: 'gold' });
  R.play(lad, P('F5'));
  assert.equal(solveCapture(lad.board, P('E5'), R.BLUE), true);
  const broken = E.setupPosition({ gold: ['D5', 'E6', 'F4'], blue: ['E5', 'B2'], toMove: 'gold' });
  R.play(broken, P('F5'));
  assert.equal(solveCapture(broken.board, P('E5'), R.BLUE), false);
  const eyes = E.setupPosition({ gold: ['A3', 'B3', 'C3', 'D3', 'E2', 'E1', 'D4'], blue: ['A2', 'B2', 'C2', 'D2', 'B1', 'D1'], toMove: 'gold' });
  assert.ok(bensonAlive(eyes.board, R.BLUE).has(P('B2')));
  assert.equal(solveCapture(eyes.board, P('B2'), R.GOLD), false);
});

test('every lesson puzzle has a correct, complete answer list', () => {
  let n = 0;
  for (const u of UNITS) for (const l of u.lessons) for (const st of l.steps) {
    if (st.type === 'read' && st.board) E.setupPosition(st.board);
    if (st.type !== 'puzzle') continue;
    const s = E.setupPosition(st.setup);
    for (const sg of st.stages) {
      const want = (sg.accept || [sg.answer]).slice().sort();
      assert.deepEqual(E.solutions(s, sg.goal).sort(), want, `${l.id} ${st.title}`);
      assert.ok(want.includes(sg.answer));
      R.play(s, P(sg.answer));
      if (sg.reply) R.play(s, P(sg.reply));
      n++;
    }
  }
  assert.ok(n >= 15);
});

test('every bank puzzle has a correct, complete answer list', () => {
  for (const p of BANK) {
    const s = E.setupPosition(p.setup);
    assert.deepEqual(E.solutions(s, p.goal).sort(), p.accept.slice().sort(), p.id);
  }
});

test('bots: legal moves, captures, passing and the count', () => {
  // A capture in one: every level takes it.
  const s = E.setupPosition({ gold: ['D5', 'E6', 'F5', 'C7', 'G7', 'C3', 'G3'], blue: ['E5', 'H8', 'B2', 'H2', 'B8'], toMove: 'gold' });
  // Fixed numbers of simulations (not seconds), so a busy machine can't change the result.
  const saved = { ...LEVELS[3] };
  LEVELS[3].timeMs = undefined;
  try { assert.equal(chooseMove(s, 3, rng), P('E4'), 'level 3'); } finally { Object.assign(LEVELS[3], saved); }
  // A short game between two quick bots ends with passes and a sensible count.
  const g = R.newGame({ scoring: 'area' });
  let n = 0;
  while (!g.scoring && n < 200) { const m = chooseMove(g, 2, rng); assert.equal(R.illegalReason(g, m), null); R.play(g, m); n++; }
  assert.ok(g.scoring, 'the game ends with two passes');
  for (const p of estimateDead(g, 600, rng)) if (!g.dead.has(p)) R.play(g, R.DEAD + p);
  R.play(g, R.DONE);
  assert.ok(g.over.gold + g.over.blue > 70, 'most of the board is counted');
});

test('engine replays games with counting moves', () => {
  const moves = [P('E5'), R.PASS, R.PASS, R.DONE];
  const s = E.replay(moves, { scoring: 'area' });
  assert.ok(E.isOver(s));
  assert.equal(E.outcome(s).winner, R.GOLD);
  assert.equal(E.moveName(R.PASS), 'pass');
  assert.equal(E.moveName(R.DEAD + P('C3')), 'dead C3');
});

test('saved moves survive encoding, including point 78 (G1)', async () => {
  const { encodeMoves, decodeMoves } = await import('../js/games/shell.js');
  const moves = [78, -1, 0, 80, 77, 79, R.DEAD + 78, R.DONE, -2];
  assert.deepEqual(decodeMoves(encodeMoves(moves)), moves);
  // An old record where G1 was stored as '~' still replays.
  assert.equal(E.replay([P('E5'), -2], {}).board[P('G1')], R.BLUE);
});

test('classic games: every 9×9 game replays legally and every Shusaku game replays cleanly', async () => {
  const { GAMES9, SHUSAKU } = await import('../js/go/classic-games.js');
  const { replay19 } = await import('../js/go/classics-view.js');
  assert.equal(GAMES9.length, 69);
  assert.equal(SHUSAKU.length, 469);
  const ids = new Set();
  for (const g of GAMES9) {
    assert.ok(!ids.has(g.id), 'duplicate id ' + g.id); ids.add(g.id);
    const moves = [...g.m].map((ch) => (ch === '!' ? R.PASS : ch.charCodeAt(0) - 48));
    assert.ok(moves.length >= 10, g.id);
    for (const m of moves) assert.ok(m === R.PASS || (m >= 0 && m < 81), `${g.id}: bad point ${m}`);
    const s = E.replay(moves, { scoring: 'territory', komi: g.km });
    assert.equal(s.history.length, moves.length, g.id);
  }
  for (const g of SHUSAKU) {
    assert.ok(!ids.has(g.id), 'duplicate id ' + g.id); ids.add(g.id);
    assert.ok(g.m.length >= 20, `${g.id}: a game record needs moves`);
    const st = replay19(g);
    assert.equal(st.length, g.m.length / 2 + 1, g.id);
    for (let k = 1; k < st.length; k++) {
      const { move, by, board } = st[k];
      if (move === R.PASS) continue;
      assert.equal(st[k - 1].board[move], 0, `${g.id}: move ${k} on an occupied point`);
      assert.equal(board[move], by, `${g.id}: move ${k} is suicide`);
    }
  }
});

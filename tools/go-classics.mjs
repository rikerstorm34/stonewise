// Converts the public-domain game records from A.E. Brouwer's archive
// (https://homepages.cwi.nl/~aeb/go/games/, "The games here are in the public domain") into
// js/go/classic-games.js. Only moves, players, dates, results, komi and the event are kept;
// all commentary is dropped. Every game is replayed: 9×9 games with this app's rules, 19×19
// games with a plain capture replay; a game with an illegal move is left out.
//
// Usage: node tools/go-classics.mjs <dir with 9×9 .sgf files> <dir with Shusaku .sgf files>
import fs from 'node:fs';
import path from 'node:path';
import * as R from '../js/go/rules.js';

const [, , dir9, dirS] = process.argv;

/** Main line of an SGF file: { props of the root, moves: [{c:'B'|'W', p:'dd'|''}], setup }. */
function parseSgf(text) {
  const props = {}, moves = [], setup = { AB: [], AW: [] };
  let i = 0, depth = 0, node = 0, mainDone = false;
  const skipVariation = () => { let d = 0; for (; i < text.length; i++) { if (text[i] === '[') { i = text.indexOf(']', i); while (text[i - 1] === '\\') i = text.indexOf(']', i + 1); } else if (text[i] === '(') d++; else if (text[i] === ')') { d--; if (d < 0) return; } } };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '(') { depth++; if (depth > 1 && mainDone) { i++; skipVariation(); continue; } i++; continue; }
    if (ch === ')') { depth--; mainDone = true; i++; continue; }
    if (ch === ';') { node++; i++; continue; }
    if (/[A-Z]/.test(ch)) {
      let id = '';
      while (/[A-Z]/.test(text[i])) id += text[i++];
      const vals = [];
      while (true) {
        while (/\s/.test(text[i])) i++;
        if (text[i] !== '[') break;
        let j = i + 1, v = '';
        while (j < text.length && text[j] !== ']') { if (text[j] === '\\') j++; v += text[j++]; }
        vals.push(v);
        i = j + 1;
      }
      if (id === 'B' || id === 'W') moves.push({ c: id, p: vals[0] || '' });
      else if ((id === 'AB' || id === 'AW') && moves.length === 0) setup[id].push(...vals);
      else if (node <= 1 && !(id in props)) props[id] = vals[0];
      continue;
    }
    i++;
  }
  return { props, moves, setup };
}

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

/** Replay on an n×n board with captures (no ko check). Returns false on an occupied point or suicide. */
function replayPlain(n, setup, moves) {
  const b = new Int8Array(n * n);
  const idx = (p) => (p.charCodeAt(1) - 97) * n + (p.charCodeAt(0) - 97);
  for (const p of setup.AB) b[idx(p)] = 1;
  for (const p of setup.AW) b[idx(p)] = 2;
  const nb = (i) => { const r = Math.floor(i / n), c = i % n, o = []; if (r) o.push(i - n); if (r < n - 1) o.push(i + n); if (c) o.push(i - 1); if (c < n - 1) o.push(i + 1); return o; };
  const libs = (i) => { const col = b[i], st = [i], seen = new Set([i]); let l = 0; const ls = new Set(); for (let k = 0; k < st.length; k++) for (const q of nb(st[k])) { if (b[q] === 0) ls.add(q); else if (b[q] === col && !seen.has(q)) { seen.add(q); st.push(q); } } l = ls.size; return { st, l }; };
  for (const m of moves) {
    if (!m.p || m.p === 'tt' || (n <= 19 && m.p.charCodeAt(0) - 97 >= n)) continue; // pass
    const i = idx(m.p);
    if (b[i]) return false;
    const col = m.c === 'B' ? 1 : 2;
    b[i] = col;
    for (const q of nb(i)) if (b[q] && b[q] !== col) { const c = libs(q); if (!c.l) for (const x of c.st) b[x] = 0; }
    if (!libs(i).l) return false;
  }
  return true;
}

const out9 = [], outS = [];
// 9×9 professional games.
for (const f of fs.readdirSync(dir9).filter((x) => x.endsWith('.sgf')).sort()) {
  const g = parseSgf(fs.readFileSync(path.join(dir9, f), 'latin1'));
  if (g.props.SZ !== '9' || g.setup.AB.length || g.setup.AW.length) continue;
  // Must alternate Black, White from an empty board, and replay legally under this app's rules.
  let ok = g.moves.length >= 10 && g.moves.every((m, k) => m.c === (k % 2 ? 'W' : 'B'));
  const moves = [];
  if (ok) {
    const s = R.newGame({ scoring: 'territory', komi: Number(g.props.KM || 0) });
    for (const m of g.moves) {
      const p = !m.p || m.p === 'tt' ? R.PASS : (m.p.charCodeAt(1) - 97) * 9 + (m.p.charCodeAt(0) - 97);
      if (R.illegalReason(s, p)) { ok = false; break; }
      R.play(s, p);
      moves.push(p);
    }
  }
  if (!ok) { console.log('skip', f); continue; }
  const coll = f.split('__')[0];
  out9.push({ id: 'g9-' + (out9.length + 1), coll, b: clean(g.props.PB), w: clean(g.props.PW), dt: clean(g.props.DT), re: clean(g.props.RE), km: Number(g.props.KM || 0), ev: clean(g.props.EV || g.props.GN || ''), m: moves.map((p) => (p === R.PASS ? '!' : String.fromCharCode(48 + p))).join('') });
}
// Shusaku's games (19×19).
for (const f of fs.readdirSync(dirS).filter((x) => x.endsWith('.sgf')).sort((a, b) => parseInt(a) - parseInt(b))) {
  const g = parseSgf(fs.readFileSync(path.join(dirS, f), 'latin1'));
  const n = Number(g.props.SZ || 19);
  const alternates = g.moves.every((m, k) => m.c === g.moves[0].c ? k % 2 === 0 : k % 2 === 1);
  if (n !== 19 || g.moves.length < 10 || !alternates || !replayPlain(19, g.setup, g.moves)) { console.log('skip', f); continue; }
  outS.push({ id: 'shusaku-' + parseInt(f), b: clean(g.props.PB), w: clean(g.props.PW), dt: clean(g.props.DT), re: clean(g.props.RE), ev: clean(g.props.EV || ''),
    ab: g.setup.AB.join(''), aw: g.setup.AW.join(''), m: g.moves.map((m) => (m.p && m.p !== 'tt' ? m.p : '..')).join(''), first: g.moves.length && g.moves[0].c === 'W' ? 'W' : 'B' });
}
const header = `// Generated by tools/go-classics.mjs from A.E. Brouwer's public-domain game collection
// (https://homepages.cwi.nl/~aeb/go/games/). Moves, players, dates and results only.
// GAMES9: ${out9.length} professional 9×9 games (moves: one character per point, '!' = pass).
// SHUSAKU: ${outS.length} games of Honinbo Shusaku on 19×19 (moves: SGF letters, '..' = pass; ab/aw = handicap stones).
`;
fs.writeFileSync('js/go/classic-games.js', header + `export const GAMES9 = ${JSON.stringify(out9)};\nexport const SHUSAKU = ${JSON.stringify(outS)};\n`);
console.log(`wrote ${out9.length} 9×9 games and ${outS.length} Shusaku games`);

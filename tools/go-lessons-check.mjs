// Prints every Go lesson puzzle with its board and all correct answers (read out by the solver).
// Usage: node tools/go-lessons-check.mjs [lessonId]
import { UNITS } from '../js/go/lessons.js';
import * as E from '../js/go/engine.js';

const only = process.argv[2];
const show = (s) => {
  const rows = [];
  for (let r = 0; r < 9; r++) {
    let line = `${9 - r} `;
    for (let c = 0; c < 9; c++) { const v = s.board[r * 9 + c]; line += v === 1 ? ' X' : v === 2 ? ' O' : ' .'; }
    rows.push(line);
  }
  rows.push('   A B C D E F G H J');
  return rows.join('\n');
};
let bad = 0;
for (const u of UNITS) for (const l of u.lessons) {
  if (only && l.id !== only) continue;
  l.steps.forEach((st, i) => {
    if (st.type !== 'puzzle') return;
    const s = E.setupPosition(st.setup);
    console.log(`\n== ${l.id} step ${i} · ${st.title} (X = Gold, O = Blue; ${s.toMove === 1 ? 'Gold' : 'Blue'} to move)`);
    console.log(show(s));
    for (const sg of st.stages) {
      const t0 = Date.now();
      const sol = E.solutions(s, sg.goal);
      const want = (sg.accept || [sg.answer]).slice().sort();
      const ok = JSON.stringify(sol.slice().sort()) === JSON.stringify(want);
      if (!ok) bad++;
      console.log(`${ok ? 'OK ' : 'BAD'} goal ${JSON.stringify(sg.goal)} → solutions [${sol.join(' ')}] want [${want.join(' ')}] (${Date.now() - t0} ms)`);
      E.play(s, E.parseMove(sg.answer));
      if (sg.reply) E.play(s, E.parseMove(sg.reply));
    }
  });
}
console.log(`\n${bad} stage(s) to fix`);

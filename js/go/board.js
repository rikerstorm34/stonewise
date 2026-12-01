// Go board (SVG): lines on the ivory board with the Greek-key frame; stones sit on the
// intersections. Works for 9×9 (play) and 19×19 (classic games viewer).
import { el, addDefs, keyFrame, bindPointer } from '../games/svg.js';

const EMPTY = 0, GOLD = 1;
const COLS = 'ABCDEFGHJKLMNOPQRST';
const STARS = { 9: [[2, 2], [6, 2], [2, 6], [6, 6], [4, 4]], 13: [[3, 3], [9, 3], [3, 9], [9, 9], [6, 6]], 19: [[3, 3], [9, 3], [15, 3], [3, 9], [9, 9], [15, 9], [3, 15], [9, 15], [15, 15]] };

export function createBoard(host, handlers, options = {}) {
  const n = options.boardSize || 9;
  const S = n <= 9 ? 52 : 28;           // spacing between lines
  const BAND = 16, M = n <= 9 ? 30 : 24;
  const O = BAND + M;                    // first line
  const TOTAL = O * 2 + S * (n - 1);
  const R = S * 0.47;
  const cx = (i) => O + (i % n) * S;
  const cy = (i) => O + Math.floor(i / n) * S;
  const svg = el('svg', { viewBox: `0 0 ${TOTAL} ${TOTAL}`, class: 'board-svg go-svg', role: 'img' });
  const refs = addDefs(svg);
  keyFrame(svg, refs, 0, 0, TOTAL, TOTAL);
  el('rect', { x: BAND, y: BAND, width: TOTAL - BAND * 2, height: TOTAL - BAND * 2, rx: 4, fill: '#F7F5EE', stroke: '#2F44B0', 'stroke-width': 2 }, svg);
  const grid = el('g', { stroke: '#7F89A8', 'stroke-width': n <= 9 ? 1.4 : 1, 'shape-rendering': 'crispEdges' }, svg);
  for (let i = 0; i < n; i++) {
    el('line', { x1: O, y1: O + i * S, x2: O + (n - 1) * S, y2: O + i * S }, grid);
    el('line', { x1: O + i * S, y1: O, x2: O + i * S, y2: O + (n - 1) * S }, grid);
  }
  for (const [x, y] of STARS[n] || []) el('circle', { cx: O + x * S, cy: O + y * S, r: n <= 9 ? 4 : 3, fill: '#55607F' }, svg);
  const labels = el('g', { fill: '#6E7899', 'font-size': n <= 9 ? 13 : 10, 'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle' }, svg);
  for (let i = 0; i < n; i++) {
    el('text', { x: O + i * S, y: BAND + (n <= 9 ? 19 : 15) }, labels).textContent = COLS[i];
    el('text', { x: BAND + (n <= 9 ? 13 : 10), y: O + i * S + 4.5 }, labels).textContent = String(n - i);
  }
  const layers = { terr: el('g', {}, svg), stones: el('g', {}, svg), marks: el('g', {}, svg) };
  host.appendChild(svg);
  bindPointer(svg, (x, y) => {
    const c = Math.round((x - O) / S), r = Math.round((y - O) / S);
    if (c < 0 || r < 0 || c >= n || r >= n) return null;
    if ((x - O - c * S) ** 2 + (y - O - r * S) ** 2 > (S * 0.55) ** 2) return null;
    return r * n + c;
  }, handlers);

  return {
    svg,
    setLabels(show) { labels.style.display = show ? '' : 'none'; },
    /**
     * @param {object} s  Go state ({ board })
     * @param {object} ov { last, ghost, ghostWarn, hints: [], threats: [], rings: [{cell,color}],
     *                      dead: [], territory: { 1: [], 2: [] }, numbers: [{cell, text}] }
     */
    render(s, ov = {}) {
      layers.terr.replaceChildren();
      layers.stones.replaceChildren();
      layers.marks.replaceChildren();
      const dead = new Set(ov.dead || []);
      const mk = layers.marks;
      for (let i = 0; i < n * n; i++) {
        const v = s.board[i];
        if (v === EMPTY) continue;
        el('circle', { cx: cx(i), cy: cy(i), r: R, fill: v === GOLD ? refs.p1 : refs.p2, filter: dead.has(i) ? '' : refs.shadow, opacity: dead.has(i) ? 0.4 : 1 }, layers.stones);
      }
      // Territory: small squares in the owner's colour (dead stones' points included).
      const T = ov.territory || {};
      for (const [owner, pts] of Object.entries(T)) {
        for (const i of pts) {
          const w = S * 0.32;
          el('rect', { x: cx(i) - w / 2, y: cy(i) - w / 2, width: w, height: w, rx: 2, fill: Number(owner) === GOLD ? '#D59A2A' : '#3C5FD6', stroke: '#FFFFFF', 'stroke-width': 0.8 }, layers.terr);
        }
      }
      for (const i of dead) {
        const d = R * 0.42;
        el('path', { d: `M${cx(i) - d} ${cy(i) - d}L${cx(i) + d} ${cy(i) + d}M${cx(i) + d} ${cy(i) - d}L${cx(i) - d} ${cy(i) + d}`, stroke: '#C0392B', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, mk);
      }
      if (ov.last !== undefined && ov.last !== null && ov.last >= 0 && ov.last < n * n && s.board[ov.last] !== EMPTY) {
        el('circle', { cx: cx(ov.last), cy: cy(ov.last), r: R * 0.32, fill: 'none', stroke: s.board[ov.last] === GOLD ? '#5A3A06' : '#FFFFFF', 'stroke-width': 2 }, mk);
      }
      for (const nm of ov.numbers || []) {
        el('text', { x: cx(nm.cell), y: cy(nm.cell) + 4, 'text-anchor': 'middle', 'font-size': n <= 9 ? 15 : 10, 'font-weight': 600, 'font-family': 'Inter, sans-serif', fill: s.board[nm.cell] === GOLD ? '#3A2604' : s.board[nm.cell] === EMPTY ? '#141A3A' : '#FFFFFF' }, mk).textContent = nm.text;
      }
      for (const i of ov.threats || []) el('circle', { cx: cx(i), cy: cy(i), r: R * 0.9, fill: 'none', stroke: '#D9661C', 'stroke-width': 2.6, 'stroke-dasharray': '5 4', class: 'pulse' }, mk);
      for (const i of ov.hints || []) el('circle', { cx: cx(i), cy: cy(i), r: R * 0.9, fill: 'rgba(142,214,207,0.35)', stroke: '#1E7F79', 'stroke-width': 2.6, class: 'pulse' }, mk);
      for (const r of ov.rings || []) if (r.cell >= 0 && r.cell < n * n) el('circle', { cx: cx(r.cell), cy: cy(r.cell), r: R + 3, fill: 'none', stroke: r.color, 'stroke-width': 3 }, mk);
      if (ov.ghost !== undefined && ov.ghost !== null && ov.ghost >= 0 && ov.ghost < n * n) {
        el('circle', { cx: cx(ov.ghost), cy: cy(ov.ghost), r: R, fill: s.toMove === GOLD ? refs.p1 : refs.p2, opacity: 0.55 }, mk);
        el('circle', { cx: cx(ov.ghost), cy: cy(ov.ghost), r: R + 2.5, fill: 'none', stroke: ov.ghostWarn ? '#D9661C' : '#2F44B0', 'stroke-width': 2.2 }, mk);
      }
      svg.setAttribute('aria-label', `Go board ${n} by ${n}${s.history ? `, ${s.history.length} moves played` : ''}.`);
    },
  };
}

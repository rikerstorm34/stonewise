// Classic games for the Go section (#/go/classics…): professional 9×9 games (with engine
// analysis and "play on from here") and the games of Honinbo Shusaku on 19×19 (replay only).
// Game records come from A.E. Brouwer's public-domain collection; the notes are original.
import { createBoard } from './board.js';
import { PASS, GOLD, BLUE, pointName } from './rules.js';

let DATA = null;
const load = () => (DATA ? Promise.resolve(DATA) : import('./classic-games.js').then((m) => (DATA = m)));

const COLL = {
  NHK: 'NHK New Year 9×9 tournaments (1990, 2002, 2003)',
  ProPairgo: 'Professional pair go on 9×9 (2002–2008)',
  Go_Seigen: 'Go Seigen vs Miyamoto Naoki (1968)',
  Misc: 'Other professional 9×9 events (2000–2013)',
};
const FAMOUS = {
  'shusaku-126': 'The ear-reddening game (1846). Shusaku, 17 years old, took Black against Inoue Gennan Inseki, one of the strongest players of his time. Gennan led for much of the game; the story goes that when Shusaku played move 127, an onlooking doctor saw Gennan\'s ears turn red and knew he had been shaken. Shusaku won by 2 points.',
};
const castleNote = 'A castle game: once a year the top players of the four Go houses played in front of the shogun\'s court. Shusaku played 19 castle games between 1849 and 1861 and won every one.';
const COLS19 = 'ABCDEFGHJKLMNOPQRST';
const name19 = (i) => COLS19[i % 19] + (19 - Math.floor(i / 19));
const resultText = (re, b, w) => {
  if (!re) return 'Result not recorded';
  const m = /^([BW])\+(.*)$/.exec(re);
  if (!m) return re === '0' || /jigo|draw/i.test(re) ? 'A draw (jigo)' : re;
  const who = m[1] === 'B' ? b : w;
  return m[2] === 'R' || m[2] === 'Resign' ? `${who} won by resignation` : m[2] ? `${who} won by ${m[2]}` : `${who} won`;
};

/** 19×19 replay: board after each move, and captures. */
function replay19(g) {
  const n = 19, b = new Int8Array(n * n);
  const idx = (p) => (p.charCodeAt(1) - 97) * n + (p.charCodeAt(0) - 97);
  for (let k = 0; k < g.ab.length; k += 2) b[idx(g.ab.slice(k, k + 2))] = GOLD;
  for (let k = 0; k < g.aw.length; k += 2) b[idx(g.aw.slice(k, k + 2))] = BLUE;
  const nb = (i) => { const r = Math.floor(i / n), c = i % n, o = []; if (r) o.push(i - n); if (r < n - 1) o.push(i + n); if (c) o.push(i - 1); if (c < n - 1) o.push(i + 1); return o; };
  const chain = (i) => { const col = b[i], st = [i], seen = new Set([i]); let l = 0; for (let k = 0; k < st.length; k++) for (const q of nb(st[k])) { if (b[q] === 0) l++; else if (b[q] === col && !seen.has(q)) { seen.add(q); st.push(q); } } return { st, l }; };
  const states = [{ board: b.slice(), move: null, caps: { 1: 0, 2: 0 } }];
  const caps = { 1: 0, 2: 0 };
  let col = g.first === 'W' ? BLUE : GOLD;
  for (let k = 0; k < g.m.length; k += 2) {
    const p = g.m.slice(k, k + 2);
    let mv = PASS;
    if (p !== '..') {
      mv = idx(p);
      b[mv] = col;
      for (const q of nb(mv)) if (b[q] && b[q] !== col) { const c = chain(q); if (!c.l) { for (const x of c.st) b[x] = 0; caps[col] += c.st.length; } }
    }
    states.push({ board: b.slice(), move: mv, caps: { ...caps }, by: col });
    col = col === GOLD ? BLUE : GOLD;
  }
  return states;
}

export function extraRoute(sub, params, api) {
  if (sub === '/classics') { renderList(params, api); return true; }
  if (sub.startsWith('/classics/')) { renderGame(decodeURIComponent(sub.slice(10)), params, api); return true; }
  return false;
}

async function renderList(params, api) {
  const { app, esc, ICON, base, page } = api;
  app().innerHTML = page('Classic games', 'Classic games', 'Game records of professional players, to replay and learn from. The 9×9 games can be analysed by the engine, and you can play on against a bot from any point.') + '<p class="muted">Loading…</p>';
  const { GAMES9, SHUSAKU } = await load();
  const tab = params.get('tab') === 'shusaku' ? 'shusaku' : '9x9';
  const f = params.get('f') || '';
  const opp = params.get('o') || '';
  const link = (o) => { const q = new URLSearchParams({ tab, ...(f ? { f } : {}), ...(opp ? { o: opp } : {}), ...o }); for (const [k, v] of [...q]) if (!v) q.delete(k); return `${base}/classics?${q}`; };
  const row = (g, title, sub) => `<a class="game-row" href="${base}/classics/${esc(g.id)}">
      <span style="flex:1;min-width:0"><b>${title}</b><small class="muted">${sub}</small></span>${ICON.arrow}</a>`;
  let body;
  if (tab === '9x9') {
    const groups = Object.keys(COLL).map((c) => [c, GAMES9.filter((g) => g.coll === c)]).filter(([, l]) => l.length);
    body = groups.map(([c, list]) => `<section class="card" style="margin-bottom:14px"><h2 style="font-size:20px">${esc(COLL[c])}</h2>
      <div class="game-list" style="margin-top:8px">${list.map((g) => row(g, `${esc(g.b)} <span class="muted">(Black)</span> vs ${esc(g.w)}`, `${esc(g.dt || '')}${g.dt ? ' · ' : ''}${esc(resultText(g.re, 'Black', 'White'))} · komi ${g.km} · ${g.m.length} moves`)).join('')}</div></section>`).join('');
  } else {
    const isShu = (n) => /Shusaku/.test(n);
    const oppOf = (g) => (isShu(g.b) ? g.w : g.b);
    const counts = new Map();
    for (const g of SHUSAKU) { const o = oppOf(g); counts.set(o, (counts.get(o) || 0) + 1); }
    const opps = [...counts.entries()].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]);
    let list = SHUSAKU;
    if (f === 'castle') list = list.filter((g) => g.ev === 'Castle Game');
    if (f === 'famous') list = list.filter((g) => FAMOUS[g.id] || g.ev === 'Castle Game');
    if (opp) list = list.filter((g) => oppOf(g) === opp);
    body = `<div class="filters">
        ${[['', 'All games'], ['castle', 'Castle games'], ['famous', 'Famous games']].map(([k, l]) => `<a class="chip ${f === k ? 'on' : ''}" href="${link({ f: k })}">${l}</a>`).join('')}
        <label class="sr-only" for="cl-opp">Opponent</label>
        <select id="cl-opp" class="select"><option value="">All opponents</option>${opps.map(([o, n]) => `<option value="${esc(o)}" ${o === opp ? 'selected' : ''}>${esc(o)} (${n})</option>`).join('')}</select>
      </div>
      <p class="muted" style="margin:0 0 10px;font-size:14px">${list.length} game${list.length === 1 ? '' : 's'}. Honinbo Shusaku (1829–1862) is one of the most admired players in Go history; these games are on the full 19×19 board.</p>
      <div class="game-list">${list.slice(0, Number(params.get('n')) || 120).map((g) => {
        const shuBlack = isShu(g.b);
        return row(g, `${FAMOUS[g.id] ? '★ ' : ''}Shusaku ${shuBlack ? '(Black)' : '(White)'} vs ${esc(oppOf(g))}`, `${esc(g.dt || '')}${g.ev ? ' · ' + esc(g.ev) : ''} · ${esc(resultText(g.re, 'Black', 'White'))}${g.ab ? ` · ${g.ab.length / 2} handicap stones` : ''}`);
      }).join('')}</div>
      ${list.length > (Number(params.get('n')) || 120) ? `<a class="btn" style="margin-top:12px" href="${link({ n: (Number(params.get('n')) || 120) + 120 })}">Show more</a>` : ''}`;
  }
  app().innerHTML = page('Classic games', 'Classic games', 'Game records of professional players, to replay and learn from. The 9×9 games can be analysed by the engine, and you can play on against a bot from any point.') + `
    <div class="filters" style="margin-bottom:12px">
      <a class="chip ${tab === '9x9' ? 'on' : ''}" href="${base}/classics?tab=9x9">Professional 9×9 games (${GAMES9.length})</a>
      <a class="chip ${tab === 'shusaku' ? 'on' : ''}" href="${base}/classics?tab=shusaku">Honinbo Shusaku, 19×19 (${SHUSAKU.length})</a>
      <a class="chip" href="${base}/review">Your games</a>
    </div>${body}
    <p class="muted" style="font-size:13px;margin-top:14px">Game records from A.E. Brouwer's public-domain collection (homepages.cwi.nl/~aeb/go/games). Only the moves, players, dates and results are used; the notes here are our own.</p>`;
  document.getElementById('cl-opp')?.addEventListener('change', (e) => { location.hash = link({ o: e.target.value }).slice(1); });
}

async function renderGame(id, params, api) {
  const { app, esc, ICON, base, E, ask, toast, CLASSES, classify, startGame } = api;
  const { GAMES9, SHUSAKU } = await load();
  const g = GAMES9.find((x) => x.id === id) || SHUSAKU.find((x) => x.id === id);
  if (!g) { location.hash = `${base}/classics`; return; }
  const is9 = g.id.startsWith('g9-');
  const opts = is9 ? { scoring: 'territory', komi: g.km } : null;
  const moves9 = is9 ? [...g.m].map((ch) => (ch === '!' ? PASS : ch.charCodeAt(0) - 48)) : null;
  const states = is9 ? null : replay19(g);
  const total = is9 ? moves9.length : states.length - 1;
  const note = FAMOUS[g.id] || (g.ev === 'Castle Game' ? castleNote : is9 ? COLL[g.coll] : '');
  const S = { k: Math.min(total, Math.max(0, Number(params.get('m')) || 0)), plies: null, showBest: false, token: Math.random() };
  app().innerHTML = `
    <div class="game-head" style="margin-bottom:12px">
      <a class="icon-btn" href="${base}/classics?tab=${is9 ? '9x9' : 'shusaku'}" aria-label="Back to the classic games">${ICON.back}</a>
      <div class="title"><h1>${esc(g.b)} <span class="muted" style="font-size:16px">(Black)</span> vs ${esc(g.w)}</h1>
        <div class="eyebrow">${esc([g.dt, g.ev, resultText(g.re, 'Black', 'White'), is9 ? `9×9 · komi ${g.km}` : '19×19'].filter(Boolean).join(' · '))}</div></div>
    </div>
    <div class="game">
      <div class="stack" style="gap:12px"><div class="board-wrap go-wrap" id="board"></div>
        <div class="rv-nav" style="display:grid;grid-template-columns:repeat(4,1fr) auto;gap:8px;align-items:center">
          <button class="btn" type="button" data-go="first" aria-label="First move">⏮</button>
          <button class="btn" type="button" data-go="prev" aria-label="Previous move">◀</button>
          <button class="btn" type="button" data-go="next" aria-label="Next move">▶</button>
          <button class="btn" type="button" data-go="last" aria-label="Last move">⏭</button>
          <span class="mono" id="cl-count" style="min-width:72px;text-align:right"></span>
        </div>
        <input type="range" id="cl-range" min="0" max="${total}" value="${S.k}" aria-label="Move" style="width:100%">
      </div>
      <div class="side">
        ${note ? `<section class="card"><div class="eyebrow">About this game</div><p style="margin:6px 0 0">${esc(note)}</p></section>` : ''}
        <section class="card" id="cl-move"></section>
        ${is9 ? `<section class="card stack" id="cl-tools">
          <div class="eyebrow">Learn from it</div>
          <button class="btn" type="button" id="cl-analyse">Analyse with the engine</button>
          <div id="cl-graph"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" type="button" id="cl-play">Play on from here vs Vega</button>
          </div>
          <p class="muted" style="margin:0;font-size:13px">Playing on takes the side whose turn it is at this point, with the game's komi and territory scoring.</p>
        </section>` : '<p class="muted" style="font-size:13px;margin:0">The engine in this app plays 9×9 only, so 19×19 games are for replaying. Try to guess each move before you step forward.</p>'}
      </div>
    </div>`;
  const view = createBoard(document.getElementById('board'), { onCell: () => {} }, { boardSize: is9 ? 9 : 19 });
  view.setLabels(true);
  api.setView(view);
  const $ = (q) => document.querySelector(q);
  const nameOf = (m) => (m === PASS ? 'pass' : is9 ? pointName(m) : name19(m));
  function draw() {
    const k = S.k;
    let board, last = null, caps, mover = null, mv = null;
    if (is9) {
      const s = E.replay(moves9.slice(0, k), opts);
      board = s; caps = s.prisoners;
      if (k) { mv = moves9[k - 1]; last = mv; mover = s.history[k - 1].player; }
    } else {
      const st = states[k];
      board = { board: st.board, history: [] }; caps = st.caps;
      if (k) { mv = st.move; last = mv; mover = st.by; }
    }
    const a = S.plies && k ? S.plies[k - 1] : null;
    const cls = a && mv !== null ? classify(a, mv) : null;
    const best = a && a.best !== undefined && a.best >= 0 && cls && cls !== 'best' ? a.best : null;
    view.render(board, { last: last >= 0 ? last : null, rings: cls && mv >= 0 ? [{ cell: mv, color: CLASSES[cls].color }] : [], hints: S.showBest && best !== null ? [best] : [] });
    $('#cl-count').textContent = `${k} / ${total}`;
    $('#cl-range').value = k;
    const who = mover === GOLD ? `${g.b} (Black)` : mover === BLUE ? `${g.w} (White)` : '';
    $('#cl-move').innerHTML = k ? `<div class="eyebrow">Move ${k}</div>
        <h2 style="font-size:20px;margin-top:4px">${esc(who)}: <span class="mono">${esc(nameOf(mv))}</span>${cls ? ` <span class="cls-badge" style="--c:${CLASSES[cls].color}">${esc(CLASSES[cls].label)}</span>` : ''}</h2>
        <p class="muted" style="margin:6px 0 0;font-size:14px">Captured so far: Black ${caps[GOLD]}, White ${caps[BLUE]}.</p>
        ${best !== null ? `<button class="btn" type="button" id="cl-best" style="margin-top:8px">${S.showBest ? 'Hide' : 'Show'} the engine's move (<span class="mono">${esc(nameOf(best))}</span>)</button>` : ''}`
      : '<div class="eyebrow">Start</div><p style="margin:6px 0 0">Step through with the arrows, the slider or your keyboard\'s arrow keys.</p>';
    $('#cl-best')?.addEventListener('click', () => { S.showBest = !S.showBest; draw(); });
    if (is9) $('#cl-play').textContent = `Play on from here as ${E.replay(moves9.slice(0, k), opts).toMove === GOLD ? 'Black (Gold)' : 'White (Blue)'} vs Vega`;
  }
  const step = (w) => { S.k = w === 'first' ? 0 : w === 'last' ? total : w === 'prev' ? Math.max(0, S.k - 1) : Math.min(total, S.k + 1); S.showBest = false; draw(); };
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => step(b.dataset.go)));
  $('#cl-range').addEventListener('input', (e) => { S.k = Number(e.target.value); draw(); });
  const onKey = (e) => {
    if (!document.getElementById('cl-range')) { document.removeEventListener('keydown', onKey); return; }
    if (e.key === 'ArrowLeft') step('prev'); else if (e.key === 'ArrowRight') step('next');
  };
  document.addEventListener('keydown', onKey);
  if (is9) {
    $('#cl-play').addEventListener('click', () => {
      const s = E.replay(moves9.slice(0, S.k), opts);
      if (E.isOver(s) || s.scoring) { toast('The game is already over at this point. Step back a little.'); return; }
      startGame({ level: 4, side: s.toMove === GOLD ? 'p1' : 'p2', coachMode: 'quiet', options: opts }, moves9.slice(0, S.k), {});
    });
    $('#cl-analyse').addEventListener('click', async () => {
      const btn = $('#cl-analyse');
      btn.disabled = true;
      const t = S.token;
      try {
        const plies = await ask('analyseGame', { moves: moves9, options: opts }, (p) => { if (document.getElementById('cl-analyse') && S.token === t) btn.textContent = `Analysing… ${Math.round(p * 100)}%`; });
        if (!document.getElementById('cl-analyse')) return;
        S.plies = plies;
        btn.textContent = 'Analysis done';
        // Black's winning chances over the game.
        const pts = [0.5];
        let c = 0.5;
        const s = E.newState(opts);
        for (let i = 0; i < moves9.length; i++) {
          const a = plies[i];
          const p = s.toMove;
          if (a && a.playedChance !== null && a.playedChance !== undefined) c = p === GOLD ? a.playedChance : 1 - a.playedChance;
          pts.push(c);
          E.play(s, moves9[i]);
        }
        const W = 320, H = 100;
        $('#cl-graph').innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Black's winning chances over the game, according to the engine">
          <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="var(--border)" stroke-dasharray="3 3"/>
          <polyline points="${pts.map((v, i) => `${((i / Math.max(1, pts.length - 1)) * W).toFixed(1)},${(H - v * H).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2"/></svg>
          <p class="muted" style="margin:4px 0 0;font-size:12px">Black's winning chances by the engine (above the line: Black better). The engine is far weaker than these players, so treat its ratings as a second opinion.</p>`;
        draw();
      } catch (err) { console.error(err); btn.textContent = 'The analysis could not run'; }
    });
  }
  draw();
}

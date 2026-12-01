// Every screen the browser sweep visits (see browser-sweep.mjs).
const R = new URL('../js/', import.meta.url).href;
const { ALL_LESSONS } = await import(R + 'lessons.js');
const { PLAYABLE_1983 } = await import(R + 'master-games.js');
const out = [];
const P = ['', '/setup', '/variants', '/stats', '/stats?tab=patterns', '/learn', '/review', '/review?tab=masters', '/review?tab=masters&view=insights', '/puzzles', '/data'];
for (const p of P) out.push('#' + (p || '/'));
for (const l of ALL_LESSONS) for (let s = 0; s < l.steps.length; s++) out.push(`#/learn/${encodeURIComponent(l.id)}?s=${s}`);
for (const g of PLAYABLE_1983) out.push(`#/review/wc83-${g.n}`);
for (const fam of ['reversi', 'hex', 'go']) {
  const { UNITS } = await import(R + fam + '/lessons.js');
  for (const p of ['', '/play', '/rules', '/learn', '/puzzles', '/review', '/stats']) out.push(`#/${fam}${p}`);
  for (const u of UNITS) for (const l of u.lessons) for (let s = 0; s < l.steps.length; s++) out.push(`#/${fam}/learn/${encodeURIComponent(l.id)}?s=${s}`);
}
const { GAMES9, SHUSAKU } = await import(R + 'go/classic-games.js');
out.push('#/go/classics', '#/go/classics?tab=shusaku', '#/go/classics?tab=shusaku&f=castle', '#/go/classics?tab=shusaku&f=famous');
for (const g of [...GAMES9, ...SHUSAKU]) out.push(`#/go/classics/${g.id}`);
export const URLS = out.filter((u) => u !== '#/go/classics/shusaku-30');

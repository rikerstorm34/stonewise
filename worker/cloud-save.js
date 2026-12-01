// Sim.pente online save: a Cloudflare Worker with a D1 database bound as `DB`.
//
// Paste this whole file into the Worker's code editor (see README, "Online saving").
//
// What it stores: one row per save code, holding progress that the app has already
// compressed and ENCRYPTED in the player's browser with a key made from their save code.
// The code itself is never sent here (only a one-way fingerprint of it), so neither this
// service nor its owner can read anyone's progress or work out their code. No names,
// emails, accounts or IP addresses are stored.
//
// API (all bodies are small JSON or the sealed text):
//   GET    /save/<id>   -> 200 sealed text, header X-Rev; 404 if none
//   GET    /meta/<id>   -> 200 {"rev":n,"updated":ms,"size":bytes}; {"rev":0} if none
//   PUT    /save/<id>   body = sealed text, header X-Base-Rev = rev it was built on (0 = new)
//                       -> 200 {"rev":n}; 409 {"rev":n} if someone saved in between
//   DELETE /save/<id>   -> 204
// <id> = 64 hex characters.

const MAX_SIZE = 1_900_000;                     // D1 rows hold up to 2 MB
const ALLOWED = [/^https:\/\/rikerstorm34\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const ID = /^[0-9a-f]{64}$/;
const SEALED = /^[A-Za-z0-9+/=._-]+$/;

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS saves (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, updated INTEGER NOT NULL, data TEXT NOT NULL)').run();
  ready = true;
}

function cors(request) {
  const origin = request.headers.get('Origin') || '';
  const ok = ALLOWED.some((re) => re.test(origin));
  return {
    'Access-Control-Allow-Origin': ok ? origin : 'https://rikerstorm34.github.io',
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Base-Rev',
    'Access-Control-Expose-Headers': 'X-Rev',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

export default {
  async fetch(request, env) {
    const h = cors(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '') return json({ ok: true, service: 'sim.pente online save' }, 200, h);
    const m = url.pathname.match(/^\/(save|meta)\/([^/]+)$/);
    if (!m || !ID.test(m[2])) return json({ error: 'not found' }, 404, h);
    if (!env.DB) return json({ error: 'database not connected (add a D1 binding named DB)' }, 500, h);
    const [, kind, id] = m;
    const db = env.DB;
    try {
      await setup(db);
      if (request.method === 'GET') {
        if (kind === 'meta') {
          const row = await db.prepare('SELECT rev, updated, length(data) AS size FROM saves WHERE id = ?').bind(id).first();
          return json(row ? { rev: row.rev, updated: row.updated, size: row.size } : { rev: 0 }, 200, h);
        }
        const row = await db.prepare('SELECT rev, data FROM saves WHERE id = ?').bind(id).first();
        if (!row) return json({ error: 'none' }, 404, h);
        return new Response(row.data, { status: 200, headers: { ...h, 'Content-Type': 'text/plain', 'X-Rev': String(row.rev), 'Cache-Control': 'no-store' } });
      }
      if (kind !== 'save') return json({ error: 'not allowed' }, 405, h);
      if (request.method === 'DELETE') {
        await db.prepare('DELETE FROM saves WHERE id = ?').bind(id).run();
        return new Response(null, { status: 204, headers: h });
      }
      if (request.method === 'PUT') {
        const len = Number(request.headers.get('Content-Length') || 0);
        if (len > MAX_SIZE) return json({ error: 'too large' }, 413, h);
        const data = await request.text();
        if (data.length > MAX_SIZE) return json({ error: 'too large' }, 413, h);
        if (!data || !SEALED.test(data)) return json({ error: 'bad data' }, 400, h);
        const base = Number(request.headers.get('X-Base-Rev') || 0);
        if (!Number.isInteger(base) || base < 0) return json({ error: 'bad revision' }, 400, h);
        const now = Date.now();
        let res;
        if (base === 0) {
          res = await db.prepare('INSERT INTO saves (id, rev, updated, data) VALUES (?, 1, ?, ?) ON CONFLICT(id) DO NOTHING').bind(id, now, data).run();
        } else {
          res = await db.prepare('UPDATE saves SET rev = rev + 1, updated = ?, data = ? WHERE id = ? AND rev = ?').bind(now, data, id, base).run();
        }
        if (res.meta && res.meta.changes === 1) return json({ rev: base + 1 }, 200, h);
        const row = await db.prepare('SELECT rev FROM saves WHERE id = ?').bind(id).first();
        return json({ error: 'conflict', rev: row ? row.rev : 0 }, 409, h);
      }
      return json({ error: 'not allowed' }, 405, h);
    } catch (err) {
      // e.g. the free plan's daily limit was reached: the app keeps the progress locally and tries later.
      return json({ error: 'unavailable', detail: String(err && err.message || err).slice(0, 200) }, 503, h);
    }
  },
};

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/cloud-save.js';
import { makeCode, normaliseCode, codeId, seal, unseal, mergeData, hasProgress, createCloud, STATE_KEY } from '../js/cloud.js';

// --- Fakes: a D1 database (just the statements the worker uses) and localStorage.
function fakeD1() {
  const rows = new Map();
  let writes = 0;
  const db = {
    rows, get writes() { return writes; },
    prepare(sql) {
      const st = { args: [], bind(...a) { st.args = a; return st; } };
      st.first = async () => {
        const r = rows.get(st.args[0]);
        if (!r) return null;
        if (/length\(data\)/.test(sql)) return { rev: r.rev, updated: r.updated, size: r.data.length };
        if (/SELECT rev, data/.test(sql)) return { rev: r.rev, data: r.data };
        return { rev: r.rev };
      };
      st.run = async () => {
        if (/^CREATE/.test(sql)) return { meta: { changes: 0 } };
        if (/^INSERT/.test(sql)) {
          const [id, updated, data] = st.args;
          if (rows.has(id)) return { meta: { changes: 0 } };
          rows.set(id, { rev: 1, updated, data }); writes++;
          return { meta: { changes: 1 } };
        }
        if (/^UPDATE/.test(sql)) {
          const [updated, data, id, rev] = st.args;
          const r = rows.get(id);
          if (!r || r.rev !== rev) return { meta: { changes: 0 } };
          rows.set(id, { rev: rev + 1, updated, data }); writes++;
          return { meta: { changes: 1 } };
        }
        if (/^DELETE/.test(sql)) { rows.delete(st.args[0]); return { meta: { changes: 1 } }; }
        throw new Error('unexpected SQL ' + sql);
      };
      return st;
    },
  };
  return db;
}
class FakeStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
const URL_BASE = 'https://save.example.workers.dev';
function server() {
  const env = { DB: fakeD1() };
  const fetchFn = (url, init = {}) => worker.fetch(new Request(url, { method: init.method, body: init.body, headers: { Origin: 'https://rikerstorm34.github.io', ...(init.headers || {}) } }), env);
  return { env, fetchFn };
}
function device(srv) {
  const storage = new FakeStorage();
  const events = [];
  const cloud = createCloud({ url: URL_BASE, storage, fetchFn: srv.fetchFn, setTimer: () => 0, clearTimer: () => {}, onReplaced: (why) => events.push(why) });
  const set = (k, v) => { storage.setItem(k, JSON.stringify(v)); cloud.noteChange(k); };
  const get = (k) => JSON.parse(storage.getItem(k));
  return { storage, cloud, events, set, get };
}
const penteGame = (id, at) => [id, 'pente', 0, 1, 2, 'win', 0, 'jjkk', 0, at - 1000, at, 0];

test('save codes: random, tidy to read, forgiving to type', () => {
  const a = makeCode(), b = makeCode();
  assert.match(a, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  assert.notEqual(a, b);
  assert.equal(normaliseCode(a.toLowerCase().replace(/-/g, ' ')), a);
  assert.equal(normaliseCode('oooo iiii llll 2345'), '0000-1111-1111-2345');
  assert.equal(normaliseCode('too short'), null);
  assert.equal(normaliseCode('UUUU-UUUU-UUUU-UUUU'), null);
});

test('sealed progress only opens with the same code', async () => {
  const code = makeCode();
  const snap = { app: 'sim.pente', v: 1, at: 5, data: { 'gts.theme': '"dark"', 'gts.games': JSON.stringify([penteGame('game-marker-0123', 10)]) } };
  const text = await seal(snap, code);
  // Long markers only: short words like "g1" can turn up in random base64 by chance.
  assert.ok(!text.includes('game-marker') && !text.includes('gts.theme') && !text.includes('sim.pente'), 'nothing readable in the sealed text');
  assert.deepEqual(await unseal(text, code), snap);
  await assert.rejects(() => unseal(text, makeCode()));
  assert.equal((await codeId(code)).length, 64);
  assert.notEqual(await codeId(code), await codeId(makeCode()));
});

test('combining two versions keeps every game and the best progress', () => {
  const a = { at: 200, data: {
    'gts.games': JSON.stringify([penteGame('a2', 150), penteGame('x', 50)]),
    'gts.reversi.games': JSON.stringify([{ i: 'r1', t: 120, m: '' }]),
    'gts.lessons': JSON.stringify({ L1: { done: true, steps: { 1: { done: true, stars: 2 } } } }),
    'gts.puzzles': JSON.stringify({ count: 10, best: 3, streak: 1, items: { p1: { n: 4, ok: 3 }, p2: { n: 1, ok: 0 } } }),
    'gts.theme': '"dark"',
  } };
  const b = { at: 100, data: {
    'gts.games': JSON.stringify([penteGame('b1', 160), penteGame('x', 50)]),
    'gts.reversi.games': JSON.stringify([{ i: 'r2', t: 130, m: '' }]),
    'gts.lessons': JSON.stringify({ L1: { done: false, steps: { 1: { done: true, stars: 3 }, 2: { done: true, stars: 1 } } }, L2: { done: true, steps: {} } }),
    'gts.puzzles': JSON.stringify({ count: 12, best: 5, streak: 4, items: { p1: { n: 2, ok: 2 }, p2: { n: 3, ok: 3 } } }),
    'gts.theme': '"light"',
    'gts.hex.lessons': JSON.stringify({ H1: { done: true, steps: {} } }),
  } };
  const m = mergeData(a, b);
  assert.deepEqual(JSON.parse(m['gts.games']).map((g) => g[0]), ['b1', 'a2', 'x']);
  assert.deepEqual(JSON.parse(m['gts.reversi.games']).map((g) => g.i), ['r2', 'r1']);
  const L = JSON.parse(m['gts.lessons']);
  assert.equal(L.L1.done, true);
  assert.equal(L.L1.steps[1].stars, 3);
  assert.ok(L.L1.steps[2].done && L.L2.done);
  const P = JSON.parse(m['gts.puzzles']);
  assert.equal(P.count, 12); assert.equal(P.best, 5);
  assert.deepEqual(P.items.p1, { n: 4, ok: 3 });
  assert.deepEqual(P.items.p2, { n: 3, ok: 3 });
  assert.equal(m['gts.theme'], '"dark"', 'settings: the newer version wins');
  assert.ok(m['gts.hex.lessons']);
  assert.equal(hasProgress({ 'gts.theme': '"dark"' }), false);
  assert.equal(hasProgress(m), true);
});

test('two devices with one code stay in step, and clashes are combined', async () => {
  const srv = server();
  const A = device(srv), B = device(srv);
  A.cloud.ensureCode();
  assert.equal(await A.cloud.sync(), 'empty', 'nothing is uploaded before there is progress');
  assert.equal(srv.env.DB.rows.size, 0);

  A.set('gts.games', [penteGame('g1', 1000)]);
  A.set('gts.theme', 'dark');
  assert.equal(await A.cloud.sync(), 'saved');
  assert.equal(A.cloud.status().dirty, false);
  const row = [...srv.env.DB.rows.values()][0];
  assert.ok(!row.data.includes('gts.games') && !row.data.includes('pente'), 'the server only holds sealed data'); // long words only: short ones turn up in random base64 by chance

  // B: fresh device, enters A's code.
  B.cloud.ensureCode();
  assert.equal(await B.cloud.useCode('nope'), 'invalid');
  assert.equal(await B.cloud.useCode(makeCode()), 'none');
  assert.equal(await B.cloud.exists(makeCode()), false);
  assert.equal(await B.cloud.exists(A.cloud.status().code), true);
  assert.equal(await B.cloud.useCode(A.cloud.status().code.toLowerCase(), 'replace'), 'loaded');
  assert.deepEqual(B.get('gts.games').map((g) => g[0]), ['g1']);
  assert.equal(B.get('gts.theme'), 'dark');
  assert.equal(B.cloud.status().code, A.cloud.status().code);

  // B plays; A opens later and picks it up.
  B.set('gts.games', [penteGame('g2', 2000), penteGame('g1', 1000)]);
  assert.equal(await B.cloud.sync(), 'saved');
  assert.equal(await A.cloud.sync(), 'updated');
  assert.deepEqual(A.get('gts.games').map((g) => g[0]), ['g2', 'g1']);
  assert.deepEqual(A.events, ['updated']);
  assert.equal(A.cloud.status().dirty, false);

  // Both play without saving in between: nothing is lost.
  A.set('gts.games', [penteGame('a3', 3000), penteGame('g2', 2000), penteGame('g1', 1000)]);
  B.set('gts.games', [penteGame('b3', 3100), penteGame('g2', 2000), penteGame('g1', 1000)]);
  B.set('gts.lessons', { L1: { done: true, steps: { 1: { done: true, stars: 3 } } } });
  assert.equal(await A.cloud.sync(), 'saved');
  assert.equal(await B.cloud.sync(), 'saved');
  assert.deepEqual(B.get('gts.games').map((g) => g[0]), ['b3', 'a3', 'g2', 'g1']);
  assert.equal(await A.cloud.sync(), 'updated');
  assert.deepEqual(A.get('gts.games').map((g) => g[0]), ['b3', 'a3', 'g2', 'g1']);
  assert.equal(A.get('gts.lessons').L1.done, true);
  assert.equal(await A.cloud.sync(), 'same');

  // The state key stays on the device.
  const snap = await unseal(srv.env.DB.rows.values().next().value.data, A.cloud.status().code);
  assert.ok(!(STATE_KEY in snap.data));
});

test('switching code can combine this device\'s progress, and turning off deletes the copy', async () => {
  const srv = server();
  const A = device(srv), B = device(srv);
  A.cloud.ensureCode();
  A.set('gts.games', [penteGame('a1', 1000)]);
  await A.cloud.sync();
  B.cloud.ensureCode();
  B.set('gts.games', [penteGame('b1', 1500)]);
  await B.cloud.sync();
  assert.equal(srv.env.DB.rows.size, 2);
  assert.equal(await B.cloud.useCode(A.cloud.status().code, 'combine'), 'loaded');
  assert.deepEqual(B.get('gts.games').map((g) => g[0]), ['b1', 'a1']);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(srv.env.DB.rows.size, 1, 'the old code\'s copy is removed');
  assert.equal(await B.cloud.sync(), 'saved');
  assert.equal(await A.cloud.sync(), 'updated');
  assert.deepEqual(A.get('gts.games').map((g) => g[0]), ['b1', 'a1']);

  await A.cloud.turnOff();
  assert.equal(srv.env.DB.rows.size, 0);
  assert.equal(A.cloud.status().on, false);
  A.set('gts.theme', 'light');
  assert.equal(await A.cloud.sync(), 'off');
});

test('the online service checks what it is sent', async () => {
  const srv = server();
  const call = (path, init = {}) => srv.fetchFn(URL_BASE + path, init);
  const id = 'a'.repeat(64);
  assert.equal((await call('/save/short')).status, 404);
  assert.equal((await call('/save/' + id)).status, 404);
  assert.equal((await call('/save/' + id, { method: 'PUT', body: 'hello <script>' })).status, 400);
  assert.equal((await call('/save/' + id, { method: 'PUT', body: 'x'.repeat(1_000_001) })).status, 413);
  let r = await call('/save/' + id, { method: 'PUT', body: 's1g.abc=' });
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { rev: 1 });
  r = await call('/save/' + id, { method: 'PUT', body: 's1g.def=', headers: { 'X-Base-Rev': '0' } });
  assert.equal(r.status, 409, 'a stale save is refused');
  r = await call('/save/' + id, { method: 'PUT', body: 's1g.def=', headers: { 'X-Base-Rev': '1' } });
  assert.equal(r.status, 200);
  r = await call('/meta/' + id);
  assert.equal((await r.json()).rev, 2);
  r = await call('/save/' + id);
  assert.equal(await r.text(), 's1g.def=');
  assert.equal(r.headers.get('X-Rev'), '2');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://rikerstorm34.github.io');
  assert.equal((await call('/save/' + id, { method: 'DELETE' })).status, 204);
  assert.deepEqual(await (await call('/meta/' + id)).json(), { rev: 0 });
  const pre = await worker.fetch(new Request(URL_BASE + '/save/' + id, { method: 'OPTIONS', headers: { Origin: 'http://localhost:8765' } }), srv.env);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8765');
  const none = await worker.fetch(new Request(URL_BASE + '/meta/' + id), {});
  assert.equal(none.status, 500);
});

test('a save with changes is one request, and a clash found that way is still combined', async () => {
  const srv = server();
  let calls = [];
  const counted = { fetchFn: (url, init = {}) => { calls.push((init.method || 'GET') + ' ' + new URL(url).pathname.split('/')[1]); return srv.fetchFn(url, init); } };
  const A = device(counted), B = device(srv);
  A.set('gts.games', [penteGame('a1', 1000)]);
  assert.equal(await A.cloud.sync(), 'saved');
  const code = A.cloud.status().code;
  assert.equal(await B.cloud.useCode(code, 'replace'), 'loaded');
  // A plays on: one upload, no extra check first.
  calls = [];
  A.set('gts.games', [penteGame('a1', 1000), penteGame('a2', 2000)]);
  assert.equal(await A.cloud.sync(), 'saved');
  assert.deepEqual(calls, ['PUT save']);
  // B saves meanwhile; A's next upload clashes and both games end up on both devices.
  B.set('gts.games', [...B.get('gts.games'), penteGame('b1', 2500)]);
  await B.cloud.sync();
  A.set('gts.games', [...A.get('gts.games'), penteGame('a3', 3000)]);
  await A.cloud.sync();
  assert.ok(A.events.includes('merged'));
  const ids = A.get('gts.games').map((g) => g[0]).sort();
  assert.deepEqual(ids, ['a1', 'a2', 'a3', 'b1']);
  await B.cloud.sync();
  assert.deepEqual(B.get('gts.games').map((g) => g[0]).sort(), ['a1', 'a2', 'a3', 'b1']);
});

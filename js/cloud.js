// Online saving with a save code (no accounts, nothing personal).
//
// Each browser gets a random save code like "7KQ2-M9XD-4HWT-PZ3A" (80 random bits). The code
// never leaves the device: the online service only sees
//   - a one-way fingerprint of the code (SHA-256), used as the row's id, and
//   - the progress, compressed and encrypted (AES-GCM) with a key made from the code.
// So whoever runs the service can't read the progress or work out the code, and anyone who
// types the code on another device gets the progress back.
//
// What is saved online: every "gts.*" key in localStorage except the few that only make sense
// on this device (LOCAL_ONLY). Saves happen a few seconds after a change; if two devices saved
// in between, the two versions are combined (games joined, lesson stars and puzzle records
// kept at their best) rather than one overwriting the other.
//
// This file has no DOM code: the app passes in storage, fetch and timers, and the tests use fakes.

export const STATE_KEY = 'gts.cloud';
export const LOCAL_ONLY = new Set([STATE_KEY, 'gts.lastBackup']);
export const MAX_SIZE = 1_000_000;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base 32: no I, L, O, U
const enc = new TextEncoder();
const dec = new TextDecoder();

export const isSynced = (k) => typeof k === 'string' && k.startsWith('gts.') && !LOCAL_ONLY.has(k);

// ---------------------------------------------------------------------------
// Save codes

export function makeCode(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const bytes = random(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += ALPHABET[bytes[i] & 31];
  return formatCode(s);
}

/** Tidy what someone typed: case, spaces and dashes don't matter; I/L read as 1, O as 0. Returns null if it isn't a code. */
export function normaliseCode(input) {
  const s = String(input || '').toUpperCase().replace(/[\s\-_.]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (s.length !== 16 || [...s].some((c) => !ALPHABET.includes(c))) return null;
  return formatCode(s);
}
export const formatCode = (s) => s.replace(/-/g, '').match(/.{1,4}/g).join('-');

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = (text) => crypto.subtle.digest('SHA-256', enc.encode(text));

/** The row id the service sees: a one-way fingerprint of the code. */
export async function codeId(code) {
  return hex(await sha256('sim.pente/id/' + code.replace(/-/g, '')));
}
async function codeKey(code) {
  const raw = await sha256('sim.pente/key/' + code.replace(/-/g, ''));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// ---------------------------------------------------------------------------
// Sealing: JSON -> gzip (when the browser can) -> AES-GCM -> text

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
const canZip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export async function seal(snapshot, code) {
  let bytes = enc.encode(JSON.stringify(snapshot));
  const zipped = canZip();
  if (zipped) bytes = await pipe(bytes, new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await codeKey(code), bytes));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv); all.set(ct, 12);
  return (zipped ? 's1g.' : 's1n.') + toB64(all);
}

export async function unseal(text, code) {
  const m = /^s1([gn])\.(.+)$/.exec(text || '');
  if (!m) throw new Error('not a sealed save');
  const all = fromB64(m[2]);
  let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, await codeKey(code), all.subarray(12)));
  if (m[1] === 'g') bytes = await pipe(bytes, new DecompressionStream('gzip'));
  const snap = JSON.parse(dec.decode(bytes));
  if (!snap || snap.app !== 'sim.pente' || typeof snap.data !== 'object') throw new Error('not a sim.pente save');
  return snap;
}

// ---------------------------------------------------------------------------
// Combining two versions of the progress (both changed since the last save)

const kindOf = (k) => {
  if (k === 'gts.games') return 'penteGames';
  if (/^gts\.[a-z0-9]+\.games$/.test(k)) return 'records';
  if (/(^|\.)retired$/.test(k)) return 'longer';
  if (/(^|\.)lessons$/.test(k)) return 'lessons';
  if (/(^|\.)puzzles$/.test(k)) return 'puzzles';
  if (/(^|\.)analysis$/.test(k)) return 'union';
  return null; // settings, the game in progress…: the newer version wins
};
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function joinById(n, o, id, at) {
  const seen = new Set(), out = [];
  for (const e of [...n, ...o]) { const k = id(e); if (seen.has(k)) continue; seen.add(k); out.push(e); }
  return out.map((e, i) => [e, i]).sort((a, b) => (at(b[0]) || 0) - (at(a[0]) || 0) || a[1] - b[1]).map((p) => p[0]);
}
const MERGE = {
  penteGames: (n, o) => joinById(n, o, (e) => e[0], (e) => e[10]),
  records: (n, o) => joinById(n, o, (e) => e.i, (e) => e.t),
  longer: (n, o) => (o.length > n.length ? o : n),
  union: (n, o) => ({ ...o, ...n }),
  lessons(n, o) {
    const out = { ...o, ...n };
    for (const id of Object.keys(out)) {
      const x = n[id], y = o[id];
      if (!isObj(x) || !isObj(y)) continue;
      const steps = { ...(y.steps || {}), ...(x.steps || {}) };
      for (const s of Object.keys(steps)) {
        const a = (x.steps || {})[s], b = (y.steps || {})[s];
        if (a && b) steps[s] = { ...b, ...a, done: !!(a.done || b.done), stars: Math.max(a.stars || 0, b.stars || 0) };
      }
      out[id] = { ...y, ...x, steps, done: !!(x.done || y.done) };
    }
    return out;
  },
  puzzles(n, o) {
    const out = { ...o, ...n };
    for (const k of Object.keys(out)) if (k !== 'items' && isObj(n[k]) && isObj(o[k])) out[k] = { ...o[k], ...n[k] };
    out.count = Math.max(n.count || 0, o.count || 0);
    out.best = Math.max(n.best || 0, o.best || 0);
    const items = { ...(o.items || {}), ...(n.items || {}) };
    const tries = (it) => (it ? it.n ?? it.seen ?? 0 : -1);
    for (const id of Object.keys(items)) {
      const a = (n.items || {})[id], b = (o.items || {})[id];
      if (a && b) items[id] = tries(b) > tries(a) ? b : a;
    }
    out.items = items;
    return out;
  },
};

/** Combine two snapshots {at, data: {key: raw string}}; returns the combined data. */
export function mergeData(a, b) {
  const [n, o] = (a.at || 0) >= (b.at || 0) ? [a.data, b.data] : [b.data, a.data];
  const out = {};
  for (const k of new Set([...Object.keys(n), ...Object.keys(o)])) {
    const vn = n[k], vo = o[k];
    if (vn === vo) { out[k] = vn; continue; }
    const kind = kindOf(k);
    if (!kind) { if (vn !== undefined) out[k] = vn; continue; }
    if (vn === undefined) { out[k] = vo; continue; }
    if (vo === undefined) { out[k] = vn; continue; }
    try {
      const pn = JSON.parse(vn), po = JSON.parse(vo);
      const ok = kind === 'penteGames' || kind === 'records' || kind === 'longer' ? Array.isArray(pn) && Array.isArray(po) : isObj(pn) && isObj(po);
      out[k] = ok ? JSON.stringify(MERGE[kind](pn, po)) : vn;
    } catch { out[k] = vn; }
  }
  return out;
}

/** Does this data hold any real progress (games, lessons, puzzles or a game in progress)? */
export function hasProgress(data) {
  for (const [k, v] of Object.entries(data)) {
    if (!isSynced(k) || !v) continue;
    try {
      const p = JSON.parse(v);
      if (/games$/.test(k) && Array.isArray(p) && p.length) return true;
      if (/lessons$/.test(k) && isObj(p) && Object.keys(p).length) return true;
      if (/puzzles$/.test(k) && isObj(p) && ((p.count || 0) > 0 || Object.keys(p.items || {}).length)) return true;
      if (/(currentGame|\.current)$/.test(k) && p) return true;
    } catch { /* not JSON: ignore */ }
  }
  return false;
}

// ---------------------------------------------------------------------------
// The sync controller

/**
 * createCloud({ url, storage, fetchFn, now, setTimer, clearTimer, onChange, onReplaced })
 *   onChange(status): status changed (for the UI).
 *   onReplaced(why): this device's progress was replaced or combined with the online copy;
 *                    the app should reload so its in-memory lists match.
 */
export function createCloud(opts) {
  const {
    url, storage, fetchFn = (...a) => fetch(...a), now = () => Date.now(),
    setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t),
    onChange = () => {}, onReplaced = () => {}, delay = 30000, maxWait = 120000,
  } = opts;
  const base = String(url || '').replace(/\/+$/, '');
  let busy = false, error = null, timer = null, firstDirty = 0, applying = false, again = false, replaced = null;

  const readState = () => { try { return JSON.parse(storage.getItem(STATE_KEY)) || {}; } catch { return {}; } };
  const writeState = (patch) => {
    const s = { ...readState(), ...patch };
    applying = true;
    try { storage.setItem(STATE_KEY, JSON.stringify(s)); } catch { /* full */ } finally { applying = false; }
    return s;
  };
  const setError = (e) => { error = e; onChange(status()); };

  function localData() {
    const data = {};
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (isSynced(k)) data[k] = storage.getItem(k);
    }
    return data;
  }
  /** Replace this device's synced keys with `data` (keeps re-computable analysis if the copy lacks it). */
  function applyData(data) {
    const old = localData();
    applying = true;
    try {
      for (const k of Object.keys(old)) if (!(k in data) && !/analysis$/.test(k)) storage.removeItem(k);
      for (const [k, v] of Object.entries(data)) if (isSynced(k) && typeof v === 'string' && old[k] !== v) storage.setItem(k, v);
    } finally { applying = false; }
  }

  function ensureCode() {
    const s = readState();
    if (s.code) return s;
    return writeState({ code: makeCode(), rev: 0, dirty: hasProgress(localData()), changedAt: now() });
  }

  function status() {
    const s = readState();
    return { configured: !!base, on: !s.off, code: s.code || null, rev: s.rev || 0, dirty: !!s.dirty, lastSync: s.lastSync || null, busy, error };
  }

  async function req(method, path, body, headers = {}) {
    return fetchFn(base + path, { method, body, headers, cache: 'no-store', ...(body && body.length < 60000 ? { keepalive: true } : {}) });
  }
  async function getMeta(code) {
    const r = await req('GET', '/meta/' + await codeId(code));
    if (r.status === 404) return { rev: 0 };
    if (!r.ok) throw Object.assign(new Error('server'), { status: r.status });
    return r.json();
  }
  /** Is anything saved under this code? (true / false; throws if the service can't be reached) */
  async function exists(input) {
    const code = normaliseCode(input);
    return !!code && (await getMeta(code)).rev > 0;
  }
  async function getRemote(code) {
    const r = await req('GET', '/save/' + await codeId(code));
    if (r.status === 404) return null;
    if (!r.ok) throw Object.assign(new Error('server'), { status: r.status });
    const rev = Number(r.headers.get('X-Rev') || 0);
    const snap = await unseal(await r.text(), code);
    return { rev, snap };
  }

  async function sealFor(code, data, at) {
    let text = await seal({ app: 'sim.pente', v: 1, at, data }, code);
    if (text.length > MAX_SIZE) {
      // Too big: leave out the analysis caches (the app can redo them).
      const slim = Object.fromEntries(Object.entries(data).filter(([k]) => !/analysis$/.test(k)));
      text = await seal({ app: 'sim.pente', v: 1, at, data: slim }, code);
      if (text.length > MAX_SIZE) throw Object.assign(new Error('too big'), { code: 'tooBig' });
    }
    return text;
  }

  /** Combine this device's progress with an online copy; returns the new state. */
  function combineWith(remote, s, data) {
    const merged = mergeData({ at: s.changedAt || now(), data }, remote.snap);
    const changedHere = Object.keys({ ...merged, ...data }).some((k) => merged[k] !== data[k]);
    if (changedHere) { applyData(merged); replaced = replaced || 'merged'; }
    return writeState({ rev: remote.rev, dirty: true, changedAt: Math.max(s.changedAt || 0, remote.snap.at || 0, now()) });
  }

  /** Upload this device's progress; on a clash, combine with the online copy and try again. */
  async function push(s) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const data = localData();
      const changedAt = s.changedAt || now();
      const text = await sealFor(s.code, data, changedAt);
      const r = await req('PUT', '/save/' + await codeId(s.code), text, { 'Content-Type': 'text/plain', 'X-Base-Rev': String(s.rev || 0) });
      if (r.ok) {
        const { rev } = await r.json();
        // Anything changed while uploading? Then stay dirty and go again.
        const stillDirty = (readState().changedAt || 0) > changedAt;
        writeState({ rev, dirty: stillDirty, lastSync: now() });
        if (stillDirty) again = true;
        return 'saved';
      }
      if (r.status === 413) throw Object.assign(new Error('too big'), { code: 'tooBig' });
      if (r.status !== 409) throw Object.assign(new Error('server'), { status: r.status });
      // Another device saved in between: combine and try again.
      const remote = await getRemote(s.code);
      s = remote ? combineWith(remote, s, data) : writeState({ rev: 0 }); // no copy any more: start it again
    }
    throw Object.assign(new Error('busy'), { code: 'conflict' });
  }

  /** Check the online copy and bring both sides up to date. */
  async function sync({ force = false } = {}) {
    if (!base) return 'off';
    let s = ensureCode();
    if (s.off) return 'off';
    if (busy) { again = true; return 'busy'; }
    busy = true; error = null; replaced = null; onChange(status());
    try {
      // Changes to upload: send them straight away. If another device saved in between, the
      // service answers "conflict" and push() combines both (one request instead of two).
      if (s.dirty && s.rev && !force) return await push(s);
      const meta = await getMeta(s.code);
      if (!meta.rev) {
        if (s.rev) s = writeState({ rev: 0 });
        if (!s.dirty && !force && !hasProgress(localData())) return 'empty';
        return await push(s);
      }
      if (meta.rev > (s.rev || 0)) {
        // Another device saved since this one last did.
        const remote = await getRemote(s.code);
        if (remote) {
          const data = localData();
          if (!s.dirty) {
            const changes = Object.keys({ ...remote.snap.data, ...data }).some((k) => !/analysis$/.test(k) && remote.snap.data[k] !== data[k]);
            writeState({ rev: remote.rev, changedAt: remote.snap.at || now(), lastSync: now() });
            if (changes) { applyData(remote.snap.data); replaced = 'updated'; return 'updated'; }
            return 'same';
          }
          s = combineWith(remote, s, data);
          return await push(s);
        }
      }
      if (s.dirty || force) return await push(s);
      writeState({ lastSync: now() });
      return 'same';
    } catch (e) {
      setError(e.code === 'tooBig' ? 'tooBig' : e.status === 503 || e.status === 429 ? 'unavailable' : e.name === 'OperationError' || /sealed|sim\.pente save/.test(e.message) ? 'unreadable' : 'offline');
      return 'error';
    } finally {
      busy = false;
      onChange(status());
      if (replaced) { const why = replaced; replaced = null; onReplaced(why); }
      else if (again) { again = false; schedule(); }
    }
  }

  function schedule() {
    if (timer) clearTimer(timer);
    const wait = firstDirty && now() - firstDirty > maxWait ? 0 : delay;
    timer = setTimer(() => { timer = null; firstDirty = 0; sync(); }, wait);
  }

  /** Call when a synced key changed on this device. */
  function noteChange(key) {
    if (applying || !base || !isSynced(key)) return;
    const s = readState();
    if (s.off) return;
    writeState({ dirty: true, changedAt: now() });
    if (!firstDirty) firstDirty = now();
    schedule();
  }

  /** Save right away (leaving the page, end of a game). */
  function flush() {
    if (timer) { clearTimer(timer); timer = null; }
    firstDirty = 0;
    if (readState().dirty) return sync();
    return Promise.resolve('same');
  }

  /**
   * Switch this device to another save code. mode: 'replace' (this device's progress is
   * replaced) or 'combine' (this device's progress is added to it). Returns 'none' if nothing
   * is saved under that code.
   */
  async function useCode(input, mode = 'combine') {
    const code = normaliseCode(input);
    if (!code) return 'invalid';
    const old = readState();
    if (old.code === code) return 'same';
    const remote = await getRemote(code);
    if (!remote) return 'none';
    const data = localData();
    const combine = mode === 'combine' && hasProgress(data);
    const next = combine ? mergeData({ at: old.changedAt || now(), data }, remote.snap) : remote.snap.data;
    applyData(next);
    const differs = Object.keys({ ...next, ...remote.snap.data }).some((k) => next[k] !== remote.snap.data[k]);
    writeState({ code, rev: remote.rev, dirty: differs, changedAt: now(), lastSync: now(), off: false, noted: true });
    // Tidy up: the online copy under this device's old code is no longer needed.
    if (old.code && old.rev) req('DELETE', '/save/' + await codeId(old.code)).catch(() => {});
    onReplaced('code');
    return 'loaded';
  }

  /** Delete the online copy and stop saving online on this device. */
  async function turnOff() {
    const s = readState();
    if (s.code && s.rev) {
      const r = await req('DELETE', '/save/' + await codeId(s.code));
      if (!r.ok && r.status !== 404) throw Object.assign(new Error('server'), { status: r.status });
    }
    writeState({ off: true, rev: 0, dirty: false, lastSync: null });
    onChange(status());
  }
  function turnOn() { writeState({ off: false, dirty: true, changedAt: now() }); return sync({ force: true }); }

  return { status, sync, noteChange, flush, exists, useCode, turnOff, turnOn, ensureCode, localData };
}

/** Watch localStorage writes (from every part of the app) and report changed keys. */
export function watchStorage(storage, onKey) {
  const proto = Object.getPrototypeOf(storage);
  const { getItem, setItem, removeItem, clear } = proto;
  // Only real changes count (the app re-saves some settings with the same value).
  proto.setItem = function (k, v) {
    const mine = this === storage, before = mine ? getItem.call(this, k) : null;
    const r = setItem.call(this, k, v);
    if (mine && before !== String(v)) onKey(String(k));
    return r;
  };
  proto.removeItem = function (k) {
    const mine = this === storage, had = mine && getItem.call(this, k) !== null;
    const r = removeItem.call(this, k);
    if (had) onKey(String(k));
    return r;
  };
  proto.clear = function () { const r = clear.call(this); if (this === storage) onKey('gts.*'); return r; };
}

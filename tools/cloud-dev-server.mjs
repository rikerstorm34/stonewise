// Local stand-in for the online save service, for testing: runs worker/cloud-save.js with an
// in-memory database. Usage: node tools/cloud-dev-server.mjs [port]   (default 8787)
import http from 'node:http';
import worker from '../worker/cloud-save.js';

const rows = new Map();
const DB = {
  prepare(sql) {
    const st = { args: [], bind(...a) { st.args = a; return st; } };
    st.first = async () => {
      const r = rows.get(st.args[0]);
      if (!r) return null;
      if (/length\(data\)/.test(sql)) return { rev: r.rev, updated: r.updated, size: r.data.length };
      return /SELECT rev, data/.test(sql) ? { rev: r.rev, data: r.data } : { rev: r.rev };
    };
    st.run = async () => {
      if (/^CREATE/.test(sql)) return { meta: { changes: 0 } };
      if (/^INSERT/.test(sql)) { const [id, updated, data] = st.args; if (rows.has(id)) return { meta: { changes: 0 } }; rows.set(id, { rev: 1, updated, data }); return { meta: { changes: 1 } }; }
      if (/^UPDATE/.test(sql)) { const [updated, data, id, rev] = st.args; const r = rows.get(id); if (!r || r.rev !== rev) return { meta: { changes: 0 } }; rows.set(id, { rev: rev + 1, updated, data }); return { meta: { changes: 1 } }; }
      if (/^DELETE/.test(sql)) { rows.delete(st.args[0]); return { meta: { changes: 1 } }; }
      throw new Error('unexpected SQL');
    };
    return st;
  },
};

const port = Number(process.argv[2] || 8787);
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : body }), { DB });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
  console.log(req.method, req.url.slice(0, 20), r.status, `(${rows.size} saves)`);
}).listen(port, () => console.log(`online save stand-in on http://localhost:${port}`));

// Durable storage for the SQLite database.
//
// Render's free plan gives the service an ephemeral filesystem, so data/wasly.db
// is wiped on every deploy/restart. When DATABASE_URL is set (Neon Postgres,
// free, no card), the SQLite file is:
//   * restored from Postgres at boot (restore.js runs before server.js), and
//   * mirrored back to Postgres every few seconds while the app runs.
// The app itself keeps talking to SQLite, so nothing else changes.
const fs = require('fs');
const path = require('path');

const TABLE = 'wasly_snapshot';

function makeClient() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const { Client } = require('pg');
  const needsSsl = /neon\.tech|sslmode=require|render\.com/.test(url);
  return new Client({ connectionString: url, ssl: needsSsl ? { rejectUnauthorized: false } : undefined });
}

async function ensureTable(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS ${TABLE} (id int PRIMARY KEY, bytes bytea, updated_at timestamptz DEFAULT now())`);
}

// Runs as its own process before the server starts: pulls the last snapshot.
async function restore(dbPath) {
  const client = makeClient();
  if (!client) { console.log('durable: DATABASE_URL not set — running without remote backup'); return false; }
  try {
    await client.connect();
    await ensureTable(client);
    const r = await client.query(`SELECT bytes, updated_at FROM ${TABLE} WHERE id=1`);
    if (!r.rows.length) { console.log('durable: no snapshot yet — starting with a fresh database'); return false; }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, r.rows[0].bytes);
    for (const s of ['-wal', '-shm']) { try { fs.unlinkSync(dbPath + s); } catch (e) {} }
    console.log('durable: restored snapshot of ' + r.rows[0].bytes.length + ' bytes from ' + new Date(r.rows[0].updated_at).toISOString());
    return true;
  } catch (e) {
    console.log('durable: restore failed — ' + e.message);
    return false;
  } finally {
    try { await client.end(); } catch (e) {}
  }
}

// Keeps the Postgres copy in sync while the app is running.
function startMirror({ dbPath, checkpoint, intervalMs = 20000 }) {
  const client = makeClient();
  if (!client) return { enabled: false, stop: () => {} };
  let ready = false;
  let lastSig = '';
  let busy = false;
  let pending = null;

  async function connect() {
    if (ready) return true;
    try { await client.connect(); await ensureTable(client); ready = true; return true; }
    catch (e) { console.log('durable: connect failed — ' + e.message); try { await client.end(); } catch (x) {} return false; }
  }

  async function snapshot() {
    try { if (checkpoint) checkpoint(); } catch (e) {}
    let buf;
    try { buf = fs.readFileSync(dbPath); } catch (e) { return false; }
    let sig = String(buf.length);
    try { sig += ':' + fs.statSync(dbPath).mtimeMs; } catch (e) {}
    if (sig === lastSig) return true;
    if (!(await connect())) return false;
    try {
      await client.query(
        `INSERT INTO ${TABLE} (id, bytes, updated_at) VALUES (1, $1, now())
         ON CONFLICT (id) DO UPDATE SET bytes = excluded.bytes, updated_at = now()`,
        [buf]
      );
      lastSig = sig;
      return true;
    } catch (e) {
      console.log('durable: mirror failed — ' + e.message);
      ready = false;
      return false;
    }
  }

  async function flush() {
    if (busy) { pending = true; return; }
    busy = true;
    await snapshot();
    busy = false;
    if (pending) { pending = false; await flush(); }
  }

  const timer = setInterval(() => { flush().catch(() => {}); }, intervalMs);
  if (timer.unref) timer.unref();
  flush().catch(() => {});

  const bye = () => {
    const done = () => process.exit(0);
    Promise.race([flush(), new Promise((r) => setTimeout(r, 4000))]).then(done, done);
  };
  process.once('SIGTERM', bye);
  process.once('SIGINT', bye);

  return { enabled: true, flush, stop: () => clearInterval(timer) };
}

module.exports = { restore, startMirror };

if (require.main === module) {
  const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'wasly.db');
  restore(dbPath).then(() => process.exit(0)).catch(() => process.exit(0));
}

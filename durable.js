// Durable storage for the SQLite database.
//
// Render's free plan gives the service an ephemeral filesystem, so data/wasly.db
// is wiped on every deploy/restart. When DATABASE_URL is set (Neon Postgres,
// free, no card), the SQLite file is:
//   * restored from Postgres before the server starts (this file, `restore`), and
//   * mirrored back to Postgres every few seconds while the app runs.
//
// Safety rules (never overwrite a good remote copy with a broken local one):
//   1. Uploads are only allowed when the boot restore reported `restored` (we
//      downloaded the remote copy) or `empty` (the remote table has no snapshot).
//      A failed/unknown restore blocks uploads completely.
//   2. A local file that is empty, not a SQLite database, or much smaller than
//      the remote snapshot is never uploaded.
//   3. Every sync attempt is logged and exposed through /api/healthz.
const fs = require('fs');
const path = require('path');

const TABLE = 'wasly_snapshot';
const STATE_SUFFIX = '.durable.json';
const MIN_BYTES = 8192;
const MIN_KEEP_RATIO = 0.5;
const SQLITE_HEADER = 'SQLite format 3';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeClient() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const { Client } = require('pg');
  const needsSsl = /neon\.tech|sslmode=require|render\.com/.test(url);
  return new Client({
    connectionString: url,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 10000,
    statement_timeout: 20000,
    query_timeout: 20000,
  });
}

const statePath = (dbPath) => dbPath + STATE_SUFFIX;
function writeState(dbPath, st) { try { fs.mkdirSync(path.dirname(dbPath), { recursive: true }); fs.writeFileSync(statePath(dbPath), JSON.stringify(st)); } catch (e) {} }
function readState(dbPath) { try { return JSON.parse(fs.readFileSync(statePath(dbPath), 'utf8')); } catch (e) { return null; } }
const isSqlite = (buf) => !!buf && buf.length > 100 && buf.slice(0, 15).toString('latin1') === SQLITE_HEADER;

async function ensureTable(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS ${TABLE} (id int PRIMARY KEY, bytes bytea, updated_at timestamptz DEFAULT now())`);
}

// Runs as its own process before the server starts: pulls the last snapshot.
async function restore(dbPath) {
  const first = makeClient();
  if (!first) {
    writeState(dbPath, { status: 'disabled', at: Date.now(), remoteBytes: 0 });
    console.log('durable: DATABASE_URL not set — running without remote backup');
    return { status: 'disabled' };
  }
  let lastError = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const client = attempt === 1 ? first : makeClient();
    try {
      await client.connect();
      await ensureTable(client);
      const r = await client.query(`SELECT bytes, updated_at FROM ${TABLE} WHERE id=1`);
      if (!r.rows.length) {
        writeState(dbPath, { status: 'empty', at: Date.now(), remoteBytes: 0 });
        console.log('durable: no snapshot in Postgres yet — first boot, uploads allowed');
        return { status: 'empty' };
      }
      const bytes = r.rows[0].bytes;
      if (!isSqlite(bytes)) {
        writeState(dbPath, { status: 'failed', at: Date.now(), remoteBytes: bytes ? bytes.length : 0, error: 'remote snapshot is not a SQLite database' });
        console.log('durable: RESTORE REFUSED — remote snapshot is not a valid SQLite file; uploads blocked');
        return { status: 'failed' };
      }
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      fs.writeFileSync(dbPath, bytes);
      for (const s of ['-wal', '-shm']) { try { fs.unlinkSync(dbPath + s); } catch (e) {} }
      writeState(dbPath, { status: 'restored', at: Date.now(), remoteBytes: bytes.length, updated_at: r.rows[0].updated_at });
      console.log('durable: restored ' + bytes.length + ' bytes (attempt ' + attempt + ') from ' + new Date(r.rows[0].updated_at).toISOString());
      return { status: 'restored', remoteBytes: bytes.length };
    } catch (e) {
      lastError = e.message;
      console.log('durable: restore attempt ' + attempt + ' failed — ' + e.message);
      try { await client.end(); } catch (x) {}
      if (attempt < 3) await sleep(2500 * attempt);
    }
  }
  writeState(dbPath, { status: 'failed', at: Date.now(), remoteBytes: 0, error: lastError });
  console.log('durable: RESTORE FAILED after 3 attempts — uploads blocked to protect the remote copy');
  return { status: 'failed', error: lastError };
}

// Keeps the Postgres copy in sync while the app is running.
function startMirror({ dbPath, checkpoint, intervalMs = 20000 }) {
  const info = { mode: 'blocked', reason: '', last_result: 'none', last_at: 0, last_ok_at: 0, local_bytes: 0, remote_bytes: 0, uploads: 0, skips: 0, failures: 0, enabled: false };
  const st = readState(dbPath);
  const status = st ? st.status : 'unknown';
  info.remote_bytes = (st && st.remoteBytes) || 0;

  if (!makeClient()) { info.reason = 'DATABASE_URL not set'; return { info, flush: async () => false, stop: () => {} }; }
  if (!(status === 'restored' || status === 'empty')) {
    info.reason = 'boot restore was "' + status + '" — uploads disabled so the remote copy cannot be overwritten';
    console.log('durable: mirror disabled — ' + info.reason);
    return { info, flush: async () => false, stop: () => {} };
  }
  info.mode = 'mirroring';
  info.enabled = true;

  let client = makeClient();
  let connected = false;
  let busy = false;
  let queued = false;
  let lastSig = '';

  async function connect() {
    if (connected) return true;
    try {
      client = makeClient();
      await client.connect();
      await ensureTable(client);
      const r = await client.query(`SELECT length(bytes) n FROM ${TABLE} WHERE id=1`);
      info.remote_bytes = r.rows.length ? Number(r.rows[0].n) || 0 : 0;
      connected = true;
      console.log('durable: connected to Postgres (remote snapshot ' + info.remote_bytes + ' bytes)');
      return true;
    } catch (e) {
      console.log('durable: sync failed — cannot connect: ' + e.message);
      info.last_result = 'failed'; info.last_at = Date.now(); info.failures++;
      try { await client.end(); } catch (x) {}
      connected = false;
      return false;
    }
  }

  function record(result, note) {
    info.last_result = result;
    info.last_at = Date.now();
    if (result === 'ok') { info.last_ok_at = info.last_at; info.uploads++; }
    if (result === 'skipped') info.skips++;
    if (result === 'failed') info.failures++;
    if (note) info.reason = note;
    else if (result === 'ok') info.reason = '';
  }

  async function snapshot() {
    try { if (checkpoint) checkpoint(); } catch (e) {}
    let buf;
    try { buf = fs.readFileSync(dbPath); } catch (e) { record('failed', 'local database file is missing'); console.log('durable: sync failed — local file missing'); return false; }
    info.local_bytes = buf.length;
    if (!isSqlite(buf)) { record('skipped', 'local file is not a SQLite database'); console.log('durable: sync SKIPPED — local file is not a SQLite database (' + buf.length + ' bytes)'); return false; }
    if (info.remote_bytes > 0 && buf.length < Math.max(MIN_BYTES, info.remote_bytes * MIN_KEEP_RATIO)) {
      record('skipped', 'local snapshot (' + buf.length + ' B) is much smaller than the remote one (' + info.remote_bytes + ' B)');
      console.log('durable: sync SKIPPED — refusing to overwrite remote snapshot (' + info.remote_bytes + ' B) with a much smaller local file (' + buf.length + ' B)');
      return false;
    }
    const sig = buf.length + ':' + (() => { try { return fs.statSync(dbPath).mtimeMs; } catch (e) { return 0; } })();
    if (sig === lastSig) { if (info.last_result === 'none') record('ok'); return true; }
    if (!(await connect())) return false;
    try {
      await client.query(
        `INSERT INTO ${TABLE} (id, bytes, updated_at) VALUES (1, $1, now())
         ON CONFLICT (id) DO UPDATE SET bytes = excluded.bytes, updated_at = now()`,
        [buf]
      );
      lastSig = sig;
      info.remote_bytes = buf.length;
      record('ok');
      return true;
    } catch (e) {
      record('failed', 'upload error: ' + e.message);
      console.log('durable: sync failed — ' + e.message);
      try { await client.end(); } catch (x) {}
      connected = false;
      return false;
    }
  }

  async function flush() {
    if (busy) { queued = true; return false; }
    busy = true;
    const r = await snapshot();
    busy = false;
    if (queued) { queued = false; return flush(); }
    return r;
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

  return { info, flush, stop: () => clearInterval(timer) };
}

module.exports = { restore, startMirror };

if (require.main === module) {
  const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'wasly.db');
  restore(dbPath).then(() => process.exit(0)).catch(() => process.exit(0));
}

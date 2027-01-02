// boot.js - start the Wasly API server, and make sure the server ALWAYS starts.
//
// Why: Render's free filesystem is ephemeral, so durable.js restores data/wasly.db
// from Postgres (Neon) before the app runs. The old start command was
// `node durable.js && node server.js`, which meant a slow, failed or hanging
// restore stopped the server from booting at all (every request -> 502).
// Here the restore still runs first, but it can never block the boot:
//  * if the restore throws, we log it and start the server anyway;
//  * if it takes longer than RESTORE_TIMEOUT_MS, the server starts anyway.
// server.js keeps mirroring the local file back to Postgres as before.
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'wasly.db');
const TIMEOUT = Number(process.env.RESTORE_TIMEOUT_MS || 25000);
let started = false;

function startApp(why) {
  if (started) return;
  started = true;
  console.log('boot: starting server (' + why + ')');
  require('./server.js');
}

const timer = setTimeout(() => startApp('restore timed out after ' + TIMEOUT + 'ms'), TIMEOUT);
if (timer.unref) timer.unref();

(async () => {
  try {
    const durable = require('./durable.js');
    if (durable && typeof durable.restore === 'function') {
      const result = await durable.restore(dbPath);
      console.log('boot: restore ->', JSON.stringify(result && result.info ? result.info : result));
    } else {
      console.log('boot: durable.restore not available');
    }
  } catch (err) {
    console.error('boot: restore failed, starting server anyway:', err && err.message);
  }
  clearTimeout(timer);
  startApp('restore finished');
})();

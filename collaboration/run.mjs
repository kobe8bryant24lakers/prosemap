import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startService } from './service.mjs';

function ensureCreationKey(directory, key) {
  const dest = join(directory, 'create.key');
  try {
    const saved = readFileSync(dest, 'utf8').trim();
    if (saved !== key) throw new Error('The creation key and database do not match. Restore a matching backup.');
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  // The store holds an exclusive SQLite lock before this key becomes visible.
  const temp = join(directory, 'create-' + randomBytes(12).toString('hex') + '.tmp');
  writeFileSync(temp, key + '\n', { flag: 'wx', mode: 0o600 });
  try { renameSync(temp, dest); }
  finally { rmSync(temp, { force: true }); }
}

export function runService(options, advertise) {
  const service = startService(options);
  let stopAdvertising;
  let closing;
  function close() {
    return closing ??= Promise.all([stopAdvertising?.(), service.close()]);
  }
  service.server.once('listening', () => {
    try {
      ensureCreationKey(options.dataDir, service.createKey);
      stopAdvertising = advertise?.();
      console.log('ProseMap ' + options.mode + ' service ready at ' + options.origin + '. Creation key: create.key in the private data directory.');
    } catch (error) {
      console.error('Could not finish startup. ' + error.message);
      process.exitCode = 1;
      void close();
    }
  });
  service.server.once('error', () => {
    console.error('Could not listen on the configured address.');
    process.exitCode = 1;
    void close();
  });
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
}

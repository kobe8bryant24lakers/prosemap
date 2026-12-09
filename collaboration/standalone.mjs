import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runService } from './run.mjs';
import { privateDataDirectory } from './private-data.mjs';
import { standaloneEndpoint } from './standalone-endpoint.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

function options(configFile) {
  const cfg = JSON.parse(readFileSync(configFile, 'utf8').replace(/^\uFEFF/, ''));
  const known = ['publicUrl', 'listenHost', 'listenPort', 'trustedHttp', 'dataDir', 'certFile', 'keyFile'];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg) || Object.keys(cfg).some(key => !known.includes(key))) {
    throw new Error('Invalid server.json configuration. See the included README.');
  }
  const endpoint = standaloneEndpoint(cfg);
  const tls = cfg.certFile ? {
    cert: readFileSync(resolve(dirname(configFile), cfg.certFile)),
    key: readFileSync(resolve(dirname(configFile), cfg.keyFile)), minVersion: 'TLSv1.2',
  } : undefined;
  const dataDir = privateDataDirectory(process.env.PROSEMAP_DATA_DIR ?? cfg.dataDir ?? join(homedir(), '.prosemap', 'collaboration', 'remote'), root);
  return { mode: 'remote', ...endpoint, tls, dataDir, dist: join(root, 'dist') };
}

try {
  if (process.platform !== 'win32') process.umask(0o077);
  const { values } = parseArgs({ options: { config: { type: 'string' } } });
  const configFile = resolve(values.config ?? join(root, 'server.json'));
  const settings = options(configFile);
  console.log('Private data directory: ' + settings.dataDir);
  runService(settings);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

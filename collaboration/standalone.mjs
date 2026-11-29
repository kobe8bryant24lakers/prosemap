import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runService } from './run.mjs';
import { standaloneEndpoint } from './standalone-endpoint.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

function privateDataDirectory(path) {
  if (!isAbsolute(path)) throw new Error('dataDir must be an absolute path outside the extracted package.');
  // Resolve existing parents before creating anything, including systemd StateDirectory links.
  let ancestor = resolve(path);
  while (!existsSync(ancestor) && dirname(ancestor) !== ancestor) ancestor = dirname(ancestor);
  const target = resolve(realpathSync(ancestor), relative(ancestor, resolve(path)));
  const fromPackage = relative(realpathSync(root), target);
  if (!(fromPackage === '..' || fromPackage.startsWith('..' + sep) || isAbsolute(fromPackage))
      || target === dirname(target) || relative(homedir(), target) === '') {
    throw new Error('Choose a dedicated private data directory outside the extracted package.');
  }
  if (process.platform === 'win32') {
    const psHome = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0');
    const script = readFileSync(join(root, 'app', 'private-data.ps1'), 'utf8');
    const result = spawnSync(join(psHome, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, PSModulePath: join(psHome, 'Modules'), PROSEMAP_PRIVATE_DIRECTORY: target },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    if (result.error || result.status !== 0) throw new Error('Cannot establish a private NTFS data directory.');
  } else {
    mkdirSync(target, { recursive: true, mode: 0o700 });
    for (const item of [target, ...['rooms.sqlite', 'rooms.sqlite-wal', 'rooms.sqlite-shm', 'create.key'].map(name => join(target, name))]) {
      const info = lstatSync(item, { throwIfNoEntry: false });
      if (info && (info.uid !== process.getuid() || (info.mode & 0o077) || (item === target ? !info.isDirectory() : !info.isFile()))) {
        throw new Error('The service account must own its private state. Check directory and file permissions.');
      }
    }
  }
  return target;
}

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
  const dataDir = privateDataDirectory(process.env.PROSEMAP_DATA_DIR ?? cfg.dataDir ?? join(homedir(), '.prosemap', 'collaboration', 'remote'));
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

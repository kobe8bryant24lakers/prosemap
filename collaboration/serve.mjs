import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runService } from './run.mjs';
import { advertiseLan } from './discovery.mjs';

const { values: args } = parseArgs({ options: {
  mode: { type: 'string', default: 'lan' }, host: { type: 'string', default: '127.0.0.1' },
  port: { type: 'string', default: '8787' }, 'public-url': { type: 'string' },
  data: { type: 'string' }, cert: { type: 'string' }, key: { type: 'string' }, 'synthetic-demo': { type: 'boolean' },
  'no-discovery': { type: 'boolean' },
} });
try {
  if (Boolean(args.key) !== Boolean(args.cert)) throw new Error('Supply both --cert and --key.');
  const tls = args.cert ? { cert: readFileSync(args.cert), key: readFileSync(args.key), minVersion: 'TLSv1.2' } : undefined;
  const port = Number(args.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port.');
  if (args.mode === 'remote' && !args['public-url']) throw new Error('Supply an HTTP or HTTPS --public-url for remote mode.');
  const hostPart = args.host.includes(':') ? '[' + args.host + ']' : args.host;
  const origin = args['public-url'] ?? ((tls ? 'https://' : 'http://') + hostPart + ':' + port);
  const dataDir = resolve(args.data ?? join(homedir(), '.prosemap', 'collaboration', args.mode));
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  runService({ mode: args.mode, port, host: args.host, origin, tls, demo: args['synthetic-demo'], dataDir, dist },
    args['no-discovery'] ? undefined : () => advertiseLan(args.mode, args.host, origin));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Service startup failed.');
  process.exitCode = 1;
}

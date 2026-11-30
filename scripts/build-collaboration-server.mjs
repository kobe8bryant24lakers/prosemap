import { copyFile, cp, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const desktop = process.argv.includes('--desktop');
const stage = join(root, desktop ? 'src-tauri/host-resources' : 'artifacts/server-stage');
if (desktop) {
  for (const dir of ['app', 'dist', 'runtime', 'licenses']) await rm(join(stage, dir), { recursive: true, force: true });
} else await rm(stage, { recursive: true, force: true });
for (const dir of ['app', 'licenses', 'examples']) await mkdir(join(stage, dir), { recursive: true });
const front = join(desktop ? root : stage, 'dist');
await build({ build: { outDir: front, license: { fileName: 'third-party-licenses.json' } } });
if (desktop) await cp(front, join(stage, 'dist'), { recursive: true });
await rename(join(stage, 'dist/third-party-licenses.json'), join(stage, 'licenses/frontend.json'));

const bundle = await rolldown({
  input: join(root, desktop ? 'collaboration/desktop-host.mjs' : 'collaboration/standalone.mjs'), platform: 'node',
  transform: { define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"' } },
  external: ['bufferutil', 'utf-8-validate'],
  onwarn(warning, warn) {
    if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
    warn(warning);
  },
});
try {
  const { output } = await bundle.write({ file: join(stage, 'app/server.mjs'), format: 'esm', sourcemap: false });
  const dependencies = new Set();
  for (const id of output.flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds : [])) {
    const name = relative(join(root, 'node_modules'), id).split(sep);
    if (name[0] !== '..' && !id.startsWith('\0')) {
      dependencies.add(name[0].startsWith('@') ? name.slice(0, 2).join('/') : name[0]);
    }
  }
  for (const name of dependencies) {
    const pkg = join(root, 'node_modules', name);
    const { version } = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'));
    await copyFile(join(pkg, 'LICENSE'), join(stage, 'licenses', name.replaceAll('/', '-') + '-' + version + '.txt'));
  }
} finally {
  await bundle.close();
}

const files = desktop ? {
  'LICENSE': 'LICENSE', 'deploy/collaboration/standalone/private-data.ps1': 'app/private-data.ps1',
} : {
  'LICENSE': 'LICENSE',
  'docs/server/README.md': 'README.md',
  'docs/server/README.zh-CN.md': 'README.zh-CN.md',
  'deploy/collaboration/Caddyfile': 'examples/Caddyfile',
  'deploy/collaboration/standalone/server.json': 'server.json',
  'deploy/collaboration/standalone/private-data.ps1': 'app/private-data.ps1',
  'deploy/collaboration/standalone/prosemap-server.service': 'examples/prosemap-server.service',
  'deploy/collaboration/standalone/start-server.cmd': 'start-server.cmd',
  'deploy/collaboration/standalone/start-server.sh': 'start-server.sh',
};
for (const [source, target] of Object.entries(files)) {
  const dest = join(stage, target);
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(join(root, source), dest);
}
if (desktop) {
  const target = process.env.TAURI_ENV_PLATFORM ?? process.platform;
  const platform = { win32: 'windows-x64', windows: 'windows-x64', linux: 'linux-x64', macos: 'darwin', darwin: 'darwin' }[target];
  if (!platform) throw new Error('No desktop collaboration runtime for ' + target);
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    [join(root, 'scripts/package-collaboration-server.py'), platform, '--desktop-resources', stage], { stdio: 'inherit' });
}

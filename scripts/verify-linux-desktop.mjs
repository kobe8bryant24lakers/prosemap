// After a Linux CI build, verify that the final package retained an executable host runtime.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

if (process.platform === 'linux' && process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted') {
  const tmp = await mkdtemp(join(tmpdir(), 'prosemap-synthetic-deb-'));
  try {
    const dir = resolve('src-tauri/target/release/bundle/deb');
    const packages = (await readdir(dir)).filter(name => name.endsWith('.deb'));
    assert.equal(packages.length, 1);
    execFileSync('dpkg-deb', ['-x', join(dir, packages[0]), tmp]);
    const script = execFileSync('find', [tmp, '-path', '*/collaboration-host/app/server.mjs', '-type', 'f'], {encoding:'utf8'}).trim();
    assert.ok(script && !script.includes('\n'), 'Expected one packaged host');
    const resources = dirname(dirname(script));
    execFileSync('sudo', ['unshare','--net','bash','-euc', [
      'ip link set lo up', 'ip link add synthetic0 type dummy', 'ip addr add 192.168.1.100/32 dev synthetic0',
      'ip link set synthetic0 up', 'exec sudo -H -u "$SUDO_USER" -- "$1" scripts/test-desktop-host.mjs "$2" 192.168.1.100',
    ].join('\n'), '--', process.execPath, resources], {stdio:'inherit'});
  } finally { await rm(tmp,{recursive:true,force:true}); }
}

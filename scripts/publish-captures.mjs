// Turn approved captures from outputs/marketing/ into the product page's WebP pictures and record where they come from.
// Usage: node scripts/publish-captures.mjs [commit the frontend was built from]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';

const input = new URL('../outputs/marketing/', import.meta.url), assets = new URL(process.env.PROSEMAP_SITE_ASSETS ?? '../website/assets/', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const commit = process.argv[2] ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim();
const pictures = {};
for (const [from, to] of [['', 'screenshots/'], ['diagrams/', 'diagrams/']]) {
  rmSync(new URL(to, assets), { recursive: true, force: true });
  mkdirSync(new URL(to, assets), { recursive: true });
  for (const file of readdirSync(new URL(from, input)).filter(name => name.endsWith('.png')).sort()) {
    const name = file.replace('.png', '.webp'), source = new URL(from + file, input), target = new URL(to + name, assets);
    execFileSync('cwebp', ['-quiet', ...(from ? ['-lossless', '-z', '9'] : ['-q', '88', '-m', '6']), source.pathname, '-o', target.pathname]);
    const png = readFileSync(source), webp = readFileSync(target);
    pictures[to + name] = { width: png.readUInt32BE(16), height: png.readUInt32BE(20), captured: statSync(source).mtime.toISOString().slice(0, 19) + 'Z', sha256: createHash('sha256').update(webp).digest('hex') };
  }
}
writeFileSync(new URL('pictures.json', assets), `${JSON.stringify({ origin: `ProseMap v${version} production frontend, captured with synthetic documents, model answers and file access. No image generation or retouching. See docs/marketing-assets.md.`, version, sourceCommit: commit, pictures }, null, 1)}\n`);
console.log(Object.keys(pictures).length, 'pictures,', Math.round(Object.keys(pictures).reduce((sum, name) => sum + statSync(new URL(name, assets)).size, 0) / 1024), 'KB');

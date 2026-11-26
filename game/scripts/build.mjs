// Assembles the static site into dist/: public/ assets, ES modules under src/, and version.json.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(path.join(root, 'public'), dist, { recursive: true });
await cp(path.join(root, 'src'), path.join(dist, 'src'), {
  recursive: true,
  filter: (src) => !src.endsWith('reach.js'),
});

const commit = (process.env.GIT_COMMIT || 'unknown').trim() || 'unknown';
await writeFile(
  path.join(dist, 'version.json'),
  `${JSON.stringify({ name: 'cloudhopper', version: pkg.version, commit }, null, 2)}\n`,
);
console.log(`built cloudhopper ${pkg.version} (${commit}) into ${path.relative(process.cwd(), dist) || '.'}`);

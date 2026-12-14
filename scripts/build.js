import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ROLES } from '../js/catalog.js';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const paths = ['.nojekyll', 'index.html', 'styles.css', 'manifest.webmanifest', 'sw.js', 'assets', 'data', 'js'];
const portraits = [...ROLES.map(role => role.portrait), './assets/characters/placeholder.webp'];

await Promise.all(portraits.map(async path => {
  const asset = await stat(new URL(path, root));
  if (!asset.isFile() || asset.size === 0) throw new Error(`Missing portrait ${path}`);
}));
await rm(output, { recursive: true, force: true });
await mkdir(output);
await Promise.all(paths.map(path => cp(new URL(path, root), new URL(path, output), { recursive: true })));
console.log(`Static build in ${fileURLToPath(output)} (${ROLES.length} Roles)`);

// Writes the list of game files and a version (hash of their contents) into sw.js.
// Run after changing any game file: npm run stamp. Running it twice changes nothing.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOP_FILES = ['index.html', 'styles.css', 'manifest.webmanifest']; // included
const TOP_DIRS = ['assets', 'vendor', 'src']; // included; everything else (dev, tests, tools, docs, server, cloudflare, node_modules) is left out
const BEGIN = '// STAMP:BEGIN';
const END = '// STAMP:END';

function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
}

// Returns { version, files } for the game files under root. Paths are relative, like "./src/main.js".
export function computeStamp(root = ROOT) {
  const abs = TOP_FILES.map((f) => join(root, f));
  for (const d of TOP_DIRS) walk(join(root, d), abs);
  const files = abs.map((f) => './' + relative(root, f).split(sep).join('/')).sort();
  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(f + '\0');
    hash.update(readFileSync(join(root, f)));
    hash.update('\0');
  }
  return { version: hash.digest('hex').slice(0, 10), files };
}

export function stampBlock({ version, files }) {
  return `${BEGIN}\nconst VERSION = '${version}';\nconst FILES = [\n${files.map((f) => `  '${f}',`).join('\n')}\n];\n${END}`;
}

// Returns sw.js source with its stamp block replaced.
export function applyStamp(source, stamp) {
  const a = source.indexOf(BEGIN);
  const b = source.indexOf(END);
  if (a < 0 || b < a) throw new Error(`sw.js needs the markers ${BEGIN} and ${END}`);
  return source.slice(0, a) + stampBlock(stamp) + source.slice(b + END.length);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = process.argv[2] || ROOT;
  const stamp = computeStamp(root);
  const path = join(root, 'sw.js');
  const before = readFileSync(path, 'utf8');
  const after = applyStamp(before, stamp);
  if (after !== before) writeFileSync(path, after);
  console.log(`sw.js ${after === before ? 'already up to date' : 'stamped'}: version ${stamp.version}, ${stamp.files.length} files`);
}

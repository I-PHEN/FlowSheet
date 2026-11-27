import fs from 'fs';
import path from 'path';

const root = process.cwd();
const standaloneDir = path.join(root, '.next', 'standalone');

if (!fs.existsSync(standaloneDir)) {
  console.warn('[copy-standalone] .next/standalone not found — skipping copy');
  process.exit(0);
}

const copies = [
  {
    src: path.join(root, '.next', 'static'),
    dest: path.join(standaloneDir, '.next', 'static'),
  },
  {
    src: path.join(root, 'public'),
    dest: path.join(standaloneDir, 'public'),
  },
];

for (const { src, dest } of copies) {
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

console.log('[copy-standalone] copied static & public assets into .next/standalone');

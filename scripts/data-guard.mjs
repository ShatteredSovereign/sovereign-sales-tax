import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src', 'test', 'scripts'];
const SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const EIN = /\b\d{2}-\d{7}\b/;
const findings = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path);
    else if (/\.(ts|mjs|json|md)$/.test(name)) scan(path);
  }
}

function scan(path) {
  const text = readFileSync(path, 'utf8');
  if (SSN.test(text) || EIN.test(text)) findings.push(path);
}

for (const root of ROOTS) {
  try {
    walk(root);
  } catch (err) {
    if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) throw err;
  }
}

if (findings.length > 0) {
  console.error('data-guard: possible TIN-shaped literals in:');
  for (const path of findings) console.error(`  ${path}`);
  process.exit(1);
}

console.log('data-guard: no TIN-shaped literals found.');

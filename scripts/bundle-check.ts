/**
 * Print the *actual* module graph the serverless function pulls in.
 *
 * Resolution follows real edges rather than whole directories, so the
 * list is exactly what the function bundles. A browser-only package
 * (a React component, a wallet adapter, anything reading
 * `import.meta.env`) appearing here would be a problem — the function
 * runs on Node, where `import.meta.env` does not exist.
 */

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const seen = new Set<string>();
const externals = new Set<string>();

/** Resolve a relative import to a file on disk. */
function resolveRelative(fromFile: string, spec: string): string | null {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && !candidate.endsWith('.d.ts')) return candidate;
  }
  return null;
}

function walk(file: string): void {
  if (seen.has(file)) return;
  seen.add(file);

  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
    const spec = match[1];
    if (spec.startsWith('.')) {
      const target = resolveRelative(file, spec);
      if (target) walk(target);
      else process.stdout.write(`  ! unresolved: ${spec} (from ${path.relative(process.cwd(), file)})\n`);
    } else if (!spec.startsWith('node:')) {
      externals.add(spec);
    }
  }
}

walk(path.resolve('server/index.ts'));
walk(path.resolve('server/adapter.ts'));

/**
 * Flag anything that reads a Vite-only global.
 *
 * The scan ignores comments — `server/terminalService.ts` mentions
 * `import.meta.env` in a comment explaining why it *cannot* import
 * `src/services/config.ts`, and that mention is not a usage.
 */
const viteOnly: string[] = [];
for (const file of seen) {
  const source = readFileSync(file, 'utf8');
  const code = source
    .split('\n')
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join('\n');
  if (/import\.meta\.env/.test(code)) viteOnly.push(path.relative(process.cwd(), file));
}

process.stdout.write(`── Function bundle: ${seen.size} modules ──\n`);
for (const rel of [...seen].sort()) process.stdout.write(`  ${rel}\n`);

process.stdout.write(`\n── External packages (${externals.size}) ──\n`);
for (const pkg of [...externals].sort()) process.stdout.write(`  ${pkg}\n`);

process.stdout.write(`\n── Modules reading import.meta.env (must be empty) ──\n`);
if (viteOnly.length === 0) {
  process.stdout.write('  (none — the function is Node-safe)\n');
} else {
  for (const rel of viteOnly) process.stdout.write(`  ${rel}\n`);
  process.exit(1);
}

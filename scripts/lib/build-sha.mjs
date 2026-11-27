import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** @param {string | Uint8Array} buf */
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
/** @param {string} dir @returns {string[]} every file under dir */
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

/**
 * The build that verification evidence is bound to: every .html / .css / .js file under `dir`,
 * sorted by path, each with its SHA-256. The build's SHA-256 is that of the lines
 * "<path> <sha256>" joined by "\n", paths relative to the working directory. Any change to the
 * built pages, styles or scripts changes it; images, fonts and the like are checked separately
 * (scripts/check-assets.mjs, against SOURCES.md). Shared by verify-layout.mjs and storyboard.mjs so
 * the two record the same fingerprint for the same build.
 * @param {string} [dir]
 * @returns {{ sha256: string, built: { path: string, sha256: string }[] }}
 */
export function buildFingerprint(dir = 'dist') {
  const built = walk(dir)
    .filter((p) => /\.(html|css|js)$/.test(p))
    .sort()
    .map((p) => ({ path: relative('.', p), sha256: sha(readFileSync(p)) }));
  return { sha256: sha(built.map((b) => `${b.path} ${b.sha256}`).join('\n')), built };
}

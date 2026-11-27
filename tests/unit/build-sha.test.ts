import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { buildFingerprint } from '../../scripts/lib/build-sha.mjs';

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
const dirs: string[] = [];
/** a throwaway dist/ with a page, a stylesheet, a nested script and two files the fingerprint skips */
const fakeDist = () => {
  const d = mkdtempSync(join(tmpdir(), 'build-sha-'));
  dirs.push(d);
  mkdirSync(join(d, '_astro'));
  writeFileSync(join(d, 'index.html'), '<!doctype html><title>t</title>');
  writeFileSync(join(d, '_astro', 'a.css'), 'body{margin:0}');
  writeFileSync(join(d, '_astro', 'b.js'), 'console.log(1)');
  writeFileSync(join(d, 'earth.webp'), new Uint8Array([1, 2, 3]));
  writeFileSync(join(d, '_astro', 'font.woff2'), new Uint8Array([4, 5, 6]));
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('buildFingerprint', () => {
  it('lists only the pages, styles and scripts, sorted by path', () => {
    const d = fakeDist();
    const { built } = buildFingerprint(d);
    expect(built.map((b) => b.path)).toEqual(['_astro/a.css', '_astro/b.js', 'index.html'].map((p) => relative('.', join(d, p))));
    expect(built[1].sha256).toBe(sha('console.log(1)'));
  });
  it('is the SHA-256 of the "<path> <sha256>" lines', () => {
    const d = fakeDist();
    const { sha256, built } = buildFingerprint(d);
    expect(sha256).toBe(sha(built.map((b) => `${b.path} ${b.sha256}`).join('\n')));
  });
  it('changes with any byte of a script, and not with an image or a font', () => {
    const d = fakeDist();
    const before = buildFingerprint(d).sha256;
    writeFileSync(join(d, 'earth.webp'), new Uint8Array([9, 9, 9]));
    writeFileSync(join(d, '_astro', 'font.woff2'), new Uint8Array([9]));
    expect(buildFingerprint(d).sha256).toBe(before);
    writeFileSync(join(d, '_astro', 'b.js'), 'console.log(2)');
    expect(buildFingerprint(d).sha256).not.toBe(before);
  });
});

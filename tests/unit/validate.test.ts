import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { checkData, checkMedia, checkDist } from '../../scripts/lib/validate-core.mjs';

const okSources = {
  schema_version: '1.0',
  sources: { S1: { url: 'https://www.cmse.gov.cn/x', publisher: 'p', title: 't', accessed: '2026-11-25' } },
};

describe('checkData', () => {
  it('passes clean data, including the program-level entry', () => {
    const m = {
      schema_version: '1.0',
      missions: [
        { id: 'program', number: 0, name: '载人航天工程', crewed: false, facts: { a: { value: 'v', src: ['S1'], status: 'verified' } } },
        { id: 'sz5', number: 5, name: '神舟五号', crewed: true, facts: { a: { value: 'v', src: ['S1'], status: 'verified' } } },
      ],
    };
    expect(checkData(m, okSources)).toEqual([]);
  });
  it('flags schema, status, missing and unknown sources, bad urls', () => {
    const m = {
      schema_version: '0.9',
      missions: [
        {
          id: 'x',
          number: 30,
          name: 'n',
          crewed: false,
          facts: {
            a: { value: 'v', src: [], status: 'verified' },
            b: { value: 'v', src: ['S2'], status: 'pending' },
            c: { value: 'v', src: ['S1'], status: 'maybe' },
          },
        },
      ],
    };
    const s = { schema_version: '1.0', sources: { S1: { url: 'http://x', publisher: 'p', title: 't', accessed: '2026/11/25' } } };
    const e = checkData(m, s).join('\n');
    for (const needle of [
      'schema_version',
      'number out of range',
      'verified fact needs src',
      'unknown source S2',
      'bad status maybe',
      'url must be https',
      'accessed must be YYYY-MM-DD',
    ])
      expect(e).toContain(needle);
  });
});

describe('checkMedia', () => {
  it('verifies sha256 and rejects paths escaping public/ (including via symlink)', () => {
    const root = mkdtempSync(join(tmpdir(), 'sz-'));
    const pub = join(root, 'public');
    mkdirSync(join(pub, 'img'), { recursive: true });
    writeFileSync(join(pub, 'img', 'a.jpg'), 'photo');
    writeFileSync(join(root, 'secret.txt'), 'nope');
    symlinkSync(join(root, 'secret.txt'), join(pub, 'img', 'link.jpg'));
    const sha = createHash('sha256').update('photo').digest('hex');
    const item = (id: string, file: string, sha256: string) => ({
      id, file, credit: 'c', title: 't', source_url: 'https://x', sha256, basis: 'b', alt: 'a', width: 1, height: 1,
    });
    const m = {
      schema_version: '1.0',
      missions: [
        {
          id: 'sz5', number: 5, name: 'n', crewed: true, facts: {},
          media: [item('ok', '/img/a.jpg', sha), item('bad', '/img/a.jpg', 'f'.repeat(64)), item('esc', '/../secret.txt', sha), item('lnk', '/img/link.jpg', sha)],
        },
      ],
    };
    const e = checkMedia(m, pub).join('\n');
    expect(e).not.toContain('media ok');
    expect(e).toContain('media bad: sha256 mismatch');
    expect(e).toContain('media esc: path escapes public/');
    expect(e).toContain('media lnk: path escapes public/');
  });
});

describe('checkDist', () => {
  it('finds banned strings in built html', () => {
    const d = mkdtempSync(join(tmpdir(), 'dist-'));
    writeFileSync(join(d, 'index.html'), '<p>发射时间：待确认</p>');
    expect(checkDist(d).join('\n')).toContain('index.html contains "待确认"');
  });
});

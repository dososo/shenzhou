import { createHash } from 'node:crypto';
import { readFileSync, existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const STATUSES = new Set(['verified', 'pending', 'conflict', 'na']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function checkData(missionsFile, sourcesFile) {
  const errors = [];
  if (missionsFile?.schema_version !== '1.0') errors.push('missions.json: schema_version must be "1.0"');
  if (sourcesFile?.schema_version !== '1.0') errors.push('sources.json: schema_version must be "1.0"');
  const sources = sourcesFile?.sources ?? {};
  for (const [id, s] of Object.entries(sources)) {
    if (!/^https:\/\//.test(s.url ?? '')) errors.push(`source ${id}: url must be https`);
    for (const k of ['publisher', 'title']) if (!s[k]) errors.push(`source ${id}: missing ${k}`);
    if (!DATE.test(s.accessed ?? '')) errors.push(`source ${id}: accessed must be YYYY-MM-DD`);
  }
  const ids = new Set();
  for (const m of missionsFile?.missions ?? []) {
    if (ids.has(m.id)) errors.push(`mission ${m.id}: duplicate id`);
    ids.add(m.id);
    const okNumber = m.id === 'program' ? m.number === 0 : Number.isInteger(m.number) && m.number >= 1 && m.number <= 24;
    if (!okNumber) errors.push(`mission ${m.id}: number out of range`);
    for (const [k, f] of Object.entries(m.facts ?? {})) {
      const where = `${m.id}.${k}`;
      if (!STATUSES.has(f.status)) errors.push(`${where}: bad status ${f.status}`);
      if (typeof f.value !== 'string') errors.push(`${where}: value must be string`);
      if (f.status === 'verified' && !(Array.isArray(f.src) && f.src.length)) errors.push(`${where}: verified fact needs src`);
      for (const sid of f.src ?? []) if (!sources[sid]) errors.push(`${where}: unknown source ${sid}`);
    }
  }
  return errors;
}

function inside(root, p) {
  return p === root || p.startsWith(root + sep);
}

/** Every media item must sit inside public/ (after realpath/symlink resolution) and match its recorded SHA-256. */
export function checkMedia(missionsFile, publicDir) {
  const errors = [];
  const root = realpathSync(resolve(publicDir));
  for (const m of missionsFile?.missions ?? []) {
    for (const item of m.media ?? []) {
      const where = `${m.id} media ${item.id}`;
      for (const k of ['file', 'credit', 'title', 'source_url', 'sha256', 'basis', 'alt']) if (!item[k]) errors.push(`${where}: missing ${k}`);
      if (!item.file) continue;
      const p = resolve(root, `.${item.file}`);
      if (!inside(root, p)) {
        errors.push(`${where}: path escapes public/`);
        continue;
      }
      if (!existsSync(p)) {
        errors.push(`${where}: file not found ${item.file}`);
        continue;
      }
      const real = realpathSync(p);
      if (!inside(root, real)) {
        errors.push(`${where}: path escapes public/`);
        continue;
      }
      const hash = createHash('sha256').update(readFileSync(real)).digest('hex');
      if (hash !== item.sha256) errors.push(`${where}: sha256 mismatch`);
    }
  }
  return errors;
}

export function checkDist(distDir, banned = ['待确认', 'TODO', 'TBD']) {
  const errors = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.html')) {
        const text = readFileSync(p, 'utf8');
        for (const b of banned) if (text.includes(b)) errors.push(`${p.slice(distDir.length + 1)} contains "${b}"`);
      }
    }
  };
  walk(distDir);
  return errors;
}

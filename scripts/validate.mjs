#!/usr/bin/env node
// Usage: node scripts/validate.mjs [--dist]
import { readFileSync, existsSync } from 'node:fs';
import { checkData, checkMedia, checkDist } from './lib/validate-core.mjs';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const missions = read('src/data/missions.json');
const sources = read('src/data/sources.json');

const errors = [...checkData(missions, sources), ...checkMedia(missions, 'public')];
if (process.argv.includes('--dist')) {
  if (!existsSync('dist')) errors.push('dist/ not found: run npm run build first');
  else {
    errors.push(...checkDist('dist', ['待确认', 'TODO', 'TBD', '/seq/_dev']));
    if (existsSync('dist/seq/_dev')) errors.push('dist/seq/_dev exists: dev placeholder frames must not ship');
  }
  // Delivery gate: design tokens must be sampled from real imagery, not placeholders.
  if (readFileSync('src/styles/tokens.css', 'utf8').includes('占位，待采样')) {
    errors.push('src/styles/tokens.css still contains 占位，待采样 values');
  }
}

if (errors.length) {
  for (const e of errors) console.error(`validate: ${e}`);
  console.error(`validate: FAILED (${errors.length} error${errors.length > 1 ? 's' : ''})`);
  process.exit(1);
}
const mediaCount = missions.missions.reduce((n, m) => n + (m.media?.length ?? 0), 0);
console.log(`validate: OK (${missions.missions.length} missions, ${Object.keys(sources.sources).length} sources, ${mediaCount} media)`);

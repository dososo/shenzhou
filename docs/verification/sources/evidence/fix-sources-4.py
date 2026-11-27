"""Apply docs/verification/sources/fixes-4.json to src/data/sources.json and src/data/missions.json.

usage (from the repository root):
  python3 -I docs/verification/sources/evidence/fix-sources-4.py docs/verification/sources/fixes-4.json [--dry-run]

Every change is checked against the value it expects to replace. If any check fails, nothing is written.
Both files are rewritten as JSON with two-space indent and a trailing newline (the format they are in),
each to a temporary file first and then renamed over the original. The log goes to stdout:
  title / date / uncite / access / drop lines, then "N changes; R records, P pages", then "written".
The script refuses to run if a data file is not already in that exact format, so the diff holds only the fixes.
"""
import json
import os
import sys

STALE = '主线程未复读'


def die(msg):
    print('ABORT ' + msg)
    sys.exit(1)


def load_exact(path):
    with open(path, encoding='utf-8') as fh:
        raw = fh.read()
    data = json.loads(raw)
    if json.dumps(data, ensure_ascii=False, indent=2) + '\n' != raw:
        die(f'{os.path.relpath(path, ROOT)} is not in the expected format; refusing to rewrite it')
    return data


def write_atomic(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        fh.write(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


args = [a for a in sys.argv[1:] if a != '--dry-run']
dry = '--dry-run' in sys.argv[1:]
if len(args) != 1:
    die('usage: fix-sources-4.py <fixes-4.json> [--dry-run]')
ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.realpath(__file__)), '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'src', 'data', 'sources.json')
MIS = os.path.join(ROOT, 'src', 'data', 'missions.json')
spec_path = os.path.realpath(args[0])
if not spec_path.startswith(os.path.join(ROOT, 'docs', 'verification', 'sources') + os.sep):
    die('the fixes file must live in docs/verification/sources/')
with open(spec_path, encoding='utf-8') as fh:
    spec = json.load(fh)
if spec.get('schema_version') != 1:
    die('fixes schema_version must be 1')
if spec.get('suffix', '(?!)') != '(?!)' or spec.get('labels') or spec.get('notes'):
    die('this script applies titles, dates, uncite and reread only (suffix must be "(?!)", labels and notes empty)')

sources_doc = load_exact(SRC)
missions_doc = load_exact(MIS)
S = sources_doc['sources']
missions = {m['id']: m for m in missions_doc['missions']}
log = []


def by_url(url):
    ids = [k for k, s in S.items() if s['url'] == url]
    if not ids:
        die(f'no record has the url {url}')
    return ids


for t in spec.get('titles', []):
    for k in by_url(t['url']):
        if S[k]['title'] != t['from']:
            die(f'title {k}: expected {t["from"]!r}, found {S[k]["title"]!r}')
        S[k]['title'] = t['to']
        log.append(f"title {k:<12} {t['from']!r} -> {t['to']!r}")

for d in spec.get('dates', []):
    for k in by_url(d['url']):
        if S[k]['date'] != d['from']:
            die(f'date {k}: expected {d["from"]!r}, found {S[k]["date"]!r}')
        S[k]['date'] = d['to']
        log.append(f"date  {k:<12} {d['from']!r} -> {d['to']!r}")

for u in spec.get('uncite', []):
    m = missions.get(u['mission'])
    if m is None or u['fact'] not in m['facts']:
        die(f'uncite: no fact {u["mission"]}.{u["fact"]}')
    src = m['facts'][u['fact']]['src']
    if u['source'] not in src:
        die(f'uncite {u["mission"]}.{u["fact"]}: {u["source"]} is not cited')
    for keep in u['keeps']:
        if keep['source'] not in src or keep['source'] == u['source']:
            die(f'uncite {u["mission"]}.{u["fact"]}: the source it keeps, {keep["source"]}, is not cited')
    src.remove(u['source'])
    log.append(f"uncite {u['mission']}.{u['fact']} -/- {u['source']}  ({u['why']})")

urls_seen = set()
reread = 0
for r in spec.get('reread', []):
    if r['url'] in urls_seen:
        die(f'reread: {r["url"]} is listed twice')
    urls_seen.add(r['url'])
    ids = [k for k in by_url(r['url']) if STALE in (S[k].get('access') or '')]
    if not ids:
        die(f'reread: no record with {r["url"]} is marked {STALE!r}')
    for k in ids:
        log.append(f"access {k:<12} {S[k]['access']!r} -> {r['how']!r}")
        S[k]['access'] = r['how']
        reread += 1

cited = {s for m in missions.values() for f in m['facts'].values() for s in (f.get('src') or [])}
dropped = sorted(k for k in S if k not in cited)
for k in dropped:
    log.append(f"drop  {k:<12} (no fact cites it) {S[k]['title']!r}")
    del S[k]

exp = spec['expect']
left = sum(STALE in (s.get('access') or '') for s in S.values())
pages = len({s['url'] for s in S.values()})
checks = {
    'reread_records': reread,
    'dropped': dropped,
    'not_reread_left': left,
    'records_after': len(S),
    'pages_after': pages,
}
for key, got in checks.items():
    if exp.get(key) != got:
        die(f'expect.{key}: expected {exp.get(key)!r}, got {got!r}')
for m in missions.values():
    for fk, f in m['facts'].items():
        if f.get('status') == 'verified' and not f.get('src'):
            die(f'{m["id"]}.{fk} is verified but cites nothing')
        for s in f.get('src') or []:
            if s not in S:
                die(f'{m["id"]}.{fk} cites {s}, which is not in sources.json')

for line in log:
    print(line)
print(f'{len(log)} changes; {len(S)} records, {pages} pages')
if dry:
    print('dry run, nothing written')
else:
    write_atomic(MIS, missions_doc)
    write_atomic(SRC, sources_doc)
    print('written')

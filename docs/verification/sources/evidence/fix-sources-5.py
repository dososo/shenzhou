"""Apply docs/verification/sources/fixes-5.json to src/data/sources.json and src/data/missions.json.

usage (from the repository root):
  python3 -I docs/verification/sources/evidence/fix-sources-5.py docs/verification/sources/fixes-5.json [--dry-run]

Round 5 carries out the decisions the user made on 2026-11-28 (Beijing time). The fixes file holds these lists,
applied in this order:
  add_records  new source records: a copy of an existing record (copy_of) or a full record (record)
  cite         add a source to a fact's src (at an index, or at the end)
  uncite       take a source out of a fact's src; the sources it keeps must still be cited
  values       change a fact's value or status
  notes        replace a fact's whole note (to: null removes it)
  access       replace the access note of every record that has the url
Then every record that no fact cites any more is dropped, and the counts in expect are checked.

Every change is checked against the value it expects to replace. If any check fails, nothing is written.
Both files are rewritten as JSON with two-space indent and a trailing newline (the format they are in),
each to a temporary file first and then renamed over the original. The log goes to stdout:
  add / cite / uncite / value / note / access / drop lines, then "N changes; R records, P pages", then "written".
The script refuses to run if a data file is not already in that exact format, so the diff holds only the fixes.
"""
import json
import os
import re
import sys

KEYS = {'schema_version', 'round', 'date', 'why', 'decisions', 'add_records', 'cite', 'uncite', 'values', 'notes',
        'access', 'expect'}
RECORD_KEYS = ['url', 'publisher', 'title', 'date', 'accessed', 'access']
ID = re.compile(r'^[a-z]+[0-9]+\.[A-Z][0-9]+$')
DAY = re.compile(r'^\d{4}-\d{2}-\d{2}$')
OPEN = '待确认'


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
    die('usage: fix-sources-5.py <fixes-5.json> [--dry-run]')
ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.realpath(__file__)), '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'src', 'data', 'sources.json')
MIS = os.path.join(ROOT, 'src', 'data', 'missions.json')
spec_path = os.path.realpath(args[0])
if not spec_path.startswith(os.path.join(ROOT, 'docs', 'verification', 'sources') + os.sep):
    die('the fixes file must live in docs/verification/sources/')
with open(spec_path, encoding='utf-8') as fh:
    spec = json.load(fh)
if spec.get('schema_version') != 1 or spec.get('round') != 5:
    die('fixes schema_version must be 1 and round must be 5')
unknown = sorted(set(spec) - KEYS)
if unknown:
    die(f'unknown keys in the fixes file: {unknown}')

sources_doc = load_exact(SRC)
missions_doc = load_exact(MIS)
S = sources_doc['sources']
missions = {m['id']: m for m in missions_doc['missions']}
log = []


def fact_of(item, op):
    m = missions.get(item['mission'])
    if m is None or item['fact'] not in m['facts']:
        die(f'{op}: no fact {item["mission"]}.{item["fact"]}')
    return m['facts'][item['fact']]


def check_record(rid, rec):
    if list(rec) != RECORD_KEYS:
        die(f'add {rid}: the record must have exactly the keys {RECORD_KEYS}, in that order')
    if not rec['url'].startswith('https://'):
        die(f'add {rid}: the url must be https')
    if not rec['publisher'] or not rec['title']:
        die(f'add {rid}: publisher and title must not be empty')
    if not DAY.match(rec['date']) or not DAY.match(rec['accessed']):
        die(f'add {rid}: date and accessed must be YYYY-MM-DD')
    for k, s in S.items():
        if s['url'] == rec['url'] and any(s.get(f) != rec[f] for f in ('publisher', 'title', 'date')):
            die(f'add {rid}: {k} has the same url with a different publisher, title or date')


# add_records: new ids go right after the last record of the same prefix, so the file keeps its grouping
added = []
for a in spec.get('add_records', []):
    rid = a['id']
    if not ID.match(rid) or rid in S:
        die(f'add {rid}: the id is malformed or already taken')
    prefix = rid.split('.')[0]
    if not any(k.split('.')[0] == prefix for k in S):
        die(f'add {rid}: no record has the prefix {prefix}')
    if 'copy_of' in a:
        base = S.get(a['copy_of'])
        if base is None:
            die(f'add {rid}: copy_of {a["copy_of"]} does not exist')
        rec = {'url': base['url'], 'publisher': base['publisher'], 'title': base['title'], 'date': base['date'],
               'accessed': a['accessed'], 'access': a['access']}
    else:
        rec = dict(a['record'])
    check_record(rid, rec)
    last = [k for k in S if k.split('.')[0] == prefix][-1]
    rebuilt = {}
    for k, s in S.items():
        rebuilt[k] = s
        if k == last:
            rebuilt[rid] = rec
    S.clear()
    S.update(rebuilt)
    added.append(rid)
    log.append(f"add   {rid:<12} {rec['publisher']} · {rec['title']!r} · {rec['date']}  ({a['why']})")

for c in spec.get('cite', []):
    f = fact_of(c, 'cite')
    if c['source'] not in S:
        die(f'cite {c["mission"]}.{c["fact"]}: {c["source"]} is not in sources.json')
    if c['source'] in f['src']:
        die(f'cite {c["mission"]}.{c["fact"]}: {c["source"]} is already cited')
    if 'at' in c:
        f['src'].insert(c['at'], c['source'])
    else:
        f['src'].append(c['source'])
    log.append(f"cite  {c['mission']}.{c['fact']} += {c['source']}  {c['verdict']} {c['quote']}")

for u in spec.get('uncite', []):
    f = fact_of(u, 'uncite')
    src = f['src']
    if u['source'] not in src:
        die(f'uncite {u["mission"]}.{u["fact"]}: {u["source"]} is not cited')
    if not u['keeps']:
        die(f'uncite {u["mission"]}.{u["fact"]}: name at least one source it keeps')
    for keep in u['keeps']:
        if keep['source'] not in src or keep['source'] == u['source']:
            die(f'uncite {u["mission"]}.{u["fact"]}: the source it keeps, {keep["source"]}, is not cited')
    src.remove(u['source'])
    log.append(f"uncite {u['mission']}.{u['fact']} -/- {u['source']}  ({u['why']})")

for v in spec.get('values', []):
    f = fact_of(v, 'values')
    if v['field'] not in ('value', 'status'):
        die(f'values {v["mission"]}.{v["fact"]}: only value and status can change')
    if f[v['field']] != v['from']:
        die(f'values {v["mission"]}.{v["fact"]}.{v["field"]}: expected {v["from"]!r}, found {f[v["field"]]!r}')
    f[v['field']] = v['to']
    log.append(f"value {v['mission']}.{v['fact']}.{v['field']} {v['from']!r} -> {v['to']!r}")

for n in spec.get('notes', []):
    f = fact_of(n, 'notes')
    if f.get('note') != n['from']:
        die(f'notes {n["mission"]}.{n["fact"]}: the note is not the one expected')
    if n['to'] is None:
        del f['note']
    else:
        f['note'] = n['to']
    log.append(f"note  {n['mission']}.{n['fact']} {n['from']!r} -> {n['to']!r}")

for a in spec.get('access', []):
    ids = [k for k, s in S.items() if s['url'] == a['url']]
    if not ids:
        die(f'access: no record has the url {a["url"]}')
    for k in ids:
        if S[k].get('access') != a['from']:
            die(f'access {k}: expected {a["from"]!r}, found {S[k].get("access")!r}')
        S[k]['access'] = a['to']
        log.append(f"access {k:<12} {a['from']!r} -> {a['to']!r}")

cited = {s for m in missions.values() for f in m['facts'].values() for s in (f.get('src') or [])}
dropped = sorted(k for k in S if k not in cited)
for k in dropped:
    log.append(f"drop  {k:<12} (no fact cites it) {S[k]['title']!r}")
    del S[k]

for m in missions.values():
    for fk, f in m['facts'].items():
        if f.get('status') == 'verified' and (not f.get('src') or not f.get('value')):
            die(f'{m["id"]}.{fk} is verified but has no value or cites nothing')
        for s in f.get('src') or []:
            if s not in S:
                die(f'{m["id"]}.{fk} cites {s}, which is not in sources.json')
by_url = {}
for k, s in S.items():
    first = by_url.setdefault(s['url'], (k, s))
    if any(first[1].get(f) != s.get(f) for f in ('publisher', 'title', 'date')):
        die(f'{k} and {first[0]} share a url but not the publisher, title and date')

exp = spec['expect']
statuses = {}
for m in missions.values():
    for f in m['facts'].values():
        statuses[f['status']] = statuses.get(f['status'], 0) + 1
checks = {
    'added': sorted(added),
    'dropped': dropped,
    'records_after': len(S),
    'pages_after': len(by_url),
    'labelled_after': sum(s['title'].startswith('〔') for s in S.values()),
    'open_access_after': sum(OPEN in (s.get('access') or '') for s in S.values()),
    'statuses_after': dict(sorted(statuses.items())),
}
for key, got in checks.items():
    if exp.get(key) != got:
        die(f'expect.{key}: expected {exp.get(key)!r}, got {got!r}')

for line in log:
    print(line)
print(f'{len(log)} changes; {len(S)} records, {len(by_url)} pages')
if dry:
    print('dry run, nothing written')
else:
    write_atomic(MIS, missions_doc)
    write_atomic(SRC, sources_doc)
    print('written')

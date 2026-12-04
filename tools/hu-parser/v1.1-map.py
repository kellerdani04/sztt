import sys, collections
# UD1 (Szeged teljes) -> UD2 (UD Hungarian-Szeged) igazitas; a nem atalakithato mondatok kimaradnak
DROP_REL = {'dep', 'remnant'}
REL = {'dobj': 'obj', 'name': 'flat:name', 'neg': 'advmod', 'nmod:obj': 'obl'}
BAD_FEAT_KEYS = ('Type', 'Cas', 'NumType[sem]')
def feats(f):
    if f == '_': return f
    out = []
    for kv in f.split('|'):
        k, _, v = kv.partition('=')
        if k in BAD_FEAT_KEYS: continue
        if k == 'PronType' and v == 'v': continue
        if k == 'PronType' and v == 'PrsPron': v = 'Prs'
        out.append(k + '=' + v)
    return '|'.join(sorted(set(out), key=lambda s: s.split('=')[0].lower())) or '_'
st = collections.Counter()
def flush(block, out):
    rows = [l.split('\t') for l in block if not l.startswith('#')]
    if not rows: return
    if any(r[7] in DROP_REL for r in rows): st['kimarad (dep/remnant)'] += 1; return
    up = {r[0]: r[3] for r in rows}
    for r in rows:
        d = r[7]
        if d == 'nmod:obl' and up.get(r[6]) in ('VERB', 'AUX', 'ADJ'): d = 'obl'
        elif d == 'amod:att' and r[3] == 'NUM': d = 'nummod'
        else: d = REL.get(d, d)
        r[7] = d; r[5] = feats(r[5]); r[4] = '_'; r[8] = '_'
    st['megtartva'] += 1
    out.write(''.join(l + '\n' for l in block if l.startswith('#')) + ''.join('\t'.join(r) + '\n' for r in rows) + '\n')
mode = sys.argv[1]
with open(sys.argv[2], encoding='utf-8') as f, open(sys.argv[3], 'w', encoding='utf-8') as out:
    block = []
    for l in f:
        l = l.rstrip('\n')
        if l: block.append(l); continue
        if mode == 'szeged': flush(block, out)
        else:
            rows = [x.split('\t') for x in block if not x.startswith('#')]
            if rows:
                for r in rows: r[4] = '_'; r[6] = '_'; r[7] = '_'
                out.write(''.join('\t'.join(r) + '\n' for r in rows) + '\n'); st['megtartva'] += 1
        block = []
    if mode == 'szeged': flush(block, out)
print(dict(st))

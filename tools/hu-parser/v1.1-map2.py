import sys, collections
M = {'advmod:obl': 'obl', 'amod:obl': 'obl', 'advmod:att': 'amod:att', 'nmod:dat': 'nmod:att',
     'advmod:from': 'advmod', 'amod:from': 'advmod', 'ccomp': 'ccomp:obj'}
for s in ('mode', 'locy', 'tlocy', 'to', 'tto', 'tfrom'): M['amod:' + s] = 'advmod:' + s
allowed = set(open(sys.argv[3], encoding='utf-8').read().split())
st = collections.Counter()
with open(sys.argv[1], encoding='utf-8') as f, open(sys.argv[2], 'w', encoding='utf-8') as out:
    for blk in f.read().split('\n\n'):
        if not blk.strip(): continue
        lines = blk.split('\n'); res = []; ok = True
        for l in lines:
            if l.startswith('#'): res.append(l); continue
            r = l.split('\t'); r[7] = M.get(r[7], r[7])
            if r[7] not in allowed: ok = False; st['ismeretlen ' + r[7]] += 1
            res.append('\t'.join(r))
        if ok: out.write('\n'.join(res) + '\n\n'); st['megtartva'] += 1
        else: st['kimarad'] += 1
print(dict(st))

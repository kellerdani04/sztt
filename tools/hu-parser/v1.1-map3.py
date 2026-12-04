import sys
# szeged: kopula van/lesz -> AUX (UD train szerint); volna marad AUX; fog+fonevi igenev -> AUX (mindket korpuszban)
mode = sys.argv[1]
with open(sys.argv[2], encoding='utf-8') as f, open(sys.argv[3], 'w', encoding='utf-8') as out:
    for blk in f.read().split('\n\n'):
        if not blk.strip(): continue
        lines = blk.split('\n'); rows = [l.split('\t') for l in lines if not l.startswith('#')]
        com = [l for l in lines if l.startswith('#')]
        for i, r in enumerate(rows):
            if mode == 'szeged' and r[7] == 'cop' and r[2] in ('van', 'lesz'): r[3] = 'AUX'
            if r[2] == 'fog' and r[3] == 'VERB' and any('VerbForm=Inf' in x[5] for x in rows[max(0, i-3):i+4] if x is not r):
                r[3] = 'AUX'
        out.write('\n'.join(com + ['\t'.join(r) for r in rows]) + '\n\n')

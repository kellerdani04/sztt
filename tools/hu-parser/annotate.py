# Ezust-annotalas a sajat magyar mondatelemzo tanitasahoz (szerveren fut).
# Forrasok: a korabban generalt magyar kovetelmenyleirasok (/opt/uml-ft/data/raw_*.jsonl) es a magyar Wikipedia egy resze.
# Annotalo: HuSpaCy hu_core_news_lg (szofaj, morfologia, szoto, fuggosegi elemzes) -> CoNLL-U.
# Az alkalmazas elokeszitesevel azonos szovegnormalizalast (a mondat belsejeben nagybetus koznevek kisbetusitese) a szakmai
# szovegek felen elvegezzuk, hogy a tanult modell a programban latott eloszlasra is felkeszuljon.
import glob, json, random, re, sys
import spacy
import pyarrow.parquet as pq

random.seed(7)
OUT = '/opt/hu-parser/silver'
N_WIKI = int(sys.argv[1]) if len(sys.argv) > 1 else 30000

def prepare(text):
    # ugyanaz, mint src/js/nlp.js: prepareText
    return re.sub(r'(?<=[^.!?:\n\s•\-*][ \t])(\w)(\w+)', lambda m: (m.group(1).lower() + m.group(2)) if m.group(1).isupper() and m.group(2).islower() else m.group(0), text)

def domain_texts():
    seen, out = set(), []
    for f in sorted(glob.glob('/opt/uml-ft/data/raw_*.jsonl')):
        if f.endswith('_old.jsonl'): continue
        for l in open(f, encoding='utf-8'):
            try: d = json.loads(l)
            except Exception: continue
            t = d.get('description')
            if d.get('lang') != 'hu' or not isinstance(t, str) or len(t) < 40: continue
            if t in seen: continue
            seen.add(t); out.append(t)
    return out

def wiki_paragraphs(n_sent):
    t = pq.read_table('/opt/hu-parser/wiki-hu-2.parquet', columns=['text'])
    paras = []
    for doc in t.column('text').to_pylist():
        for p in doc.split('\n'):
            p = p.strip()
            if 80 < len(p) < 1500 and not p.startswith(('|', '{', '*', '=')): paras.append(p)
    random.shuffle(paras)
    return paras[: n_sent // 3]

def to_conllu(doc, src, out):
    n = 0
    for sent in doc.sents:
        toks = [t for t in sent if not t.is_space]
        if not 3 <= len(toks) <= 60: continue
        idx = {t.i: k + 1 for k, t in enumerate(toks)}
        lines = []
        for k, t in enumerate(toks):
            head = 0 if t.dep_ == 'ROOT' or t.head.i == t.i else idx.get(t.head.i, 0)
            dep = 'root' if head == 0 else (t.dep_ or 'dep')
            feats = str(t.morph) or '_'
            misc = '_' if t.whitespace_ else 'SpaceAfter=No'
            lemma = t.lemma_ or t.text
            lines.append('\t'.join([str(k + 1), t.text, lemma, t.pos_ or 'X', '_', feats, str(head), dep, '_', misc]))
        if sum(1 for l in lines if l.split('\t')[6] == '0') != 1: continue
        out.write('# source = ' + src + '\n# text = ' + sent.text.strip().replace('\n', ' ') + '\n' + '\n'.join(lines) + '\n\n')
        n += 1
    return n

nlp = spacy.load('hu_core_news_lg', exclude=['ner'])
dom = domain_texts()
random.shuffle(dom)
texts = []
for i, t in enumerate(dom):
    texts.append((prepare(t) if i % 2 == 0 else t, 'domain'))
for p in wiki_paragraphs(N_WIKI):
    texts.append((p, 'wiki'))
print('dokumentumok:', len(dom), 'szakmai,', len(texts) - len(dom), 'wiki', flush=True)

# 5% szakmai szoveg tesztnek (ezust teszt)
test_ids = set(random.sample(range(len(dom)), max(50, len(dom) // 20)))
cnt = {'train': 0, 'test': 0}
with open(OUT + '-train.conllu', 'w', encoding='utf-8') as ftr, open(OUT + '-test.conllu', 'w', encoding='utf-8') as fte:
    for i, doc in enumerate(nlp.pipe((t for t, _ in texts), batch_size=64, n_process=12)):
        split = 'test' if i in test_ids else 'train'
        cnt[split] += to_conllu(doc, texts[i][1], fte if split == 'test' else ftr)
        if i % 2000 == 0: print(i, cnt, flush=True)
print('kesz', cnt, flush=True)

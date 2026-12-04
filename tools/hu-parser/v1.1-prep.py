import sys, re, json
from collections import Counter
D='/opt/hu-parser/data-new/'
UD='/opt/hu-parser/ud/'
def sents(path):
    cur=[]
    with open(path,encoding='utf-8',newline='') as f:
        for line in f:
            line=line.rstrip('\r\n')
            if line.strip()=='' :
                if cur: yield cur; cur=[]
            else: cur.append(line)
    if cur: yield cur
def key(s):
    out=[]
    for l in s:
        if l.startswith('#'): continue
        c=l.split('\t')
        if len(c)<2 or not re.fullmatch(r'\d+',c[0]): continue
        out.append(c[1])
    return ' '.join(out)
def load_keys(p):
    return set(key(s) for s in sents(p))
test=load_keys(UD+'hu_szeged-ud-test.conllu'); dev=load_keys(UD+'hu_szeged-ud-dev.conllu')
train_keys=load_keys(UD+'hu_szeged-ud-train.conllu')
def tagsets(path):
    u=Counter(); fe=Counter()
    for s in sents(path):
        for l in s:
            if l.startswith('#'): continue
            c=l.split('\t')
            if len(c)<10 or not re.fullmatch(r'\d+',c[0]): continue
            u[c[3]]+=1
            if c[5]!='_':
                for kv in c[5].split('|'): fe[kv]+=1
    return u,fe
tu,tf=tagsets(UD+'hu_szeged-ud-train.conllu')
IDI=re.compile(r'\d+'); IDR=re.compile(r'\d+-\d+'); IDE=re.compile(r'\d+\.\d+')
def analyze(s):
    """returns (reason or None, stats)"""
    toks=[]; st=Counter()
    for l in s:
        if l.startswith('#'): continue
        c=l.split('\t')
        if len(c)<10: return 'rövid/hibás sor (<10 oszlop)',None
        if len(c)>10: return 'rövid/hibás sor (>10 oszlop)',None
        if any(x=='' for x in c): return 'üres oszlop',None
        toks.append(c)
    if not toks: return 'nincs token',None
    ids=[]
    for c in toks:
        if IDI.fullmatch(c[0]): ids.append(int(c[0]))
        elif IDR.fullmatch(c[0]) or IDE.fullmatch(c[0]): pass
        else: return 'hibás ID',None
    if ids!=list(range(1,len(ids)+1)): return 'hibás ID-sorrend',None
    n=len(ids); heads={}
    for c in toks:
        if IDI.fullmatch(c[0]):
            h=c[6]
            if h=='_': continue
            if not re.fullmatch(r'\d+',h): return 'hibás HEAD',None
            h=int(h)
            if h>n: return 'hibás HEAD (tartományon kívül)',None
            heads[int(c[0])]=h
    if heads:
        if any(i==h for i,h in heads.items()): return 'körbe mutató fej',None
        if len([1 for h in heads.values() if h==0])>1: return 'többszörös gyökér',None
        for i in heads:
            seen=set(); x=i
            while x in heads and heads[x]!=0:
                if x in seen: return 'körbe mutató fej',None
                seen.add(x); x=heads[x]
    return None,None
report={}
def process(name, files, out):
    R=Counter(); kept=0; ov_test=ov_dev=ov_train=0; reasons=Counter()
    tu2=Counter(); tf2=Counter(); ntok=0
    seen_ids=Counter(); partial=0; noroot=0; heads_any=0
    of=open(out,'w',encoding='utf-8',newline='\n') if out else None
    per={}
    for fn in files:
        P=Counter()
        for s in sents(fn):
            P['sent']+=1
            for l in s:
                if l.startswith('#'):
                    m=re.match(r'#\s*sent_id\s*=\s*(.*)',l)
                    if m: seen_ids[m.group(1)]+=1
                    continue
                c=l.split('\t')
                if len(c)<10: continue
                if IDR.fullmatch(c[0]): P['range']+=1; continue
                if IDE.fullmatch(c[0]): P['empty']+=1; continue
                if not IDI.fullmatch(c[0]): continue
                P['tok']+=1
                for nm,i in (('lemma',2),('upos',3),('feats',5),('head',6),('deprel',7)):
                    if c[i]!='_': P[nm]+=1
                if c[2]=='_' or c[2]=='': P['lemma_missing']+=1
            # sentence level
            hs=[l.split('\t')[6] for l in s if not l.startswith('#') and len(l.split('\t'))>=10 and IDI.fullmatch(l.split('\t')[0])]
            if hs:
                nh=sum(1 for h in hs if h!='_')
                if nh==len(hs): P['sent_with_dep']+=1
                elif nh>0: P['sent_partial_dep']+=1
            reason,_=analyze(s)
            k=key(s)
            it=k in test; idv=k in dev; itr=k in train_keys
            P['overlap_test']+=it; P['overlap_dev']+=idv; P['overlap_train']+=itr
            if reason: reasons[reason]+=1; P['skip_invalid']+=1; continue
            if it or idv:
                reasons['átfedés a test/dev mondataival']+=1; P['skip_overlap']+=1; continue
            P['kept']+=1
            if of:
                of.write('\n'.join(s)+'\n\n')
            for l in s:
                if l.startswith('#'): continue
                c=l.split('\t')
                if IDI.fullmatch(c[0]):
                    tu2[c[3]]+=1; ntok+=1
                    if c[5]!='_':
                        for kv in c[5].split('|'): tf2[kv]+=1
        per[fn.split('/')[-1]]=dict(P)
    if of: of.close()
    dup=sum(1 for k,v in seen_ids.items() if v>1)
    report[name]=dict(per=per,reasons=dict(reasons),dup_sent_ids=dup,
        new_upos=[(k,v) for k,v in tu2.most_common() if k not in tu][:30],
        new_feats=[(k,v) for k,v in tf2.most_common() if k not in tf][:30],
        upos_all=dict(tu2.most_common()), 
        kept_tokens=ntok)
process('szeged-full',[D+'raw/szeged-full.raw'],D+'szeged-full.clean.conllu')
process('eltedh',[D+'raw/%s.conllu'%x for x in ('blog','cult','leg','lit')],D+'eltedh.clean.conllu')
json.dump(report,open(D+'report.json','w'),ensure_ascii=False,indent=1)
print(json.dumps(report,ensure_ascii=False,indent=1))

#!/bin/bash
# v4: a ket FP8-as generalo folyamat utan: osszefesules -> adatkeszlet -> tanitas -> meres -> GGUF. Naplo: pipeline5.log
cd /opt/uml-ft || exit 1
set -o pipefail
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
P=./venv/bin/python
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a pipeline5.log; }

log "1/6 varakozas a generalo folyamatokra"
while pgrep -f "^\./venv-vllm/bin/python gen_v3.py" > /dev/null; do sleep 30; done
log "generalas kesz: a=$(wc -l < data/raw_v4_a.jsonl) b=$(wc -l < data/raw_v4_b.jsonl)"
sleep 20

log "2/6 Java peldak ujragyartasa (>=2 szereplo) + osszefesules"
$P gen_java_seq.py data/java_train.jsonl 1800 5 && $P gen_java_seq.py data/java_test.jsonl 150 77 || { log "HIBA: java"; exit 1; }
$P - <<'PY'
import json
rows = {}
order = []
for f in ("data/raw_v3_old.jsonl", "data/raw_v4_a.jsonl", "data/raw_v4_b.jsonl"):
    for l in open(f, encoding="utf-8"):
        if not l.strip():
            continue
        r = json.loads(l)
        key = ("real", r["description"]) if r.get("real") else ("syn", len(order))
        if key not in rows:
            order.append(key)
        rows[key] = r  # a valodi feladatoknal az ujabb (javitott) cel nyer
with open("data/raw_v4.jsonl", "w", encoding="utf-8") as out:
    for k in order:
        out.write(json.dumps(rows[k], ensure_ascii=False) + "\n")
print("osszefesult sorok:", len(order))
PY

log "3/6 adatkeszlet"
$P build_dataset_v3.py data/ds4 data/raw_v4.jsonl data/java_train.jsonl data/java_test.jsonl data/ds2 2>&1 | tee -a pipeline5.log || { log "HIBA: build"; exit 1; }

log "4/6 tanitas (2 epoch, 2 GPU)"
OK=0
for ML in 1550 1300 1100; do
  log "tanitas MAXLEN=$ML"
  rm -rf runs/v4
  MAXLEN=$ML EPOCHS=2 BS=1 GA=8 ./venv/bin/torchrun --nproc_per_node=2 --master_port=29522 train_lora.py data/ds4/train.jsonl data/ds4/val.jsonl runs/v4 > runs/v4.log 2>&1 && { OK=1; break; }
  log "tanitas hiba (MAXLEN=$ML)"; grep -m1 -E "OutOfMemory|Error" runs/v4.log | cut -c1-160 | tee -a pipeline5.log
  sleep 20
done
[ $OK = 1 ] || { log "HIBA: tanitas sikertelen"; exit 1; }
log "tanitas kesz"

log "5/6 meres"
CUDA_VISIBLE_DEVICES=0 BATCH=8 $P evaluate.py handtests.jsonl runs/v4_hand.jsonl runs/v4/final > runs/v4_hand.txt 2>&1
CUDA_VISIBLE_DEVICES=0 BATCH=8 $P evaluate.py data/ds4/test_real.jsonl runs/v4_real.jsonl runs/v4/final > runs/v4_real.txt 2>&1 &
CUDA_VISIBLE_DEVICES=1 BATCH=8 $P evaluate.py data/ds4/test_mix.jsonl runs/v4_mix.jsonl runs/v4/final > runs/v4_mix.txt 2>&1 &
wait
for n in hand real mix; do log "v4 $n:"; tail -16 runs/v4_$n.txt | tee -a pipeline5.log; done

log "6/6 egyesites + GGUF"
./deploy_v2.sh runs/v4 > deploy_v4.out 2>&1; tail -4 deploy_v2.log | tee -a pipeline5.log
log "PIPELINE5 KESZ"

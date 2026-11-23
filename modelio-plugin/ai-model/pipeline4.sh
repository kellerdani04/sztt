#!/bin/bash
# v3: a kurzus valodi feladatai alapjan hosszu feladatok + konszenzusos celok, Java->szekvencia, ujratanitas, meres, GGUF.
# Teljesen felugyelet nelkul fut (tmux). Naplo: pipeline4.log
cd /opt/uml-ft || exit 1
set -o pipefail
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
P=./venv/bin/python
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a pipeline4.log; }
mkdir -p runs data sztt

log "1/7 Java->szekvencia peldak"
[ -n "$SKIPGEN" ] && log "generalas kihagyva (SKIPGEN)"
$P gen_java_seq.py data/java_train.jsonl 1800 5 && $P gen_java_seq.py data/java_test.jsonl 150 77 || { log "HIBA: java"; exit 1; }

log "2/7 feladat- es celgeneralas (vLLM, 2 GPU, max ${MAXSEC:-9000} mp)"
N=${N:-5500}
SKIPREAL=${SKIPREAL:-} TP=2 MAXSEC=${MAXSEC:-9000} ./venv-vllm/bin/python gen_v3.py sztt/tasks_raw.jsonl data/raw_v3.jsonl $N 11 > genv3.log 2>&1 || { log "HIBA: generalas"; tail -8 genv3.log | tee -a pipeline4.log; exit 1; }
log "generalas kesz: $(wc -l < data/raw_v3.jsonl) sor"

log "3/7 adatkeszlet epitese"
$P build_dataset_v3.py data/ds3 data/raw_v3.jsonl data/java_train.jsonl data/java_test.jsonl data/ds2 2>&1 | tee -a pipeline4.log || { log "HIBA: build"; exit 1; }

log "4/7 tanitas (2 epoch, 2 GPU); OOM eseten rovidebb MAXLEN-nel ujraprobal"
OK=0
for ML in 1550 1300 1100; do
  log "tanitas MAXLEN=$ML"
  rm -rf runs/v3
  MAXLEN=$ML EPOCHS=2 BS=1 GA=8 ./venv/bin/torchrun --nproc_per_node=2 --master_port=29521 train_lora.py     data/ds3/train.jsonl data/ds3/val.jsonl runs/v3 > runs/v3.log 2>&1 && { OK=1; break; }
  log "tanitas hiba (MAXLEN=$ML)"; grep -m1 -E "OutOfMemory|Error" runs/v3.log | cut -c1-160 | tee -a pipeline4.log
  sleep 20
done
[ $OK = 1 ] || { log "HIBA: tanitas sikertelen"; exit 1; }
log "tanitas kesz"

log "5/7 meres"
CUDA_VISIBLE_DEVICES=0 BATCH=8 $P evaluate.py handtests.jsonl runs/v3_hand.jsonl runs/v3/final > runs/v3_hand.txt 2>&1
CUDA_VISIBLE_DEVICES=0 BATCH=8 $P evaluate.py data/ds3/test_real.jsonl runs/v3_real.jsonl runs/v3/final > runs/v3_real.txt 2>&1 &
CUDA_VISIBLE_DEVICES=1 BATCH=8 $P evaluate.py data/ds3/test_mix.jsonl runs/v3_mix.jsonl runs/v3/final > runs/v3_mix.txt 2>&1 &
wait
for n in hand real mix; do log "v3 $n:"; tail -16 runs/v3_$n.txt | tee -a pipeline4.log; done

log "6/7 egyesites + GGUF"
./deploy_v2.sh runs/v3 > deploy_v3.out 2>&1; tail -4 deploy_v2.log | tee -a pipeline4.log

log "7/7 PIPELINE4 KESZ"

#!/bin/bash
# gyors proba a v3 lanchoz: kis generalas -> adatepites -> 3 tanitolepes. Naplo: probe4.log
cd /opt/uml-ft || exit 1
set -o pipefail
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a probe4.log; }
rm -f data/raw_v3_probe.jsonl
log "java"; ./venv/bin/python gen_java_seq.py data/java_probe.jsonl 60 5 && ./venv/bin/python gen_java_seq.py data/java_probe_test.jsonl 10 77 || exit 1
log "generalas (kicsi)"
CHUNK=48 TP=2 MAXSEC=60 ./venv-vllm/bin/python gen_v3.py sztt/tasks_raw.jsonl data/raw_v3_probe.jsonl 20 11 > genv3_probe.log 2>&1 || { log "HIBA gen"; tail -12 genv3_probe.log | tee -a probe4.log; exit 1; }
log "sorok: $(wc -l < data/raw_v3_probe.jsonl)"
tail -3 genv3_probe.log | cut -c1-200 | tee -a probe4.log
log "build"
./venv/bin/python build_dataset_v3.py data/ds3_probe data/raw_v3_probe.jsonl data/java_probe.jsonl data/java_probe_test.jsonl data/ds2 2>&1 | tee -a probe4.log || { log "HIBA build"; exit 1; }
log "tanitas smoke"
MAXSTEPS=3 MAXLEN=2400 BS=1 GA=8 ./venv/bin/torchrun --nproc_per_node=2 --master_port=29523 train_lora.py data/ds3_probe/train.jsonl data/ds3_probe/val.jsonl runs/smoke3 > runs/smoke3.log 2>&1 \
  || { log "HIBA smoke"; tail -15 runs/smoke3.log | tee -a probe4.log; exit 1; }
log "PROBE KESZ"

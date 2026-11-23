#!/bin/bash
# v2: 5 diagramtipus, tobb magyar adat, ekezetvesztes-szuro, 2 epoch, legjobb checkpoint. Naplo: pipeline3.log
cd /opt/uml-ft || exit 1
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
P=./venv/bin/python
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a pipeline3.log; }

log "1/4 adatgeneralas (vLLM, 2 GPU)"
N=${N:-6000}
TP=2 ./venv-vllm/bin/python gen_data_vllm.py data/raw_w1.jsonl $N 41 > genw1.log 2>&1 || { log "HIBA: generalas"; tail -5 genw1.log | tee -a pipeline3.log; exit 1; }
log "generalas kesz: $(wc -l < data/raw_w1.jsonl) sor"

log "2/4 adat epitese"
$P build_dataset.py data/ds2 data/raw_g0.jsonl data/raw_g1.jsonl data/raw_v0.jsonl data/raw_v1.jsonl data/raw_w1.jsonl 2>&1 | tee -a pipeline3.log

log "3/4 tanitas (2 epoch, 2 GPU)"
MAXLEN=1400 EPOCHS=2 BS=1 GA=8 ./venv/bin/torchrun --nproc_per_node=2 --master_port=29519 train_lora.py \
  data/ds2/train.jsonl data/ds2/val.jsonl runs/v2 > runs/v2.log 2>&1 \
  || { log "HIBA: tanitas"; tail -15 runs/v2.log | tee -a pipeline3.log; exit 1; }
log "tanitas kesz"

log "4/4 meres"
CUDA_VISIBLE_DEVICES=0 BATCH=16 $P evaluate.py handtests.jsonl runs/v2_hand.jsonl runs/v2/final > runs/v2_hand.txt 2>&1 &
CUDA_VISIBLE_DEVICES=1 BATCH=16 $P evaluate.py data/ds2/test.jsonl runs/v2_test.jsonl runs/v2/final > runs/v2_test.txt 2>&1 &
wait
log "v2 kezi teszt:"; tail -14 runs/v2_hand.txt | tee -a pipeline3.log
log "v2 generalt teszt:"; tail -14 runs/v2_test.txt | tee -a pipeline3.log
log "PIPELINE3 KESZ"

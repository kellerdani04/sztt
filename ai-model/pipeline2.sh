#!/bin/bash
# Felugyelet nelkuli lanc a szerveren (tmux-ban fut, a laptoptol fuggetlen):
# generalas vege -> adat epites -> alap-meres -> tanitas-proba -> tanitas -> meres. Naplo: pipeline.log
cd /opt/uml-ft || exit 1
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
P=./venv/bin/python
mkdir -p runs
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a pipeline.log; }

# 2. valtozat: az 1-4. lepes kesz (adat, alap-meres, proba), innen folytatja
log "5/6 tanitas (3 epoch, 2 GPU)"
EPOCHS=3 BS=1 GA=8 ./venv/bin/torchrun --nproc_per_node=2 --master_port=29518 train_lora.py \
  data/ds/train.jsonl data/ds/val.jsonl runs/v1 > runs/v1.log 2>&1 \
  || { log "HIBA: tanitas, lasd runs/v1.log"; tail -15 runs/v1.log | tee -a pipeline.log; exit 1; }
log "tanitas kesz"

log "6/6 meres a finomhangolt modellel"
CUDA_VISIBLE_DEVICES=0 BATCH=16 $P evaluate.py handtests.jsonl runs/v1_hand.jsonl runs/v1/final > runs/v1_hand.txt 2>&1 &
CUDA_VISIBLE_DEVICES=1 BATCH=16 $P evaluate.py data/ds/test.jsonl runs/v1_test.jsonl runs/v1/final > runs/v1_test.txt 2>&1 &
wait
log "FINOMHANGOLT kezi teszt:"; tail -5 runs/v1_hand.txt | tee -a pipeline.log
log "FINOMHANGOLT generalt teszt:"; tail -5 runs/v1_test.txt | tee -a pipeline.log
log "PIPELINE KESZ"

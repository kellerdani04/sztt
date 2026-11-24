#!/bin/bash
# v5: hosszu feladatkiiras-reszletek (osztaly + hasznalati eset) generalasa -> adatkeszlet -> folytato tanitas a v4-bol -> meres -> GGUF.
# Naplo: pipeline6.log. A generalo folyamatok (gen_long.py, MODE=class) mar futnak; ez a szkript megvarja a celmennyiseget.
cd /opt/uml-ft || exit 1
set -o pipefail
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
P=./venv/bin/python
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a pipeline6.log; }
A_MIN=${A_MIN:-1700}
B_MIN=${B_MIN:-1500}

log "1/6 osztaly-reszletek: varakozas a celmennyisegre (a>=$A_MIN, b>=$B_MIN sor)"
while [ -z "$SKIP1" ]; do
  a=$(wc -l < data/raw_long_a.jsonl); b=$(wc -l < data/raw_long_b.jsonl)
  [ "$a" -ge "$A_MIN" ] && [ "$b" -ge "$B_MIN" ] && break
  pgrep -f "^\./venv-vllm/bin/python gen_long.py" > /dev/null || break
  sleep 30
done
# a vLLM motor-gyermekfolyamatai (VLLM::EngineCore) a szulo leallitasa utan arvak maradnak es foglaljak a GPU-t: ezeket is le kell loni
for pp in $(pgrep -f "^\./venv-vllm/bin/python gen_long.py"); do pkill -P "$pp"; done
pkill -f "^\./venv-vllm/bin/python gen_long.py"
for i in $(seq 1 40); do
  used=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits | sort -n | tail -n 1)
  [ "$used" -lt 3000 ] && break
  sleep 5
done
sleep 5
log "osztaly-reszletek kesz: a=$(wc -l < data/raw_long_a.jsonl) b=$(wc -l < data/raw_long_b.jsonl)"

log "2/6 hasznalati eset reszletek generalasa"
rm -f data/raw_ucl_a.jsonl data/raw_ucl_b.jsonl
for g in 0 1; do
  n=a; [ $g = 1 ] && n=b
  CUDA_VISIBLE_DEVICES=$g TP=1 QUANT=fp8 MNS=48 MEMUTIL=0.88 BATCH=32 MAXSEC=1300 MODE=usecase ./venv-vllm/bin/python gen_long_uc.py data/raw_ucl_$n.jsonl 600 $((40+g)) > genuc_$n.log 2>&1 &
done
wait
ps -eo pid,ppid,cmd | awk '$2==1 && /VLLM::EngineCore/ {print $1}' | xargs -r kill   # arva vLLM motorok (a sajat generaloink szuloje mar nincs)
for i in $(seq 1 40); do
  used=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits | sort -n | tail -n 1)
  [ "$used" -lt 3000 ] && break
  sleep 5
done
log "hasznalati eset reszletek kesz: a=$(wc -l < data/raw_ucl_a.jsonl) b=$(wc -l < data/raw_ucl_b.jsonl)"

log "3/6 adatkeszlet"
$P build_dataset_v5.py data/ds5 data/raw_long_a.jsonl data/raw_long_b.jsonl data/ds4 data/raw_ucl_a.jsonl data/raw_ucl_b.jsonl 2>&1 | tee -a pipeline6.log || { log "HIBA: build"; exit 1; }

log "4/6 tanitas (a v4 adapterbol folytatva, 1.5 epoch, 2 GPU)"
OK=0
for ML in 1550 1300 1100; do
  log "tanitas MAXLEN=$ML"
  rm -rf runs/v5
  INIT_ADAPTER=runs/v4/final LR=1e-4 MAXLEN=$ML EPOCHS=1.5 BS=1 GA=8 ./venv/bin/torchrun --nproc_per_node=2 --master_port=29533 train_lora.py data/ds5/train.jsonl data/ds5/val.jsonl runs/v5 > runs/v5.log 2>&1 && { OK=1; break; }
  log "tanitas hiba (MAXLEN=$ML)"; grep -m1 -E "OutOfMemory|Error" runs/v5.log | cut -c1-160 | tee -a pipeline6.log
  sleep 20
done
[ $OK = 1 ] || { log "HIBA: tanitas sikertelen"; exit 1; }
log "tanitas kesz"

log "5/6 meres (regresszio a v4 tesztjein)"
CUDA_VISIBLE_DEVICES=0 BATCH=8 $P evaluate.py handtests.jsonl runs/v5_hand.jsonl runs/v5/final > runs/v5_hand.txt 2>&1 &
CUDA_VISIBLE_DEVICES=1 BATCH=8 $P evaluate.py data/ds5/test_mix.jsonl runs/v5_mix.jsonl runs/v5/final > runs/v5_mix.txt 2>&1 &
wait
for n in hand mix; do log "v5 $n:"; tail -n 16 runs/v5_$n.txt | tee -a pipeline6.log; done

log "6/6 egyesites + GGUF"
./deploy_v2.sh runs/v5 > deploy_v5.out 2>&1; tail -n 4 deploy_v2.log | tee -a pipeline6.log
log "PIPELINE6 KESZ"

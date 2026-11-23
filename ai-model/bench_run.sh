#!/bin/bash
# Szetvalaszto meres hajnali 1 utan, a v3 lanc befejezese utan (hogy ne zavarja). Eredmeny: bench/result.txt
cd /opt/uml-ft || exit 1
mkdir -p bench
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1
V=./venv-vllm/bin/python
R=bench/result.txt
log() { echo "[$(date +%F\ %H:%M:%S)] $*" | tee -a $R; }
TARGET=$(date -d "tomorrow 01:00" +%s)
DEADLINE=$(date -d "tomorrow 07:00" +%s)
log "varakozas: legkorabban $(date -d @$TARGET +%H:%M), es a v3 lanc vegeig (legkesobb $(date -d @$DEADLINE +%H:%M))"
while true; do
  now=$(date +%s)
  done_=0
  grep -qE "PIPELINE4 KESZ|HIBA" pipeline4.log 2>/dev/null && done_=1
  if [ $now -ge $TARGET ] && [ $done_ = 1 ]; then break; fi
  if [ $now -ge $DEADLINE ]; then log "A lanc 07:00-ig sem fejezodott be, a meres elmarad (a kartyak foglaltak)."; exit 0; fi
  sleep 60
done
log "indul a meres"
nvidia-smi --query-gpu=index,memory.used --format=csv,noheader | tee -a $R
run() {  # nev, GPU-k, parancs argumentumok
  name=$1; gpus=$2; shift 2
  log "== $name"
  nvidia-smi dmon -s um -d 2 > bench/dmon_$name.txt 2>&1 &
  DM=$!
  CUDA_VISIBLE_DEVICES=$gpus "$@" 2>&1 | grep -E "^BENCH|Error|error" | tee -a $R
  kill $DM 2>/dev/null
  awk 'NR>2 && $2>50 {sm+=$2; mem+=$3; n++} END {if(n) printf "  dmon atlag (aktiv mintak): sm=%.0f%% memoria-savszelesseg=%.0f%% (%d minta)\n", sm/n, mem/n, n}' bench/dmon_$name.txt | tee -a $R
}
M4=Qwen/Qwen3.5-4B
M9=Qwen/Qwen3.5-9B
run e1_tp1_graph_gpu0  0   $V bench_tp.py $M4 1 0
run e2_tp1_eager_gpu0  0   $V bench_tp.py $M4 1 1
run e3_tp2_graph       0,1 $V bench_tp.py $M4 2 0
log "== e4: ket fuggetlen TP=1 folyamat egyszerre (GPU0 + GPU1)"
CUDA_VISIBLE_DEVICES=0 $V bench_tp.py $M4 1 0 2>&1 | grep -E "^BENCH" | sed "s/^/GPU0 /" | tee -a $R &
CUDA_VISIBLE_DEVICES=1 $V bench_tp.py $M4 1 0 2>&1 | grep -E "^BENCH" | sed "s/^/GPU1 /" | tee -a $R &
wait
run e5_9b_tp2_graph    0,1 $V bench_tp.py $M9 2 0
log "KESZ"

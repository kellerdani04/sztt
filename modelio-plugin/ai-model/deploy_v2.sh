#!/bin/bash
# LoRA -> egyesites -> GGUF (bf16) -> Q4_K_M -> gondolkodas-mentes sablon beegetese. Naplo: deploy_v2.log
cd /opt/uml-ft || exit 1
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1
R=${1:-runs/v2}
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a deploy_v2.log; }
log "egyesites"; CUDA_VISIBLE_DEVICES=0 ./venv/bin/python merge.py $R 2>&1 | tail -1 | tee -a deploy_v2.log
log "GGUF"; (cd llamacpp && ../venv-conv/bin/python convert_hf_to_gguf.py ../$R/merged --outfile ../$R/uml-bf16.gguf --outtype bf16 2>&1 | tail -2) | tee -a deploy_v2.log
log "kvantalas"; ./llamacpp/build/bin/llama-quantize $R/uml-bf16.gguf $R/uml-q4km.gguf Q4_K_M 2>&1 | tail -1 | tee -a deploy_v2.log
log "sablon"; ./venv-conv/bin/python llamacpp/gguf-py/gguf/scripts/gguf_new_metadata.py $R/uml-q4km.gguf $R/uml-q4km-nothink.gguf --chat-template-file runs/nothink.jinja --force 2>&1 | tail -1 | cut -c1-120 | tee -a deploy_v2.log
ls -la $R/*.gguf | tee -a deploy_v2.log
sha256sum $R/uml-q4km-nothink.gguf | tee -a deploy_v2.log
log "DEPLOY KESZ"

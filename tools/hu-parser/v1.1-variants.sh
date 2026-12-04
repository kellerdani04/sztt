#!/bin/bash
# extra parser-valtozatok: csak akkor indul a kovetkezo, ha >= 6 GB memoria szabad (nincs swap)
cd /opt/hu-parser/data-new/run
B="transition_system=projective;transition_oracle=dynamic;structured_interval=8;single_root=1;embedding_upostag=20;embedding_feats=20;embedding_xpostag=0;embedding_form=50;embedding_lemma=0;embedding_deprel=20;iterations=8;hidden_layer=200;batch_size=10;learning_rate=0.02;learning_rate_final=0.001;l2=0.5;early_stopping=1"
declare -A V
V[pH300]="${B/hidden_layer=200/hidden_layer=300}"
V[pEmb]="$(echo "$B" | sed 's/embedding_upostag=20/embedding_upostag=30/;s/embedding_feats=20/embedding_feats=40/;s/embedding_form=50/embedding_form=100/')"
V[pSwap]="${B/transition_system=projective/transition_system=swap}"
for n in pH300 pEmb pSwap; do
  until [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -ge 6000 ]; do sleep 120; done
  echo "$(date) indul $n: ${V[$n]}"
  nice -n 15 ../../udpipe --train --tokenizer=none --tagger=none --parser="${V[$n]}" --heldout=../../ud/hu_szeged-ud-dev.conllu $n.udpipe tp2.conllu > $n.log 2>&1 &
  sleep 900
done
wait; touch variants.flag

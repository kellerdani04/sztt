#!/bin/bash
# 1.2.1 ujratanitas: tagger A (+ELTE), tagger B (ELTE nelkul), parser (+Szeged teljes)
cd /opt/hu-parser/data-new
mkdir -p run && cd run
cat ../../train-all.conllu ../szeged-final.conllu > tp.conllu
cat tp.conllu ../elte-final.conllu > tA.conllu
DEV=../../ud/hu_szeged-ud-dev.conllu
U=../../udpipe
T="models=2;templates_1=tagger;guesser_suffix_rules_1=8;guesser_prefixes_max_1=0;guesser_prefix_min_count_1=10;guesser_enrich_dictionary_1=6;use_lemma_1=0;provide_lemma_1=0;use_xpostag_1=1;provide_xpostag_1=1;use_feats_1=1;provide_feats_1=1;iterations_1=12;early_stopping_1=1;templates_2=lemmatizer;guesser_suffix_rules_2=6;guesser_prefixes_max_2=4;guesser_prefix_min_count_2=10;guesser_enrich_dictionary_2=4;use_lemma_2=1;provide_lemma_2=1;use_xpostag_2=0;provide_xpostag_2=0;use_feats_2=0;provide_feats_2=0;iterations_2=12;early_stopping_2=1"
P="transition_system=projective;transition_oracle=dynamic;structured_interval=8;single_root=1;embedding_upostag=20;embedding_feats=20;embedding_xpostag=0;embedding_form=50;embedding_lemma=0;embedding_deprel=20;iterations=8;hidden_layer=200;batch_size=10;learning_rate=0.02;learning_rate_final=0.001;l2=0.5;early_stopping=1"
nice -n 15 $U --train --tokenizer=none --parser=none --tagger="$T" --heldout=$DEV tagA.udpipe tA.conllu > tagA.log 2>&1 &
nice -n 15 $U --train --tokenizer=none --parser=none --tagger="$T" --heldout=$DEV tagB.udpipe tp.conllu > tagB.log 2>&1 &
nice -n 15 $U --train --tokenizer=none --tagger=none --parser="$P" --heldout=$DEV parse.udpipe tp.conllu > parse.log 2>&1 &
wait
echo KESZ > done.flag

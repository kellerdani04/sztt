#!/bin/sh
# A magyar mondatelemzo modell (nlp/models/hungarian-uml-1.1.udpipe) tanitasa. Szerveren futott (24 mag), kb. 16 ora (1.0); az 1.1 taggere kb. 7 ora.
# Az alabbi parancsok az 1.0-s modell tanitasat rogzitik (tortenelmi). Az 1.1-es modell (csak ujratanitott
# tagger+lemmatizalo, a tokenizalo es az elemzo azonos) a v1.1-*.sh/py szkriptekkel keszult, lasd README-v1.1.txt.
# Elofeltetelek a munkamappaban: udpipe (1.2.0), ud/hu_szeged-ud-{train,dev,test}.conllu (UD r2.15),
# silver-train.conllu es silver-test.conllu (annotate.py kimenete; HuSpaCy hu_core_news_lg 3.8.1).
set -e
# tanitoadat: ezust mondatok + a kezzel annotalt UD tanitoresz haromszor
cat silver-train.conllu ud/hu_szeged-ud-train.conllu ud/hu_szeged-ud-train.conllu ud/hu_szeged-ud-train.conllu > train-all.conllu
H=--heldout=ud/hu_szeged-ud-dev.conllu
# a harom komponens parhuzamosan
nohup ./udpipe --train --tokenizer='epochs=12' --tagger=none --parser=none $H tok.udpipe train-all.conllu > tok.log 2>&1 &
nohup ./udpipe --train --tokenizer=none --parser=none --tagger='models=2;iterations=12' $H tag.udpipe train-all.conllu > tag.log 2>&1 &
nohup ./udpipe --train --tokenizer=none --tagger=none \
  --parser='iterations=8;embedding_form=50;hidden_layer=200;transition_system=projective;transition_oracle=dynamic' $H parse.udpipe train-all.conllu > parse.log 2>&1 &
wait
# osszefuzes egy modellbe (a from_model ertekenel a file: elotag kell)
head -200 ud/hu_szeged-ud-dev.conllu > tiny.conllu
./udpipe --train --tokenizer=from_model=file:tok.udpipe --tagger=from_model=file:tag.udpipe --parser=from_model=file:parse.udpipe hungarian-uml-1.0.udpipe tiny.conllu
# meres
./udpipe --accuracy --tokenize --tag --parse hungarian-uml-1.0.udpipe ud/hu_szeged-ud-test.conllu
./udpipe --accuracy --tag --parse hungarian-uml-1.0.udpipe silver-test.conllu

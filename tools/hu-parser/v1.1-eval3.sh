#!/bin/bash
# varja a valtozatokat es az osszes tanitast, majd osszerak es kiertekel (4 parhuzamosan)
cd /opt/hu-parser/data-new/run
until ! pgrep -f "udpipe --train" >/dev/null; do sleep 300; done
U=../../udpipe; H=../..
J=""
for t in tagA tagB; do for p in parse pH300 pEmb pSwap old; do
  [ $p = old ] && PM=$H/parse.udpipe || PM=$p.udpipe
  [ -s $PM ] || continue
  nice -n 15 $U --train --tokenizer=from_model=file:$H/tok.udpipe --tagger=from_model=file:$t.udpipe --parser=from_model=file:$PM c-$t-$p.udpipe $H/tiny.conllu > c-$t-$p.build.log 2>&1 && J="$J c-$t-$p.udpipe"
done; done
ev(){ m=$1; n=$(basename $m .udpipe); H=../..; U=../../udpipe
  { echo "### $n UD-teszt nyers"; nice $U --accuracy --tokenize --tag --parse $m $H/ud/hu_szeged-ud-test.conllu;
    echo "### $n UD-teszt gold tokenek"; nice $U --accuracy --tag --parse $m $H/ud/hu_szeged-ud-test.conllu;
    echo "### $n ezust-teszt"; nice $U --accuracy --tag --parse $m $H/silver-test.conllu; } > eval-$n.txt 2>&1; }
export -f ev
echo $H/hu-uml.udpipe $J | tr " " "\n" | grep . | xargs -P4 -I{} bash -c 'ev {}'
echo KESZ > eval.flag

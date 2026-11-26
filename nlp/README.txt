UML Studio - mondatelemzo (offline)

Program: UDPipe 1.2.0 (Straka, Strakova; UFAL, Karoly Egyetem, Praga)
  https://github.com/ufal/udpipe  -  licenc: Mozilla Public License 2.0 (LICENSE-udpipe.txt)

Nyelvi modellek:
  models/hungarian-uml-1.0.udpipe  (magyar; sajat tanitasu UDPipe 1 modell)
    Tanitoadat: a UD Hungarian-Szeged r2.15 treebank tanito resze (CC BY-NC-SA 4.0,
    https://github.com/UniversalDependencies/UD_Hungarian-Szeged) es kb. 86 000 mondat
    "ezust" annotacio: magyar Wikipedia-bekezdesek (CC BY-SA 4.0) es szoftver-kovetelmenyleirasok,
    a HuSpaCy hu_core_news_lg 3.8.1 modellel (CC BY-SA 4.0, https://github.com/huspacy/huspacy) elemezve.
    Pontossag a UD Szeged teszten (nyers szovegbol): szofaj 95,6%, szoto 93,4%, LAS 72,0%
    (az elozo UD 2.5 modell: 90,6% / 88,5% / 59,0%).
    licenc: CC BY-NC-SA 4.0 (a UD Szeged tanitoadat miatt) - csak nem kereskedelmi celra.
  models/english-ewt-ud-2.5-191206.udpipe  (angol, English Web Treebank alapjan)
    Universal Dependencies 2.5 Models for UDPipe (2019-12-06), http://hdl.handle.net/11234/1-3131
    licenc: CC BY-NC-SA 4.0 - csak nem kereskedelmi celra hasznalhato.

A program a modellt a szoveg szofajainak, szotoveinek es mondatreszeinek
meghatarozasara hasznalja (Abbott-fele szovegelemzes: fonev -> osztaly,
melleknev -> attributum, ige -> muvelet). Internetkapcsolat nem kell.

UML Studio - mondatelemzo (offline)

Program: UDPipe 1.2.0 (Straka, Strakova; UFAL, Karoly Egyetem, Praga)
  https://github.com/ufal/udpipe  -  licenc: Mozilla Public License 2.0 (LICENSE-udpipe.txt)

Nyelvi modellek:
  models/hungarian-uml-1.1.udpipe  (magyar; sajat tanitasu UDPipe 1 modell, 95 MB)
    A 1.1-es valtozatban csak a tagger+lemmatizalo lett ujratanitva; a tokenizalo es a fuggosegi
    elemzo azonos az 1.0-val.
    Tanitoadat (tagger): az 1.0 adatai (UD Hungarian-Szeged r2.15 tanito resze haromszorozva,
    https://github.com/UniversalDependencies/UD_Hungarian-Szeged, CC BY-NC-SA 4.0, es kb. 86 000 mondat
    "ezust" annotacio: magyar Wikipedia-bekezdesek (CC BY-SA 4.0) es szoftver-kovetelmenyleirasok,
    a HuSpaCy hu_core_news_lg 3.8.1 modellel (CC BY-SA 4.0, https://github.com/huspacy/huspacy) elemezve)
    PLUSZ 50 032 mondat (kb. 735 000 token) a teljes Szeged Treebank UD-atiratabol
    (Szeged Treebank: Csendes et al., Szegedi Tudomanyegyetem; UD-atirat: huspacy-resources,
    https://github.com/huspacy/huspacy-resources), a regi UD v1 cimkekbol a UD v2 Hungarian-Szeged
    cimkekeszletere alakitva. Egy mondat sem esik egybe a UD teszt- vagy fejlesztoi adataival.
    Pontossag a UD Szeged teszten (nyers szovegbol), 1.0 -> 1.1: szofaj 95,6% -> 96,4%,
    szoto 93,4% -> 94,7%, morfologia 89,3% -> 91,5%, LAS 72,0% -> 73,2%.
    Hosszu magyar kovetelmenyszovegeknel a program mostantol tobb helyes nevet ad.
    Ara: a modell betoltese gyenge laptopon kb. 13 s (az 1.0-nal kb. 8 s).
    licenc: CC BY-NC-SA 4.0 (a UD Szeged tanitoadat miatt) - csak nem kereskedelmi, oktatasi/kutatasi
    celra. A teljes Szeged Treebankra a Szegedi Tudomanyegyetem sajat felhasznalasi felteteletei is
    vonatkoznak (kutatasi es oktatasi celra terjeszti).
    Reszletek: tools/hu-parser/README-v1.1.txt
  models/english-ewt-ud-2.5-191206.udpipe  (angol, English Web Treebank alapjan)
    Universal Dependencies 2.5 Models for UDPipe (2019-12-06), http://hdl.handle.net/11234/1-3131
    licenc: CC BY-NC-SA 4.0 - csak nem kereskedelmi celra hasznalhato.

A program a modellt a szoveg szofajainak, szotoveinek es mondatreszeinek
meghatarozasara hasznalja (Abbott-fele szovegelemzes: fonev -> osztaly,
melleknev -> attributum, ige -> muvelet). Internetkapcsolat nem kell.

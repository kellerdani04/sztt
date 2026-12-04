Magyar mondatelemzo modell, 1.1-es valtozat (nlp/models/hungarian-uml-1.1.udpipe, 95 MB)

Mi valtozott az 1.0-hoz kepest
  Csak a tagger+lemmatizalo lett ujratanitva. A tokenizalo es a fuggosegi elemzo azonos az 1.0-val.
  (Az 1.0 modell 67 MB volt.)

Tagger tanitoadata
  Az 1.0 adatai: UD Hungarian-Szeged r2.15 tanito resz haromszorozva + kb. 86 000 HuSpaCy-val
  annotalt "ezust" mondat,
  PLUSZ 50 032 mondat (kb. 735 000 token) a teljes Szeged Treebank UD-atiratabol
  (huspacy-resources tarolo), a regi UD v1 cimkekrol a UD v2 Hungarian-Szeged cimkekeszletere alakitva.
  Az at nem alakithato dep/remnant kapcsolatot tartalmazo 22 520 mondat el lett hagyva.
  Egy mondat sem esik egybe a UD teszt- vagy fejlesztoi adataival.

Szkriptek (tools/hu-parser/)
  v1.1-map.py, v1.1-map2.py, v1.1-map3.py   cimke-atalakitas UD v1 -> UD v2 Hungarian-Szeged
  v1.1-prep.py                              adat-elokeszites
  v1.1-train2.sh                            tanitas
  v1.1-variants.sh                          elemzo-valtozatok kiprobalasa
  v1.1-eval3.sh                             kiertekeles
  Tanitas: 24 magos szerveren a tagger kb. 7 ora (a UDPipe 1 egyszalu).

Pontossag, UD Szeged teszt nyers szovegbol, 1.0 -> 1.1
  szofaj (UPOS)    95,6% -> 96,4%
  szoto            93,4% -> 94,7%
  morfologia       89,3% -> 91,5%
  LAS              72,0% -> 73,2%
  Gold tokenizalassal: UPOS 95,7 -> 96,5; LAS 72,3 -> 73,5.
  Ezust teszt (szoftver-kovetelmenyszovegek, HuSpaCy-annotacio): UPOS 99,0 -> 98,9; LAS 86,6 -> 86,5
  (gyakorlatilag valtozatlan).
  Hosszu magyar kovetelmenyszovegeknel a program tobb helyes nevet ad
  (pl. "SzektorKezeles" a "SzektoroKezeles" helyett, "Jelentkezes" az "AzJelentkezes" helyett).

Kiprobalt es elvetett otletek
  - Az elemzo ujratanitasa a teljes Szeged-adattal: a LAS ~68,6%-ra esett, mert az atalakitott
    annotacio elter a UD v2-tol.
  - Harom elemzo-valtozat: nagyobb rejtett reteg, nagyobb beagyazas, swap rendszer.
  - Az ELTE DH korpusz (CC BY-SA 4.0) hozzaadasa a taggerhez: a szakmai szovegen kicsit rosszabb lett.

Ara
  A modell betoltese gyenge laptopon kb. 13 s az 1.0-s kb. 8 s helyett (a program a modellt a leiro
  ablak megnyitasakor elore betolti). A telepito kb. 28 MB-tal nagyobb.

Licenc
  CC BY-NC-SA 4.0 (a UD Szeged tanitoadat miatt): a modell csak nem kereskedelmi, oktatasi/kutatasi
  celra hasznalhato. A teljes Szeged Treebankra a Szegedi Tudomanyegyetem sajat felhasznalasi
  feltetelei is vonatkoznak (kutatasi/oktatasi celra terjeszti).
  Forras: Szeged Treebank (Csendes et al., Szegedi Tudomanyegyetem); UD-atirat a huspacy-resources
  tarolobol (github.com/huspacy/huspacy-resources).

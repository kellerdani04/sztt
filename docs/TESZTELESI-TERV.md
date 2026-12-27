# UML Studio – Tesztelési terv és ellenőrzőlista

Verzió: 1.7.3 · Állapot: **kézi tesztelés folyamatban** (az automatikus ellenőrzések lefutottak, a kézi lista a végső átadás előtti saját tesztelésre szolgál)

## 1. Tesztelési stratégia

| Szint | Mit fed le | Hogyan |
|---|---|---|
| **Önteszt** (`--selftest`) | indulás, minta projekt, mentés/megnyitás, PDF/SVG-export, JS-hibák | a valódi alkalmazásban, parancssorból, minden platformon és csomagfajtán |
| **Szintetikus esemény-tesztek** | szerkesztő: létrehozás, összekötés, húzás, átméretezés, igazítás, másolás, törlés, visszavonás, tiltott kapcsolások | a fejlesztés során, a megjelenítő felületen (`PointerEvent`-ekkel) |
| **Elemző-teszt** | a szöveges formátum (DSL) | a 30 kézi tesztleírás aranystandard kimenete: mind hibamentesen feldolgozható, él- és elemszám egyezik |
| **Csomagteszt** | telepítés, eltávolítás, indulás a kész csomagból | Windows 11: csendes telepítés/eltávolítás; Debian 13: deb telepítés, AppImage – Xvfb alatt |
| **Kézi teszt** | használhatóság, megjelenés, valós munkafolyamatok | az alábbi ellenőrzőlista (4. fejezet) |

## 2. Eddig elvégzett automatikus ellenőrzések (eredmények)

| # | Ellenőrzés | Környezet | Eredmény |
|---|---|---|---|
| A1 | Indulás, JS-hibák hiánya | fejlesztői futtatás, telepített, hordozható (Windows 11); deb, AppImage (Debian 13, Xvfb) | ✔ |
| A2 | Minta projekt: 5 diagram betöltése | ugyanott | ✔ |
| A3 | Mentés/megnyitás körút (fájlrendszer, JSON) | ugyanott | ✔ |
| A4 | PDF- és SVG-export mind az 5 diagramra | ugyanott | ✔ (PDF-ek 80–115 kB) |
| A5 | AI-generálás a helyi modellel (használati eset leírás → 10 elem, 7 kapcsolat, 30 mp) | Windows 11, processzor | ✔ |
| A6 | Windows telepítő: csendes telepítés, regisztráció (Programok), parancsikon, eltávolítás utáni tisztaság | Windows 11 | ✔ |
| A7 | deb: `apt install ./…deb` és önteszt (a csomag első buildjén); a végleges deb metaadatai (`uml-studio` parancs, MIME, desktop-fájl) ellenőrizve, de a végleges debet nem telepítettem újra | Debian 13 | ✔ / részben |
| A8 | AppImage önteszt (a végleges buildből, kicsomagolva, `--no-sandbox`, mert root alatt futott) | Debian 13, Xvfb | ✔ |
| E1 | Szekvencia: életvonal, üzenet, válasz létrehozása; üzenet függőleges húzása | böngészőpanel | ✔ |
| E2 | Állapotgép: elemek, 3 átmenet, önátmenet; kezdőpontba vezető átmenet elutasítva | böngészőpanel | ✔ |
| E3 | Átméretezés (sarokpont), igazítás, duplikálás, törlés, visszavonás | böngészőpanel | ✔ |
| E4 | Osztály: 5 kapcsolatfajta + enum-öröklés elutasítása; 4 párhuzamos él szétosztása | böngészőpanel | ✔ |
| E5 | Aktivitás: 7 elemfajta létrehozása (sáv, jegyzet, döntés…) | böngészőpanel | ✔ |
| D1 | 30/30 aranystandard leírás feldolgozása és megjelenítése | böngészőpanel | ✔ |
| U1 | `npm test`: az AI-szöveg feldolgozása (darabolás, tisztítás, ismétlődés, csonka kimenet, összefűzés, technikai osztályok/műveletek/használati esetek szűrése, elgépelt nevek egyesítése), a JSON → osztálydiagram eljárás (köztük PDF-ből másolt, oldaltörésekkel megszakított JSON), és a generálási lánc kamu modellel (darabolás, típusátvétel, megszakítás, részeredmény, JSON-gyorsút), az akadálykerülő útvonalak (ütközésvizsgálat, derékszögű A*, egyenes kerülőút, zárt cél, 100 él teljesítménye; a teljes útvonalazás: derékszögű kerülő egyenes stílusban is, lépcső nélkül a nyílhegy előtt, két párhuzamos él fedés és keresztezés nélkül, kézi töréspontos él, 60 osztály / 100 él) és a mondatelemzés szabályai rögzített UDPipe-kimeneten (magyar osztály, angol osztály, magyar használati eset, magyar könyvtár: ige utáni igekötő és külön alanyú második tagmondat, kikapcsolt jelöltek, kiemelés, névképzés, AI-kimenet szűrése) ; az adatvesztés elleni védelem (megszakadt mentésnél ép eredeti fájl, zárolt fájl, hibás projektfájl) és az attribútumok alapértelmezett típusa – 64 egységteszt | Node 24 | ✔ |
| S2 | Önteszt: akadálykerülés (egyenes és derékszögű), mondatelemzés a párbeszédablakon át (magyar osztály 4,6 s hidegindítással, a modell betöltésével együtt; angol használati eset 1,2 s; valódi UDPipe, tartós folyamat) | Windows 11 | ✔ |
| M4 | Saját magyar elemzőmodell pontossága a UD Szeged teszten és ezüst teszten (régi modellel és a HuSpaCy tanítóval összevetve); a tartós UDPipe-folyamat kimenete azonos az egyszeri futtatáséval. Mondatelemzés a 3 hosszú feladatkiíráson és a 12 kézi tesztpéldán, régi és új modellel (eredmények: fejlesztői dokumentáció 8. fejezet); AI + mondatelemzés egyesítésének offline mérése a tárolt AI-kimeneteken | Windows 11 | ✔ |
| M1 | **Hosszú feladatkiírások mérése** (`tools/spec-eval.js`, 3 szöveg × osztály/használati eset × v4/v5/JSON-gyorsút; elvárt entitások és kapcsolatok szerint) – eredmények: `modelio-plugin/ai-model/README.md` (v5) | szerver (CPU, llama.cpp) | ✔ |
| M2 | JSON-gyorsút a 3 szövegen: az entitások, mezők és kapcsolatok 100%-ban megvannak, a diagram azonnal kész | Windows 11 (valódi alkalmazás) és böngészőpanel | ✔ |
| U2 | `npm test` (1.6.0): modell-ellenőrzés minden diagramtípusra (`tests/validate.test.js`: interfész-szabályok, öröklési kör, absztrakt művelet, meg nem valósított interfészművelet, `include`-kör, elérhetetlen állapot összetett állapottal, súly, zsákutca, pin a gazdával, válasz hívás nélkül, `ref` hivatkozás, tagmódosítók, átívelés) és XMI (`tests/xmi.test.js`: XML-olvasó, export szerkezete Modelio-fejléccel, oda-vissza út elrendezéssel, elrendezés nélküli import tartalmazással, kézzel írt Modelio-szerű bemenet, hibás bemenet) – összesen 106 egységteszt | Node 24 | ✔ |
| S3 | Önteszt `H1–H7` (1.6.0): XMI-export és -import a menün át, Ellenőrzés panel (kattintásra kijelöl, elrejthető), statikus/absztrakt tag, interfész-szabályok, átívelés be/ki, alállapotgép új hivatkozott diagrammal, szereplő szerepe, új palettaelemek – a teljes önteszt 110 lépése hibátlan | Windows 11 (fejlesztői futtatás) | ✔ |
| U3 | `npm test` (1.7.0): `tests/feedback.test.js` – a tanári visszajelzés pontjai és az igazi Modelio 5.4.1 által írt XMI importja | Node 24 | ✔ |
| S4 | Önteszt `I1–I10` (1.7.0): paraméterek, automatikus válasz, `seq`, `create`, dobozméretezés, önhívás, átmenet mezői, régiók, őrfeltétel, pinek | Debian 13 (Xvfb) | ✔ |
| S5 | `npm test` és önteszt `G4b` (1.7.1): az elemek fölé húzott derékszögű szakasz nem megy át az elemeken | Debian 13 (Xvfb) | ✔ |
| S6 | Önteszt `I11` (1.7.2): az elemlistában minden név teljesen látszik mind az 5 diagramtípusnál, alapméretben, szélesre és keskenyre húzva | Debian 13 (Xvfb) | ✔ |
| S7 | `npm test` és önteszt `K1–K5` (1.7.3): nyílvég áthúzása pinre és tiltott helyre, elcsúsztatása a kereten, kézi szakasz és sarokpont, elem követése, újrarendezés pinekkel, akció törlése a pinjeivel, felirat elhúzása | Debian 13 (Xvfb) | ✔ |
| S8 | Önteszt `B14` (1.7.3): `H` után a vászon húzható, az elemek nem mozdulnak; `A` visszavált kijelölésre; szövegmezőben mindkettő sima betű | Debian 13 (Xvfb) | ✔ |
| X2 | Oda-vissza csere az igazi Modelio 5.4.1-gyel (UML Studio → XMI → Modelio → XMI → UML Studio), mind az 5 diagramtípus | Debian 13 | ✔ |
| X1 | Modelio-mintafájlok importja (aktivitás pinekkel és sávokkal, állapotgép összetett állapotokkal, osztálydiagram, interakció fragmensekkel); visszaexportálás és újraimport | Node 24 + böngészőpanel (vizuális ellenőrzés) | ✔ |
| M3 | Valódi alkalmazás, valódi helyi modell, hosszú szöveg JSON nélkül: osztálydiagram (v4, 6 rész, 379 mp, 19 osztály, 29 kapcsolat), használati eset (v5-re váltással, 7 rész, 420 mp, 4 szereplő, 20 használati eset) | Windows 11, processzor | ✔ (a tartalom zajos: lásd a felhasználói dokumentáció 11.0 fejezetét) |

**Nem volt automatizálva / nem ellenőriztem:** a telepítővarázsló lapjainak vizuális megjelenése; a Linux grafikus környezetben (valódi asztal) történő használat, fájltársítás működése; hibás/sérült fájlok minden esete; nagy (100+ elemes) diagramok teljesítménye; felhős AI-szolgáltatók (Anthropic/OpenAI-kompatibilis) éles hívása; több monitor/HiDPI. Ezek a kézi listában szerepelnek.

## 3. Elfogadási kritériumok (végleges átadáshoz)
* Mind az 5 diagramtípus: elem létrehozása, összekötése, szerkesztése, mentése, visszatöltése hibátlan.
* Egyetlen tesztlépésnél sem keletkezik kezeletlen hiba/összeomlás; a hibás műveletet érthető üzenet kíséri.
* Mentés → bezárás → megnyitás után a diagram pixelre ugyanaz.
* Az exportált PNG/SVG/PDF kinézete megegyezik a vászonnal.
* A Windows és a Linux csomag a „tiszta” gépen telepíthető és indítható.

## 4. Kézi ellenőrzőlista

Jelölés: `[ ]` nincs tesztelve · `[x]` megfelelt · `[!]` hiba (jegyezd fel a 6. fejezetben).

### 4.1 Telepítés és indulás
- [ ] **T-01** Windows telepítő: lapok végigmennek (Next → Install → Finish), parancsikonok létrejönnek, a program elindul.
- [ ] **T-02** Telepítés más mappába (a telepítő megkérdezi), majd indítás.
- [ ] **T-03** Eltávolítás (Alkalmazások): a program és a parancsikonok eltűnnek, a `.umlproj` fájlok megmaradnak.
- [ ] **T-04** Hordozható exe: indul telepítés nélkül, másik mappából/pendrive-ról is.
- [ ] **T-05** `.umlproj` fájlra dupla kattintás megnyitja a programot a fájllal (telepített változat).
- [ ] **T-06** Linux: `sudo apt install ./…deb`, a menüben megjelenik, `uml-studio` parancs indít.
- [ ] **T-07** Linux: AppImage `chmod +x` után indul (Ubuntu 22.04/24.04-en is, ha van).
- [ ] **T-08** Az első indításkor üres projekt jelenik meg (nem egy korábbi minta); az ablak címsora helyes.

### 4.2 Felület és általános szerkesztés (próbáld minden diagramtípuson)
- [ ] **G-01** Elem létrehozása a palettáról; a név rögtön beírható (Enter rögzít, Esc elvet).
- [ ] **G-02** Shift+lerakás: több elem egymás után; Esc megszakítja az eszközt.
- [ ] **G-03** Kijelölés kattintással, Shift+kattintással, gumikerettel, `Ctrl+A`.
- [ ] **G-04** Mozgatás egérrel és nyilakkal (10 px / Shift: 1 px); rácshoz igazodás be/ki.
- [ ] **G-05** Átméretezés mind a 8 fogópontról; tartalom alá nem zsugorodik.
- [ ] **G-06** Átnevezés: dupla kattintás, `F2`.
- [ ] **G-07** Másolás/kivágás/beillesztés/duplikálás (`Ctrl+C/X/V/D`), a kapcsolatok a másolt elemek között megmaradnak.
- [ ] **G-08** Törlés (`Del`): az elemhez tartozó kapcsolatok is törlődnek.
- [ ] **G-09** Visszavonás/Újra: 10+ lépésen át, törlés, mozgatás, átnevezés, kapcsolatfelvétel visszavonása.
- [ ] **G-10** Igazítás és egyenletes elosztás több kijelölt elemen.
- [ ] **G-11** Nagyítás (`Ctrl`+görgő, +/−), illesztés (`Ctrl+0`), mozgatás (görgő, középső gomb, Szóköz+húzás), kéz mód (`H`) és vissza kijelölésbe (`A`); szövegmezőben a két betű sima betű marad.
- [ ] **G-12** Tulajdonságpanel: minden mező hatása azonnal látszik; kijelölés nélkül a diagram tulajdonságai jelennek meg.
- [ ] **G-13** Modellfa: kattintás elemre kijelöli; diagramváltás; ki-be csukás.
- [ ] **G-14** Fülek: új diagram, átnevezés (dupla kattintás), duplikálás, törlés (jobb kattintás), az utolsó nem törölhető.

### 4.3 Kapcsolatok
- [ ] **K-01** Kapcsolat felvétele (forrás → cél); zöld jelölés a forráson; Esc megszakítja.
- [ ] **K-02** Tiltott kapcsolások piros üzenettel elutasítva (pl. enum öröklése, kezdőpontba vezető él, használati eset–használati eset asszociáció).
- [ ] **K-03** Irány megfordítása; fajta váltása a panelen.
- [ ] **K-04** Derékszögű stílus: az azonos oldalra érkező, valamint a párhuzamos kapcsolatok nem fedik egymást.
- [ ] **K-05** Egyenes stílus: töréspont létrehozása húzással, mozgatása, törlése dupla kattintással.
- [ ] **K-06** Önkapcsolat (osztály asszociáció, állapot önátmenet) ábrázolása.
- [ ] **K-07** Felirat, multiplicitás, szerepnév szerkesztése és elhelyezkedése olvasható.
- [ ] **K-08** Egy elemet két összekötött elem közé, a vonalra húzva a vonal derékszögben kitér, és az elem körül fut (derékszögű és egyenes stílusban is); húzás közben folyamatosan, akadás nélkül. Ugyanezt két párhuzamos kapcsolattal (pl. öröklés + asszociáció ugyanazon két osztály között): egyik sem megy át az elemen, és nem fedik egymást.
- [ ] **K-09** Egyenes stílusban egy kerülő vonalon töréspontot húzva az alak megmarad (a kerülőpontok kézi töréspontok lesznek); az *Útvonal visszaállítása* után újra automatikus a kerülés.

### 4.4 Diagramtípus-specifikus
**Osztály**
- [ ] **O-01** Osztály, absztrakt osztály (dőlt név), interfész, enum literálokkal.
- [ ] **O-02** Attribútum- és műveletsorok a panelen; láthatóság-jelek megjelennek.
- [ ] **O-03** Aggregáció/kompozíció rombusza az egész oldalán van; öröklés nyila a szülőnél.
- [ ] **O-04** Fajta váltása (osztály ↔ interfész ↔ enum) nem veszít adatot.
- [ ] **O-05** Statikus tag aláhúzva, absztrakt művelet dőlten jelenik meg; a *static*/*abstract* jelölő a táblázatban és a szöveges módban (`{static}`) is működik.
- [ ] **O-06** Osztályból interfészbe általánosítás nem húzható (érthető üzenettel), megvalósítás igen; interfészek között öröklés igen.

**Használati eset**
- [ ] **U-01** Szereplő (alakos), használati eset (ellipszis), rendszerhatár; a határ mozgatáskor viszi a benne lévőket.
- [ ] **U-02** `include`/`extend` szaggatott nyíl, automatikus „«include»/«extend»” felirat.
- [ ] **U-03** Szereplő szerepe (elsődleges/másodlagos): `«primary»`/`«secondary»` a név fölött.

**Állapotgép**
- [ ] **S-01** Kezdő-/végpont, döntés (rombusz), fork/join sáv méretezése.
- [ ] **S-02** Belső tevékenységek (entry/do/exit) megjelennek az állapotban.
- [ ] **S-03** Átmenet felirata, önátmenet.
- [ ] **S-04** Alállapotgép-állapot: hivatkozott diagram kiválasztása / új létrehozása, felirat `név : Diagram`, megnyitás gombbal és jobb kattintással.

**Szekvencia**
- [ ] **Q-01** Életvonalak csak vízszintesen mozognak; az életvonal alja az utolsó üzenet alá nyúlik.
- [ ] **Q-02** Üzenet felvétele a kattintás magasságán; függőleges húzással áthelyezhető; a panelen a pozíció állítható.
- [ ] **Q-03** Szinkron/aszinkron/válasz/létrehozás üzenetek jelölése helyes; önüzenet.
- [ ] **Q-04** Aktivációs sávok megjelennek; a diagram tulajdonságaiban kikapcsolhatók.
- [ ] **Q-05** Fragmens (`alt`, `loop`…) operátor és őrfeltétel szerkesztése.

**Aktivitás**
- [ ] **A-01** Akció, döntés/összefuttatás, fork/join (vízszintes és függőleges), objektum, folyamat vége.
- [ ] **A-02** Sáv (partíció) a hátterébe kerül, az elemek fölötte mozgathatók.
- [ ] **A-03** Őrfeltétel felirat a döntés kimenő élein.
- [ ] **A-04** Központi puffer, aktivitásparaméter; kiterjesztési régió módjai, a kiterjesztési csomópont a régió keretére tapad és vele mozog.
- [ ] **A-05** Kivételkezelő él (cikcakk), folyam súlya `{weight=N}` (hibás súly piros keretet kap).

**Ellenőrzés és átívelés**
- [ ] **V-01** Az Ellenőrzés panel a hibát azonnal mutatja és javítás után eltünteti; kattintásra a hibás elemhez ugrik; a panel elrejthető.
- [ ] **V-02** Két kereszteződő vonal közül az egyik ívvel átugorja a másikat; a diagram tulajdonságaiban kikapcsolható.

### 4.5 Fájlok és export
- [ ] **F-01** Mentés → bezárás → megnyitás: minden diagram és elem pontosan visszajön (pozíció, méret, feliratok, töréspontok).
- [ ] **F-02** Mentés másként; felülírás; legutóbbi fájlok menü.
- [ ] **F-03** Nem mentett változásnál bezáráskor/új projektnél rákérdez; a `●` jel a címsorban.
- [ ] **F-04** Váratlan kilépés (a folyamat leállítása a Feladatkezelőből) után indításkor visszaáll a munka.
- [ ] **F-05** Hibás fájl megnyitása (pl. átnevezett `.txt`, szerkesztett JSON): érthető hibaüzenet, a jelenlegi munka megmarad.
- [ ] **F-06** PNG-export: élesség, fehér háttér, nincs levágott rész (nagy diagramon is).
- [ ] **F-07** SVG-export: megnyitható böngészőben/Inkscape-ben, a kinézet azonos.
- [ ] **F-08** PDF-export: egy oldal, a diagram méretére vágva.
- [ ] **F-09** Szöveges nézet: másolás, mentés fájlba; a kimenet visszatölthető a „Diagram leírásból” ablakban, és ugyanazt a diagramot adja.
- [ ] **F-11** XMI-export, majd a fájl megnyitása a Modelio-ban (*File → Import → XMI*): osztályok, tagok, kapcsolatok, állapotgép, aktivitás, interakció megjelenik.
- [ ] **F-12** Modelio-ból exportált XMI importja: minden diagram átjön, az elrendezés olvasható; a projekt mentetlen, a forrásfájl nem íródik felül.
- [ ] **F-10** Ékezetes és hosszú nevek, speciális karakterek (`<`, `&`, idézőjel) a névben/feliratban: megjelenítés és export rendben.

### 4.6 Diagram leírásból
- [ ] **L-01** A *Példa* gomb: szöveges alak + előnézet megjelenik minden típusra; *Létrehozás* új diagramot nyit.
- [ ] **L-02** Kézzel írt szöveges formátum (a felhasználói dokumentáció 15. fejezetének példái) mind az 5 típusra helyes diagramot ad.
- [ ] **L-03** Hibás/részleges szöveg: az előnézet figyelmeztet, a program nem omlik össze.
- [ ] **L-04** Helyi AI-modell: *AI beállítások → Kapcsolat tesztelése* sikeres; leírás → diagram (magyar és angol leírással).
- [ ] **L-05** Java kód → szekvenciadiagram.
- [ ] **L-06** Nincs telepített modell: érthető hibaüzenet, a többi funkció működik.
- [ ] **L-07** (opcionális) OpenAI-kompatibilis végpont (Ollama) / Anthropic API kulccsal.
- [ ] **L-08** Hosszú (6–7 ezer karakteres) feladatkiírás beillesztése: a státusz részenként halad, a *Megszakítás* gomb működik, a végén nincs óriás, ismétlődő tagokkal teli osztály; a diagram vázlatnak használható.
- [ ] **L-09** Rövid, egy-két bekezdéses leírás: egyetlen hívás, értelmes osztályok és kapcsolatok.
- [ ] **L-10** JSON-példaadatot tartalmazó leírás (pl. a feladatkiírás „Példa adatsor” része): a diagram azonnal elkészül AI nélkül; az osztályok a JSON listái, a kapcsolatok az `xxxId`/`xxxIds` hivatkozások, a státuszsor jelzi a forrást.
- [ ] **L-11** Ugyanaz a feladatkiírás JSON nélkül: a modell részenként dolgozik; a diagramban nincsenek technikai osztályok (JSON-fájl, „Szerepkör”), az elvárt entitások és kapcsolatok megvannak.
- [ ] **L-12** Használati eset diagram hosszú leírásból: a szereplők a szerepkörök, a használati esetek felhasználói funkciók (nincs „adatbetöltés”, „Rendszer” szereplő).
- [ ] **L-13** *Mondatelemzés* magyar és angol osztály-leírásra: 1–2 másodperc alatt megjelenik a színezett szöveg és a jelölőnégyzetes lista; egy osztály kikapcsolása a szöveges formátumból és az előnézetből is eltávolítja (kapcsolataival együtt).
- [ ] **L-14** *Mondatelemzés* használati eset típussal: szereplők és használati esetek; állapot/szekvencia/aktivitás típusnál érthető üzenet, hogy ehhez az AI generálás kell.
- [ ] **L-15** Hosszú leírás AI-generálása után a státuszsor jelzi, ha kitalált (a szövegben nem szereplő) osztályokat szűrt ki.

### 4.7 Linux-specifikus
- [ ] **X-01** Fájl-megnyitás/mentés párbeszédek, a vágólap (szöveges nézet másolása) működik.
- [ ] **X-02** Betűtípusok, szövegméretek: a szövegek nem lógnak ki az elemekből.
- [ ] **X-03** `.umlproj` fájlnál a fájlkezelő „Megnyitás ezzel” felajánlja az UML Studiót.

### 4.8 Teljesítmény és robusztusság
- [ ] **P-01** 100+ elemes diagram (másolással sokszorosítva): húzás, kijelölés, nagyítás használhatóan folyékony.
- [ ] **P-02** Gyors, ismételt visszavonás/újra: nincs lefagyás.
- [ ] **P-03** Nagyon hosszú név / sok sor az osztályban: az elem megnő, a szöveg nem lóg ki.
- [ ] **P-04** Ablak átméretezése/maximalizálása; kis ablakméret (900×600) is használható.

## 5. Ismert korlátok (nem hibák)
Lásd a felhasználói dokumentáció 14., a fejlesztői dokumentáció 13. fejezetét: saját fájlformátum (Modelio-csere XMI-n át, az importált elrendezés automatikus), nincs közös modell, nincs beágyazott állapot, az AI hosszú leírásnál hiányos lehet, a telepítő nincs aláírva (SmartScreen), a derékszögű élek a közbeeső elemeket nem kerülik ki.

## 6. Hibajegyzék (sablon)

| ID | Dátum | Teszteset | Lépések | Várt | Kapott | Súlyosság | Állapot |
|---|---|---|---|---|---|---|---|
| H-01 | | | | | | magas/közepes/alacsony | nyitott |

**Hibajelentéskor add meg:** verzió (Súgó/menü → Névjegy), operációs rendszer, a lépések, és ha lehet, a `.umlproj` fájlt. A segédnaplók: Windows `%APPDATA%\UML Studio`, Linux `~/.config/UML Studio` (helyi AI: `llama-server.log`).

## 7. Önteszt futtatása parancssorból

```powershell
# Windows (telepített)
$env:SELFTEST_DIR="C:\Temp\st"; & "$env:LOCALAPPDATA\Programs\UML Studio\UML Studio.exe" --selftest
Get-Content C:\Temp\st\umlstudio-selftest.json
```
```bash
# Linux
SELFTEST_DIR=/tmp/st uml-studio --selftest      # fejetlen gépen: xvfb-run -a uml-studio --no-sandbox --selftest
cat /tmp/st/umlstudio-selftest.json
```
Az önteszt 120 lépésből áll; ellenőrzi a menüket és a mentést valódi bevitellel, az újraindítás utáni visszaállítást, a hibás fájlok kezelését és a sötét megjelenést is. A fájlban minden lépésnél `"ok": true` kell. Az `SELFTEST_AI=1` környezeti változó a helyi AI-generálást is teszteli.

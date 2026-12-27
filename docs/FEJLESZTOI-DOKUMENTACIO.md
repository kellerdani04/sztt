# UML Studio – Fejlesztői dokumentáció

Verzió: 1.7.2 · Technológia: Electron 41, vanilla JavaScript (ES modulok), SVG · Futásidejű külső függőség: nincs

## Tartalom
1. [Célok és tervezési döntések](#1-célok-és-tervezési-döntések)
2. [Architektúra](#2-architektúra)
3. [Adatmodell és fájlformátum](#3-adatmodell-és-fájlformátum)
4. [Megjelenítés](#4-megjelenítés)
5. [A szerkesztő (interakció)](#5-a-szerkesztő-interakció)
6. [Automatikus elrendezés](#6-automatikus-elrendezés)
7. [Szöveges formátum (DSL)](#7-szöveges-formátum-dsl)
8. [AI-integráció](#8-ai-integráció)
9. [Fő folyamat, IPC, biztonság](#9-fő-folyamat-ipc-biztonság)
10. [Építés és kiadás](#10-építés-és-kiadás)
11. [Tesztelés](#11-tesztelés)
12. [Bővítés: új elem, új kapcsolat, új diagramtípus](#12-bővítés)
13. [Ismert korlátok és továbbfejlesztési lehetőségek](#13-ismert-korlátok-és-továbbfejlesztési-lehetőségek)
14. [Tanulságok a fejlesztésből](#14-tanulságok-a-fejlesztésből)

---

## 1. Célok és tervezési döntések

**Cél:** a Modelio-t kiváltani képes, önállóan futó, Windows és Linux alatt működő UML-szerkesztő a tárgyban tanított öt diagramtípussal, mentéssel és exporttal.

| Döntés | Indok |
|---|---|
| **Electron** | egy kódbázis, Windows + Linux; kész csomagoló (electron-builder) telepítőhöz, AppImage-hez, deb-hez |
| **Saját SVG-szerkesztő, külső diagramkönyvtár nélkül** | teljes kontroll az UML-jelölések, az élútvonalak és az interakciók felett; nincs futásidejű függőség, kicsi támadási felület |
| **Vanilla JS, ES modulok, buildlépés nélkül** | egyszerű: a forrás közvetlenül fut és debugolható; a böngészőben (statikus szerverrel) is tesztelhető |
| **Diagramonként önálló modell** | egyszerűbb adatmodell, JSON-ban olvasható; közös modellelemek (több diagram ugyanarra az osztályra) későbbi bővítés |
| **Pillanatkép-alapú visszavonás** | a teljes projekt JSON-ja; a projektek kicsik, így egyszerű és hibamentes |
| **Szöveges formátum (DSL)** mint közbülső nyelv | az AI-modell ezt adja (a tanításkor is ez volt a cél-formátum), kézzel is írható, és a diagram vissza is alakítható belőle |

## 2. Architektúra

```
┌────────────────────────── Electron fő folyamat (main.js) ──────────────────────────┐
│ ablak, natív menü · fájl-párbeszédek · PDF-export · beállítások · helyi AI-szerver │
└───────────────▲──────────────────────── preload.js (contextBridge) ───────────────┘
                │  window.native.* (IPC)
┌───────────────┴─────────────── renderer (src/index.html) ───────────────────────────┐
│ app.js ── parancsok, fájlok, fülek, modellfa, paletta, export                       │
│   ├── editor.js ── SVG vászon: kijelölés, húzás, átméretezés, élek, nagyítás        │
│   │      └── render.js ── elemek rajzolása, élútvonalak (egyenes / derékszögű)      │
│   ├── props.js ── tulajdonságablak                                                  │
│   ├── validate.js ── modell-ellenőrzés (Ellenőrzés panel)                           │
│   ├── xmi.js ── XMI 2.1 import / export (Modelio-kompatibilis UML2)                 │
│   ├── describe.js ── „Diagram leírásból” ablak + AI-prompt                          │
│   │      └── dsl.js ── szöveges formátum <-> diagram ── layout.js (elrendezés)      │
│   └── model.js ── adatmodell, elemfajták, kapcsolási szabályok, visszavonás         │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

| Fájl | Felelősség |
|---|---|
| `main.js` | Electron életciklus, menü (parancsokat küld a renderernek), `file:*`, `settings:*`, `ai:*` IPC, `writePdf`, `--selftest` / `--docshots` módok |
| `preload.js` | a `window.native` API kitétele (`contextIsolation: true`, nincs `nodeIntegration`) |
| `src/js/model.js` | `TYPE_NAMES`, `NODE_KINDS`, `EDGE_KINDS`, `PALETTE`, gyártók (`makeNode`, `makeEdge`, `newDiagram`), `normalizeProject`, `History`, `canConnect` |
| `src/js/render.js` | mérés (`layoutNode`), geometria (`boundaryPoint`, `sidePoint`), `computeRoutes`, `renderDiagram`, `diagramToSVG` |
| `src/js/editor.js` | `Editor` osztály: nézet (pan/zoom), kijelölés, eszközök, húzás, átméretezés, helyben szerkesztés, vágólap, igazítás |
| `src/js/layout.js` | `autoLayout`: rétegzett elrendezés, szekvencia külön |
| `src/js/dsl.js` | `parseDSL`, `toDSL`, `detectType` |
| `src/js/aigen.js` | AI-rendszerprompt, felhasználói üzenet, `cleanAiOutput`, **`generateDsl`** (JSON-gyorsút, darabolás, modellhívás, összefűzés; DOM-független, Node-ban is fut) |
| `src/js/aitext.js` | `splitDescription`, `sanitizeDsl`, `mergeDsl` (egyesítés, deduplikálás, technikai osztályok/használati esetek szűrése), `pruneUseCase`, `analyzeDsl` |
| `src/js/jsonschema.js` | JSON-példaadat → osztálydiagram (`extractJson`, `analyzeJson`, `jsonToDsl`) |
| `src/js/describe.js` | a „Diagram leírásból” párbeszédablak, minta-DSL-ek |
| `src/js/props.js` | a dupla kattintásra nyíló tulajdonságablak (elem / kapcsolat / diagram / többes kijelölés); osztálytagok táblázata (`memberEditor`), asszociációvégek, fragmens-operandusok, üzenet–művelet kötés (`messageProblem`) |
| `src/js/members.js` | osztálytagok nyelvtana és ellenőrzése, DOM nélkül: `parseAttr/formatAttr`, `parseOp/formatOp/parseParams`, `checkType` (beépített, saját, generikus, tömb), `checkMult`, `checkAttrLines/checkOpLines/memberErrors`, `projectTypes` (név → fajta a projekt osztálydiagramjaiból), `operationsOf` (örökölt műveletekkel), `renameType`, `splitInstance/joinInstance` (`obj : Típus`) |
| `src/js/validate.js` | `validateProject(project)` → `[{ diag, id, level: 'error' \| 'warn', msg }]`: diagramtípusonkénti UML-szabályok (öröklési kör, absztrakt művelet, meg nem valósított interfészművelet, elérhetetlen állapot / tevékenység, zsákutca, őrfeltételek, fork/join, `include`-kör, válasz hívás nélkül, hivatkozott diagram hiánya …), DOM nélkül |
| `src/js/xmi.js` | saját kis XML-olvasó (`parseXml`), `exportXMI(project)` (UML2 XMI 2.1, Modelio-fejléccel; minden diagram egy `uml:Package` / `uml:StateMachine` / `uml:Activity` / `uml:Interaction`, mellette `UMLStudio` jelölésű `eAnnotations` az elrendezéssel), `importXMI(text)` (Modelio és más UML2 XMI; ha van saját elrendezés, azt tölti vissza, különben automatikus, tartalmazást ismerő elrendezés: összetett állapot, régiók, sávok, kiterjesztési régió, pinek a gazda keretén) |
| `src/js/app.js` | `app` objektum (állapot), parancsok (`runCommand`), fájlkezelés, export, tabok, fa, paletta, billentyűk, böngészős tartalék (`browserShim`) |
| `src/js/ui.js` | `h()` elemgyártó, párbeszéd, értesítés, kontextusmenü |
| `src/js/icons.js` | paletta-ikonok |

**Adatfolyam:** a felhasználói művelet az `Editor`-ben módosítja a `diag` objektumot → `changed()` → `render()` (a teljes SVG újraépítése; néhány száz elemig észrevehetetlen) → `hooks.onChange/onCommit` → `app.commit()` pillanatképet tesz a `History`-ba, frissíti a fát, füleket, panelt, és menti a munkamenetet (`localStorage`).

## 3. Adatmodell és fájlformátum

A projektfájl (`.umlproj`) UTF-8 JSON:

```jsonc
{
  "format": "sztt-uml-studio",   // kötelező azonosító
  "version": 1,
  "name": "Webshop",
  "diagrams": [
    {
      "id": "…", "type": "class",            // class | usecase | state | sequence | activity
      "name": "Osztályok",
      "style": "ortho",                      // ortho | straight (sequence: nem használt)
      "grid": true, "activations": true, "hops": true,   // hops: átívelés a kereszteződéseknél
      "nodes": [
        { "id": "n1", "kind": "class", "x": 120, "y": 80, "w": 140, "h": 80,
          "name": "Vasarlo", "abstract": false, "stereotype": "",
          "attrs": "- nev : String", "ops": "+ rendelesLead() : Rendeles",
          "minW": 0, "minH": 0 }               // kézi minimális méret (átméretezésből)
      ],
      "edges": [
        { "id": "e1", "kind": "association", "from": "n1", "to": "n2",
          "label": "", "srcMult": "1", "tgtMult": "0..*", "srcRole": "", "tgtRole": "rendelesek",
          "navigable": false, "srcNav": false,     // navigálhatóság a cél / a kezdő vég felé
          "srcAgg": "none", "tgtAgg": "none",      // végenkénti aggregáció: none | shared | composite
          "wps": [ {"x": 300, "y": 120} ],         // töréspontok (egyenes stílus)
          "owps": [ {"x": 300, "y": 160}, {"x": 420, "y": 160} ],   // kézi derékszögű útvonal belső pontjai
          "srcAt": {"s": "r", "k": 0.5}, "tgtAt": {"s": "l", "k": 0.2},   // kézzel rögzített vonalvég: oldal (l|r|t|b) és hely (0..1); hiányzik, ha automatikus
          "labels": {"label": {"dx": 40, "dy": -30}},   // elhúzott feliratok (label, sm, sr, tm, tr) eltolása a vonalhoz képest
          "y": 0 }                              // csak szekvencia: az üzenet magassága
      ]
    }
  ]
}
```

* **Fájlverzió:** `version: 2` (1.7.0). Az 1-es verziójú fájlban a vezérlési folyam zárójel nélküli felirata betöltéskor `[őrfeltétel]` lesz.
* **Elemfajták (`kind`):** `class, interface, enum, datatype, package, naryAssoc, constraint, note, actor, usecase, system, state, composite, submachine, initial, final, terminate, shallowHistory, deepHistory, entryPoint, exitPoint, choice, bar, lifeline, fragment, action, callBehavior, sendSignal, acceptEvent, timeEvent, decision, flowfinal, object, dataStore, centralBuffer, activityParameter, inputPin, outputPin, valuePin, swimlane, interruptRegion, expansionRegion, expansionNode`. Új mezők (1.6.0): szereplőnél `role` (`'' | primary | secondary`), alállapotgép-állapotnál, viselkedéshívásnál és `ref` fragmensnél `ref` (a hivatkozott diagram `id`-je), kiterjesztési régiónál `mode` (`iterative | parallel | stream`). A tagsor végi `{static}` / `{abstract}` tulajdonság a statikus (aláhúzott) / absztrakt (dőlt) tagot jelöli (`model.js: memberMods, setMemberMod, displayMember`). A kiterjesztési csomópont a pinekhez hasonlóan a kiterjesztési régió keretére tapad (`model.js: PIN_KINDS, canHost`). Az `OBJECT_KINDS` (objektum, adattár, pinek) lehet objektumfolyam vége, a `NOTE_KINDS` (megjegyzés, kényszer) csak megjegyzés-kapcsolattal köthető. Az elemfajta-specifikus mezők: osztályoknál `attrs/ops/abstract/stereotype` (soronként egy tag, a `members.js` nyelvtana szerint), jegyzetnél/állapotnál `text`, fragmensnél `operator/guard` és `parts: [{dy, guard}]` (a 2., 3., … operandus elválasztójának magassága a fragmens tetejétől és őrfeltétele; csak `alt`/`par`), összetett állapotnál ugyanígy `parts` (párhuzamos régiók; a `guard` a régió neve, az első régióé az elem `guard` mezője), sávnál `horizontal`, használati esetnél `extPoints` (soronként egy kiterjesztési pont), életvonalnál `actor` (pálcikaember). A pin akkor tartozik egy akcióhoz (`action`, `callBehavior`, `sendSignal`, `acceptEvent`), ha a középpontja az akció keretén van (`editor.js: snapPin, pinsOf`); ilyenkor az akcióval mozog, és a vonal a pin külső oldalán fut be (`render.js: pinSide`). Életvonal és objektum neve `obj : Osztály` alakú.
* **Kapcsolatfajták:** `association, aggregation, composition, generalization, realization, dependency, include, extend, transition, flow, objectFlow, exceptionHandler, sync, async, reply, create, destroy, noteLink`. A `destroy` célzott életvonalának szaggatott vonala az üzenetnél véget ér (`render.js: destroyedAt`). Az asszociáció `assocClass` mezője az asszociációs osztály azonosítója, az `extend` `extPoint` mezője a kiterjesztési pont neve, az aktivitás folyamának `interrupting` mezője a megszakító él (ellenőrzés: `model.js: interruptProblem`), `weight` mezője a súly (pozitív egész vagy `*`). Osztály és interfész között csak megvalósítás húzható, interfész csak interfésztől örököl (`canConnect`). Az asszociáció-jellegűeknél a `kind` a végek `srcAgg/tgtAgg` értékéből adódik (`syncAssocKind`): ha valamelyik vég `composite`, kompozíció, ha `shared`, aggregáció. A régi fájlok `aggregation/composition` éle betöltéskor `srcAgg`-ot kap (a `from` az egész).
* **Irány-szemantika:** `from → to`. Öröklés: `from` = gyerek, `to` = szülő. Aggregáció/kompozíció: `from` = egész. `srcMult/srcRole` a `from` végéhez, `tgtMult/tgtRole` a `to` véghez tartozik.
* A betöltéskor `normalizeProject` ellenőrzi a `format` mezőt és az ismert fajtákat, és pótolja a hiányzó mezőket (visszafelé kompatibilitás).
* A `w/h` értékek származtatottak: renderelés előtt `layoutNode` újraszámolja a tartalomból (kivéve a *szabad* fajtákat); csak a `minW/minH` a kézi beállítás.

**Visszavonás:** `History` a teljes projekt JSON-ját tárolja (max. 200 lépés); `commit` csak akkor ad új lépést, ha a JSON változott.

## 4. Megjelenítés

* **Szövegmérés** `canvas.measureText`-tel (`textW`), ugyanazzal a betűkészlet-verem, mint a rajzolás. Az osztály/állapot/akció/használati eset mérete a tartalomból számolódik (`classMetrics`, `layoutNode`, `wrapText`).
* **Rajzolás:** minden elem `<g data-id data-type>` csoport; a stílus prezentációs attribútumokkal (nem CSS-sel) van megadva, így az SVG-export önálló fájl. Rétegek: háttér-keretek (system, swimlane, fragment) → élek → elemek (szekvencián fordítva: életvonalak → aktivációs sávok → élek) → feliratok (fehér „halo” kontúrral, `pointer-events: none`).
* **Vég-jelölések** (háromszög, rombusz, nyílhegy) számolt sokszögek, nem SVG `marker`-ek, így pontos az illesztés és exportálható.
* **Élútvonalak** (`computeRoutes`):
  * *egyenes*: határpont-számítás a forma (téglalap/ellipszis/rombusz) szerint, a töréspontokon át; azonos pár közötti párhuzamos élek implicit közbenső ponttal szétnyílnak;
  * *derékszögű*: (1) minden élre oldalválasztás (`chooseSides`), (2) az azonos elem-oldalra futó élek végpontjai a másik végpont koordinátája szerint rendezve egyenletesen szétosztva (`slots`), (3) Z/L alakú útvonal, a függőleges/vízszintes „folyosó” a párhuzamos éleknél eltolva. Ez oldja meg a korábbi „az élek fedik egymást” problémát.
  * *kézi derékszögű út* (`orthoManual`, `owps`): az út mindkét elem belsejéből indul, és az alakzatok körvonalán vágjuk el (`cutInside`), ezért a kilépés oldala mindig a tényleges iránynak felel meg. Ha nem marad látható út, az él automatikus útvonalat kap. Az elemek alá került töréspontokat a húzás végén a `tidyWps` a látható út pontjaira cseréli. Egységteszt: `tests/routing.test.js`, önteszt: `G4b`.
  * *rögzített vonalvég* (`srcAt`, `tgtAt`, illetve akcióra tapadt pin): az út az `anchorPoint` helyéről, az oldalra merőlegesen indul (`orthoManualFixed`, `fixedEnds`); ha a két oldal nem egymás felé néz, az `orthoPath` a két saját elemet is megkerüli. Szerkesztőoldali húzások: `end` (vonalvég, `moveEnd`), `corner` (sarokpont), `label` (felirat); elem mozgatásakor a kézi út végső szakaszát a `tie`/`pull` viszi. A pinek helyét a `notePins`/`followPins` tartja a kereten, az *Automatikus elrendezés* a `layout.js: relayout` függvényt hívja. Önteszt: `K1–K5`.
  * önhurok: az elem jobb oldalán kiálló hurok; szekvencián önüzenet.
  * **akadálykerülés** (`routing.js`, tiszta függvények, Node-ban tesztelve): akadály minden elem, ami nem háttérkeret (`NODE_KINDS[k].back`), az él két végpontja kivételével. *Derékszögű* stílusban, ha az alap Z/L útvonal (`pathHits`) átmegy egy akadályon, `orthoPath` A*-keresést futtat egy ritka rácson: a rácsvonalak az akadályok 14 px-lel (`ROUTE_MARGIN`) megnövelt szélei és a két végpont előtti „csonk” koordinátái; az állapot (rácspont, irány), a költség hossz + 24 px/törés, a heurisztika Manhattan-távolság; a kilépés/belépés iránya az oldalválasztás szerint kötött. *Egyenes* stílusban az ütköző, kézi töréspont nélküli él is derékszögű kerülőt kap (`orthoPath`, a ferde, sarkon átbukó vonal nehezen olvasható); kézi töréspontoknál, és ha nincs derékszögű út, `straightDetour` a középpont → (kézi töréspontok) → középpont láncnak csak az ütköző szakaszait vezeti át az akadályok megnövelt sarkain (láthatósági gráf + A*, a szakasz 260 px-es környezetének akadályaival). A kerülő út több változatból (végpont-eltolás az oldalon, a cél előtti egyenes szakasz hossza 18–54 px, párhuzamos éleknél külön 10 px-es sávok) a legkevesebb ütközésűt választja (`render.js: bestDetour`, legfeljebb 10 változat): ugyanazon két elem közötti éleknél a fedés és a keresztezés, egy közös végpontú éleknél csak a fedés számít. A párhuzamos élek sávkiosztását ütközés esetén az összes sorrendben kipróbálja (legfeljebb 4 élig), a kerülőket pedig egy második körben az összes többi él ismeretében újraszámolja. A végpont előtti rövid (legfeljebb 20 px-es) lépcsőt a végpont oldalon való elcsúsztatásával tünteti el (`tidyEnds`), hogy a nyílhegy egyenes szakaszon üljön. Ha nincs út (egymásba lógó elemek), marad az alap útvonal. Mérés: 60 akadály mellett 100 ütköző él `orthoPath`-tal kevesebb mint 0,2 s; a teljes útvonalazás (`computeRoutes`) 20 osztály / 30 él mellett kb. 15 ms, a szélsőséges 60 osztály / 100 él (90 kerülő) mellett kb. 0,2 s. Egyenes stílusban az első kézi töréspont felvételekor az automatikus kerülőpontok kézi töréspontokká válnak (`editor.js`), hogy az alak ne ugorjon.
* **Szekvencia:** az életvonal x-e az elem közepe, az üzenet y-ja az él `y` mezője; az életvonal alja `lifeBottom` (az utolsó üzenet / fragmens alatt); a végrehajtás (doboz) az üzenettől a hozzá tartozó válaszig tart, válasz nélkül az él `actLen` mezője (alapból 36, önhívásnál 30 px) szerint. A párosítást, a dobozokat és a beszúráskori helykészítést a `model.js` tiszta függvényei végzik (`pairReplies`, `activations`, `setExecStart/End`, `completeMessage`); a híváshoz kötött válasz `call` mezője a hívás azonosítója. A `create` üzenettel létrejövő életvonal fejléce az üzenet magasságába kerül (`placeLifelines`, az eredeti hely: `baseY`).
* **Export:** `diagramToSVG` a határoló téglalap + margó szerint `viewBox`-ot készít, fehér háttérrel; PNG: SVG → `Image` → canvas (kétszeres méret, max. 8000 px); PDF: a fő folyamat rejtett ablakban `printToPDF` (méret = diagram mérete).

## 5. A szerkesztő (interakció)

* **Eszközök:** `{type:'select'}`, `{type:'node', kind}`, `{type:'edge', kind}`. A paletta ezt állítja (`setTool`); használat után visszaáll (Shift: ragadós).
* **Események:** egyetlen `pointerdown/move/up` készlet az `<svg>`-n; a találat (`hit`) a `data-id`/`data-handle`/`data-wp` attribútumok alapján (`closest`), így a DOM újraépítése húzás közben sem zavar. A húzás-állapotgép: `move`, `resize`, `wp` (töréspont), `edgebend` (új töréspont), `oseg` (derékszögű szakasz húzása: első húzáskor a számolt útvonal belső pontjai `owps`-be kerülnek, a szakasz két végpontja együtt mozog; a `render.js: orthoManual` a kézi pontokból az elemek szélén induló derékszögű útvonalat épít, az ilyen él kimarad a sávkiosztásból), `part` (fragmens-operandus elválasztója), `msgy` (üzenet magassága), `band` (gumikeret), `pan`. Forgatás: `rotate()` a `bar`/`swimlane` szélességét és magasságát cseréli (sávnál a `horizontal`-t is).
* **Koordináták:** `world()` a képernyőből világ-koordinátát számol a nézet (`translate/scale`) alapján; rácshoz igazítás `snap()`.
* **Keretek** (`back` fajták) csak a szegélyükön / fejlécükön találhatók el (`pointer-events: stroke`), így beléjük is lehet gumikeretezni; mozgatáskor a teljesen bennük lévő elemek viszik.
* **Helyben szerkesztés:** `startInline` egy abszolút pozicionált `input`/`textarea`; Enter rögzít, Esc elvet, blur rögzít (egy 250 ms-os védelemmel a létrehozás utáni fókuszvesztés ellen).
* **Kapcsolat-validáció:** `canConnect(diagType, kind, a, b)` a `model.js`-ben – a hibaüzenetet a szerkesztő megjeleníti.
* **Hookok:** az `Editor` konstruktor `hooks` objektuma (`onChange`, `onCommit`, `onSelect`, `onTool`, `onZoom`, `toast`, `problems`) választja le a szerkesztőt az alkalmazásról. A `problems(diag)` (`app.problems`) a hibás osztálytagok, ismeretlen életvonal-osztályok és nem létező műveletet hívó üzenetek listája; a szerkesztő ezekre piros **!** jelet rajzol (`drawProblems`, az exportált képen nincs).

## 6. Automatikus elrendezés

`autoLayout(diag)` (`layout.js`) – rétegzett (Sugiyama-szerű) eljárás:
1. irány: használati esetnél balról jobbra, egyébként fentről lefelé;
2. élirányok: az öröklés/megvalósítás szülő → gyerek (a szülő felül); használati esetnél a szereplők mindig az első oszlopban;
3. körök megszakítása DFS-sel, rétegezés leghosszabb úttal;
4. rétegen belüli sorrend baricentrikus rendezéssel (4 lefelé–felfelé menet);
5. a túl széles réteg sorokra tördelése (osztály: max. 4/sor);
6. koordináták: soronként középre igazítás, majd 3 relaxációs menet (a szülők/gyerekek átlagához igazítva, átfedés-kizárással), rácsra kerekítés.

Szekvenciánál: az életvonalak az x-sorrend szerint egyenletes közzel, az üzenetek y szerint egyenletes lépéssel.

## 7. Szöveges formátum (DSL)

`parseDSL(text, forcedType)` → `{ diagram, warnings }`; `toDSL(diagram)` az inverz. Nyelvtan (egyszerűsítve):

```
document   := [ "@" type NL ] line*
type       := class | usecase | state | sequence | activity
name       := LETTER (LETTER | DIGIT | "_")*          (Unicode betűk)

@class
  classLine := ["abstract "|"interface "|"enum "] name        (tag-sorok behúzva)
  member    := [+-#~] name ["(" … ")"] [":" type]             (enumnál: literál)
  relation  := name ["[" mult "]"] op ["[" mult "]"] name [":" role]
  op        := "->" (öröklés) | "..|>" (megvalósítás) | "..>" (függőség)
             | "-" (asszociáció) | "o-" (aggregáció) | "*-" (kompozíció)
@usecase    actor: N | usecase: N | A - B | A ..> B : include|extend | A -> B
@state      state: N | A -> B : label | [*] -> A | A -> [*]
@sequence   participant: N | A -> B : msg | A ->> B : msg (aszinkron) | A --> B : msg (válasz)
@activity   action: N | decision: N | fork: N | join: N | A -> B : cond | [*] ↔ kezdő/vég
```
* Nem egyszerű név idézőjelben áll (`"E-mail cím"`; `\"`, `\`, `
` védett jelek). Azonos vagy üres nevű elem külön azonosítót kap: `decision: "" as dontes_1`, a kapcsolatok erre hivatkoznak.
* Minden típusban: `note: "szöveg" as megj_1` és `megj_1 .. Elem` (megjegyzés-kapcsolat). Az állapotgépben `choice:` és `fork:`, több kezdő- vagy végpontnál `initial:`, `final:`, `flowfinal:` is használható. Összetett állapot: `composite:`, előzmény: `history:`, `deephistory:`, megszakítás: `terminate:`; szekvenciában a felirat eleji `create` / `destroy` (vagy `«create»`, `«destroy»`) létrehozó / megszüntető üzenetet jelöl; aktivitásban `send:`, `accept:`, `time:` (jelküldés, eseményfogadás, időesemény), `call:` (viselkedéshívás), `datastore:`, `inpin:`, `outpin:`, `valuepin:`, a felirat eleji `interrupt` megszakító élt jelöl (a régió maga geometria, a szövegben nem jelenik meg); az objektumcsomóponthoz vagy abból vezető `->` objektumfolyam lesz. Osztálydiagramban `datatype Nev` (adattípus), `nary: Nev` (n-áris asszociáció rombusza), `assocclass: K = A - B` (az A–B asszociáció asszociációs osztálya); minden típusban `constraint: "feltétel"` (kényszer). Használati esetnél a `usecase:` sor alatti beljebb kezdett sorok a kiterjesztési pontok, és `A ..> B : extend Pont`. Állapotgépben `entrypoint:`, `exitpoint:`; szekvenciában `actor:` szereplő-életvonal. A párhuzamos régiók és a pinek akcióhoz tartozása a szövegben nem jelenik meg (geometria).
* Hiányzó (nem deklarált) névhivatkozás automatikusan elemet hoz létre.
* A tag-sorok a legutóbb deklarált osztályhoz tartoznak; hiányzó láthatóság: attribútum `-`, művelet `+`.
* Sorokra bontás után a `#`/`//` kezdetű sorok és a kódkerítések (```` ``` ````) eldobódnak.
* A használati eset elemzése a rendszerhatárt is létrehozza a használati esetek köré.
* Az elemzés `autoLayout`-ot hív; a szekvencia pozíciói közvetlenül számolódnak.
* **Ellenőrzés:** a 30 kézi tesztleírás elvárt (arany) kimenete (`modelio-plugin/ai-model/handtests.jsonl`) mind hiba és figyelmeztetés nélkül feldolgozható, az élek száma megegyezik a szövegbeli kapcsolatsorokéval.

## 8. AI-integráció

* **A rendszerprompt** (`describe.js: SYSTEM_PROMPT`) **szó szerint azonos** azzal, amellyel a modellt finomhangoltuk (`modelio-plugin/ai-model/prompt.py`) – eltérés rontaná a minőséget. A felhasználói üzenet: `[Diagram type: @x\n]<description>\n…\n</description>`. A leírás kizárólag adatként kerül a promptba.
* `cleanAiOutput` eltávolítja a gondolkodó-blokkokat és kódkerítéseket, az első `@típus` sortól vesz.
* **Hosszú leírások** (`describe.js: generateDsl`, `aitext.js`): a leírást `splitDescription` ~900 karakteres, mondathatárnál vágott részekre bontja; részenként egy modellhívás (az első rész típusa — ha a felhasználó nem kötötte meg — a többi részre is érvényes, `Diagram type: @…` tippel); az eredményeket `mergeDsl` fűzi össze (osztályok egyesítése ékezet- és kis/nagybetű-függetlenül, tagok és kapcsolatok deduplikálása, tagszám-korlát).
* **JSON-gyorsút** (`jsonschema.js`): a leírásban talált, objektumlistákat tartalmazó JSON-blokkokból (`extractJson`: kiegyensúlyozott `{…}` szakaszok, `JSON.parse`) `analyzeJson` entitásokat (a kulcs egyes számú, nagy kezdőbetűs alakja), mezőket (típus az értékekből, `optional` ha van `null`), saját azonosítót (`id` vagy az első csupa egyedi `xxxId`) és hivatkozásokat (`xxxId`/`xxxIds`) állapít meg; a hivatkozott entitás név szerint (`sectorId` → `Sector`, `slotId` → `TimeSlot` utótag-egyezéssel), ennek hiányában szöveges azonosító-értékek alapján oldódik fel (`leaderId` → `Member`). `jsonToDsl` ebből `@class` szöveget ad (hivatkozás: `A [0..*] - [1|0..1|1..*] B : szerep`). Ha van JSON, és a típus *auto* vagy *class*, a modellt nem hívjuk; egyébként a JSON nélküli szöveget kapja a modell.
* **Ismétlődés elleni védelem – három réteg:** (1) *szerkezeti korlát*: a helyi modellhez GBNF-nyelvtant adunk a kéréshez (`grammar.js`; osztályonként ≤ 6 tag, ≤ 10 osztály és ≤ 14 kapcsolat részenként, diagramtípusonként külön nyelvtan) – ez a kis modellt kikényszeríti a kapcsolatsorokig és a lezárásig; (2) *menet közbeni felismerés*: a fő folyamat streamelve olvassa a választ (`streamChat`), és megszakítja, ha ugyanaz a sor 4× követi egymást, egy tag-blokk 24 sornál hosszabb, vagy egy 6 soros ablak megismétlődik (`looksDegenerate`); (3) *utótisztítás*: `sanitizeDsl` – ismétlődő tagok/kapcsolatok eldobása, tagok száma legfeljebb 12, a csonka (hosszkorlátnál vagy hurok miatt megszakított) kimenet utolsó sora és a benne épülő osztály eldobása. A „csonka” állapotot a `finish` mező jelzi (`length` / `degenerate`).
* **Miért:** a 4B-s modell (rövid, tömör leírásokon tanítva) az általános, „kiírás-szerű” hosszú szövegnél nem zárja le az osztályok tagjainak felsorolását, és kb. 900 tokenen át ismétel – ebből egyetlen óriás osztály lett sok `kapcsolat(): boolean` taggal. Mérés (6,6 ezer karakteres feladatkiírás): nyelvtan és korlátok nélkül 7 részből 4 a hosszkorlátig hurkolt; nyelvtannal és korlátokkal a 7 részből 6 magától lezárult, 1 csonka maradt (ezt az utótisztítás kidobta); az eredmény 17 osztály, 37 kapcsolat, osztályonként legfeljebb 11 taggal, ~8 perc alatt (processzoron). A modell által adott tartalom így is zajos (lásd a felhasználói dokumentáció 11.0 fejezetét), ezért a diagram vázlatnak tekintendő.
* **Modellválasztás típusonként** (`main.js: findLocalModel(kind)`, `ensureLocalServer(base, kind)`): a modell-mappában egy opcionális `uml-models.json` adja meg, melyik GGUF szolgál az egyes diagramtípusokhoz (`{"default": "…-v4-q4km.gguf", "usecase": "…-uc-v5-q4km.gguf"}`); hiányában a legújabb `uml-*.gguf`. Ha a futó, saját indítású szerver modellje nem egyezik a kért típuséval, az alkalmazás újraindítja a megfelelő modellel (kb. 10–20 s). Indok és mérések: `modelio-plugin/ai-model/README.md` (v5), röviden: használati esethez a v5, a többihez a v4 megbízhatóbb.
* **Fejlesztői eszközök:** `node tools/ai-probe.js <leírás.txt> [--chunk 900] [--grammar --kind class] [--raw]` közvetlenül hívja a helyi modellt; `npm test` az `aitext.js` egységtesztjeit futtatja (`tests/aitext.test.js`); `SELFTEST_AI=1 SELFTEST_AI_FILE=<saját hosszú leírás.txt> npm run selftest` a teljes láncot (darabolás → modell → összefűzés → diagram) teszteli egy valódi hosszú feladatkiíráson.
* **Adatvesztés elleni védelem:** `fs-atomic.js` (ideiglenes fájl + fsync + átnevezés, zárolásnál újrapróbálás); az automatikus mentés tárolja a `dirty` jelzőt, gépelés közben 300 ms késleltetéssel fut, a sérült mentés külön kulcson megmarad; `setProject` hiba esetén visszaáll; `runCommand` nyitott párbeszédablak vagy futó fájlművelet alatt nem enged parancsot, és előtte átvezeti a félbehagyott szerkesztést (`flushEdits`).
* **Megjelenés:** a `theme` beállítás a `nativeTheme.themeSource` értéke; a fő folyamat a `theme` üzenettel jelzi a váltást, a felület a `data-theme` attribútumot és a `render.js` színkészletét (`setDarkColors`) állítja. A `diagramToSVG` mindig a világos készlettel rajzol.
* **Attribútumtípus:** `model.js: fillAttrTypes` (tulajdonságablak és DSL-feldolgozás).
* **Mondatelemzés** (`nlp.js`, `main.js: nlpParse`, `nlp-proc.js`): a fő folyamat a csomagolt **UDPipe 1.2** programot (`resources/nlp/bin/udpipe[.exe]`, MPL 2.0) indítja a nyelvnek megfelelő modellel (magyar: saját tanítású `hungarian-uml-1.1`, angol: UD 2.5 `english-ewt`) `--tokenize --tag --parse --immediate` módban; a CoNLL-U kimenet a rendererbe kerül (`nlp:parse`). A magyar modell betöltése gyenge laptopon kb. 13 s, ezért nyelvenként **egy tartós folyamat** fut (`UdpipeWorker`): a kérések sorban mennek a standard bemenetre, mindegyik után egy kitöltő bekezdéssel (`Zzzjob<N>.` jelzőmondat + 160 db `Zzzvege.`), mert a UDPipe a kimenetét nem üríti; a kitöltő mondatok kimenete kiszorítja a valódi eredményt a pufferből, és a jelzőmondatnál ér véget a kérés. A párbeszédablak megnyitásakor a magyar modell előre betöltődik (`nlp:warm`); betöltött modellel egy rövid leírás 0,1–0,3 s, a 61 mondatos feladatkiírás kb. 1 s. 10 perc tétlenség után a folyamat leáll; időtúllépésnél (60 s) újraindul. Linuxon, ha a csomagban lévő binárisnak nincs futtatási joga (AppImage), a felhasználói mappába másoljuk és `chmod 755`-öt kap. A rendererben: `detectLanguage` (ékezetek és gyakori szavak), `prepareText` (a mondat belsejében nagybetűvel írt köznevek kisbetűsítése, mert a tagger ezeket tulajdonnévnek venné), `parseConllu`, `fixTokens` (az elemző tipikus hibáinak javítása: módbeli ige + főnévi igenév szerkezet rendezése (a tárgy a főnévi igenévhez, az alany a módbeli igéhez, a mellérendelő kötőszóhoz kötött tárgy és a rossz helyre kötött igekötő áthelyezése, „neve és e-mail címe” mellérendelésként), szótő-egyeztetés a szövegen belüli gyakoribb szótővel, birtokos alakú attribútum-szavak, igekötő összevonása és a módbeli segédigéről a főnévi igenévre helyezése, `-hat/-het` levágása, `-zz/-ss` hasonulás, tárgyragos „alany” javítása), majd `extractModel` (Abbott-szabályok: alany/tárgy/birtokos főnevek pontozása, birtoklás → attribútum vagy aggregáció, `tartalmaz` → kompozíció, `X-hez tartozik Y`, `X egy Y` / `X is a Y` → öröklés, `X lehet A vagy B` → altípusok, ige → művelet az alany osztályában és asszociáció, mellérendelt igék alanyöröklése, passzív `by`-ágens). Hosszú szövegnél (több mint 15 mondat) szigorúbb a válogatás: ranglista szerint legfeljebb kb. mondatszám/4 osztály, legalább két mondatban előforduló főnevek, csak biztos attribútum-szavak, a folyamatnevek (`-ás/-és`, `-tion`) pontszáma feleződik. Kimenet: `modelToDsl` (a jelölőnégyzetekkel kikapcsolt jelöltek nélkül) és `taggedText` (színezéshez).
* **AI + mondatelemzés** (`combineWithAi`): hosszú, részekre bontott leírásnál az AI-kimenet azon osztályai, amelyeknek egyik (≥ 3 betűs) névrésze sem kezdődik a szöveg egy főnevének, igéjének vagy melléknevének szótövével (`isGrounded`), kapcsolataikkal együtt kiesnek. Offline mérés a három hosszú feladatkiírás tárolt AI-kimenetén (`tools/combine-eval.js`): az entitás- és kapcsolat-lefedettség sehol sem csökkent, a v4 modell 2. szövegén a többletosztályok száma 6 → 3, a kapcsolatpontosság 34% → 52%, a v5 3. szövegén a többletosztályok 10 → 7. A mondatelemzés hiányzó osztályainak hozzáadása (`add`) többnyire csak zajt adott, ezért alapból ki van kapcsolva.
* **Saját magyar elemzőmodell** (`hungarian-uml-1.1.udpipe`, `tools/hu-parser/`): a UD 2.5 magyar modell csak 910 kézzel annotált mondatból tanult, és rövid, kisbetűs mondatokban gyakran tévesztett (pl. igét melléknévnek vett). Az 1.0-s modellt nulláról tanítottuk UDPipe 1-gyel (tokenizáló, kétmodelles tagger + lemmatizáló, függőségi elemző; 24 magos szerveren kb. 16 óra): tanítóadat a UD Hungarian-Szeged r2.15 tanítórésze (háromszorozva) és kb. 86 000 „ezüst” mondat (magyar Wikipédia-bekezdések és szoftver-követelményleírások, a HuSpaCy `hu_core_news_lg` 3.8.1 modellel annotálva; `annotate.py`); ez a UD Szeged teszten nyers szövegből szófaj 90,6% → 95,6%, szótő 88,5% → 93,4%, LAS 59,0% → 72,0% pontosságot adott (a régi, 5,7 MB-os modellhez képest). Az **1.1-es** modellben csak a tagger + lemmatizáló lett újratanítva; a tokenizáló és a függőségi elemző az 1.0-val azonos. A tagger tanítóadata az 1.0 adatai (UD Szeged háromszorozva + kb. 86 000 ezüst mondat) **plusz** 50 032 mondat (kb. 735 000 token) a teljes Szeged Treebank UD-átiratából (a `huspacy-resources` tárolóból), amelyet a régi UD v1 címkékről a UD v2 Hungarian-Szeged címkekészletére alakítottunk (`v1.1-map.py`, `v1.1-map2.py`, `v1.1-map3.py`; az át nem alakítható `dep`/`remnant` kapcsolatot tartalmazó 22 520 mondatot elhagytuk; adat-előkészítés: `v1.1-prep.py`; tanítás: `v1.1-train2.sh`; elemzőváltozatok: `v1.1-variants.sh`; kiértékelés: `v1.1-eval3.sh`). Egyetlen mondat sem esik egybe a UD teszt- vagy fejlesztői adataival. A tagger tanítása 24 magos szerveren kb. 7 óra volt (a UDPipe 1 egyszálú). Eredmény a UD Szeged teszten nyers szövegből, 1.0 → 1.1: szófaj 95,6% → **96,4%**, szótő 93,4% → **94,7%**, morfológia 89,3% → **91,5%**, LAS 72,0% → **73,2%**; gold tokenizálással szófaj 95,7% → 96,5%, LAS 72,3% → 73,5%. Az ezüst teszten (szoftver-követelményszövegek, HuSpaCy-annotáció) gyakorlatilag változatlan: szófaj 99,0% → 98,9%, LAS 86,6% → 86,5%. Hosszú magyar követelményszövegeknél az alkalmazás így több helyes nevet ad (pl. `SzektorKezeles` a `SzektoroKezeles` helyett, `Jelentkezes` az `AzJelentkezes` helyett). Kipróbáltuk és elvetettük: az elemző újratanítását a teljes Szeged-adattal (a LAS ~68,6%-ra esett, mert az átalakított annotáció eltér a UD v2-től), három elemzőváltozatot (nagyobb rejtett réteg, nagyobb beágyazás, swap rendszer), valamint az ELTE DH korpusz (CC BY-SA 4.0) hozzáadását a taggerhez (a szakmai szövegen kissé rosszabb lett). Ára: a modell 95 MB (az 1.0 67 MB volt), a betöltés gyenge laptopon kb. 13 s az 1.0-s kb. 8 s helyett (ezért a tartós folyamat és az előbetöltés), a telepítő kb. 28 MB-tal nagyobb. Licenc: a UD Szeged tanítóadat miatt CC BY-NC-SA 4.0, vagyis a modell csak nem kereskedelmi, oktatási/kutatási célra használható; a teljes Szeged Treebankra (Csendes et al., Szegedi Tudományegyetem; UD-átirat: github.com/huspacy/huspacy-resources) a Szegedi Tudományegyetem saját felhasználási feltételei is vonatkoznak.
* **Mérések (mondatelemzés önmagában, új magyar modellel):** a három hosszú feladatkiíráson (`tools/nlp-run.js <szöveg> class --rubric N`) entitás 6/6, 5/7, 6/7 (régi modell: 6/6, 5/7, 5/7), kapcsolat 5/8, 1/9, 1/5 (régi: 4/8, 3/9, 1/5; a 2. szövegnél a régi találatok egy része véletlen egyezés volt, pl. `Klubvezeto` a klub-mintára); használati esetnél szereplő 3/3 mindenhol, funkció 8/10, 9/9, 5/8 (régi: 7/10, 7/9, 5/8; a v4 AI-modell 6–7 perc alatt: 6/10, 7/9). A 30 kézi teszt osztály- és használati eset példáin (12 db) az ékezetfüggetlen elem-F1 0,59 (osztály) és 0,67 (használati eset) (régi: 0,45 és 0,47); csak a magyar példákon osztály 0,50 → 0,67, használati eset 0,27 → 0,67. Az AI-modellé 0,65–0,73. Következtetés: rövid szövegre az AI teljesebb, a mondatelemzés gyors, átlátható vázlat és ellenőrző.
* **Szolgáltatók** (`main.js: aiComplete`): `uml` (helyi llama-server, OpenAI-kompatibilis `/chat/completions`, streamelve, `temperature 0`, `max_tokens 700`, GBNF-nyelvtannal), `openai` (tetszőleges kompatibilis végpont), `anthropic` (`/v1/messages`), `none`.
* **Helyi modell:** `findLocalModel` az alábbi mappákban keres `llama-server(.exe)`-t és a legújabb `uml-*.gguf`-ot: beállított mappa → `<userData>/uml-model` → `~/.modelio/5.4/uml-model`. `ensureLocalServer` csak `localhost`-ra indít (`-c 4096 -t <magok-1>`, naplója `<userData>/llama-server.log`), a `/health` végpontot várja (max. 120 s), kilépéskor leállítja.
* A hívás a fő folyamatban fut (nincs CORS, a kulcs nem kerül a rendererbe); az eredmény mindig **előnézeten** megy át, a felhasználó javíthatja.

## 9. Fő folyamat, IPC, biztonság

**`window.native` API** (preload):

| Metódus | IPC csatorna | Leírás |
|---|---|---|
| `openFile()` / `readFile(path)` | `file:open` / `file:read` | megnyitás párbeszéddel / útvonalról → `{path, text}` |
| `saveFile(path, text, suggest)` | `file:save` | mentés; `path` nélkül „Mentés másként” párbeszéd |
| `exportFile({kind,name,data,width,height})` | `file:export` | `png` (dataURL), `svg`/`txt` (szöveg), `pdf` (SVG → PDF) |
| `getSettings()` / `setSettings(s)` | `settings:get/set` | beállítások (a kulcs `__keep__` értékkel marad változatlan) |
| `aiStatus()` / `aiComplete(system,user,kind)` | `ai:status` / `ai:complete` | `{ok,text,finish}` / `{ok:false,error}`; `kind` a diagramtípus (a nyelvtan kiválasztásához) |
| `nlpParse(text, lang)` / `nlpStatus()` | `nlp:parse` / `nlp:status` | mondatelemzés: `{ok, conllu}` / `{ok:false,error}`; `lang`: `hu` vagy `en` |
| `setDirty(bool)` | `dirty` | bezáráskor megerősítés |
| `appInfo()` | `app:info` | verzió |
| `onMenu(cb)` | `menu` (main → renderer) | a natív menü parancsai |

**Biztonság:** `contextIsolation: true`, `nodeIntegration: false`; szigorú CSP (`default-src 'self'`; nincs inline script, nincs külső betöltés); külső linkek az alapértelmezett böngészőben nyílnak (`setWindowOpenHandler`); az AI-szerver csak `localhost`; a beállításfájl `0600` jogú; az API-kulcs soha nem kerül projektfájlba. AppImage-ben a Chromium sandbox ki van kapcsolva (nincs SUID-segédprogram; Ubuntu 24.04+ a felhasználói névtereket korlátozza) – az alkalmazás kizárólag helyi tartalmat tölt be. A `.deb` a sandboxot használja.

**Menü:** a natív menü csak parancsazonosítókat küld (`send('save')` stb.); a gyorsbillentyűk közül csak azok vannak menü-gyorsítóként deklarálva, amelyek nem ütköznek a szövegmezők saját billentyűivel (Ctrl+Z/C/V…): ezeket a renderer kezeli, ha nem szövegmezőben van a fókusz.

## 10. Építés és kiadás

```bash
npm install
node node_modules/electron/install.js    # ha az npm letiltotta a telepítési szkripteket
npm start                                 # fejlesztői futtatás
npm run selftest                          # önteszt
npm run dist:win                          # dist/UML-Studio-Setup-*.exe, UML-Studio-Portable-*.exe
npm run dist:linux                        # dist/*.AppImage, *.deb (Linuxon)
```
* A csomagolás beállítása a `package.json` `build` mezőjében van (NSIS felhasználói telepítő `oneClick: false`, `perMachine: false`; `portable`; AppImage; deb a futásidejű függőségekkel; `.umlproj` fájltársítás, MIME-típus).
* **Mondatelemző:** a `nlp/` mappa (`win/udpipe.exe`, `linux/udpipe`, `models/*.udpipe`, licencek) `extraResources`-ként kerül a csomagba (`resources/nlp/bin`, `resources/nlp/models`); a telepítő kb. 85 MB-tal nagyobb. A fájlok forrása: UDPipe 1.2.0 kiadás (github.com/ufal/udpipe), az angol modell a LINDAT „Universal Dependencies 2.5 Models for UDPipe” gyűjteményből (hdl.handle.net/11234/1-3131), a magyar saját tanítás (lásd fent és `nlp/README.txt`).
* **Ikon:** `build/make-icon.js` külső függőség nélkül generálja az `icon.png`/`icon.ico` fájlt.
* **Windows:** rövid útvonalon építsd (lásd 14. fejezet). Aláírás nincs beállítva (`signAndEditExecutable` az alapértelmezett, tanúsítvány nélkül kihagyja).
* **Linux:** a deb/AppImage Linuxon épül (a Debian-szerveren készült); a deb a `/opt/UML Studio` alá települ, `uml-studio` paranccsal.
* **Kiadás:** `gh release create vX.Y.Z` a négy csomaggal és a `SHA256SUMS.txt` fájllal (a fájlok 2 GB alatt vannak).

Verziófrissítéskor: `package.json` `version`, a README és a dokumentációk verziószáma, majd új tag.

## 11. Tesztelés

Részletes terv és ellenőrzőlista: [`TESZTELESI-TERV.md`](TESZTELESI-TERV.md). Röviden:

* **`--selftest`** (`npm run selftest`): a valódi alkalmazás ablakában (rejtett ablak, `capturePage`) lefut: indulás hibamentessége, minta projekt (5 diagram), mentés/megnyitás körút a fájlrendszeren át, mind az 5 diagram PDF- és SVG-exportja, JS-hibák hiánya; opcionálisan (`SELFTEST_AI=1`) valódi AI-generálás a helyi modellel. Környezeti változók: `SELFTEST_DIR` (kimenet), `SELFTEST_SHOTS` (képernyőképek).
* Az önteszt része az **akadálykerülés** (egy harmadik osztály a kapcsolat közepére kerül, egyenes és derékszögű stílusban is ellenőrizzük, hogy az új útvonal nem metszi) és a **mondatelemzés** a valódi párbeszédablakon át (magyar osztálydiagram, angol használati eset; a UDPipe valódi futtatásával). `SELFTEST_AI_DIALOG=<szöveg.txt>`: az AI-gomb a párbeszédben, valódi helyi modellel (hosszú szövegnél a kitalált osztályok szűrésével együtt).
* Az önteszt `G…` lépései a modellezési bővítéseket a valódi ablakban ellenőrzik: tagtáblázat típusválasztással és hibajelzéssel, műveletellenőrzés, végenkénti aggregáció, derékszögű szakasz húzása egérrel, fragmens-operandusok, üzenet–művelet kötés, sáv és fork/join forgatása, új elemfajták. Node-tesztek: `tests/members.test.js` (tagnyelvtan, típusellenőrzés, átnevezés, `orthoManual`).
* Az önteszt `I…` lépései (1.7.0): a tanári visszajelzés pontjai valódi egéreseményekkel (paraméterek egyenként, automatikus válasz, `seq`, `create`, a doboz méretezése, önhívás, átmenet három mezője, régiók, őrfeltétel zárójele, pinek és objektumfolyam színe). A `SELFTEST_SHOTS` mappába képernyőképeket is ment.
* **Modelio-próba (1.7.0):** az exportált XMI-t a Modelio 5.4.1 saját cserefelülete (`IExchangeService`) importálta, majd visszaexportálta; ennek kimenete a `tests/fixtures/modelio-5.4.1-export.xmi` mintafájl. A Modelio az egész importot elveti, ha egy `InteractionUse` cél nélküli, vagy ha egy életvonal létrehozása nem az életvonal első eseménye; az export ezekre figyel.
* Az önteszt `H…` lépései (1.6.0): XMI-export és -import a menün át (fájl-párbeszéd helyettesítve), az Ellenőrzés panel (új hiba megjelenik, kattintásra kijelöl, a panel elrejthető), statikus / absztrakt tag megjelenése és a jelölőnégyzet, interfész-szabályok, átívelés be/ki, alállapotgép új hivatkozott diagrammal, szereplő szerepe, új paletta-elemek. Node-tesztek: `tests/validate.test.js` (minden diagramtípus szabályai, tagmódosítók, átívelés), `tests/xmi.test.js` (XML-olvasó, export szerkezete, oda-vissza út elrendezéssel, elrendezés nélküli import, kézzel írt Modelio-szerű bemenet, hibás bemenet).
* **`--docshots`** (`DOCSHOTS_DIR`): a felhasználói dokumentáció képernyőképei.
* **Szintetikus eseményes tesztek** a fejlesztés alatt (a böngészőpanelben, statikus szerverrel): elem-/kapcsolatlétrehozás minden diagramtípuson, húzás, átméretezés, igazítás, másolás/törlés/visszavonás, tiltott kapcsolások elutasítása.
* **Csomagellenőrzés:** a Windows telepítő csendes telepítése/eltávolítása és a telepített program önesztje; a hordozható exe önesztje; a Linux deb telepítése és a deb/AppImage önesztje Xvfb alatt (Debian 13).

## 12. Bővítés

**Új elemfajta:** (1) `model.js`: `NODE_KINDS` bejegyzés (`label, w, h`, `fixed/free/back`), a `PALETTE`-be felvétel a megfelelő diagramtípusnál, alapértelmezett mezők a `makeNode`-ban, szükség esetén `NAME_BASE`; (2) `render.js`: `layoutNode` (méret) és `drawNode` (rajz) ág, ha nem téglalap, a `shapeOf` is; (3) `icons.js`: ikon; (4) `props.js`: az elem mezői; (5) `editor.js` `INLINE_FIELD`: a helyben szerkesztett mező; (6) `dsl.js`, ha szöveges alakja is legyen; (7) `canConnect` szabályok.

**Új kapcsolatfajta:** `EDGE_KINDS`, `PALETTE.edges`, `render.js` (`DASHED`, `endStyles`, esetleg `edgeLabelText`), `icons.js`, `canConnect`, DSL-ben a jelölés.

**Új diagramtípus:** `TYPE_NAMES`/`TYPE_ORDER`/`PALETTE`, `canConnect` ág, `autoLayout` irány, DSL elemző + kiíró, minta a `describe.js`-ben, `CHIP` jelölés az `app.js`-ben.

## 13. Ismert korlátok és továbbfejlesztési lehetőségek

* Saját fájlformátum; a Modelio-csere XMI-n át működik. Az XMI-import az idegen fájl elrendezését nem ismeri (az XMI nem tartalmazza), ezért automatikusan rendez; a Modelio `.exml` projektformátuma nem olvasható. Az asszociációs osztály XMI-ben külön osztály + asszociáció (nem `uml:AssociationClass`).
* Közös modellelemek (több diagramon ugyanaz az osztály) és a hozzá tartozó konzisztenciaellenőrzés hiányzik.
* Nincs objektum-, kommunikációs, komponens- és telepítési diagram, nincs kódgenerálás.
* Az akadálykerülő útvonalak egymást nem kerülik (két kerülő vonal futhat egymás mellett vagy keresztezheti egymást), és a feliratokat sem; nagyon sűrű gráfoknál kézi igazítás kell.
* A mondatelemzés magyar modellje (saját tanítás, UDPipe 1) pontosabb a korábbinál, de a mondatrész-elemzés (LAS 73%) még téved, főleg hosszú, összetett mondatokban; ilyenkor egy-egy kapcsolat vagy művelet kimarad vagy rossz helyre kerül. A magyar modell nagy (95 MB, kb. 310 MB memória betöltve), az első elemzés a betöltés miatt néhány másodperc. Pontosabb elemző (UDPipe 2, HuSpaCy) Python- és GPU-függő, ezért nem került be.
* Teljes újrarajzolás minden változásnál – több ezer elemnél virtualizálni kellene.
* A telepítők nincsenek aláírva.
* Az AI-generálás hosszú szabad szövegnél hiányos lehet (a modell korlátja, lásd `modelio-plugin/`).

## 14. Tanulságok a fejlesztésből

* **Windows és a hosszú útvonal:** az Electron 260 karakternél hosszabb elérési útról **nem indul** (néma kilépés 1-es kóddal, naplók nélkül). Fejlesztéshez és építéshez rövid mappát használj. A junction/`subst` nem segít, valódi rövid útvonal kell.
* **`ELECTRON_RUN_AS_NODE`:** ha ez a környezeti változó be van állítva (pl. más Electron-alapú eszköz környezetében), az `electron.exe` Node-ként indul – töröld indítás előtt.
* **npm és a telepítési szkriptek:** újabb npm letilthatja az Electron `postinstall` lépését; ilyenkor `node node_modules/electron/install.js`.
* **Fókuszlopás:** egérkattintásra a böngésző a `mousedown` alapműveleteként az `<svg>`-re teszi a fókuszt, ami elvette a frissen megnyitott helyben-szerkesztő mezőtől; megoldás: `preventDefault` az eszközös kattintásokon.
* **Két build egyszerre** ugyanabba a `dist` mappába összeakad (a csomagoló törli az átmeneti fájlokat) – egyszerre csak egy építést indíts.
* **GUI-alkalmazás kimenete:** a Windows-os `electron.exe` konzolkimenete nem megbízható; az önteszt ezért fájlba írja az eredményt.

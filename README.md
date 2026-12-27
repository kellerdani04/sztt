# UML Studio

**Önálló, Windows és Linux alatt futó UML-szerkesztő – a Modelio egyszerűsített, saját fejlesztésű alternatívája, a szoftvertechnológia tárgyban tanult 5 diagramtípussal.**
*A standalone, cross-platform UML editor (class, use case, state machine, sequence, activity) that can replace Modelio for everyday modelling – with optional text-to-diagram generation by a local AI model.*

| Osztálydiagram | Használati eset diagram |
|---|---|
| ![osztály](docs/screenshots/class.png) | ![use case](docs/screenshots/usecase.png) |
| **Állapotgép** | **Szekvencia** |
| ![állapot](docs/screenshots/state.png) | ![szekvencia](docs/screenshots/sequence.png) |
| **Aktivitás** | |
| ![aktivitás](docs/screenshots/activity.png) | |

## Mit tud?

* **Öt diagramtípus teljes szerkesztője** (vászon, paletta, dupla kattintásra nyíló tulajdonságablak, modellfa):
  * *Osztály*: osztály, absztrakt osztály, interfész, enum (literálokkal), adattípus («dataType», típusként választható), csomag (keret, a benne lévő osztályokat viszi; függőség húzható hozzá), attribútumok/műveletek táblázatban szerkesztve, ellenőrzéssel (név, típus, multiplicitás), a műveletek paraméterei egyenként, típuslistával, és típusválasztással – a projekt saját osztályai is típusok –, öröklés, megvalósítás, függőség, asszociáció, aggregáció, kompozíció (a két végen külön-külön), multiplicitás, szerepnév, navigálhatóság, asszociációs osztály, n-áris asszociáció (rombusz), kényszer (`{…}`), megjegyzés, statikus (aláhúzott) és absztrakt (dőlt) tagok; osztály és interfész között csak megvalósítás húzható.
  * *Használati eset*: szereplő (elsődleges / másodlagos szereppel), használati eset, rendszerhatár, kiterjesztési pontok (az `extend` ezekre hivatkozhat), asszociáció (mindkét végén multiplicitással, pl. „legalább két őr”: `2..*`), `include`, `extend`, általánosítás.
  * *Állapotgép*: állapot (belső tevékenységekkel), összetett állapot (alállapotokkal, párhuzamos régiókkal), belépési és kilépési pont, előzmény (H) és mély előzmény (H*), megszakítás (terminate), kezdő-/végpont, döntés, fork/join sáv, átmenetek (esemény, őrfeltétel és akció külön mezőben), önátmenet, alállapotgép-állapot (egy másik állapotgép-diagramra hivatkozik, megnyitható).
  * *Szekvencia*: életvonalak (doboz vagy szereplő-pálcikaember), szinkron (automatikus válasznyíllal)/aszinkron/válasz/létrehozás/megszüntetés üzenetek (a létrehozás nyila az objektumba fut, a megszüntetett életvonal X-szel végződik), önüzenet, húzással méretezhető végrehajtási dobozok, kombinált fragmensek (`alt`, `opt`, `loop`, `par`, `seq`, …; több operandussal). Az életvonal az osztálydiagram egy osztályához, az üzenet annak egy műveletéhez köthető; a `ref` fragmens egy másik szekvenciadiagramra hivatkozik.
  * *Aktivitás*: akció, viselkedéshívás, bemeneti/kimeneti/érték-pin (az akció keretére tapad), adattár, jelküldés, eseményfogadás, időesemény, döntés/összefuttatás, fork/join, kezdő-/végpont, folyamat vége, objektum, objektumfolyam, sáv (partíció; függőleges vagy vízszintes), megszakítható régió villámos megszakító éllel, központi puffer, aktivitásparaméter, kiterjesztési régió kiterjesztési csomópontokkal, kivételkezelő él, folyam súlya (`{weight=3}`); a viselkedéshívás egy aktivitásdiagramra hivatkozhat. A sáv és a fork/join 90°-kal forgatható.
* **Szerkesztés**: húzás, átméretezés, többszörös kijelölés, gumikeret, igazítás, rács, nagyítás/mozgatás, másolás/kivágás/beillesztés/duplikálás, korlátlan visszavonás/újra, helyben átnevezés (`F2`), tulajdonságok dupla kattintásra (mint a Modelio-ban), derékszögű (szakaszonként húzható) vagy egyenes (töréspontos) vonalstílus, a hibás osztálytagok és üzenetek piros jelzése a vásznon, a párhuzamos élek szétválasztása; a vonalak kikerülik az útjukba tett elemeket, a kereszteződésnél ívvel átugorják egymást.
* **Ellenőrzés panel**: a modell UML-szabályainak folyamatos ellenőrzése az összes diagramon (pl. öröklési kör, absztrakt művelet nem absztrakt osztályban, meg nem valósított interfészművelet, elérhetetlen állapot, zsákutca, őrfeltétel nélküli döntés, válasz hívás nélkül); kattintásra a hibás elemhez ugrik. Hibás kapcsolást nem enged (pl. enum öröklése, kezdőpontba vezető él).
* **Projektek**: egy projektfájlban tetszőleges számú diagram; mentés/megnyitás (`.umlproj`, olvasható JSON), legutóbbi fájlok, nem mentett változás figyelmeztetés, automatikus munkamenet-mentés.
* **Export**: PNG, SVG (vektoros), PDF, valamint a diagram tömör szöveges alakja.
* **XMI-csere a Modelio-val**: a teljes projekt exportálható UML2 XMI 2.1 formátumba (a Modelio XMI-importjával megnyitható), és a Modelio (vagy más UML2-eszköz) XMI-fájlja importálható – osztályok, használati esetek, állapotgépek, aktivitások és interakciók, automatikus elrendezéssel.
* **Automatikus elrendezés** (rétegzett, baricentrikus) – a tanult diagramtípusokra külön finomítva.
* **Mondatelemzés** (AI nélkül, az első elemzés néhány másodperc, utána ~1 s alatt): magyar vagy angol szövegből a beépített nyelvi elemző (UDPipe) szófajai és mondatrészei alapján javasol osztály- vagy használati eset diagramot (főnév → osztály, melléknév → attribútum, ige → művelet; Abbott-módszer), színezett szöveggel és jelölőnégyzetes válogatással.
* **Diagram leírásból** (opcionális): magyar vagy angol szabad szövegből, vagy Java kódból (szekvencia) készít diagramot a gépen futó, erre finomhangolt UML-modellel (Qwen3.5-4B + LoRA, llama.cpp). Az előnézet szerkeszthető, a leírás nem hagyja el a gépet. OpenAI-kompatibilis (Ollama, LM Studio) és Anthropic API is beállítható. AI nélkül is teljes értékű az alkalmazás – a szöveges formátum kézzel is írható.

## Dokumentáció

| Dokumentum | Tartalom | Formátum |
|---|---|---|
| [Felhasználói dokumentáció](docs/FELHASZNALOI-DOKUMENTACIO.md) | telepítés, a felület, mind az 5 diagramtípus használata, mentés, export, „Diagram leírásból”, billentyűk, hibaelhárítás | [PDF](docs/pdf/UML%20Studio%20-%20Felhasznaloi%20dokumentacio.pdf) |
| [Fejlesztői dokumentáció](docs/FEJLESZTOI-DOKUMENTACIO.md) | architektúra, adatmodell és fájlformátum, megjelenítés, szerkesztő, elrendezés, szöveges formátum nyelvtana, AI-integráció, IPC és biztonság, építés/kiadás, bővítés | [PDF](docs/pdf/UML%20Studio%20-%20Fejlesztoi%20dokumentacio.pdf) |
| [Tesztelési terv és ellenőrzőlista](docs/TESZTELESI-TERV.md) | teststratégia, eddigi automatikus eredmények, kézi ellenőrzőlista, hibajegyzék-sablon | [PDF](docs/pdf/UML%20Studio%20-%20Tesztelesi%20terv.pdf) |

A PDF-ek újragenerálása: `npm run docs`; a dokumentáció képernyőképei: `electron . --docshots` (`DOCSHOTS_DIR=docs/img`).

## Megfelelés a kiírásnak

| Elvárás | Megoldás |
|---|---|
| Modelio-klón, ami a Modelio helyett is használható | önálló asztali alkalmazás, a Modelio-tól függetlenül fut; hasonló felépítés (modellfa, paletta, vászon, dupla kattintásra nyíló tulajdonságablak) |
| a tárgyból tanult 5 diagram | osztály, használati eset, állapotgép, szekvencia, aktivitás – mindegyikhez teljes szerkesztő |
| Windows és Linux | Windows 10/11: telepítő + hordozható exe; Linux: `.deb` és AppImage. Tesztelve: Windows 11, Debian 13 (Xvfb alatt) |
| mentés | `.umlproj` projektfájl (több diagram egy fájlban), automatikus munkamenet-mentés, export PNG/SVG/PDF |
| „stb.” | visszavonás/újra, másolás, igazítás, automatikus elrendezés, szabálysértő kapcsolások tiltása, szöveges forma, AI-generálás leírásból |

**Korlátok (őszintén):** a projektfájl formátuma saját (a Modelio-val XMI-n át cserélhető adat, a Modelio `.exml` projektformátuma nem olvasható; az importált diagramok elrendezése automatikus); az elemek diagramonként élnek (nincs közös modell több diagram között); nincs objektum-, komponens- és telepítési diagram; a telepítő nincs kódaláírással ellátva, ezért a Windows SmartScreen figyelmeztethet („További információ → Futtatás mindenképp”).

## Telepítés

Töltsd le a legfrissebb kiadást a **Releases** oldalról:

| Rendszer | Fájl | Telepítés |
|---|---|---|
| Windows 10/11 | `UML-Studio-<verzió>-win-x64.exe` | Next → Next → Finish (felhasználói telepítés, admin jog nélkül) |
| Windows (hordozható) | `UML-Studio-<verzió>-win-x64.exe` (portable) | nem kell telepíteni, futtasd |
| Debian / Ubuntu | `UML-Studio-<verzió>-linux-amd64.deb` | `sudo apt install ./UML-Studio-*.deb` |
| Bármely Linux | `UML-Studio-<verzió>-linux-x86_64.AppImage` | `chmod +x UML-Studio-*.AppImage && ./UML-Studio-*.AppImage` |

A `.umlproj` fájlokhoz a telepítő társítja az alkalmazást (dupla kattintás megnyitja).

### A „Diagram leírásból” funkció helyi modellje (opcionális)
A helyi AI-modell (llama.cpp + `uml-*.gguf`, ~2,7 GB) a [`modelio-plugin/`](modelio-plugin/README.md) telepítőjével kerül a gépre (`~/.modelio/5.4/uml-model`), onnan az alkalmazás automatikusan megtalálja; más mappa a *Súgó → AI beállítások* ablakban adható meg. Felhős szolgáltatóhoz API-kulcs kell (ugyanitt).

## Forrásból futtatás / építés
```bash
npm install
npm start                # fejlesztői indítás
npm run selftest         # önteszt (betöltés, minta projekt, mentés/megnyitás, PDF-export, képernyőképek)
npm run dist:win         # Windows telepítő + hordozható exe  -> dist/
npm run dist:linux       # AppImage + deb (Linuxon)         -> dist/
```
Követelmény: Node.js 20+. Windows alatt rövid útvonalon építs (a Chromium/Electron nem szereti a 260 karakternél hosszabb elérési utat).

## Használat röviden
1. **Új diagram** (fül melletti `+`) → típus kiválasztása; vagy **Diagram leírásból…** (`Ctrl+G`).
2. Elem: paletta → elem → kattintás a vászonra; átnevezés: `F2`.
3. Kapcsolat: paletta → kapcsolattípus → forrás elem → cél elem (szekvencián a forrás életvonalon a kattintás magassága adja az üzenet helyét).
4. Tulajdonságok: dupla kattintás az elemen / kapcsolaton (vagy kijelölés után `Enter`, illetve jobb kattintás → *Tulajdonságok…*); üres vásznon a diagram beállításai. a *Mentés* (`Ctrl+S`) `.umlproj` fájlt készít.

Billentyűk: `Del` törlés · `Ctrl+Z/Y` visszavonás/újra · `Ctrl+C/X/V/D` másolás/kivágás/beillesztés/duplikálás · `Ctrl+A` mind · `Ctrl+L` elrendezés · `Ctrl+0` illesztés · nyilak: mozgatás · `Ctrl`+görgő: nagyítás · `Szóköz`+húzás: mozgatás · `H` kéz mód, `A` kijelölés mód.

## A szöveges formátum
Ezt adja a modell, és a „Diagram leírásból” ablakban kézzel is szerkeszthető; a *Szöveges nézet* gomb a meglévő diagramot is ebbe alakítja:
```text
@class
abstract Szemely
  - nev : String
Vasarlo
  + rendelesLead() : Rendeles
interface Fizetheto
Vasarlo -> Szemely                  öröklés
Bankkartya ..|> Fizetheto           megvalósítás
Vasarlo [1] - [0..*] Rendeles : rendelesek      asszociáció multiplicitással
Rendeles *- Termek                  kompozíció   (o- aggregáció, ..> függőség)

@usecase     actor: A / usecase: B / A - B / B ..> C : include|extend
@state       state: A / [*] -> A / A -> B : esemény / B -> [*]
@sequence    participant: A / A -> B : üzenet / B --> A : válasz
@activity    action: A / decision: D / fork: F / [*] -> A / A -> D : [feltétel]
```

## Felépítés
```
main.js, preload.js     Electron fő folyamat: ablak, menü, fájlok, helyi AI-szerver, PDF-export
src/index.html, css/    felület
src/js/model.js         adatmodell, elemfajták, kapcsolat-szabályok, visszavonás
src/js/render.js        SVG-megjelenítés, élútvonalak (egyenes / derékszögű, párhuzamos élek szétosztása)
src/js/routing.js       akadálykerülő útvonalak (derékszögű A*, egyenes kerülőút)
src/js/nlp.js           mondatelemzés: CoNLL-U, Abbott-szabályok, AI-kimenet ellenőrzése
nlp/                    UDPipe 1.2 (Windows, Linux), saját magyar és UD 2.5 angol modell
fs-atomic.js            biztonsagos fajliras (megszakadt mentesnel az eredeti ep marad)
nlp-proc.js             tartós UDPipe-folyamat (a modell egyszer töltődik be)
tools/hu-parser/        a magyar elemzőmodell tanítóadatának előállítása (HuSpaCy-annotálás)
src/js/editor.js        vászon: kijelölés, húzás, átméretezés, élek, nagyítás, helyben szerkesztés
src/js/layout.js        automatikus elrendezés
src/js/dsl.js           szöveges formátum <-> diagram
src/js/describe.js      „Diagram leírásból” (AI + szöveges formátum)
src/js/props.js, app.js tulajdonságablak, modellfa, fülek, parancsok, export
src/js/validate.js      modell-ellenőrzés (Ellenőrzés panel)
src/js/xmi.js           XMI 2.1 import / export (Modelio-kompatibilis UML2)
docs/                   felhasználói és fejlesztői dokumentáció, tesztelési terv (+ PDF, képernyőképek)
modelio-plugin/         a korábbi Modelio-makrócsomag (leírásból diagram a Modelio-ban) és a modell tanító-szkriptjei
```
Futásidejű függőség nincs (a diagramszerkesztő saját kód); csak az Electron és az electron-builder fejlesztői függőség.

## Tesztelés
`npm run selftest`: az alkalmazás betölti a minta projektet, megnyit/ment, és mind az 5 diagramot PDF-be exportálja (a képernyőképek a `docs/screenshots` mappába kerülnek). Az elemek létrehozását, összekötését, húzását, átméretezését, igazítását, visszavonását és a szabálysértő kapcsolások elutasítását a fejlesztés alatt szintetikus egéreseményekkel ellenőriztem; az AI-generálás tesztje: `SELFTEST_AI=1 npm run selftest`.

## Licenc
MIT – lásd [LICENSE](LICENSE). Az AI-modell (Qwen3.5, Apache-2.0) és a llama.cpp (MIT) saját licencével érkezik. A beépített mondatelemző: UDPipe 1.2 (MPL 2.0); a nyelvi modellek (angol: Universal Dependencies 2.5 Models for UDPipe; magyar: saját tanítás a UD Hungarian-Szeged treebank és HuSpaCy-annotált szövegek alapján) CC BY-NC-SA 4.0 licencűek, csak nem kereskedelmi célra használhatók (`nlp/README.txt`).

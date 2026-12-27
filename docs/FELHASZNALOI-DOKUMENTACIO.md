# UML Studio – Felhasználói dokumentáció

Verzió: 1.7.3 · Nyelv: magyar · Platform: Windows 10/11, Linux (x86-64)

## Tartalom

1. [Bevezetés](#1-bevezetés)
2. [Telepítés és indítás](#2-telepítés-és-indítás)
3. [A felület áttekintése](#3-a-felület-áttekintése)
4. [Első lépések](#4-első-lépések)
5. [Szerkesztés: elemek](#5-szerkesztés-elemek)
6. [Szerkesztés: kapcsolatok](#6-szerkesztés-kapcsolatok)
7. [A diagramtípusok](#7-a-diagramtípusok)
8. [Több diagram, modellfa](#8-több-diagram-modellfa)
9. [Mentés, megnyitás, munkamenet](#9-mentés-megnyitás-munkamenet)
10. [Exportálás](#10-exportálás)
11. [Diagram leírásból (AI és szöveges formátum)](#11-diagram-leírásból-ai-és-szöveges-formátum)
12. [Billentyűparancsok](#12-billentyűparancsok)
13. [Hibaelhárítás](#13-hibaelhárítás)
14. [Korlátok](#14-korlátok)
15. [Függelék: a szöveges formátum leírása](#15-függelék-a-szöveges-formátum-leírása)

---

## 1. Bevezetés

Az **UML Studio** egy önálló UML-szerkesztő, amellyel a szoftvertechnológia tárgyban tanult öt diagramtípus rajzolható és menthető:

| Diagram | Mire jó |
|---|---|
| **Osztálydiagram** | a rendszer statikus szerkezete: osztályok, interfészek, enumok és kapcsolataik |
| **Használati eset diagram** | ki mit tud csinálni a rendszerrel (szereplők, használati esetek) |
| **Állapotgép diagram** | egy objektum életciklusa: állapotok és átmenetek |
| **Szekvenciadiagram** | objektumok üzenetváltása időrendben |
| **Aktivitásdiagram** | folyamatok, elágazások, párhuzamos ágak |

Az alkalmazás nem igényel internetet és nem igényel más programot (a Modelio-t sem). Egy projektfájlban több diagram is lehet. Opcionálisan a rendszer leírásából (magyar vagy angol szöveg, vagy Java kód) a program **diagramot is tud generálni**, a gépeden futó mesterséges intelligenciával; ez nélkül is teljes értékű a program.

---

## 2. Telepítés és indítás

### 2.1 Windows

Töltsd le a kiadás oldaláról a megfelelő fájlt:

* **`UML-Studio-Setup-1.7.3-win-x64.exe`** – telepítő. Indítás után: *Next → (telepítési mappa) → Install → Finish*. Rendszergazdai jog nem kell (a program a saját felhasználódnak települ). Létrejön az Asztal- és Start menü-parancsikon, és a `.umlproj` fájlokra duplán kattintva az UML Studio nyílik meg.
* **`UML-Studio-Portable-1.7.3-win-x64.exe`** – hordozható változat: nem kell telepíteni, bárhonnan futtatható (pl. pendrive-ról). Az első indítás néhány másodperccel tovább tart.

> **Figyelmeztetés a Windows SmartScreen-től.** A telepítők nincsenek (fizetős) kódaláírási tanúsítvánnyal ellátva, ezért a Windows „A Windows megvédte a számítógépét” üzenetet mutathat. Kattints a **További információ → Futtatás mindenképp** gombra. Az ellenőrző összegeket a kiadás `SHA256SUMS.txt` fájlja tartalmazza.

**Eltávolítás:** *Beállítások → Alkalmazások → UML Studio → Eltávolítás*. A projektfájljaid megmaradnak.

### 2.2 Linux

* **Debian / Ubuntu (`.deb`)**
  ```bash
  sudo apt install ./UML-Studio-1.7.3-linux-amd64.deb
  ```
  Ezután az alkalmazásmenüben „UML Studio” néven található, vagy terminálból: `uml-studio`. Eltávolítás: `sudo apt remove sztt-uml-studio`.
* **Bármely más Linux (AppImage)**
  ```bash
  chmod +x UML-Studio-1.7.3-linux-x86_64.AppImage
  ./UML-Studio-1.7.3-linux-x86_64.AppImage
  ```
  Ha az AppImage „FUSE” hibával nem indul, futtasd így: `./UML-Studio-*.AppImage --appimage-extract-and-run`.

### 2.3 Az első indítás

Üres projekt nyílik egy üres osztálydiagrammal. A vászon közepén lévő gombokkal rögtön betöltheted a **Minta projektet** (mind az 5 diagramtípusra egy kidolgozott példa), vagy kipróbálhatod a **Diagram leírásból…** funkciót.

![Üres projekt](img/01-ures-projekt.png)

---

## 3. A felület áttekintése

![A főablak](img/02-osztalydiagram.png)

| Terület | Szerepe |
|---|---|
| **Eszköztár** (felül) | Új / Megnyitás / Mentés, Vissza / Újra, Törlés, nagyítás, *Elrendezés*, vonalstílus, rács, *Diagram leírásból…*, *Szöveges nézet*, *Exportálás*, *AI beállítások*, *Súgó* |
| **Fülek** | a **megnyitott** diagramok (projekt megnyitásakor csak az utoljára nézett); a fül `×` gombja, a középső egérgomb vagy `Ctrl+W` bezárja a fület – a diagram a projektben marad, a bal oldali modellfából újra megnyitható; a `+ Új diagram` új diagramot hoz létre; jobb kattintás: bezárás, többi bezárása, összes megnyitása, átnevezés, duplikálás, törlés |
| **Modell** (bal oldal) | a projekt fája: diagramok és bennük az elemek; kattintás egy elemre kijelöli a vásznon |
| **Ellenőrzés** (bal oldal, alul) | a modell UML-szabályainak ellenőrzése az **összes** diagramon, folyamatosan frissül (lásd 7.6); kattintás egy sorra megmutatja és kijelöli az elemet; a panel címére kattintva elrejthető |
| **Paletta** (bal közép) | a diagramtípushoz tartozó elemek és kapcsolatok; a *Kijelölés* a normál állapot; a szélessége a leghosszabb névhez igazodik, a jobb szélénél húzva állítható, ott dupla kattintásra visszaáll |
| **Vászon** (közép) | itt rajzolsz; rács, nagyítás, mozgatás |
| **Tulajdonságok** (ablak) | dupla kattintásra nyílik (mint a Modelio-ban): az elem, a kapcsolat vagy – üres vásznon – a diagram beállításai |
| **Állapotsor** (alul) | elemek száma, kijelölés |

A felső menüsor (Fájl, Szerkesztés, Diagram, Nézet, Súgó) ugyanezeket a parancsokat tartalmazza, a gyorsbillentyűkkel együtt.

---

## 4. Első lépések

1. **Új diagram:** kattints a fülsor végén a `+ Új diagram` fülre (vagy `Ctrl+T`), válaszd ki a típust, add meg a nevet.

   ![Új diagram](img/11-uj-diagram.png)

2. **Elem létrehozása:** válassz a palettáról egy elemet (pl. *Osztály*), majd kattints a vászonra. Az elem a kattintás helyén jelenik meg, és rögtön beírhatod a nevét; **Enter** rögzíti, **Esc** elveti.
3. **Kapcsolat létrehozása:** válaszd a paletta egyik kapcsolatát (pl. *Általánosítás*), kattints a **kezdő** elemre, majd a **cél** elemre.
4. **Szerkesztés:** dupla kattintás az elemen: megnyílik a tulajdonságablaka (kijelölés után `Enter`, vagy jobb kattintás → *Tulajdonságok…* is megnyitja). A változások azonnal látszanak a diagramon; *Bezárás*, `Enter` vagy `Esc` zárja be (a beírt érték megmarad).
5. **Mentés:** `Ctrl+S`, a program `.umlproj` fájlt készít.

> Tipp: a paletta eszköze egy elem/kapcsolat felvétele után automatikusan visszavált *Kijelölés*re. Ha több egyforma elemet szeretnél egymás után, tartsd lenyomva a **Shift** billentyűt a kattintáskor. **Esc**: az eszköz megszakítása.

---

## 5. Szerkesztés: elemek

### Kijelölés
* Kattintás az elemre; **Shift+kattintás** hozzáad / elvesz a kijelölésből.
* Üres helyen húzva **gumikeret** jelenik meg, a benne lévő elemek kijelölődnek.
* `Ctrl+A`: mindent kijelöl. **Esc**: megszünteti a kijelölést; húzás közben visszavonja a húzást.

![Kijelölt elem és tulajdonságai](img/03-elem-tulajdonsagai.png)

### Mozgatás és átméretezés
* Mozgatás: húzd az elemet; a nyilak 10 képpontot mozgatnak, **Shift+nyíl** 1 képpontot.
* Átméretezés: kijelölt elem sarok- és oldalpontjainak húzása. Az elem nem lesz kisebb a tartalmánál (pl. az osztály a szövegei miatt); a keretek (rendszerhatár, sáv, fragmens) és a fork/join sáv szabadon méretezhetők.
* A **keretek** (rendszerhatár, partíció, fragmens) mozgatáskor magukkal viszik a teljesen bennük lévő elemeket.
* A *Rács és igazítás* (eszköztár: **Rács**) bekapcsolt állapotában az elemek 10 képpontos rácshoz igazodnak.

### Átnevezés
**F2** kijelölt elemnél (vagy jobb kattintás → *Átnevezés*): a név helyben szerkeszthető. Megjegyzésnél a szöveg többsoros (`Ctrl+Enter` rögzít), a fragmensnél az őrfeltétel szerkeszthető. Az osztályok tagjait a **dupla kattintásra** nyíló tulajdonságablakban kell szerkeszteni.

### Másolás, törlés, igazítás
* **`Ctrl+C` / `Ctrl+X` / `Ctrl+V`**: másolás, kivágás, beillesztés (a kijelölt elemek és a köztük lévő kapcsolatok). **`Ctrl+D`**: duplikálás.
* **`Del`**: a kijelölés törlése (az elemhez tartozó kapcsolatokkal együtt).
* Több elem kijelölésekor jobb kattintással (helyi menü) vagy a tulajdonságablakban **igazítás** (balra, jobbra, középre, felülre, alulra) és **egyenletes elosztás** érhető el.

![Többszörös kijelölés](img/05-tobbszoros-kijeloles.png)

### Nagyítás, mozgatás a vásznon
* `Ctrl` + görgő: nagyítás az egérmutatónál; a `+` / `−` gombok és billentyűk is. **Illesztés** (`Ctrl+0`): az egész diagram látszik.
* Mozgatás: görgő, **középső egérgomb** húzása, vagy **Szóköz + húzás**.
* **Kéz mód:** a `H` billentyű (vagy a paletta *Kéz* gombja) után a vászon bal egérgombbal húzható, az elemek nem mozdulnak el. Az `A` billentyű (vagy a *Kijelölés* gomb, `Esc`) visszavált kijelölés módba.

### Visszavonás
`Ctrl+Z` / `Ctrl+Y` (vagy az eszköztár gombjai): korlátlan visszavonás és újra, minden szerkesztési lépésre, a projekt összes diagramjára.

---

## 6. Szerkesztés: kapcsolatok

![Kapcsolat felvétele](img/06-kapcsolat-eszkoz.png)

**Létrehozás:** kapcsolat kiválasztása a palettán → kattintás a kezdő elemre (zöld keret jelzi) → kattintás a célelemre. Ha a kapcsolat nem érvényes, a program piros üzenetben megmondja az okát, és nem hozza létre.

**Szerkesztés:** kattints duplán a kapcsolatra – a tulajdonságablakban módosítható a *fajtája*, a *felirata*, osztálydiagramon a két vég külön dobozban: *szerepnév*, *multiplicitás*, *aggregáció* (nincs / aggregáció / kompozíció) és *navigálhatóság* végenként – így a „vissza” irány is lehet aggregáció vagy kompozíció; használati eset diagramon a *multiplicitás* mindkét végén. Az **Irány megfordítása** gomb felcseréli a két véget. Felirat helyben: `F2`.

![Kapcsolat tulajdonságai](img/04-kapcsolat-tulajdonsagai.png)

**Vonalstílus** (diagramonként, a *Vonal:* gomb vagy a diagram tulajdonságai):
* **Derékszögű** (alapértelmezett): a vonalak vízszintes/függőleges szakaszokból állnak; az egy oldalra érkező kapcsolatok végpontjait és a párhuzamos éleket a program szétosztja, hogy ne fedjék egymást. **Az útvonal kézzel is alakítható:** jelöld ki a kapcsolatot, és húzd el valamelyik szakasz közepén lévő kis fogantyút (vízszintes szakaszt fel-le, függőlegeset jobbra-balra). A kézzel alakított vonal sarkain kis négyzet jelenik meg, ez mindkét irányban húzható. Ha ezután elmozdítasz egy elemet, a vonal vége követi, a kézzel beállított rész a helyén marad. Az automatikus útvonalhoz a tulajdonságablak vagy a jobb gombos menü *Útvonal visszaállítása* pontja, az összes vonalnál pedig az *Automatikus elrendezés* visz vissza. A vonal mindig azon az oldalon csatlakozik az elemhez, amerre halad: ha egy szakaszt az elemek fölé húzol, a vonal nem megy át rajtuk, hanem az aljukon, illetve a tetejükön köti össze őket.
* **Egyenes**: egyenes vonalak; a kapcsolatot **megfogva és elhúzva töréspont** keletkezik. A töréspont húzható, dupla kattintással törölhető (vagy a kapcsolat tulajdonságablakában: *Útvonal visszaállítása*).

**Nyíl áthelyezése másik elemre.** Jelöld ki a kapcsolatot, és húzd el a végén lévő kis kört (vagy fogd meg közvetlenül a nyílhegyet). Másik elemre vagy pinre ejtve a kapcsolat oda köt át: a zöld keret jelzi, hogy lehet, a piros, hogy ott szabálytalan lenne. Üres helyre ejtve minden marad. Ha egy vezérlési folyamot pinre vagy objektumra húzol, objektumfolyam lesz belőle. Ugyanazon az elemen a vonal vége a keret mentén elcsúsztatható; az elem közepére ejtve újra automatikus helyre kerül. A szekvenciadiagram üzeneteinek vége nem húzható át.

**Feliratok mozgatása.** A kapcsolat felirata (őrfeltétel, név), multiplicitása és szerepneve egérrel elhúzható. Az elhúzott feliratot szaggatott vonal köti a saját nyilához, és együtt mozog vele. Vissza az eredeti helyére: jobb kattintás a kapcsolaton, *Feliratok visszaállítása a vonalhoz*.

**Attribútumok típusa.** Ha egy attribútumnál nem adsz meg típust, a program `String` típust ír hozzá: `- nev` → `- nev : String`. A típus a beépítettek (`int`, `String`, `boolean`, …) és a projekt osztálydiagramjainak osztályai, interfészei, enumjai közül választható; gyűjtemény (`List<Hős>`, `Map<String, int>`) és tömb (`Hős[]`) is megadható.

**Sötét megjelenés.** A jobb felső ☾ / ☀ gomb vált, a *Nézet → Megjelenés* menüben a rendszer beállításának követése is választható (ez az alapértelmezés). Az exportált képek mindig világosak.

**Mentés biztonsága.** Mentéskor a program előbb ideiglenes fájlba ír, és csak a kész fájlt teszi az eredeti helyére. Az újraindítás után visszaállított, nem mentett munka továbbra is nem mentettnek számít, ezért a program rákérdez, mielőtt eldobná. Hibás projektfájl megnyitásakor a nyitott projekt marad meg.

**A vonalak kikerülik az elemeket.** Ha egy elemet egy kapcsolat vonalára teszel (vagy a vonal útjába húzod), a vonal magától kitér, és az elem körül fut tovább, így egyértelmű marad, mit köt össze. Ez mindkét vonalstílusban működik, húzás közben élőben. A kerülő vonal mindkét stílusban derékszögben törik meg, a legkevesebb töréssel. Ha ugyanazt a két elemet több vonal köti össze, ezek külön sávban, egymás mellett vagy az elem két oldalán futnak, nem fedik és nem keresztezik egymást. Ha egy egyenes vonalnak kézi töréspontjai vannak, azokat a program megtartja, és csak a töréspontok közötti szakaszokat vezeti az elemek sarkai mellett. Ha két elem egymásba lóg, nincs kerülőút; ilyenkor a vonal egyenesen halad.

![A vonal kikerüli a közé tett osztályt](img/06b-vonalkerules.png)

**Mely kapcsolások tiltottak?** (a program ezeket visszautasítja)

| Diagram | Szabály |
|---|---|
| Mind | megjegyzést csak *megjegyzés-kapcsolat* köthet más elemhez; keretet (rendszerhatár, sáv, fragmens) nem lehet kapcsolni |
| Osztály | öröklés/megvalósítás önmagára nem; a megvalósítás célja csak interfész lehet; enum nem vehet részt öröklésben |
| Használati eset | az általánosítás azonos fajtájú elemek között (szereplő–szereplő, eset–eset) lehet; `include`/`extend` csak használati esetek között; az asszociáció szereplő és használati eset között |
| Állapotgép | kezdőpontba nem vezethet, végpontból nem indulhat átmenet |
| Szekvencia | üzenet csak életvonalak között |
| Aktivitás | kezdőpontba nem vezethet él, végpontból nem indulhat; önmagába nem vezethet; objektumfolyam egyik vége objektum legyen |

---

## 7. A diagramtípusok

### 7.1 Osztálydiagram

**Elemek:** Osztály, Interfész, Enum, **Adattípus**, **Csomag**, **N-áris asszociáció**, **Kényszer**, Megjegyzés. Az adattípus («dataType») attribútumokat és műveleteket kaphat, és a többi osztály tagjainál típusként választható (pl. `- ar : Penz`). Az n-áris asszociáció rombusz: három vagy több osztályt köt össze, a rombuszhoz osztályból csak asszociáció húzható. A kényszer kapcsos zárójelben megjelenő feltétel (pl. `{ar > 0}`), megjegyzés-kapcsolattal köthető az elemekhez. A csomag fülös keret: a belehúzott osztályok hozzá tartoznak, a csomag mozgatásakor vele mozognak. Csomagok (vagy osztály és csomag) között csak függőség húzható, a felirata pl. `«import»` vagy `«use»`. Egy osztály *Fajta* mezőjével osztály, interfész és enum között válthatsz; az *Absztrakt?* mező dőlt nevű absztrakt osztályt eredményez; a *Sztereotípia* mező `«…»` jelölést ad.

**Statikus és absztrakt tag:** a tagok sorában a *static* jelölő **osztályszintű** (statikus) attribútumot vagy műveletet jelöl – a diagramon **aláhúzva** jelenik meg –, az *abstract* jelölő (csak műveletnél) **absztrakt műveletet**: ez **dőlt betűvel** látszik, és az osztálynak is absztraktnak kell lennie (különben az Ellenőrzés hibát jelez). Szöveges módban ugyanez a sor végén: `+ letrehoz() : Alakzat {static}`, `+ terulet() : double {abstract}`.

**Attribútumok és műveletek** – az osztály tulajdonságablakában (dupla kattintás), **táblázatban**: soronként láthatóság, név, típus (legördülő javaslatlista: beépített típusok és a projekt osztályai), multiplicitás, kezdőérték; műveletnél paraméterek és visszatérési típus. A ↑ ↓ gombok sorrendeznek, a ✕ töröl, a *+ Új attribútum / + Új művelet* új sort ad – a Modelio-hoz hasonlóan azonnal alapnévvel (`attribute1`, `operation1`), így a láthatóság vagy a típus átnevezés előtt is beállítható, a sor nem vész el. A program minden sort ellenőriz: érvénytelen név, ismeretlen típus (pl. elgépelt osztálynév), hibás multiplicitás (`5..2`), ismétlődő tag vagy paraméter, típus nélküli paraméter. A hibás sor piros keretet és magyarázatot kap, az osztályon a vásznon piros **!** jel jelenik meg (a jelzés nem akadályozza a mentést). Egy osztály átnevezésekor a rá hivatkozó típusok (attribútum, paraméter, visszatérési típus, életvonal) is átíródnak.

A *Szövegként* kapcsolóval a tagok szövegesen is írhatók, **soronként egy tag**:

```text
- nev : String            (attribútum)
- kor : int
+ szamol(a : int) : int   (művelet)
# vedett()                (védett)
~ csomagszintu()          (csomag láthatóság)
```
A sor eleji jel a láthatóság: `+` publikus, `-` privát, `#` védett, `~` csomag. Enumnál a „Literálok” mezőbe soronként egy literál kerül.

**Művelet paraméterei:** a művelet sorában a zárójelek közti gomb (*+ paraméter…*, vagy a meglévő paraméterek listája) kinyitja a paraméterek táblázatát. Minden paraméter külön sor: irány (`in`, `out`, `inout`), név, **típus listából** (alaptípusok, a projekt saját típusai, gyűjtemények; az *Egyéb…* ponttal bármi beírható) és alapérték. A sorrend a nyilakkal állítható.

![Paraméterek szerkesztése](img/18-parameterek.png)

**Kapcsolatok:** asszociáció, aggregáció (üres rombusz a *egész* oldalán), kompozíció (tele rombusz), általánosítás (öröklés: *gyerek → szülő*), megvalósítás (osztály → interfész), függőség. Osztály és interfész között **csak megvalósítás** húzható (általánosítás nem), interfész csak interfésztől örökölhet, és interfész nem valósíthat meg interfészt – a program az ilyen kapcsolást elutasítja, és megmondja, mi a helyes. Az asszociáció-jellegűeknél megadható multiplicitás (pl. `1`, `0..*`), szerepnév és navigálhatóság (nyíl). Az asszociáció tulajdonságablakában **asszociációs osztály** választható: a kapcsolat saját adatait tartó osztály, amelyet szaggatott vonal köt az asszociációhoz.

![Osztálydiagram](img/02-osztalydiagram.png)

### 7.2 Használati eset diagram

**Elemek:** Szereplő (a tulajdonságainál megadható a **szerepe**: *elsődleges* `«primary»` – ő kezdeményezi a használatot – vagy *másodlagos* `«secondary»` – a rendszer veszi igénybe, pl. egy külső szolgáltatás; a jelölés a név fölött látszik), Használati eset, Rendszerhatár (a használati esetek köré húzható keret; mozgatáskor viszi a benne lévőket), Kényszer, Megjegyzés. A használati eset tulajdonságainál **kiterjesztési pontok** adhatók meg (soronként egy); ezek az ellipszisben, vonal alatt jelennek meg, és az `extend` kapcsolat tulajdonságainál kiválasztható, melyik pontot bővíti. **Kapcsolatok:** asszociáció (szereplő – eset; mindkét végén multiplicitás adható, pl. „a pénzeszsákot legalább két őr kíséri”: az őr oldalán `2..*`), `include`, `extend` (szaggatott nyíl, a felirat automatikus), általánosítás.

![Használati eset diagram](img/07-hasznalati-eset.png)

### 7.3 Állapotgép diagram

**Elemek:** Állapot (a *Belső tevékenységek* mezőben soronként pl. `entry / init()`, `do / feldolgoz()`, `exit / takarit()`), Kezdőpont, Végpont, Döntés, Fork/Join sáv, **Előzmény (H)** és **Mély előzmény (H\*)** (az összetett állapotba visszatérve az utoljára aktív alállapot folytatódik), **Megszakítás (terminate, X)** – belőle nem indulhat átmenet –, **Belépési pont** (üres kör) és **Kilépési pont** (áthúzott kör) az összetett állapot keretén, **Összetett állapot** (keret fejléccel: az alállapotokat a keretbe kell tenni, mozgatáskor viszi őket; átmenet a keretbe és a keretből is indulhat), Kényszer, Megjegyzés. **Átmenet:** a tulajdonságablakában az **esemény**, az **őrfeltétel** és az **akció** külön mező; a rajzon `esemény [őrfeltétel] / akció` alakban jelenik meg (a zárójelet és a `/` jelet a program teszi ki). Önátmenet: kattints ugyanarra az állapotra kétszer.

**Az összetett állapot használata:**

1. Tedd le az *Összetett állapot* keretet, és húzd akkorára, amekkora kell.
2. Az alállapotokat (állapot, kezdőpont, végpont…) a keret belsejébe tedd. A keret mozgatásakor vele mennek.
3. **Párhuzamos régió (partíció):** jelöld ki a keretet (a fejlécére vagy a szélére kattintva), majd kattints a fölötte megjelenő **+ Új régió (partíció)** gombra. Ugyanez elérhető jobb kattintással és a tulajdonságablakban is. Minden kattintás egy szaggatott vonallal tovább osztja a keretet.
4. Az elválasztó vonal a közepén lévő fogantyúval húzható, a régiók neve a tulajdonságablakban adható meg. Mindegyik régiónak legyen saját kezdőpontja.

**Alállapotgép-állapot:** olyan állapot, amelynek belseje egy **másik állapotgép-diagram** (pl. a *Fizetés* lépései külön diagramon). A tulajdonságablakban kiválasztható a hivatkozott állapotgép, vagy az *Új állapotgép diagram hozzá* gomb újat hoz létre; a felirata `név : Állapotgép`, a jobb alsó sarokban két összekötött ovális jel mutatja. A *Hivatkozott diagram megnyitása* gomb vagy a jobb kattintásos menü átvált a hivatkozott diagramra.

![Állapotgép](img/08-allapotgep.png)

### 7.4 Szekvenciadiagram

**Elemek:** Életvonal, Fragmens (kombinált fragmens: `alt`, `opt`, `loop`, `par`, `seq` – gyenge sorrend, weak sequencing –, `strict`, `break`, `critical`, `neg`, `assert`, `ignore`, `consider`, `ref`), Kényszer, Megjegyzés. Az életvonal tulajdonságainál a *Szereplő* jelölő pálcikaembert rajzol a doboz helyett (pl. a felhasználó). Az osztályhoz kötött életvonal tulajdonságablakában (és jobb kattintásos menüjében) az *Osztály megnyitása* átvált az osztálydiagramra és kijelöli az osztályt. A `ref` fragmens egy **másik szekvenciadiagramra** hivatkozhat (interakció-használat), ez is megnyitható.

**Életvonal és osztály:** az életvonal tulajdonságablakában külön mező az objektum neve és az **osztálya**; az osztály a projekt osztálydiagramjainak osztályai közül választható (`v : Vasarlo`). Ismeretlen osztálynál piros **!** jelzés jelenik meg.

**Üzenet és művelet:** ha a fogadó életvonal osztályhoz kötött, az üzenet tulajdonságablakában a *Művelet* lista az osztály (és ősei) műveleteit kínálja; a választás kitölti az üzenetet (`rendelesLead()`). Ha az üzenet olyan műveletet hív, ami az osztályban nincs, a vásznon piros jelzés figyelmeztet.

**Fragmens operandusai:** az `alt`, a `par`, a `seq` és a `strict` eleve két operandusból áll (szaggatott elválasztó vonal); a *+ Új operandus* gomb újat ad, mindegyiknek külön őrfeltétele van. Az elválasztó vonal a közepén lévő fogantyúval húzható. **Üzenetek:** szinkron, aszinkron, válasz (szaggatott), **létrehozás** (`«create»`; a nyíl a létrejövő objektum dobozába fut, amely az üzenet magasságába kerül), **megszüntetés** (`«destroy»`; a fogadó életvonal az üzenetnél X-szel véget ér, és ha később még üzenet érkezik rá vagy indul róla, a program piros jellel figyelmeztet).

**Üzenet felvétele:** válaszd az üzenet típusát, kattints a **küldő életvonalra azon a magasságon, ahol az üzenetnek lennie kell**, majd a fogadó életvonalra. Ugyanarra az életvonalra kattintva *önüzenet* jön létre. Az üzenet sorrendjét a magassága adja: **függőlegesen húzva** áthelyezhető, vagy a tulajdonságablak *Függőleges pozíció* mezőjével. Az életvonalak csak vízszintesen mozgathatók. 

**Válasz:** az új szinkron üzenethez a program a **válasznyilat is megrajzolja**; ha a hely kevés, a lejjebb lévő üzeneteket lejjebb tolja. A hívás és a válasza együtt mozog és együtt törlődik. A diagram tulajdonságainál (dupla kattintás az üres vásznon) kikapcsolható; meglévő híváshoz a jobb kattintásos menü *Válasz hozzáadása* pontja ad választ.

**Végrehajtás (aktivációs doboz):** a szinkron és aszinkron üzenetek fogadó oldalán, önhívásnál is megjelenik; a hívás közben indított önhívás doboza a külsőn belül, kissé jobbra tolva látszik. **Méretezés:** húzd a doboz alját, vagy kattints a dobozra, és húzd a felső vagy az alsó fogantyút. Pontos hossz az üzenet tulajdonságablakában adható meg. Ha a hívásnak van válasza, a doboz a válaszig tart. A dobozok a diagram tulajdonságainál kikapcsolhatók.

![Válasz, végrehajtás és önhívás](img/19-vegrehajtas.png)

![Szekvenciadiagram](img/09-szekvencia.png)

### 7.5 Aktivitásdiagram

**Elemek:** Akció, **Viselkedéshívás** (egy másik tevékenység meghívása, a jobb alsó sarokban „gereblye” jellel), **Bemeneti / Kimeneti / Érték-pin** (kis négyzet; az akció keretére húzva rátapad, és az akcióval együtt mozog, átméretezéskor is a kereten marad, az akcióval együtt másolódik és törlődik; bemeneti pinből nem indulhat, kimeneti pinbe nem vezethet él, az érték-pinbe semmi. A pinben lévő nyíl mutatja a fajtáját: a **bemenetié az akció felé, a kimenetié az akciótól kifelé** mutat, bármelyik oldalon van. Az akció közepére kattintva a bemeneti pin a bal, a kimeneti a jobb oldalra kerül), **Adattár** («datastore»), **Jelküldés**, **Eseményfogadás**, **Időesemény** (homokóra, felirata alatta, pl. `30 perc`), Kezdőpont, Végpont, Folyamat vége, Döntés/Összefuttatás (rombusz; a felirata a rombusz mellett jelenik meg), Fork/Join sáv, Objektum, Sáv (partíció; keret), **Megszakítható régió** (szaggatott, lekerekített keret), Kényszer, Megjegyzés. A régióból kivezető vezérlési folyam tulajdonságainál a *Megszakító él* jelölő villámot rajzol a vonalra: ha ez az él végigfut (pl. a „Lemondás” esemény után), a régió minden tevékenysége leáll. Ha a megszakító él forrása nincs régióban, vagy a célja is a régión belül van, piros **!** jelzi. **Vezérlési folyam:** az őrfeltétel külön mező, a szögletes zárójelet a program teszi köré (`van készlet` → `[van készlet]`), a vásznon begépelve is. **Objektumfolyam** (**narancssárga** vonal): objektumcsomóponthoz vagy objektumcsomópontból vezető él (az adattár és a pinek is objektumcsomópontok); ha vezérlési folyamot húzol objektumhoz, a program magától objektumfolyamra vált. Az objektum osztálya is kiválasztható.

**Új aktivitáselemek:**

* **Központi puffer** («centralBuffer») és **Aktivitásparaméter** («parameter»): objektumcsomópontok, objektumfolyam köthető hozzájuk.
* **Kiterjesztési régió** (szaggatott, lekerekített keret, a sarkában `«iterative»`, `«parallel»` vagy `«stream»`): a benne lévő tevékenységek egy gyűjtemény minden elemére lefutnak. A gyűjtemény a **kiterjesztési csomóponton** (négyrekeszes kis doboz) lép be és ki; ezt a régió keretére kell húzni, oda tapad, és a régióval együtt mozog.
* **Kivételkezelő** él (cikcakkos vonal nyíllal): a védett akcióból (vagy kiterjesztési régióból) a kezelő akcióba vagy annak bemeneti pinjébe vezet; a felirata a kivétel típusa (pl. `IOException`).
* **Súly (weight):** a vezérlési és objektumfolyam tulajdonságainál megadható, hány token kell egyszerre az él végigfutásához (pozitív egész vagy `*`); a vonalon `{weight=3}` alakban jelenik meg.
* A **viselkedéshívás** tulajdonságainál kiválasztható, melyik aktivitásdiagramot hívja (megnyitható, vagy új hozható létre); ha a hívásnak nincs saját neve, a hívott diagram neve látszik.

**Forgatás:** a sáv (partíció) és a fork/join 90°-kal elforgatható: jobb kattintás → *Forgatás 90°*, vagy a tulajdonságablak gombja. A vízszintes sáv fejléce a bal oldalon van.

![Aktivitásdiagram](img/10-aktivitas.png)

### 7.6 Ellenőrzés (modell-szabályok)

A bal oldali **Ellenőrzés** panel a projekt összes diagramját folyamatosan ellenőrzi, és felsorolja a talált problémákat (piros **!**: hiba, sárga **i**: figyelmeztetés). Egy sorra kattintva a program átvált a diagramra, kijelöli és a látható részre hozza az elemet. A hibák a vásznon is piros jellel jelennek meg; a figyelmeztetések csak a panelen (rajzolás közben pl. minden új állapot „elérhetetlen”, amíg nem kötöd be). Az ellenőrzés nem akadályozza a mentést.

| Diagram | Szabályok (példák) |
|---|---|
| Osztály | névtelen vagy ismétlődő osztály, öröklési kör, absztrakt művelet nem absztrakt osztályban, az interfész műveleteit nem megvalósító osztály, osztály–interfész általánosítás, mindkét végén aggregáló asszociáció, literál nélküli enum |
| Használati eset | kapcsolat nélküli szereplő vagy használati eset, `include`-kör, nem létező kiterjesztési pont, szereplő a rendszerhatáron belül |
| Állapotgép | hiányzó kezdőállapot, a kezdőállapotból nem pontosan egy átmenet, nem elérhető állapot, döntés őrfeltétel nélküli ággal, hibás fork/join, alállapotgép hivatkozás nélkül |
| Aktivitás | hiányzó kezdőpont, zsákutca (kimenet nélküli akció), nem elérhető elem, döntés őrfeltétel nélkül, hibás súly, hibás fork/join |
| Szekvencia | válasz hívás nélkül, üzenet a létrehozás előtt, kétszer létrehozott életvonal, névtelen üzenet, egyágú `alt`, üres fragmens |

**Átívelés:** ahol két vonal keresztezi egymást, az egyik kis ívvel „átugorja” a másikat, így látszik, hogy nem csatlakoznak. Kikapcsolható a diagram tulajdonságainál (dupla kattintás az üres vásznon → *Átívelés a vonalak kereszteződésénél*).

---

## 8. Több diagram, modellfa

* A **Modell** panelen minden diagram alatt felsorolódnak az elemei; egy elemre kattintva az kijelölődik a vásznon (és átvált az adott diagramra). A diagram nevére kattintva a lista ki-be csukható.
* **Projekt bezárása:** *Fájl → Projekt bezárása*, vagy jobb kattintás a projekt nevén a modellfában. A nem mentett változtatásokról a program rákérdez; a fájl megmarad, utána üres projekt nyílik.
* **Diagram bezárása** (`Ctrl+W`, a fül `×` gombja): csak a fül tűnik el, a diagram nem törlődik.
* **Diagram átnevezése:** dupla kattintás a fülön, vagy jobb kattintás → *Átnevezés*. **Duplikálás**, **törlés** ugyanitt (az utolsó diagram nem törölhető; a törlés visszavonható).
* A **projekt nevét** a modellfa tetején lévő névre duplán kattintva módosíthatod.

![Diagram-menü](img/17-diagram-menu.png)

---

## 9. Mentés, megnyitás, munkamenet

* **Fájl → Mentés** (`Ctrl+S`) / **Mentés másként** (`Ctrl+Shift+S`): `.umlproj` fájl, amely a projekt **összes diagramját** tartalmazza. A fájl olvasható szöveg (JSON), verziókezelőben is használható.
* **Fájl → Megnyitás** (`Ctrl+O`), **Legutóbbi fájlok** menü. `.umlproj` fájlra duplán kattintva (telepített változatnál) az alkalmazás megnyitja.
* Ha vannak nem mentett változtatások, a program bezáráskor és új projekt/megnyitás előtt rákérdez. Az ablak címsorában `●` jelzi a nem mentett állapotot.
* **XMI importálása (Modelio):** *Fájl → XMI importálása (Modelio)…* (vagy *Exportálás ▾ → XMI importálása…*; a *Megnyitás* ablakban is választható az XMI fájltípus). Beolvassa a Modelio (és más, UML2 XMI-t író eszköz) által exportált `.xmi` / `.uml` fájlt: osztályokat (tagokkal, statikus/absztrakt jelöléssel), asszociációkat, öröklést, szereplőket és használati eseteket, állapotgépeket (összetett állapotokkal, régiókkal), aktivitásokat (pinekkel, sávokkal) és interakciókat (életvonalakkal, üzenetekkel, fragmensekkel). A Modelióban ehhez a csomagot XMI-be kell exportálni; a Modelio projektmappája közvetlenül nem nyitható meg. Az elemeket a program automatikusan elrendezi. Az eredmény új, még **mentetlen** projekt – a forrásfájl nem íródik felül; mentsd `.umlproj`-ként.
* **Automatikus munkamenet-mentés:** a program minden módosítás után eltárolja az aktuális állapotot, és következő induláskor visszaállítja – váratlan kilépés után sem veszik el a munkád. (Ez nem helyettesíti a fájlba mentést.)

---

## 10. Exportálás

**Exportálás ▾** gomb (vagy Fájl menü): az **aktuális diagramot** menti

| Formátum | Megjegyzés |
|---|---|
| **PNG** | képként (kétszeres felbontás), fehér háttérrel |
| **SVG** | vektoros, tetszőlegesen nagyítható, szerkeszthető más programmal |
| **PDF** | a diagram méretére szabott egyoldalas PDF |
| **Szöveges nézet** | a diagram tömör szöveges alakja (11. fejezet); másolható vagy fájlba menthető |
| **XMI (Modelio)** | a **teljes projekt** (minden diagram) UML2 XMI 2.1 formátumban, a Modelio XMI-importjával megnyitható (kipróbálva: Modelio 5.4.1, mind az öt diagramtípus). A Modelio a modellelemeket veszi át, a diagramok rajzát nem. Minden diagram egy UML-elem lesz (csomag, állapotgép, aktivitás, interakció). A fájl az UML Studio elrendezését is tartalmazza, így visszaolvasva ugyanúgy néz ki. |

![Exportálás](img/13-export-menu.png)

![Szöveges nézet](img/14-szoveges-nezet.png)

---

## 11. Diagram leírásból (AI és szöveges formátum)

A **Diagram leírásból…** (`Ctrl+G`) ablak három módon ad diagramot:

1. **Mondatelemzés** (gyors, AI-modell nélkül; osztály- és használati eset diagramhoz): lásd 11.0b.
2. **AI generálás:** beírod a rendszer leírását (magyarul vagy angolul; szekvenciadiagramhoz Java kódot is), az **AI generálás** gomb pedig elkészíti a diagram szöveges alakját.
3. **Közvetlenül a szöveges formátumból:** a szöveges mezőt kézzel is kitöltheted vagy beillesztheted (a formátum a 15. fejezetben); AI nélkül is működik.

Az alsó **előnézet** mindig az éppen megadott szöveges alakból készül, élőben. Javíthatod a szöveget, a **Típus** választóval kényszerítheted a diagramtípust (alapból *Automatikus felismerés*), majd a **Létrehozás** új diagramot nyit a projektben, amit tovább szerkeszthetsz. A **Példa** gomb a kiválasztott típushoz betölt egy mintaleírást.

![Diagram leírásból](img/12-diagram-leirasbol.png)

### 11.0b Mondatelemzés (főnév → osztály, melléknév → attribútum, ige → művelet)
A **Mondatelemzés** gomb a leírást egy beépített nyelvi elemzővel (UDPipe, magyar és angol modellel) szavakra és mondatrészekre bontja, majd a klasszikus objektumorientált szövegelemzés (Abbott-módszer) szabályaival javaslatot készít. Internetkapcsolat és AI-modell nem kell hozzá. Egy rövid leírás elemzése egy másodperc alatt van, egy hosszú feladatkiírásé is csak néhány másodperc. A nyelvet a program magától felismeri.

| A szövegben | A diagramon |
|---|---|
| főnév, amely alanyként, tárgyként vagy birtokosként szerepel („a **vásárló** **rendelést** ad le”) | osztály |
| birtokolt tulajdonság („a vásárlónak van **neve**”, „the customer's **email**”, „a book has a **title**”) | attribútum (a típus a névből: dátum → `Date`, ár → `double`, darabszám → `int`, egyébként `String`) |
| állítmányi melléknév („a könyv **elérhető**”) | logikai attribútum |
| ige alannyal és tárggyal („a vásárló **lead** rendelést”) | művelet az alany osztályában + asszociáció az alany és a tárgy között (többes számú tárgynál `0..*`) |
| „tartalmaz”, „áll valamiből”, „contains”, „consists of” | kompozíció |
| „X-hez tartozik Y”, „X has many Y” | asszociáció / aggregáció |
| „X egy Y”, „X is a Y” | öröklés |
| „X lehet A vagy B”, „X can be A or B” | A és B X leszármazottja (pl. `BankkartyasFizetes -> Fizetes`) |
| használati esetnél: személyt jelölő alany + ige (+ tárgy) | szereplő + használati eset („az adminisztrátor terméket vesz fel” → `Adminisztrator – TermekFelvetel`) |

Az elemzés után a leírás alatt megjelenik a **színezett szöveg**: kék az osztály, narancs az attribútum, zöld a művelet, pontozott aláhúzás jelöli a többi főnevet, igét, melléknevet. Mellette egy **jelölőnégyzetes lista** áll az osztályokkal, tagjaikkal és a kapcsolatokkal. Amit kikapcsolsz, az kimarad a szöveges formátumból és az előnézetből. Az egér a lista egy sora fölött megmutatja azt a mondatot, amelyből a javaslat származik. Ezután a szöveges formátumban szabadon javíthatsz, majd **Létrehozás**.

![Mondatelemzés](img/12b-mondatelemzes.png)

**Mire jó, és mire nem?** A mondatelemzés gyors, átlátható (látszik, melyik szóból mi lett), és jól strukturált mondatoknál jó vázlatot ad. A szabályok csak azt ismerik fel, ami a szövegben nyelvtanilag ki van mondva. A magyar szöveget egy erre a célra tanított nyelvi modell elemzi (szófaj kb. 96%, mondatrészek kb. 72% pontossággal), így hosszú, összetett mondatokban egy-egy szó szerepét még félreértheti; ilyenkor az adott javaslat kimarad, vagy hibás lesz. Az első elemzés a nyelvi modell betöltése miatt néhány másodpercig tart (a program a párbeszédablak megnyitásakor már elkezdi betölteni), a továbbiak egy másodpercen belül készülnek el. A feladatkiírás-szerű, hosszú szövegeknél az osztályokat jól megtalálja, a kapcsolatokat kevésbé (mérés: fejlesztői dokumentáció 8. fejezet). Rövid, szabad szövegnél az AI generálás általában teljesebb diagramot ad, de lassabb.

**AI + mondatelemzés:** hosszú, részekre bontott leírásnál a program az AI eredményét a mondatelemzéssel ellenőrzi. Azokat az osztályokat, amelyeknek a neve semmilyen formában nem szerepel a szövegben (a modell „kitalálta” őket), a kapcsolataikkal együtt kiszűri, és ezt a státuszsorban jelzi.

### 11.0a JSON-példaadat a leírásban (pl. feladatkiírás „Példa adatsor” része)
Ha a beillesztett szöveg **JSON-példaadatot** is tartalmaz (típusos listák: `"bookings": [ { "bookingId": …, "clientId": … } ]`), az osztálydiagramot a program **közvetlenül a JSON-ból építi, AI nélkül, azonnal**:
* minden objektumlista egy **osztály** (a lista nevéből egyes számban: `timeSlots` → `TimeSlot`);
* a mezők az **attribútumok** (a típus az értékekből: `int`, `double`, `boolean`, `LocalDate`, `LocalDateTime`, `String`);
* az `xxxId` / `xxxIds` hivatkozások **kapcsolatok** a hivatkozott osztályhoz (szerepnévvel; a lista-típusú hivatkozás `1..*`, a néha `null` értékű `0..1`, a többi `1`; a másik oldalon `0..*`).

A JSON-os eljárás csak osztálydiagramnál lép életbe (típus: *Automatikus* vagy *Osztálydiagram*); használati eset, állapotgép stb. kérésénél a program a szövegből dolgozik, a JSON-t figyelmen kívül hagyva. A JSON-ból a **műveletek** (metódusok) nem olvashatók ki – ezeket a szöveges leírás alapján kell kiegészíteni.

### 11.0 Hosszú leírások (pl. egy teljes feladatkiírás)
A helyi modell rövid, néhány mondatos leírásokon tanult. **Hosszú szöveget** (több bekezdés, kb. 1000 karakter fölött) a program magától **~900 karakteres részekre bontja**, részenként generál, majd az eredményeket **összefűzi**: az azonos nevű osztályok egyesülnek (ékezetek nélküli változatuk is), a tagok és kapcsolatok nem duplázódnak. A folyamat állapota látszik („Generálás: 3/7. rész”), a gomb **Megszakítás**ra vált, és a már elkészült részek eredménye azonnal megjelenik az előnézetben. Egy 6–7 ezer karakteres feladatkiírás processzoron nagyjából **5–10 percet** vesz igénybe.

A részeredmények összefűzésekor a program kiszűri a **technikai** osztályokat és használati eseteket (alkalmazás, JSON-fájl, „Szerepkör” mint absztrakt szülő, adatbetöltés, hivatkozás-ellenőrzés, „Rendszer” szereplő), a felesleges, tagok nélküli „csonk” osztályokat, az elempáronkénti többszörös kapcsolatokat (egy marad, a legjellemzőbb), és a körkörös `include`-okat.

A program védi magát a modell tipikus hibája ellen: a kimenet szerkezetét (osztályonként legfeljebb 6 tag, legfeljebb 10 osztály / 14 kapcsolat részenként) a generálás közben korlátozza, ezért a modell nem tud „beleragadni” egy végtelen, ismétlődő listába; ha mégis csonka vagy ismétlődő kimenet jön, azt kitisztítja, és a státuszsorban jelzi.

> **Fontos:** egy rövid, kifejezetten a rendszert leíró szöveg sokkal jobb eredményt ad, mint egy általános feladatkiírás (amelyben sok a technikai részlet: fájlformátum, mentés, hitelesítés). Hosszú kiírásnál érdemes **csak a lényegi részeket** (szereplők, adatok, szabályok) beilleszteni, a diagramot pedig **vázlatnak** tekinteni, amit kézzel javítasz. Pontosabb eredményhez használhatsz felhős modellt is (Anthropic API, 11.2).

### 11.1 Hogyan írj jó leírást?
* Nevezd meg az elemeket („A Vásárló rendelést ad le. A Rendelés tételeket tartalmaz.”).
* Egy mondat – egy tény; sorold fel az attribútumokat („A Terméknek van neve, ára és készlete.”).
* Állapotgépnél írd le az eseményeket („Fizetés után Kifizetett lesz.”), szekvenciánál az üzenetek sorrendjét.
* Hosszú, szabad szövegnél a modell néha kihagy elemeket – **mindig ellenőrizd az előnézetet**, és szükség esetén egészítsd ki a szöveges formátumot vagy a kész diagramot.

### 11.2 AI beállítások

A **Súgó** melletti **AI beállítások** gomb:

![AI beállítások](img/15-ai-beallitasok.png)

| Szolgáltató | Mikor | Beállítás |
|---|---|---|
| **Helyi UML-modell** (alapértelmezett) | a gépeden fut, a leírás nem hagyja el a gépet | a finomhangolt modell (`uml-*.gguf`) és a `llama-server` a `~/.modelio/5.4/uml-model` mappában (a *modelio-plugin* telepítője ide teszi), a program innen automatikusan megtalálja és elindítja; más mappa a *Helyi modell mappája* mezőben adható meg |
| **OpenAI-kompatibilis** | Ollama, LM Studio, llama.cpp szerver | végpont (pl. `http://localhost:11434/v1`) és modellnév |
| **Anthropic (Claude) API** | felhős szolgáltató | API-kulcs |
| **Ki** | nincs AI | csak a szöveges formátum használható |

**Két modell (haladó):** a modell-mappában lehet több `uml-*.gguf` fájl is. Az `uml-models.json` fájl adja meg, melyik modell melyik diagramtípushoz tartozik (pl. osztálydiagram: v4, használati eset: v5); ha nincs ilyen fájl, a program a legújabb `uml-*.gguf` modellt használja. Típusváltásnál a helyi modell-szerver magától újraindul a másik modellel (néhány másodperc).

A **Kapcsolat tesztelése** gomb egy próbahívással ellenőrzi a beállítást. Az első hívásnál a helyi modell betöltődik (néhány másodperctől fél percig); processzoron egy diagram generálása tipikusan **fél – három perc**, ezalatt ne zárd be az ablakot. Felhős szolgáltatónál a leírás szövege a szolgáltatóhoz kerül – bizalmas anyagnál használd a helyi modellt.

> A beállítások a felhasználói mappában tárolódnak (Windows: `%APPDATA%\UML Studio`, Linux: `~/.config/UML Studio`); az API-kulcs nem kerül a projektfájlba.

---

## 12. Billentyűparancsok

| Parancs | Billentyű |
|---|---|
| Új projekt / Megnyitás / Mentés / Mentés másként | `Ctrl+N` / `Ctrl+O` / `Ctrl+S` / `Ctrl+Shift+S` |
| Új diagram | `Ctrl+T` |
| Visszavonás / Újra | `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) |
| Másolás / Kivágás / Beillesztés / Duplikálás | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+D` |
| Összes kijelölése | `Ctrl+A` |
| Törlés | `Del` vagy `Backspace` |
| Tulajdonságok | dupla kattintás, `Enter` vagy jobb kattintás → *Tulajdonságok…* |
| Átnevezés | `F2` |
| Mozgatás (10 / 1 képpont) | nyilak / `Shift`+nyilak |
| Eszköz megszakítása, kijelölés megszüntetése | `Esc` |
| Több elem egymás után | `Shift` az elem lerakásakor |
| Nagyítás / kicsinyítés | `Ctrl`+görgő, `+` / `−` |
| Illesztés az ablakhoz | `Ctrl+0` |
| Vászon mozgatása | görgő, középső gomb, `Szóköz`+húzás |
| Kéz mód (vászon húzása bal gombbal) / Kijelölés mód | `H` / `A` |
| Automatikus elrendezés | `Ctrl+L` |
| Diagram leírásból | `Ctrl+G` |

---

## 13. Hibaelhárítás

| Probléma | Megoldás |
|---|---|
| A Windows figyelmeztet a telepítéskor | lásd 2.1: *További információ → Futtatás mindenképp* |
| Az AppImage nem indul | `chmod +x`; FUSE-hiba esetén `--appimage-extract-and-run` kapcsoló; vagy használd a `.deb`-et |
| „Nem sikerült megnyitni” fájlmegnyitáskor | a fájl nem UML Studio projekt, vagy sérült (a `format` mezőnek `sztt-uml-studio`-nak kell lennie) |
| A kapcsolat nem jön létre | piros üzenet jelzi az okát (6. fejezet táblázata) |
| Az elemek átfedik egymást vagy rendetlen a diagram | **Elrendezés** (`Ctrl+L`) újrarendezi a diagramot (a kézi pozíciók elvesznek – visszavonható) |
| „A helyi modell nincs telepítve” | telepítsd a modellt (11.2), vagy állíts be más szolgáltatót / mappát; AI nélkül is használható a szöveges formátum |
| Az AI sokáig „Generálás…” állapotban van | processzoron ez normális (részenként akár 2–3 perc, hosszú szövegnél több rész); az első hívás a modell betöltése miatt lassabb; a **Megszakítás** gombbal leállítható |
| A generált osztálydiagramban egy osztály nagyon sok, hasonló nevű taggal szerepel | a modell ismétlődő kimenetet adott; a program ezt kitisztítja (a státuszsor jelzi), de rövidebb leírással vagy részenkénti generálással jobb az eredmény |
| A generált diagramból hiányzik elem | a modell hibázhat hosszú leírásnál; javítsd a szöveges formátumot az előnézet mellett |
| Szeretnék tiszta lappal indulni | *Fájl → Új projekt*; az automatikus munkamenet-mentést ez is felülírja |
| Hosszú útvonalról nem indul (fejlesztés) | Windows alatt 260 karakternél hosszabb elérési úton az Electron nem indul – használj rövid útvonalat |

---

## 14. Korlátok

* A projektfájl formátuma saját; a Modelio-val **XMI**-n keresztül lehet adatot cserélni (a Modelio saját `.exml` projektformátuma nem olvasható). Az XMI-ből importált diagramok elrendezése automatikus, a Modelio-beli elhelyezés nem kerül át (az XMI nem tartalmazza).
* Az elemek **diagramonként** léteznek – ugyanaz az osztály nem szerepelhet „közös modellelemként” több diagramon.
* Nincs objektum-, kommunikációs, komponens- és telepítési diagram, és nincs kódgenerálás.
* A generált diagram minősége a leírástól és a modelltől függ; mindig ellenőrizd.
* A mondatelemzés szabályalapú: csak a nyelvtanilag kimondott tényeket ismeri fel, hosszú, összetett mondatokban a mondatrészek elemzése téveszthet. Az állapot-, szekvencia- és aktivitásdiagramhoz nem ad javaslatot.
* A mondatelemző nyelvi modelljei (magyar: saját tanítás a UD Szeged treebank és HuSpaCy-annotált szövegek alapján; angol: UD 2.5; mindkettő CC BY-NC-SA 4.0) csak nem kereskedelmi célra használhatók; lásd a telepítés `resources/nlp/README.txt` fájlját.

---

## 15. Függelék: a szöveges formátum leírása

A diagram tömör szöveges alakja (ugyanez a formátum a *Szöveges nézet* kimenete és az AI válasza). Az első sor a típus: `@class`, `@usecase`, `@state`, `@sequence`, `@activity` (elhagyható, ha a *Típus* választóval megadod, vagy ha a tartalom egyértelmű).

**`@class`** – egy sor egy osztály (előtte `abstract `, `interface ` vagy `enum `), alatta két szóközzel behúzva a tagjai:
```text
@class
abstract Szemely
  - nev : String
Vasarlo
  + rendelesLead() : Rendeles
interface Fizetheto
  + fizet() : boolean
enum Allapot
  UJ
  KESZ
Vasarlo -> Szemely                              öröklés (gyerek -> szülő)
Bankkartya ..|> Fizetheto                       megvalósítás
Rendeles ..> Fizetheto                          függőség
Vasarlo [1] - [0..*] Rendeles : rendelesek      asszociáció, multiplicitás, szerepnév
Kosar o- Termek                                 aggregáció (Egész o- Rész)
Rendeles *- Tetel                               kompozíció (Egész *- Rész)
```
**`@usecase`**
```text
@usecase
actor: Vasarlo
usecase: Rendeles
usecase: Bejelentkezes
Vasarlo - Rendeles                              asszociáció
Rendeles ..> Bejelentkezes : include            (vagy : extend)
Admin -> Vasarlo                                általánosítás
```
**`@state`** – `[*]` a kezdő/végpont:
```text
@state
state: Uj
state: Kifizetett
[*] -> Uj
Uj -> Kifizetett : fizetes
Kifizetett -> [*]
```
**`@sequence`** – az üzenetek időrendben; `->` szinkron, `->>` aszinkron, `-->` válasz:
```text
@sequence
participant: Bongeszo
participant: Szerver
Bongeszo -> Szerver : bejelentkezes(email)
Szerver --> Bongeszo : token
```
**`@activity`**
```text
@activity
action: Csomagolas
decision: VanKeszlet
fork: Parhuzamos
[*] -> Csomagolas
Csomagolas -> VanKeszlet
VanKeszlet -> Szallitas : [van]
```
A nevek betűvel kezdődő azonosítók (ékezetes betűk is jók). Szóközt vagy írásjelet tartalmazó név idézőjelbe kerül: `"E-mail cím"`; két azonos vagy üres nevű elemet külön azonosító különböztet meg: `"Tétel" as Tetel_1`. Megjegyzés: `note: "szöveg" as megj_1`, a kapcsolata: `megj_1 .. Elem`.

A `#` vagy `//` jellel kezdődő sorok kimaradnak. Kódblokk-jelölések (```` ``` ````) figyelmen kívül maradnak.

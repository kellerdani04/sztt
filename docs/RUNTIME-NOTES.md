# Modelio Turbo — UX-fejlesztő makrócsomag

Billentyűzet-első, modern felhasználói élmény a [Modelio Open Source](https://www.modelio.org) 5.4 UML eszközhöz.
A csomag a legjobbra értékelt diagramszerkesztők (draw.io, Lucidchart, Mermaid/PlantUML, StarUML, Figma/FigJam)
legtöbbet dicsért UX-mintáit hozza be a Modelióba, Jython makrók formájában — a Modelio forráskódjának
módosítása nélkül, a hivatalos Script/Macro API-n keresztül.

## Mit tud?

### 1. ⚡ Turbo mód — egybetűs gyorsbillentyűk (draw.io / Figma minta)
Futtasd a **„Turbo mod BE-KI"** makrót (eszköztár ikon), majd kattints a modellfába.
Egyetlen betű lenyomásával azonnal létrejön és **meg is nyílik** a diagram a kijelölt elem alatt:

| Billentyű | Művelet |
|---|---|
| **C** | Osztálydiagram |
| **U** | Használati eset diagram |
| **S** | Szekvencia diagram (interakcióval együtt) |
| **A** | Aktivitás diagram |
| **T** | Állapotgép diagram |
| **D** | Telepítési diagram |
| **O** | Objektumdiagram |
| **N** | Új osztály |
| **P** | Új csomag |
| **E** | Új szereplő (actor) |
| **H** | Súgó-overlay (billentyűlista) |

Minden művelet után buborék-visszajelzés (toast) jelenik meg, a művelet **Ctrl+Z**-vel visszavonható
(mindegyik tranzakcióban fut). A makró újrafuttatása kikapcsolja a módot.
A gyorsbillentyűk **csak a modellfában** élnek — szövegmezőben gépelést soha nem zavarnak.

### 2. 📝 Szöveg → UML (PlantUML / Mermaid minta)
A **„Szoveg - UML diagram"** makró egy szövegdobozt nyit: beírod a modellt szövegesen,
és egyetlen gombnyomásra felépíti az osztályokat, attribútumokat, műveleteket,
öröklődést és asszociációkat, majd **rácsba rendezett, kész osztálydiagramot** generál és megnyit.

```
Szemely
  nev: String
  kor: int
  +bemutatkozik(): String
Hallgato
  neptunKod: String
Hallgato -> Szemely        # öröklődés
Szemely - Cim : lakcim     # asszociáció
```

Magyar típusneveket is ért: `szoveg`, `egesz`, `logikai`, `datum`…

### 2b. 🧠 Leírás → UML (magyar/angol, offline) — *élőben tesztelve: osztály, use case, állapotgép, aktivitás, szekvencia; magyar és angol*
A **„Leiras - UML (magyar/angol)"** makró egy rendszerleírást (pl. „A Hallgató egy Személy. A Hallgatónak van neptunkódja…" /
„When the order is paid, it goes to Shipping state.") **szabályalapú, offline** módon felismer, **előnézetben megmutatja**
(javítható), majd osztály-, use case-, állapotgép-, aktivitás- vagy szekvenciadiagramot generál. Az elemek **retegzett automatikus elrendezést** kapnak (öröklés/folyamat fentről lefelé, use case-nél actorok balra). A felismerés ms-os, nem kell hozzá internet vagy modell.
Korlát: a szabályalapú rész csak egyszerű, jól strukturált mondatokat ért (szekvencia/aktivitás esetén főleg az AI-elemzés ad jó eredményt).
**Szekvenciadiagram:** az életvonalak és az üzenetek időrendben, vízszintes nyilakkal rajzolódnak (válasz = szaggatott nyíl); a Modelio API-ban az üzenetvégek (ghost csomópontok) helyét közvetlenül kell beállítani, ezt a makró elvégzi.

### 2c. 🤖 AI-szolgáltató (opcionális) — „AI beallitasok" makró
Az **„AI beallitasok"** makró (lila AI ikon) beállítja, melyik AI-t használja a *Leírás → UML* ablak **„AI elemzés → Előnézet"** gombja:
- **Anthropic (Claude) API** – API-kulccsal,
- **OpenAI-kompatibilis / helyi** – Ollama, llama.cpp, LM Studio vagy bármely `/chat/completions` végpont, kulcs nélkül is.

Biztonság: a kulcs **Windows DPAPI-val titkosítva** kerül a `~/.modelio/5.4/ai-settings.json` fájlba (csak az adott Windows-fiók fejti vissza,
sosem egyszerű szövegben); API-kulcsot csak HTTPS-en vagy helyi gépre küld a rendszer; az AI-eredmény mindig az előnézetben jelenik meg,
a modellbe csak jóváhagyás után kerül. Figyelem: az AI elemzésnél a leírás szövege a beállított szolgáltatóhoz kerül.
Élőben tesztelve helyi próbaszerverrel (mindkét szolgáltatótípus); valódi Anthropic-hívás még nem volt kipróbálva.

### 3. 🖱 Egykattintásos diagramok (jobbklikk menü)
Csomagon jobbklikk → makrók: **Gyors osztálydiagram**, **Gyors use case diagram**,
**Gyors szekvencia diagram** — létrehozás + megnyitás egyetlen kattintással
(az alapértelmezett út 4-5 kattintás + névbeírás helyett).

### 4. 🔧 Getter/setter generátor
Osztály(ok) kijelölése → **„Getter-setter generalas"**: minden attribútumhoz legenerálja
a `getXxx()`/`setXxx(value)` műveleteket helyes típusokkal; a meglévőket kihagyja.

## Telepítés

A makrók a felhasználói makrókatalógusba kerülnek: `C:\Users\<név>\.modelio\5.4\macros\`
(a `.catalog` fájl írja le őket). Telepítés után indítsd újra a Modeliót, vagy
Configuration → Macros catalog-ban ellenőrizd.

## Miért ezek a funkciók? (UX-kutatás összefoglaló)

A 2025–26-os értékelések (G2, Capterra) alapján a legjobb diagrameszközök közös mintái:

1. **Billentyűzet-első munka** — a StarUML parancspalettáját és a Figma egybetűs eszközváltóit dicsérik a felhasználók → *Turbo mód*
2. **Szöveg → diagram** — a Mermaid/PlantUML fő vonzereje az azonnali szöveges bevitel → *Szöveg → UML makró*
3. **Minimális kattintás az üres vászonig** — a draw.io „zero-setup" indulását emelik ki → *gyorsdiagram makrók, azonnali megnyitás*
4. **Azonnali visszajelzés** — minden művelet után → *toast buborékok*
5. **Auto-elrendezés** — a Visual Paradigm „zsúfolt dobozaira" panaszkodnak → *a generált diagram rácsba rendezve születik*

## Technika

- Jython 2.7 makrók, a hivatalos `org.modelio.api` Script API-n
- A Turbo mód SWT `Display`-szintű eseményszűrőkkel figyeli a billentyűket és a fa-kijelölést
- Minden modellművelet `ITransaction`-ben fut → teljes undo-támogatás
- A diagramgenerálás az `IDiagramService`/`IDiagramHandle` API-val rendezi el az elemeket

## Helyi UML-modell (finomhangolt Qwen3.5-4B)
Az „AI beállítások” makróban a **Helyi UML-modell** szolgáltató egy saját finomhangolású, 2,7 GB-os modellt használ
(llama.cpp-vel, API-kulcs és internet nélkül). Részletek, mérések és telepítés: [ai-model/README.md](ai-model/README.md).
Az `ai_common.py` a szervert igény szerint elindítja (`~/.modelio/5.4/uml-model/`).

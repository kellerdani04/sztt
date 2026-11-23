# Modelio Describe-UML

**Leírásból UML diagram a Modelio-ban – magyarul és angolul, helyben futó, finomhangolt AI-modellel.**
*Text → UML diagrams in Modelio (Hungarian and English), powered by a local fine-tuned model.*

Illessz be egy rendszerleírást (vagy Java kódot a szekvenciadiagramhoz), a makró felismeri a diagramtípust, előnézetet
mutat (javítható), majd modellt és kész, elrendezett diagramot hoz létre a Modelio-ban.

| Diagramtípus | Mit épít meg |
|---|---|
| Osztály | osztály, absztrakt osztály, interfész, enum (literálokkal), öröklés, megvalósítás, függőség, asszociáció, aggregáció, kompozíció, multiplicitás, szerepnév, láthatóság |
| Use case | szereplők, használati esetek, kapcsolatok, `include`, `extend`, szereplő-általánosítás |
| Állapotgép | állapotok, átmenetek, kezdő/végállapot |
| Szekvencia | életvonalak, üzenetek időrendben (Java kódból is) |
| Aktivitás | akciók, döntések, fork/join, kezdő/végpont |

A modell (Qwen3.5-4B + LoRA, Q4_K_M) a gépeden fut (llama.cpp), a leírás nem hagyja el a gépet. Felhő-AI (Anthropic API) is
beállítható az „AI beállítások” makróval.

## Telepítés

### Windows – varázsló (Next → Next → Finish)
1. Töltsd le: `ModelioDescribeUML-Setup-<verzió>.exe` (a repo *Releases* oldaláról, vagy építsd: `installer\windows\build.ps1`).
2. Futtasd. A varázsló végigvezet: Modelio-mappa → komponensek → modell forrása → telepítés.
3. Indítsd újra a Modelio-t, jelölj ki egy csomagot a modellfában, és futtasd a **„Leiras - UML”** makrót (Macros eszköztár).

A telepítő mindent beszerez, ami hiányzik: makrók, **llama.cpp** (ellenőrzött kiadás), **Visual C++ futtatókörnyezet**,
a **modell** (~2,7 GB, SHA-256 ellenőrzéssel), opcionálisan a **Modelio 5.4.1** hivatalos telepítője.
A modell privát GitHub release-ből töltődik; ehhez egy GitHub *personal access token* kell (`Contents: Read` jog), amit a varázsló
kér – a token nincs elmentve. Ha már megvan a `.gguf` fájl, megadható helyi fájlként.

Csendes telepítés:
```powershell
.\ModelioDescribeUML-Setup-1.0.0.exe /VERYSILENT /SUPPRESSMSGBOXES /DIR="%USERPROFILE%\.modelio\5.4" /COMPONENTS="macros,runtime,model" /MODELFILE="D:\uml-qwen3.5-4b-v4-q4km.gguf"
# vagy:  /TOKEN=<github token>
```

### Linux (Debian/Ubuntu) – .deb + varázsló
```bash
sudo apt install ./modelio-describe-uml_1.0.0_all.deb
modelio-describe-uml-setup            # grafikus (zenity) vagy terminálos (whiptail) varázsló, root nélkül
```
Más disztribúción a csomag nélkül is megy: `installer/linux/modelio-describe-uml-setup` közvetlenül futtatható a repóból.
Csendes mód: `modelio-describe-uml-setup --yes --model-file /ut/uml.gguf` (vagy `GITHUB_TOKEN=... --yes`).
Eltávolítás: `modelio-describe-uml-setup --uninstall`.

Függőségek: `bash curl tar python3` (a `.deb` ezeket behúzza), ajánlott: `zenity` vagy `whiptail`. A Modelio-t külön kell telepíteni
([5.4.1 .deb](https://github.com/ModelioOpenSource/Modelio/releases/tag/v5.4.1)); a varázsló jelzi, ha nem találja.

## Használat
1. Jelölj ki egy **csomagot** a modellfában.
2. Macros eszköztár → **Leiras - UML** → írd/illeszd be a leírást → **AI elemzés → Előnézet**.
3. Javítsd az előnézetet, ha kell → **Létrehozás**.

Az első AI-hívásnál a helyi modell-szerver (llama-server, `127.0.0.1:8089`) magától elindul; CPU-n kb. 5 token/s, egy diagram
~1–3 perc. Az „Elemzés → Előnézet” gomb az offline, szabályalapú felismerést használja (azonnali, de egyszerűbb).

## Hogyan készült a modell
Lásd [`ai-model/`](ai-model/README.md): szintetikus adatgenerálás nyílt tanítómodellel (Qwen3.5-9B, FP8, két kártyán párhuzamosan),
konszenzusos szűréssel és kijavító lépéssel; LoRA finomhangolás; kiértékelés; GGUF export. A kurzusfeladatokból készült adat
**nincs** a repóban.

Mért eredmény (v4): kézi teszt 30/30 érvényes, elem-F1 0,68; generált teszt 96% érvényes, F1 0,66 (szekvencia 0,95, állapot 0,75,
use case 0,59, osztály 0,42). A hosszú, szabad szövegű osztályfeladatoknál a modell még gyakran kihagy osztályokat – az előnézet
szerkeszthető, ezt javítsd létrehozás előtt.

## Repó felépítése
```
macros/        a Modelio makrók (Jython) + catalog-entries.xml
ai-model/      adatgenerálás, tanítás, kiértékelés, GGUF export (Python, a GPU-s szerveren fut)
installer/     manifest.json (verziók, hash-ek, letöltési helyek), windows/ (Inno Setup), linux/ (varázsló + .deb)
docs/          jegyzetek
```

## Fejlesztőknek
* Windows telepítő építése: Inno Setup 6 szükséges → `installer\windows\build.ps1` → `dist\ModelioDescribeUML-Setup-<verzió>.exe`.
* Linux csomag: `installer/linux/build-deb.sh` → `dist/modelio-describe-uml_<verzió>_all.deb` (`dpkg-deb` kell).
* Új modell kiadása: `installer/make-release.py` (feldarabolja a GGUF-ot 2 GB alatti részekre, kiszámolja a hash-eket, frissíti a manifestet).
* Makrók: Jython 2.7, **tiszta ASCII** (ékezetek `\uXXXX`), a Modelio futtatáskor újraolvassa őket.

## Licenc
A saját kód MIT ([LICENSE](../LICENSE)). A letöltött komponensek saját licencükkel: Modelio Open Source (GPL-3.0), llama.cpp (MIT),
Qwen3.5 (Apache-2.0).

---

## English summary
Paste a system description (or Java code for sequence diagrams) and the macro creates a laid-out UML diagram in Modelio
(class, use case, state, sequence, activity) using a fine-tuned local model (Qwen3.5-4B LoRA, GGUF, llama.cpp).
**Windows:** run the Inno Setup wizard (macros + llama.cpp + VC++ runtime + model, optional Modelio 5.4.1). **Linux:**
`sudo apt install ./modelio-describe-uml_*.deb && modelio-describe-uml-setup` (zenity/whiptail wizard).
The model is distributed as a split GitHub release asset (private repo → personal access token with `Contents: Read`) or a local `.gguf`.

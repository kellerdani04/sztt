# UML-specifikus modell (Qwen3.5-4B + LoRA)

Feladat: magyar/angol rendszerleírás → a Modelio kompakt UML-szövegformátuma (`@class`, `@usecase`, `@state`).
A teljes teendőlista: [TODO.md](TODO.md).

## Fájlok
| Fájl | Szerep |
|---|---|
| `umlfmt.py` | formátum-nyelvtan: parser, validáló, elem-halmaz alapú F1 pontozó (a Modelio építője ugyanezt a nyelvtant érti) |
| `prompt.py` | rendszerprompt és üzenetformátum, **pontosan** megegyezik a `DescribeToUML.py`-ben használttal |
| `make_handtests.py` → `handtests.jsonl` | 18 kézzel írt értékelő példa (HU/EN, 3 típus); **tanításra nem használjuk** |
| `gen_data.py` | tanítóadat-generálás nyílt tanítómodellel (Qwen3.5-9B, 4 bit): szerkezet → leírás, automatikus ellenőrzéssel |
| `build_dataset.py` | szűrés, elnevezési stílus, deduplikálás, domain-alapú train/val/test felosztás |
| `train_lora.py` | QLoRA finomhangolás (csak az asszisztens-tokenekre számolt veszteség) |
| `evaluate.py` | generálás + pontozás: érvényesség, típus-találat, elem-F1 (ékezetes és ékezetfüggetlen) |

## Szerver (közös gép!)
Munkakönyvtár: `/opt/uml-ft` (saját venv, saját HF-cache). A gépen más szolgáltatások is futnak (ComfyUI, Open WebUI, Ollama,
Steam/Sunshine), ezért a szkriptek GPU-memóriakorlátot (`MEMFRAC`) használnak, és nem nyúlnak meglévő szolgáltatásokhoz.

```bash
export HF_HOME=/opt/uml-ft/hf HF_HUB_OFFLINE=1
CUDA_VISIBLE_DEVICES=0 BATCH=32 python gen_data.py data/raw_g0.jsonl 1000 20     # adatgenerálás
python build_dataset.py data/ds data/raw_g0.jsonl data/raw_g1.jsonl               # szűrés + felosztás
python evaluate.py handtests.jsonl runs/base_hand.jsonl                           # alap-mérés
python train_lora.py data/ds/train.jsonl data/ds/val.jsonl runs/v1               # tanítás
python evaluate.py handtests.jsonl runs/v1_hand.jsonl runs/v1/final               # mérés a LoRA-val
```

## Adat- és licenc-megjegyzések
- Az alapmodell (Qwen3.5-4B) és a tanítómodell (Qwen3.5-9B) is **Apache 2.0**.
- A tanítóadatot nyílt modell generálta, nem Claude-kimenet (az Anthropic feltételei korlátozhatják más modellek tanítását).
- A generált magyar szöveg minősége a tanítómodell magyar tudásától függ; a valós teljesítményt a kézi tesztkészlet mutatja.

## Eredmények (Qwen3.5-4B + LoRA r=32, 3 epoch, 2906 tanítópélda)
Mérés a tanításban nem látott témakörökön (generált teszt, 497 példa) és kézzel írt példákon (18 db).

| Mérés | Alapmodell: érvényes | Finomhangolt: érvényes | Elem-F1 előtte → utána |
|---|---|---|---|
| Generált teszt | 23% | **98%** | 0,11 → 0,67 |
| Kézi teszt | 28% | **89%** | 0,22 → 0,63 |
| Q4_K_M GGUF, kézi teszt (szerver) | | 16/18 | 0,614 |
| Q4_K_M GGUF, kézi teszt (laptop, CPU) | | 17/18 | 0,657 |

- Magyarul gyengébb (F1 ≈ 0,5), mint angolul (≈ 0,8): a modell extra elemeket talál ki, néha ékezet nélkülire egyszerűsíti a neveket.
- A validációs veszteség a 2. epoch körül volt a legkisebb (0,225), a végére 0,261: enyhe túltanulás.
- A kézi teszt csak 18 példa, a generált magyar szöveg minősége vegyes: a számok tájékoztató jellegűek.

## Telepítés és használat a Modelióban
1. Konvertálás: `merge.py` (LoRA → alapmodell) → llama.cpp `convert_hf_to_gguf.py` → `llama-quantize Q4_K_M`.
2. **Fontos:** a Qwen3.5 sablonja alapból „gondolkodó” módban válaszol, ilyenkor a kimenet üres. A tanítás gondolkodás nélküli
   promptformátummal történt, ezért a GGUF chat-sablonjába beégettük az üres `<think></think>` blokkot (`gguf_new_metadata.py`).
3. A laptopon: `%USERPROFILE%\.modelio\5.4\uml-model\` alatt a `llama-server.exe` (llama.cpp Windows CPU build) és a GGUF.
4. „AI beállítások” makró → szolgáltató: **Helyi UML-modell**. A „Leírás → UML” makró „AI elemzés” gombja első használatkor
   magától elindítja a szervert (csak localhost, 8089-es port); a diagram kb. 10–30 mp alatt készül el egy i5-1135G7 processzoron (~6,5 token/s).

## Ismert korlátok
- Csak osztály, use case és állapotgép típus; szekvencia/aktivitás később.
- A diagram elrendezése egyszerű (egy sor), az asszociációk feliratai átfedhetik egymást.
- A szerver (llama-server) a Modelio bezárása után is futva marad, amíg le nem állítják (kb. 3 GB memória).

## v2: öt diagramtípus (osztály, use case, állapotgép, szekvencia, aktivitás)
Új formátumok: `@sequence` (`participant: X`, üzenetek időrendben `A -> B : üzenet`) és `@activity`
(`action:`, `decision:`, `fork:`, `join:` csomópontok + folyamatok `A -> B : feltétel`, kezdet/vég `[*]`).
A rendszerprompt bővült (a `DescribeToUML.py`-ban azonos), az adat szerkezetileg ellenőrzött (`umlfmt.deep_ok`),
a magyar példákból kiszűrtük azokat, ahol a cél azonosítóból elveszett az ékezet (169 db). 7880 tanítópélda, 2 epoch,
legjobb validációs ellenőrzőpont (`load_best_model_at_end`).

| Mérés | érvényes | elem-F1 |
|---|---|---|
| Generált teszt (1377 példa, nem látott témakörök) | **99%** | **0,746** (angol 0,83, magyar 0,67) |
| Kézi teszt (30 példa, ebből 12 az új típusokból) | 100% | 0,640 (angol 0,78, magyar 0,50) |
| Q4_K_M GGUF a laptopon, kézi teszt | **30/30** | 0,652 |

Típusonként (generált teszt): szekvencia 0,88, állapotgép 0,77, use case 0,69, osztály 0,67, aktivitás 0,54.
Az aktivitás gyengébb: kevés a tanítópélda (a szerkezeti szűrő sokat eldobott: ~230 db), és a megnevezési eltérések
(`RendelésFogadás` vs `RendelésFogadása`) az F1-et akkor is rontják, ha a folyamat szerkezete jó. A kézi teszten az aktivitásnál
a szerkezet többnyire helyes, a pontszám a nevek eltérése miatt alacsony.
Újragenerálás/újratanítás: `pipeline3.sh` (generálás → adat → tanítás → mérés), `deploy_v2.sh` (egyesítés → GGUF → Q4 → sablon).


## v4 (jelenlegi telepitett modell)
* Tanitoadat: ~6900 pelda (osztaly, use case, allapot, szekvencia, aktivitas; magyar + angol), nyilt tanitomodell (Qwen3.5-9B, FP8,
  2 kartyan parhuzamosan) + konszenzusszuro + javito lepes; Java -> szekvencia programozottan generalt (tokeletes cimkek).
* Tanitas: LoRA (r=32), 2 epoch, MAXLEN 1300; export: GGUF Q4_K_M (`deploy_v2.sh`).
* Meres: lasd a gyoker README-t. Az `evaluate.py` kihagyja a hibas cel-sorokat.
* A kurzusfeladatok (`sztt/`) es a generalt adat (`data/`) szandekosan NINCSENEK a repoban (.gitignore).


## v5 (hosszú feladatkiírások részletei)
**Probléma:** a v4 modell rövid, szemléletes leírásokon tanult; egy teljes egyetemi feladatkiírásnál (cél, technikai megszorítások, szerepkörök,
üzleti szabályok, kimutatások) hurkolt (ugyanaz a tag végtelenül), technikai „osztályokat” talált ki (JSON-fájl, Szerepkör, Ügyvitel), és
zajos kapcsolatokat adott. Az alkalmazás ezért a hosszú szöveget ~900 karakteres részekre bontja (`src/js/aitext.js`), ezért a v5-öt is ilyen részeken tanítjuk.

**Adat (megbízható címkék, fordított irányban):** `gen_long.py`
1. a tanítómodell (Qwen3.5-9B, FP8) tömör **osztálymodellt tervez** egy témához (2 kézzel írt mintapéldával; 5–10 osztály, attribútumok, multiplicitásos kapcsolatok);
2. ugyanaz **feladatkiírás-szerű magyar szöveget ír a modellből** (technikai bekezdés, szerepkörök, entitásonként bekezdés, szabályok, kimutatások);
3. a szöveget az alkalmazás algoritmusával részekre bontjuk; a cél a modell **vetülete**: azok az osztályok (és csak azok az attribútumok, műveletek, kapcsolatok),
   amelyek az adott részben szerepelnek; a csak technikai részek célja az üres diagram (`@class`). Használati eset változat: `MODE=usecase` (szereplők + használati esetek,
   a címkét `build_dataset_v5.py` szigorítja: csak a szövegben ténylegesen leírt esetek maradnak, belépés/adatbetöltés nem használati eset).
A mérésben használt három feladatkiírás témái és a hozzájuk közel álló témák (pl. állatorvos, állatkert, eszközkölcsönző) **kimaradtak** a tanításból; a szövegek a mérésben szerepeltek, a tanításban nem.

**Tanítás:** a v4 LoRA-adapterből folytatva (`INIT_ADAPTER=runs/v4/final`, LR 1e-4, 1,5 epoch, MAXLEN 1550), ~3400 új részlet + ~2050 ismétlődő példa a korábbi típusokból (felejtés ellen). `pipeline6.sh` az egész lánc.
Megjegyzés: a vLLM motor-gyermekfolyamatai (`VLLM::EngineCore`) a szülő SIGTERM-mel való leállítása után árván maradnak és foglalják a GPU-t – a szkript ezeket is leállítja.

**Mérés (három, a fejlesztés során használt, 5–6 ezer karakteres feladatkiírás; `tools/spec-eval.js`, a szövegek és a rubrikák nincsenek a repóban):**
a rubrika az elvárt entitásokat és az (azonosító-hivatkozásokból adódó) kapcsolatokat tartalmazza; „többlet”: az elvárásban nem szereplő osztály. A kapcsolatok pontossága szigorú (csak a rubrikában szereplő párok számítanak jónak), ezért alacsonynak tűnik.

| Osztálydiagram (részenként generálva, nyelvtannal, utófeldolgozással) | entitás | kapcsolat | osztály / többlet | kapcsolatok száma |
|---|---|---|---|---|
| v4, 1. szöveg | 6/6 | 7/8 | 8 / 1 | 21 |
| v4, 2. szöveg | 7/7 | 7/9 | 15 / 6 | 32 |
| v4, 3. szöveg | 7/7 | 5/5 | 18 / 7 | 29 |
| v5, 1. szöveg | 6/6 | 6/8 | 12 / 3 | 25 |
| v5, 2. szöveg | 7/7 | 7/9 | 15 / 0 | 15 |
| v5, 3. szöveg | **4/7** | **1/5** | 16 / 10 | – |
| JSON-gyorsút (mindhárom) | 100% | 100% | pontos | pontos |

| Használati eset (nyelvtannal, utófeldolgozással) | szereplő | funkció | esetek / szereplők |
|---|---|---|---|
| v4, 1. szöveg | 3/3 | 6/10 | 20 / 4 |
| v4, 2. szöveg | 3/3 | 7/9 | 20 / 6 (1 technikai) |
| v5, 1. szöveg | 3/3 | **10/10** | 18 / 3 |
| v5, 2. szöveg | 3/3 | **8/9** | 20 / 4 |
| v5, 3. szöveg | 3/3 | 6/8 | 20 / 4 |

Kézi teszt (30 példa, a v4 tesztje): érvényesség 100%, elem-F1 **0,680 → 0,685**; osztály 0,646 → **0,730**, aktivitás 0,367 → 0,332, a többi azonos.

**Következtetés – diagramtípusonkénti modellválasztás:** a v5 a használati eseteknél egyértelműen jobb (kevesebb zaj, jobb lefedettség), de egy új témakörnél (3. szöveg: menhely, állatok) az osztálydiagramnál instabil (az „Állat”, „Szektor” fogalmak helyett kitalált osztályokat ad, ismétlődő kapcsolatok), míg a v4 ott is hibátlanul találta meg az entitásokat. Ezért az alkalmazás a `uml-models.json` fájllal modellt választ típusonként: osztály, állapot, szekvencia, aktivitás → v4; használati eset → v5. A tanulság: a hosszú feladatkiírás-szerű bemenetnél a tanítóadat témakör-sokfélesége a szűk keresztmetszet (a v5 tanítása ~100 témakört fedett le); a determinisztikus JSON-gyorsút ott pontos, ahol van JSON-példa.


# UML-specifikus AI modell: teljes teendőlista

Alapmodell: **Qwen3.5-4B** (Apache 2.0). Feladat: magyar/angol rendszerleírás → a Modelio kompakt UML-szövegformátuma
(`@class`, `@usecase`, `@state`), amit a `DescribeToUML.py` építője már ért. Tanítás: LoRA/QLoRA a GPU-s Linux szerveren.

## Döntések
- **Tanítóadat forrása: nyílt modell** (Qwen, Apache 2.0) a szerveren + programozott validáció. Nem Claude-kimenet,
  mert az Anthropic feltételei korlátozhatják a kimenetek más modellek tanítására való használatát.
- **A szerver közös** (ComfyUI, Open WebUI, Ollama, Steam/Sunshine fut rajta): saját könyvtár (`/opt/uml-ft`), saját venv,
  egyetlen GPU, memóriakorlát, semmilyen meglévő szolgáltatás nem módosul.
- Első körben csak azokat a típusokat tanítjuk, amiket a Modelio építője tud: **osztály, use case, állapotgép**.
  Szekvencia/aktivitás: később, az építők elkészülte után.

## Teendők
1. Szerver felderítése (SSH, GPU, tárhely, CUDA, internet) ✔
2. Feladat és kimeneti formátum rögzítése (spec, rendszerprompt, pontos nyelvtan) ✔
3. Tanítóadat-generálás: domain-lista → szerkezet (JSON) → magyar/angol leírások (nyílt modellel) ✔
4. Adat-ellenőrzés: parse, elemnevek szerepelnek a leírásban, duplikátumok, domain-alapú train/val/test felosztás ✔
5. Értékelő: érvényesség %, elem-F1 (osztály/attribútum/kapcsolat), ékezetes nevek pontossága, típus-találat; alap-mérés ✔
6. Tanítókörnyezet: venv, PyTorch (Blackwell/sm_120), transformers+peft+trl, Qwen3.5-4B letöltése ✔
7. LoRA finomhangolás tmux-ban, checkpointokkal, naplózással; felügyelet (loss, VRAM, a többi szolgáltatás zavarása nélkül) ✔
8. Ellenőrzés: finomhangolt vs alap vs szabályalapú; hibaelemzés, szükség esetén újratanítás ✔
9. LoRA egyesítés, GGUF + kvantálás (Q4_K_M), laptopos teszt (sebesség, memória) ✔
10. Integráció a Modelióba (helyi végpont az „AI beállítások"-ban, ugyanaz a rendszerprompt) és élő teszt ✔
11. Dokumentáció, modellkártya, licenc (Apache 2.0, forrás-megjelölés) ✔
12. Szekvencia/aktivitás típus: formátum, adat, építők (Modelio), v2 tanítás ✔
13. Később: több aktivitás-példa (szerkezetileg ellenőrzött), kép→diagram (a Qwen3.5 natív képfeldolgozásával, GGUF-hoz mmproj kellene)

## v4 (2026-11-23)
- Generalas: 2 db FP8 9B folyamat (1 kartya / folyamat, ~1,7x gyorsabb mint TP=2 bf16), javito lepes (class/extends, ..|> -> ->, nem deklarait osztaly/csomopont), 80% osztaly. 1633 sor (1191 osztaly, 410 usecase).
- Meres (v4): kezi 30/30 ervenyes F1 0,680; valodi teszt (6) 83% ervenyes F1 0,379; generalt+java teszt (630) 96% ervenyes F1 0,657 (osztaly 0,421, usecase 0,593, szekvencia 0,954, allapot 0,749).
- Telepitve a laptopra: uml-qwen3.5-4b-v4-q4km.gguf (sha256 25794a4a...6e10), a makro AI_SYSTEM_PROMPT = prompt.SYSTEM (v3 prompt).
- Makro: abstract/interface/enum+literal, ..|> realizacio, ..> usage, *- / o- (kompozicio/aggregacio), multiplicitasok, szerepnevek, usecase include/extend/altalanositas. Elo teszt kesz.
- Nyitott: aktivitas tanitoadat kevés (226 pelda); a hosszu osztalyfeladatokon a modell meg gyakran kihagy osztalyokat; elhelyezes: sok el osszeer (retegelt elrendezes).

# Ljud

**Native-inspelningarna är borttagna tills vidare (2026-12-03): kvaliteten var för dålig.** Mp3-filerna
(`tatoeba/`, `stcmds/`, `rost/`, `aishell/`, `tonpar/`) är raderade, men JSON-filerna och koden finns kvar.
Meningarna används som text i appens meningsbank och läses av Azure-rösten (eller enhetsrösten utan Azure-nyckel).
Tonpar, hörträning och placeringstestets tondel läses också av Azure/enhetsrösten.

## Lägga tillbaka native-ljud

- **Meningar:** lägg mp3-filerna i `audio/<pack>/` med filnamnen från fältet `audio` i `<pack>.json`
  (eller en ny pack-fil i samma format: `[{ zh, pinyin, en, audio, ... }]`, för röster `{ voices: [...], items: [...] }`
  och en rad i `SENT_PACKS` i `skugga.js`). Sätt `native: true` på packen i `SENT_PACKS`. Vid nästa start får
  meningarna i biblioteket tillbaka sina inspelningar; röstfiltret, "Many voices" och Tatoeba-sökningen visas igen.
- **Ord (tonpar, hörträning, ordkort):** lägg mp3-filerna i `audio/tonpar/` (namn = orden i `tonpar.json`) och sätt
  `WORD_NATIVE = true` i `skugga.js`. Ord som saknas lokalt hämtas då från audio-cmn på GitHub (`hsk-index.json`).
- Höj `C` i `sw.js` så att appen uppdateras.
- Skripten i `tools/fetch_*.py` visar hur de gamla packarna byggdes.

## Källor för texterna som finns kvar

`tonpar.json` listar ord per tonpar (skriven ton för första och andra stavelsen, 5 = neutral).
Pinyin och engelsk betydelse från CC-CEDICT (CC BY-SA). `hsk-index.json` listar orden som har inspelning i
[audio-cmn](https://github.com/hugolpz/audio-cmn) (Hugo Lopez, PLIDAM, INALCO; talare Yue Tan, CC BY-SA).

`stcmds.json` och `rost.json`: vardagsmeningar ur Free ST Chinese Mandarin Corpus (ST-CMDS-20170001_1, Surfingtech,
[OpenSLR 38](https://openslr.org/38)), licens CC BY-NC-ND 4.0. Pinyin genererat med pypinyin (kan innehålla enstaka fel).
`aishell.json`: AISHELL-3 (OpenSLR 93), Apache 2.0. `tatoeba.json`: meningar från Tatoeba, licens per mening i filen.

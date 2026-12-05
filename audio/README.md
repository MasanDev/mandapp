# Ljud

**Appen har inga native-inspelningar just nu.** Meningarnas mp3-filer togs bort 2026-12-03 (kvaliteten var för dålig),
och ordljuden från audio-cmn (`hsk-index.json` och koden som hämtade dem) togs bort 2026-12-05 inför publiceringen,
för att slippa licensvillkoren (CC BY-SA). Allt läses av AI-rösten (Azure eller Qwen), eller av enhetsrösten utan nyckel.

## Native-ljud senare (nice to have)

Riktiga mänskliga röster har ett värde, främst i tonpar och hörträning (många talare, naturlig prosodi). Det hanteras
senare, med ljud vi har rätt att publicera (egna inspelningar med talare som avtalats, eller en korpus med licens som
tillåter kommersiell användning). Stödet i koden finns kvar:

- **Meningar:** lägg mp3-filerna i `audio/<pack>/` med filnamnen från fältet `audio` i `<pack>.json`
  (format `[{ zh, pinyin, en, audio, ... }]`, för röster `{ voices: [...], items: [...] }`, och en rad i `SENT_PACKS` i
  `skugga.js`). Sätt `native: true` på packen. Vid nästa start får meningarna i biblioteket sina inspelningar;
  röstfiltret, "Many voices" och Tatoeba-sökningen visas igen.
- **Ord och stavelser (tonpar, hörträning, placeringstestets tondel):** sätt `WORD_SOURCE` (och `SYL_SOURCE`) i
  `skugga.js` till en funktion som ger URL:er för ett ord, t.ex. `zh => ["audio/words/" + encodeURIComponent(zh) + ".mp3"]`.
  Saknas filen används AI-rösten.
- Höj `C` i `sw.js` så att appen uppdateras, och lägg till källan i `modules/licenses.js`.

## Källor för texterna som finns kvar

`tonpar.json` listar ord per tonpar (skriven ton för första och andra stavelsen, 5 = neutral).
Pinyin och engelsk betydelse från CC-CEDICT (CC BY-SA 4.0).

Meningarna nedan är bara text (inget ljud) och **ersätts av appens egen innehållsbank före den publika lanseringen**,
eftersom ST-CMDS och Tatoeba-urvalet bara får användas icke-kommersiellt:

`stcmds.json` och `rost.json`: vardagsmeningar ur Free ST Chinese Mandarin Corpus (ST-CMDS-20170001_1, Surfingtech,
[OpenSLR 38](https://openslr.org/38)), licens CC BY-NC-ND 4.0. Pinyin genererat med pypinyin (kan innehålla enstaka fel).
`aishell.json`: AISHELL-3 (OpenSLR 93), Apache 2.0. `tatoeba.json`: 83 meningar från Tatoeba, CC BY-NC 4.0, författare
per mening i filen. `../skuggmeningar.json` är ett urval ur samma källor.

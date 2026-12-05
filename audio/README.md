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

Meningarna från ST-CMDS, AISHELL-3 och Tatoeba (`stcmds.json`, `rost.json`, `aishell.json`, `tatoeba.json` och
`../skuggmeningar.json`) togs bort 2026-12-05. De ersattes av Mandapps egen meningsbank, `../bank/sentences.json`
(se `../bank/README.md`), eftersom licenserna inte tillät kommersiell användning.

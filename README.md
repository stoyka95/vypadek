# Výpadek

Desková hra pro 2 až 4 hráče v opuštěné výzkumné stanici. Hází se dvěma kostkami: jedna tě posune, druhá nabije. Sbíráš data, nahráváš je v Jádru a sestupuješ znovu; po třech směnách vyhrává nejvíc bodů. Délku jde zvolit: asi 15, 40 nebo 60 minut. Hraje se u jednoho zařízení (hot-seat) nebo proti botům, v prohlížeči i offline.

Návrh hry je v [docs/design.md](docs/design.md), rozhodnutí a výsledky simulací v [docs/balance.md](docs/balance.md).

## Spuštění

```bash
npm install
npm run dev
```

| Příkaz | Co dělá |
| --- | --- |
| `npm run dev` | vývojový server |
| `npm run build` | kontrola typů a produkční sestavení do `dist` |
| `npm test` | testy pravidel (Vitest) |
| `npm run e2e` | hraní v prohlížeči (Playwright); poprvé `npx playwright install chromium` |
| `npm run sim -- 1000` | simulace her bot proti botům |
| `npm run map` | vygeneruje `src/data/station.json` ze `scripts/gen-map.mjs` |

Adresa `/?seed=123` spustí hru s daným seedem, takže padnou stejné kostky. `&kol=4` nastaví počet kol ve směně (používají testy).

## Ovládání

Myší nebo dotykem: kostku přetáhni na Pohyb či Energii, větev vyber v pultu nebo přímo na plánu, kolečkem či prsty přibližuj. Klávesy: mezerník potvrdí, `1` až `4` vybírá možnost, `Z` zpět, `Y` znovu, `P` pauza, `S` přeskočí animaci, `M` zvuk.

## Jak je to postavené

- `src/engine`: pravidla v čistém TypeScriptu bez UI. Stav je neměnný, příkaz vrací nový stav a seznam událostí, generátor náhody je součástí stavu.
- `src/board`: vykreslení izometrické stanice na Canvas 2D, světla, částice a animace událostí.
- `src/game`: propojení (fronta animací, pauza, boti, ukládání) a syntetizovaný zvuk.
- `src/ui`: rozhraní v Reactu.

Grafika i zvuk vznikají v kódu. Písma Big Shoulders Stencil a IBM Plex Mono jsou pod licencí SIL OFL (`src/fonts`).

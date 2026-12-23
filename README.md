# Výpadek

Desková hra pro 2 až 4 hráče v opuštěné výzkumné stanici. Hází se dvěma kostkami: jedna tě posune, druhá nabije. Sbíráš data, nahráváš je v Jádru uprostřed a jdeš znovu; po třech směnách vyhrává nejvíc bodů. Každá směna má svůj případ a každá data jsou jeden z 24 nálezů, ze kterých se skládá příběh stanice. Délku jde zvolit: asi 15, 40 nebo 60 minut. Každý operátor má vlastní schopnost, v trezoru, při rušení i v duelu si volíš, kolik riskuješ. Denní výzva nabízí každý den stejnou stanici pro všechny a za nálezy se odemykají vzhledy figurek. Hraje se u jednoho zařízení (hot-seat) nebo proti botům, v prohlížeči i offline.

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
| `npm run log` | rozbor poslední partie: chyby, prázdné tahy, tempo, body (`-- tahy` tah po tahu, `-- vse` všechny, `-- boti 200` bez prohlížeče) |
| `npm run map` | vygeneruje `src/data/station.json` ze `scripts/gen-map.mjs` |

Adresa `/?seed=123` spustí hru s daným seedem, takže padnou stejné kostky. `&kol=4` nastaví počet kol ve směně (používají testy).

## Záznam partie

Hra zapisuje každý příkaz, jeho následky, čas a chyby. Při `npm run dev` se záznam ukládá do složky `logs` (není v gitu), jinak zůstává v prohlížeči a jde stáhnout v Nastavení nebo po konci hry. Nikam se neposílá. Z počátečního stavu a příkazů jde partii přesně přehrát, rozbor tak pozná i chybu v pravidlech.

## Ovládání

Myší nebo dotykem: kostku přetáhni na Pohyb či Energii, větev vyber v pultu nebo přímo na plánu, kolečkem či prsty přibližuj. Klávesy: mezerník potvrdí, `1` až `4` vybírá možnost, `Z` zpět, `Y` znovu, `P` pauza, `S` přeskočí animaci, `M` zvuk.

## Jak je to postavené

- `src/engine`: pravidla v čistém TypeScriptu bez UI. Stav je neměnný, příkaz vrací nový stav a seznam událostí, generátor náhody je součástí stavu.
- `src/board`: stanice ve skutečném 3D (Three.js): mapa, roboti, kostky, částice a animace událostí. Popisky se kreslí na průhledné plátno nad ní. Kvalita se sama přizpůsobí počítači; bez WebGL se ukáže plochý plán.
- `src/game`: propojení (fronta animací, pauza, boti, ukládání, denní výzva, poznámky Správce) a syntetizovaný zvuk s hudbou.
- `src/ui`: rozhraní v Reactu.

Grafika i zvuk vznikají v kódu. Písma Big Shoulders Stencil a IBM Plex Mono jsou pod licencí SIL OFL (`src/fonts`).

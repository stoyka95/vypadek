# Rovnováha a odchylky od návrhu

Verze 2 nahradila jednorázový závod k Jádru třemi směnami s bodováním. Návrh z [design.md](design.md) zůstává základem (dvě kostky, tři větve, šachty, terminály), ale konec hry a body jsou jiné.

## Proč

První verze končila po 6 až 7 kolech a ve stejně hrajících čtveřicích vyhrál ten, kdo první doběhl (88 %). Nová pravidla stojí na těchto zásadách:

- **Riziko a odměna:** data mají cenu až po nahrání v Jádru, do té doby o ně jde přijít v duelu.
- **Série:** každý tah na jiném užitečném poli zvyšuje odměnu, promarněný tah ji ruší.
- **Pomoc poslednímu bez trestání vedoucího:** nouzový příděl po směně, zásilky častěji padají před posledního.
- **Napětí roste:** v poslední směně platí nahraná data 150 %.
- **Viditelný cíl:** dvě zakázky stále rozehrané, vyznamenání i události se ohlašují předem.

Triky s „těsně vedle“ a náhodné odměny bez ohlášení ve hře záměrně nejsou.

## Měření

Simulace `SMENA=14 npm run sim -- 800`, čtyři normální boti, 42 kol:

- výhry podle pozice u stolu (2000 her): 26,9 / 23,8 / 23,6 / 25,6 %. První na tahu měl výhodu, proto startovní energie 0, 3, 8, 12
- vedoucí po 1. směně vyhrál 34 % her, po 2. směně 41 % (800 her, startovní energie před poslední úpravou)
- odkud jsou body: data 52 %, zakázky 20 %, série 12 %, sestupy 9 %, zbytek vyznamenání, duely a zůstatek
- úrovně botů proti sobě (lehký / normální / chytrý): výhry 0 / 34 / 66 %

Prázdné tahy (hráč nic nezískal ani neudělal) tvoří u botů 3,7 %, téměř vždy jde o stání po nezaplaceném rušení. Záznam partie, kde hráč volil bez rozmyslu, jich ukázal 58 %, proto chodba a rozcestí dávají 20 bodů za průzkum a opravené rušení 40.

Délka hry v minutách je odhad: 35 s na tah člověka a 9 s na tah bota. Počet kol se podle něj nastaví při spuštění.

## Mapa ve verzi 3

Stanici tvoří tři sály kolem nádvoří s Jádrem (61 polí). Vnější stranou sálu vede chodba s energií, vnitřní stranou archiv s daty, středem zamčená šachta. Rozložení je v `scripts/gen-map.mjs`, půdorys pro vykreslení v `src/board/plan.ts`; rozměry v obou souborech musí sedět. Nová pole: trezor (2 data za energii) a potrubí (posune o kus dál). Při tahu člověka kamera jde s figurkou, v nastavení se to dá vypnout.

## Verze 4

Čísla níže platí pro současná pravidla, oddíl Měření výše popisuje starší verzi.

- **Skutečné volby.** Trezor vydá jedna data, dvě s rizikem poplachu, nebo se dá nechat. Rušení jde zaplatit, přečkat, nebo prorazit hodem. V duelu si obě strany vybírají sázku 0 až 3 energie, nebo ho vyzvaný odmítne.
- **Případy** mají tři navazující kroky, poslední se plní až ve druhé polovině směny. Může padnout všech 27 trojic případů.
- **Operátoři** mají každý jednu schopnost a boti podle ní i povahu: spěchá, opatrný, zvědavý, rváč.
- **Denní výzva** dává všem ve stejný den stejnou stanici i kostky, 6 kol ve směně.

Simulace, 42 kol, `SMENA=14 npm run sim -- <her> <boti> rotace`:

| Co | Naměřeno |
| --- | --- |
| Čtyři normální boti, výhry podle pozice (900 her) | 25,9 / 23,4 / 25,8 / 24,9 % |
| Vedoucí po 1. a po 2. směně nakonec vyhrál | 34 a 45 % |
| Chytrý bot proti dvěma normálním (900 her) | 51 % výher |
| Lehký bot proti dvěma normálním (1200 her) | 11 % výher |
| Trezor u chytrého bota: jedna data / dvoje / nechat | 1068 / 4359 / 7 |
| Rušení u chytrého bota: zaplatit / přečkat / prorazit | 875 / 295 / 0 |
| Rušení u normálního bota: zaplatit / přečkat / prorazit | 722 / 340 / 64 |
| Duel: přijmout / odmítnout | 5789 / 1917 |
| Výhry podle schopnosti; bez schopnosti | 32 až 38 %; 28 % |

Ve třech hráčích má první u stolu mírnou výhodu (35 až 38 % výher místo 33 %).

## Výkon

Na slabší grafice (Intel UHD) se obraz dřív zastavoval až na 1,2 s. Karta dostávala snímky rychleji, než je stíhala, a ty se jí hromadily. Hra teď pošle další snímek, až když jsou nejvýš dva rozpracované; nejdelší pauza ve stejném měření klesla na 0,12 s. Na střední kvalitě leží na podlaze stín spočítaný předem, živé stíny má jen vysoká kvalita. Měřilo se, když kartu zatěžoval i jiný program, takže počet snímků za sekundu (kolem 20) není směrodatný.

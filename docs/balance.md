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

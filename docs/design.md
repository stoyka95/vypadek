# Výpadek – návrh deskovky (pracovní název)

Dec 9, 2026 · @Mykola Stoyka

> Původní návrh z 9. 12. 2026, ponechaný beze změny jako zadání. Hra se od něj odchýlila: je ve 3D, hraje se na tři směny a boduje se nahrávání dat. Současná pravidla popisuje [README](../README.md), důvody a měření [balance.md](balance.md).

## Koncept

Výpadek je 2D desková hra pro 2–4 hráče (hot-seat nebo proti botům) v opuštěné výzkumné stanici, kde po havárii zůstala jen nouzová energie a řídicí AI, které nelze věřit. Hráči jsou operátoři, kteří se musí probít k Jádru stanice dřív než ostatní a odnést si co nejvíc dat. Základ je kostka a cesta s rozcestími jako ve Hře života, ale každý hod je rozhodnutí, ne jen osud.

Tři věci, které hru odlišují od Hry života:

- **Dvě kostky, ty rozdělíš.** Jednu použiješ na pohyb, druhou na energii (měnu hry).
- **Zkrácené úseky se hackují a mají majitele.** Kdo zamčenou servisní šachtu odemkne, vybírá z ní mýtné od ostatních. Nápad vychází z obsazování tras v Ticket to Ride.
- **Vítěz se určuje body, ne jen pořadím v cíli.** Datové fragmenty z vedlejších křídel a zbylá energie mohou přeskočit hráče, který dorazil první.

Ton: napětí a osamělost, ne akce – tma, bzčení, texty ze starých záznamů. Hra nezobrazuje násilí; hrůza vzniká z atmosféry a nejistoty.

## Průběh tahu

Tah má šest kroků a až do potvrzení se dá vracet.

1. Hodíš dvěma kostkami (d6).
2. Přiřadíš je: jedna kostka je **Pohyb** (tolik polí), druhá je **Energie** (hodnota ÷ 2 nahoru, tedy 1–3 energie).
3. Jdeš po chodbách. Na rozcestí vybereš větev; na zamčené šachtě zaplatíš hack nebo mýtné.
4. Vyhodnotí se pole, na kterém skončíš.
5. Volitelně utratíš energii (servisní dok, hack šachty).
6. Potvrdíš konec tahu.

### Typy polí

| Pole | Efekt |
| --- | --- |
| Napájecí uzel | +2 energie |
| Terminál | Záznam s volbou A/B (např. otevřít zamčenou laboratoř, nebo ji obejít); rozhoduješ, nelosuješ |
| Datový fragment | +1 fragment (bod na konci); jen v archivních křídlech |
| Rušení | Zaplatíš 1 energii, jinak ztratíš pohyb příštího tahu |
| Servisní dok | Za 3 energie získáš modul |

### Moduly (jeden na hráče, první návrh)

- **Servopohon:** +1 k pohybu.
- **Stínění:** rušení tě nezpomalí.
- **Konvertor:** +1 energie z napájecích uzlů.

### Volitelný modul: Správce (můj návrh, není v základních pravidlech)

Neutrální figurka AI začíná na startu a po každém kole se posune o 1–3 pole po hlavní trase; pole, kterými projde, zhasnou a stávají se Rušením. Zvyšuje napětí a nutí hráče nezdržovat se. Riziko: může tvrdě trestat opozdilce, proto ho zatím bereme jen jako volitelnou variantu k ověření simulací.

## Mapa a rozcestí

Mapa je graf zhruba 48 polí: společný start (nouzová kabina), jeden cíl (Jádro) a tři hlavní rozcestí. Každé rozcestí nabízí tři druhy větví:

- **Hlavní chodba:** delší, hodně napájecích uzlů, žádné rušení.
- **Archivní křídlo:** boční smyčka s datovými fragmenty a rušením; vrací se zpět na hlavní trasu.
- **Servisní šachta:** nejkratší, ale zamčená (viz další sekce).

Mapa se ukládá jako data (pole, spojení, typy), takže další patro stanice přibude bez změny kódu. Počet polí je odhad; správnou délku hry (cíl kolem 15–20 minut) ukáže až simulace s boty.

## Zkrácené úseky (servisní šachty)

Šachta ušetří zhruba 6–10 polí, ale musí se odemknout energií a nese riziko.

- **Hack:** první hráč, který šachtu chce, zaplatí 3–5 energie a stane se jejím majitelem. Šachta zůstává odemčená do konce hry.
- **Mýtné:** majitel prochází zdarma, ostatní platí majiteli 1 energii za průchod.
- **Riziko:** každá šachta obsahuje jedno pole Rušení, takže není vždy výhodná.
- **Interakce:** drahý hack se vyplatí hlavně tehdy, když šachtu budou používat i soupeři, takže má smysl sledovat, kam se kdo chystá.

Vizuálně šachta po hacku naskočí barvou majitele, takže je pořád vidět, komu patří.

## Konec hry a bodování

Hra končí, když první operátor dorazí do Jádra; ostatní dohrají kolo, aby každý odehrál stejný počet tahů. Vyhrává nejvíc bodů.

| Zdroj bodů | Hodnota |
| --- | --- |
| Datový fragment | 1 bod za kus |
| Pořadí v Jádru | 5 / 3 / 1 / 0 bodů (kdo nedorazil, 0) |
| Zbylá energie | 1 bod za každé 3 energie |

Body mají zabránit situaci, kdy vyhraje vždy ten, kdo má nejlepší hody. Hodnoty jsou první odhad k ověření simulací.

## Funkce: zpět, pauza a play

Sekce vychází z tvého zadání; v náhledové stránce Game of Life 2 se undo ani pauza nezmiňují, jsou tedy mé doplnění.

- **Zpět (undo, redo):** do potvrzení tahu lze vracet jednotlivé kroky (volba větve, platba, nákup). Hozené kostky se nevracejí, generátor náhody je součástí stavu, takže hod nejde přehodit. Volitelně v solo hrách „vrátit poslední kolo“.
- **Pauza / Play:** pauza zastaví animace i tahy botů, Play pokračuje. Boti mají rychlost ×1 / ×2 / ×4 a tlačítko „přeskočit animaci“.
- **Uložení:** rozehraná hra se ukládá do prohlížeče (localStorage), takže funguje i offline jako PWA.
- **Nastavení:** počet hráčů, člověk nebo bot, obtížnost botů, úroveň animací (plná / snížená, respektuje systémové omezení pohybu).

## Boti (AI)

Bot je funkce, která dostane stav hry a vrátí příkaz stejný jako ten, který dává člověk, takže nemá žádná zvláštní práva.

- **Snadný:** náhodný legální tah.
- **Normální:** ohodnotí možnosti podle vzdálenosti k Jádru, energie, fragmentů a ceny šachet.
- **Chytrý:** projde možná rozdělení kostek a odhadne průměrný výsledek příštího hodu (expectimax do hloubky 2).

Boti slouží i k ladění pravidel: engine zvládne tisíce simulovaných her bez UI a z nich je vidět, jestli některá šachta nebo modul není příliš silný.

## Vizuál a animace

Styl: temná sci-fi stanice. Černé pozadí, studená azurová a fosforově zelená pro systémy, červená jen pro nebezpečí. Mapa vypadá jako technické schéma stanice, rozhraní jako terminál s monospace písmem. Hrůza vzniká z atmosféry (tma, nouzové světlo, šum, nejisté texty záznamů), hra nezobrazuje zranění ani krev.

- **Hod kostek:** datové kostky, jejichž čísla se rychle mění, než se ustálí; pak je přetáhneš na Pohyb a Energii.
- **Pohyb figurky:** dron přeskakuje po uzlech a za sebou nechává krátkou digitální stopu; napájecí uzly pulzují proudem po vedení.
- **Hack šachty:** ukazatel postupu, zámek se přepne na barvu majitele a světla v šachtě naskočí v kaskádě.
- **Rušení:** pole se zašumí a obraz se krátce rozpadne.
- **Terminál:** text se píše po znacích a volby A/B se objeví jako příkazy.
- **Zvuk:** tichý ambient, relé a výstražný tón; pro tuto náladu je zvuk důležitý, ale musí jít vypnout.

Všechny animace jdou z událostí enginu (viz technický návrh), takže je lze přeskočit, zrychlit nebo zastavit. Glitch a blikání musí být mírné (žádné rychlé záblesky), vypnutelné a v souladu se systémovým omezením pohybu. Grafika musí být vlastní nebo licenčně čistá a nesmí kopírovat vzhled konkrétních filmů ani her.

## Technický návrh

Cíl je web/PWA ve 2D, které běží na PC i mobilu a nasazuje se na Vercel. Klíčové je oddělit pravidla od vykreslení, protože na tom stojí zpět, pauza, boti i simulace.

- **Stack (můj návrh):** TypeScript, Vite, React, vite-plugin-pwa, testy ve Vitestu.
- **Engine:** čistý TypeScript bez UI. Stav je neměnný objekt, tahy jsou příkazy (hod kostkami, přiřazení kostek, volba větve, hack šachty, nákup modulu, konec tahu). Funkce vezme stav a příkaz a vrátí nový stav a seznam událostí („kostky padly“, „figurka se pohnula“, „šachta odemčena“).
- **Náhoda:** seedovaný generátor, jehož stav je součástí herního stavu. Hra je reprodukovatelná a kostky nejde přehodit pomocí zpět.
- **Zpět:** zásobník předchozích stavů v rámci tahu.
- **UI a animace:** UI jen přehrává události z fronty. Pauza frontu zastaví, rychlost mění časování, přeskočení dokončí události okamžitě.
- **Vykreslení:** SVG a animační knihovna (GSAP nebo Framer Motion) pro zhruba 48 polí. PixiJS jen pokud šumové a částicové efekty SVG nezvládne; je to odhad, ne změřený výsledek.
- **Uložení:** localStorage (stav a seed). Online multiplayer je mimo rozsah.

## Etapy a první prompt pro Claude Code

1. Engine a testy bez UI, včetně simulace bot proti botům v příkazové řádce.
2. Statická mapa v SVG, figurky, hot-seat s jednoduchým UI.
3. Fronta animací, pauza/play/rychlost, zpět.
4. Šachty, terminály, moduly, bodování.
5. Boti ve třech úrovních a ladění rovnováhy simulacemi.
6. Vizuální a zvukové dolaďování, PWA, nasazení na Vercel.

První prompt (návrh ulož do projektu jako docs/design.md):

```text
Vytvoř nový projekt (Vite, React, TypeScript, Vitest) pro 2D deskovku „Výpadek“ podle docs/design.md. Zatím nic nevykresluj.

Krok 1: napiš čistý herní engine v src/engine bez závislosti na UI: neměnný stav, příkazy (rollDice, assignDice, chooseBranch, hackShaft, buyModule, endTurn), seedovaný generátor náhody uložený ve stavu a seznam událostí pro animace. Mapa je data (JSON): pole, spojení, typy polí, šachty.
Krok 2: testy pravidel, determinismu podle seedu a zpět v rámci tahu.
Krok 3: CLI skript, který odsimuluje 1000 her bot proti botům a vypíše výhry podle pozice, průměrnou délku hry a počet hacků každé šachty.
Než začneš, zeptej se mě na nejasnosti s možnostmi na výběr.
```

## Prompt: plán, zadání a rozdělení modelů

Tento prompt je vhodnější vstup než ten první (jeho kroky se získají jako úkoly v plánu). Nechá Claude Code nejdřív sestavit plán, pak ho rozdělit na zadání a každé svěřit nejlevnějšímu modelu, který ho zvládne. Opus zůstává jen na složité části.

| Model | Na co |
| --- | --- |
| Haiku | Mechanická, jasně zadaná práce: scaffolding, konfigurace, kostry testů, data mapy, texty záznamů, README |
| Sonnet | Běžná implementace: UI, příkazy enginu podle hotového návrhu, animační fronta, boti Snadný a Normální, opravy s jasnou příčinou |
| Opus | Architektura enginu, vyvažování pravidel podle simulací, bot Chytrý, chyby s nejasnou příčinou, revize etap |

```text
Máš postavit 2D deskovku „Výpadek“ podle docs/design.md. Postupuj podle těchto kroků a šetři drahé modely.

1. PLÁN (v plan mode, zatím nic nepiš do kódu): přečti docs/design.md a vytvoř docs/plan.md. Etapy z návrhu rozděl na malé úkoly. U každého úkolu uveď cíl, vstupní soubory, kritérium hotovo (test nebo ověřitelný výstup), závislosti a model podle pravidel níže. Plán mi ukaž a počkej na schválení. Nejasnosti se mě zeptej s možnostmi na výběr.

2. PŘIDĚLENÍ MODELŮ:
- haiku: mechanická a jasně zadaná práce (scaffolding projektu, konfigurace Vite/PWA/Vitest, přejmenování, formátování, kostry testů, data mapy podle hotového schématu, texty terminálových záznamů, README).
- sonnet: běžná implementace s jasným zadáním (komponenty a UI, příkazy enginu podle hotového návrhu, testy, animační fronta, uložení, boti Snadný a Normální, opravy chyb s jasnou příčinou).
- opus: jen složité věci (architektura enginu: stav, příkazy, události, zpět; vyvažování pravidel podle simulací; bot Chytrý; chyby s nejasnou příčinou; revize dokončených etap).
Když si nejsi jistý, zvol levnější model. Pokud úkol dvakrát neprojde testy, eskaluj ho o stupeň výš.

3. SUBAGENTI: vytvoř v .claude/agents/ tři subagenty: mech-haiku (model: haiku), dev-sonnet (model: sonnet), architect-opus (model: opus), každý s krátkým popisem, kdy se používá. Hlavní konverzace jen deleguje, integruje výsledky a hlídá plán.

4. ZADÁNÍ: každý úkol předej subagentovi jako samostatné zadání: cíl, soubory, kritérium hotovo, co nesmí měnit. Subagent vrátí stručné shrnutí změn a výsledek testů, ne celý kód.

5. KONTROLA: po každé etapě spusť testy, doplň do docs/plan.md tabulku, který model dělal který úkol, a stručně mi řekni, co je hotovo. Pak se zeptej, zda pokračovat další etapou.

Začni krokem 1.
```

### Jak to spustit

- Spusť Claude Code s aliasem `opusplan` (`claude --model opusplan`, nebo `/model opusplan` v běžící relaci): v plan mode běží Opus, při provádění Sonnet. Tak Opus plánuje jen jednou a hlavní konverzace pak běží na levnějším modelu.
- Aliasy `haiku`, `sonnet` a `opus` v poli `model` subagentů se přeloží na aktuální verze modelů, takže nemusíš psát konkrétní ID.
- Výchozí model pro subagenty bez pole `model` jde nastavit proměnnou prostředí `CLAUDE_CODE_SUBAGENT_MODEL`.
- **Ověř, že routing opravdu funguje.** V dokumentaci je pole `model` popsané, ale na GitHubu je nahlášená chyba, že u některých verzí se model subagenta ignoruje a běží na modelu hlavní relace. Zkontroluj to v `/agents` a v přehledu využití; pokud se model neuplatní, přepínej ručně přes `/model`.
- Delegování má vlastní režii (každý subagent načítá kontext), takže u malých úkolů se nemusí vyplatit; úspora záleží na velikosti úkolů, číslo uvést neumím.

## Rizika a otevřené otázky

- **Čísla jsou odhad.** Ceny hacků, mýtné, bodování a počet polí nejsou otestované; k tomu slouží etapa 5.
- **Sněhová koule.** Vedoucí hráč může zrychlovat; body a mýtné to mají vyrovnávat, Správce by naopak mohl tvrdě trestat opozdilce.
- **Výklad zadání.** „Zkrácené úseky“ jsem pochopil jako zkratky, „stop play“ jako pauzu a pokračování plus rychlost botů. Pokud jsi myslel něco jiného, přepíšu to.
- **Téma.** Název a sci-fi horor jsou pracovní a dají se změnit bez zásahu do pravidel.
- **Zvuk a grafika.** Potřebují vlastní nebo licenčně čisté podklady.

### Zdroje

- [The Game of Life 2 (Marmalade Game Studio)](https://www.marmaladegamestudio.com/games/the-game-of-life-2), otevřeno 2026-12-09; stránka undo ani pauzu nezmiňuje.
- [Ticket to Ride, pravidla (PDF)](https://ncdn0.daysofwonder.com/tickettoride/en/img/tt_rules_2015_en.pdf): nepodařilo se načíst, vycházím z obecné znalosti hry.
- [Carcassonne, pravidla (PDF)](https://cundco.de/media/db/e5/fa/1715104325/cc-3-0-rules-supplemental.pdf?ts=1773928855): otevřeno, v návrhu zatím nepoužito.

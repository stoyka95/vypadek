# Plán verze 4

Vychází z revize 23. 12. 2026: hra v prohlížeči (1920×1080, 1440×900, 375×812), přes 2 000 her botů a měření výkonu na Intel UHD.
Po každé fázi: `npm test`, typová kontrola, e2e, snímky v prohlížeči, commit a push.

## Výchozí měření

| Co | Teď | Cíl |
|---|---|---|
| Tahy dvou botů za kolo (rychlost 1×) | 10 až 17 s | do 6 s (výsledek 5,2 až 6,6 s) |
| Kreslicích volání na snímek (střední kvalita) | 1 057 | do 350 |
| Medián snímku při střední / vysoké kvalitě | 16,7 / 33,3 ms | 16,7 ms se stíny |
| Trezor otevřít / nechat (chytrý bot) | 3 447 / 0 | menší volba aspoň 15 % |
| Rušení zaplatit / jinak | 1 252 / 1 | menší volba aspoň 15 % |
| Duel přijmout / odmítnout | 4 931 / 0 | menší volba aspoň 15 % |
| Případ vyřešený do 3. kola směny | 65 % | poslední krok až ve druhé polovině směny |
| Různé trojice případů | 3 z 27 | 27 |
| Terminály, kde jedna odpověď má přes 90 % | 12 z 16 | nejvýš 4 |
| Výhry lehkého bota proti normálním | 0 % | 5 až 15 % |

## Fáze 1: rychlé opravy UI a UX

- [x] 1.1 Návod a „Co je co“: data jsou fotka, reproduktor a baňka, ne kosočtverec
- [x] 1.2 Rádce drží jeden cíl na celý tah a řekne, proč se mění
- [x] 1.3 Jedno místo pro oznámení, vždy jen jedno najednou; karta případu nezakrývá sektor 1
- [x] 1.4 Pravý panel: případ rozbalený, zakázky stručně, vyznamenání sbalená
- [x] 1.5 Červená jen pro nebezpečí; štítky hráčů se neořezávají
- [x] 1.6 Mobil: větší mapa, nižší panel, tlačítka jen s ikonou, větší písmo
- [x] 1.7 Duel řekne, kdo je soupeř a co veze
- [x] 1.8 Vyhlášení směny neprozradí další směnu
- [x] 1.9 Tah bota do 3 sekund a shrnutí, co se změnilo pro hráče
- [x] 1.10 Rady v prvních tazích místo čtení návodu
- [x] 1.11 Oprava losování případů
- [x] 1.12 Lehký bot hraje rozumně, jen s chybami

## Fáze 2: 3D grafika a výkon

- [x] 2.1 Sloučit nehybné části a opakované předměty
- [x] 2.2 Měkké stíny pod předměty a v rozích i při střední kvalitě
- [x] 2.3 Pořadí jasu: figurka na tahu, dostupná pole, data; ostatní tlumeně
- [x] 2.4 Kamera: střed záběru bez prázdné tmy, zeď před figurkou zprůhlední
- [x] 2.5 Povrchy podle sektoru: spáry, škrábance, mokrá podlaha
- [x] 2.6 Kostky jen ve 3D, v panelu zůstanou malé číslice

## Fáze 3: skutečné volby

- [x] 3.1 Trezor: vzít jeden kus levně, nebo dva s rizikem poplachu
- [x] 3.2 Rušení: zaplatit, stát, nebo projít a ztratit kus dat
- [x] 3.3 Duel se sázkou: kolik dat riskuješ, tolik můžeš získat
- [x] 3.4 Případ směny na tři kroky, body za každý
- [x] 3.5 Výměna zakázky; „Potrubí“ a „Rušení“ stačí jednou
- [x] 3.6 Vyrovnané odpovědi na terminálech; všechny příběhy se objevují
- [x] 3.7 Boti a rádce nové volby umí; nové měření v docs/balance.md

## Fáze 4: zážitek

- [x] 4.1 Velké chvíle (Jádro, trezor, duel): napětí, vrchol, doznění
- [x] 4.2 Stanice s každou směnou tmavne a chátrá, v poslední je poplach
- [x] 4.3 Správce komentuje, co hráč dělá
- [x] 4.4 Hudba podle situace, jiný zvuk v každém sektoru
- [x] 4.5 Operátoři s vlastní schopností, boti s povahou
- [x] 4.6 Denní výzva a vzhled figurek za nálezy
- [x] 4.7 Konec hry ukáže nejlepší tah a nové nálezy

## Závěrečná kontrola

- [x] Jednotkové testy (45), typy, sestavení, e2e (22)
- [x] Simulace botů: cíle z tabulky nahoře (čísla v [balance.md](balance.md))
- [x] Celá partie v prohlížeči na počítači, mobilu i tabletu
- [x] README, docs/design.md a docs/balance.md odpovídají hře
- [x] Push a zelená kontrola na GitHubu

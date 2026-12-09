# Rovnováha a odchylky od návrhu

Návrh sám říká, že čísla jsou odhad k ověření simulací. S původními hodnotami trvala hra 5 kol a v 91 % případů vyhrál ten, kdo první doběhl do Jádra.

| Věc | Návrh | Hra | Proč |
| --- | --- | --- | --- |
| Počet polí | asi 48 | 64 | spojovací chodby mezi sektory prodlužují hru a nezlevňují šachty |
| Hack | 3 až 5 | 4, 5, 6 | levné šachty se vyplatily vždy |
| Napájecí uzel | +2 | +3 | hlavní chodba byla nejslabší větev |
| Body za energii | 1 za 3 | 1 za 4 | hromadění energie přebilo fragmenty |
| Startovní energie | neuvedeno | 2, 3, 3, 4 podle pořadí | vyrovnává výhodu prvního na tahu |
| Vykreslení | SVG | Canvas 2D | světla, záře a částice by SVG nezvládlo plynule |

Beze změny: mýtné 1, modul za 3, body za pořadí 5 / 3 / 1 / 0, fragment za bod.

## Měření

2000 her čtyř botů, kteří se liší jen tím, jak moc spěchají (od sběrače po sprintera, střídají místa u stolu): výhry 19 %, 21 %, 27 % a 33 %. První v Jádru vyhrál v 60 % her. Žádný styl tedy nevyhrává spolehlivě, rychlost je mírně ve výhodě.

Když hrají čtyři stejní normální boti, vyhrává první v Jádru v 88 % her: všichni pak spěchají stejně a rozhodují hody. Z modulů boti kupují téměř jen servopohon, stínění a konvertor jsou zatím slabší.

Délka hry je asi 6 až 7 kol, zhruba 26 tahů ve čtyřech. Herní dobu s lidmi simulace neumí změřit; cíl 15 až 20 minut může být s rychlými hráči kratší.

Správce nemá na poměr výher podle pozice u stolu velký vliv, zůstává volitelný.

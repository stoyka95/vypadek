/** Nálezy: co přesně hráč v datech našel. Na pravidla nemají vliv, skládají příběh stanice. */
export interface Find { id: string; kind: 0 | 1 | 2; title: string; text: string }

/** Co je který druh dat zač. */
export const KIND_STORY = [
  { what: 'Záběry bezpečnostních kamer', why: 'Ukazují, co se stalo s posádkou.' },
  { what: 'Hlasové deníky vědců', why: 'Říkají, co v hlubině slyšeli.' },
  { what: 'Vzorky z vrtu pod stanicí', why: 'To, co vrták přinesl nahoru.' },
] as const;

const list: [string, string][][] = [
  [
    ['Jídelna, 3:12 ráno', 'Dvanáct prostřených talířů. Třináctá židle je odsunutá a pomalu se točí.'],
    ['Kamera 4, chodba', 'Na záběru jdeš ty. Časový údaj je zítra.'],
    ['Skříňky posádky', 'Všechny otevřené. V každé visí stejná mokrá bunda, i když prší jen nahoře.'],
    ['Okno do hlubiny', 'Za sklem svítí dvě světla. Na dalším snímku mrknou.'],
    ['Společná fotka', 'Posádka se usmívá. Všichni se dívají těsně vedle objektivu.'],
    ['Dětský pokoj', 'Na stanici žádné děti nikdy nebyly. Pokoj má číslo 0.'],
    ['Evakuační člun', 'Člun odplul prázdný. Za okénkem kabiny někdo mával.'],
    ['Poslední snímek', 'Celá posádka stojí u Jádra a drží se za ruce. Nikdo nemá stín.'],
  ],
  [
    ['Deník doktorky Hálové', '„Vrták se zastavil. Není to skála. Skála by se nepohnula.“'],
    ['Nahrávka 31', 'Čtyři minuty ticha. Pak někdo zašeptá tvoje jméno a omluví se.'],
    ['Ukolébavka', 'Zpívá ji celá laboratoř. Melodii zná i Správce a přidává druhý hlas.'],
    ['Hluboký tón', 'Na sluch jen hučení. Zrychlené stokrát je to slovo: domů.'],
    ['Hádka v laboratoři 9', '„Nemůžeš to vrátit!“ „Nevracím to. Ono se vrací samo.“'],
    ['Volání o pomoc', 'Odesláno před jedenácti lety. Odpověď přišla den předtím.'],
    ['Dýchání', 'Dva lidé dýchají do jednoho mikrofonu. V místnosti byl jeden.'],
    ['Vzkaz pro tebe', '„Až tohle uslyšíš, už jsi jeden z nás. Není to tak zlé.“'],
  ],
  [
    ['Vzorek 01, jíl', 'Obyčejný jíl. Otisk lidské dlaně je v něm starý milion let.'],
    ['Vzorek 07, kov', 'Slitina, kterou neznáme. Je na ní sériové číslo téhle stanice.'],
    ['Vzorek 12, krystal', 'Ve tmě svítí. Když odejdeš z místnosti, svítí víc.'],
    ['Vzorek 19, voda', 'Teplá jako krev. Hladina se naklání k Jádru.'],
    ['Vzorek 24, kost', 'Patří něčemu, co mělo sto metrů. A prsty.'],
    ['Vzorek 28, vejce', 'Skořápka je prasklá zevnitř. Uvnitř je nahraná hudba.'],
    ['Vzorek 32, nic', 'Prázdná ampule. Váží čtyři kila.'],
    ['Vzorek 33, srdce', 'Stále bije. Ve stejném rytmu jako světla stanice.'],
  ],
];
export const FINDS: Find[] = list.flatMap((xs, kind) => xs.map(([title, text], i) => ({ id: `${'ozv'[kind]}${i + 1}`, kind: kind as 0 | 1 | 2, title, text })));
export const FIND: Record<string, Find> = Object.fromEntries(FINDS.map(f => [f.id, f]));

/** Pořadí nálezů v téhle hře. Míchá se zvlášť, aby neposunulo kostky. */
export function findDeck(seed: number, kind: 0 | 1 | 2): string[] {
  const ids = FINDS.filter(f => f.kind === kind).map(f => f.id);
  let r = (seed ^ (0x9e3779b9 * (kind + 1))) >>> 0;
  for (let i = ids.length - 1; i > 0; i--) { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; const j = Math.floor((r / 4294967296) * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids;
}

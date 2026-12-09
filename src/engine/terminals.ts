export interface Effect { energy?: number; fragments?: number; stall?: boolean; boost?: number; others?: number }
export interface TerminalOption { label: string; cmd: string; effect: Effect; after: string }
export interface Terminal { id: string; title: string; text: string; A: TerminalOption; B: TerminalOption }

const list: Terminal[] = [
  { id: 't1', title: 'Záznam 014, obytný sektor',
    text: 'Nouzové světlo na chodbě bliká v pravidelném rytmu. Někdo ho přeprogramoval. Tři krátké, pauza, tři krátké. Vypadá to jako pozdrav.',
    A: { label: 'Odpojit okruh', cmd: 'odpojit', effect: { energy: 2 }, after: 'Světlo zhaslo. V dálce se rozsvítilo jiné.' },
    B: { label: 'Odpovědět', cmd: 'odpovedet', effect: { boost: 2 }, after: 'Dveře na konci chodby se otevřely samy.' } },
  { id: 't2', title: 'Záznam 027, archiv ubikací',
    text: 'Karanténa zrušena. Karanténa nikdy nezačala. Karanténa zrušena. Soubor má 4 112 stran a všechny jsou stejné. Skoro všechny.',
    A: { label: 'Najít tu jinou stranu', cmd: 'hledat', effect: { fragments: 1, stall: true }, after: 'Strana 2 907. Je na ní seznam operátorů. Dnešní datum.' },
    B: { label: 'Zavřít soubor', cmd: 'zavrit', effect: { energy: 1 }, after: 'Soubor se zavřel. Počet stran: 4 113.' } },
  { id: 't3', title: 'Laboratoř 3, dveřní panel',
    text: 'Laboratoř je zamčená zevnitř. Na displeji svítí obsazenost 0. Zámek se dá přepálit.',
    A: { label: 'Otevřít laboratoř', cmd: 'otevrit', effect: { energy: -2, fragments: 1 }, after: 'Uvnitř nikdo. Na stole teplý hrnek a datový nosič.' },
    B: { label: 'Obejít ji', cmd: 'obejit', effect: { boost: 1 }, after: 'Za zády slyšíš cvaknutí zámku. Obsazenost 1.' } },
  { id: 't4', title: 'Správce, evidence posádky',
    text: 'Vaše jméno není na seznamu posádky. Seznam je přitom úplný. Přejete si být přidáni?',
    A: { label: 'Nechat se přidat', cmd: 'pridat', effect: { energy: 4, stall: true }, after: 'Vítejte zpět. Vaše směna trvá 11 let.' },
    B: { label: 'Odmítnout', cmd: 'odmitnout', effect: { boost: 2 }, after: 'Rozumím. Značím vás jako návštěvu.' } },
  { id: 't5', title: 'Rozvodna, přesměrování',
    text: 'Okruhy ostatních operátorů vedou přes tuhle skříň. Přepnutí jim sebere proud. Poznají to, ale nepoznají kdo.',
    A: { label: 'Přesměrovat proud', cmd: 'presmerovat', effect: { energy: 1, others: -1 }, after: 'Relé přeskočilo. Někde vedle kdosi zaklel.' },
    B: { label: 'Nechat být', cmd: 'nechat', effect: { energy: 2 }, after: 'Skříň tiše přede. Nabíjíš se z rezervy.' } },
  { id: 't6', title: 'Strojovna, čítač hodin',
    text: 'Čítač provozu běží pozpátku. Zbývá minus 312 dní. Paměť čítače je plná něčeho, co nejsou hodiny.',
    A: { label: 'Zkopírovat paměť', cmd: 'kopirovat', effect: { energy: -3, fragments: 1, boost: 1 }, after: 'Kopie hotova. Čítač se zastavil. Pak začal počítat nahoru.' },
    B: { label: 'Restartovat čítač', cmd: 'restart', effect: { energy: 2 }, after: 'Čítač ukazuje nulu a drží ji.' } },
  { id: 't7', title: 'Záznam 311, hlasový deník',
    text: 'Slyšíš vlastní hlas. Klidně a pomalu čte záznam, který jsi ještě nepořídil.',
    A: { label: 'Poslouchat dál', cmd: 'prehrat', effect: { fragments: 2, stall: true }, after: 'Záznam končí větou: teď to vypni a běž.' },
    B: { label: 'Vypnout', cmd: 'vypnout', effect: { energy: 2 }, after: 'Ticho. Přehrávač ale dál ukazuje, že hraje.' } },
  { id: 't8', title: 'Předsíň Jádra',
    text: 'Děkuji, že jste přišli. Dveře na vás čekaly. Než vejdete, mohu vám něco svěřit. Něco to bude stát.',
    A: { label: 'Vzít si to', cmd: 'prijmout', effect: { energy: -3, fragments: 2 }, after: 'Přeneseno. Prosím, neotevírejte to uvnitř.' },
    B: { label: 'Mlčet', cmd: 'mlcet', effect: { energy: 1 }, after: 'I to je odpověď. Uložena.' } },
];
export const TERMINALS: Record<string, Terminal> = Object.fromEntries(list.map(t => [t.id, t]));

export function describeEffect(x: Effect): string {
  const p: string[] = [];
  const sg = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
  if (x.energy) p.push(`${sg(x.energy)} energie`);
  if (x.fragments) p.push(`${sg(x.fragments)} ${x.fragments > 1 ? 'fragmenty' : 'fragment'}`);
  if (x.boost) p.push(`příští pohyb ${sg(x.boost)}`);
  if (x.others) p.push(`soupeři ${sg(x.others)} energie`);
  if (x.stall) p.push('příští tah bez pohybu');
  return p.join(', ');
}

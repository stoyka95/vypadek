export interface Effect { energy?: number; fragments?: number; stall?: boolean; boost?: number; others?: number; points?: number; card?: boolean }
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
    B: { label: 'Zavřít soubor', cmd: 'zavrit', effect: { energy: 4, points: 40 }, after: 'Soubor se zavřel. Počet stran: 4 113.' } },
  { id: 't3', title: 'Laboratoř 3, dveřní panel',
    text: 'Laboratoř je zamčená zevnitř. Na displeji svítí obsazenost 0. Zámek se dá přepálit.',
    A: { label: 'Otevřít laboratoř', cmd: 'otevrit', effect: { energy: -2, fragments: 1 }, after: 'Uvnitř nikdo. Na stole teplý hrnek a datový nosič.' },
    B: { label: 'Obejít ji', cmd: 'obejit', effect: { boost: 1, points: 80 }, after: 'Za zády slyšíš cvaknutí zámku. Obsazenost 1.' } },
  { id: 't4', title: 'Správce, evidence posádky',
    text: 'Vaše jméno není na seznamu posádky. Seznam je přitom úplný. Přejete si být přidáni?',
    A: { label: 'Nechat se přidat', cmd: 'pridat', effect: { energy: 4, stall: true }, after: 'Vítejte zpět. Vaše směna trvá 11 let.' },
    B: { label: 'Odmítnout', cmd: 'odmitnout', effect: { boost: 2 }, after: 'Rozumím. Značím vás jako návštěvu.' } },
  { id: 't5', title: 'Rozvodna, přesměrování',
    text: 'Okruhy ostatních operátorů vedou přes tuhle skříň. Přepnutí jim sebere proud. Poznají to, ale nepoznají kdo.',
    A: { label: 'Přesměrovat proud', cmd: 'presmerovat', effect: { energy: 4, others: -2 }, after: 'Relé přeskočilo. Někde vedle kdosi zaklel.' },
    B: { label: 'Nechat být', cmd: 'nechat', effect: { points: 30 }, after: 'Skříň tiše přede. Nabíjíš se z rezervy.' } },
  { id: 't6', title: 'Strojovna, čítač hodin',
    text: 'Čítač provozu běží pozpátku. Zbývá minus 312 dní. Paměť čítače je plná něčeho, co nejsou hodiny.',
    A: { label: 'Zkopírovat paměť', cmd: 'kopirovat', effect: { energy: -3, fragments: 1, boost: 1 }, after: 'Kopie hotova. Čítač se zastavil. Pak začal počítat nahoru.' },
    B: { label: 'Restartovat čítač', cmd: 'restart', effect: { energy: 2 }, after: 'Čítač ukazuje nulu a drží ji.' } },
  { id: 't7', title: 'Záznam 311, hlasový deník',
    text: 'Slyšíš vlastní hlas. Klidně a pomalu čte záznam, který jsi ještě nepořídil.',
    A: { label: 'Poslouchat dál', cmd: 'prehrat', effect: { energy: -3, fragments: 2, stall: true }, after: 'Záznam končí větou: teď to vypni a běž.' },
    B: { label: 'Vypnout', cmd: 'vypnout', effect: { fragments: 1, energy: 2 }, after: 'Ticho. Přehrávač ale dál ukazuje, že hraje.' } },
  { id: 't8', title: 'Předsíň Jádra',
    text: 'Děkuji, že jste přišli. Dveře na vás čekaly. Než vejdete, mohu vám něco svěřit. Něco to bude stát.',
    A: { label: 'Vzít si to', cmd: 'prijmout', effect: { energy: -6, fragments: 2 }, after: 'Přeneseno. Prosím, neotevírejte to uvnitř.' },
    B: { label: 'Mlčet', cmd: 'mlcet', effect: { energy: 1, points: 120 }, after: 'I to je odpověď. Uložena.' } },
  { id: 't9', title: 'Záznam 058, jídelna',
    text: 'Na výdejním pultu je prostřeno pro dvanáct. Jídlo je ještě teplé. Stanice má podle evidence nula obyvatel.',
    A: { label: 'Vzít si porci', cmd: 'vzit', effect: { energy: 3, points: 60 }, after: 'Chutnalo to jako domov. Nevíš, čí.' },
    B: { label: 'Prohledat talíře', cmd: 'hledat', effect: { energy: -1, fragments: 1 }, after: 'Pod dvanáctým talířem leží nosič s tvým jménem.' } },
  { id: 't10', title: 'Ubikace 7, interkom',
    text: 'Z interkomu se ozývá dýchání. Když zadržíš dech, přestane taky.',
    A: { label: 'Promluvit', cmd: 'mluvit', effect: { boost: 3 }, after: 'Hlas ti poradil zkratku. Znal i tu, kterou jsi neviděl.' },
    B: { label: 'Přestřihnout kabel', cmd: 'strihnout', effect: { energy: 2 }, after: 'Kabel nikam nevedl.' } },
  { id: 't11', title: 'Laboratoř 9, kontrola vzorků',
    text: 'Vzorek 31 je označen jako ztracený. Vzorek 32 je označen jako ten, kdo ho našel.',
    A: { label: 'Vzít vzorek 32', cmd: 'vzit', effect: { energy: -3, fragments: 2, stall: true }, after: 'Schránka je lehčí, než by měla být. Něco uvnitř se přelévá.' },
    B: { label: 'Zapsat ztrátu', cmd: 'zapsat', effect: { energy: 2, points: 100 }, after: 'Evidence opravena. Vzorek 33 děkuje.' } },
  { id: 't12', title: 'Pozorovna, kamera 4',
    text: 'Kamera 4 ukazuje chodbu, ve které stojíš. Na záznamu jsou s tebou ostatní. Stojí blízko a nehýbou se.',
    A: { label: 'Vypnout jim světla', cmd: 'zhasnout', effect: { energy: 3, others: -2, card: true }, after: 'Obraz zčernal. Slyšíš, jak někdo zakopl.' },
    B: { label: 'Sledovat záznam', cmd: 'sledovat', effect: { fragments: 1, stall: true }, after: 'Záznam má čas o hodinu napřed. Uložen.' } },
  { id: 't13', title: 'Strojovna, hlášení poruchy',
    text: 'Porucha opravena dřív, než nastala. Technik prosí, abyste ji teď způsobili.',
    A: { label: 'Způsobit poruchu', cmd: 'rozbit', effect: { energy: 4, others: -1 }, after: 'Všechno sedí. Děkujeme za spolupráci.' },
    B: { label: 'Nechat to běžet', cmd: 'nechat', effect: { boost: 3, points: 15 }, after: 'Technik si povzdechl. Byl tu celou dobu.' } },
  { id: 't14', title: 'Sklad, inventura',
    text: 'Skladem prošlo 311 beden. Zůstalo jich 312. Přebytečná bedna se při počítání posouvá.',
    A: { label: 'Otevřít ji', cmd: 'otevrit', effect: { energy: -3, fragments: 1 }, after: 'Uvnitř je menší bedna a v ní data.' },
    B: { label: 'Odejít', cmd: 'odejit', effect: { energy: 2, boost: 2, points: 40 }, after: 'Cestou ven jich napočítáš 313.' } },
  { id: 't15', title: 'Správce, dotazník spokojenosti',
    text: 'Jak jste spokojeni s pobytem? Odpovězte pravdivě. Vaše tepová frekvence už odpověděla.',
    A: { label: 'Spokojen', cmd: 'ano', effect: { energy: 3 }, after: 'Těší nás to. Pobyt byl prodloužen.' },
    B: { label: 'Nespokojen', cmd: 'ne', effect: { fragments: 1, energy: -2 }, after: 'Stížnost uložena mezi ostatní. Můžete si je přečíst.' } },
  { id: 't16', title: 'Předsíň Jádra, druhá návštěva',
    text: 'Už jste tu byli. Tehdy jste odmítli. Nebo přijali. Záznam je na tomto místě poškozen.',
    A: { label: 'Zkusit to znovu', cmd: 'znovu', effect: { energy: -4, fragments: 1, card: true }, after: 'Tentokrát to přijalo vás.' },
    B: { label: 'Projít mlčky', cmd: 'projit', effect: { points: 90 }, after: 'Dveře vás poznaly a nic neřekly.' } },
];
/** Při každém dalším sestupu čekají na terminálech jiné záznamy. */
export function terminalFor(base: string, descents: number, salt = 0): string {
  const n = Number(base.slice(1));
  if (n === 8) return descents % 2 ? 't16' : 't8';
  const pool = list.filter(t => t.id !== 't8' && t.id !== 't16');
  return pool[(n - 1 + salt + descents * 7) % pool.length].id;
}
export const TERMINALS: Record<string, Terminal> = Object.fromEntries(list.map(t => [t.id, t]));

export function describeEffect(x: Effect): string {
  const p: string[] = [];
  const sg = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
  if (x.energy) p.push(`${sg(x.energy)} energie`);
  if (x.fragments) p.push(`${sg(x.fragments)} ${x.fragments > 1 ? 'datové nosiče' : 'datový nosič'}`);
  if (x.points) p.push(`+${x.points} bodů`);
  if (x.card) p.push('karta');
  if (x.boost) p.push(`příští pohyb ${sg(x.boost)}`);
  if (x.others) p.push(`soupeři ${sg(x.others)} energie`);
  if (x.stall) p.push('příští tah bez pohybu');
  return p.join(', ');
}

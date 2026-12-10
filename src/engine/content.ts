/** Obsah hry: karty, zakázky, vyznamenání a události stanice. Pravidla, která s ním pracují, jsou v engine.ts. */
export const KINDS = [
  { name: 'Obraz', plural: 'obrazy', color: '#ff9a4d', zone: 'Obytný sektor' },
  { name: 'Zvuk', plural: 'zvuky', color: '#5ee6ff', zone: 'Laboratoře' },
  { name: 'Vzorek', plural: 'vzorky', color: '#c08bff', zone: 'Strojovna' },
] as const;
export type Kind = 0 | 1 | 2;
export const kindOfZone = (zone: number): Kind => (zone <= 1 ? 0 : zone === 2 ? 1 : 2);

export type CardId = 'charge' | 'boost' | 'reroll' | 'key' | 'backup' | 'magnet' | 'emp' | 'swap';
export const CARDS: Record<CardId, { name: string; desc: string; target?: true }> = {
  charge: { name: 'Baterie', desc: '+5 energie' },
  boost: { name: 'Raketový pohon', desc: '+3 k pohybu v tomto tahu' },
  reroll: { name: 'Přehození', desc: 'hodíš kostkami znovu' },
  key: { name: 'Univerzální klíč', desc: 'odemkne šachtu zdarma' },
  backup: { name: 'Záloha', desc: 'nahraje 2 tvá data na dálku' },
  magnet: { name: 'Magnet', desc: 'vezme data z tvého sektoru' },
  emp: { name: 'Impulz', desc: 'soupeř přijde o 3 energie a jde o 2 pole míň', target: true },
  swap: { name: 'Záměna', desc: 'vyměníš si místo se soupeřem', target: true },
};
export const CARD_IDS = Object.keys(CARDS) as CardId[];

export type Metric = 'power' | 'terminal' | 'fragment' | 'kind0' | 'kind1' | 'kind2' | 'shaft' | 'haul' | 'duel' | 'crate' | 'walk' | 'streak' | 'card' | 'hack' | 'module' | 'uploaded'
  | 'vault' | 'tube' | 'set' | 'repair' | 'clock' | 'sprint';
/** Zakázka: kdo ji zadal (`from`), proč (`story`) a co přesně udělat (`text`). */
export interface Contract { id: string; metric: Metric; need: number; points: number; title: string; from: string; story: string; text: string }
export const CONTRACTS: Contract[] = [
  { id: 'power', metric: 'power', need: 3, points: 150, title: 'Světlo do kuchyně', from: 'Kuchař Bém', story: 'Vařím potmě a něco mi pořád dosoluje polévku.', text: 'Zastav na 3 polích energie' },
  { id: 'terminal', metric: 'terminal', need: 2, points: 150, title: 'Nevyřízená pošta', from: 'Spojařka Irena', story: 'Chodí mi dopisy od lidí, kteří stojí vedle mě.', text: 'Odpověz na 2 terminálech' },
  { id: 'fragment', metric: 'fragment', need: 3, points: 200, title: 'Tři důkazy', from: 'Vyšetřovatel', story: 'Jeden důkaz je náhoda. Tři už musím hlásit.', text: 'Získej 3 data' },
  { id: 'kind0', metric: 'kind0', need: 2, points: 200, title: 'Rodinné album', from: 'Hlas z ubikace 7', story: 'Nepamatuju si svůj obličej. Najdi mě na fotkách.', text: 'Získej 2 obrazy z obytného sektoru' },
  { id: 'kind1', metric: 'kind1', need: 2, points: 200, title: 'Ztracená píseň', from: 'Doktorka Hálová', story: 'Zpívalo nám to ze dna. Chci ji slyšet ještě jednou.', text: 'Získej 2 zvuky z laboratoří' },
  { id: 'kind2', metric: 'kind2', need: 2, points: 200, title: 'Živý materiál', from: 'Vrtmistr Kos', story: 'Vzorky se ve skladu stěhují. Přines je, než utečou.', text: 'Získej 2 vzorky ze strojovny' },
  { id: 'shaft', metric: 'shaft', need: 2, points: 150, title: 'Krysí cesta', from: 'Údržbář', story: 'V šachtách jsem nechal klíče. A možná i sebe.', text: 'Projdi 2× šachtou' },
  { id: 'haul', metric: 'haul', need: 1, points: 250, title: 'Velká zásilka', from: 'Jádro', story: 'Mám hlad. Přines víc najednou.', text: 'Nahraj do Jádra 3 data naráz' },
  { id: 'duel', metric: 'duel', need: 1, points: 200, title: 'Dva na jedné chodbě', from: 'Noční hlídka', story: 'Jeden z vás není z posádky. Zjisti kdo.', text: 'Vyhraj duel' },
  { id: 'crate', metric: 'crate', need: 2, points: 150, title: 'Pošta shora', from: 'Hladina', story: 'Shazujeme vám bedny. Už jedenáct let. Berete si je?', text: 'Seber 2 zásilky' },
  { id: 'walk', metric: 'walk', need: 25, points: 150, title: 'Obchůzka', from: 'Správce', story: 'Prosím projděte stanici. Potřebuji spočítat kroky.', text: 'Ujdi 25 polí' },
  { id: 'streak', metric: 'streak', need: 1, points: 200, title: 'Vzorný operátor', from: 'Správce', story: 'Sleduji vás. Zatím jsem spokojen.', text: 'Dosáhni série 4 tahů' },
  { id: 'card', metric: 'card', need: 2, points: 150, title: 'Partie karet', from: 'Prázdná židle', story: 'Hrajeme ve třech. Tedy teď už ve dvou.', text: 'Zahraj 2 karty' },
  { id: 'hack', metric: 'hack', need: 1, points: 150, title: 'Otevři mi', from: 'Někdo za dveřmi', story: 'Klepu už dlouho. Slyšíš to i ty?', text: 'Odemkni šachtu' },
  { id: 'module', metric: 'module', need: 1, points: 150, title: 'Lepší tělo', from: 'Servisní dok', story: 'Ten dron vám nesluší. Vyměníme vám kousek.', text: 'Namontuj vylepšení' },
  { id: 'vault', metric: 'vault', need: 1, points: 200, title: 'Co je v trezoru', from: 'Ředitel stanice', story: 'Otevřete ho za mě. Já z něj nemůžu ven.', text: 'Otevři trezor' },
  { id: 'tube', metric: 'tube', need: 2, points: 150, title: 'Potrubní pošta', from: 'Spojařka Irena', story: 'Poslala jsem potrubím kočku. Vyletěly dvě.', text: 'Proleť 2× potrubím' },
  { id: 'repair', metric: 'repair', need: 2, points: 200, title: 'Šum na lince', from: 'Údržbář', story: 'Rušení není porucha. Někdo se snaží dovolat.', text: 'Oprav 2 rušení' },
  { id: 'clock', metric: 'clock', need: 2, points: 150, title: 'Na plný výkon', from: 'Strojovna', story: 'Přidej. Ono to rádo běží, když běžíš ty.', text: 'Přetaktuj pohon 2×' },
];
export const CONTRACT: Record<string, Contract> = Object.fromEntries(CONTRACTS.map(c => [c.id, c]));

/** Vyznamenání na konci směny. Vyhlašují se předem, aby o ně šlo hrát. */
export const AWARDS = {
  uploaded: { name: 'Archivář', desc: 'nejvíc nahraných dat' },
  walk: { name: 'Běžec', desc: 'nejvíc ušlých polí' },
  terminal: { name: 'Vyšetřovatel', desc: 'nejvíc terminálů' },
  power: { name: 'Elektrikář', desc: 'nejvíc napájecích uzlů' },
  crate: { name: 'Sběratel', desc: 'nejvíc zásilek' },
  card: { name: 'Taktik', desc: 'nejvíc zahraných karet' },
} as const;
export type AwardId = keyof typeof AWARDS;

export const EVENTS = {
  surge: { name: 'Přepětí', desc: 'Napájecí uzly dávají dvojnásobek.', color: '#6dffb0' },
  storm: { name: 'Datová bouře', desc: 'Každé nalezené datové pole dá o jedno víc.', color: '#a8ecff' },
  draft: { name: 'Průvan', desc: 'Všichni mají +1 k pohybu.', color: '#63d2ff' },
  sale: { name: 'Výprodej', desc: 'Šachty i moduly jsou o 2 energie levnější.', color: '#4fe0d0' },
  calm: { name: 'Odstávka', desc: 'Rušení nepůsobí.', color: '#dff5ff' },
  hunt: { name: 'Lovecká sezóna', desc: 'Vítěz duelu bere dvoje data.', color: '#ff6a6a' },
} as const;
export type EventId = keyof typeof EVENTS;

/** Případ směny: společný příběh a závod. Body bere první hráč, který ho vyřeší. */
export interface Mission { id: string; shift: 1 | 2 | 3; metric: Metric; need: number; points: number; title: string; story: string; text: string; end: string }
export const MISSIONS: Mission[] = [
  { id: 'm1a', shift: 1, metric: 'power', need: 3, points: 300, title: 'Kdo zhasl?', story: 'Stanice ztmavla přesně ve 3:12. Jistič je v pořádku. Někdo si tmu objednal.', text: 'Zastav jako první na 3 polích energie', end: 'Světla naskočila. V jídelně bylo prostřeno pro dvanáct.' },
  { id: 'm1b', shift: 1, metric: 'fragment', need: 2, points: 300, title: 'První stopa', story: 'Posádka zmizela, data zůstala. Někdo je rozházel po archivech, aby je nešlo přečíst najednou.', text: 'Získej jako první 2 data', end: 'První dva střípky do sebe zapadly. Chybí jich ještě hodně.' },
  { id: 'm1c', shift: 1, metric: 'terminal', need: 2, points: 300, title: 'Hlas v síti', story: 'Terminály píšou samy. Na konci každé věty čekají, jestli odpovíš.', text: 'Odpověz jako první na 2 terminálech', end: 'Hlas poděkoval. Říká, že se jmenuje stejně jako ty.' },
  { id: 'm2a', shift: 2, metric: 'vault', need: 1, points: 300, title: 'Ředitelův trezor', story: 'Ředitel se zamkl v trezoru i s důkazy. Klepání slábne.', text: 'Otevři jako první trezor', end: 'Trezor byl prázdný. Klepání pokračuje.' },
  { id: 'm2b', shift: 2, metric: 'repair', need: 2, points: 300, title: 'Někdo volá', story: 'Rušení má rytmus. Když ho opravíš, mezi poruchami zazní slovo.', text: 'Oprav jako první 2 rušení', end: 'Slovo zní: pozdě.' },
  { id: 'm2c', shift: 2, metric: 'uploaded', need: 3, points: 300, title: 'Jádro má hlad', story: 'Jádro po výpadku zapomnělo, kdo je. Nakrm ho vzpomínkami, než si vymyslí vlastní.', text: 'Nahraj jako první 3 data', end: 'Jádro si vzpomnělo. Pozdravilo tě jménem tvé matky.' },
  { id: 'm3a', shift: 3, metric: 'set', need: 1, points: 400, title: 'Úplné svědectví', story: 'Obraz, zvuk a vzorek. Teprve spolu řeknou, co přišlo zdola.', text: 'Nahraj jako první všechny tři druhy dat naráz', end: 'Svědectví je úplné. Správce ho přečetl a poprvé mlčí.' },
  { id: 'm3b', shift: 3, metric: 'haul', need: 1, points: 400, title: 'Poslední člun', story: 'Nahoře čeká člun s jedním místem. Pustí tam toho, kdo ponese dost důkazů.', text: 'Nahraj jako první 3 data naráz', end: 'Místo je tvoje. Člun ale hlásí, že je už plný.' },
  { id: 'm3c', shift: 3, metric: 'fragment', need: 4, points: 400, title: 'Než to vystoupá', story: 'Něco se zvedá z vrtu. Zbývá jedna směna na to, zjistit co.', text: 'Získej jako první 4 data', end: 'Už víš, co to je. Ono ví, kdo jsi ty.' },
];
export const MISSION: Record<string, Mission> = Object.fromEntries(MISSIONS.map(m => [m.id, m]));

/** Obsah hry: karty, zakázky, vyznamenání a události stanice. Pravidla, která s ním pracují, jsou v engine.ts. */
export const KINDS = [
  { name: 'Obraz', plural: 'obrazy', color: '#ffb35c', zone: 'Obytný sektor' },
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

export type Metric = 'power' | 'terminal' | 'fragment' | 'kind0' | 'kind1' | 'kind2' | 'shaft' | 'haul' | 'duel' | 'crate' | 'walk' | 'streak' | 'card' | 'hack' | 'module' | 'uploaded';
export interface Contract { id: string; metric: Metric; need: number; points: number; text: string }
export const CONTRACTS: Contract[] = [
  { id: 'power', metric: 'power', need: 3, points: 150, text: 'Zastav na 3 napájecích uzlech' },
  { id: 'terminal', metric: 'terminal', need: 2, points: 150, text: 'Odpověz na 2 terminálech' },
  { id: 'fragment', metric: 'fragment', need: 3, points: 200, text: 'Získej 3 data' },
  { id: 'kind0', metric: 'kind0', need: 2, points: 200, text: 'Získej 2 obrazy (obytný sektor)' },
  { id: 'kind1', metric: 'kind1', need: 2, points: 200, text: 'Získej 2 zvuky (laboratoře)' },
  { id: 'kind2', metric: 'kind2', need: 2, points: 200, text: 'Získej 2 vzorky (strojovna)' },
  { id: 'shaft', metric: 'shaft', need: 2, points: 150, text: 'Projdi 2× šachtou' },
  { id: 'haul', metric: 'haul', need: 1, points: 250, text: 'Nahraj do Jádra 3 data naráz' },
  { id: 'duel', metric: 'duel', need: 1, points: 200, text: 'Vyhraj duel' },
  { id: 'crate', metric: 'crate', need: 2, points: 150, text: 'Seber 2 zásilky' },
  { id: 'walk', metric: 'walk', need: 25, points: 150, text: 'Ujdi 25 polí' },
  { id: 'streak', metric: 'streak', need: 1, points: 200, text: 'Dosáhni série 4 tahů' },
  { id: 'card', metric: 'card', need: 2, points: 150, text: 'Zahraj 2 karty' },
  { id: 'hack', metric: 'hack', need: 1, points: 150, text: 'Odemkni šachtu' },
  { id: 'module', metric: 'module', need: 1, points: 150, text: 'Namontuj modul' },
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

import type { AwardId, CardId, EventId, Kind, Metric } from './content';
export type FieldType = 'start' | 'corridor' | 'junction' | 'power' | 'terminal' | 'fragment' | 'interference' | 'dock' | 'vault' | 'tube' | 'core';
export type Route = 'main' | 'archive' | 'shaft';
export interface MapNode { id: string; type: FieldType; x: number; y: number; h: number; zone: number; next: string[]; route?: Route; shaft?: string; terminal?: string }
export interface Shaft { id: string; junction: string; entry: string; exit: string; cost: number; name: string }
export interface StationMap { name: string; start: string; core: string; nodes: MapNode[]; shafts: Shaft[] }

/** Schopnost operátora, platí celou hru. */
export type PerkId = 'courier' | 'fixer' | 'scout' | 'guard';
export type ModuleId = 'servo' | 'shield' | 'converter' | 'grip';
export type BotLevel = 'easy' | 'normal' | 'smart';
export type Control = 'human' | BotLevel;

export interface Player {
  id: number; name: string; control: Control; node: string; energy: number; perk: PerkId | null;
  /** Posun záznamů na terminálech, aby v každé hře čekaly jinde. */ salt: number;
  /** Už v této směně vyměnil zakázku? */ swapped: boolean;
  /** Data u sebe podle druhu. Body z nich jsou až po nahrání v Jádru. */
  cargo: readonly [number, number, number];
  score: number; tally: Readonly<Record<Source, number>>;
  modules: readonly ModuleId[]; cards: readonly CardId[]; stalled: boolean; boost: number;
  /** Počet po sobě jdoucích tahů zakončených na užitečném poli. */
  combo: number; lastField: FieldType; descents: number; tolls: number;
  /** Nálezy, které hráč v téhle hře objevil. */ finds: readonly string[];
  contracts: readonly { id: string; have: number }[]; deck: readonly string[]; deckAt: number; done: number;
  /** Zamíchané dvojice kostek (0 až 35), které hráči ještě nepadly. Brání dlouhým sériím stejného hodu. */
  bag: readonly number[];
  /** Počitadla za tuto směnu (vyznamenání). */
  stats: Readonly<Partial<Record<Metric, number>>>;
}
export type Source = 'data' | 'descents' | 'contracts' | 'combo' | 'awards' | 'duels' | 'explore' | 'finish';
export type Phase = 'roll' | 'assign' | 'branch' | 'terminal' | 'interference' | 'vault' | 'duel' | 'action' | 'over';

export interface GameState {
  readonly seed: number; readonly rng: number; readonly players: readonly Player[]; readonly current: number;
  readonly round: number; readonly phase: Phase; readonly dice: readonly [number, number] | null;
  readonly moveDie: 0 | 1 | null; readonly steps: number; readonly owners: Readonly<Record<string, number>>;
  readonly shift: number; readonly shiftLen: number; readonly firstUpload: number | null;
  readonly crates: readonly { node: string; card: CardId }[]; readonly cardUsed: boolean; readonly grabbed: boolean; readonly clocked: number; readonly duel: number | null;
  readonly event: { readonly id: EventId; readonly left: number } | null; readonly forecast: EventId | null;
  /** Poslední událost stanice, aby se hned neopakovala. Starší uložené hry ji nemají. */
  readonly lastEvent?: EventId | null;
  /** Případ směny na tři kroky. `winners` jsou hráči, kteří kroky splnili, `have` postup hráčů v tom právě otevřeném. */
  readonly mission: { readonly id: string; readonly winners: readonly number[]; readonly have: readonly number[] };
  /** Trezory vybrané v téhle směně. Do jejího konce jsou prázdné. */
  readonly emptied: readonly string[];
  /** Kolik nálezů každého druhu už ve hře padlo. */
  readonly found: readonly [number, number, number];
  readonly awards: readonly AwardId[]; readonly history: readonly (readonly number[])[];
  readonly overseer: { readonly node: string; readonly dark: readonly string[] } | null;
}

export type Command =
  | { t: 'rollDice' } | { t: 'assignDice'; move: 0 | 1 } | { t: 'chooseBranch'; to: string }
  | { t: 'hackShaft'; shaft: string } | { t: 'resolveTerminal'; option: 'A' | 'B' }
  | { t: 'resolveInterference'; way: 'pay' | 'stay' | 'push' } | { t: 'vault'; take: 0 | 1 | 2 } | { t: 'swapContract'; id: string } | { t: 'buyModule'; module: ModuleId } | { t: 'duel'; go: boolean; /** Kolik dat je v sázce; 0 je duel o energii. */ stake?: number }
  | { t: 'playCard'; card: CardId; target?: number } | { t: 'overclock' } | { t: 'buyCard' } | { t: 'endTurn' };

export type EnergyReason = 'dice' | 'power' | 'toll' | 'terminal' | 'interference' | 'sabotage' | 'card' | 'duel' | 'relief' | 'vault' | 'contract';
export type GameEvent =
  | { e: 'diceRolled'; player: number; dice: [number, number] }
  | { e: 'diceAssigned'; player: number; move: 0 | 1; steps: number; energy: number; stalled: boolean }
  | { e: 'energy'; player: number; delta: number; why: EnergyReason }
  | { e: 'moved'; player: number; from: string; to: string }
  | { e: 'junction'; player: number; node: string; steps: number }
  | { e: 'shaftHacked'; player: number; shaft: string; cost: number }
  | { e: 'tollPaid'; player: number; owner: number; shaft: string }
  | { e: 'fragment'; player: number; delta: number; node: string; kind: Kind; finds: string[] }
  | { e: 'vault'; player: number; node: string; result: 'prompt' | 'opened' | 'alarm' | 'left' | 'poor'; roll?: number }
  | { e: 'tube'; player: number; from: string; to: string; path: string[] }
  | { e: 'missionDone'; player: number; id: string; step: number }
  | { e: 'dataLost'; player: number; cargo: [number, number, number] }
  | { e: 'contractSwapped'; player: number; from: string; to: string }
  | { e: 'interference'; player: number; node: string; result: 'prompt' | 'paid' | 'stalled' | 'pushed' | 'shielded' }
  | { e: 'terminalOpened'; player: number; terminal: string }
  | { e: 'terminalResolved'; player: number; terminal: string; option: 'A' | 'B' }
  | { e: 'stall'; player: number } | { e: 'boost'; player: number; delta: number }
  | { e: 'moduleBought'; player: number; module: ModuleId; node: string }
  | { e: 'score'; player: number; delta: number; why: Source; label: string }
  | { e: 'uploaded'; player: number; cargo: [number, number, number]; points: number; sets: number; first: boolean; remote?: boolean }
  | { e: 'returned'; player: number }
  | { e: 'combo'; player: number; n: number } | { e: 'comboLost'; player: number; n: number }
  | { e: 'crate'; player: number; node: string; card: CardId | null } | { e: 'crateDropped'; node: string }
  | { e: 'cardPlayed'; player: number; card: CardId; target?: number }
  | { e: 'overclocked'; player: number; cost: number }
  | { e: 'cardBought'; player: number; card: CardId }
  | { e: 'swapped'; player: number; other: number }
  | { e: 'contractDone'; player: number; id: string }
  | { e: 'duelOffered'; player: number; rival: number }
  | { e: 'duelFought'; player: number; rival: number; rolls: [number, number]; won: boolean; stake: number; /** Kolik dat změnilo majitele. */ stolen: number }
  | { e: 'forecast'; id: EventId } | { e: 'stationEvent'; id: EventId } | { e: 'eventEnded'; id: EventId }
  | { e: 'cardGift'; player: number; card: CardId | null }
  | { e: 'relief'; player: number; card: CardId | null }
  | { e: 'shiftEnded'; shift: number; awards: { id: AwardId; players: number[]; value: number }[]; last: boolean }
  | { e: 'shiftStarted'; shift: number }
  | { e: 'turnStarted'; player: number; round: number }
  | { e: 'overseerMoved'; path: string[]; darkened: string[] } | { e: 'gameOver' };

export interface PlayerSetup { name: string; control: Control; perk?: PerkId }
export interface GameOptions { seed: number; players: PlayerSetup[]; overseer?: boolean; shiftLen?: number }
export interface Result { state: GameState; events: GameEvent[] }

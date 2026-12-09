export type FieldType = 'start' | 'corridor' | 'junction' | 'power' | 'terminal' | 'fragment' | 'interference' | 'dock' | 'core';
export type Route = 'main' | 'archive' | 'shaft';
export interface MapNode { id: string; type: FieldType; x: number; y: number; zone: number; next: string[]; route?: Route; shaft?: string; terminal?: string }
export interface Shaft { id: string; junction: string; entry: string; exit: string; cost: number; name: string }
export interface StationMap { name: string; start: string; core: string; nodes: MapNode[]; shafts: Shaft[]; bends: Record<string, number[][]> }

export type ModuleId = 'servo' | 'shield' | 'converter';
export type BotLevel = 'easy' | 'normal' | 'smart';
export type Control = 'human' | BotLevel;

export interface Player {
  id: number; name: string; control: Control; node: string; energy: number; fragments: number;
  module: ModuleId | null; stalled: boolean; boost: number; hacks: number; tolls: number;
}
export type Phase = 'roll' | 'assign' | 'branch' | 'terminal' | 'interference' | 'action' | 'over';

export interface GameState {
  readonly seed: number; readonly rng: number; readonly players: readonly Player[]; readonly current: number;
  readonly round: number; readonly phase: Phase; readonly dice: readonly [number, number] | null;
  readonly moveDie: 0 | 1 | null; readonly steps: number; readonly owners: Readonly<Record<string, number>>;
  readonly arrivals: readonly number[]; readonly finalRound: boolean;
  readonly overseer: { readonly node: string; readonly dark: readonly string[] } | null;
}

export type Command =
  | { t: 'rollDice' } | { t: 'assignDice'; move: 0 | 1 } | { t: 'chooseBranch'; to: string }
  | { t: 'hackShaft'; shaft: string } | { t: 'resolveTerminal'; option: 'A' | 'B' }
  | { t: 'resolveInterference'; pay: boolean } | { t: 'buyModule'; module: ModuleId } | { t: 'endTurn' };

export type EnergyReason = 'dice' | 'power' | 'toll' | 'terminal' | 'interference' | 'sabotage';
export type GameEvent =
  | { e: 'diceRolled'; player: number; dice: [number, number] }
  | { e: 'diceAssigned'; player: number; move: 0 | 1; steps: number; energy: number; stalled: boolean }
  | { e: 'energy'; player: number; delta: number; why: EnergyReason }
  | { e: 'moved'; player: number; from: string; to: string }
  | { e: 'junction'; player: number; node: string; steps: number }
  | { e: 'shaftHacked'; player: number; shaft: string; cost: number }
  | { e: 'tollPaid'; player: number; owner: number; shaft: string }
  | { e: 'fragment'; player: number; delta: number; node: string }
  | { e: 'interference'; player: number; node: string; result: 'prompt' | 'paid' | 'stalled' | 'shielded' }
  | { e: 'terminalOpened'; player: number; terminal: string }
  | { e: 'terminalResolved'; player: number; terminal: string; option: 'A' | 'B' }
  | { e: 'stall'; player: number } | { e: 'boost'; player: number; delta: number }
  | { e: 'moduleBought'; player: number; module: ModuleId; node: string }
  | { e: 'arrived'; player: number; rank: number } | { e: 'finalRound' }
  | { e: 'turnStarted'; player: number; round: number }
  | { e: 'overseerMoved'; path: string[]; darkened: string[] } | { e: 'gameOver' };

export interface PlayerSetup { name: string; control: Control }
export interface GameOptions { seed: number; players: PlayerSetup[]; overseer?: boolean }
export interface Result { state: GameState; events: GameEvent[] }

import { apply } from './engine';
import type { Command, GameEvent, GameState } from './types';

/** Historie hry: zpět/znovu v rámci tahu a v sólo hře i návrat o celé kolo. */
export interface Session { state: GameState; past: GameState[]; future: GameState[]; rounds: GameState[] }

export const newSession = (state: GameState): Session => ({ state, past: [], future: [], rounds: [state] });

export function run(s: Session, c: Command): { session: Session; events: GameEvent[] } {
  const { state, events } = apply(s.state, c);
  // Vše, co sáhne na náhodu (hod, duel, přehození), a konec tahu jsou hranice: zpět přes ně nejde.
  const boundary = c.t === 'endTurn' || state.rng !== s.state.rng;
  const startsHuman = c.t === 'endTurn' && state.phase === 'roll' && state.players[state.current].control === 'human';
  return {
    session: {
      state, past: boundary ? [] : [...s.past, s.state], future: [],
      rounds: startsHuman ? [...s.rounds, state].slice(-30) : s.rounds,
    }, events,
  };
}
export function undo(s: Session): Session {
  if (!s.past.length) return s;
  return { ...s, state: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.state, ...s.future] };
}
export function redo(s: Session): Session {
  if (!s.future.length) return s;
  return { ...s, state: s.future[0], past: [...s.past, s.state], future: s.future.slice(1) };
}
export const isSolo = (s: GameState) => s.players.filter(p => p.control === 'human').length === 1;
export const canUndoRound = (s: Session) => isSolo(s.state) && s.state.phase !== 'over' && s.rounds.length > 1;
/** Vrátí hru na začátek předchozího vlastního tahu. Náhoda je ve stavu, takže padne totéž. */
export function undoRound(s: Session): Session {
  if (!canUndoRound(s)) return s;
  const rounds = s.rounds.slice(0, -1);
  return { state: rounds[rounds.length - 1], past: [], future: [], rounds };
}

import type { GameOptions, PerkId } from '../engine/types';

/** Denní výzva: stejná hra pro celý den, takže se dá zlepšovat vlastní výsledek. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ORDER: PerkId[] = ['courier', 'fixer', 'scout', 'guard'];
export function dailyGame(day: string, name: string): GameOptions {
  const n = Number(day.replaceAll('-', '')), perk = (k: number) => ORDER[(n + k) % 4];
  return {
    seed: (n * 2654435761) >>> 1 & 0x7fffffff, shiftLen: 6, overseer: n % 3 === 0,
    players: [{ name, control: 'human', perk: perk(0) }, { name: 'Vega', control: 'smart', perk: perk(1) }, { name: 'Orlov', control: 'normal', perk: perk(2) }],
  };
}

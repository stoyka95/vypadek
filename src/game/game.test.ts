import { describe, expect, it } from 'vitest';
import { chooseCommand } from '../engine/bots';
import { apply, createGame } from '../engine/engine';
import type { GameEvent } from '../engine/types';
import { dailyGame, today } from './daily';
import { Keeper } from './keeper';

describe('denní výzva', () => {
  it('je pro stejný den stejná a další den jiná', () => {
    expect(today(new Date(2026, 11, 3))).toBe('2026-12-03');
    expect(dailyGame('2026-12-23', 'A')).toEqual(dailyGame('2026-12-23', 'A'));
    expect(dailyGame('2026-12-23', 'A').seed).not.toBe(dailyGame('2026-12-24', 'A').seed);
    expect(dailyGame('2026-12-23', 'A').seed).toBeGreaterThan(0);
    expect(new Set(dailyGame('2026-12-23', 'A').players.map(p => p.perk)).size).toBe(3);
  });
});

describe('Správce', () => {
  const s = createGame({ seed: 1, players: [{ name: 'Člověk', control: 'human' }, { name: 'Bot', control: 'normal' }] });
  const vault = (player: number): GameEvent => ({ e: 'vault', player, node: 'A1-4', result: 'left' }) as GameEvent;
  it('mluví jen k lidem, neopakuje se a mezi větami dělá pauzu', () => {
    const k = new Keeper();
    expect(k.react(vault(1), s)).toBe(null);
    const first = k.react(vault(0), s);
    expect(first).toBeTruthy();
    expect(k.say('paid', s.round + 1)).toBe(null);
    expect(k.say('vaultLeft', s.round + 9)).toBe(null);
    expect(k.say('paid', s.round + 9)).toBeTruthy();
  });
});

describe('povahy botů', () => {
  it('bot s každou schopností dohraje hru', () => {
    for (const perk of ['courier', 'fixer', 'scout', 'guard'] as const) {
      let g = createGame({ seed: 5, shiftLen: 4, players: [{ name: 'A', control: 'normal', perk }, { name: 'B', control: 'normal' }] });
      for (let i = 0; g.phase !== 'over' && i < 2000; i++) g = apply(g, chooseCommand(g, 'normal')).state;
      expect(g.phase).toBe('over');
    }
  });
});

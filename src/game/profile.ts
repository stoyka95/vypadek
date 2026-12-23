import { ranking, RULES } from '../engine/engine';
import type { GameEvent, GameState } from '../engine/types';

/** Síň slávy a odznaky. Žijí jen v tomto prohlížeči. */
export interface Record_ { name: string; score: number; date: string; won: boolean; shiftLen: number }
export const BADGES: Record<string, { name: string; desc: string }> = {
  first: { name: 'První krev systému', desc: 'Dokonči první hru' },
  win: { name: 'Vedoucí směny', desc: 'Vyhraj hru' },
  comeback: { name: 'Z posledního místa', desc: 'Vyhraj, i když jsi byl po první směně poslední' },
  haul5: { name: 'Těžký náklad', desc: 'Nahraj 5 a více dat naráz' },
  set2: { name: 'Úplná sbírka', desc: 'Nahraj dvě trojice různých dat naráz' },
  streak6: { name: 'V transu', desc: 'Dosáhni série 6 tahů' },
  duel: { name: 'Ostrá ruka', desc: 'Vyhraj duel a seber data' },
  close: { name: 'O vlásek', desc: 'Vyhraj o méně než 200 bodů' },
  modules: { name: 'Plná výbava', desc: 'Namontuj všechny čtyři moduly' },
  contracts: { name: 'Spolehlivý', desc: 'Splň 8 zakázek v jedné hře' },
  smart: { name: 'Lepší než stroj', desc: 'Poraz chytrého bota' },
  ten: { name: 'Deset tisíc', desc: 'Získej 10 000 bodů' },
};
interface Profile { records: Record_[]; badges: string[]; /** Nálezy ze všech her. */ finds: string[]; /** Nejlepší výsledek denní výzvy podle dne. */ daily: Record<string, number> }
/** Vzhledy figurky a kolik nálezů je odemkne. */
export const LOOKS = [
  { id: '', name: 'Barva hráče', need: 0, swatch: 'linear-gradient(140deg, #63d2ff, #2b6f8f)' },
  { id: 'copper', name: 'Měděný plášť', need: 4, swatch: 'linear-gradient(140deg, #ffc09a, #a34f22 60%, #e39061)' },
  { id: 'hazard', name: 'Výstražný', need: 9, swatch: 'repeating-linear-gradient(120deg, #ffc52e 0 9px, #15171a 9px 18px)' },
  { id: 'glass', name: 'Skleněný', need: 14, swatch: 'linear-gradient(140deg, #dff7ff99, #3a7e9a66 55%, #dff7ff66)' },
  { id: 'gold', name: 'Zlatý', need: 19, swatch: 'linear-gradient(140deg, #fff0b8, #c88a1a 55%, #ffd36a)' },
  { id: 'spirit', name: 'Duch stanice', need: 24, swatch: 'radial-gradient(circle, #6dffb0, #0c1c24 75%)' },
] as const;
const KEY = 'vypadek.profile.v1';
export function profile(): Profile {
  try { const p = JSON.parse(localStorage.getItem(KEY) ?? ''); return { records: p.records ?? [], badges: p.badges ?? [], finds: p.finds ?? [], daily: p.daily ?? {} }; } catch { return { records: [], badges: [], finds: [], daily: {} }; }
}
function save(p: Profile) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* bez úložiště se jen nic nezapamatuje */ } }
function unlock(ids: string[]): string[] {
  const p = profile(), fresh = ids.filter(i => !p.badges.includes(i));
  if (fresh.length) save({ ...p, badges: [...p.badges, ...fresh] });
  return fresh;
}

/** Zapíše nálezy do alba a vrátí ty, které v něm ještě nebyly. */
export function addFinds(ids: string[]): string[] {
  const p = profile(), fresh = ids.filter(i => !p.finds.includes(i));
  if (fresh.length) save({ ...p, finds: [...p.finds, ...fresh] });
  return fresh;
}

/** Zapíše výsledek denní výzvy; vrátí dosavadní nejlepší, nebo null. */
export function finishDaily(day: string, score: number): number | null {
  const p = profile(), best = p.daily[day] ?? null;
  const keep = Object.entries({ ...p.daily, [day]: Math.max(best ?? 0, score) }).sort().slice(-30);
  save({ ...p, daily: Object.fromEntries(keep) });
  return best;
}

/** Odznaky za jednu událost; počítají se jen lidem. */
export function badgesFor(e: GameEvent, s: GameState): string[] {
  if (!('player' in e) || s.players[e.player].control !== 'human') return [];
  const p = s.players[e.player], out: string[] = [];
  if (e.e === 'uploaded' && e.cargo[0] + e.cargo[1] + e.cargo[2] >= 5) out.push('haul5');
  if (e.e === 'uploaded' && e.sets >= 2) out.push('set2');
  if (e.e === 'combo' && e.n >= 6) out.push('streak6');
  if (e.e === 'duelFought' && e.won && e.stolen) out.push('duel');
  if (e.e === 'moduleBought' && p.modules.length >= 4) out.push('modules');
  if (e.e === 'contractDone' && p.done >= 8) out.push('contracts');
  if (e.e === 'score' && p.score >= 10_000) out.push('ten');
  return unlock(out);
}
/** Po konci hry: zápis do síně slávy a odznaky za výsledek. */
export function finishGame(s: GameState): string[] {
  const rank = ranking(s), win = rank[0], out: string[] = [];
  const humans = s.players.filter(p => p.control === 'human');
  const p = profile();
  const rows = humans.map(h => ({ name: h.name, score: h.score, date: new Date().toISOString().slice(0, 10), won: h === win, shiftLen: s.shiftLen }));
  save({ ...p, records: [...p.records, ...rows].sort((a, b) => b.score - a.score).slice(0, 10) });
  if (humans.length) out.push('first');
  if (win.control === 'human') {
    out.push('win');
    const mid = s.history[s.shiftLen - 1];
    if (mid && mid[win.id] === Math.min(...mid)) out.push('comeback');
    if (win.score - rank[1].score < RULES.award) out.push('close');
    if (s.players.some(q => q.control === 'smart')) out.push('smart');
  }
  return unlock(out);
}

// SMENA=14 udává počet kol ve směně.
// npm run sim -- [počet her] [boti oddělení čárkou] [spravce] [rotace]
import { apply, createGame, ranking } from '../src/engine/engine';
import { chooseCommand, TUNE } from '../src/engine/bots';
import type { BotLevel, GameState } from '../src/engine/types';

const games = Number(process.argv[2] ?? 1000);
const bots = (process.argv[3] ?? 'normal,normal,normal,normal').split(',') as BotLevel[];
const overseer = process.argv.includes('spravce');
const rotate = process.argv.includes('rotace');
const zero = () => bots.map(() => 0);
const wins = zero(), pts = zero(), seatWins = zero();
const tally: Record<string, number> = {}, counts: Record<string, number> = {};
const inc = (o: Record<string, number>, k: string, n = 1) => { o[k] = (o[k] ?? 0) + n; };
let rounds = 0, lead1 = 0, lead2 = 0, gap = 0;
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const order = bots.map((_, i) => (rotate ? (i + g) % bots.length : i));
  let s: GameState = createGame({ seed: 1000 + g * 7, overseer, shiftLen: Number(process.env.SMENA ?? 14), players: order.map(i => ({ name: `${i}`, control: bots[i] })) });
  if (process.env.T) JSON.parse(process.env.T).forEach((w: never, k: number) => { TUNE[order.indexOf(k)] = w; });
  for (let n = 0; s.phase !== 'over'; n++) {
    if (n > 20000) throw new Error('Hra neskončila');
    const r = apply(s, chooseCommand(s, s.players[s.current].control as BotLevel));
    for (const e of r.events) {
      inc(counts, e.e === 'cardPlayed' ? 'karta ' + e.card : e.e === 'moduleBought' ? 'modul ' + e.module : e.e === 'contractDone' ? 'zakázka ' + e.id : e.e === 'moved' && /^[HAS]\d-1$/.test(e.to) ? 'větev ' + e.to.slice(0, 2) : e.e);
    }
    s = r.state;
  }
  rounds += s.round;
  const top = ranking(s);
  wins[order[top[0].id]]++; seatWins[top[0].id]++;
  gap += top[0].score - top[1].score;
  const best = (n: number) => s.history[n].indexOf(Math.max(...s.history[n]));
  if (best(s.shiftLen - 1) === top[0].id) lead1++;
  if (best(2 * s.shiftLen - 1) === top[0].id) lead2++;
  for (const p of s.players) { pts[order[p.id]] += p.score; for (const [k, v] of Object.entries(p.tally)) inc(tally, k, v); inc(tally, 'sestupů', p.descents); }
}
const pc = (n: number) => `${((100 * n) / games).toFixed(1)} %`;
const dump = (o: Record<string, number>, d: number, dec: number) => Object.entries(o).sort().map(([k, v]) => `${k} ${(v / d).toFixed(dec)}`).join(', ');
console.log(`${games} her, ${((Date.now() - t0) / 1000).toFixed(1)} s, kol ${(rounds / games).toFixed(1)}`);
bots.forEach((b, i) => console.log(`  ${b.padEnd(7)} výhry ${pc(wins[i])}, průměr ${(pts[i] / games).toFixed(0)} b.`));
console.log(`Výhry podle pozice u stolu: ${seatWins.map(pc).join(', ')}`);
console.log(`Vedoucí po 1. směně vyhrál ${pc(lead1)}, po 2. směně ${pc(lead2)}; náskok vítěze ${(gap / games).toFixed(0)} b.`);
console.log('Body na hráče:', dump(tally, games * bots.length, 1));
console.log('Událostí na hru:', dump(counts, games, 2));

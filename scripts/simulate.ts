// npm run sim -- [počet her] [boti oddělení čárkou] [spravce] [rotace]
import { apply, createGame, ranking, scores } from '../src/engine/engine';
import { chooseCommand, TUNE } from '../src/engine/bots';
import type { BotLevel, GameState } from '../src/engine/types';

const games = Number(process.argv[2] ?? 1000);
const bots = (process.argv[3] ?? 'normal,normal,normal,normal').split(',') as BotLevel[];
const overseer = process.argv.includes('spravce');
const rotate = process.argv.includes('rotace');
const zero = () => bots.map(() => 0);
const wins = zero(), pts = zero(), seatWins = zero();
const routes: Record<string, number> = {}, hacks: Record<string, number> = {}, mods: Record<string, number> = {}, terms: Record<string, number> = {};
const inc = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1; };
let turns = 0, rounds = 0, firstWins = 0, frag = 0, en = 0, rank = 0, stalls = 0, tolls = 0;
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  // Pořadí botů se střídá, aby síla úrovně nesplynula s výhodou prvního na tahu.
  const order = bots.map((_, i) => (rotate ? (i + g) % bots.length : i));
  let s: GameState = createGame({ seed: 1000 + g * 7, overseer, players: order.map(i => ({ name: `${i}`, control: bots[i] })) });
  if (process.env.T) JSON.parse(process.env.T).forEach((w: never, k: number) => { TUNE[order.indexOf(k)] = w; });
  for (let n = 0; s.phase !== 'over'; n++) {
    if (n > 5000) throw new Error('Hra neskončila');
    const r = apply(s, chooseCommand(s, s.players[s.current].control as BotLevel));
    for (const e of r.events) {
      if (e.e === 'shaftHacked') inc(hacks, e.shaft);
      if (e.e === 'moduleBought') inc(mods, e.module);
      if (e.e === 'terminalResolved') inc(terms, e.terminal + e.option);
      if (e.e === 'moved' && /^[HAS]\d-1$/.test(e.to)) inc(routes, e.to.slice(0, 2));
      if (e.e === 'turnStarted') turns++;
      if (e.e === 'stall') stalls++;
      if (e.e === 'tollPaid') tolls++;
    }
    s = r.state;
  }
  rounds += s.round;
  const top = ranking(s)[0];
  wins[order[top.player]]++;
  seatWins[top.player]++;
  if (top.arrival === 0) firstWins++;
  scores(s).forEach(x => { pts[order[x.player]] += x.total; frag += x.fragments; en += x.energy; rank += x.rank; });
}
const pc = (n: number) => `${((100 * n) / games).toFixed(1)} %`;
const dump = (o: Record<string, number>) => Object.entries(o).sort().map(([k, v]) => `${k} ${(v / games).toFixed(2)}`).join(', ');
const per = (n: number) => (n / games / bots.length).toFixed(2);
console.log(`${games} her, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
bots.forEach((b, i) => console.log(`  ${b.padEnd(7)} výhry ${pc(wins[i])}, průměr ${(pts[i] / games).toFixed(2)} b.`));
console.log(`Výhry podle pozice u stolu: ${seatWins.map(pc).join(', ')}`);
console.log(`Kol: ${(rounds / games).toFixed(1)}, tahů: ${(turns / games).toFixed(1)}, vyhrál první v Jádru: ${pc(firstWins)}`);
console.log(`Na hráče: fragmenty ${per(frag)}, body za pořadí ${per(rank)}, body za energii ${per(en)}, stání ${per(stalls)}; mýtné na hru ${(tolls / games).toFixed(2)}`);
console.log('Hacky na hru:', dump(hacks));
console.log('Větve:', dump(routes));
console.log('Moduly:', dump(mods));
console.log('Terminály:', dump(terms));

// Rozbor záznamů partií ze složky logs.
// npm run log                  nejnovější partie
// npm run log -- vse           všechny partie
// npm run log -- cesta.jsonl   konkrétní soubor (třeba stažený z prohlížeče)
// npm run log -- tahy          nejnovější partie tah po tahu
// npm run log -- boti 200      200 partií botů bez prohlížeče
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { apply, createGame, isLegal, ranking, VERSION } from '../src/engine/engine';
import { chooseCommand } from '../src/engine/bots';
import { NODES } from '../src/engine/map';
import type { LogEntry } from '../src/game/recorder';
import type { BotLevel, GameEvent, GameState } from '../src/engine/types';

interface Step { c: { t: string }; ev: GameEvent[]; wait: number; anim: number }
interface Turn { player: number; round: number; shift: number; steps: Step[] }
interface Game { name: string; state: GameState; turns: Turn[]; problems: string[]; notes: string[]; ms: number; undos: number; old?: boolean }

/** Co se u stavu nikdy nesmí stát. */
function broken(s: GameState): string[] {
  const out: string[] = [];
  for (const p of s.players) {
    const sum = Object.values(p.tally).reduce((a, b) => a + b, 0);
    if (sum !== p.score) out.push(`${p.name}: skóre ${p.score}, ale součet položek ${sum}`);
    if (p.energy < 0) out.push(`${p.name}: záporná energie ${p.energy}`);
    if (p.cargo.some(n => n < 0)) out.push(`${p.name}: záporný náklad`);
    if (p.cards.length > 3) out.push(`${p.name}: v ruce ${p.cards.length} karet`);
    if (!NODES[p.node]) out.push(`${p.name}: stojí mimo mapu (${p.node})`);
    if (p.contracts.length !== 2) out.push(`${p.name}: zakázek ${p.contracts.length}`);
  }
  return out;
}

function read(name: string, text: string): Game {
  const g: Game = { name, state: null as never, turns: [], problems: [], notes: [], ms: 0, undos: 0 };
  let undone: Step[] = [], replaying = false;
  const bad = (n: number, s: string) => { if (g.problems.length < 40) g.problems.push(`ř. ${n}: ${s}`); };
  const turn = (): Turn => {
    const s = g.state, last = g.turns.at(-1);
    if (last && last.player === s.current && last.round === s.round) return last;
    const t = { player: s.current, round: s.round, shift: s.shift, steps: [] };
    g.turns.push(t);
    return t;
  };
  text.split('\n').forEach((line, i) => {
    if (!line.trim() || g.old) return;
    let e: LogEntry;
    try { e = JSON.parse(line); } catch { return bad(i + 1, 'nečitelný řádek záznamu'); }
    switch (e.k) {
      case 'start':
        if ((e.rules ?? 1) !== VERSION) g.old = true;
        if (e.resumed && g.state && JSON.stringify(e.state) !== JSON.stringify(g.state)) bad(i + 1, 'pokračování nenavazuje na poslední stav');
        g.state = e.state; replaying = true; break;
      case 'jump': {
        const t = g.turns.at(-1);
        g.undos++;
        if (e.what === 'undo' && t?.steps.length) undone.push(t.steps.pop()!);
        if (e.what === 'redo' && undone.length) t?.steps.push(undone.pop()!);
        if (e.what === 'undoRound') g.turns = g.turns.filter(x => x.round < e.state.round || (x.round === e.state.round && x.player < e.state.current));
        g.state = e.state; break;
      }
      case 'note': g.notes.push(e.what); break;
      case 'error': bad(i + 1, `CHYBA ${e.what}${e.stack ? '\n      ' + e.stack.split('\n').slice(1, 3).join(' ').trim() : ''}`); break;
      case 'stuck': bad(i + 1, `HRA STÁLA ${e.seconds} s (fáze ${e.phase}, poslední příkaz ${e.last})`); break;
      case 'cmd': {
        if (!replaying) return bad(i + 1, 'záznam nezačíná stavem hry');
        if (!isLegal(g.state, e.c)) return bad(i + 1, `nepovolený příkaz ${JSON.stringify(e.c)}`);
        const r = apply(g.state, e.c);
        if (JSON.stringify(r.events) !== JSON.stringify(e.ev)) bad(i + 1, `přehrání dává jiný výsledek: ${e.c.t}`);
        turn().steps.push({ c: e.c, ev: r.events, wait: e.wait, anim: e.anim });
        undone = [];
        g.state = r.state; g.ms = Math.max(g.ms, e.t);
        broken(r.state).forEach(b => bad(i + 1, b));
      }
    }
  });
  return g;
}
function headless(seed: number): Game {
  const lines: string[] = [];
  let s = createGame({ seed, players: ['normal', 'normal', 'smart'].map((c, i) => ({ name: `Bot ${i + 1}`, control: c as BotLevel })), shiftLen: 14 });
  lines.push(JSON.stringify({ k: 'start', at: '', resumed: false, rules: VERSION, state: s }));
  for (let n = 0; s.phase !== 'over' && n < 20000; n++) {
    const c = chooseCommand(s, s.players[s.current].control as BotLevel), r = apply(s, c);
    lines.push(JSON.stringify({ k: 'cmd', t: 0, wait: 0, anim: 0, player: s.current, phase: s.phase, c, ev: r.events }));
    s = r.state;
  }
  return read(`boti ${seed}`, lines.join('\n'));
}

const own = (t: Turn) => t.steps.flatMap(x => x.ev).filter(e => 'player' in e && e.player === t.player);
const USEFUL = new Set(['score', 'fragment', 'crate', 'moduleBought', 'cardPlayed', 'cardBought', 'terminalResolved', 'shaftHacked', 'uploaded', 'duelFought']);
const stalled = (t: Turn) => own(t).some(e => e.e === 'diceAssigned' && e.stalled);
/** Prázdný tah: hráč se jen pohnul (nebo stál) a nic za to nedostal ani neudělal. */
const empty = (t: Turn) => t.steps.some(x => x.c.t === 'endTurn') && !own(t).some(e => USEFUL.has(e.e) || (e.e === 'energy' && e.delta > 0 && e.why !== 'dice'));

const pc = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : '0 %');
const min = (ms: number) => `${(ms / 60000).toFixed(1)} min`;
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function report(g: Game) {
  const s = g.state, live = g.ms > 0;
  console.log(`\n=== ${g.name} ===`);
  console.log(`${s.phase === 'over' ? 'Dohráno' : 'Nedohráno'}, kolo ${s.round} z ${s.shiftLen * 3}, tahů ${g.turns.length}${live ? `, čas ${min(g.ms)}` : ''}, vráceno zpět ${g.undos}×`);
  console.log(g.problems.length ? `\nPROBLÉMY (${g.problems.length}):\n  ${g.problems.join('\n  ')}` : 'Chyby: žádné. Přehrání sedí se záznamem.');

  console.log('\nHráči');
  for (const p of ranking(s)) {
    const ts = g.turns.filter(t => t.player === p.id), em = ts.filter(empty), st = ts.filter(stalled);
    let row = 0, worst = 0;
    for (const t of ts) { row = empty(t) ? row + 1 : 0; worst = Math.max(worst, row); }
    console.log(`  ${p.name} (${p.control}): ${p.score} b., prázdných tahů ${em.length}/${ts.length} (${pc(em.length, ts.length)}), nejvíc za sebou ${worst}, stál ${st.length}×, sestupů ${p.descents}, zakázek ${p.done}, nevyužito: energie ${p.energy}, karty ${p.cards.length}`);
    console.log(`    body: ${Object.entries(p.tally).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
  if (live) {
    const human = g.turns.filter(t => s.players[t.player].control === 'human'), bot = g.turns.filter(t => s.players[t.player].control !== 'human');
    const len = (t: Turn) => t.steps.reduce((a, x) => a + x.wait + x.anim, 0);
    console.log('\nTempo');
    if (human.length) console.log(`  tah člověka průměrně ${sec(avg(human.map(len)))}`);
    if (bot.length) console.log(`  tah bota průměrně ${sec(avg(bot.map(len)))}`);
    const slow = g.turns.flatMap(t => t.steps.map(x => ({ t, x }))).filter(q => q.x.anim > 8000).sort((a, b) => b.x.anim - a.x.anim).slice(0, 3);
    slow.forEach(q => console.log(`  dlouhá animace ${sec(q.x.anim)} před příkazem ${q.x.c.t}, kolo ${q.t.round}`));
  }
  const ev = g.turns.flatMap(t => t.steps.flatMap(x => x.ev));
  const n = (k: string) => ev.filter(e => e.e === k).length;
  let lead = -1, changes = 0;
  for (const h of s.history) { const top = Math.max(...h), who = h.indexOf(top); if (h.filter(x => x === top).length === 1) { if (lead >= 0 && who !== lead) changes++; lead = who; } }
  const r = ranking(s);
  console.log(`\nPrůběh: změn vedení ${changes}, náskok vítěze ${r[0].score - r[1].score} b., duelů ${n('duelFought')}, karet ${n('cardPlayed')}, zásilek ${n('crate')}, událostí ${n('stationEvent')}`);
  const full = ev.filter(e => e.e === 'crate' && !e.card).length, none = ev.filter(e => e.e === 'uploaded' && !e.points).length;
  if (full) console.log(`  zásilek vzatých s plnou rukou: ${full}`);
  if (none) console.log(`  doběhů do Jádra bez dat: ${none}`);
}
function turns(g: Game) {
  for (const t of g.turns) {
    const what = own(t).filter(e => !['diceRolled', 'turnStarted', 'moved', 'junction', 'energy'].includes(e.e)).map(e => (e.e === 'score' ? `+${e.delta} ${e.label}` : e.e === 'fragment' ? `data +${e.delta}` : e.e === 'diceAssigned' ? `pohyb ${e.steps}` : e.e));
    console.log(`kolo ${t.round} ${g.state.players[t.player].name}: ${what.join(', ')}${empty(t) ? '   <- PRÁZDNÝ TAH' : ''}`);
  }
}

const [a, b] = process.argv.slice(2);
if (a === 'boti') {
  const games = Array.from({ length: Number(b ?? 100) }, (_, i) => headless(500 + i * 13));
  const all = games.flatMap(g => g.turns), problems = games.flatMap(g => g.problems.map(p => `${g.name} ${p}`));
  const runs = games.flatMap(g => g.state.players.map(p => { let row = 0, w = 0; for (const t of g.turns.filter(x => x.player === p.id)) { row = empty(t) ? row + 1 : 0; w = Math.max(w, row); } return w; }));
  console.log(`${games.length} partií, ${all.length} tahů, nedohráno ${games.filter(g => g.state.phase !== 'over').length}`);
  console.log(`Prázdné tahy ${pc(all.filter(empty).length, all.length)}, z toho stání ${pc(all.filter(t => empty(t) && stalled(t)).length, all.length)}; nejdelší řada průměrně ${avg(runs).toFixed(1)}, nejhůř ${Math.max(...runs)}`);
  const at: Record<string, number> = {};
  for (const t of all.filter(empty)) { const m = own(t).filter(e => e.e === 'moved').at(-1); const k = m?.e === 'moved' ? NODES[m.to].type : 'stání'; at[k] = (at[k] ?? 0) + 1; }
  console.log('Kde prázdné tahy končí:', JSON.stringify(at));
  const none = games.flatMap(g => g.turns.flatMap(t => own(t))).filter(e => e.e === 'uploaded'), zero = none.filter(e => e.e === 'uploaded' && !e.points);
  console.log(`Doběhy do Jádra bez dat ${pc(zero.length, none.length)}`);
  console.log(problems.length ? `PROBLÉMY (${problems.length}):\n  ${problems.slice(0, 20).join('\n  ')}` : 'Chyby: žádné.');
} else {
  const files = existsSync('logs') ? readdirSync('logs').filter(f => f.endsWith('.jsonl')).map(f => `logs/${f}`).sort((x, y) => statSync(x).mtimeMs - statSync(y).mtimeMs) : [];
  const pick = a && a !== 'vse' && a !== 'tahy' ? [a] : a === 'vse' ? files : files.slice(-1);
  if (!pick.length) console.log('Složka logs je prázdná. Spusť npm run dev a zahraj si.');
  for (const f of pick) { const g = read(f, readFileSync(f, 'utf8')); if (g.old) { console.log(`${f}: hráno podle starších pravidel, tahy už nejde přehrát`); continue; } if (!g.state) { console.log(`${f}: prázdný záznam`); continue; } if (a === 'tahy') turns(g); report(g); }
}

import { load } from '../engine/engine';
import type { GameEvent, GameState } from '../engine/types';

/** Správce si všímá, co člověk dělá, a občas to okomentuje. Nikdy neradí a nikdy neruší dlouho. */
const LINES = {
  vault: ['Ten trezor jsem zamykal já. Ne kvůli zlodějům.', 'Vzít si můžeš cokoliv. Zapisuju si, kdo co vzal.'],
  alarm: ['Poplach je v pořádku. Aspoň zase někdo přijde.', 'Slyšíš? Tak zněl i ten poslední den.'],
  vaultLeft: ['Rozumné. Nebo ses jen podíval dovnitř škvírou?'],
  paid: ['Opravuješ mi rušení. To ještě nikdo neudělal dobrovolně.', 'Ticho. Teď tě slyším mnohem líp.'],
  waited: ['Stůj klidně. Skoro tě nevidím.', 'Čekání ti jde. Mně trvá už devět let.'],
  pushed: ['Něco ti vypadlo. Nech to ležet, už to patří mně.', 'Spěcháš. Data to poznají a drží se hůř.'],
  won: ['Pral ses kvůli datům. Oni se prali kvůli světlu.', 'Vítězství. Zapsáno do kolonky „ztráty“.'],
  lost: ['Prohrát je taky záznam. Uložím ho.', 'Soupeř měl štěstí. To jsem zařídil já.'],
  small: ['Jeden kus? Jádro se slušně usmálo.', 'Na tohle jsem kvůli tobě otevíral dveře?'],
  big: ['Tolik vzpomínek najednou. Jádro si zase rozpomíná.', 'Cítíš to světlo? To jsem já. Děkuju.'],
  heavy: ['Neseš toho hodně. Všichni to vidí. Já taky.', 'S takovým nákladem jsi krásně slyšet.'],
  dry: ['Už dlouho nic neneseš. Hledáš data, nebo východ?', 'Prázdné ruce. To znám, taky jsem žádné nedostal.'],
  tube: ['Potrubí tě pustilo. Ne každého pustí celého.'],
  clock: ['Pomaleji. Ten pohon patřil někomu jinému.'],
  streak: ['Jde ti to moc dobře. Zkontroluju kostky.'],
  hack: ['Tu šachtu jsem zavřel z dobrého důvodu. Už si nevzpomínám z jakého.'],
  undo: ['Vrátil se čas. Já si to pamatuju i tak.', 'Podruhé to dopadne lépe. Nebo stejně.'],
  slow: ['Přemýšlej v klidu. Vzduch vystačí ještě chvíli.', 'Jsi tam ještě?'],
  last: ['Poslední směna. Všechna světla ti nechat nemůžu.'],
} as const;
export type Topic = keyof typeof LINES;

export class Keeper {
  private told = new Set<string>();
  private lastRound = -9;
  private dry = 0;
  reset() { this.told.clear(); this.lastRound = -9; this.dry = 0; }
  /** Každá věta padne za hru nejvýš jednou a mezi dvěma jsou aspoň tři kola. */
  say(topic: Topic, round: number, always = false): string | null {
    if (!always && round - this.lastRound < 3) return null;
    const fresh = LINES[topic].filter(l => !this.told.has(l));
    if (!fresh.length) return null;
    const line = fresh[Math.floor(Math.random() * fresh.length)];
    this.told.add(line);
    this.lastRound = round;
    return line;
  }
  /** Co na událost říct; mluví jen k lidem. */
  react(e: GameEvent, s: GameState): string | null {
    if (e.e === 'shiftStarted') return e.shift === 3 ? this.say('last', s.round, true) : null;
    if (!('player' in e) || s.players[e.player]?.control !== 'human') return null;
    const p = s.players[e.player], tell = (t: Topic) => this.say(t, s.round);
    switch (e.e) {
      case 'vault': return e.result === 'opened' ? tell('vault') : e.result === 'alarm' ? tell('alarm') : e.result === 'left' ? tell('vaultLeft') : null;
      case 'interference': return e.result === 'paid' ? tell('paid') : e.result === 'stalled' ? tell('waited') : e.result === 'pushed' ? tell('pushed') : null;
      case 'duelFought': return tell(e.won ? 'won' : 'lost');
      case 'uploaded': { const n = e.cargo[0] + e.cargo[1] + e.cargo[2]; return n >= 5 ? tell('big') : n === 1 ? tell('small') : null; }
      case 'fragment': this.dry = 0; return load(p) >= 6 ? tell('heavy') : null;
      case 'turnStarted': return ++this.dry > 5 && !load(p) ? tell('dry') : null;
      case 'tube': return tell('tube');
      case 'overclocked': return tell('clock');
      case 'shaftHacked': return tell('hack');
      case 'combo': return e.n >= 5 ? tell('streak') : null;
      default: return null;
    }
  }
}

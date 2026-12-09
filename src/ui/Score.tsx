import { PLAYER_COLORS } from '../board/iso';
import { AWARDS, CARDS, CONTRACT, EVENTS, KINDS, type CardId, type Metric } from '../engine/content';
import { cardCommands, load, ranking, SHIFTS } from '../engine/engine';
import { distances } from '../engine/map';
import type { Command, GameState, Player, Source } from '../engine/types';
import { game, useGame } from '../game/game';
import { recorder } from '../game/recorder';
import { BADGES, profile } from '../game/profile';
import { same } from './advice';
import { Icon } from './Icon';
import { CONTROL } from './text';

const color = (i: number) => ({ ['--pc' as string]: PLAYER_COLORS[i] });
const toCore = distances(() => false);
const FAR = Math.max(...Object.values(toCore));
export const pts = (n: number) => n.toLocaleString('cs-CZ');

/** Náklad: kosočtverec za každá data, barva podle druhu. */
export function Cargo({ cargo }: { cargo: readonly number[] }) {
  return (
    <span className="cargo" aria-label={`Náklad: ${KINDS.map((k, i) => `${k.name} ${cargo[i]}`).join(', ')}`}>
      {KINDS.map((k, i) => <i key={k.name} className={cargo[i] ? '' : 'none'} style={{ ['--k' as string]: k.color }} title={`${k.name}: ${k.zone}`}><Icon name="gem" />{cargo[i]}</i>)}
    </span>
  );
}

/** Horní ukazatel: směna, kolo, kdo je jak daleko, událost a vyznamenání. */
export function ShiftBar({ s }: { s: GameState }) {
  const inShift = Math.min(s.round - (s.shift - 1) * s.shiftLen, s.shiftLen);
  const ev = s.event ?? null, next = s.forecast;
  return (
    <section className="shiftbar" aria-label="Průběh směny">
      <div className="shift-head">
        <b data-testid="shift">{s.shift === SHIFTS ? 'Poslední směna' : `Směna ${s.shift} ze ${SHIFTS}`}</b>
        <span>{inShift > s.shiftLen - 2 ? 'konec se blíží' : `zbývá kol: ${s.shiftLen - inShift + 1}`}</span>
      </div>
      <div className="shift-steps" aria-hidden="true">{Array.from({ length: s.shiftLen }, (_, i) => <i key={i} className={i < inShift - 1 ? 'past' : i === inShift - 1 ? 'now' : ''} />)}</div>
      <div className="track" role="img" aria-label={s.players.map(p => `${p.name}: ${toCore[p.node]} polí do Jádra`).join(', ')}>
        {s.players.map(p => <i key={p.id} style={{ ...color(p.id), left: `${(1 - toCore[p.node] / FAR) * 100}%` }} title={`${p.name}: ${toCore[p.node]} polí do Jádra`} />)}
        <span>start</span><span>Jádro</span>
      </div>
      {ev && <p className="event" data-testid="event" style={{ ['--k' as string]: EVENTS[ev.id].color }}><b>{EVENTS[ev.id].name}</b> {EVENTS[ev.id].desc}</p>}
      {!ev && next && s.round < s.shiftLen * SHIFTS && <p className="event soon" style={{ ['--k' as string]: EVENTS[next].color }}><b>Příští kolo: {EVENTS[next].name}</b></p>}
    </section>
  );
}

const human = (s: GameState): Player => {
  const now = s.players[s.current];
  return now.control === 'human' ? now : s.players.find(p => p.control === 'human') ?? now;
};
/** Zakázky hráče a průběžný boj o vyznamenání. */
export function Goals({ s }: { s: GameState }) {
  const p = human(s);
  return (
    <section className="goals" aria-label="Zakázky a vyznamenání" style={color(p.id)}>
      <h2>Zakázky: {p.name}</h2>
      <ul>{p.contracts.map(c => {
        const x = CONTRACT[c.id];
        return (
          <li key={c.id} data-testid="contract">
            <span>{x.text}</span><b>+{x.points}</b>
            <i className="bar"><i style={{ width: `${(c.have / x.need) * 100}%` }} /></i>
          </li>
        );
      })}</ul>
      <h2>Vyznamenání směny (+200)</h2>
      <ul className="race">{s.awards.map(id => {
        const best = Math.max(...s.players.map(q => q.stats[id as Metric] ?? 0)), lead = s.players.filter(q => best && (q.stats[id as Metric] ?? 0) === best);
        return <li key={id}><span><b className="plain">{AWARDS[id].name}</b> {AWARDS[id].desc}</span><b className="leads">{lead.map(q => <i key={q.id} className="pip" style={color(q.id)} title={q.name} />)}{best || '0'}</b></li>;
      })}</ul>
    </section>
  );
}

/** Ruka karet hráče na tahu. */
/** Proč karta zrovna nejde zahrát. */
function blocked(s: GameState, card: CardId): string {
  const p = s.players[s.current];
  if (s.cardUsed) return 'za tah jen jedna karta';
  if (card === 'backup' && !load(p)) return 'nevezeš žádná data';
  if (card === 'reroll') return 'jde zahrát po hodu';
  if (card === 'key') return 'jde zahrát u zamčené šachty';
  if (card === 'boost' || card === 'swap') return 'jde zahrát před hodem';
  return 'teď nejde zahrát';
}
export function Hand({ s, advice }: { s: GameState; advice?: Command }) {
  const g = useGame(), p = s.players[s.current];
  if (!p.cards.length || p.control !== 'human') return null;
  const legal = g.canAct ? cardCommands(s) : [];
  return (
    <div className="hand" aria-label="Karty v ruce">
      {p.cards.map((card, i) => {
        const opts = legal.filter(c => c.t === 'playCard' && c.card === card), x = CARDS[card];
        const first = p.cards.indexOf(card) === i;
        return (
          <div key={i} className={`card${opts.length ? ' ready' : ''}${opts.some(o => same(advice, o)) ? ' advised' : ''}`} title={x.desc}>
            <button type="button" data-testid={first ? `card-${card}` : undefined} disabled={!opts.length || !!x.target} onClick={() => game.act(opts[0])}><b>{x.name}</b><span>{x.desc}</span>{g.canAct && !opts.length && <em>{blocked(s, card)}</em>}</button>
            {x.target && opts.length > 0 && <span className="aim"><small>Zahrát na:</small>{opts.map(o => o.t === 'playCard' && o.target !== undefined && (
              <button key={o.target} type="button" style={color(o.target)} aria-label={`${x.name}: ${s.players[o.target].name}`} onClick={() => game.act(o)}><i className="pip" />{s.players[o.target].name}</button>
            ))}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function Toast() {
  const { toast } = useGame();
  if (!toast) return null;
  return <div className="toast" key={toast.id} role="status" style={{ ['--k' as string]: toast.color ?? 'var(--azure)' }}><b>{toast.title}</b><span>{toast.text}</span></div>;
}

/** Vyhlášení na konci směny. */
export function Ceremony() {
  const g = useGame(), e = g.ceremony;
  if (!e || !g.session) return null;
  const s = g.session.state, rank = ranking(s), top = Math.max(1, rank[0].score);
  return (
    <div className="veil">
      <div className="panel ceremony" role="dialog" aria-modal="true" aria-labelledby="cer-title" data-testid="ceremony">
        <h2 id="cer-title" className="stencil">Konec směny {e.shift}</h2>
        <ul className="medals">{e.awards.map(a => (
          <li key={a.id}><Icon name="medal" /><span><b>{AWARDS[a.id].name}</b>{AWARDS[a.id].desc}</span>
            <em>{a.players.length ? a.players.map(i => <i key={i} style={color(i)}>{s.players[i].name}</i>) : 'nikdo'}</em></li>
        ))}</ul>
        <ol className="podium">{rank.map((p, i) => (
          <li key={p.id} style={{ ...color(p.id), animationDelay: `${(rank.length - i) * 0.25}s` }}>
            <span>{i + 1}. {p.name}</span><i className="bar"><i style={{ width: `${(p.score / top) * 100}%` }} /></i><b>{pts(p.score)}</b>
          </li>
        ))}</ol>
        <p className="hint">{e.shift === SHIFTS - 1 ? 'Následuje poslední směna: nahraná data mají hodnotu 150 %.' : 'Poslední v pořadí dostává nouzový příděl: kartu a 4 energie.'}</p>
        <button className="btn primary" data-primary data-testid="next-shift" autoFocus onClick={() => g.closeCeremony()}>Začít další směnu</button>
      </div>
    </div>
  );
}

const PARTS: [Source, string][] = [['data', 'Data'], ['descents', 'Sestupy'], ['contracts', 'Zakázky'], ['combo', 'Série'], ['duels', 'Duely'], ['awards', 'Vyznam.'], ['explore', 'Průzkum'], ['finish', 'Zbytek']];
function Chart({ s }: { s: GameState }) {
  const W = 560, H = 120, top = Math.max(1, ...s.history.flat()), n = Math.max(1, s.history.length - 1);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Vývoj skóre po kolech">
      {[1, 2].map(k => <line key={k} x1={(W * (k * s.shiftLen - 1)) / n} x2={(W * (k * s.shiftLen - 1)) / n} y1="0" y2={H} />)}
      {s.players.map(p => <polyline key={p.id} style={{ stroke: PLAYER_COLORS[p.id] }} points={s.history.map((h, i) => `${(W * i) / n},${H - 4 - (h[p.id] / top) * (H - 10)}`).join(' ')} />)}
    </svg>
  );
}
export function HallOfFame({ limit = 5 }: { limit?: number }) {
  const { records, badges } = profile();
  return (
    <div className="fame">
      <h3>Síň slávy</h3>
      {records.length ? <ol>{records.slice(0, limit).map((r, i) => <li key={i}><span>{r.name}{r.won && <Icon name="medal" />}</span><b>{pts(r.score)}</b></li>)}</ol> : <p className="hint">Zatím prázdná. První dohraná hra ji otevře.</p>}
      <p className="badges" aria-label={`Odznaky: ${badges.length} z ${Object.keys(BADGES).length}`}>{Object.entries(BADGES).map(([id, b]) => <i key={id} className={badges.includes(id) ? 'on' : ''} title={`${b.name}: ${b.desc}`}><Icon name="medal" /></i>)}<span>{badges.length} z {Object.keys(BADGES).length} odznaků</span></p>
    </div>
  );
}

export function EndScreen({ s }: { s: GameState }) {
  const rank = ranking(s), win = rank[0];
  const again = () => game.start({ seed: (Math.random() * 2 ** 31) | 0, overseer: !!s.overseer, shiftLen: s.shiftLen, players: s.players.map(p => ({ name: p.name, control: p.control })) });
  return (
    <div className="veil end">
      <div className="panel result" role="dialog" aria-modal="true" aria-labelledby="end-title" data-testid="end" style={color(win.id)}>
        <h2 id="end-title" className="stencil">Vyhrává <span className="winner" data-testid="winner">{win.name}</span></h2>
        <Chart s={s} />
        <div className="scroll-x"><table>
          <thead><tr><th scope="col">Operátor</th><th scope="col">Body</th>{PARTS.map(([k, l]) => <th key={k} scope="col">{l}</th>)}</tr></thead>
          <tbody>{rank.map(p => (
            <tr key={p.id} style={color(p.id)}>
              <th scope="row"><i className="pip" />{p.name}{p.control !== 'human' && <small>{CONTROL[p.control].replace('Bot ', '')}</small>}</th>
              <td className="total">{pts(p.score)}</td>{PARTS.map(([k]) => <td key={k}>{pts(p.tally[k])}</td>)}
            </tr>
          ))}</tbody>
        </table></div>
        <HallOfFame limit={3} />
        <div className="pair">
          <button className="btn primary" data-primary data-testid="again" onClick={again}>Hrát znovu</button>
          <button className="btn" data-testid="menu" onClick={() => game.quit()}>Do menu</button>
          <button className="btn" onClick={() => recorder.download()}>Stáhnout záznam</button>
        </div>
      </div>
    </div>
  );
}

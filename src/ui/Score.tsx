import { PLAYER_COLORS } from '../board/theme';
import { AWARDS, CARDS, CONTRACT, EVENTS, MISSION, type CardId, type Metric } from '../engine/content';
import { cardCommands, isLegal, load, missionStep, ranking, RULES, SHIFTS } from '../engine/engine';
import type { Command, GameState, Player, Source } from '../engine/types';
import { FIND, FINDS } from '../engine/finds';
import { game, useGame, type Turn } from '../game/game';
import { Banner } from './Hud';
import { recorder } from '../game/recorder';
import { BADGES, profile } from '../game/profile';
import { same } from './advice';
import { FindArt } from './Finds';
import { Icon } from './Icon';
import { CONTROL, focus, plural, solo } from './text';

const color = (i: number) => ({ ['--pc' as string]: PLAYER_COLORS[i] });
export const pts = (n: number) => n.toLocaleString('cs-CZ');

/** Nahoře uprostřed: která je směna, kolik kol zbývá a co se na stanici děje. */
export function ShiftBar({ s }: { s: GameState }) {
  const inShift = Math.min(s.round - (s.shift - 1) * s.shiftLen, s.shiftLen), left = s.shiftLen - inShift;
  const g = useGame(), ev = s.event ?? null, next = s.forecast;
  // Oznámení mají jedno místo a vidět je vždycky jen jedno: novinka, pak kdo je na tahu, pak událost stanice.
  const busy = !!g.toast || (!!g.banner && !g.skipping && s.players[g.banner.player].control === 'human');
  return (
    <section className="shiftbar" aria-label="Průběh směny">
      <div className="shift-head">
        <b data-testid="shift">{s.shift === SHIFTS ? 'Poslední směna' : `Směna ${s.shift} ze ${SHIFTS}`}</b>
        <span><span className="round" data-testid="round">kolo {s.round}</span><span>{left ? `z ${s.shiftLen * SHIFTS}` : 'poslední ve směně'}</span></span>
      </div>
      <div className="shift-steps" title={left ? `Do konce směny ${plural(left, 'zbývá', 'zbývají', 'zbývá')} po tomhle ještě ${left} ${plural(left, 'kolo', 'kola', 'kol')}.` : 'Poslední kolo směny.'}>{Array.from({ length: s.shiftLen }, (_, i) => <i key={i} className={i < inShift - 1 ? 'past' : i === inShift - 1 ? 'now' : ''} />)}</div>
      <div className="notice">{g.toast ? <Toast /> : <Banner />}</div>
      {ev && !busy && <p className="event" data-testid="event" style={{ ['--k' as string]: EVENTS[ev.id].color }}><b>{EVENTS[ev.id].name}</b> {EVENTS[ev.id].desc}</p>}
      {!ev && !busy && next && s.round < s.shiftLen * SHIFTS && <p className="event soon" style={{ ['--k' as string]: EVENTS[next].color }}><b>Příští kolo: {EVENTS[next].name}</b> {EVENTS[next].desc}</p>}
    </section>
  );
}

/** Případ směny, zakázky hráče a průběžný boj o vyznamenání. */
export function Goals({ s, onOpen }: { s: GameState; onOpen: () => void }) {
  const p = focus(s), you = solo(s), m = MISSION[s.mission.id], st = missionStep(s), won = s.mission.winners;
  return (
    <section className="goals" aria-label="Úkoly" style={color(p.id)}>
      <button className="case" onClick={onOpen} title={`${m.story} Klikni a otevře se spis.`} data-testid="mission">
        <h2>Případ směny{st && <small>+{st.points}</small>}</h2>
        <b>{m.title}</b>
        <span className="trail">{m.steps.map((x, i) => <i key={i} className={i < won.length ? 'done' : i === won.length ? 'now' : ''} style={i < won.length ? color(won[i]) : undefined} title={i < won.length ? `${x.text}: ${s.players[won[i]].name}` : i === won.length ? x.text : 'Další krok se teprve otevře'} />)}</span>
        {!st ? <span className="won">Uzavřeno: {won.map((w, i) => <i key={i} style={color(w)}>{you && w === p.id ? 'ty' : s.players[w].name}</i>)}</span> : <>
          <span>{st.text}</span>
          <span className="heat">{s.players.map(q => { const have = s.mission.have[q.id]; return <i key={q.id} style={color(q.id)} title={`${q.name}: ${have} z ${st.need}`}>{st.need > 8 ? <em>{have}</em> : Array.from({ length: st.need }, (_, k) => <u key={k} className={k < have ? 'on' : ''} />)}</i>; })}</span>
        </>}
      </button>
      <h2>{you ? 'Tvoje zakázky' : `Zakázky: ${p.name}`}</h2>
      <ul>{p.contracts.map(c => {
        const x = CONTRACT[c.id];
        return (
          <li key={c.id} data-testid="contract" title={`${x.title}. ${x.from}: „${x.story}“`}>
            <span className="what">{x.text}</span><span className="pays"><em>{c.have} z {x.need}</em><b>+{x.points}</b></span>
            <i className="bar"><i style={{ width: `${(c.have / x.need) * 100}%` }} /></i>
            <SwapContract s={s} id={c.id} />
          </li>
        );
      })}</ul>
      <details className="race"><summary><h2>Vyznamenání<small>+{RULES.award} na konci směny</small></h2></summary>
      <ul>{s.awards.map(id => {
        const has = (q: Player) => q.stats[id as Metric] ?? 0, best = Math.max(...s.players.map(has)), lead = s.players.filter(q => best && has(q) === best);
        return (
          <li key={id}>
            <span className="plain"><b>{AWARDS[id].name}</b> {AWARDS[id].desc}</span>
            {lead.length > 0 && <em className="leads">vede {lead.map(q => <i key={q.id} style={color(q.id)}>{you && q.id === p.id ? 'ty' : q.name}</i>)} ({best}){!lead.includes(p) && <>, {you ? 'ty' : p.name} {has(p)}</>}</em>}
          </li>
        );
      })}</ul></details>
    </section>
  );
}

/** Výměna zakázky, která se hráči nehodí. Jednou za směnu. */
export function SwapContract({ s, id }: { s: GameState; id: string }) {
  const g = useGame(), c = { t: 'swapContract', id } as const;
  if (!g.canAct || !isLegal(s, c)) return null;
  return <button className="swap" data-testid="swap" title={`Zahodit a dostat jinou. Stojí ${RULES.swap} energie a jde to jednou za směnu.`} onClick={() => g.act(c)}>vyměnit za {RULES.swap} energie</button>;
}

/** Proč karta zrovna nejde zahrát. */
function blocked(s: GameState, p: Player, card: CardId): string {
  if (s.current !== p.id) return 'až budeš na tahu';
  if (s.cardUsed) return 'jen jedna karta za tah';
  if (card === 'backup' && !load(p)) return 'nevezeš žádná data';
  if (card === 'reroll') return 'jde zahrát po hodu';
  if (card === 'key') return 'jde zahrát u zamčené šachty';
  if (card === 'boost' || card === 'swap') return 'jde zahrát před hodem';
  return 'teď nejde zahrát';
}
const short = (s: GameState, p: Player, card: CardId) => s.cardUsed ? 'příští tah' : card === 'backup' && !load(p) ? 'bez dat' : card === 'reroll' ? 'po hodu' : card === 'key' ? 'u šachty' : 'před hodem';
/** Karty člověka. Místo v pultu mají pořád, i když je ruka prázdná. */
export function Hand({ s, advice }: { s: GameState; advice?: Command }) {
  const g = useGame(), p = focus(s);
  if (p.control !== 'human') return null;
  const legal = g.canAct ? cardCommands(s) : [];
  // Před hodem a během cizích tahů je v pultu místo na celé karty, jinak stačí názvy.
  const full = s.current !== p.id || s.phase === 'roll';
  return (
    <div className={`hand n${p.cards.length}${p.cards.length ? '' : ' none'}${full ? ' full' : ''}`} aria-label="Karty v ruce">
      <h3>Karty<small>{p.cards.length} z {RULES.hand}</small></h3>
      {!p.cards.length && <p className="hint">Žádnou nemáš. Jsou ve žlutých zásilkách na plánu.</p>}
      <div className="cards-row">{p.cards.map((card, i) => {
        const opts = legal.filter(c => c.t === 'playCard' && c.card === card), x = CARDS[card];
        const first = p.cards.indexOf(card) === i, aim = x.target && opts.length > 0;
        return (
          <div key={i} className={`card${opts.length ? ' ready' : ''}${opts.some(o => same(advice, o)) ? ' advised' : ''}`}>
            <button type="button" title={`${x.name}: ${x.desc}${opts.length ? '' : ` (${blocked(s, p, card)})`}`} data-testid={first ? `card-${card}` : undefined} disabled={!opts.length || !!x.target} onClick={() => game.act(opts[0])}>
              <b>{x.name}</b><span>{x.desc}</span>{!opts.length && <em>{s.current === p.id ? short(s, p, card) : 'až na tahu'}</em>}{opts.length > 0 && !x.target && <em className="go">zahrát</em>}
            </button>
            {aim && <span className="aim">{opts.map(o => o.t === 'playCard' && o.target !== undefined && (
              <button key={o.target} type="button" style={color(o.target)} title={`Na hráče ${s.players[o.target].name}`} aria-label={`${x.name}: ${s.players[o.target].name}`} onClick={() => game.act(o)}><i className="pip" /><span>{s.players[o.target].name}</span></button>
            ))}</span>}
          </div>
        );
      })}</div>
    </div>
  );
}

export function Toast() {
  const { toast } = useGame();
  if (!toast) return null;
  return <div className="toast" key={toast.id} role="status" style={{ ['--k' as string]: toast.color ?? 'var(--azure)', animationDuration: `${toast.ms}ms` }}><b>{toast.title}</b><span>{toast.text}</span></div>;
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
        <div className="next-case"><small>Další případ</small><b>{MISSION[s.mission.id].title}</b><p>{MISSION[s.mission.id].story}</p><span>{MISSION[s.mission.id].steps[0].text}<em>+{missionStep(s)?.points}</em></span></div>
        <p className="hint">{e.shift === SHIFTS - 1 ? 'Následuje poslední směna: nahraná data mají hodnotu 150 %.' : 'Poslední v pořadí dostává nouzový příděl: kartu a 4 energie.'}</p>
        <button className="btn primary" data-primary data-testid="next-shift" autoFocus onClick={() => g.closeCeremony()}>Začít další směnu</button>
      </div>
    </div>
  );
}

const PARTS: [Source, string][] = [['data', 'Data'], ['descents', 'Sestupy'], ['contracts', 'Zakázky'], ['combo', 'Série'], ['duels', 'Duely'], ['awards', 'Vyznamenání'], ['explore', 'Průzkum'], ['finish', 'Zbytek']];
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

/** Čím byla tahle hra jiná: nejlepší tah, nové nálezy a výsledek denní výzvy. */
function Highlights({ s }: { s: GameState }) {
  const { story, dailyBest } = useGame(), me = s.players.find(p => p.control === 'human');
  const mine = story.turns.filter(t => !me || t.player === me.id), best = mine.reduce<Turn | null>((a, t) => (t.gain > (a?.gain ?? 0) ? t : a), null);
  const name = (k: Source) => PARTS.find(x => x[0] === k)![1].toLowerCase();
  return (
    <div className="highlights" data-testid="highlights">
      {best && <section style={color(best.player)}><h3>{me ? 'Tvůj nejlepší tah' : `Nejlepší tah: ${s.players[best.player].name}`}</h3><b>+{pts(best.gain)}</b><p>Kolo {best.round}: {best.why.slice(0, 3).map(([k, n]) => `${name(k)} ${pts(n)}`).join(', ')}</p></section>}
      {me && <section><h3>Nové v albu</h3><b>{story.fresh.length}</b>{story.fresh.length ? <div className="thumbs">{story.fresh.slice(0, 4).map(id => <span key={id} title={FIND[id].title}><FindArt f={FIND[id]} /></span>)}</div> : <p>Tentokrát nic nového, celkem {profile().finds.length} z {FINDS.length}.</p>}</section>}
      {story.daily && me && <section><h3>Denní výzva</h3><b>{pts(me.score)}</b><p>{dailyBest === null ? 'První dnešní výsledek. Zkusíš ho překonat?' : me.score > dailyBest ? `Překonáno! Předtím ${pts(dailyBest)}.` : `Dnešní nejlepší je ${pts(dailyBest)}.`}</p></section>}
    </div>
  );
}

export function EndScreen({ s }: { s: GameState }) {
  const rank = ranking(s), win = rank[0];
  const again = () => (game.story.daily ? game.startDaily(s.players[0].name) : fresh());
  const fresh = () => game.start({ seed: (Math.random() * 2 ** 31) | 0, overseer: !!s.overseer, shiftLen: s.shiftLen, players: s.players.map(p => ({ name: p.name, control: p.control, perk: p.perk ?? undefined })) });
  return (
    <div className="veil end">
      <div className="panel result" role="dialog" aria-modal="true" aria-labelledby="end-title" data-testid="end" style={color(win.id)}>
        <h2 id="end-title" className="stencil">Vyhrává <span className="winner" data-testid="winner">{win.name}</span></h2>
        <Chart s={s} />
        <Highlights s={s} />
        <div className="scroll-x"><table>
          <thead><tr><th scope="col">Hráč</th><th scope="col">Body</th>{PARTS.map(([k, l]) => <th key={k} scope="col">{l}</th>)}</tr></thead>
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

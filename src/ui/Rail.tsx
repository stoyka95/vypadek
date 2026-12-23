import { PLAYER_COLORS } from '../board/theme';
import { KINDS, kindOfZone } from '../engine/content';
import { haulValue, load } from '../engine/engine';
import { distances, MAP, NODES } from '../engine/map';
import type { GameState, Player } from '../engine/types';
import { Hull, Icon, KIND_ICON } from './Icon';
import { fields, focus, points } from './text';

const toCore = distances(() => false);
const inSector = (k: number) => MAP.nodes.filter(n => n.id !== MAP.start && n.id !== MAP.core && kindOfZone(n.zone) === k).map(n => toCore[n.id]);
const FAR = Math.max(...inSector(0));
/** Délka sektoru v polích. Dělí pruh ve stejném poměru jako skutečná cesta. */
const SECTORS = KINDS.map((k, i) => ({ ...k, len: Math.max(...inSector(i)) - (i < 2 ? Math.max(...inSector(i + 1)) : 0) }));

/** Pruh s cílem: co vezeš, jak daleko je Jádro a kde kdo na cestě je. */
export function Rail({ s }: { s: GameState }) {
  const p = focus(s), n = load(p), d = toCore[p.node], you = p.control === 'human';
  const here = (node: string) => s.players.filter(q => q.node === node);
  const marks: { p: Player; x: number }[] = [];
  for (const q of s.players) if (q.node !== MAP.start && q.node !== MAP.core) {
    let x = ((FAR + 0.5 - toCore[q.node]) / FAR) * 100;
    while (marks.some(m => Math.abs(m.x - x) < 2.4)) x += 2.4;
    marks.push({ p: q, x });
  }
  return (
    <div className={n ? 'rail loaded' : 'rail'}>
      <p className="goal" title="Data, která vezeš. Body za ně dostaneš až v Jádru."><span className="more">{you ? 'Vezeš' : `${p.name} veze`}</span>
        <span className="slots3">{KINDS.map((k, x) => <i key={k.name} className={p.cargo[x] ? 'on' : ''} style={{ ['--k' as string]: k.color }} title={`${k.plural}: ${p.cargo[x]}`}><Icon name={KIND_ICON[x]} />{p.cargo[x]}</i>)}</span>
        <span>{n ? <><span className="more">v Jádru </span><b>{points(haulValue(s, p.cargo))}</b></> : <span className="more">žádná data</span>}</span></p>
      <div className="track" role="img" aria-label={`Cesta k Jádru. ${s.players.map(q => `${q.name}: ${q.node === MAP.core ? 'v Jádru' : `do Jádra ${fields(toCore[q.node])}`}`).join(', ')}.`}>
        <div className="cap"><div className="line">{here(MAP.start).map(q => <Mark key={q.id} s={s} q={q} />)}</div><span>Start</span></div>
        <div className="road">
          {SECTORS.map((x, i) => <div key={x.name} className="sector" style={{ flexGrow: x.len, ['--k' as string]: x.color }}><div className="line" /><span><b>{i + 1}</b><em>{x.zone}<small>: {x.plural}</small></em></span></div>)}
          {marks.map(m => <div key={m.p.id} className="at" style={{ left: `${m.x}%` }}><Mark s={s} q={m.p} /></div>)}
        </div>
        <div className="cap core"><div className="line">{here(MAP.core).map(q => <Mark key={q.id} s={s} q={q} />)}</div><span>Jádro</span></div>
      </div>
      <p className="left">{d ? <><span className="near">Do Jádra </span><b>{fields(d)}</b></> : <b>{you ? 'Jsi v Jádru' : 'V Jádru'}</b>}</p>
    </div>
  );
}
function Mark({ s, q }: { s: GameState; q: Player }) {
  return <i className={`mark${s.current === q.id ? ' now' : ''}`} style={{ ['--pc' as string]: PLAYER_COLORS[q.id] }} title={`${q.name}: ${NODES[q.node].type === 'core' ? 'v Jádru' : `do Jádra ${fields(toCore[q.node])}`}`}><Hull i={q.id} /></i>;
}

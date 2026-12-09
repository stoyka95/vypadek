import { useState, type ReactNode } from 'react';
import { iso } from '../board/iso';
import { TYPE_COLOR } from '../board/station';
import { KINDS, kindOfZone } from '../engine/content';
import { RULES } from '../engine/engine';
import { MAP, NODES } from '../engine/map';
import { Dialog } from './Dialogs';
import { Icon } from './Icon';

type Focus = 'route' | 'data' | 'core' | 'energy';
const dot = (id: string) => iso(NODES[id].x, NODES[id].y);

/** Zjednodušený plán stanice: stejné rozmístění jako ve hře, zvýrazněné je jen to, o čem je řeč. */
function Plan({ focus }: { focus: Focus }) {
  const lit = (id: string) => {
    const n = NODES[id];
    if (id === MAP.start || id === MAP.core) return true;
    if (focus === 'data') return n.type === 'fragment';
    if (focus === 'energy') return n.type === 'power' || n.type === 'dock';
    return focus === 'route';
  };
  const [sx, sy] = dot(MAP.start), [cx, cy] = dot(MAP.core);
  return (
    <svg className="plan" viewBox="-800 60 1580 820" role="img" aria-label="Plán stanice se startem vlevo a Jádrem uprostřed">
      {MAP.nodes.flatMap(n => n.next.map(t => {
        const [x1, y1] = dot(n.id), [x2, y2] = dot(t), r = NODES[t].route ?? n.route;
        const hot = focus === 'data' ? r === 'archive' : focus === 'energy' ? r === 'main' : true;
        return <line key={n.id + t} x1={x1} y1={y1} x2={x2} y2={y2} className={hot ? 'hot' : ''} style={focus === 'data' && r === 'archive' ? { stroke: KINDS[kindOfZone(NODES[t].zone)].color } : undefined} />;
      }))}
      {MAP.nodes.map(n => {
        const [x, y] = dot(n.id), on = lit(n.id), data = n.type === 'fragment';
        const col = data ? KINDS[kindOfZone(n.zone)].color : TYPE_COLOR[n.type];
        if (data) return <path key={n.id} d={`M${x} ${y - 26}l17 26-17 26-17-26z`} fill={col} opacity={on || focus === 'route' ? 1 : 0.2} />;
        return <ellipse key={n.id} cx={x} cy={y} rx={on ? 20 : 14} ry={on ? 11 : 8} fill={col} opacity={on ? 1 : 0.25} />;
      })}
      <circle cx={cx} cy={cy} r="58" className="core-ring" /><circle cx={cx} cy={cy} r="34" className="core-dot" />
      <text x={cx} y={cy - 80} className="big">JÁDRO</text>
      <text x={sx + 10} y={sy + 70} className="big">START</text>
      {focus === 'data' && <><text x="-233" y="267" style={{ fill: KINDS[0].color }}>obrazy</text><text x="300" y="255" style={{ fill: KINDS[1].color }}>zvuky</text><text x="411" y="730" style={{ fill: KINDS[2].color }}>vzorky</text></>}
    </svg>
  );
}

const STEPS: { title: string; plan?: Focus; body: ReactNode }[] = [
  { title: 'O co jde', plan: 'route', body: <p>Ze <b>startu</b> vlevo jdeš stanicí do <b>Jádra</b> uprostřed. Cestou sbíráš data, v Jádru je proměníš v body. Pak tě hra vrátí na start a jdeš znovu. Kdo má na konci nejvíc bodů, vyhrál.</p> },
  { title: 'Kde jsou data', plan: 'data', body: <p>Data jsou <b>barevné kosočtverce</b> a leží jen v <b>archivech</b>. Na rozcestí proto vyber <b>Archiv</b>, ne hlavní chodbu. Data vezmeš, když na jejich poli <b>skončíš tah</b>. S vylepšením Sběrač stačí jednou za tah projít.</p> },
  {
    title: 'Jak se na ně trefit', body: (
      <>
        <p>Hodíš dvěma kostkami a vybereš, která je <b>pohyb</b>. Druhá ti sama přidá energii. Příklad: padne <b>5 a 2</b> a data leží dvě pole před tebou.</p>
        <div className="example"><span className="good"><Icon name="move" /><b>2 pole</b>skončíš na datech<Icon name="gem" /></span><span><Icon name="move" /><b>5 polí</b>data přeskočíš</span></div>
        <p>Leží-li data o jedno pole dál, <b>přetaktuj</b>: za {RULES.clock} energie ujdeš o pole víc. Tlačítka dole ti vždy napíšou, kde skončíš.</p>
      </>
    ),
  },
  {
    title: 'Dones je do Jádra', plan: 'core', body: (
      <>
        <p>Dokud data jen vezeš, nemáš za ně nic a soupeř ti je může vzít v duelu. Vyplatí se jít, když máš aspoň tři. Nemusíš se trefit přesně, v Jádru se zastavíš sám.</p>
        <div className="example sum"><span>3 data <b>{3 * RULES.data}</b></span><span>všechny tři druhy <b>+{RULES.set}</b></span><span>za dojití <b>+{RULES.descent}</b></span><span className="good">celkem <b>{3 * RULES.data + RULES.set + RULES.descent}</b></span></div>
      </>
    ),
  },
  { title: 'Energie je jen palivo', plan: 'energy', body: <p>Zelená pole dávají <b>energii</b>. Na konci je za kus jen {RULES.leftEnergy} bodů, takže ji nešetři: za {RULES.clock} <b>přetaktuj</b>, odemkni <b>šachtu</b> (zkratku), zaplať <b>rušení</b> za {RULES.noise} a v <b>doku</b> kupuj vylepšení a karty. Stačí si nechat 5 až 10.</p> },
];

export function GuideDialog({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const x = STEPS[i];
  return (
    <Dialog title="Návod" onClose={onClose} id="guide-dialog">
      <div className="guide">
        <h3>{i + 1}. {x.title}</h3>
        {x.plan && <Plan focus={x.plan} />}
        {x.body}
        <div className="pair">
          <button className="btn" disabled={!i} onClick={() => setI(i - 1)}>Zpět</button>
          {i < STEPS.length - 1 ? <button className="btn primary" data-testid="guide-next" onClick={() => setI(i + 1)}>Dál ({i + 1} z {STEPS.length})</button> : <button className="btn primary" data-testid="guide-done" onClick={e => e.currentTarget.closest('dialog')?.close()}>Rozumím</button>}
        </div>
      </div>
    </Dialog>
  );
}

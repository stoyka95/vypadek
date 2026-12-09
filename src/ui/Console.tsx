import { useEffect, useRef, useState } from 'react';
import type { Board } from '../board/board';
import { PLAYER_COLORS } from '../board/iso';
import { canHack, energyFromDie, fieldType, hackCost, haulValue, load, moduleCost, MODULES, RULES, stepsFor } from '../engine/engine';
import { NODES, SHAFTS } from '../engine/map';
import type { Command, GameState, ModuleId } from '../engine/types';
import { game, useGame } from '../game/game';
import { branchChoices, choose } from './App';
import { landing, same, useAdvice, type Advice } from './advice';
import { Icon } from './Icon';
import { Hand, pts } from './Score';
import { fieldAt, fields, plural, reach, ROUTE } from './text';

/** Ovládací pult hráče na tahu. */
export function Console({ board, onHeight }: { board: Board | null; onHeight: (h: number) => void }) {
  const g = useGame();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const ro = new ResizeObserver(() => onHeight(ref.current?.offsetHeight ?? 0));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, [onHeight]);
  const s = g.view!;
  const p = s.players[s.current];
  const dice = g.rolling ?? s.dice;
  const phase = g.busy ? 'busy' : s.phase;
  const advice = useAdvice(s);
  return (
    <section className="console panel" ref={ref} data-testid="console" data-phase={phase} data-player={s.current} style={{ ['--pc' as string]: PLAYER_COLORS[s.current] }} aria-label="Ovládací pult">
      <h2 className="who"><i className="pip" />{p.name}{p.control !== 'human' && <small>bot</small>}</h2>
      {dice && (phase === 'busy' || phase === 'assign') && <DiceRow s={s} dice={dice} live={g.canAct && s.phase === 'assign'} board={board} advice={advice} />}
      {advice && <p className="advice" data-testid="advice"><b>Rádce</b> {advice.text}</p>}
      {g.canAct ? <Actions s={s} advice={advice} /> : <p className="hint">{p.control !== 'human' ? 'Bot rozhoduje.' : g.rolling && s.phase === 'roll' ? 'Kostky hledají signál.' : 'Probíhá tah.'}</p>}
      {!g.busy && s.phase !== 'terminal' && <Hand s={s} advice={advice?.command} />}
    </section>
  );
}

const tip = (a: Advice | null, c: Command) => (same(a?.command, c) ? ' advised' : '');

function Actions({ s, advice }: { s: GameState; advice: Advice | null }) {
  const p = s.players[s.current];
  switch (s.phase) {
    case 'roll': return (
      <>
        <p className="hint">{p.stalled ? 'Rušení tě drží na místě. Tenhle tah jen nabíjíš.' : p.boost ? `Tento tah máš pohyb ${p.boost > 0 ? '+' : '−'}${Math.abs(p.boost)}.` : 'Jedna kostka tě posune, druhá nabije.'}</p>
        {load(p) > 0 && <p className="haul">Náklad má v Jádru cenu <b>{pts(haulValue(s, p.cargo))}</b></p>}
        <button className="btn primary" data-primary data-testid="roll" onClick={() => game.act({ t: 'rollDice' })}>Hodit kostkami</button>
      </>
    );
    case 'branch': return (
      <>
        <p className="hint">Rozcestí. {plural(s.steps, "Zbývá", "Zbývají", "Zbývá")} {fields(s.steps)}, kudy dál?</p>
        <div className="stack">
          {branchChoices(s).map((c, i) => {
            const r = ROUTE[NODES[c.node].route!];
            const hint = tip(advice, c.hack ? { t: 'hackShaft', shaft: c.shaft! } : { t: 'chooseBranch', to: c.node });
            return (
              <button key={c.node} className={`btn choice${hint}`} data-key={i + 1} data-testid={`branch-${NODES[c.node].route}`} disabled={!!c.disabled} onClick={() => choose(c)}>
                <b>{c.shaft ? c.label : r[0]}</b><span>{c.disabled ?? r[1]}</span>
              </button>
            );
          })}
        </div>
      </>
    );
    case 'interference': return (
      <>
        <p className="hint bad">Rušení. Obraz se rozpadá.</p>
        <div className="stack">
          <button className={`btn choice${tip(advice, { t: 'resolveInterference', pay: true })}`} data-key="1" data-testid="pay" onClick={() => game.act({ t: 'resolveInterference', pay: true })}><b>Zaplatit {RULES.noise} energie</b><span>Opravíš ho: +{RULES.repair} bodů</span></button>
          <button className={`btn choice${tip(advice, { t: 'resolveInterference', pay: false })}`} data-key="2" data-testid="stay" onClick={() => game.act({ t: 'resolveInterference', pay: false })}><b>Počkat</b><span>Příští tah bez pohybu</span></button>
        </div>
      </>
    );
    case 'duel': { const q = s.players[s.duel!]; return (
      <>
        <p className="hint">Potkáváš: {q.name}. Vyzveš ho na duel kostek? Remíza je {q.modules.includes('shield') && !p.modules.includes('shield') ? 'jeho' : 'tvoje'}.</p>
        <div className="stack">
          <button className={`btn choice${tip(advice, { t: 'duel', go: true })}`} data-key="1" data-testid="duel-go" onClick={() => game.act({ t: 'duel', go: true })}><b>Vyzvat na duel</b><span>Výhra: {load(q) ? 'sebereš mu data' : 'až 2 energie'} a 50 bodů. Prohra stojí až 2 energie.</span></button>
          <button className={`btn choice${tip(advice, { t: 'duel', go: false })}`} data-key="2" data-testid="duel-no" onClick={() => game.act({ t: 'duel', go: false })}><b>Projít tiše</b><span>Nic se nestane</span></button>
        </div>
      </>
    ); }
    case 'terminal': return <p className="hint">Terminál čeká na odpověď.</p>;
    case 'action': {
      const dock = fieldType(s, p.node) === 'dock', hack = canHack(s);
      return (
        <>
          <p className="hint">{dock ? (p.energy < moduleCost(s) ? `Servisní dok. Na modul chybí ${moduleCost(s) - p.energy} energie.` : `Servisní dok. Modul stojí ${moduleCost(s)} energie.`) : fieldAt(s, p.node).name}</p>
          <div className="stack">
            {dock && p.energy >= moduleCost(s) && (Object.keys(MODULES) as ModuleId[]).filter(m => !p.modules.includes(m)).map((m, i) => (
              <button key={m} className={`btn choice${tip(advice, { t: 'buyModule', module: m })}`} data-key={i + 1} data-testid={`module-${m}`} onClick={() => game.act({ t: 'buyModule', module: m })}><b>{MODULES[m].name}</b><span>{MODULES[m].desc}</span></button>
            ))}
            {dock && p.energy >= RULES.cardCost && p.cards.length < RULES.hand && <button className={`btn choice${tip(advice, { t: 'buyCard' })}`} data-testid="buy-card" onClick={() => game.act({ t: 'buyCard' })}><b>Koupit kartu</b><span>Náhodná karta za {RULES.cardCost} energie</span></button>}
            {hack && <button className={`btn choice${tip(advice, { t: 'hackShaft', shaft: hack })}`} data-key="1" data-testid="hack" onClick={() => void game.hackAndEnter(hack)}><b>Hacknout: {SHAFTS[hack].name}</b><span>Stojí {hackCost(s, hack)} energie, pak vybíráš mýtné</span></button>}
          </div>
          <button className="btn primary" data-primary data-testid="end-turn" onClick={() => game.act({ t: 'endTurn' })}>Ukončit tah</button>
        </>
      );
    }
    default: return null;
  }
}

const FACE: Record<number, string> = { 1: 'rotateY(0deg)', 2: 'rotateY(-90deg)', 3: 'rotateY(180deg)', 4: 'rotateY(90deg)', 5: 'rotateX(-90deg)', 6: 'rotateX(90deg)' };
export function Cube({ value }: { value: number }) {
  return (
    <span className="cube-scene" aria-hidden="true">
      <span className="cube-tumble"><span className="cube" style={{ transform: `rotateX(-16deg) rotateY(20deg) ${FACE[value]}` }}>
        {[1, 2, 3, 4, 5, 6].map(n => <span key={n} className={`face f${n}${n === value ? ' on' : ''}`}>{n}</span>)}
      </span></span>
    </span>
  );
}

function DiceRow({ s, dice, live, board, advice }: { advice: Advice | null; s: GameState; dice: readonly [number, number]; live: boolean; board: Board | null }) {
  const p = s.players[s.current];
  const extra = stepsFor(p, 6, s) - 6;
  const [drag, setDrag] = useState<{ die: 0 | 1; x: number; y: number; x0: number; y0: number; over: string | null } | null>(null);
  const opt = (m: 0 | 1) => ({ steps: stepsFor(p, dice[m], s), energy: energyFromDie(dice[1 - m]) });
  const show = (m: 0 | 1 | null) => {
    if (!board) return;
    board.preview = m === null || !live ? null : { ...reach(s, dice[m], opt(m).energy), color: PLAYER_COLORS[s.current] };
  };
  useEffect(() => () => { if (board) board.preview = null; }, [board]);
  const slotAt = (e: React.PointerEvent) => (document.elementsFromPoint(e.clientX, e.clientY).find(x => (x as HTMLElement).dataset?.slot) as HTMLElement | undefined)?.dataset.slot ?? null;
  const dieProps = (i: 0 | 1) => live ? {
    onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ die: i, x: 0, y: 0, x0: e.clientX, y0: e.clientY, over: null }); show(i); },
    onPointerMove: (e: React.PointerEvent) => {
      if (!drag) return;
      const over = slotAt(e);
      if (over !== drag.over) show(over === 'energy' ? ((1 - drag.die) as 0 | 1) : drag.die);
      setDrag({ ...drag, x: e.clientX - drag.x0, y: e.clientY - drag.y0, over });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const slot = slotAt(e);
      if (drag && slot) game.act({ t: 'assignDice', move: slot === 'move' ? i : ((1 - i) as 0 | 1) });
      setDrag(null); show(null);
    },
    onPointerCancel: () => { setDrag(null); show(null); },
  } : {};
  return (
    <div className={`dice${live ? ' live' : ''}`} data-testid="dice">
      <div className="dice-pair">
        {([0, 1] as const).map(i => (
          <span key={`${i}-${s.round}-${s.current}`} className={`die${drag?.die === i ? ' dragging' : ''}`} data-testid={`die-${i}`} data-value={dice[i]} {...dieProps(i)}
            style={drag?.die === i ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : undefined}><Cube value={dice[i]} /></span>
        ))}
        {live && (
          <div className="slots">
            <div className={`slot${drag?.over === 'move' ? ' over' : ''}`} data-slot="move"><Icon name="move" />Pohyb</div>
            <div className={`slot${drag?.over === 'energy' ? ' over' : ''}`} data-slot="energy"><Icon name="bolt" />Energie</div>
          </div>
        )}
      </div>
      {live && (
        <>
          <p className="hint">{extra && !p.stalled ? `K pohybu se ti přičítá ${extra > 0 ? '+' : '−'}${Math.abs(extra)}. Vyber, o kolik půjdeš:` : 'Vyber, o kolik půjdeš. Druhá kostka tě nabije:'}</p>
          {!p.stalled && s.clocked < RULES.clockMax && <button className={`btn slim${tip(advice, { t: 'overclock' })}`} data-testid="overclock" disabled={p.energy < RULES.clock} onClick={() => game.act({ t: 'overclock' })}>Přetaktovat: +1 pole za {RULES.clock} energie</button>}
          <div className="pair">
            {(dice[0] === dice[1] ? [0] as const : [0, 1] as const).map(m => {
              const o = opt(m);
              return (
                <button key={m} className={`btn choice split${tip(advice, { t: 'assignDice', move: m })}`} data-key={m + 1} data-testid={`assign-${m}`} onPointerEnter={() => show(m)} onPointerLeave={() => show(null)} onFocus={() => show(m)} onBlur={() => show(null)} onClick={() => { show(null); game.act({ t: 'assignDice', move: m }); }}>
                  <b><Icon name="move" />{p.stalled ? 'Stojíš' : fields(o.steps)}</b><span><Icon name="bolt" />+{o.energy} energie</span>{!p.stalled && <em className="lands">{landing(s, dice[m], o.energy)}</em>}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

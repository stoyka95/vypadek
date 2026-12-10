import { useEffect, useRef, useState } from 'react';
import type { Board } from '../board/board';
import { PLAYER_COLORS } from '../board/theme';
import { canHack, energyFromDie, fieldType, hackCost, load, moduleCost, MODULES, RULES, stepsFor } from '../engine/engine';
import { NODES, SHAFTS } from '../engine/map';
import type { Command, GameState, ModuleId } from '../engine/types';
import { game, useGame } from '../game/game';
import { branchChoices, choose } from './App';
import { landing, landingVia, same, useAdvice, type Advice } from './advice';
import { Icon, KIND_ICON } from './Icon';
import { kindOfZone } from '../engine/content';
import { Rail } from './Rail';
import { Hand } from './Score';
import { fieldAt, fields, kindAt, plural, reach, MODULE_SHORT, ROUTE, solo } from './text';

/**
 * Ovládací pult: pruh s cílem, co teď dělat, kostky s volbami a karty.
 * Má stálou výšku a každá část svoje stálé místo, aby tlačítka neujížděla pod rukou.
 */
export function Console({ board, onHeight }: { board: Board | null; onHeight: (h: number) => void }) {
  const g = useGame();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const ro = new ResizeObserver(() => onHeight(ref.current?.offsetHeight ?? 0));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, [onHeight]);
  const s = g.view!;
  const advice = useAdvice(s);
  const phase = g.busy || !g.human ? 'busy' : s.phase;
  return (
    <section className="console panel" ref={ref} data-testid="console" data-phase={phase} data-player={s.current} style={{ ['--pc' as string]: PLAYER_COLORS[s.current] }} aria-label="Ovládací pult">
      <Rail s={s} />
      <div className="console-in">
        <Now s={s} advice={advice} />
        <Play s={s} board={board} advice={advice} />
        <Hand s={s} advice={advice?.command} />
      </div>
    </section>
  );
}

const STEPS = ['Hoď', 'Vyber pohyb', 'Vyber cestu', 'Ukonči tah'];
/** Krok tahu, jeho jméno a jedna věta, co se po hráči chce. */
function todo(s: GameState): { step: number; title: string; text: string } {
  const p = s.players[s.current];
  switch (s.phase) {
    case 'roll': return {
      step: 0, title: 'Hoď kostkami',
      text: p.stalled ? 'Rušení tě drží, jen nabereš energii.' : p.boost ? `Tento tah máš k pohybu ${p.boost > 0 ? '+' : '−'}${Math.abs(p.boost)}.` : 'Jedna kostka tě posune, druhá nabije.',
    };
    case 'assign': {
      const extra = stepsFor(p, 6, s) - 6;
      return { step: 1, title: 'Vyber pohyb', text: p.stalled ? 'Stojíš. Vyber kostku, která tě nabije.' : extra ? `K pohybu se přičítá ${extra > 0 ? '+' : '−'}${Math.abs(extra)}.` : 'Druhá kostka ti přidá energii.' };
    }
    case 'branch': return { step: 2, title: 'Vyber cestu', text: `Stojíš na rozcestí, ${plural(s.steps, 'zbývá ti', 'zbývají ti', 'zbývá ti')} ${fields(s.steps)}.` };
    case 'terminal': return { step: 2, title: 'Odpověz terminálu', text: 'Přečti si záznam a vyber odpověď A, nebo B.' };
    case 'interference': return { step: 2, title: 'Vyřeš rušení', text: 'Zaplať opravu, nebo příští tah zůstaneš stát.' };
    case 'vault': return { step: 2, title: 'Otevřeš trezor?', text: 'Jsou v něm 2 data. Kdo ho otevře dřív, ten je má.' };
    case 'duel': return { step: 2, title: 'Potkáváš soupeře', text: `Na stejném poli stojí ${s.players[s.duel!].name}. Chceš duel kostek?` };
    default: {
      const type = fieldType(s, p.node);
      if (type === 'core') return { step: 3, title: 'Ukonči tah', text: 'Jsi v Jádru, data jsou nahraná. Příští tah začínáš zase na startu.' };
      if (type === 'dock') return { step: 3, title: p.energy < Math.min(moduleCost(s), RULES.cardCost) ? 'Ukonči tah' : 'Nakup, nebo ukonči tah', text: p.energy < moduleCost(s) ? `Servisní dok. Na vylepšení ti chybí ${moduleCost(s) - p.energy} energie.` : `Servisní dok. Vylepšení stojí ${moduleCost(s)} energie a platí do konce hry.` };
      return { step: 3, title: 'Ukonči tah', text: `Stojíš na poli ${fieldAt(s, p.node).name}.` };
    }
  }
}
/** Kdo je na tahu, v jakém kroku a co má teď udělat. */
function Now({ s, advice }: { s: GameState; advice: Advice | null }) {
  const g = useGame(), p = s.players[s.current], human = p.control === 'human';
  const t = todo(s);
  const until = (() => { for (let i = 1; i <= s.players.length; i++) if (s.players[(s.current + i) % s.players.length].control === 'human') return i; return 0; })();
  return (
    <div className="todo">
      <p className="who"><i className="pip" /><b>{p.name}</b><span>{human ? 'na tahu' : 'bot'}</span></p>
      {human && <ol className="steps" aria-label={`Krok ${t.step + 1} ze 4`}>
        {STEPS.map((x, i) => <li key={x} className={i < t.step ? 'past' : i === t.step ? 'now' : ''} title={`${i + 1}. ${x}`}>{i + 1}</li>)}
      </ol>}
      <div className="task" aria-live="polite">
        <h2>{human ? t.title : `Hraje ${p.name}`}</h2>
        {human ? <p className="hint">{t.text}</p> : <p className="hint">{!until ? 'Sleduj plán.' : until === 1 ? (solo(s) ? 'Hned potom hraješ ty.' : 'Hned potom hraje člověk.') : `Na řadu ${solo(s) ? 'přijdeš' : 'přijde člověk'} za ${until} tahy.`}</p>}
        {advice && g.canAct && <p className="advice" data-testid="advice"><b>Rádce</b> {advice.text}</p>}
      </div>
    </div>
  );
}

const tip = (a: Advice | null, c: Command) => (same(a?.command, c) ? ' advised' : '');

/** Kostky, které drží na místě celý tah, a vedle nich volby pro právě probíhající krok. */
function Play({ s, board, advice }: { s: GameState; board: Board | null; advice: Advice | null }) {
  const g = useGame();
  const p = s.players[s.current], human = p.control === 'human', dice = g.rolling ?? s.dice;
  const live = g.canAct && s.phase === 'assign' && !!dice;
  const [drag, setDrag] = useState<{ die: 0 | 1; x: number; y: number; x0: number; y0: number; over: string | null } | null>(null);
  const show = (m: 0 | 1 | null) => {
    if (board) board.preview = m === null || !live ? null : { ...reach(s, dice[m], energyFromDie(dice[1 - m])), color: PLAYER_COLORS[s.current] };
  };
  // Náhled cesty na plánu zmizí, jakmile volba pohybu skončí.
  useEffect(() => { if (!live && board) board.preview = null; }, [board, live]);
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
  const used = dice && s.moveDie !== null && s.phase !== 'roll' && s.phase !== 'assign';
  const rollLabel = (i: 0 | 1) => (!dice ? '' : used ? (s.moveDie === i ? 'pohyb' : 'energie') : '');
  return (
    <div className="play">
      <div className={`dice${live ? ' live' : ''}`} data-testid="dice">
        {([0, 1] as const).map(i => (
          <div key={i} className="die-place">
            <span className={`die${drag?.die === i ? ' dragging' : ''}`} data-testid={`die-${i}`} data-value={dice?.[i]} {...dieProps(i)} title={live ? 'Kostku jde i přetáhnout' : undefined}
              style={drag?.die === i ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : undefined}>
              {dice ? <Cube key={g.rolls} value={dice[i]} tumble={g.tumbling} speed={g.settings.speed} /> : <span className="cube-empty" aria-hidden="true" />}
            </span>
            <small>{rollLabel(i)}</small>
          </div>
        ))}
      </div>
      <div className={`acts${human && !g.canAct ? ' wait' : ''}`} aria-busy={human && g.busy}>
        {human ? <Actions s={s} advice={advice} dice={dice} show={show} /> : <BotTurn s={s} />}
        {live && <div className={`slots${drag ? ' on' : ''}`}>
          <div className={`slot${drag?.over === 'move' ? ' over' : ''}`} data-slot="move"><Icon name="move" />Sem na pohyb</div>
          <div className={`slot${drag?.over === 'energy' ? ' over' : ''}`} data-slot="energy"><Icon name="bolt" />Sem na energii</div>
        </div>}
      </div>
    </div>
  );
}

/** Co bot právě dělá, a možnost nečekat. */
function BotTurn({ s }: { s: GameState }) {
  const g = useGame();
  const lines = g.shownLog.filter(l => l.turn && l.turn.round === s.round && l.turn.player === s.current).slice(-3);
  return (
    <>
      <div className="story">{lines.length ? lines.map(l => <p key={l.id}>{l.text}</p>) : <p>Přemýšlí, kam jít.</p>}</div>
      <button className="btn slim" data-testid="skip-turns" disabled={g.skipping || g.paused} onClick={() => g.skip()}><Icon name="skip" />{s.players.some(p => p.control === 'human') ? 'Přeskočit na můj tah' : 'Přeskočit'}</button>
    </>
  );
}

function Actions({ s, advice, dice, show }: { s: GameState; advice: Advice | null; dice: readonly [number, number] | null; show: (m: 0 | 1 | null) => void }) {
  const p = s.players[s.current];
  switch (s.phase) {
    case 'roll': return <button className="btn primary big" data-primary data-testid="roll" onClick={() => game.act({ t: 'rollDice' })}>Hodit kostkami<kbd>mezerník</kbd></button>;
    case 'assign': {
      const clocked = s.clocked >= RULES.clockMax, short = RULES.clock - p.energy;
      return (
        <>
          <div className="opts">
            {(dice![0] === dice![1] ? [0] as const : [0, 1] as const).map(m => {
              const steps = stepsFor(p, dice![m], s), energy = energyFromDie(dice![1 - m]);
              return (
                <button key={m} className={`btn choice split${tip(advice, { t: 'assignDice', move: m })}`} data-key={m + 1} data-testid={`assign-${m}`} onPointerEnter={() => show(m)} onPointerLeave={() => show(null)} onFocus={() => show(m)} onBlur={() => show(null)} onClick={() => { show(null); game.act({ t: 'assignDice', move: m }); }}>
                  <b><Icon name="move" />{p.stalled ? 'Stojíš' : `Jdi ${fields(steps)}`}</b>
                  {!p.stalled && <span className="lands">Skončíš: {landing(s, dice![m], energy)}</span>}
                  <span className="gain"><Icon name="bolt" />+{energy} energie</span>
                </button>
              );
            })}
            {!p.stalled && <button className={`btn choice extra${tip(advice, { t: 'overclock' })}`} data-testid="overclock" disabled={clocked || short > 0} onClick={() => game.act({ t: 'overclock' })}>
              <b>{clocked ? 'Přetaktováno' : s.clocked ? 'Přetaktovat znovu' : 'Přetaktovat'}</b>
              <span>{clocked ? `Jdeš o ${s.clocked} pole dál` : `+1 pole za ${RULES.clock} energie`}</span>
              {!clocked && short > 0 && <span className="no">Chybí {short}</span>}
            </button>}
          </div>
        </>
      );
    }
    case 'branch': return (
      <div className="opts">
        {branchChoices(s).map((c, i) => {
          const r = ROUTE[NODES[c.node].route!], x = c.shaft;
          const hint = tip(advice, c.hack ? { t: 'hackShaft', shaft: c.shaft! } : { t: 'chooseBranch', to: c.node });
          return (
            <button key={c.node} className={`btn choice${hint}`} data-key={i + 1} data-testid={`branch-${NODES[c.node].route}`} disabled={!!c.disabled} onClick={() => choose(c)}>
              <b><Icon name={x && s.owners[x] !== undefined ? 'open' : NODES[c.node].route === 'archive' ? KIND_ICON[kindOfZone(NODES[c.node].zone)] : r.icon} />{x ? SHAFTS[x].name : r.name}</b>
              <span className={x ? undefined : 'gives'}>{x ? (c.hack ? `Zkratka za ${hackCost(s, x)} energie` : s.owners[x] === p.id ? 'Tvoje zkratka, zdarma' : `Zkratka, mýtné ${RULES.toll} energie`) : r.gives}</span>
              {c.disabled ? <span className="no">{c.disabled}</span> : <span className="lands">Skončíš: {landingVia(s, c.node, c.hack ? hackCost(s, x!) : x && s.owners[x] !== p.id ? RULES.toll : 0)}</span>}
            </button>
          );
        })}
      </div>
    );
    case 'interference': return (
      <div className="opts">
        <button className={`btn choice${tip(advice, { t: 'resolveInterference', pay: true })}`} data-key="1" data-testid="pay" onClick={() => game.act({ t: 'resolveInterference', pay: true })}><b><Icon name="bolt" />Zaplatit {RULES.noise} energie</b><span className="lands">Dostaneš {RULES.repair} bodů za opravu</span></button>
        <button className={`btn choice${tip(advice, { t: 'resolveInterference', pay: false })}`} data-key="2" data-testid="stay" onClick={() => game.act({ t: 'resolveInterference', pay: false })}><b><Icon name="pause" />Neplatit</b><span>Příští tah zůstaneš stát</span></button>
      </div>
    );
    case 'vault': return (
      <div className="opts">
        <button className={`btn choice${tip(advice, { t: 'vault', open: true })}`} data-key="1" data-testid="vault-open" onClick={() => game.act({ t: 'vault', open: true })}><b><Icon name="vault" />Otevřít za {RULES.vault} energie</b><span className="lands">Vezmeš 2 data ({kindAt(p.node).plural})</span><span>Zbude ti {p.energy - RULES.vault} energie</span></button>
        <button className={`btn choice${tip(advice, { t: 'vault', open: false })}`} data-key="2" data-testid="vault-leave" onClick={() => game.act({ t: 'vault', open: false })}><b><Icon name="move" />Nechat zavřený</b><span>Může ho otevřít někdo jiný</span></button>
      </div>
    );
    case 'duel': { const q = s.players[s.duel!]; return (
      <div className="opts">
        <button className={`btn choice${tip(advice, { t: 'duel', go: true })}`} data-key="1" data-testid="duel-go" onClick={() => game.act({ t: 'duel', go: true })}><b><Icon name="swords" />Vyzvat na duel</b><span>Vyšší hod vyhrává, při remíze {q.modules.includes('shield') && !p.modules.includes('shield') ? 'soupeř' : 'ty'}</span><span className="lands">Výhra: {RULES.duel} bodů a {load(q) ? 'jeho data' : 'až 2 energie'}. Prohra: až 2 energie pryč</span></button>
        <button className={`btn choice${tip(advice, { t: 'duel', go: false })}`} data-key="2" data-testid="duel-no" onClick={() => game.act({ t: 'duel', go: false })}><b><Icon name="move" />Nechat být</b><span>Nic se nestane</span></button>
      </div>
    ); }
    case 'terminal': return <p className="story">Záznam je otevřený uprostřed obrazovky.</p>;
    case 'action': {
      const dock = fieldType(s, p.node) === 'dock', hack = canHack(s);
      const buy = dock && p.energy >= moduleCost(s) ? (Object.keys(MODULES) as ModuleId[]).filter(m => !p.modules.includes(m)) : [];
      const card = dock && p.energy >= RULES.cardCost && p.cards.length < RULES.hand;
      return (
        <>
          {(buy.length > 0 || card || hack) && <div className="opts shop">
            {buy.map((m, i) => (
              <button key={m} className={`btn choice${tip(advice, { t: 'buyModule', module: m })}`} data-key={i + 1} data-testid={`module-${m}`} title={`${MODULES[m].name}: ${MODULES[m].desc}. Stojí ${moduleCost(s)} energie.`} onClick={() => game.act({ t: 'buyModule', module: m })}><b>{MODULES[m].name}<em><Icon name="bolt" />{moduleCost(s)}</em></b><span>{MODULE_SHORT[m]}</span></button>
            ))}
            {card && <button className={`btn choice${tip(advice, { t: 'buyCard' })}`} data-testid="buy-card" onClick={() => game.act({ t: 'buyCard' })}><b>Karta<em><Icon name="bolt" />{RULES.cardCost}</em></b><span>náhodná</span></button>}
            {hack && <button className={`btn choice${tip(advice, { t: 'hackShaft', shaft: hack })}`} data-key="1" data-testid="hack" onClick={() => void game.hackAndEnter(hack)}><b>{SHAFTS[hack].name}<em><Icon name="bolt" />{hackCost(s, hack)}</em></b><span>odemknout</span></button>}
          </div>}
          <button className={`btn primary${buy.length || card || hack ? '' : ' big'}`} data-primary data-testid="end-turn" onClick={() => game.act({ t: 'endTurn' })}>Ukončit tah<kbd>mezerník</kbd></button>
        </>
      );
    }
    default: return null;
  }
}

const FACE: Record<number, string> = { 1: 'rotateY(0deg)', 2: 'rotateY(-90deg)', 3: 'rotateY(180deg)', 4: 'rotateY(90deg)', 5: 'rotateX(-90deg)', 6: 'rotateX(90deg)' };
/** Kostka. Kutálí se jen s `tumble`, jinak leží; klíčem je pořadí hodu, takže každý hod je jedno zakutálení. */
export function Cube({ value, tumble, speed }: { value: number; tumble: boolean; speed: number }) {
  return (
    <span className="cube-scene" aria-hidden="true">
      <span className={tumble ? 'cube-tumble' : 'cube-rest'} style={tumble ? { animationDuration: `${0.86 / speed}s` } : undefined}><span className="cube" style={{ transform: `rotateX(-16deg) rotateY(20deg) ${FACE[value]}` }}>
        {[1, 2, 3, 4, 5, 6].map(n => <span key={n} className={`face f${n}${n === value ? ' on' : ''}`}>{n}</span>)}
      </span></span>
    </span>
  );
}

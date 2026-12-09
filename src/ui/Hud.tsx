import { useEffect, useRef, useState } from 'react';
import { PLAYER_COLORS } from '../board/iso';
import { KINDS } from '../engine/content';
import { load, MODULES, terminalAt } from '../engine/engine';
import { SHAFTS } from '../engine/map';
import { describeEffect, TERMINALS } from '../engine/terminals';
import type { GameState } from '../engine/types';
import { sfx } from '../game/audio';
import { game, useGame, type LogLine } from '../game/game';
import { Hull, Icon } from './Icon';
import { pts } from './Score';
import { plural, solo } from './text';

const color = (i: number) => ({ ['--pc' as string]: PLAYER_COLORS[i] });

/** Pořadí podle bodů; se stejným počtem bodů je místo společné. */
const place = (s: GameState, i: number) => 1 + s.players.filter(q => q.score > s.players[i].score).length;

export function Operators({ s }: { s: GameState }) {
  const started = s.players.some(p => p.score > 0), you = solo(s);
  return (
    <ol className={`operators n${s.players.length}`} aria-label="Hráči">
      {s.players.map((p, i) => {
        const now = s.current === i && s.phase !== 'over', n = load(p);
        const shafts = Object.entries(s.owners).filter(([, o]) => o === i).map(([x]) => x);
        const tags: { t: string; d: string; bad: boolean; icon?: string }[] = [
          ...(p.stalled ? [{ t: 'stojí', bad: true, d: 'Rušení nebo terminál: v dalším tahu se nepohne.' }] : []),
          ...(p.boost ? [{ t: `pohyb ${p.boost > 0 ? '+' : '−'}${Math.abs(p.boost)}`, bad: p.boost < 0, d: 'Přičte se k příštímu hodu.' }] : []),
          ...(p.combo >= 2 ? [{ t: `série ${p.combo}×`, bad: false, d: 'Tahy po sobě zakončené na různých užitečných polích. Každý další dává body navíc.' }] : []),
          ...(p.modules.length ? [{ t: p.modules.length > 1 ? `${p.modules.length}` : MODULES[p.modules[0]].name, icon: 'cog' as const, bad: false, d: `Vylepšení: ${p.modules.map(m => `${MODULES[m].name} (${MODULES[m].desc})`).join(', ')}` }] : []),
          ...(shafts.length ? [{ t: shafts.map(x => SHAFTS[x].name.replace('Šachta ', '')).join(' '), icon: 'open' as const, bad: false, d: `Odemčené šachty: ${shafts.map(x => SHAFTS[x].name).join(', ')}. Ostatní za průchod platí mýtné.` }] : []),
        ];
        return (
          <li key={i} className={`operator${now ? ' active' : ''}`} style={color(i)} data-testid={`operator-${i}`} aria-current={now || undefined}>
            <Hull i={i} />
            <span className="name">{p.name}{you && p.control === 'human' && <em>ty</em>}</span>
            <b className="score"><span data-testid={`score-${i}`}>{pts(p.score)}</span><small>{plural(p.score, 'bod', 'body', 'bodů')}</small></b>
            <span className="stats">
              <span className="stat energy" title="Energie: platí se jí za zkratky, vylepšení a pole navíc"><Icon name="bolt" /><b data-testid={`energy-${i}`}>{p.energy}</b><small>energie</small></span>
              <span className="stat data" title={`Veze: ${n ? KINDS.map((k, x) => (p.cargo[x] ? `${k.name.toLowerCase()} ${p.cargo[x]}×` : '')).filter(Boolean).join(', ') : 'nic'}`}>
                {n ? KINDS.map((k, x) => p.cargo[x] > 0 && <i key={k.name} style={{ ['--k' as string]: k.color }}><Icon name="gem" /><b>{p.cargo[x]}</b></i>) : <i className="none"><Icon name="gem" /><b>0</b></i>}<small>data</small>
              </span>
              {p.cards.length > 0 && <span className="stat cards" title="Karty v ruce"><Icon name="cards" /><b>{p.cards.length}</b><small>{plural(p.cards.length, 'karta', 'karty', 'karet')}</small></span>}
            </span>
            <span className="meta">{tags.map(t => <em key={t.d} className={t.bad ? 'bad' : ''} title={t.d} aria-label={t.icon ? t.d : undefined}>{t.icon && <Icon name={t.icon} />}{t.t}</em>)}{started && <span className="rank" title={`${place(s, i)}. místo`}>{place(s, i)}.{tags.length < 3 && ' místo'}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Záznam po tazích: nadpis je hráč, pod ním co v tom tahu udělal. */
/** Záznam. Na plánu (`live`) roste odspodu po celých tazích a starší zmizí, ve vysouvacím panelu jde posouvat. */
export function LogPanel({ live = false }: { live?: boolean }) {
  const g = useGame();
  const box = useRef<HTMLDivElement>(null);
  const lines = g.shownLog;
  const last = lines.at(-1)?.id;
  useEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [last]);
  const groups: { key: string; player: number | null; round: number; lines: LogLine[] }[] = [];
  for (const l of lines) {
    const key = l.turn ? `${l.turn.round}-${l.turn.player}` : `x${l.player}`, end = groups.at(-1);
    if (end?.key === key) end.lines.push(l);
    else groups.push({ key, player: l.turn ? l.turn.player : l.player, round: l.turn?.round ?? 0, lines: [l] });
  }
  const names = g.view!.players.map(p => p.name);
  /** Jméno hráče stojí v nadpisu skupiny, v řádku by se jen opakovalo. */
  const short = (l: LogLine, head: number | null) => {
    const n = head === null ? '' : names[head];
    if (!n || l.player !== head || !l.text.startsWith(n)) return l.text;
    const rest = l.text.slice(n.length).replace(/^:?\s+/, '');
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  };
  const shown = groups.slice(-8);
  if (live) shown.reverse();
  return (
    <aside className={`log${live ? ' live' : ''}`} aria-label="Záznam hry"><div className="log-box">
      <h2>Co se stalo</h2>
      <div className="log-in" ref={box} tabIndex={0}>
        {shown.map((x, i) => (
          <section key={live ? x.lines[0].id : `${x.key}-${i}`} style={x.player !== null ? color(x.player) : undefined}>
            {x.player !== null && <h3>{names[x.player]}{x.round > 0 && <small>kolo {x.round}</small>}</h3>}
            {x.lines.map(l => <p key={l.id} className={l.tone ?? ''}>{short(l, x.player)}</p>)}
          </section>
        ))}
      </div></div>
    </aside>
  );
}

/** Krátké ohlášení, že je na tahu člověk. Boty ohlašuje pult, přes plán by se jen pletli. */
export function Banner() {
  const g = useGame(), s = g.view!;
  if (!g.banner || g.skipping) return null;
  const p = s.players[g.banner.player];
  if (p.control !== 'human') return null;
  return <div className="banner" key={g.banner.id} style={{ ...color(g.banner.player), visibility: g.paused ? 'hidden' : undefined }} role="status">{solo(s) ? 'Jsi na tahu' : `Na tahu: ${p.name}`}</div>;
}

export function TerminalDialog() {
  const g = useGame(), s = g.view!;
  // Při pauze okno zůstává (pauza leží nad ním), jinak by se text psal po návratu znovu.
  if (!g.human || g.busy || s.phase !== 'terminal') return null;
  const p = s.players[s.current], key = `${p.id}-${p.node}-${s.round}`;
  return <TerminalBody key={key} seen={key} id={terminalAt(p)} energy={p.energy} reduced={g.settings.reduced} speed={g.settings.speed} />;
}
/** Záznamy, které se už jednou vypsaly; po Zpět se ukážou rovnou celé. */
const typedOnce = new Set<string>();
function TerminalBody({ id, seen, energy, reduced, speed }: { id: string; seen: string; energy: number; reduced: boolean; speed: number }) {
  const t = TERMINALS[id];
  const [n, setN] = useState(reduced || typedOnce.has(seen) ? t.text.length : 0);
  const done = n >= t.text.length;
  useEffect(() => {
    if (done) { typedOnce.add(seen); return; }
    const h = setTimeout(() => { setN(x => Math.min(t.text.length, x + speed)); if (n % 3 === 0) sfx.key(); }, 22);
    return () => clearTimeout(h);
  }, [n, done, speed, seen, t.text.length]);
  return (
    <div className="veil" onClick={() => setN(t.text.length)}>
      <div className="terminal panel" role="dialog" aria-modal="true" aria-labelledby="term-title" data-testid="terminal">
        <h2 id="term-title"><Icon name="screen" />Terminál<small>{t.title}</small></h2>
        <p className="term-text"><span className="ghost">{t.text}</span><span className="typed" aria-hidden="true">{t.text.slice(0, n)}{!done && <i className="caret" />}</span></p>
        <p className="hint">Vyber odpověď. Co přinese, je napsané pod ní:</p>
        <div className="opts">
          {(['A', 'B'] as const).map((o, i) => {
            const x = t[o], poor = energy + (x.effect.energy ?? 0) < 0;
            return (
              <button key={o} className="btn choice cmd" data-key={i + 1} data-testid={`option-${o}`} disabled={poor} onClick={e => { e.stopPropagation(); game.act({ t: 'resolveTerminal', option: o }); }}>
                <b><i>{o}</i>{x.label}</b><span className="lands">{describeEffect(x.effect)}</span>{poor && <span className="no">Nemáš dost energie</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function PauseVeil({ onQuit }: { onQuit: () => void }) {
  return (
    <div className="veil">
      <div className="panel pause" role="dialog" aria-modal="true" aria-label="Pauza" data-testid="paused">
        <h2 className="stencil">Pauza</h2>
        <p className="hint">Stanice čeká. Hra je uložená v tomto prohlížeči.</p>
        <div className="stack">
          <button className="btn primary" data-primary autoFocus onClick={() => game.togglePause()}>Pokračovat ve hře</button>
          <button className="btn" data-testid="quit" onClick={onQuit}>Odejít do menu</button>
        </div>
      </div>
    </div>
  );
}

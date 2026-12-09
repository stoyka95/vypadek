import { useEffect, useRef, useState } from 'react';
import { PLAYER_COLORS } from '../board/iso';
import { MODULES, ranking, terminalAt } from '../engine/engine';
import { SHAFTS } from '../engine/map';
import { describeEffect, TERMINALS } from '../engine/terminals';
import type { GameState } from '../engine/types';
import { sfx } from '../game/audio';
import { game, useGame } from '../game/game';
import { Icon } from './Icon';
import { Cargo, pts } from './Score';

const color = (i: number) => ({ ['--pc' as string]: PLAYER_COLORS[i] });

export function Operators({ s }: { s: GameState }) {
  const place = ranking(s).map(p => p.id);
  return (
    <ol className="operators" aria-label="Operátoři">
      {s.players.map((p, i) => {
        return (
          <li key={i} className={`operator${s.current === i && s.phase !== 'over' ? ' active' : ''}`} style={color(i)} data-testid={`operator-${i}`}>
            <Hull i={i} />
            <span className="name"><small>{place.indexOf(i) + 1}.</small> {p.name}</span>
            <b className="score" data-testid={`score-${i}`}>{pts(p.score)}</b>
            <span className="stat" title="Energie"><Icon name="bolt" /><b data-testid={`energy-${i}`}>{p.energy}</b></span>
            <Cargo cargo={p.cargo} />
            {p.cards.length > 0 && <span className="stat cards" title="Karty v ruce"><Icon name="cards" />{p.cards.length}</span>}
            {p.combo >= 2 && <span className="streak" title="Série tahů na různých užitečných polích">{p.combo}×</span>}
            <span className="meta">
              {p.modules.map(m => <em key={m} title={MODULES[m].desc}>{MODULES[m].name}</em>)}
              {p.stalled && <em className="bad">stojí</em>}
              {p.boost !== 0 && <em className={p.boost < 0 ? 'bad' : ''}>pohyb {p.boost > 0 ? '+' : '−'}{Math.abs(p.boost)}</em>}
              {Object.entries(s.owners).filter(([, o]) => o === i).map(([x]) => <em key={x}>{SHAFTS[x].name}</em>)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
/** Tvar trupu dronu, aby hráče nerozlišovala jen barva. */
function Hull({ i }: { i: number }) {
  const n = [4, 3, 6, 24][i];
  const pts = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return `${12 + Math.cos(a) * 10},${12 + Math.sin(a) * 10}`; }).join(' ');
  return <svg className="hull" viewBox="0 0 24 24" aria-hidden="true"><polygon points={pts} /><circle cx="12" cy="12" r="3" /></svg>;
}

export function LogPanel() {
  const g = useGame();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [g.log.length]);
  return (
    <aside className="log" aria-label="Záznam hry">
      {g.log.slice(-14).map(l => <p key={l.id} className={l.tone ?? ''} style={l.player !== null ? color(l.player) : undefined}>{l.text}</p>)}
      <div ref={end} />
    </aside>
  );
}

export function Banner() {
  const g = useGame(), s = g.view!;
  if (!g.banner || g.skipping || g.paused) return null;
  const p = s.players[g.banner.player];
  return <div className="banner" key={g.banner.id} style={color(g.banner.player)} role="status">{p.control === 'human' ? `Na tahu: ${p.name}` : `Hraje ${p.name}`}</div>;
}

export function TerminalDialog() {
  const g = useGame(), s = g.view!;
  if (!g.canAct || s.phase !== 'terminal') return null;
  const p = s.players[s.current];
  return <TerminalBody key={p.node + s.round} id={terminalAt(p)} energy={p.energy} reduced={g.settings.reduced} speed={g.settings.speed} />;
}
function TerminalBody({ id, energy, reduced, speed }: { id: string; energy: number; reduced: boolean; speed: number }) {
  const t = TERMINALS[id];
  const [n, setN] = useState(reduced ? t.text.length : 0);
  const done = n >= t.text.length;
  useEffect(() => {
    if (done) return;
    const h = setTimeout(() => { setN(x => Math.min(t.text.length, x + speed)); if (n % 3 === 0) sfx.key(); }, 22);
    return () => clearTimeout(h);
  }, [n, done, speed, t.text.length]);
  return (
    <div className="veil" onClick={() => setN(t.text.length)}>
      <div className="terminal panel" role="dialog" aria-modal="true" aria-labelledby="term-title" data-testid="terminal">
        <h2 id="term-title">{t.title}</h2>
        <p className="term-text"><span className="ghost">{t.text}</span><span className="typed" aria-hidden="true">{t.text.slice(0, n)}<i className="caret" /></span></p>
        <div className={`stack${done ? '' : ' waiting'}`}>
          {(['A', 'B'] as const).map((o, i) => {
            const x = t[o], poor = energy + (x.effect.energy ?? 0) < 0;
            return (
              <button key={o} className="btn choice cmd" data-key={i + 1} data-testid={`option-${o}`} disabled={poor} onClick={e => { e.stopPropagation(); game.act({ t: 'resolveTerminal', option: o }); }}>
                <b>{o}&gt; {x.label}</b><span>{poor ? `Chybí energie (${describeEffect(x.effect)})` : describeEffect(x.effect)}</span>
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

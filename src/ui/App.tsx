import { narrow } from '../board/narrow';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Board } from '../board/board';
import { PLAYER_COLORS } from '../board/theme';
import { TYPE_COLOR } from '../board/theme';
import { branches, fieldType, hackCost, load, RULES } from '../engine/engine';
import { NODES, SHAFT_AT, SHAFTS } from '../engine/map';
import type { GameState } from '../engine/types';
import { game, useGame } from '../game/game';
import { Console } from './Console';
import { Icon, IconButton, KIND_ICON } from './Icon';
import { KINDS } from '../engine/content';
import { Legend } from './Legend';
import { LogPanel, Operators, PauseVeil, TerminalDialog } from './Hud';
import { GuideDialog } from './Guide';
import { RulesDialog, SettingsDialog } from './Dialogs';
import { Ceremony, EndScreen, Goals, ShiftBar } from './Score';
import { Coach } from './Coach';
import { CaseCard, Dossier, FindCard } from './Finds';
import { Setup } from './Setup';
import { fieldAt, focus, kindAt } from './text';

export interface Choice { node: string; label: string; shaft?: string; hack?: boolean; disabled?: string }
/** Větve nabízené na rozcestí, i s důvodem, proč některá nejde. */
export function branchChoices(s: GameState): Choice[] {
  const p = s.players[s.current], open = branches(s);
  return NODES[p.node].next.map(node => {
    const n = NODES[node];
    if (n.route !== 'shaft') return { node, label: n.route === 'main' ? 'Chodba' : 'Archiv: data' };
    const x = SHAFTS[n.shaft!], owner = s.owners[x.id];
    if (owner === undefined) return { node, shaft: x.id, hack: true, label: `Šachta (${hackCost(s, x.id)} energie)`, disabled: p.energy < hackCost(s, x.id) ? `Chybí ${hackCost(s, x.id) - p.energy} energie` : undefined };
    if (owner === p.id) return { node, shaft: x.id, label: 'Šachta (zdarma)' };
    return { node, shaft: x.id, label: `Šachta (mýtné ${RULES.toll})`, disabled: open.includes(node) ? undefined : 'Nemáš na mýtné' };
  });
}
export function choose(c: Choice) {
  if (c.disabled) return;
  if (c.hack) void game.hackAndEnter(c.shaft!); else game.act({ t: 'chooseBranch', to: c.node });
}

export function App() {
  const g = useGame();
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [tip, setTip] = useState<{ node: string; x: number; y: number } | null>(null);
  const [dialog, setDialog] = useState<'rules' | 'settings' | 'guide' | 'dossier' | null>(null);
  /** Vysouvací panel: vysvětlivky, nebo na malé obrazovce úkoly a záznam. */
  const [sheet, setSheet] = useState<'legend' | 'goals' | null>(null);
  const pausedByDialog = useRef(false);
  const [size, setSize] = useState({ w: 1280, h: 800 });
  const [consoleH, setConsoleH] = useState(0);
  const s = g.view;
  const small = narrow(size.w, size.h), side = size.w >= 1280 ? 312 : 252;
  /** Na záznam je u plánu místo jen na větší obrazovce, jinak se otevírá tlačítkem. */
  const roomy = size.w >= 1180 && size.h >= 780;

  useEffect(() => {
    const b = new Board(cv.current!);
    b.onHover = (node, x, y) => setTip(node ? { node, x, y } : null);
    setBoard(b);
    game.attach(b);
    const ro = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; setSize({ w, h }); b.resize(w, h); });
    ro.observe(wrap.current!);
    return () => { ro.disconnect(); game.attach(null); b.destroy(); };
  }, []);

  useEffect(() => {
    if (!board) return;
    board.attract = !s;
    board.setInsets(!s ? { l: 0, r: 0, t: 0, b: 0 } : small ? { l: 0, r: 0, t: 150, b: consoleH } : { l: 20, r: side + 36, t: 76, b: consoleH + 18 });
  }, [board, s, small, side, consoleH]);

  // Cíle na rozcestí jsou vidět i klikatelné přímo na plánu.
  const picking = g.canAct && s?.phase === 'branch';
  const choices = picking ? branchChoices(s) : [];
  useEffect(() => {
    if (!board) return;
    board.targets = choices.filter(c => !c.disabled).map(c => ({ node: c.node, color: c.shaft ? '#4fe0d0' : NODES[c.node].route === 'archive' ? '#a8ecff' : '#6dffb0' }));
    board.onPick = node => { const c = choices.find(x => x.node === node); if (c) choose(c); };
    const els = [...(tags.current?.querySelectorAll<HTMLElement>('[data-node]') ?? [])];
    board.setAnchors(els.map(el => ({ node: el.dataset.node!, el })));
  });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || dialog || !game.view) return;
      const k = e.key.toLowerCase();
      if (k === 'p') game.togglePause();
      else if (k === 'm') game.set({ sound: !game.settings.sound });
      else if (k === 's') game.skip();
      else if (k === 'z') { if (e.shiftKey) game.redo(); else game.undo(); }
      else if (k === 'y') game.redo();
      else if (/^[1-4]$/.test(k)) document.querySelector<HTMLButtonElement>(`[data-key="${k}"]:not(:disabled)`)?.click();
      else if ((k === ' ' || k === 'enter') && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); document.querySelector<HTMLButtonElement>('[data-primary]:not(:disabled)')?.click(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [dialog]);

  useEffect(() => { document.documentElement.classList.toggle('reduced', g.settings.reduced); }, [g.settings.reduced]);
  // Bublina u pole patří ke stavu, ve kterém vznikla; s dalším děním zmizí.
  useEffect(() => { setTip(null); }, [s]);
  // Okno hru pozastaví a po zavření zase pustí, pokud ji nepozastavil už hráč.
  const openDialog = useCallback((d: 'rules' | 'settings' | 'dossier') => {
    if (game.view && game.view.phase !== 'over' && !game.paused) { pausedByDialog.current = true; game.togglePause(); }
    setDialog(d);
  }, []);
  const closeDialog = useCallback(() => {
    setDialog(null);
    if (pausedByDialog.current && game.paused) game.togglePause();
    pausedByDialog.current = false;
  }, []);

  return (
    <div className={`app${s ? ' playing' : ''}`} ref={wrap} style={{ ['--dock' as string]: `${consoleH}px` }}>
      <canvas ref={cv} className="board" data-testid="board" aria-label="Plán stanice" role="img" />
      {!s && <Setup onGuide={() => setDialog('guide')} onRules={() => setDialog('rules')} onSettings={() => setDialog('settings')} onFinds={() => setDialog('dossier')} />}
      {s && (
        <>
          {size.h < 480 && size.w > size.h && <p className="turn-me" role="alert" data-testid="turn-me"><b>Otoč telefon na výšku</b><span>Takhle se plán stanice na obrazovku nevejde.</span></p>}
          <header className="topbar">
            <div className="brand"><span className="brand-name">VÝPADEK</span></div>
            <div className="tools" role="toolbar" aria-label="Ovládání hry">
              <IconButton icon="undo" label="Zpět o krok (Z)" id="undo" disabled={!g.canUndo} onClick={() => g.undo()} />
              <IconButton icon="redo" label="Znovu (Y)" id="redo" disabled={!g.canRedo} onClick={() => g.redo()} />
              <IconButton icon="round" label="Vrátit poslední kolo" id="undo-round" disabled={!g.canUndoRound} onClick={() => g.undoRound()} />
              <span className="sep" />
              <IconButton icon={g.paused ? 'play' : 'pause'} label={g.paused ? 'Pokračovat (P)' : 'Pauza (P)'} id="pause" onClick={() => g.togglePause()} />
              <button className="tool speed" data-testid="speed" title="Rychlost animací a botů" aria-label={`Rychlost ${g.settings.speed}×`} onClick={e => { if (e.detail) e.currentTarget.blur(); g.set({ speed: g.settings.speed === 1 ? 2 : g.settings.speed === 2 ? 4 : 1 }); }}>{g.settings.speed}×</button>
              <IconButton icon="skip" label="Přeskočit animaci (S)" id="skip" disabled={g.paused || (!g.busy && g.human)} onClick={() => g.skip()} />
              <span className="sep" />
              <IconButton icon="fit" label="Celý plán" id="fit" onClick={() => board?.resetView()} />
              <IconButton icon={g.settings.sound ? 'sound' : 'mute'} label="Zvuk (M)" id="sound" onClick={() => g.set({ sound: !g.settings.sound })} />
              <IconButton icon="help" label="Pravidla" id="rules" onClick={() => openDialog('rules')} />
              <IconButton icon="gear" label="Nastavení" id="settings" onClick={() => openDialog('settings')} />
            </div>
          </header>
          <ShiftBar s={s} />
          <div className="side"><Operators s={s} />{!small && <Goals s={s} onOpen={() => openDialog('dossier')} />}</div>
          {roomy && <LogPanel live />}
          <div className="helpers">
            <button className={`helper${sheet === 'legend' ? ' on' : ''}`} data-testid="legend-toggle" aria-expanded={sheet === 'legend'} aria-label="Co je co" title="Co je co" onClick={() => { game.closeBrief(); setSheet(sheet === 'legend' ? null : 'legend'); }}><Icon name="list" /><span>Co je co</span></button>
            <button className="helper" data-testid="dossier-open" aria-label="Spis" title="Spis" onClick={() => openDialog('dossier')}><Icon name="file" /><span>Spis</span></button>
            {!roomy && <button className={`helper${sheet === 'goals' ? ' on' : ''}`} data-testid="goals-toggle" aria-expanded={sheet === 'goals'} onClick={() => setSheet(sheet === 'goals' ? null : 'goals')} aria-label={small ? 'Úkoly a záznam' : 'Co se stalo'} title={small ? 'Úkoly a záznam' : 'Co se stalo'}><Icon name="goal" /><span>Co se stalo</span></button>}
          </div>
          {sheet === 'legend' && <Legend onClose={() => setSheet(null)} />}
          {!roomy && sheet === 'goals' && <div className="drawer panel"><header><IconButton icon="close" label="Zavřít" id="drawer-close" onClick={() => setSheet(null)} /></header>{small && <Goals s={s} onOpen={() => openDialog('dossier')} />}<LogPanel /></div>}
          {!(s.phase === 'over' && !g.busy) && <Console board={board} small={small} onHeight={setConsoleH} />}
          <div ref={tags} className="tags">
            {choices.map(c => (
              <button key={c.node} data-node={c.node} className={`tag${c.disabled ? ' off' : ''}`} disabled={!!c.disabled} data-testid={`tag-${c.node}`} onClick={() => choose(c)}
                style={c.disabled ? undefined : { ['--c' as string]: c.shaft ? (s.owners[c.shaft] !== undefined ? PLAYER_COLORS[s.owners[c.shaft]] : '#4fe0d0') : NODES[c.node].route === 'archive' ? kindAt(c.node).color : '#6dffb0' }}>
                {c.shaft && <Icon name={s.owners[c.shaft] === undefined ? 'lock' : 'open'} />}{c.label}
              </button>
            ))}
          </div>
          {tip && !picking && <Tip tip={tip} s={s} w={size.w} />}
          {!small && <Coach s={s} />}
          <CaseCard s={s} />
          <FindCard />
          <Ceremony />
          <TerminalDialog />
          {g.paused && !dialog && <PauseVeil onQuit={() => g.quit()} />}
          {s.phase === 'over' && !g.busy && <EndScreen s={s} />}
        </>
      )}
      {dialog === 'rules' && <RulesDialog onClose={closeDialog} onGuide={() => setDialog('guide')} />}
      {dialog === 'guide' && <GuideDialog onClose={closeDialog} />}
      {dialog === 'dossier' && <Dossier s={s} onClose={closeDialog} />}
      {dialog === 'settings' && <SettingsDialog onClose={closeDialog} />}
    </div>
  );
}

/** Bublina nad polem: co to je, co z toho je a ve kterém sektoru leží. */
function Tip({ tip, s, w }: { tip: { node: string; x: number; y: number }; s: GameState; w: number }) {
  const f = fieldAt(s, tip.node), x = SHAFT_AT[tip.node], n = NODES[tip.node], kind = kindAt(tip.node);
  const type = fieldType(s, tip.node), below = tip.y < 210;
  const here = s.players.filter(p => p.node === tip.node).map(p => p.name);
  return (
    <div className={`tip${below ? ' below' : ''}`} style={{ left: Math.min(Math.max(tip.x, 150), w - 150), top: tip.y, ['--k' as string]: TYPE_COLOR[type] }}>
      <b><Icon name={type === 'fragment' ? KIND_ICON[KINDS.indexOf(kind)] : f.icon} />{type === 'fragment' ? `Data: ${kind.name.toLowerCase()}` : f.name}</b>
      <span>{type === 'fragment' ? `Vezmeš ${kind.name.toLowerCase()}. V Jádru je za něj ${RULES.data} bodů.` : f.desc}</span>
      {type === 'core' && load(focus(s)) > 0 && <span>Vezeš data: {load(focus(s))}.</span>}
      {s.crates.some(c => c.node === tip.node) && <span className="y">Leží tu zásilka s kartou. {s.players[s.current].control === 'human' && s.players[s.current].cards.length >= RULES.hand ? 'Máš plnou ruku, nejdřív nějakou kartu zahraj.' : 'Stačí projít.'}</span>}
      {x && <span>{s.owners[x.id] === undefined ? `${x.name} je zamčená, odemčení stojí ${hackCost(s, x.id)} energie.` : `${x.name} patří hráči ${s.players[s.owners[x.id]].name}.`}</span>}
      {here.length > 0 && <span>Stojí tu: {here.join(', ')}</span>}
      {type !== 'core' && type !== 'start' && n && <small style={{ ['--k' as string]: kind.color }}>{kind.zone}</small>}
    </div>
  );
}

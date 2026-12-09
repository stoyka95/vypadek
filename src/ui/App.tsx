import { useCallback, useEffect, useRef, useState } from 'react';
import { Board } from '../board/board';
import { PLAYER_COLORS } from '../board/iso';
import { branches, hackCost } from '../engine/engine';
import { NODES, SHAFT_AT, SHAFTS } from '../engine/map';
import type { GameState } from '../engine/types';
import { game, useGame } from '../game/game';
import { Console } from './Console';
import { Icon, IconButton } from './Icon';
import { Banner, LogPanel, Operators, PauseVeil, TerminalDialog } from './Hud';
import { GuideDialog } from './Guide';
import { RulesDialog, SettingsDialog } from './Dialogs';
import { Ceremony, EndScreen, Goals, ShiftBar, Toast } from './Score';
import { Setup } from './Setup';
import { fieldAt } from './text';

export interface Choice { node: string; label: string; shaft?: string; hack?: boolean; disabled?: string }
/** Větve nabízené na rozcestí, i s důvodem, proč některá nejde. */
export function branchChoices(s: GameState): Choice[] {
  const p = s.players[s.current], open = branches(s);
  return NODES[p.node].next.map(node => {
    const n = NODES[node];
    if (n.route !== 'shaft') return { node, label: n.route === 'main' ? 'Hlavní chodba: energie' : 'Archiv: data' };
    const x = SHAFTS[n.shaft!], owner = s.owners[x.id];
    if (owner === undefined) return { node, shaft: x.id, hack: true, label: `${x.name}: hack za ${hackCost(s, x.id)}`, disabled: p.energy < hackCost(s, x.id) ? `Chybí ${hackCost(s, x.id) - p.energy} energie` : undefined };
    if (owner === p.id) return { node, shaft: x.id, label: `${x.name}: průchod zdarma` };
    return { node, shaft: x.id, label: `${x.name}: mýtné 1`, disabled: open.includes(node) ? undefined : 'Nemáš na mýtné' };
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
  const [dialog, setDialog] = useState<'rules' | 'settings' | 'guide' | null>(null);
  const [size, setSize] = useState({ w: 1280, h: 800 });
  const [consoleH, setConsoleH] = useState(0);
  const s = g.view;
  const small = size.w < 820;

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
    board.setInsets(!s ? { l: 0, r: 0, t: 0, b: 0 } : small ? { l: 0, r: 0, t: 150, b: consoleH } : size.w > 1180 ? { l: 84, r: 66, t: 88, b: 0 } : { l: 60, r: 26, t: 96, b: 8 });
  }, [board, s, small, consoleH, size.w]);

  // Cíle na rozcestí jsou vidět i klikatelné přímo na plánu.
  const picking = g.canAct && s?.phase === 'branch';
  const choices = picking ? branchChoices(s) : [];
  useEffect(() => {
    if (!board) return;
    board.targets = choices.filter(c => !c.disabled).map(c => ({ node: c.node, color: c.shaft ? '#4fe0d0' : NODES[c.node].route === 'archive' ? '#a8ecff' : '#6dffb0' }));
    board.onPick = node => { const c = choices.find(x => x.node === node); if (c) choose(c); };
    const els = [...(tags.current?.querySelectorAll<HTMLElement>('[data-node]') ?? [])];
    board.setAnchors(els.map(el => ({ node: el.dataset.node!, el })));
    if (!picking) board.preview = null;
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
  const openDialog = useCallback((d: 'rules' | 'settings') => { if (game.view && !game.paused) game.togglePause(); setDialog(d); }, []);

  return (
    <div className="app" ref={wrap}>
      <canvas ref={cv} className="board" data-testid="board" aria-label="Plán stanice" role="img" />
      <div className="scan" aria-hidden="true" />
      {!s && <Setup onGuide={() => setDialog('guide')} onRules={() => setDialog('rules')} onSettings={() => setDialog('settings')} />}
      {s && (
        <>
          <header className="topbar">
            <div className="brand"><span className="brand-name">VÝPADEK</span><span className="round" data-testid="round">kolo {s.round}</span></div>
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
          <Operators s={s} />
          <ShiftBar s={s} />
          {!small && <Goals s={s} />}
          {!small && <LogPanel />}
          {!(s.phase === 'over' && !g.busy) && <Console board={board} onHeight={setConsoleH} />}
          <div ref={tags} className="tags">
            {choices.map(c => (
              <button key={c.node} data-node={c.node} className={`tag${c.disabled ? ' off' : ''}`} disabled={!!c.disabled} data-testid={`tag-${c.node}`} onClick={() => choose(c)}
                style={c.shaft && s.owners[c.shaft] !== undefined ? { ['--c' as string]: PLAYER_COLORS[s.owners[c.shaft]] } : undefined}>
                {c.shaft && <Icon name={s.owners[c.shaft] === undefined ? 'lock' : 'open'} />}{c.label}
              </button>
            ))}
          </div>
          {tip && !picking && <Tip tip={tip} s={s} w={size.w} />}
          <Banner />
          <Toast />
          <Ceremony />
          <TerminalDialog />
          {g.paused && !dialog && <PauseVeil onQuit={() => g.quit()} />}
          {s.phase === 'over' && !g.busy && <EndScreen s={s} />}
        </>
      )}
      {dialog === 'rules' && <RulesDialog onClose={() => setDialog(null)} onGuide={() => setDialog('guide')} />}
      {dialog === 'guide' && <GuideDialog onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
    </div>
  );
}

function Tip({ tip, s, w }: { tip: { node: string; x: number; y: number }; s: GameState; w: number }) {
  const f = fieldAt(s, tip.node), x = SHAFT_AT[tip.node];
  return (
    <div className="tip" style={{ left: Math.min(Math.max(tip.x, 120), w - 120), top: tip.y }}>
      <b>{f.name}</b><span>{f.desc}</span>
      {s.crates.some(c => c.node === tip.node) && <span>Zásilka s kartou. Stačí projít.</span>}
      {x && <span>{s.owners[x.id] === undefined ? `${x.name} je zamčená, hack stojí ${hackCost(s, x.id)}.` : `${x.name} patří: ${s.players[s.owners[x.id]].name}.`}</span>}
    </div>
  );
}

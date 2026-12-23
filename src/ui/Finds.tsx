import { useState, type CSSProperties, type ReactNode } from 'react';
import { PLAYER_COLORS } from '../board/theme';
import { CONTRACT, KINDS, MISSION, MISSION_POINTS } from '../engine/content';
import { FIND, FINDS, KIND_STORY, type Find } from '../engine/finds';
import { missionStep, RULES } from '../engine/engine';
import { SwapContract } from './Score';
import type { GameState } from '../engine/types';
import { game, useGame } from '../game/game';
import { LOOKS, profile } from '../game/profile';
import { Dialog } from './Dialogs';
import { Icon, KIND_ICON } from './Icon';
import { focus, solo } from './text';

const kindVar = (k: number): CSSProperties => ({ ['--k' as string]: KINDS[k].color });

/** Postava v záběru kamery: hlava a tělo. */
const man = (x: number, y: number, h: number, key?: number, face = true): ReactNode => (
  <g key={key} transform={`translate(${x} ${y}) scale(${h / 40})`}><circle cy="-34" r="6" /><path d="M-9 0v-18q0-8 9-8t9 8v18z" />{face && <path className="cut" d="M-3-35h1.500M1.500-35h1.500" />}</g>
);
const row = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f(i));

/** Co je na kterém záběru. Plátno 240 × 135. */
const PHOTO: Record<string, ReactNode> = {
  o1: <><ellipse cx="120" cy="84" rx="84" ry="30" className="dim" />{row(12, i => { const a = (i / 12) * 6.283; return <ellipse key={i} cx={120 + Math.cos(a) * 68} cy={84 + Math.sin(a) * 22} rx="8" ry="4" />; })}<g className="spin"><path d="M212 62v30M212 78h16v14M212 78h-2" className="ln" /></g></>,
  o2: <><path d="M0 0 90 45v45L0 135M240 0l-90 45v45l90 45M90 45h60v45H90z" className="ln" /><path d="M20 10v115M50 25v85M220 10v115M190 25v85" className="ln faint" />{man(120, 108, 62)}</>,
  o3: <>{row(5, i => <g key={i} transform={`translate(${22 + i * 41} 18)`}><path d="M0 0h34v100H0z" className="ln" /><path d="M9 20q8-8 16 0l5 46H4z" className="dim" /><path d="M8 70v8M17 70v14M26 70v6" className="ln faint drip" /></g>)}</>,
  o4: <><circle cx="120" cy="67" r="58" className="ln thick" /><circle cx="120" cy="67" r="50" className="deep" /><g className="blink"><ellipse cx="96" cy="66" rx="13" ry="8" /><ellipse cx="144" cy="66" rx="13" ry="8" /><circle cx="96" cy="66" r="4" className="cutf" /><circle cx="144" cy="66" r="4" className="cutf" /></g></>,
  o5: <><path d="M0 118h240" className="ln faint" />{row(7, i => man(36 + i * 28, 118 - (i % 2) * 14, 58 + (i % 3) * 6, i))}</>,
  o6: <><path d="M82 12h76v123H82z" className="ln thick" /><path d="M92 22h56v113H92z" className="dim" /><ellipse cx="120" cy="58" rx="13" ry="19" className="ln thick" /><circle cx="140" cy="92" r="3" /><path d="M178 135v-14h20v14M183 121l-4-9 9 4 9-4-4 9" className="ln" /></>,
  o7: <><path d="M0 96q20-8 40 0t40 0 40 0 40 0 40 0 40 0v39H0z" className="deep wave" /><path d="M58 84h124l-20 30H78zM92 84V62h56v22" className="ln thick" /><path d="M104 68h18v12h-18z" className="dim" /><g className="wavehand"><path d="M134 82V68M134 68l-5-6M134 68l0-8M134 68l5-6" className="ln" /></g></>,
  o8: <><circle cx="120" cy="52" r="26" className="dim glow" /><circle cx="120" cy="52" r="26" className="ln" /><path d="M0 122h240" className="ln faint" />{row(8, i => man(22 + i * 28, 122, 44, i, false))}<path d="M30 104q14 10 28 0t28 0 28 0 28 0 28 0 28 0 22 0" className="ln" /></>,
};
/** Obálka hlasitosti nahrávky: jak se zvuk v čase chová. */
const WAVE: Record<string, (t: number) => number> = {
  z1: t => (t < 0.55 ? 0.35 + 0.6 * Math.abs(Math.sin(t * 40)) * (0.4 + t) : 0.03),
  z2: t => (t < 0.72 ? 0.04 : t < 0.86 ? 0.5 * Math.abs(Math.sin(t * 70)) : 0.22 * Math.abs(Math.sin(t * 50))),
  z3: t => 0.25 + 0.45 * Math.abs(Math.sin(t * 9.4)) * (0.6 + 0.4 * Math.sin(t * 31)),
  z4: t => 0.15 + 0.8 * Math.sin(t * Math.PI) ** 2,
  z5: t => Math.abs(Math.sin(t * 61)) * (t % 0.25 < 0.14 ? 0.95 : 0.3),
  z6: t => 0.1 + 0.85 * (1 - t) ** 2 + (t > 0.9 ? 0.7 : 0),
  z7: t => Math.max(0.05, 0.6 * Math.max(Math.sin(t * 25), 0.8 * Math.sin(t * 25 + 2.4))),
  z8: t => 0.12 + 0.35 * Math.abs(Math.sin(t * 17) * Math.sin(t * 43)),
};
/** Co plave v které ampuli. */
const SAMPLE: Record<string, ReactNode> = {
  v1: <><path d="M70 62h100v44H70z" className="dim" /><path d="M110 100v-16l-9-14M113 84l-3-22M119 82v-24M125 84l3-22M131 90l10-12M110 92q10 14 21-2" className="ln thick" /></>,
  v2: <><path d="M86 96l14-46 30-8 24 30-18 34z" className="dim" /><path d="M86 96l14-46 30-8 24 30-18 34zM100 50l18 30 36-8M118 80l18 26" className="ln" /></>,
  v3: <g className="glow"><path d="M104 106l-8-38 12-22 10 24zM118 106l2-58 12-18 12 18-4 58zM144 106l4-30 14 8-6 22z" /></g>,
  v4: <><path d="M46 78l148-22v50H46z" className="dim" /><path d="M46 78l148-22" className="ln thick" /><circle cx="90" cy="90" r="4" className="ln" /><circle cx="130" cy="84" r="6" className="ln" /><circle cx="156" cy="92" r="3" className="ln" /></>,
  v5: <path d="M60 86q-10-8 0-14 4-10 14-4l74-14q4-14 14-8 12 0 8 12 8 10-6 12-10 4-14-4l-72 14q-4 14-18 6z" />,
  v6: <><ellipse cx="120" cy="74" rx="25" ry="33" /><path d="M96 70l10 8 8-12 10 14 8-12 12 8" className="cutl" /><path d="M162 40v22M162 40l12-4v20M159 62a4 4 0 1 1-.1 0M171 56a4 4 0 1 1-.1 0" className="ln" /></>,
  v7: <><path d="M96 96h48M120 96v-8M104 88h32l-4-10h-24z" className="ln faint" /><text x="120" y="62" className="num">4,0 kg</text></>,
  v8: <g className="beat"><path d="M120 104c-34-22-40-38-34-52 6-13 26-14 34 2 8-16 28-15 34-2 6 14 0 30-34 52z" /><path d="M70 74h24l8-16 12 30 10-24 6 10h40" className="cutl" /></g>,
};

/** Obrázek nálezu: záběr kamery, křivka zvuku, nebo ampule se vzorkem. */
export function FindArt({ f }: { f: Find }) {
  const n = FINDS.indexOf(f);
  return (
    <svg className={`art art-${f.kind}`} viewBox="0 0 240 135" style={kindVar(f.kind)} aria-hidden="true">
      <rect width="240" height="135" className="base" />
      {f.kind === 0 && <>{PHOTO[f.id]}<g className="scan">{row(22, i => <path key={i} d={`M0 ${i * 6 + 3}h240`} />)}</g><rect className="sweep" width="240" height="26" /><circle cx="14" cy="13" r="4" className="rec" /><text x="24" y="17">KAM {n + 1}</text><text x="226" y="127" textAnchor="end">03:12:{String(7 + n * 5).padStart(2, '0')}</text></>}
      {f.kind === 1 && <><path d="M0 67h240" className="ln faint" />{row(46, i => { const h = Math.max(2, WAVE[f.id](i / 45) * 54); return <rect key={i} className="vol" x={7 + i * 5} y={67 - h} width="3" height={h * 2} style={{ animationDelay: `${-(i * 0.13)}s` }} />; })}<rect className="head" width="2" height="135" /><text x="12" y="17">ZÁZNAM {n - 7}</text></>}
      {f.kind === 2 && <><path d="M30 22h172q14 0 14 14v66q0 14-14 14H30q-12-47 0-94z" className="ln thick" /><path d="M18 18h12v102H18z" className="cap" />{SAMPLE[f.id]}<path d="M46 32h110" className="shine" /><g className="bub">{row(5, i => <circle key={i} cx={64 + i * 30} cy="104" r={2 + (i % 3)} style={{ animationDelay: `${-i * 0.9}s` }} />)}</g></>}
    </svg>
  );
}

/** Kartička s tím, co člověk právě našel. Nic nezdržuje, sama po chvíli zmizí. */
export function FindCard() {
  const g = useGame(), x = g.found;
  if (!x) return null;
  const f = FIND[x.ids[0]], more = x.ids.length - 1;
  return (
    <button className="find panel" key={x.id} style={kindVar(f.kind)} data-testid="find" title="Zavřít" onClick={() => game.closeFound()}>
      <FindArt f={f} />
      <span className="find-in">
        <small><Icon name={KIND_ICON[f.kind]} />{KINDS[f.kind].name}{x.fresh.includes(f.id) ? ', nový nález' : ''}</small>
        <b>{f.title}</b>
        <span>{f.text}</span>
        {more > 0 && <em>a k tomu: {x.ids.slice(1).map(i => FIND[i].title).join(', ')}</em>}
      </span>
    </button>
  );
}

/** Představení případu na začátku hry. */
export function CaseCard({ s }: { s: GameState }) {
  const g = useGame();
  if (!g.brief) return null;
  const m = MISSION[s.mission.id];
  return (
    <button className="casecard panel" data-testid="case" title="Zavřít" onClick={() => game.closeBrief()}>
      <small>Případ směny {s.shift}</small>
      <b>{m.title}</b>
      <span>{m.story}</span>
      <em><Icon name="goal" />{m.steps[0].text}<strong>+{missionStep(s)?.points}</strong></em>
    </button>
  );
}

type Tab = 'case' | 'finds';
/** Spis: příběh případu a zakázek, a album všeho, co už se našlo. */
export function Dossier({ s, tab: first = 'case', onClose }: { s: GameState | null; tab?: Tab; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(s ? first : 'finds');
  return (
    <Dialog title={s ? 'Spis' : 'Nálezy'} onClose={onClose} id="dossier">
      <div className="dossier">
        {s && <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'case'} onClick={() => setTab('case')}>Případ a zakázky</button>
          <button role="tab" aria-selected={tab === 'finds'} data-testid="tab-finds" onClick={() => setTab('finds')}>Nálezy</button>
        </div>}
        {tab === 'case' && s ? <Case s={s} /> : <Album s={s} />}
      </div>
    </Dialog>
  );
}
function Case({ s }: { s: GameState }) {
  const m = MISSION[s.mission.id], p = focus(s), won = s.mission.winners;
  return (
    <>
      <section className="file">
        <header><h3>{m.title}</h3></header>
        <p>{m.story}</p>
        {m.steps.slice(0, won.length + 1).map((x, i) => i < won.length
          ? <p key={i} className="done" style={{ ['--pc' as string]: PLAYER_COLORS[won[i]] }}><b>{x.text}: {s.players[won[i]].name}</b> {x.after}</p>
          : <p key={i} className="task-line"><Icon name="goal" />{x.text}<span>+{MISSION_POINTS[m.shift][i]}</span></p>)}
        {won.length < 2 && <p className="hint">Další krok se otevře, až někdo splní tenhle.</p>}
      </section>
      <h4>{solo(s) ? 'Tvoje zakázky' : `Zakázky: ${p.name}`}</h4>
      {p.contracts.map(c => {
        const x = CONTRACT[c.id];
        return (
          <section key={c.id} className="file small">
            <header><h3>{x.title}</h3><b>+{x.points}</b></header>
            <p><em>{x.from}:</em> „{x.story}“</p>
            <p className="task-line"><Icon name="goal" />{x.text}<span>{c.have} z {x.need}</span></p>
            <SwapContract s={s} id={c.id} />
          </section>
        );
      })}
    </>
  );
}
/** Vzhled vlastní figurky; další se odemykají počtem nálezů. */
function Looks({ n }: { n: number }) {
  const g = useGame();
  return (
    <section className="looks" aria-label="Vzhled figurky">
      <h4>Vzhled tvojí figurky</h4>
      <div>{LOOKS.map(l => (
        <button key={l.id} disabled={n < l.need} aria-pressed={g.settings.look === l.id} data-testid={`look-${l.id || 'color'}`} onClick={() => game.set({ look: l.id })}>
          <i style={{ background: l.swatch }} /><span>{l.name}</span><small>{n < l.need ? `od ${l.need} nálezů` : g.settings.look === l.id ? 'používáš' : 'vybrat'}</small>
        </button>
      ))}</div>
    </section>
  );
}
function Album({ s }: { s: GameState | null }) {
  const now = s ? focus(s).finds : [], known = new Set([...profile().finds, ...now]);
  const [open, setOpen] = useState<Find | null>(() => (now.length ? FIND[now[now.length - 1]] : null));
  return (
    <>
      <p className="hint">Každá data, která vezmeš, jsou kus příběhu stanice. Zatím máš {known.size} z {FINDS.length}.</p>
      <Looks n={known.size} />
      {open && <div className="file opened" style={kindVar(open.kind)}><FindArt f={open} /><div><small>{KINDS[open.kind].name}</small><h3>{open.title}</h3><p>{open.text}</p></div></div>}
      {KINDS.map((k, kind) => (
        <section key={k.name} className="album" style={kindVar(kind)}>
          <h4>{KIND_STORY[kind].what}</h4>
          <p className="hint">{k.zone}. {KIND_STORY[kind].why}</p>
          <div>{FINDS.filter(f => f.kind === kind).map(f => known.has(f.id)
            ? <button key={f.id} aria-pressed={open === f} className={open === f ? 'on' : ''} onClick={() => setOpen(f)}><FindArt f={f} /><span>{f.title}</span></button>
            : <div key={f.id} className="unknown" title="Ještě nenalezeno"><Icon name={KIND_ICON[f.kind]} /></div>)}</div>
        </section>
      ))}
      <p className="hint">V Jádru dostaneš za každá data {RULES.data} bodů. Obraz, zvuk a vzorek najednou přidají {RULES.set}.</p>
    </>
  );
}

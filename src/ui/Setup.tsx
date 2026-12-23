import { useState } from 'react';
import { PLAYER_COLORS } from '../board/theme';
import { PERKS } from '../engine/engine';
import type { Control, PerkId, PlayerSetup } from '../engine/types';
import { game } from '../game/game';
import { startAudio } from '../game/audio';
import { CONTROL } from './text';
import { FINDS } from '../engine/finds';
import { PERSONA } from '../engine/bots';
import { profile } from '../game/profile';
import { today } from '../game/daily';
import { Icon, IconButton } from './Icon';
import { HallOfFame } from './Score';

export const LENGTHS = { short: { label: 'Rychlá, ~15 min', min: 15 }, normal: { label: 'Standardní, ~40 min', min: 40 }, long: { label: 'Dlouhá, ~60 min', min: 60 } } as const;
export type Length = keyof typeof LENGTHS;
/** Kol ve směně tak, aby hra trvala zhruba zadaný čas. Odhad: člověk 35 s na tah, bot 9 s. */
export function shiftLength(min: number, players: PlayerSetup[]): number {
  const sec = players.reduce((n, p) => n + (p.control === 'human' ? 35 : 9), 0);
  return Math.min(24, Math.max(4, Math.round((min * 60) / sec / 3)));
}

const NAMES = ['Operátor 1', 'Vega', 'Orlov', 'Iris'];
const DEFAULT: PlayerSetup[] = [{ name: NAMES[0], control: 'human', perk: 'courier' }, { name: NAMES[1], control: 'normal', perk: 'guard' }, { name: NAMES[2], control: 'normal', perk: 'fixer' }];

export function Setup({ onGuide, onRules, onSettings, onFinds }: { onFinds: () => void; onGuide: () => void; onRules: () => void; onSettings: () => void }) {
  const [players, setPlayers] = useState(DEFAULT);
  const [overseer, setOverseer] = useState(false);
  const [length, setLength] = useState<Length>('normal');
  const best = profile().daily[today()];
  const [saved] = useState(() => game.saved);
  const upd = (i: number, p: Partial<PlayerSetup>) => setPlayers(players.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const start = () => {
    const q = Number(new URLSearchParams(location.search).get('seed'));
    startAudio();
    game.start({ seed: q || ((Math.random() * 2 ** 31) | 0), overseer, shiftLen: q && new URLSearchParams(location.search).has('kol') ? Number(new URLSearchParams(location.search).get('kol')) : shiftLength(LENGTHS[length].min, players), players: players.map((p, i) => ({ ...p, name: p.name.trim() || NAMES[i] })) });
  };
  return (
    <main className="setup">
      <div className="title">
        <h1 aria-label="Výpadek"><span>VÝ</span><span className="sick">P</span><span>ADEK</span></h1>
        <p>Stanice běží na nouzový proud a její AI tvrdí, že je vše v pořádku. Sbírej data, nahrávej je v Jádru a nasbírej víc bodů než ostatní.</p>
        <HallOfFame />
        <button type="button" className="btn slim finds-open" data-testid="finds-open" onClick={onFinds}><Icon name="photo" />Album nálezů<b>{profile().finds.length} z {FINDS.length}</b></button>
      </div>
      <form className="panel crew" onSubmit={e => { e.preventDefault(); start(); }}>
        {saved && <button type="button" className="btn resume" data-testid="resume" onClick={() => game.resume()}>Pokračovat v rozehrané hře<small>kolo {saved.session.state.round}</small></button>}
        <fieldset>
          <legend>Posádka</legend>
          {players.map((p, i) => (
            <div className="row" key={i} style={{ ['--pc' as string]: PLAYER_COLORS[i] }}>
              <i className="pip" />
              <input aria-label={`Jméno ${i + 1}. operátora`} data-testid={`name-${i}`} value={p.name} maxLength={14} onChange={e => upd(i, { name: e.target.value })} />
              <select aria-label={`Kdo hraje za ${i + 1}. operátora`} data-testid={`control-${i}`} value={p.control} onChange={e => upd(i, { control: e.target.value as Control })}>
                {(Object.keys(CONTROL) as Control[]).map(c => <option key={c} value={c}>{CONTROL[c]}</option>)}
              </select>
              <select className="perk" aria-label={`Schopnost ${i + 1}. operátora`} data-testid={`perk-${i}`} value={p.perk} title={PERKS[p.perk!].desc} onChange={e => upd(i, { perk: e.target.value as PerkId })}>
                {(Object.keys(PERKS) as PerkId[]).map(k => <option key={k} value={k}>{PERKS[k].name}</option>)}
              </select>
              <IconButton icon="close" label={`Odebrat ${i + 1}. operátora`} id={`remove-${i}`} disabled={players.length <= 2} onClick={() => setPlayers(players.filter((_, k) => k !== i))} />
              <small className="perk-desc">{PERKS[p.perk!].desc}{p.control !== 'human' && <em>Povaha: {PERSONA[p.perk!].name}</em>}</small>
            </div>
          ))}
          {players.length < 4 && <button type="button" className="add" data-testid="add" onClick={() => setPlayers([...players, { name: NAMES.find(n => !players.some(p => p.name === n)) ?? NAMES[players.length], control: 'normal', perk: (Object.keys(PERKS) as PerkId[]).find(k => !players.some(p => p.perk === k)) ?? 'scout' }])}>Přidat operátora</button>}
        </fieldset>
        <label className="length"><span>Délka hry<small>3 směny po {shiftLength(LENGTHS[length].min, players)} kolech</small></span><select data-testid="length" value={length} onChange={e => setLength(e.target.value as Length)}>{(Object.keys(LENGTHS) as Length[]).map(k => <option key={k} value={k}>{LENGTHS[k].label}</option>)}</select></label>
        <label className="check"><input type="checkbox" role="switch" data-testid="overseer" checked={overseer} onChange={e => setOverseer(e.target.checked)} /><span>Správce se prochází<small>AI po každém kole zhasíná část hlavní chodby</small></span></label>
        <button className="btn primary" type="submit" data-testid="start">Zapnout nouzové napájení</button>
        <button type="button" className="btn daily" data-testid="daily" onClick={() => { startAudio(); game.startDaily(players[0].name.trim() || NAMES[0]); }}>Denní výzva<small>{best ? `dnes nejlépe ${best} bodů` : 'každý den jiná, asi 15 min'}</small></button>
        <button type="button" className="btn" data-testid="guide" onClick={onGuide}>Návod: jak se hraje</button>
        <div className="pair">
          <button type="button" className="btn" onClick={onRules}>Pravidla</button>
          <button type="button" className="btn" onClick={onSettings}>Nastavení</button>
        </div>
      </form>
    </main>
  );
}

import { useState } from 'react';
import { PLAYER_COLORS } from '../board/iso';
import type { Control, PlayerSetup } from '../engine/types';
import { game } from '../game/game';
import { startAudio } from '../game/audio';
import { CONTROL } from './text';
import { IconButton } from './Icon';

const NAMES = ['Operátor 1', 'Vega', 'Orlov', 'Iris'];
const DEFAULT: PlayerSetup[] = [{ name: NAMES[0], control: 'human' }, { name: NAMES[1], control: 'normal' }, { name: NAMES[2], control: 'normal' }];

export function Setup({ onRules, onSettings }: { onRules: () => void; onSettings: () => void }) {
  const [players, setPlayers] = useState(DEFAULT);
  const [overseer, setOverseer] = useState(false);
  const [saved] = useState(() => game.saved);
  const upd = (i: number, p: Partial<PlayerSetup>) => setPlayers(players.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const start = () => {
    const q = Number(new URLSearchParams(location.search).get('seed'));
    startAudio();
    game.start({ seed: q || ((Math.random() * 2 ** 31) | 0), overseer, players: players.map((p, i) => ({ ...p, name: p.name.trim() || NAMES[i] })) });
  };
  return (
    <main className="setup">
      <div className="title">
        <h1 aria-label="Výpadek"><span>VÝ</span><span className="sick">P</span><span>ADEK</span></h1>
        <p>Stanice běží na nouzový proud a její AI tvrdí, že je vše v pořádku. Dojdi k Jádru a odnes data dřív než ostatní.</p>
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
              <IconButton icon="close" label={`Odebrat ${i + 1}. operátora`} id={`remove-${i}`} disabled={players.length <= 2} onClick={() => setPlayers(players.filter((_, k) => k !== i))} />
            </div>
          ))}
          {players.length < 4 && <button type="button" className="add" data-testid="add" onClick={() => setPlayers([...players, { name: NAMES.find(n => !players.some(p => p.name === n)) ?? NAMES[players.length], control: 'normal' }])}>Přidat operátora</button>}
        </fieldset>
        <label className="check"><input type="checkbox" role="switch" data-testid="overseer" checked={overseer} onChange={e => setOverseer(e.target.checked)} /><span>Správce se prochází<small>AI po každém kole zhasíná část hlavní chodby</small></span></label>
        <button className="btn primary" type="submit" data-testid="start">Zapnout nouzové napájení</button>
        <div className="pair">
          <button type="button" className="btn" onClick={onRules}>Pravidla</button>
          <button type="button" className="btn" onClick={onSettings}>Nastavení</button>
        </div>
      </form>
    </main>
  );
}

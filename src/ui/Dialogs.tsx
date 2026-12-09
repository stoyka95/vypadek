import { useEffect, useRef, type ReactNode } from 'react';
import { MODULES, RULES } from '../engine/engine';
import { game, useGame, type Settings } from '../game/game';
import { IconButton } from './Icon';

function Dialog({ title, onClose, children, id }: { title: string; onClose: () => void; children: ReactNode; id: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="panel sheet" onClose={onClose} aria-label={title} data-testid={id} onClick={e => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="sheet-in">
        <header><h2 className="stencil">{title}</h2><IconButton icon="close" label="Zavřít" id="close" onClick={() => ref.current?.close()} /></header>
        {children}
      </div>
    </dialog>
  );
}

export function RulesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Pravidla" onClose={onClose} id="rules-dialog">
      <div className="rules">
        <p>Dostaň se k Jádru stanice a odnes co nejvíc dat. Nevyhrává ten nejrychlejší, ale ten s nejvíc body.</p>
        <h3>Tvůj tah</h3>
        <ol>
          <li>Hoď dvěma kostkami.</li>
          <li>Jednu použij na pohyb. Druhá tě nabije: polovina hodnoty nahoru, tedy 1 až 3 energie.</li>
          <li>Na rozcestí vyber větev. Vyhodnotí se pole, na kterém skončíš.</li>
          <li>Utrať energii, pokud je za co, a ukonči tah.</li>
        </ol>
        <h3>Pole</h3>
        <dl>
          <dt className="power">Napájecí uzel</dt><dd>+{RULES.power} energie</dd>
          <dt className="terminal-f">Terminál</dt><dd>Záznam a volba A nebo B. Následky vidíš předem.</dd>
          <dt className="fragment">Datový fragment</dt><dd>Bod na konci hry. Leží jen v archivech.</dd>
          <dt className="interference">Rušení</dt><dd>Zaplať 1 energii, nebo příští tah stojíš.</dd>
          <dt className="dock">Servisní dok</dt><dd>Za {RULES.dockCost} energie modul: {Object.values(MODULES).map(m => `${m.name.toLowerCase()} (${m.desc})`).join(', ')}.</dd>
        </dl>
        <h3>Šachty</h3>
        <p>Nejkratší cesta, ale zamčená. Kdo zaplatí hack, stává se majitelem a chodí zdarma. Ostatní mu za průchod platí {RULES.toll} energii.</p>
        <h3>Konec a body</h3>
        <p>Když první operátor dorazí do Jádra, kolo se dohraje. Pak se sčítá:</p>
        <ul>
          <li>1 bod za každý fragment</li>
          <li>{RULES.rank.slice(0, 3).join(', ')} bodů za pořadí v Jádru</li>
          <li>1 bod za každé {RULES.energyPerPoint} zbylé energie</li>
        </ul>
        <h3>Správce</h3>
        <p>Volitelná varianta. Po každém kole projde hlavní chodbou o 1 až 3 pole a co mine, to zhasne a změní se v rušení.</p>
        <h3>Klávesy</h3>
        <p>Mezerník potvrdí, 1 až 4 vybírá možnost, Z vrátí krok, Y ho zopakuje, P pauza, S přeskočí animaci, M zvuk.</p>
      </div>
    </Dialog>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const g = useGame();
  return (
    <Dialog title="Nastavení" onClose={onClose} id="settings-dialog">
      <div className="settings">
        <label><span>Zvuk</span><input type="checkbox" role="switch" checked={g.settings.sound} onChange={e => g.set({ sound: e.target.checked })} /></label>
        <label><span>Omezit animace<small>Bez otřesů obrazu, částic a blikání</small></span><input type="checkbox" role="switch" data-testid="reduced" checked={g.settings.reduced} onChange={e => g.set({ reduced: e.target.checked })} /></label>
        <label><span>Rychlost</span>
          <select value={g.settings.speed} onChange={e => g.set({ speed: Number(e.target.value) as Settings['speed'] })}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select>
        </label>
        {game.view && <button className="btn" onClick={() => { onClose(); game.quit(); }}>Odejít do menu</button>}
      </div>
    </Dialog>
  );
}

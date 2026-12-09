import { recorder } from '../game/recorder';
import { useEffect, useRef, type ReactNode } from 'react';
import { MODULES, RULES } from '../engine/engine';
import { game, useGame, type Settings } from '../game/game';
import { IconButton } from './Icon';

export function Dialog({ title, onClose, children, id }: { title: string; onClose: () => void; children: ReactNode; id: string }) {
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

export function RulesDialog({ onClose, onGuide }: { onClose: () => void; onGuide: () => void }) {
  return (
    <Dialog title="Pravidla" onClose={onClose} id="rules-dialog">
      <div className="rules">
        <button className="btn" data-testid="rules-guide" onClick={onGuide}>Krátký návod s obrázky</button>
        <p>Sbírej data, dones je k Jádru a nahraj je. Pak se kapslí vracíš na start a sestupuješ znovu. Hra má tři směny a vyhrává nejvíc bodů.</p>
        <h3>Tvůj tah</h3>
        <ol>
          <li>Hoď dvěma kostkami. Předtím můžeš zahrát kartu (jednu za tah).</li>
          <li>Jedna kostka je pohyb, druhá nabíjí: polovina nahoru, tedy 1 až 3 energie.</li>
          <li>Chybí krok k dobrému poli? Přetaktuj: +1 pole za {RULES.clock} energie.</li>
          <li>Na rozcestí vyber větev. Vyhodnotí se pole, na kterém skončíš.</li>
        </ol>
        <h3>Za co jsou body</h3>
        <dl>
          <dt className="fragment">Data</dt><dd>{RULES.data} bodů za kus, ale až po nahrání v Jádru. Do té doby ti je může někdo vzít.</dd>
          <dt>Sbírka</dt><dd>Obraz, zvuk a vzorek nahrané spolu: +{RULES.set}. Každý sektor má jiný druh.</dd>
          <dt>Sestup</dt><dd>{RULES.descent} za dosažení Jádra, první ve směně +{RULES.first}.</dd>
          <dt>Série</dt><dd>Konči každý tah na jiném užitečném poli. Od druhého v řadě 20 až 50 bodů za tah.</dd>
          <dt>Zakázky</dt><dd>Vždy máš dvě. Za splněnou 150 až 250 bodů a hned přijde nová.</dd>
          <dt>Vyznamenání</dt><dd>Na konci směny dvakrát +{RULES.award}. O co se hraje, víš předem.</dd>
          <dt>Poslední směna</dt><dd>Nahraná data mají hodnotu 150 %. Nenahraná jsou na konci za {RULES.leftData}.</dd>
        </dl>
        <h3>Pole</h3>
        <dl>
          <dt className="power">Napájecí uzel</dt><dd>+{RULES.power} energie</dd>
          <dt className="terminal-f">Terminál</dt><dd>Záznam a volba A nebo B. Následky vidíš předem.</dd>
          <dt className="interference">Rušení</dt><dd>Zaplať {RULES.noise} energie a získej {RULES.repair} bodů za opravu, nebo příští tah stojíš.</dd>
          <dt className="dock">Servisní dok</dt><dd>Moduly: {Object.values(MODULES).map(m => `${m.name.toLowerCase()} (${m.desc})`).join(', ')}. Každý další stojí o 1 energii víc.</dd>
          <dt>Chodba a rozcestí</dt><dd>{RULES.explore} bodů za průzkum, ale přeruší sérii.</dd>
          <dt>Zásilka</dt><dd>Žlutá bedna s kartou. Stačí přes ni projít.</dd>
        </dl>
        <h3>Soupeři</h3>
        <p>Skončíš-li na poli se soupeřem, můžeš ho vyzvat na duel. Vyšší hod bere data a 50 bodů, remíza patří vyzyvateli. Na startu a v Jádru se nebojuje.</p>
        <h3>Šachty</h3>
        <p>Nejkratší cesta, ale zamčená. Kdo zaplatí hack, vlastní ji do konce směny. Ostatní mu platí {RULES.toll} energii.</p>
        <h3>Události a Správce</h3>
        <p>Události stanice se ohlašují kolo předem. Volitelný Správce po každém kole zhasíná část hlavní chodby.</p>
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
        <label><span>Rádce<small>Při každém rozhodnutí poradí, co je výhodné</small></span><input type="checkbox" role="switch" checked={g.settings.advisor} onChange={e => g.set({ advisor: e.target.checked })} /></label>
        <label><span>Rychlost</span>
          <select value={g.settings.speed} onChange={e => g.set({ speed: Number(e.target.value) as Settings['speed'] })}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select>
        </label>
        {game.view && <button className="btn" data-testid="download-log" onClick={() => recorder.download()}>Stáhnout záznam hry</button>}
        {game.view && <button className="btn" onClick={() => { onClose(); game.quit(); }}>Odejít do menu</button>}
      </div>
    </Dialog>
  );
}

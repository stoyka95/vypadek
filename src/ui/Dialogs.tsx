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
        <p>Sbírej data, dones je k Jádru a nahraj je. Pak se vrátíš na start a jdeš znovu. Hra má tři směny. Vyhrává, kdo má na konci nejvíc bodů.</p>
        <h3>Tvůj tah</h3>
        <ol>
          <li>Hoď dvěma kostkami. Předtím můžeš zahrát kartu (jednu za tah).</li>
          <li>Vyber, která kostka je pohyb. Druhá ti dá energii: polovinu hodu zaokrouhlenou nahoru, tedy 1 až 3.</li>
          <li>Chybí ti k dobrému poli jeden krok? Přetaktuj: půjdeš o 1 pole dál za {RULES.clock} energie, nejvýš {RULES.clockMax}× za tah.</li>
          <li>Na rozcestí vyber cestu. Platí jen pole, na kterém skončíš.</li>
        </ol>
        <h3>Za co jsou body</h3>
        <dl>
          <dt className="fragment">Data</dt><dd>{RULES.data} bodů za kus, ale až po nahrání v Jádru. Do té doby ti je může někdo vzít.</dd>
          <dt>Sbírka</dt><dd>Obraz, zvuk a vzorek nahrané spolu: +{RULES.set}. Každý sektor má jiný druh.</dd>
          <dt>Jádro</dt><dd>{RULES.descent} bodů za dojití. Kdo je tam ve směně první, má +{RULES.first}.</dd>
          <dt>Série</dt><dd>Konči několik tahů po sobě na užitečných polích, pokaždé jiných. Od druhého tahu 20 až 50 bodů za tah.</dd>
          <dt>Zakázky</dt><dd>Vždy máš dvě. Za splněnou 150 až 250 bodů a hned přijde nová.</dd>
          <dt>Případ směny</dt><dd>Každá směna má jeden společný úkol. Body za něj dostane první, kdo ho splní: 300, v poslední směně 400.</dd>
          <dt>Vyznamenání</dt><dd>Na konci směny dvakrát +{RULES.award}. O co se hraje, víš předem.</dd>
          <dt>Poslední směna</dt><dd>Nahraná data mají hodnotu 150 %. Za nenahraná je na konci {RULES.leftData} bodů za kus.</dd>
        </dl>
        <h3>Pole na plánu</h3>
        <dl>
          <dt className="power">Napájecí uzel</dt><dd>+{RULES.power} energie</dd>
          <dt className="terminal-f">Terminál</dt><dd>Záznam a volba A nebo B. Následky vidíš předem.</dd>
          <dt className="interference">Rušení</dt><dd>Oprav ho za {RULES.noise} energie a získej {RULES.repair} bodů, počkej (příští tah stojíš, +{RULES.rest} energie), nebo se protlač a ztrať 1 data.</dd>
          <dt className="dock">Servisní dok</dt><dd>Vylepšení do konce hry: {Object.values(MODULES).map(m => `${m.name.toLowerCase()} (${m.desc})`).join(', ')}. Každý další stojí o 1 energii víc.</dd>
          <dt className="fragment">Trezor</dt><dd>Za {RULES.vault[1]} energie vezmeš 1 data jistě. Za {RULES.vault[2]} energie zkusíš 2: při hodu 1 nebo 2 spustíš poplach, dostaneš jen 1 a příští tah stojíš. V každé směně jde otevřít jen jednou.</dd>
          <dt>Potrubí</dt><dd>Vystřelí tě o {RULES.tube} pole dopředu a platí pole, kde přistaneš.</dd>
          <dt>Chodba a rozcestí</dt><dd>{RULES.explore} bodů za průzkum, ale přeruší sérii.</dd>
          <dt>Zásilka</dt><dd>Žlutá krabice s kartou. Stačí přes ni projít. Když už máš {RULES.hand} karty, zůstane ležet.</dd>
        </dl>
        <h3>Soupeři</h3>
        <p>Skončíš-li na poli se soupeřem, můžeš ho vyzvat na duel. Vsadíš až 3 data, nejvýš tolik, kolik veze soupeř; vítěz je bere a má {RULES.duel} bodů. Bez dat jde hrát o energii, nebo ručit {RULES.bail} energie proti 1 datům. Remíza patří vyzyvateli, pokud nemá soupeř stínění nebo není Strážce. Na startu a v Jádru se nebojuje.</p>
        <h3>Šachty</h3>
        <p>Nejkratší cesta, ale zamčená. Kdo ji odemkne energií, tomu patří do konce směny. Ostatní mu za průchod platí mýtné ({RULES.toll} energie).</p>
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
        <label><span>Kamera jde s tebou<small>Při tvém tahu sjede k figurce a provede tě stanicí</small></span><input type="checkbox" role="switch" data-testid="follow" checked={g.settings.follow} onChange={e => g.set({ follow: e.target.checked })} /></label>
        <label><span>Grafika<small>Automatická se sama přizpůsobí počítači</small></span>
          <select data-testid="graphics" value={g.settings.graphics} onChange={e => g.set({ graphics: e.target.value as Settings['graphics'] })}><option value="auto">Automatická</option><option value="high">Nejhezčí</option><option value="medium">Střední</option><option value="low">Úsporná</option></select>
        </label>
        <label><span>Rychlost</span>
          <select value={g.settings.speed} onChange={e => g.set({ speed: Number(e.target.value) as Settings['speed'] })}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select>
        </label>
        {game.view && <button className="btn" data-testid="download-log" onClick={() => recorder.download()}>Stáhnout záznam hry</button>}
        {game.view && <button className="btn" onClick={() => { onClose(); game.quit(); }}>Odejít do menu</button>}
      </div>
    </Dialog>
  );
}

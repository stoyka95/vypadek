import { useEffect } from 'react';
import { fieldType, load, RULES } from '../engine/engine';
import type { GameState } from '../engine/types';
import { game, useGame } from '../game/game';

/** Krátké vysvětlení situace, do které se hráč dostal poprvé. Nahrazuje čtení návodu předem. */
const FIRST: Record<string, { title: string; text: string }> = {
  roll: { title: 'Tvůj první tah', text: 'Hoď dvěma kostkami. Jedna tě posune, druhá nabije energii. Která bude která, vybereš ty.' },
  assign: { title: 'Dvě kostky, dvě možnosti', text: 'U každé vidíš, kde skončíš. Počítá se jen pole, na kterém se zastavíš.' },
  branch: { title: 'Rozcestí', text: 'V archivu leží data, za ta jsou body. Hlavní chodba dobíjí energii. Šachta je zkratka za energii.' },
  loaded: { title: 'Máš první data', text: `Body za ně dostaneš až v Jádru: ${RULES.data} za kus a ${RULES.set} navíc za trojici různých.` },
  interference: { title: 'Rušení', text: 'Energie, čas, nebo data: vyber, co ti teď chybí nejmíň.' },
  vault: { title: 'Trezor', text: 'Jeden kus je jistý. Na dva hodíš kostkou a při 1 nebo 2 spustíš poplach. Za směnu jde otevřít jen jednou.' },
  duel: { title: 'Duel', text: 'Oba hodíte kostkou, vyšší číslo vyhrává. Kolik dat vsadíš, tolik můžeš získat i ztratit.' },
  dock: { title: 'Servisní dok', text: 'Vylepšení platí do konce hry, takže se nejvíc vyplatí na začátku.' },
};
function situation(s: GameState): string | null {
  const p = s.players[s.current];
  if (s.phase === 'action') return fieldType(s, p.node) === 'dock' ? 'dock' : null;
  if (s.phase === 'roll' && load(p)) return 'loaded';
  return s.phase in FIRST ? s.phase : null;
}
/** Rada pro situaci, kterou hráč ještě nezažil. */
export function useFirst(s: GameState) {
  const g = useGame(), key = g.settings.advisor && g.canAct ? situation(s) : null;
  // Zapamatuje se až po odchodu ze situace, aby rada nezmizela pod rukou.
  useEffect(() => { if (key) return () => { if (!game.settings.seen.includes(key)) game.set({ seen: [...game.settings.seen, key] }); }; }, [key]);
  if (!key || g.settings.seen.includes(key) || g.found || g.paused) return null;
  return FIRST[key];
}
export function Coach({ s }: { s: GameState }) {
  const x = useFirst(s);
  return x && <aside className="coach panel" data-testid="coach" role="status"><small>Poprvé</small><b>{x.title}</b><span>{x.text}</span></aside>;
}

import { VERSION } from '../engine/engine';
import type { Command, GameEvent, GameState } from '../engine/types';

/**
 * Úplný záznam partie: počáteční stav, každý příkaz s událostmi a časem, zásahy hráče a chyby.
 * Zůstává v prohlížeči (posledních pět her). Vývojový server ho navíc ukládá do složky logs,
 * odkud ho čte `npm run log`. Nikam jinam se neposílá.
 */
export type LogEntry =
  | { k: 'start'; at: string; resumed: boolean; rules?: number; state: GameState }
  | { k: 'cmd'; t: number; wait: number; anim: number; player: number; phase: string; c: Command; ev: GameEvent[] }
  | { k: 'jump'; t: number; what: 'undo' | 'redo' | 'undoRound'; state: GameState }
  | { k: 'note'; t: number; what: string }
  | { k: 'error'; t: number; what: string; stack?: string }
  | { k: 'stuck'; t: number; phase: string; last: string; seconds: number };

const PREFIX = 'vypadek.log.', KEEP = 5;

class Recorder {
  id = '';
  private lines: string[] = [];
  private queue: string[] = [];
  private t0 = 0;
  private sending = false;

  /** Nová hra dostane nové číslo, pokračování uložené hry navazuje na původní záznam. */
  begin(state: GameState, resumeId?: string) {
    this.id = resumeId || new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15) + '-' + Math.random().toString(36).slice(2, 6);
    this.t0 = Date.now();
    this.lines = [];
    if (resumeId) try { this.lines = (localStorage.getItem(PREFIX + resumeId) ?? '').split('\n').filter(Boolean); } catch { /* bez úložiště začne záznam od pokračování */ }
    // Čas pokračuje tam, kde záznam před obnovením skončil.
    const last = [...this.lines].reverse().map(l => /"t":(d+)/.exec(l)).find(Boolean);
    if (last) this.t0 -= Number(last[1]);
    this.add({ k: 'start', at: new Date().toISOString(), resumed: !!resumeId, rules: VERSION, state });
    this.keep();
    this.prune();
  }
  now() { return Date.now() - this.t0; }
  add(e: LogEntry) {
    if (!this.id) return;
    const line = JSON.stringify(e);
    this.lines.push(line);
    if (import.meta.env.DEV) { this.queue.push(line); void this.flush(); }
  }
  /** Uloží záznam do prohlížeče; volá se na konci tahu, ne po každém příkazu. */
  keep() {
    if (!this.id) return;
    try { localStorage.setItem(PREFIX + this.id, this.lines.join('\n')); } catch { /* plné úložiště hru nezastaví */ }
  }
  private prune() {
    try {
      const keys = Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).sort();
      keys.slice(0, Math.max(0, keys.length - KEEP)).forEach(k => localStorage.removeItem(k));
    } catch { /* viz výše */ }
  }
  private async flush() {
    if (this.sending || !this.queue.length) return;
    this.sending = true;
    const id = this.id, batch = this.queue.splice(0);
    try { await fetch('/__log', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, lines: batch }) }); } catch { /* server neběží: záznam zůstává v prohlížeči */ }
    this.sending = false;
    if (this.queue.length) void this.flush();
  }
  download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([this.lines.join('\n') + '\n'], { type: 'application/x-ndjson' }));
    a.download = `vypadek-${this.id}.jsonl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}
export const recorder = new Recorder();

if (typeof window !== 'undefined') {
  window.addEventListener('error', e => recorder.add({ k: 'error', t: recorder.now(), what: e.message, stack: e.error?.stack }));
  window.addEventListener('unhandledrejection', e => recorder.add({ k: 'error', t: recorder.now(), what: String(e.reason), stack: e.reason?.stack }));
  window.addEventListener('pagehide', () => recorder.keep());
}

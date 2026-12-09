/** Zvuk se celý syntetizuje za běhu, takže není co licencovat ani stahovat. */
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;
let noiseBuf: AudioBuffer | null = null;

export function setSound(on: boolean) {
  enabled = on;
  if (ac && master) master.gain.linearRampToValueAtTime(on ? 0.5 : 0, ac.currentTime + 0.2);
  if (on) startAudio();
}

/** Prohlížeč pustí zvuk až po prvním gestu uživatele. */
export function startAudio() {
  if (!enabled) return;
  if (ac) { if (ac.state === 'suspended') void ac.resume(); return; }
  if (typeof AudioContext === 'undefined') return;
  try { ac = new AudioContext(); } catch { return; }
  master = ac.createGain();
  master.gain.value = 0;
  master.gain.linearRampToValueAtTime(0.5, ac.currentTime + 2);
  master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  ambient();
}

function ambient() {
  const a = ac!, bus = a.createGain();
  bus.gain.value = 0.16;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210;
  const lfo = a.createOscillator(), lg = a.createGain();
  lfo.frequency.value = 0.07; lg.gain.value = 90; lfo.connect(lg).connect(lp.frequency); lfo.start();
  for (const f of [55, 55.4, 82.6, 110.3]) { const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = a.createGain(); g.gain.value = 0.22; o.connect(g).connect(lp); o.start(); }
  // brum zářivek a ventilace
  const n = a.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 0.6;
  const ng = a.createGain(); ng.gain.value = 0.12; n.connect(bp).connect(ng).connect(bus); n.start();
  lp.connect(bus).connect(master!);
  // občasné vzdálené klapnutí
  const far = () => {
    if (ac?.state === 'running' && enabled) tone(140 + Math.random() * 90, 0.5, 0.05, 'triangle', 60);
    setTimeout(far, 9000 + Math.random() * 14000);
  };
  setTimeout(far, 6000);
}

function tone(f: number, dur: number, vol: number, type: OscillatorType = 'sine', to?: number, delay = 0) {
  if (!ac || !master || !enabled) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function hiss(dur: number, vol: number, freq: number, delay = 0, q = 1) {
  if (!ac || !master || !enabled || !noiseBuf) return;
  const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur);
}

export const sfx = {
  click: () => { hiss(0.03, 0.25, 2400); tone(900, 0.04, 0.05, 'square'); },
  relay: () => { hiss(0.025, 0.4, 1800); hiss(0.03, 0.25, 900, 0.05); },
  step: () => { tone(520, 0.09, 0.09, 'triangle', 320); hiss(0.04, 0.12, 3000); },
  dice: () => { for (let i = 0; i < 9; i++) tone(700 + Math.random() * 900, 0.04, 0.05, 'square', undefined, i * 0.07 + i * i * 0.004); tone(1200, 0.2, 0.1, 'sine', 1200, 0.9); },
  energy: () => { tone(440, 0.14, 0.1, 'sine', 880); tone(660, 0.18, 0.07, 'sine', 1320, 0.07); },
  fragment: () => { [880, 1174, 1568].forEach((f, i) => tone(f, 0.5, 0.08, 'sine', undefined, i * 0.08)); },
  hack: () => { for (let i = 0; i < 12; i++) tone(260 + i * 45, 0.06, 0.06, 'square', undefined, i * 0.09); },
  unlock: () => { hiss(0.25, 0.4, 700); tone(180, 0.35, 0.2, 'sawtooth', 60); tone(990, 0.3, 0.08, 'sine', undefined, 0.12); },
  noise: () => { hiss(0.4, 0.5, 1400, 0, 0.4); tone(90, 0.4, 0.16, 'sawtooth', 50); },
  terminal: () => { tone(1320, 0.07, 0.06, 'square'); tone(990, 0.09, 0.06, 'square', undefined, 0.09); },
  key: () => tone(1500 + Math.random() * 400, 0.015, 0.018, 'square'),
  alarm: () => { [0, 0.45].forEach(d => tone(330, 0.36, 0.12, 'sawtooth', 220, d)); },
  arrive: () => { [110, 165, 220, 330, 440].forEach((f, i) => tone(f, 2, 0.09, 'sine', undefined, i * 0.1)); hiss(1.2, 0.2, 500); },
  combo: (n: number) => { for (let i = 0; i < 3; i++) tone(392 * 2 ** ((Math.min(n, 8) * 2 + i * 4) / 12), 0.16, 0.07, 'triangle', undefined, i * 0.06); },
  contract: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 0.09, 'triangle', undefined, i * 0.08)); },
  gift: () => { [659, 880, 1318, 1760].forEach((f, i) => tone(f, 0.28, 0.07, 'sine', undefined, i * 0.06)); hiss(0.15, 0.15, 5000); },
  card: () => { hiss(0.18, 0.25, 3600); tone(300, 0.3, 0.1, 'sine', 900); },
  drop: () => tone(900, 0.4, 0.06, 'sine', 300),
  win: () => { [220, 277, 330, 440, 554].forEach((f, i) => tone(f, 2.4, 0.08, 'triangle', undefined, i * 0.16)); },
};

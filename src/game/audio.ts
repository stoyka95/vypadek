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
  music();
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

/** Nálada hry: sál, kde člověk je, směna a jak moc jde do tuhého (0 až 1). */
const mood = { zone: 0, shift: 1, heat: 0, on: false };
export function setMood(m: Partial<typeof mood>) { Object.assign(mood, m); }
/** Každý sál má svoje tóny a barvu: obytný teplou, laboratoře skleněnou, strojovna hrubou, Jádro zpívá. */
const ROOMS: { root: number; scale: number[]; type: OscillatorType; dur: number; vol: number }[] = [
  { root: 110, scale: [0, 7, 10, 12, 15], type: 'sine', dur: 2.6, vol: 0.03 },
  { root: 130.8, scale: [0, 3, 7, 10, 14], type: 'triangle', dur: 2.2, vol: 0.034 },
  { root: 220, scale: [0, 2, 7, 9, 14], type: 'sine', dur: 1.8, vol: 0.026 },
  { root: 82.4, scale: [0, 1, 5, 7, 8], type: 'sawtooth', dur: 0.7, vol: 0.017 },
  { root: 146.8, scale: [0, 7, 12, 16, 19], type: 'sine', dur: 4, vol: 0.036 },
];
/** Tichá hudba skládaná za běhu: s napětím zrychluje a v poslední směně pod ní tepe bas. */
function music() {
  let next = 0, beat = 0, walk = 2;
  setInterval(() => {
    if (!ac || ac.state !== 'running' || !enabled || !mood.on) return;
    if (next < ac.currentTime) next = ac.currentTime + 0.05;
    while (next < ac.currentTime + 0.35) {
      const r = ROOMS[Math.min(4, mood.zone)], step = 0.62 - mood.heat * 0.26, at = next - ac.currentTime;
      if (Math.random() < 0.34 + mood.heat * 0.34) {
        walk = Math.max(0, Math.min(r.scale.length - 1, walk + Math.floor(Math.random() * 3) - 1));
        const f = r.root * 2 ** (r.scale[walk] / 12);
        tone(f, r.dur, r.vol, r.type, undefined, at);
        if (Math.random() < 0.3) tone(f * 2, r.dur * 0.8, r.vol * 0.45, 'sine', undefined, at + step / 2);
      }
      if (mood.shift === 3 && beat % 4 === 0) { tone(55, 0.42, 0.1 + mood.heat * 0.08, 'sine', 38, at); if (mood.heat > 0.5) tone(55, 0.3, 0.07, 'sine', 40, at + step * 0.6); }
      if (mood.zone === 3 && beat % 8 === 4) hiss(0.12, 0.05, 420, at, 4);
      if (mood.zone === 2 && beat % 16 === 9) tone(1760, 0.05, 0.014, 'square', undefined, at);
      beat++; next += step;
    }
  }, 150);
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
  /** Krok zní v každém sále jinak: koberec, dlaždice, plech, sklo u Jádra. */
  step: (zone = 0) => {
    if (zone === 1) { tone(240, 0.1, 0.1, 'triangle', 150); hiss(0.05, 0.1, 700); }
    else if (zone === 2) { tone(880, 0.07, 0.06, 'sine', 660); hiss(0.025, 0.12, 4200); }
    else if (zone === 3) { tone(190, 0.14, 0.09, 'square', 120); hiss(0.09, 0.14, 1500, 0, 5); }
    else if (zone === 4) { tone(740, 0.3, 0.06, 'sine', 700); hiss(0.03, 0.08, 5000); }
    else { tone(520, 0.09, 0.09, 'triangle', 320); hiss(0.04, 0.12, 3000); }
  },
  /** Napětí před velkou chvílí a tikání trezoru. */
  rise: (sec = 1) => { tone(90, sec, 0.12, 'sawtooth', 360); hiss(sec, 0.05, 900, 0, 2); },
  tick: () => { hiss(0.02, 0.35, 2600); tone(1400, 0.03, 0.05, 'square'); },
  boom: () => { tone(120, 0.9, 0.32, 'sine', 32); hiss(0.5, 0.3, 300); },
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

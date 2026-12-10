import { icon } from './theme';

/** Popisky plánu: předkreslené do malých pláten a rozmístěné tak, aby se nikdy nepřekrývaly. */
export interface Sprite { cv: HTMLCanvasElement; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface Want {
  key: string; sprite: Sprite;
  /** Bod na obrazovce, ke kterému popisek patří. */
  x: number; y: number;
  /** Kam střed popisku smí, v pořadí od nejlepšího místa. */
  spots: readonly (readonly [number, number])[];
  /** Barva spojnice od popisku k bodu. */
  leader?: string;
  /** Kde je ten bod právě teď. Popisek se drží pole i za jízdy kamery. */
  at?: () => readonly [number, number];
}
interface Placed extends Box { at?: Want['at']; sprite: Sprite; ax: number; ay: number; spot: number; leader?: string; a: number; on: boolean }

const MONO = '"IBM Plex Mono", monospace', STENCIL = '"Big Shoulders Stencil Display", sans-serif';
const hit = (a: Box, b: Box, m = 2) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

export class Labels {
  private sprites = new Map<string, Sprite>();
  private placed = new Map<string, Placed>();
  private probe = document.createElement('canvas').getContext('2d')!;
  dpr = 1;

  /** Po načtení písem nebo změně rozlišení se popisky překreslí. */
  reset() { this.sprites.clear(); this.placed.clear(); }

  private get(key: string, build: () => { w: number; h: number; draw: (c: CanvasRenderingContext2D) => void }): Sprite {
    const old = this.sprites.get(key);
    if (old) return old;
    const { w, h, draw } = build(), cv = document.createElement('canvas'), d = this.dpr;
    cv.width = Math.ceil(w * d); cv.height = Math.ceil(h * d);
    const c = cv.getContext('2d')!;
    c.scale(d, d); c.textBaseline = 'middle'; c.lineJoin = 'round';
    draw(c);
    const s = { cv, w: cv.width / d, h: cv.height / d };
    if (this.sprites.size > 400) this.sprites.clear();
    this.sprites.set(key, s);
    return s;
  }
  private width(font: string, text: string) { this.probe.font = font; return this.probe.measureText(text).width; }

  /** Krátký popisek pole na tmavém štítku, aby byl čitelný na čemkoli. */
  caption(text: string, col: string, size: number): Sprite {
    return this.get(`c${text}${col}${size}`, () => {
      const font = `600 ${size}px ${MONO}`, w = this.width(font, text) + 12, h = Math.round(size * 1.55);
      return {
        w, h, draw: c => {
          c.beginPath(); c.roundRect(0, 0, w, h, 4); c.fillStyle = 'rgba(2,9,14,.78)'; c.fill();
          c.font = font; c.fillStyle = col; c.fillText(text, 6, h / 2 + 0.5);
        },
      };
    });
  }
  /** Cedulka s piktogramem: název trasy nebo cílového pole. */
  pill(text: string, col: string, size: number, sign?: Parameters<typeof icon>[1]): Sprite {
    return this.get(`p${text}${col}${size}${sign}`, () => {
      const font = `600 ${size}px ${MONO}`, h = Math.round(size * 1.9), left = sign ? h : 9, w = this.width(font, text) + left + 10;
      return {
        w, h, draw: c => {
          c.beginPath(); c.roundRect(0.75, 0.75, w - 1.5, h - 1.5, 3); c.fillStyle = 'rgba(3,11,16,.93)'; c.fill(); c.strokeStyle = col; c.lineWidth = 1.5; c.stroke();
          if (sign) icon(c, sign, h / 2 + 1, h / 2, size * 0.62, col, '#03101a', false);
          c.font = font; c.fillStyle = '#eaf8ff'; c.fillText(text, left + 1, h / 2 + 0.5);
        },
      };
    });
  }
  /** Jmenovka figurky: hráč na tahu má plnou barvu a hrot, ostatní jen drobný text. */
  name(text: string, col: string, active: boolean): Sprite {
    return this.get(`n${text}${col}${active}`, () => {
      const font = `600 ${active ? 13 : 11}px ${MONO}`, th = active ? 24 : 17, h = th + (active ? 8 : 0), w = this.width(font, text) + (active ? 20 : 12);
      return {
        w, h, draw: c => {
          c.beginPath(); c.roundRect(0, 0, w, th, 3); c.fillStyle = active ? col : 'rgba(3,11,16,.85)'; c.fill();
          if (active) { c.beginPath(); c.moveTo(w / 2 - 8, th - 0.5); c.lineTo(w / 2 + 8, th - 0.5); c.lineTo(w / 2, h); c.closePath(); c.fill(); }
          c.font = font; c.textAlign = 'center'; c.fillStyle = active ? '#0a0d10' : col; c.fillText(text, w / 2, th / 2 + 0.5);
        },
      };
    });
  }
  /** Velký název Jádra. */
  core(k: number): Sprite {
    return this.get(`core${k}`, () => {
      const big = Math.round(38 * k), small = Math.round(13 * k), f1 = `800 ${big}px ${STENCIL}`, f2 = `600 ${small}px ${MONO}`, sub = 'sem nes data';
      const w = Math.max(this.width(f1, 'JÁDRO'), this.width(f2, sub)) + 20, y1 = big * 0.55 + 4, y2 = big + small / 2 + 7;
      return {
        w, h: big + small + 14, draw: c => {
          c.textAlign = 'center'; c.strokeStyle = 'rgba(2,10,16,.9)'; c.lineWidth = 6;
          c.font = f1; c.strokeText('JÁDRO', w / 2, y1);
          c.shadowColor = '#63d2ff'; c.shadowBlur = 14 * this.dpr; c.fillStyle = '#ffffff'; c.fillText('JÁDRO', w / 2, y1); c.shadowBlur = 0;
          c.font = f2; c.lineWidth = 5; c.strokeText(sub, w / 2, y2); c.fillStyle = '#9fe4ff'; c.fillText(sub, w / 2, y2);
        },
      };
    });
  }

  /** Rozmístí popisky podle důležitosti (pořadí v poli). Co se nevejde, zmizí. */
  layout(wants: Want[], blocks: Box[], soft: Box[], view: Box) {
    const taken = [...blocks], keep = new Set<string>();
    for (const q of wants) {
      const before = this.placed.get(q.key), { w, h } = q.sprite;
      let best = -1, cost = Infinity, at: Box = { x: 0, y: 0, w, h };
      q.spots.forEach(([dx, dy], i) => {
        const b = { x: Math.round(q.x + dx - w / 2), y: Math.round(q.y + dy - h / 2), w, h };
        if (b.x < view.x || b.y < view.y || b.x + w > view.x + view.w || b.y + h > view.y + view.h) return;
        if (taken.some(t => hit(b, t))) return;
        const inner = { x: b.x + 4, y: b.y + 4, w: w - 8, h: h - 8 };
        // Raději nezakrývat pole a bez důvodu nepřeskakovat jinam.
        const price = i * 0.5 + soft.filter(t => hit(inner, t, 0)).length * 2 - (before?.on && before.spot === i ? 0.75 : 0);
        if (price < cost) { cost = price; best = i; at = b; }
      });
      if (best < 0) continue;
      taken.push(at); keep.add(q.key);
      this.placed.set(q.key, { ...at, sprite: q.sprite, ax: q.x, ay: q.y, spot: best, leader: q.leader, at: q.at, a: before?.a ?? 0, on: true });
    }
    for (const [key, p] of this.placed) if (!keep.has(key)) p.on = false;
  }
  draw(c: CanvasRenderingContext2D, dt: number) {
    for (const [key, p] of this.placed) {
      p.a = Math.max(0, Math.min(1, p.a + (p.on ? dt : -dt) * 6));
      if (!p.on && p.a <= 0) { this.placed.delete(key); continue; }
      c.globalAlpha = p.a;
      if (p.at) { const [x, y] = p.at(); p.x += x - p.ax; p.y += y - p.ay; p.ax = x; p.ay = y; }
      if (p.leader) {
        c.strokeStyle = c.fillStyle = p.leader; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(Math.max(p.x, Math.min(p.x + p.w, p.ax)), Math.max(p.y, Math.min(p.y + p.h, p.ay))); c.lineTo(p.ax, p.ay); c.stroke();
        c.beginPath(); c.arc(p.ax, p.ay, 3, 0, 7); c.fill();
      }
      c.drawImage(p.sprite.cv, p.x, p.y, p.w, p.h);
    }
    c.globalAlpha = 1;
  }
}

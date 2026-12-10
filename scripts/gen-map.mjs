// Vygeneruje src/data/station.json: pole, spojení, typy, šachty a místnosti stanice.
// Stanice jsou tři velké sály kolem nádvoří s Jádrem, postavené v pravoúhlé mřížce (u doprava dolů, v doleva dolů) a pootočené ke hráči rohem.
// V každém sálu vede vnější stranou chodba (energie), vnitřní stranou archiv (data) a středem šachta.
// Do souboru jdou souřadnice po otočení: x doprava, y k hráči, h výška, Jádro v počátku. Engine je ignoruje, používá je jen vykreslení.
import { writeFileSync } from 'node:fs';
const nodes = [], shafts = [];
const TURN = 45 * Math.PI / 180, CU = 8.75, CV = 8.4, WIDE = 2.4;
const at = (u, v) => [(u - CU) * Math.cos(TURN) - (v - CV) * Math.sin(TURN), (u - CU) * Math.sin(TURN) + (v - CV) * Math.cos(TURN)];
const node = (id, type, [u, v], h, zone, next, extra = {}) => {
  const [x, y] = at(u, v);
  nodes.push({ id, type, x: +x.toFixed(2), y: +y.toFixed(2), h, zone, next, ...extra });
};

/** Sál n: rozcestí J, chodba vně (s = 1), archiv uvnitř (s = -1), šachta středem, spojka M a spojovací chodba. `p(f, s)` je místo v sálu. */
function hall(n, p, h, next, main, arch, shaft, cost, link) {
  const J = `J${n}`, M = `M${n}`;
  const line = (list, k, side, route) => {
    const ids = list.map((_, i) => `${k}${n}-${i + 1}`);
    list.forEach((t, i) => {
      const [type, terminal] = t.split(':'), f = side ? i / (list.length - 1) : (i + 1) / (list.length + 1);
      node(ids[i], type, p(f, side), h, n, [ids[i + 1] ?? M], { route, ...(route === 'shaft' ? { shaft: `X${n}` } : {}), ...(terminal ? { terminal } : {}) });
    });
    return ids[0];
  };
  node(J, 'junction', p(0, 0), h, n, [`H${n}-1`, `A${n}-1`, `S${n}-1`]);
  line(main, 'H', 1, 'main');
  line(arch, 'A', -1, 'archive');
  const entry = line(shaft, 'S', 0, 'shaft');
  shafts.push({ id: `X${n}`, junction: J, entry, exit: M, cost, name: `Šachta ${'ABC'[n - 1]}` });
  node(M, 'corridor', p(1, 0), h, n, [`L${n}-1`]);
  link.forEach(([type, u, v, lh], i) => node(`L${n}-${i + 1}`, type, [u, v], lh, n, [i + 1 < link.length ? `L${n}-${i + 2}` : next]));
}

node('START', 'start', [0, 14.5], 1.7, 0, ['J1']);
hall(1, (f, s) => [-s * WIDE, 10.6 - f * 9.6], 1.5, 'J2',
  ['power', 'tube', 'terminal:t1', 'power', 'dock', 'power', 'power'],
  ['fragment', 'interference', 'terminal:t2', 'vault', 'interference', 'fragment'],
  ['interference'], 4, [['power', 0, -1.9, 1.25], ['corridor', 2.4, -1.9, 1.25]]);
hall(2, (f, s) => [5.1 + f * 9.4, -1.9 - s * WIDE], 1, 'J3',
  ['power', 'terminal:t3', 'power', 'tube', 'power', 'dock', 'power'],
  ['interference', 'fragment', 'terminal:t4', 'interference', 'vault', 'fragment'],
  ['interference'], 5, [['corridor', 17.5, -1.9, 0.75], ['dock', 17.5, 0.4, 0.75]]);
hall(3, (f, s) => [17.5 + s * WIDE, 3.3 + f * 10.2], 0.5, 'L4-1',
  ['power', 'tube', 'terminal:t5', 'power', 'dock', 'power', 'terminal:t6', 'power'],
  ['fragment', 'interference', 'terminal:t7', 'vault', 'interference', 'fragment', 'interference'],
  ['corridor', 'interference'], 6, [['power', 17.5, 16.4, 0], ['corridor', 13.1, 16.4, 0]]);
node('L4-1', 'terminal', [8.75, 16.4], 0, 4, ['L4-2'], { terminal: 't8' });
node('L4-2', 'corridor', [8.75, 14], 0, 4, ['CORE']);
node('CORE', 'core', [CU, CV], 0, 4, []);
writeFileSync('src/data/station.json', JSON.stringify({ name: 'Stanice Hlubina', start: 'START', core: 'CORE', turn: TURN, nodes, shafts }, null, 1) + '\n');
console.log(nodes.length, 'polí');

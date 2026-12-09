// Vygeneruje src/data/station.json: pole, spojení, typy a šachty stanice.
// Souřadnice x/y jsou v izometrické mřížce; engine je ignoruje, používá je jen vykreslení.
import { writeFileSync } from 'node:fs';
const nodes = [], shafts = [];
const node = (id, type, x, y, zone, next, extra = {}) =>
  nodes.push({ id, type, x: +x.toFixed(2), y: +y.toFixed(2), zone, next, ...extra });

/** Sektor: rozcestí J, vnější hlavní chodba, vnitřní archiv, prostřední šachta, spojka M. */
function sector(n, p, next, main, arch, shaft, cost, link) {
  const J = `J${n}`, M = `M${n}`;
  const ids = (k, list) => list.map((_, i) => `${k}${n}-${i + 1}`);
  const mi = ids('H', main), ai = ids('A', arch), si = ids('S', shaft);
  const J0 = p(0, 0);
  node(J, 'junction', J0[0], J0[1], n, [mi[0], ai[0], si[0]]);
  const line = (list, idl, side, kind) => list.forEach((t, i) => {
    const [type, terminal] = t.split(':');
    const [x, y] = p(i / (list.length - 1), side);
    node(idl[i], type, x, y, n, [idl[i + 1] ?? M], { route: kind, ...(terminal ? { terminal } : {}) });
  });
  line(main, mi, 1, 'main');
  line(arch, ai, -1, 'archive');
  shaft.forEach((t, i) => {
    const [x, y] = p((i + 1) / (shaft.length + 1), 0);
    node(si[i], t, x, y, n, [si[i + 1] ?? M], { route: 'shaft', shaft: `X${n}` });
  });
  shafts.push({ id: `X${n}`, junction: J, entry: si[0], exit: M, cost, name: `Šachta ${'ABC'[n - 1]}` });
  const [mx, my] = p(1, 0);
  node(M, 'corridor', mx, my, n, [link.length ? `L${n}-1` : next]);
  // Spojovací chodba mezi sektory: společná všem větvím.
  link.forEach(([t, x, y], i) => {
    const [type, terminal] = t.split(':');
    node(`L${n}-${i + 1}`, type, x, y, n, [i + 1 < link.length ? `L${n}-${i + 2}` : next], terminal ? { terminal } : {});
  });
}

node('START', 'start', 2.5, 16.2, 0, ['J1']);
sector(1, (f, s) => [2.5 - s * 2.3, 12.8 - f * 8.4], 'J2',
  ['power', 'corridor', 'terminal:t1', 'power', 'dock', 'power', 'power'],
  ['interference', 'fragment', 'corridor', 'terminal:t2', 'fragment', 'interference', 'fragment'],
  ['interference'], 4, [['power', 2.5, 2.6], ['corridor', 4.6, 2.6]]);
sector(2, (f, s) => [6.9 + f * 8.4, 2.6 - s * 2.3], 'J3',
  ['power', 'power', 'terminal:t3', 'dock', 'power', 'corridor', 'power'],
  ['fragment', 'interference', 'interference', 'terminal:t4', 'fragment', 'interference', 'fragment'],
  ['interference'], 5, [['corridor', 17.4, 2.6], ['dock', 19.5, 2.6]]);
sector(3, (f, s) => [19.5 + s * 2.3, 4.8 + f * 9.8], 'L4-1',
  ['power', 'terminal:t5', 'power', 'power', 'dock', 'power', 'terminal:t6', 'power'],
  ['interference', 'fragment', 'interference', 'terminal:t7', 'interference', 'fragment', 'interference', 'fragment'],
  ['corridor', 'interference'], 6, [['power', 19.5, 16.6], ['corridor', 17, 16.6]]);
node('L4-1', 'terminal', 14.5, 16.6, 4, ['L4-2'], { terminal: 't8' });
node('L4-2', 'corridor', 11, 16.6, 4, ['CORE']);
node('CORE', 'core', 11, 12.7, 4, []);
// Ohyby chodeb, které nejsou herní pole.
const bends = {};
writeFileSync('src/data/station.json', JSON.stringify({ name: 'Stanice Hlubina', start: 'START', core: 'CORE', nodes, shafts, bends }, null, 1));
console.log(nodes.length, 'polí');

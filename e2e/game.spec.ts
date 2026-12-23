import { expect, test, type Page } from '@playwright/test';

const id = (p: Page, t: string) => p.getByTestId(t);
const phase = (p: Page) => id(p, 'console').getAttribute('data-phase');

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  (page as Page & { errors?: string[] }).errors = errors;
});
test.afterEach(async ({ page }) => { expect((page as Page & { errors?: string[] }).errors).toEqual([]); });

async function start(page: Page, seed: number, opts: { humans?: number[]; overseer?: boolean; players?: number; kol?: number } = {}) {
  await page.goto(`/?seed=${seed}&kol=${opts.kol ?? 14}`);
  if (opts.players === 4) await id(page, 'add').click();
  if (opts.players === 2) await id(page, 'remove-2').click();
  for (const h of opts.humans ?? []) await id(page, `control-${h}`).selectOption('human');
  if (opts.overseer) await id(page, 'overseer').check();
  await id(page, 'start').click();
  await expect(id(page, 'console')).toBeVisible();
  await id(page, 'speed').click();
  await id(page, 'speed').click();
}
/** Počká, až je na tahu člověk a nic neběží. */
async function ready(page: Page) {
  await expect.poll(async () => (await id(page, 'end').isVisible()) || (await id(page, 'ceremony').isVisible()) || ((await phase(page)) ?? 'busy') !== 'busy', { timeout: 30_000 }).toBe(true);
}
/** Odehraje jedno rozhodnutí člověka. Vrací false, když hra skončila. */
async function decide(page: Page, prefer: 'shaft' | 'archive' | 'main'): Promise<boolean> {
  await ready(page);
  if (await id(page, 'end').isVisible()) return false;
  if (await id(page, 'ceremony').isVisible()) { await id(page, 'next-shift').click(); await expect(id(page, 'ceremony')).toHaveCount(0); return true; }
  const tryClick = async (t: string) => {
    const b = id(page, t);
    if (!(await b.isVisible()) || !(await b.isEnabled())) return false;
    await b.click();
    return true;
  };
  switch (await phase(page)) {
    case 'duel': await id(page, 'duel-0').click(); break;
    case 'roll': for (const c of ['charge', 'magnet', 'backup']) if (await tryClick(`card-${c}`)) return true; await id(page, 'roll').click(); break;
    case 'assign': if (!(await tryClick('assign-1'))) await id(page, 'assign-0').click(); break;
    case 'branch': if (!(await tryClick(`branch-${prefer}`))) await id(page, 'branch-main').click(); break;
    case 'vault': await id(page, 'vault-1').click(); break;
    case 'interference': await id(page, 'pay').click(); break;
    case 'terminal': if (!(await tryClick('option-A'))) await id(page, 'option-B').click(); break;
    case 'action': if (!(await tryClick('module-servo'))) await id(page, 'end-turn').click(); break;
  }
  return true;
}

for (const [prefer, seed] of [['shaft', 11], ['archive', 12], ['main', 13]] as const) {
  test(`celá hra člověk proti botům, cesta: ${prefer}`, async ({ page }, info) => {
    test.setTimeout(400_000);
    await start(page, seed, { overseer: prefer === 'main', kol: 5 });
    let n = 0;
    while (await decide(page, prefer)) {
      if (++n === 14) await page.screenshot({ path: info.outputPath('uprostred.png') });
      expect(n).toBeLessThan(400);
    }
    await expect(id(page, 'winner')).not.toBeEmpty();
    await page.waitForTimeout(900);
    await page.screenshot({ path: info.outputPath('konec.png') });
    await id(page, 'again').click();
    await expect(id(page, 'round')).toHaveText('kolo 1');
  });
}

test('hod, přiřazení, zpět a znovu: kostky se nepřehodí', async ({ page }) => {
  await start(page, 21, { humans: [1], players: 2 });
  await expect(id(page, 'undo')).toBeDisabled();
  await id(page, 'roll').click();
  await expect(id(page, 'assign-0')).toBeVisible();
  const dice = async () => [await id(page, 'die-0').getAttribute('data-value'), await id(page, 'die-1').getAttribute('data-value')];
  const before = await dice();
  await expect(id(page, 'undo')).toBeDisabled();
  await id(page, 'assign-0').click();
  await ready(page);
  const energy = await id(page, 'energy-0').textContent();
  const moves = page.locator('.log p', { hasText: 'pohyb' });
  await expect(moves).toHaveCount(1);
  await id(page, 'undo').click();
  await expect(id(page, 'assign-0')).toBeVisible();
  await expect(moves).toHaveCount(0);
  expect(await dice()).toEqual(before);
  await expect(id(page, 'energy-0')).toHaveText('0');
  await id(page, 'redo').click();
  await expect(id(page, 'energy-0')).toHaveText(energy!);
  await expect(moves).toHaveCount(1);
});

test('kostky se zakutálí jednou za hod a jinak leží', async ({ page }) => {
  // Druhý hráč má na začátku 3 energie, takže může rovnou přetaktovat.
  await page.addInitScript(() => {
    const w = window as Window & { tumbles?: string[] };
    w.tumbles = [];
    document.addEventListener('animationstart', e => { if (e.animationName === 'digit') w.tumbles!.push(e.animationName); }, true);
  });
  const tumbles = () => page.evaluate(() => (window as Window & { tumbles?: string[] }).tumbles!.slice().sort());
  const pairs = (n: number) => Array(2 * n).fill('digit');
  await start(page, 21, { humans: [1], players: 2 });
  expect(await tumbles()).toEqual([]);

  // Celé tahy obou hráčů: hod, přetaktování, pohyb, rozcestí, pole i konec tahu.
  let rolls = 0, clocked = false, branched = false;
  for (let n = 0; n < 80 && !(rolls >= 4 && clocked && branched); n++) {
    await ready(page);
    const f = await phase(page);
    if (f === 'branch') branched = true;
    // Kdo kvůli rušení stojí, tlačítko nemá.
    const boost = id(page, 'overclock');
    if (f === 'assign' && await boost.isVisible() && await boost.isEnabled()) { await boost.click(); clocked = true; await ready(page); }
    if (f === 'roll') rolls++;
    if (f === 'roll') await id(page, 'roll').click(); else await decide(page, 'archive');
    await ready(page);
    expect(await tumbles(), `po kroku ${n} (${f})`).toEqual(pairs(rolls));
  }
  expect(clocked).toBe(true);
  expect(branched).toBe(true);

  // Zpět, znovu, pauza ani nastavení nic nehází.
  if (await id(page, 'undo').isEnabled()) { await id(page, 'undo').click(); await page.waitForTimeout(400); await id(page, 'redo').click(); }
  await id(page, 'pause').click();
  await expect(id(page, 'paused')).toBeVisible();
  await page.keyboard.press('p');
  await id(page, 'settings').click();
  await id(page, 'close').click();
  await page.waitForTimeout(600);
  expect(await tumbles()).toEqual(pairs(rolls));
});

test('kostka jde přetáhnout na pohyb i na energii', async ({ page }) => {
  await start(page, 21, { humans: [1], players: 2 });
  await id(page, 'roll').click();
  await expect(id(page, 'assign-0')).toBeVisible();
  const die = (await id(page, 'die-0').boundingBox())!, slot = (await page.locator('[data-slot=energy]').boundingBox())!;
  const other = Number(await id(page, 'die-0').getAttribute('data-value'));
  await page.mouse.move(die.x + die.width / 2, die.y + die.height / 2);
  await page.mouse.down();
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(id(page, 'energy-0')).toHaveText(String(Math.ceil(other / 2)), { timeout: 8000 });
});

test('větev jde zvolit i kliknutím na popisek v plánu', async ({ page }) => {
  await start(page, 11, { humans: [1], players: 2 });
  for (let n = 0; n < 40; n++) {
    await ready(page);
    if ((await phase(page)) === 'branch') break;
    await decide(page, 'main');
  }
  await expect(page.locator('.tag')).toHaveCount(3);
  await page.locator('.tag').filter({ hasText: 'Archiv' }).click();
  await expect(page.locator('.tag')).toHaveCount(0);
});

test('pauza zastaví boty a hra přežije obnovení stránky', async ({ page }) => {
  await start(page, 31);
  for (let n = 0; n < 12 && (await phase(page)) !== 'busy'; n++) await decide(page, 'main');
  await id(page, 'pause').click();
  await expect(id(page, 'paused')).toBeVisible();
  const snap = () => page.evaluate(() => localStorage.getItem('vypadek.save.v3'));
  const a = await snap();
  await page.waitForTimeout(1500);
  expect(await snap()).toBe(a);
  const round = await id(page, 'round').textContent();
  await page.reload();
  await id(page, 'resume').click();
  await expect(id(page, 'round')).toHaveText(round!);
  await ready(page);
  expect(await phase(page)).not.toBe('busy');
});

test('hot-seat čtyř lidí a ovládání klávesnicí', async ({ page }) => {
  await start(page, 41, { humans: [1, 2, 3], players: 4 });
  const seen = new Set<string>();
  for (let n = 0; n < 60 && seen.size < 4; n++) {
    await ready(page);
    seen.add((await id(page, 'console').getAttribute('data-player'))!);
    const f = await phase(page);
    if (f === 'busy') continue;
    await page.keyboard.press(f === 'roll' || f === 'action' ? 'Space' : '1');
    await page.waitForTimeout(150);
  }
  expect(seen.size).toBe(4);
});

test('přeskočení dožene tahy botů', async ({ page }) => {
  await start(page, 51, { players: 4 });
  for (let n = 0; n < 30 && (await id(page, 'round').textContent()) === 'kolo 1'; n++) {
    if (await id(page, 'skip').isEnabled()) await id(page, 'skip').click({ timeout: 1000 }).catch(() => {});
    else await decide(page, 'main');
  }
  await expect(id(page, 'round')).toHaveText('kolo 2');
});

test('délka hry jde zvolit a směna je vidět', async ({ page }) => {
  await page.goto('/');
  await id(page, 'length').selectOption('long');
  await id(page, 'start').click();
  await expect(id(page, 'shift')).toHaveText('Směna 1 ze 3');
  await expect(id(page, 'contract')).toHaveCount(2);
  expect(await page.locator('.shift-steps i').count()).toBeGreaterThan(18);
});

test('záznam hry jde stáhnout a obsahuje každý příkaz', async ({ page }) => {
  await start(page, 3, { kol: 4 });
  for (let i = 0; i < 4; i++) await decide(page, 'main');
  await ready(page);
  await page.keyboard.press('p');
  const line = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('vypadek.log.')).length);
  expect(line).toBe(1);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Nastavení' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), id(page, 'download-log').click()]);
  const text = await (await file.createReadStream()).toArray();
  const rows = Buffer.concat(text).toString().trim().split(String.fromCharCode(10)).map(l => JSON.parse(l));
  expect(rows[0].k).toBe('start');
  expect(rows.filter(r => r.k === 'cmd').length).toBeGreaterThanOrEqual(4);
  expect(rows.filter(r => r.k === 'error')).toEqual([]);
});

test('návod projde všechny kroky a rádce radí', async ({ page }) => {
  await page.goto('/?seed=4');
  await id(page, 'guide').click();
  for (let i = 0; i < 5; i++) await id(page, 'guide-next').click();
  await id(page, 'guide-done').click();
  await expect(id(page, 'guide-dialog')).toHaveCount(0);
  await id(page, 'start').click();
  await expect(id(page, 'advice')).toContainText('Rádce');
  await id(page, 'roll').click();
  await expect(page.locator('.lands').first()).not.toBeEmpty();
});

test('pravidla a nastavení jdou otevřít a zavřít', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Pravidla' }).click();
  await expect(id(page, 'rules-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'rules-dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nastavení' }).click();
  await id(page, 'reduced').check();
  await page.getByTestId('close').click();
  await expect(page.locator('html')).toHaveClass(/reduced/);
});

for (const [name, width, height] of [['mobil', 375, 812], ['tablet', 768, 1024], ['velký tablet', 820, 1180], ['notebook', 1280, 640], ['full hd', 1920, 1080]] as const) {
  test(`rozložení se vejde: ${name}`, async ({ page }, info) => {
    test.setTimeout(300_000); // k terminálu se dojde až po pár kolech a bez grafické karty to trvá
    await page.setViewportSize({ width, height });
    await page.goto('/?seed=11');
    await page.waitForTimeout(2800);
    await page.screenshot({ path: info.outputPath('uvod.png') });
    await id(page, 'start').scrollIntoViewIfNeeded();
    await id(page, 'start').click();
    await id(page, 'speed').click(); await id(page, 'speed').click();
    for (let n = 0; n < 60; n++) {
      await ready(page);
      const f = await phase(page);
      if (f === 'assign' && n < 4) { await page.waitForTimeout(900); await page.screenshot({ path: info.outputPath('kostky.png') }); }
      if (f === 'branch') break;
      await decide(page, 'main');
    }
    await page.waitForTimeout(1200);
    await page.screenshot({ path: info.outputPath('rozcesti.png') });
    for (const t of ['console', 'round', 'pause', 'settings', 'branch-main', 'branch-shaft']) {
      const b = (await id(page, t).boundingBox())!;
      expect(b.x, t).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, t).toBeLessThanOrEqual(width + 1);
      expect(b.y + b.height, t).toBeLessThanOrEqual(height + 1);
    }
    await page.getByTestId('branch-main').click();
    for (let n = 0; n < 60; n++) {
      await ready(page);
      if ((await phase(page)) === 'terminal' || await id(page, 'end').isVisible()) break;
      await decide(page, 'archive');
    }
    await page.waitForTimeout(4500);
    await page.screenshot({ path: info.outputPath('terminal.png') });
  });
}

test('funguje offline jako PWA', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Výpadek' })).toBeVisible();
  await id(page, 'start').click();
  await expect(id(page, 'roll')).toBeVisible();
});
test('telefon na šířku požádá o otočení', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, 11);
  await expect(id(page, 'turn-me')).toHaveCount(0);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(id(page, 'turn-me')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(id(page, 'turn-me')).toHaveCount(0);
});
test('denní výzva se spustí a běží šest kol ve směně', async ({ page }) => {
  await page.goto('/');
  await id(page, 'daily').click();
  await expect(id(page, 'console')).toBeVisible();
  await expect(page.getByText('z 18')).toBeVisible();
});

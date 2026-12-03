// End-to-end check in a real browser: one host and two guests in one browser
// (the "local" network, no server needed) join by room code and race.
// Run: python3 -m http.server 8000 &  then  npm run smoke
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

// KART_QUERY='' against `npm run local` exercises the real relay instead.
const URL = (process.env.KART_URL || 'http://localhost:8000') + '/' + (process.env.KART_QUERY ?? '?net=local');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 } });
const errors = [];
const open = async (name) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.goto(URL);
  return page;
};
const check = (ok, what) => { if (!ok) throw new Error('FAILED: ' + what); console.log('ok  ' + what); };

try {
  const host = await open('host');
  await host.getByText('Host a race').click();
  const code = (await host.locator('.code').first().textContent()).trim();
  check(/^[A-Z]{4}$/.test(code), `host got room code ${code}`);

  const guests = [];
  for (const racer of ['Peanut', 'Waddles']) {
    const g = await open(racer);
    await g.bringToFront(); // background tabs get no frames, and clicks wait for frames
    await g.getByRole('button', { name: racer }).first().click();
    await g.getByText('Join a race').click();
    await g.getByLabel('Room code').fill(code);
    await g.keyboard.press('Enter');
    await g.getByText('Waiting for the host').waitFor({ timeout: 5000 });
    guests.push(g);
  }
  await host.getByText('Peanut').first().waitFor();
  check(true, 'two guests joined the lobby');

  // With more than one track, the host picks the second and every guest's lobby shows it.
  const cards = host.locator('.tcard');
  if ((await cards.count()) > 1) {
    const second = cards.nth(1);
    const id = await second.getAttribute('data-id');
    await host.bringToFront(); // a background tab gets no frames
    await second.click();
    await host.locator(`.tcard[data-id="${id}"][aria-pressed="true"]`).waitFor({ timeout: 20000 });
    for (const g of guests) {
      await g.bringToFront();
      await g.locator(`.tcard[data-id="${id}"][aria-pressed="true"]`).waitFor({ timeout: 20000 });
    }
    check(true, `guests see the host's track choice (${id})`);
  } else check(true, 'only one track, no picker');

  await host.bringToFront();
  await host.getByText('Start race').click();
  for (const p of [host, ...guests]) await p.locator('.hud:not([hidden])').first().waitFor({ timeout: 30000 });
  check(true, 'everyone sees the race');

  await guests[0].bringToFront();
  await guests[0].waitForTimeout(9000); // countdown plus a few seconds of driving
  const place = await guests[0].locator('.hud').first().innerText();
  check(/[1-8](st|nd|rd|th)/.test(place), 'guest sees a race place');
  await guests[0].screenshot({ path: process.env.KART_SHOT || '/tmp/kart-smoke.png' });
  check(errors.length === 0, 'no browser errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally {
  await browser.close();
}

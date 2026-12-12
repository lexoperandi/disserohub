// Only for the isolated synthetic fixture in server/test/work-center-ui-server.ts.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = process.argv[2];
if (!url || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw new Error('Pass the synthetic fixture URL.');
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined) });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
context.setDefaultTimeout(12_000);
const errors = [];
context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
const page = await context.newPage();
const scenario = async name => {
  const response = await page.request.get(url + '/fixture/scenario?name=' + name);
  assert.equal((await response.json()).scenario, name);
};
const openHistory = async tab => {
  await tab.goto(url);
  const button = tab.locator('.ui-hist-btn');
  await tab.locator('.ui-hist-btn:not([aria-disabled="true"])').waitFor();
  await button.click();
  await tab.locator('.ui-hist__item').first().waitFor();
};
try {
  console.log('Browser', browser.version());
  const baseline = await (await page.request.get(url + '/fixture/counters')).json();
  assert.equal(typeof baseline.writes, 'number');
  await scenario('history');
  await openHistory(page);
  const star = page.getByRole('button', { name: 'Favoritar sessão · Conferir prazos' });
  await star.focus();
  await page.keyboard.press('Enter');
  const active = page.locator('.ui-hist__favs .ui-hist__fav[aria-pressed="true"]');
  await active.waitFor();
  assert.equal(await active.evaluate(el => document.activeElement === el), true);
  assert.equal(await page.locator('.ui-hist__item').count(), 2);
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('disserohub.history.favoriteIds')));
  assert.deepEqual(Object.keys(ids[0]).sort(), ['account', 'sessionId']);
  const search = page.locator('#ui-history input');
  await search.fill('parecer');
  assert.equal(await page.locator('.ui-hist__item').count(), 1);
  await search.fill('');
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await openHistory(mobile);
  const pinned = mobile.locator('.ui-hist__favs .ui-hist__fav');
  await pinned.waitFor();
  const rect = await pinned.boundingBox();
  assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= 390);
  await pinned.click();
  await active.waitFor({ state: 'detached' });
  await mobile.close();
  console.log('PASS keyboard, search, metadata minimization, persistence and two tabs at 1440 and 390px');
  await page.keyboard.press('Escape');
  await page.locator('.ui-sidebar .ui-agent').filter({ hasText: 'Ana' }).first().click();
  const drawerStar = page.locator('.ui-copy-row .ui-fav-star:visible');
  await drawerStar.click();
  await page.locator('.ui-copy-row .ui-fav-star[aria-pressed="true"]').waitFor();
  await openHistory(page);
  assert.match(await page.locator('.ui-hist__favs .ui-hist__item').innerText(), /Revisar parecer/);
  console.log('PASS same favorite in agent details and history');
  await page.keyboard.press('Escape');
  await page.locator('.ui-room__head').filter({ hasText: 'Projeto Aurora' }).first().click();
  const roomStar = page.locator('.ui-agent-slot').filter({ hasText: 'Ana' }).locator('.ui-fav-star');
  await roomStar.waitFor();
  assert.equal(await roomStar.getAttribute('aria-pressed'), 'true');
  await roomStar.click();
  await page.locator('.ui-agent-slot').filter({ hasText: 'Ana' }).locator('.ui-fav-star[aria-pressed="false"]').waitFor();
  for (const mode of ['restricted', 'demo']) {
    await scenario(mode);
    await page.goto(url);
    await page.locator('.ui-room__head').filter({ hasText: 'Projeto Aurora' }).first().click();
    await page.locator('.ui-agent-slot .ui-agent').first().waitFor();
    assert.equal(await page.locator('.ui-agent-slot .ui-fav-star:visible').count(), 0);
  }
  console.log('PASS room details, restricted access and demo');

  await scenario('empty');
  await page.goto(url);
  const close = page.getByRole('button', { name: 'Fechar aviso de escritório vazio' });
  await close.focus();
  await page.keyboard.press('Space');
  await close.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: /^Central de trabalho/ }).evaluate(el => el === document.activeElement), true);
  const rev = await page.evaluate(() => window.dissero.store.snapshot.rev);
  await scenario('empty');
  await page.waitForFunction(previous => window.dissero?.store.snapshot?.rev > previous, rev);
  assert.equal(await close.isVisible(), false);
  await scenario('basic');
  await page.locator('.ui-sidebar .ui-agent').filter({ hasText: 'Ana' }).first().waitFor();
  await scenario('empty');
  await close.waitFor();
  assert.equal((await (await page.request.get(url + '/fixture/counters')).json()).writes, baseline.writes);
  assert.deepEqual(errors, []);
  console.log('PASS empty office dismissal, focus and reset without writes');
} finally {
  await browser.close();
}

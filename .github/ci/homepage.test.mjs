import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const homepage = new URL('../../index.html?headless&skip#index', import.meta.url);

test('catalog links and keyboard navigation', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());

  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    await t.test(`${viewport.width}px viewport`, async (t) => {
      const page = await browser.newPage({ viewport });
      t.after(() => page.close());
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route(/^https?:/, (route) => route.abort());
      await page.goto(homepage.href);
      await page.locator('#layer-index.active').waitFor();
      const cards = page.locator('#idx-grid .idx-item');
      const names = await cards.locator('.idx-name').evaluateAll((links) =>
        links.map((link) => link.href.split('/').pop())
      );
      assert.ok(names.length > 0);
      assert.equal(new Set(names).size, names.length);
      assert.ok((await page.locator('.idx-head').innerText()).includes(`${names.length} PUBLIC REPOSITORIES`));

      for (const [i, name] of names.entries()) {
        const card = cards.nth(i);
        const link = card.locator('.idx-name');
        assert.equal(await link.getAttribute('href'), `https://github.com/Ferryyer/${name}`);
        assert.ok((await link.innerText()).includes(name));
        assert.equal(await card.locator('.idx-copy').count(), 1);
      }

      await page.keyboard.press('3');
      await page.locator('#layer-spot.active').waitFor();
      await page.keyboard.press('ArrowRight');
      const title = await page.locator('#spot-title').textContent();
      assert.equal(title, names[1]);
      assert.equal(await page.locator('#spot-link').getAttribute('href'),
        `https://github.com/Ferryyer/${title}`);
      assert.equal(await page.locator('#spot-copy').textContent(), `$ npx skills add Ferryyer/${title}`);
      await page.keyboard.press('h');
      await page.locator('#help-panel').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#help-panel').waitFor({ state: 'hidden' });
      await page.keyboard.press('5');
      await page.locator('#layer-coda.active').waitFor();
      assert.deepEqual(errors, []);
    });
  }
});

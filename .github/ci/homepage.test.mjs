import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const homepage = new URL('../../index.html?headless&skip#index', import.meta.url);

test('catalog links, clipboard controls and scene navigation', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());

  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await t.test(`${viewport.width}px viewport`, async (t) => {
      const page = await browser.newPage({ viewport, hasTouch: viewport.width < 600 });
      t.after(() => page.close());
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route(/^https?:/, (route) => route.abort());
      await page.addInitScript(() => {
        window.copied = [];
        window.followed = [];
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: async (text) => window.copied.push(text) },
        });
        document.addEventListener('click', (event) => {
          const link = event.target.closest('a');
          if (link) {
            event.preventDefault();
            window.followed.push(link.href);
          }
        }, true);
      });
      await page.goto(homepage.href);
      await page.locator('#layer-index.active').waitFor();
      await page.evaluate(() => document.fonts.ready);
      const hud = await page.locator('#hud-pills').boundingBox();
      const heading = await page.locator('.idx-head').boundingBox();
      assert.ok(hud.y + hud.height <= heading.y, 'controls must clear the catalog heading');
      assert.equal(await page.locator('.scene-layer:not(.active):not([inert])').count(), 0);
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
        const copy = card.locator('.idx-copy');
        if (viewport.width < 600) await copy.tap();
        else await copy.click();
      }
      assert.deepEqual(await page.evaluate(() => window.copied),
        names.map((name) => `npx skills add Ferryyer/${name}`));
      await cards.last().locator('.idx-name').click();
      assert.deepEqual(await page.evaluate(() => window.followed),
        [`https://github.com/Ferryyer/${names.at(-1)}`]);
      await page.locator('#btn-help').click();
      await page.locator('#help-panel').waitFor();
      await page.keyboard.press('Escape');

      await page.keyboard.press('3');
      await page.locator('#layer-spot.active').waitFor();
      await page.keyboard.press('ArrowRight');
      const title = await page.locator('#spot-title').textContent();
      assert.equal(title, names[1]);
      const panel = await page.locator('.spot-wrap').boundingBox();
      assert.ok(panel.y >= hud.y + hud.height && panel.y + panel.height <= viewport.height,
        'the spotlight controls must remain inside the viewport and clear the toolbar');
      assert.equal(await page.locator('#spot-link').getAttribute('href'),
        `https://github.com/Ferryyer/${title}`);
      assert.equal(await page.locator('#spot-copy').textContent(), `$ npx skills add Ferryyer/${title}`);
      await page.locator('#spot-tabs button').last().click();
      const selected = await page.locator('#spot-title').textContent();
      await page.locator('#spot-copy').press('Enter');
      assert.equal(await page.evaluate(() => window.copied.at(-1)),
        `npx skills add Ferryyer/${selected}`);
      await page.locator('#spot-link').press('Enter');
      assert.equal(await page.evaluate(() => window.followed.at(-1)),
        `https://github.com/Ferryyer/${selected}`);
      assert.equal(await page.locator('#layer-spot.active').count(), 1);
      await page.keyboard.press('h');
      await page.locator('#help-panel').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#help-panel').waitFor({ state: 'hidden' });
      await page.keyboard.press('5');
      await page.locator('#layer-coda.active').waitFor();
      await page.locator('#btn-replay').click();
      await page.waitForURL('**#motto');
      await page.locator('#stage').click({ trial: true });
      await page.locator('#btn-over').click();
      await page.locator('#over-panel button').nth(3).click();
      await page.locator('#layer-index.active').waitFor();
      assert.deepEqual(errors, []);
    });
  }
});

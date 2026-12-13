import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const homepage = new URL('../../index.html?headless&skip#index', import.meta.url);
const catalog = [
  'giwaxs-agent', 'battery-fast-charge-modeling', 'multica-pr-autopilot', 'PaperQuay',
  'gpu-queue', 'info-radar', 'macos-cleaner', 'session-reader', 'antigravity-auto-title',
  'sjtu-canvas-review', 'sjtu-calendar-sync', 'ees-stay-monitor-skill', 'qrwatch',
];
const releases = new Map([
  ['giwaxs-agent', 'v0.1.0'],
  ['battery-fast-charge-modeling', 'v0.4.0'],
  ['gpu-queue', 'v2.0.2023'],
  ['info-radar', 'v1.2.0'],
  ['session-reader', 'v0.3.1'],
  ['sjtu-canvas-review', 'v1.2.0'],
  ['sjtu-calendar-sync', 'v1.1.0'],
  ['ees-stay-monitor-skill', 'v1.1.0'],
  ['qrwatch', 'v0.2.1'],
]);
const downloads = [...releases.keys()];
const examples = [
  'battery-model --demo --check-input',
  'python3 radar.py --import-opml examples/subscriptions.opml',
  'python3 scripts/sjtu_calendar_sync.py --demo',
  'python3 -I -B scripts/check_window.py --demo',
  'python -m qrwatch --demo',
];

function commands(name) {
  const base = `npx skills add Ferryyer/${name}`;
  return name === 'sjtu-canvas-review'
    ? [`${base} --skill sjtu-canvas-review`, `${base} --skill sjtu-canvas-review-html`]
    : [base];
}

test('catalog links, clipboard controls and scene navigation', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());

  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 568, height: 320 },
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
      assert.ok(hud.x >= 0 && hud.x + hud.width <= viewport.width, 'toolbar stays inside viewport');
      if (viewport.width > 360) assert.ok(hud.x > 48, 'toolbar clears the corner avatar');
      assert.ok(hud.y + hud.height <= heading.y, 'controls must clear the catalog heading');
      assert.equal(await page.locator('.scene-layer:not(.active):not([inert])').count(), 0);
      const cards = page.locator('#idx-grid .idx-item');
      const names = await cards.locator('.idx-name').evaluateAll((links) =>
        links.map((link) => link.href.split('/').pop())
      );
      assert.deepEqual([...names].sort(), [...catalog].sort());
      const count = page.locator('#idx-count');
      assert.equal(await count.innerText(), `${names.length} PROJECTS · ${names.flatMap(commands).length} SKILLS`);
      const grid = page.locator('#idx-grid');
      assert.ok(await grid.evaluate(el => el.clientWidth === el.scrollWidth && el.clientHeight > 90));

      for (const [i, name] of names.entries()) {
        const card = cards.nth(i);
        const link = card.locator('.idx-name');
        assert.equal(await link.getAttribute('href'), `https://github.com/Ferryyer/${name}`);
        assert.ok((await link.innerText()).includes(name));
        const release = card.locator('.idx-release');
        assert.equal(await release.count(), Number(downloads.includes(name)));
        if (downloads.includes(name)) {
          assert.equal(await release.getAttribute('href'), `https://github.com/Ferryyer/${name}/releases/latest`);
          await release.click({ trial: true });
        }
        const buttons = card.locator('.idx-copy');
        const expected = commands(name);
        assert.equal(await buttons.count(), expected.length);
        for (const [n, command] of expected.entries()) {
          const copy = buttons.nth(n);
          assert.equal(await copy.getAttribute('title'), command);
          if (viewport.width < 600) await copy.tap();
          else await copy.click();
        }
      }
      assert.deepEqual(await page.evaluate(() => window.copied), names.flatMap(commands));
      await cards.last().locator('.idx-name').click();
      assert.deepEqual(await page.evaluate(() => window.followed),
        [`https://github.com/Ferryyer/${names.at(-1)}`]);
      // Typing letters, digits and spaces must not trigger global scene controls.
      await page.keyboard.press('/');
      const search = page.locator('#idx-filter');
      assert.equal(await search.evaluate(el => document.activeElement === el), true);
      await page.keyboard.type('opml h3');
      assert.equal(await search.inputValue(), 'opml h3');
      assert.equal(await page.locator('#idx-empty').isVisible(), true);
      assert.equal(await page.locator('#layer-index.active').count(), 1);
      assert.equal(await page.locator('#over-panel').isVisible(), false);
      assert.equal(await page.locator('#help-panel').isVisible(), false);
      assert.equal(await page.locator('#btn-sound').textContent(), 'M 静音');
      await search.fill('ＯＰＭＬ');
      assert.equal(await count.innerText(), '1 PROJECT · 1 SKILL');
      assert.match(await page.locator('.idx-item:visible .idx-name').innerText(), /info-radar/);
      await search.fill('字幕 html');
      assert.equal(await count.innerText(), '1 PROJECT · 2 SKILLS');
      assert.equal(await grid.evaluate(el => el.scrollTop), 0);
      await page.locator('#idx-lang').click();
      assert.match(await page.locator('.idx-item:visible .idx-desc').innerText(), /KaTeX/);
      assert.equal(await search.inputValue(), '字幕 html');
      await search.fill('inspire-queue');
      assert.match(await page.locator('.idx-item:visible .idx-name').innerText(), /gpu-queue/);
      await search.press('Escape');
      assert.equal(await search.inputValue(), '');
      assert.equal(await page.locator('.idx-item:visible').count(), names.length);
      assert.ok(await grid.evaluate(el => el.clientWidth === el.scrollWidth));
      await page.locator('#idx-lang').click();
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
      await page.locator('#btn-index').click();
      await page.locator('#layer-index.active').waitFor();
      await page.locator('#btn-over').click();
      await page.locator('#over-scenes button').nth(3).click();
      await page.locator('#layer-index.active').waitFor();
      assert.deepEqual(errors, []);
    });
  }
});

test('a missing or rejected clipboard leaves a selectable command and restores focus', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  const errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, route => route.abort());
  await page.goto(homepage.href);
  const prompt = page.locator('#cmd-dialog');
  const field = page.locator('#cmd-field');

  for (const deny of [true, false]) {
    await page.evaluate(reject => {
      const clipboard = reject ? { writeText: async () => { throw new Error('denied'); } } : undefined;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    }, deny);
    const button = page.locator('[title$="--skill sjtu-canvas-review-html"]');
    await button.click();
    await prompt.waitFor();
    const selected = await field.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
    assert.equal(selected, commands('sjtu-canvas-review')[1]);
    assert.ok(await field.evaluate(el => el.readOnly && el.scrollWidth === el.clientWidth));
    await page.keyboard.press('3');
    assert.equal(await page.locator('#layer-index.active').count(), 1);
    if (deny) await page.keyboard.press('Escape');
    else await prompt.locator('button').click();
    await prompt.waitFor({ state: 'hidden' });
    assert.ok(await button.evaluate(el => document.activeElement === el));
    await page.locator('#idx-lang').click();
  }
  await page.keyboard.press('3');
  await page.locator('#layer-spot.active').waitFor();
  await page.locator('#spot-copy').click();
  await prompt.waitFor();
  assert.equal(await field.inputValue(), commands('giwaxs-agent')[0]);
  assert.deepEqual(errors, []);
});

async function scenePage(t, viewport = { width: 1024, height: 768 }) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.route(/^https?:/, route => route.abort());
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    window.paints = 0;
    const fill = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.id === 'stage') window.paints++;
      return fill.apply(this, args);
    };
  });
  const url = new URL('../../index.html?headless', import.meta.url);
  await page.goto(url.href);
  return page;
}

async function paintsAfterFrames(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    for (let count = 0; count < 4; count++) await new Promise(requestAnimationFrame);
    return window.paints;
  });
}

test('reduced motion draws settled scenes on demand and responds to a preference change', async t => {
  const page = await scenePage(t);
  const stage = page.locator('#stage');
  const first = await paintsAfterFrames(page);
  assert.ok(first > 0);
  assert.deepEqual(await stage.evaluate(el =>
    [...el.getContext('2d').getImageData(0, 0, 1, 1).data]), [246, 244, 236, 255]);
  await page.mouse.move(260, 280);
  assert.equal(await paintsAfterFrames(page), first);
  await page.keyboard.press('ArrowRight');
  assert.ok(page.url().endsWith('#order'), 'no extra step to skip the intro');
  const second = await paintsAfterFrames(page);
  assert.ok(second > first);
  await page.setViewportSize({ width: 390, height: 844 });
  const resized = await paintsAfterFrames(page);
  assert.ok(resized > second);
  assert.equal(await paintsAfterFrames(page), resized);
  await page.keyboard.press('3');
  const spot = await paintsAfterFrames(page);
  assert.equal(await page.locator('#layer-spot.active').count(), 1);
  assert.equal(await page.locator('#layer-spot').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  await page.keyboard.press('ArrowRight');
  assert.ok((await paintsAfterFrames(page)) > spot);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const playing = await paintsAfterFrames(page);
  assert.ok((await paintsAfterFrames(page)) > playing);
  await page.keyboard.press('5');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#layer-coda.active').waitFor();
  const coda = await paintsAfterFrames(page);
  assert.equal(await paintsAfterFrames(page), coda);
  await page.locator('#btn-replay').press('Enter');
  assert.ok(page.url().endsWith('#motto'));
  const replay = await paintsAfterFrames(page);
  assert.equal(await paintsAfterFrames(page), replay);
  await page.keyboard.press('ArrowRight');
  assert.ok(page.url().endsWith('#order'));
});

test('spotlight tabs wrap locally with a single tab stop and an associated panel', async t => {
  const page = await scenePage(t, { width: 320, height: 568 });
  await page.keyboard.press('3');
  const tabs = page.getByRole('tablist', { name: '精选项目' }).getByRole('tab');
  assert.equal(await tabs.count(), 5);
  assert.ok(await tabs.evaluateAll(nodes =>
    nodes.every(tab => tab.getAttribute('aria-label').startsWith(tab.textContent))));
  const panel = page.getByRole('tabpanel');
  await tabs.first().focus();
  for (const [key, index] of [['ArrowLeft', 4], ['ArrowRight', 0], ['End', 4],
    ['Home', 0], ['ArrowRight', 1]]) {
    await page.keyboard.press(key);
    assert.ok(page.url().endsWith('#spotlight'));
    const selected = tabs.nth(index);
    assert.equal(await selected.getAttribute('aria-selected'), 'true');
    assert.ok(await selected.evaluate(el => el === document.activeElement));
    assert.equal(await selected.getAttribute('aria-controls'), await panel.getAttribute('id'));
    assert.equal(await panel.getAttribute('aria-labelledby'), await selected.getAttribute('id'));
    assert.equal(await page.locator('#spot-title').textContent(), catalog[index]);
    assert.deepEqual(await tabs.evaluateAll(nodes => nodes.map(n => n.tabIndex)),
      [0, 1, 2, 3, 4].map(i => i === index ? 0 : -1));
  }
  await page.keyboard.press('Tab');
  assert.ok(await panel.evaluate(el => el === document.activeElement));
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('#spot-copy').evaluate(el => el === document.activeElement));
  await page.keyboard.press('4');
  assert.equal(await page.locator('#layer-index.active').count(), 1);
  assert.ok(await page.locator('#stage').evaluate(el => el === document.activeElement));
});

test('overview keeps the current scene focused, the close button visible and the background inert', async t => {
  const page = await scenePage(t);
  await page.keyboard.press('4');
  for (let i = 0; i < 2; i++) {
    assert.ok(await page.locator('#idx-lang, .idx-copy').evaluateAll(nodes =>
      nodes.every(btn => btn.getAttribute('aria-label').includes(btn.textContent))));
    await page.locator('#idx-lang').click();
  }
  const open = page.locator('#btn-over');
  const modal = page.getByRole('dialog', { name: '章节总览' });
  const close = modal.locator('#over-close');
  const session = await page.context().newCDPSession(page);
  await session.send('Accessibility.enable');
  async function exposesSearch() {
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    return nodes.some(n => !n.ignored && n.role?.value === 'searchbox');
  }
  assert.ok(await exposesSearch());
  for (const [width, height] of [[320, 568], [568, 320], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await open.press('Enter');
    await modal.waitFor();
    assert.equal(await open.getAttribute('aria-expanded'), 'true');
    assert.ok(await modal.evaluate(el => el.matches(':modal')));
    assert.ok(await modal.locator('[aria-current="true"]').evaluate(el => el === document.activeElement));
    assert.equal(await exposesSearch(), false);
    assert.ok(await page.locator('#idx-filter').evaluate(el => {
      const before = document.activeElement;
      el.focus();
      return document.activeElement === before;
    }));
    await page.keyboard.press('Tab');
    assert.ok(await modal.evaluate(el => el.contains(document.activeElement)));
    const box = await close.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height < height && box.x + box.width <= width);
    assert.ok(await modal.locator('#over-scenes').evaluate(el => el.scrollWidth === el.clientWidth));
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    assert.ok(await exposesSearch());
    assert.equal(await open.getAttribute('aria-expanded'), 'false');
    assert.ok(await open.evaluate(el => el === document.activeElement));
  }
  await page.locator('#idx-lang').focus();
  await page.keyboard.press('o');
  await close.click();
  assert.ok(await page.locator('#idx-lang').evaluate(el => el === document.activeElement));
  await page.keyboard.press('h');
  assert.ok(await page.locator('#help-panel').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#idx-lang').evaluate(el => el === document.activeElement));
  await open.click();
  await modal.locator('#over-scenes button').nth(2).press('Enter');
  await page.locator('#layer-spot.active').waitFor();
  assert.equal(await modal.count(), 0);
});

test('downloads show official release links, prerequisites, examples and a versioned offline demo', async t => {
  const page = await scenePage(t, { width: 320, height: 568 });
  const url = new URL('../../index.html?headless#downloads/en', import.meta.url);
  await page.goto(url.href);
  const grid = page.locator('#idx-grid');
  const visible = grid.locator('.idx-item:visible');
  assert.equal(await page.locator('#idx-heading').textContent(), 'Downloads & demos');
  assert.equal(await page.locator('#layer-index').getAttribute('lang'), 'en');
  assert.equal(await page.locator('#idx-count').textContent(), '9 RELEASES · Check SHA256SUMS');
  assert.equal(await grid.locator('.idx-copy:visible').count(), 0);
  assert.deepEqual(await visible.locator('.idx-name').evaluateAll(links =>
    links.map(link => link.href.split('/').at(-1))), downloads);
  assert.deepEqual(await visible.locator('.idx-example').allTextContents(), examples);
  for (const [i, project] of downloads.entries()) {
    const card = visible.nth(i);
    const link = card.locator('.idx-release');
    const root = 'https://github.com/Ferryyer/' + project + '/releases/';
    const tag = releases.get(project);
    const sums = card.getByRole('link', { name: /SHA256SUMS/ });
    assert.equal(await link.getAttribute('href'), root + 'tag/' + tag);
    assert.ok((await link.textContent()).includes(tag));
    assert.ok((await link.getAttribute('aria-label')).includes(tag));
    assert.equal(await sums.getAttribute('href'), root + 'download/' + tag + '/SHA256SUMS');
    assert.equal(await sums.getAttribute('rel'), 'noopener');
    assert.ok((await sums.getAttribute('aria-label')).includes(project));
    assert.ok((await sums.getAttribute('aria-label')).includes(tag));
    await sums.click({ trial: true });
    assert.equal(await link.getAttribute('rel'), 'noopener');
    assert.ok(await card.locator('.idx-platform').isVisible());
    assert.ok((await card.locator('.idx-notes').innerText()).length > 20);
    await link.click({ trial: true });
  }
  const demo = page.getByRole('link', { name: /Demo ZIP/ });
  assert.equal(await demo.getAttribute('href'),
    'https://github.com/Ferryyer/sjtu-canvas-review/releases/download/v1.2.0/review-demo-1.2.0.zip');
  assert.equal(await demo.getAttribute('rel'), 'noopener');
  await demo.click({ trial: true });
  const preview = page.getByRole('link', { name: /Try lessons/ });
  assert.equal(await preview.getAttribute('href'), 'demos/sjtu-canvas-review/v1.2.0/index.html');
  assert.equal(await preview.getAttribute('hreflang'), 'zh-CN');
  assert.equal(await preview.getAttribute('rel'), 'noopener');
  await preview.click({ trial: true });
  for (const [width, height] of [[320, 568], [568, 320], [768, 1024], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    for (let i = 0; i < 2; i++) {
      assert.ok(await grid.evaluate(el => el.clientWidth === el.scrollWidth && el.clientHeight > 90));
      assert.equal(await page.locator('.idx-checksum:visible').count(), downloads.length);
      assert.deepEqual(await visible.locator('.idx-release').evaluateAll(links =>
        links.map(link => link.href.split('/').at(-1))), [...releases.values()]);
      assert.ok(await page.locator('.idx-head').evaluate(el => el.scrollWidth === el.clientWidth));
      assert.ok(await visible.evaluateAll(cards => cards.every(card => card.scrollWidth === card.clientWidth)));
      await page.locator('#idx-lang').click();
    }
  }
  const search = page.locator('#idx-filter');
  for (const [keyword, repo] of [['３．１４ zstd', 'session-reader'], ['macOS DMG', 'gpu-queue'],
    ['OPML ZIP', 'info-radar'], ['--check-input', 'battery-fast-charge-modeling'],
    ['v0.3.1', 'session-reader'], ['pyFAI wheel', 'giwaxs-agent'],
    ['--demo CalDAV', 'sjtu-calendar-sync'], ['--demo QR', 'qrwatch'], ['--demo EES', 'ees-stay-monitor-skill'],
    ['离线 六题', 'sjtu-canvas-review']]) {
    await search.fill(keyword);
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.locator('.idx-name').getAttribute('href'), 'https://github.com/Ferryyer/' + repo);
    assert.equal(page.url(), url.href);
    assert.equal(await grid.evaluate(el => el.scrollTop), 0);
  }
  await page.locator('#idx-lang').click();
  assert.ok(page.url().endsWith('#downloads'));
  assert.equal(await search.inputValue(), '离线 六题');
  assert.match(await visible.locator('.idx-notes').innerText(), /review-demo\/index\.html/);
  assert.equal(await page.getByRole('link', { name: /示例 ZIP/ }).count(), 1);
  assert.equal(await page.getByRole('link', { name: /在线试学/ }).count(), 1);
  await search.fill('PaperQuay');
  assert.equal(await visible.count(), 0);
  assert.ok(await page.locator('#idx-empty').isVisible());
  await search.press('Escape');
  assert.equal(await visible.count(), downloads.length);
});

test('language and download routes survive history navigation without putting searches in links', async t => {
  const page = await scenePage(t);
  await page.goto(new URL('../../index.html?headless#index/en', import.meta.url).href);
  const mode = page.locator('#idx-mode');
  const search = page.locator('#idx-filter');
  const count = page.locator('#idx-count');
  await search.fill('Canvas');
  assert.equal(await mode.getAttribute('href'), '#downloads/en');
  await mode.press('Enter');
  await page.waitForURL('**#downloads/en');
  await page.locator('.downloads .idx-demo:visible').waitFor();
  assert.equal(await search.inputValue(), 'Canvas');
  assert.equal(await count.innerText(), '1 RELEASE · Check SHA256SUMS');
  assert.equal(await mode.getAttribute('href'), '#index/en');
  await page.goBack();
  await page.locator('.idx-copy:visible').first().waitFor();
  assert.ok(page.url().endsWith('#index/en'));
  assert.equal(await count.innerText(), '1 PROJECT · 2 SKILLS');
  await page.goForward();
  await page.locator('.downloads .idx-demo:visible').waitFor();
  assert.equal(await search.inputValue(), 'Canvas');
  await page.reload();
  await page.locator('.downloads .idx-demo:visible').waitFor();
  assert.equal(await search.inputValue(), '');
  assert.equal(await count.innerText(), '9 RELEASES · Check SHA256SUMS');
  await page.locator('#btn-index').click();
  assert.ok(page.url().endsWith('#index/en'));
  assert.equal(await page.locator('.idx-copy:visible').count(), 14);
  assert.equal(await page.locator('.idx-example:visible, .idx-demo:visible, .idx-preview:visible, .idx-checksum:visible').count(), 0);
  assert.equal(await page.locator('.idx-release[href$="/latest"]:visible').count(), downloads.length);
  await page.evaluate(() => { location.hash = 'downloads/unsupported'; });
  await page.waitForURL('**#index/en');
  assert.equal(await page.locator('.idx-copy:visible').count(), 14);
});

test('download examples copy intact on small screens and retain manual fallback', async t => {
  const page = await scenePage(t, { width: 320, height: 568 });
  await page.goto(new URL('../../index.html?headless#downloads', import.meta.url).href);
  await page.evaluate(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => window.copied.push(text) },
    });
  });
  const examples = page.locator('.idx-example:visible');
  const copy = page.locator('.idx-example-copy:visible');
  assert.equal(await copy.count(), 5);
  for (const button of await copy.all()) await button.click();
  const commands = await examples.allTextContents();
  assert.deepEqual(await page.evaluate(() => window.copied), commands);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.locator('#idx-lang').click();
  await copy.last().press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Copy the example command' });
  await dialog.waitFor();
  const fallback = dialog.getByRole('textbox', { name: 'Example command' });
  assert.equal(await fallback.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), commands.at(-1));
  await page.keyboard.press('Escape');
  assert.ok(await copy.last().evaluate(el => el === document.activeElement));
  await page.locator('#idx-mode').click();
  await page.locator('.idx-copy:visible').first().waitFor();
  assert.equal(await copy.count(), 0);
});

const packagePage = new URL('../../index.html?headless&skip#downloads/en', import.meta.url);

test('every download lists only files from its pinned release', async t => {
  const page = await scenePage(t, { width: 320, height: 568 });
  await page.goto(packagePage.href);
  const files = JSON.parse(await page.locator('#release-files').textContent());
  assert.deepEqual(Object.keys(files).sort(), [...releases].map(([p, v]) => p + '/' + v).sort());
  const digests = new Set();
  for (const [name, tag] of releases) {
    const list = files[name + '/' + tag];
    const check = page.getByRole('button', { name: 'Download & check · ' + name + ' · ' + tag });
    assert.ok(list.length);
    for (const file of list) {
      assert.match(file.name, /^[a-zA-Z0-9_.+-]+\.(?:whl|zip|tar\.gz|dmg)$/);
      assert.ok(Number.isSafeInteger(file.size) && file.size > 0 && file.size <= 64 * 1024 * 1024);
      assert.match(file.sha256, /^[0-9a-f]{64}$/);
      assert.ok(!digests.has(file.sha256));
      digests.add(file.sha256);
    }
    await check.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Download & check' });
    await dialog.waitFor();
    assert.match(await dialog.getAttribute('aria-describedby'), /verify-help/);
    assert.equal(await dialog.locator('#verify-project').textContent(), name + ' · ' + tag);
    assert.deepEqual(await dialog.locator('code').allTextContents(), list.map(item => item.name));
    const base = 'https://github.com/Ferryyer/' + name + '/releases/download/' + tag + '/';
    assert.equal(await dialog.locator('#verify-checksum').getAttribute('href'), base + 'SHA256SUMS');
    const rows = dialog.getByRole('listitem');
    assert.equal(await rows.count(), list.length);
    for (const [i, file] of list.entries()) {
      const row = rows.nth(i);
      const link = row.getByRole('link', { name: 'Download ' + file.name, exact: true });
      assert.equal(await link.count(), 1);
      assert.equal(await link.getAttribute('href'), base + encodeURIComponent(file.name));
      assert.equal(await link.getAttribute('target'), '_blank');
      assert.equal(await link.getAttribute('rel'), 'noopener');
      await link.click({ trial: true });
      const digest = row.locator('samp');
      assert.ok(await digest.isHidden());
      const summary = row.locator('summary');
      assert.equal(await summary.textContent(), 'SHA-256 · ' + file.size.toLocaleString('en') + ' bytes');
      assert.ok((await summary.getAttribute('aria-label')).endsWith(file.name));
      await summary.press('Enter');
      assert.equal(await digest.innerText(), file.sha256);
      assert.ok(await digest.isVisible());
    }
    assert.ok(await dialog.locator('.verify-body').evaluate(d => d.scrollWidth === d.clientWidth));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await check.evaluate(button => button === document.activeElement));
  }
  assert.equal(digests.size, 15);
  await page.locator('#idx-mode').click();
  await page.locator('.idx-copy:visible').first().waitFor();
  assert.equal(await page.locator('.idx-verify:visible').count(), 0);
});

async function fixturePage(t) {
  // Exercise native Web Crypto with tiny synthetic files without contacting GitHub.
  const page = await scenePage(t, { width: 320, height: 320 });
  const source = await readFile(packagePage, 'utf8');
  const section = /(<script id="release-files" type="application\/json">)([\s\S]+?)(<\/script>)/;
  const groups = JSON.parse(source.match(section)[2]);
  const key = 'session-reader/' + releases.get('session-reader');
  groups[key] = ['abc', 'xyz'].map(text => ({
    name: 'synthetic-example-package-for-compact-screens-' + text + '.zip', size: 3, sha256: createHash('sha256').update(text).digest('hex'),
  }));
  const body = source.replace(section, (_, open, data, close) => open + JSON.stringify(groups) + close);
  await page.route('https://example.org/index.html*', route => route.fulfill({ contentType: 'text/html', body }));
  await page.goto('https://example.org/index.html?headless&skip#downloads/en');
  const check = page.getByRole('button', { name: /Download & check · session-reader/ });
  await check.press('Enter');
  const input = page.locator('#verify-input');
  const result = page.locator('#verify-result');
  const select = text => input.setInputFiles({
    name: 'personal-file.tmp', mimeType: 'application/octet-stream', buffer: Buffer.from(text),
  });
  const state = status => page.locator('#verify-result[data-state="' + status + '"]').waitFor({ state: 'attached' });
  return { page, check, input, result, select, state };
}

test('local verification ignores file names, checks size before reading and never sends the selection', async t => {
  const { page, select, state, input, result } = await fixturePage(t);
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.evaluate(() => {
    window.reads = 0;
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () { window.reads++; return read.call(this); };
  });
  await select('different size');
  await state('size');
  assert.equal(await page.evaluate(() => window.reads), 0);
  await select('abX');
  await state('mismatch');
  const pending = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose file' }).click();
  await (await pending).setFiles({ name: 'renamed', mimeType: 'text/plain', buffer: Buffer.from('xyz') });
  await state('match');
  assert.match(await result.innerText(), /xyz\.zip/);
  assert.ok(await result.evaluate(el => {
    const frame = el.closest('.verify-body').getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return box.top >= frame.top && box.bottom <= frame.bottom;
  }));
  assert.equal(await input.evaluate(element => element.files.length), 0);
  assert.doesNotMatch(await page.locator('#verify-dialog').innerText(), /personal-file|renamed/);
  assert.equal(await page.evaluate(() => window.reads), 2);
  assert.deepEqual(requests, []);
});

test('a late read cannot replace a newer result or outlive the dialog', async t => {
  const { page, select, state, result, check } = await fixturePage(t);
  await page.evaluate(() => {
    window.read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      return new Promise(resolve => { window.finish = () => resolve(window.read.call(this)); });
    };
  });
  await select('xyz');
  await state('busy');
  await page.evaluate(() => {
    window.deferred = window.finish;
    File.prototype.arrayBuffer = window.read;
  });
  await select('abc');
  await state('match');
  await page.evaluate(() => window.deferred());
  await paintsAfterFrames(page);
  assert.match(await result.innerText(), /abc\.zip/);

  await page.evaluate(() => {
    File.prototype.arrayBuffer = () => new Promise((resolve, reject) => {
      window.fail = () => reject(new Error('private path'));
    });
  });
  await select('abc');
  await state('busy');
  await page.keyboard.press('Escape');
  await check.press('Enter');
  await state('idle');
  await page.evaluate(() => window.fail());
  await paintsAfterFrames(page);
  assert.equal(await result.textContent(), '');
  await select('abc');
  await state('busy');
  await page.evaluate(() => window.fail());
  await state('error');
  assert.doesNotMatch(await result.innerText(), /private path/);
  await page.evaluate(() => { File.prototype.arrayBuffer = window.read; });
  await select('abc');
  await state('match');
});

test('manual checks remain available without Web Crypto and scene shortcuts stay in the background', async t => {
  const page = await scenePage(t, { width: 320, height: 320 });
  await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
  await page.goto(new URL('../../index.html?headless&skip#downloads', import.meta.url).href);
  const check = page.getByRole('button', { name: /下载与校验 · sjtu-canvas-review/ });
  await check.press('Enter');
  const dialog = page.getByRole('dialog', { name: '下载与校验' });
  await dialog.waitFor();
  assert.equal(await dialog.locator('#verify-choose').isVisible(), false);
  assert.ok(await dialog.locator('#verify-help').isHidden());
  assert.equal(await dialog.getAttribute('aria-describedby'), 'verify-project verify-result');
  assert.match(await dialog.getByRole('status').textContent(), /手动核对 SHA256SUMS/);
  const demo = dialog.getByRole('link', { name: '下载 review-demo-1.2.0.zip' });
  await demo.click({ trial: true });
  assert.equal(await dialog.locator('samp:visible').count(), 3);
  assert.ok(await dialog.locator('.verify-body').evaluate(d => d.scrollWidth === d.clientWidth));
  const sums = dialog.getByRole('link', { name: /SHA256SUMS/ });
  await sums.scrollIntoViewIfNeeded();
  await sums.click({ trial: true });
  const close = dialog.getByRole('button', { name: '关闭' });
  await close.click({ trial: true });
  for (const key of ['1', 'o', 'h', '/', 'ArrowRight']) await page.keyboard.press(key);
  assert.equal(new URL(page.url()).hash, '#downloads');
  assert.equal(await page.locator('dialog[open]').count(), 1);
  assert.ok(await dialog.isVisible());
  await page.evaluate(() => { location.hash = 'index/en'; });
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('.idx-copy:visible').first().waitFor();
  assert.equal(await page.locator('.idx-verify:visible').count(), 0);
});

test('the Chinese lesson preview works offline with local assets and separate practice state', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  const errors = [];
  const base = '/demos/sjtu-canvas-review/' + releases.get('sjtu-canvas-review') + '/';
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://example.test' || !url.pathname.startsWith(base)) {
      errors.push(url.href);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL('../..' + url.pathname, import.meta.url)) });
  });
  await page.goto('https://example.test' + base + 'index.html');
  const chapter = page.locator('.index-card a');
  assert.equal(await chapter.count(), 2);
  assert.equal(await page.locator('script').count(), 0);
  assert.equal(await page.locator('.demo-archive').getAttribute('href'),
    'https://github.com/Ferryyer/sjtu-canvas-review/releases/download/v1.2.0/review-demo-1.2.0.zip');
  await chapter.first().click();
  for (const [index, count] of [5, 7].entries()) {
    await page.locator('#quiz-score').filter({ hasText: /已答 0/ }).waitFor();
    assert.equal(await page.locator('main #sec-quiz article').count(), 3);
    assert.equal(await page.locator('math').count(), count);
    assert.equal(await page.locator('.katex-error').count(), 0);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => [...document.fonts].some(
      font => font.family.startsWith('KaTeX') && font.status === 'loaded'
    )));
    for (const width of [320, 540, 1024]) {
      await page.setViewportSize({ width, height: 760 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    const mastery = page.locator('[data-mastery]').first();
    assert.equal(await mastery.isChecked(), false);
    await mastery.check();
    const question = page.locator('[data-answer-index]').first();
    await question.locator('button').nth(Number(await question.getAttribute('data-answer-index'))).click();
    assert.match(await question.locator('.quiz-feedback').innerText(), /回答正确/);
    await page.locator('#print-with-answers').check();
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#print-answer-key').isVisible(), true);
    assert.equal(await question.locator('.quiz-feedback').isVisible(), false);
    await page.emulateMedia({ media: 'screen' });
    assert.equal(await page.locator('#print-answer-key').isVisible(), false);
    await page.getByRole('link', { name: index ? /上一讲/ : /下一讲/ }).click();
  }
  assert.ok(await page.locator('[data-mastery]').first().isChecked());
  await page.getByRole('link', { name: '课程目录', exact: true }).click();
  assert.equal(await chapter.count(), 2);
  assert.deepEqual(errors, []);
});

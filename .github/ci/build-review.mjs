// Run manually with the reviewed, extracted review-demo folder as the argument.
// Input checksums are from the v1.2.0 release, before running any of its scripts.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const version = 'v1.2.0';
const pages = {
  'index.html': '6064ae5c75206fb7e442995b35b60745f805009ffc5f3c6720d3e212f267c8a5',
  '01-weighted-mean/review.html': 'bd8776fc73a461d6f42613036eed4ede8a854010f58435f7e2b2e6e27b346f94',
  '02-median/review.html': 'a7c9bd2c5b0b37b9ab88cf1eaec0daa9f806403458c575f5b643504222c4d0e4',
};
const notices = {
  'LICENSE': '35b204e212027d2d7fb65c8acb97dbd3be48ce43b80501fff78221ff229d83a8',
  'katex/LICENSE': '766ccc1f306c885aa45542a9846bbd0a505b27a0374f146778171c2254ce18e3',
  'katex/OFL.txt': 'f4e2efc069df54c1025af3f99523f9159340b102a5eb9f54b50e8db83af9cb87',
};
assert.ok(process.argv[2], 'Expected path to the extracted review-demo folder');
const source = resolve(process.argv[2]);
const destination = fileURLToPath(new URL('../../demos/sjtu-canvas-review/' + version + '/', import.meta.url));
const archive = 'https://github.com/Ferryyer/sjtu-canvas-review/releases/download/' +
  version + '/review-demo-' + version.slice(1) + '.zip';

async function checkedText(name, expected) {
  const bytes = await readFile(join(source, name));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, name);
  return bytes.toString('utf8');
}

const files = new Map();
function add(name, content) {
  if (files.has(name)) assert.deepEqual(files.get(name), content, name);
  files.set(name, content);
}

for (const [name, digest] of Object.entries(notices)) {
  add(name, await checkedText(name, digest));
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [i, [name, digest]] of Object.entries(pages).entries()) {
    const html = await checkedText(name, digest);
    const mainScript = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
    const math = mainScript.slice(0, mainScript.indexOf('\n}') + 2);
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await page.route(/^https?:/, route => route.abort());
    // Run just the bundled math renderer. Leave mastery and quiz state untouched.
    await page.setContent(html.slice(0, html.indexOf('<script>')) + '</body></html>');
    await page.evaluate('(() => {' + math + '\nrenderReviewMath(); })()');
    assert.equal(await page.locator('math').count(), [3, 5, 7][i]);
    assert.equal(await page.locator('.katex-error').count(), 0);
    const styles = await page.locator('head style').allTextContents();
    const css = styles[0].replace(/data:font\/woff2;base64,([\w+/=]+)/g, (_, encoded) => {
      const font = Buffer.from(encoded, 'base64');
      const path = 'fonts/' + createHash('sha256').update(font).digest('hex').slice(0, 16) + '.woff2';
      add('katex/' + path, font);
      return path;
    });
    assert.equal([...files.keys()].filter(x => x.endsWith('.woff2')).length, 20);
    add('katex/katex.css', css.replaceAll('}', '}\n').trimEnd() + '\n');
    add('review.css', styles[1].trim() + '\n');
    if (i) {
      const script = mainScript.slice(mainScript.indexOf('function readStorage'))
        .replace('  renderReviewMath();\n', '');
      assert.ok(script.startsWith('function readStorage') && !script.includes('renderReviewMath'));
      add('review.js', script.trim() + '\n');
    }
    const body = await page.evaluate(() => {
      document.querySelector('#math-fallback').remove();
      return document.body.innerHTML.trim().replace(/[ \t]+$/gm, '');
    });
    await page.close();

    const base = i ? '../' : '';
    const previous = '<a href="../01-weighted-mean/review.html">← 上一讲</a>';
    const next = '<a href="../02-median/review.html">下一讲 →</a>';
    const links = i
      ? '<a href="../index.html">课程目录</a>' + (i === 1 ? next : previous)
      : '<a href="../../../#downloads">← 工具下载</a>';
    const title = html.match(/<title>(.*?)<\/title>/)[1].replace(' · 课程复习', '');
    const lead = i ? '' : '<p class="demo-intro">两讲六题，用虚构数据练习加权平均数和中位数。选一讲即可答题或打印。掌握进度保存在当前浏览器。</p>';
    const content = body.replace('</h1>', '</h1>' + lead);
    add(name, `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="SJTU Canvas Review 中文体验课，使用虚构数据练习加权平均数与中位数，含分步例题、自测和可打印参考答案。">
<link rel="canonical" href="https://ferryyer.github.io/demos/sjtu-canvas-review/${version}/${i ? name : ''}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; base-uri 'none'">
<title>${title}${i ? ' · 数据里的直觉' : ''}</title>
<link rel="stylesheet" href="${base}katex/katex.css">
<link rel="stylesheet" href="${base}review.css">
<link rel="stylesheet" href="${base}demo.css">
${i ? '<script src="../review.js" defer></script>' : ''}
</head>
<body class="${i ? 'demo-lesson' : 'demo-index'}">
<nav class="demo-links" aria-label="体验课导航">
  ${links}
  <a class="demo-archive" href="${archive}">离线 ZIP ↓</a>
</nav>
${content}
<footer class="demo-footer">
  ${i ? '<a href="../index.html">体验课目录</a>' : '<a href="../../../#downloads">工具下载</a>'}
  <a href="https://github.com/Ferryyer/sjtu-canvas-review/tree/${version}">SJTU Canvas Review · ${version}</a>
</footer>
</body>
</html>
`);
  }
} finally {
  await browser.close();
}
for (const [name, data] of files) {
  const path = join(destination, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

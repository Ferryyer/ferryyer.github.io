# Statistics lesson preview

The [Chinese course](../../demos/sjtu-canvas-review/v1.2.0/index.html) comes from [SJTU Canvas Review v1.2.0](https://github.com/Ferryyer/sjtu-canvas-review/releases/tag/v1.2.0). Both lessons use fictional data. Readers can work through six questions and print with a separate answer sheet. Mastery and highlights are stored in the browser for each page path.

## Rebuild locally

1. Download the release demo ZIP and verify it against the release checksum list. Its SHA-256 is `1c4ed5dae97318dce457432515f40a3da3eb82fad83dc38c9f61bc9f9a02b433`. Extract it outside this checkout.
2. From this directory, install the pinned dependencies with `npm ci --ignore-scripts`. Run `npx --no-install playwright-core install --only-shell chromium` or set `CHROMIUM_PATH` to a local executable.
3. Run `node build-review.mjs /path/to/review-demo` with the extracted directory. Inspect the generated changes and run `npm test`.

The builder checks the source pages and notices before use, renders formulas with the bundled KaTeX 0.19.1 in an offline browser and keeps the resulting MathML. The site serves static HTML, the original lecture controls, shared styles and unmodified WOFF2 bytes. Only the extra navigation styles in `demo.css` are maintained by hand. A new release requires reviewing the source hashes, the print and quiz behavior, and the public download data.

Licenses are included for [the lessons and compiler](../../demos/sjtu-canvas-review/v1.2.0/LICENSE), [KaTeX](../../demos/sjtu-canvas-review/v1.2.0/katex/LICENSE) and [the fonts](../../demos/sjtu-canvas-review/v1.2.0/katex/OFL.txt).

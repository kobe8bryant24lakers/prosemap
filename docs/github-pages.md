# Product page maintenance

The GitHub Pages site is an introduction to ProseMap, separate from the Tauri
application. It is static HTML, CSS and JavaScript; it does not load the editor,
send model requests, collect analytics or require a frontend build.

## Source

- [English page](../website/index.html)
- [Simplified Chinese page](../website/zh/index.html)
- [Styles](../website/assets/site.css) and [interactions](../website/assets/site.js)
- [Chart](../website/assets/chart.svg) and [harbour plan](../website/assets/harbour.svg), drawn by [draw-charts.mjs](../scripts/draw-charts.mjs)
- [Typeface](../website/assets/fonts/), Hanken Grotesk under the [SIL Open Font License](../website/assets/fonts/OFL.txt)
- [English example](../website/assets/launch-plan.md) and [Chinese example](../website/assets/launch-plan.zh-CN.md)
- [Where the pictures come from](marketing-assets.md)

Keep both language pages and both READMEs in sync when updating capabilities,
download links, version labels and platform availability. Downloads deliberately
target a specific preview version: GitHub's `releases/latest` can skip prereleases.
Verify the actual release assets before changing links.

## Preview

From the repository root, using Python 3:

```bash
python3 -m http.server 4174 --bind 127.0.0.1 --directory website
```

Open the loopback URL printed by the server. The Chinese page is at `/zh/`.

[website.spec.ts](../tests/e2e/website.spec.ts) opens both pages in Chromium and
WebKit under the `/prosemap/` address prefix. It checks that everything loads from
the site itself, the outline, links and anchors, one version in all downloads, the
slider between the light and dark look, the picture viewer with its keys, the page
without JavaScript, and widths from 320 to 1920 pixels:

```bash
npx playwright test website.spec.ts
```

Look at both languages yourself as well, on a wide window and a phone, and with
reduced motion. Nothing may cover a text, and the islands on the chart must stay
clear of the words on it. Downloads and links to GitHub are not opened by the test.

All shipped assets are local. Relative asset links support the `/prosemap/`
project prefix. If the repository or hosting address changes, update canonical,
alternate-language and social metadata in both HTML pages and product-page links
in both READMEs.

## Deployment

The site is published from the root of the `gh-pages` branch. Keep `website/` on
`main` as the editable source; export that directory after merging a site update.
The included `.nojekyll` file lets GitHub serve the static files directly.

With a clean checkout of the updated `main` branch, prepare the publishing branch:

```bash
git fetch origin
git subtree split --prefix=website -b pages-publication main
```

Inspect every outgoing commit, its author and committer, the complete diff and
changed images on `pages-publication`, following the publication requirements
below. Compare with `origin/gh-pages` when it exists; review the whole branch for
the first publication. Only after that inspection is clean, publish:

```bash
git push origin pages-publication:gh-pages
git branch -D pages-publication
```

For the initial setup, select **Settings → Pages → Build and deployment → Source
→ Deploy from a branch**, then choose **gh-pages** and **/(root)**. Later pushes
to that branch update the site. See [GitHub's publishing-source guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

Check the Pages deployment result and both public language pages after each
publication. This branch-based deployment does not require a custom Actions
workflow or a local frontend build.

Before public pushes, follow [the repository's publication requirements](../AGENTS.md):
inspect the complete outgoing commit range, metadata, text and images for private
information. Keep raw captures, logs and audit details under ignored `outputs/`.
Only curated product images and synthetic examples belong in `website/`.
Documentation publication does not create or validate a new desktop release.

## Refresh screenshots

Build and serve the actual production frontend:

```bash
npm run build
npm run preview -- --port 1422
```

In another terminal:

```bash
node --experimental-strip-types scripts/capture-marketing.mjs
```

The script uses the existing Playwright installation and synthetic native IPC
helpers, and writes PNG captures into ignored `outputs/marketing/`. It never uses a
real API key or calls a model service. Add names such as `canvas` or `kinds` to
repeat only those. Then capture the two people writing together, and look at every
picture before it goes on the page:

```bash
node --experimental-strip-types scripts/capture-shared-writing.mjs
node scripts/publish-captures.mjs
node scripts/capture-social.mjs
```

`publish-captures.mjs` needs `cwebp`. It converts all captures, replaces the
pictures of the page and records their origin in
[pictures.json](../website/assets/pictures.json); give it the commit the frontend was
built from if that is not the current one. If a picture changes its shape, update its
`width` and `height` in both pages; the test above compares them.
`capture-social.mjs` photographs the finished page for the card that chat apps show.
Update [the asset record](marketing-assets.md) too.

Keep the simulation disclosure visible in both READMEs and both product pages.

# Color Tiles

Hugo source for `https://colortilesgame.github.io/`. Phase B (steps 22 to 24) is in the repo: Slide with 30 levels and a solver, a guide page for every level, four more guides, offline play (PWA), Sprint 60 and Endless. Details and the manual checks that remain are in `docs/pasca-launch.md`. Weeks 1 to 4 are done: foundation, required pages, CI, the engine, three playable modes (Classic, Zen with Undo, Daily with streak), tutorial, share, settings, sound and haptics, and the launch content (home page text, FAQ, three guides, press kit, schema, IndexNow). What is left before launch is manual: `docs/launch-checklist.md` and `docs/uji-perangkat.md`.

## Requirements

- Hugo 0.170.1
- Node 22 or later
- Git

## Run locally

```bash
git init -b main        # once; needed because enableGitInfo is on
git add -A && git commit -m "Week 1 foundation"
npm install             # commit the package-lock.json it creates
hugo server             # http://localhost:1313/
```

Run the gates the same way CI does:

```bash
npm run lint
npm test                # engine, session and 10,000-seed tests
npm run build
npm run check
npm run check:launch    # the same checks, plus the pre-launch ones (real contact email)
npm run lighthouse      # needs Chrome
npx playwright install chromium firefox webkit   # once
npm run test:e2e        # plays the built site in all three browsers, plus long-task and axe checks (needs `npm run build` first)
```

`npm run levels:check` replays the stored solution of every Slide level. `npm run levels` rebuilds all 30 levels and their pages (about a minute); it changes the levels, so do it only on purpose. `BROWSERS=chromium npm run test:e2e` runs a single browser. `SITE_DIR=path` tests another build folder.

## Game code

| File | Role |
| --- | --- |
| `docs/aturan-color-tiles.md` | The locked rules. Change this first, then the code |
| `assets/games/color-tiles/js/engine.js` | Pure engine: seeded PRNG, board generator, taps, score, combo, refill, hint, wild, replay, snapshot/restore |
| `assets/games/color-tiles/js/modes.js` | Mode table (Classic, Zen, Daily, Sprint 60, Endless) and `Session` (owns the clock and Undo; no DOM) |
| `assets/games/color-tiles/js/slide.js` | Pure Slide engine: sliding, groups, sticky tiles, `SlideRun` (Undo, stars), exact and beam solver |
| `assets/games/color-tiles/js/slide-game.js` | Slide controller: loads the level list, drives the view, saves progress |
| `data/levels/color-tiles.json` | The 30 levels with solutions and walkthrough steps. The game gets a trimmed copy built by `_partials/games/color-tiles/levels-json.html` |
| `scripts/gen-levels.mjs` | Builds and verifies the levels and their pages in `content/levels/` |
| `static/sw.js` | Service worker for offline play |
| `assets/games/color-tiles/js/daily.js` | Pure Daily helpers: UTC days, countdown, streak, share text |
| `assets/games/color-tiles/js/{render,input,store,main}.js` | DOM, pointer and keyboard (arrows and WASD), local storage, wiring |
| `assets/games/color-tiles/js/{fx,tutorial}.js` | Sound and haptics; the first-visit tutorial |
| `tests/` | Unit tests, golden board hashes, content tests (`content.test.mjs`) and the Playwright tests in `tests/e2e/` |
| `scripts/indexnow.mjs` | Sends the live sitemap URLs to IndexNow after a deploy |
| `scripts/sim.mjs` | Bot simulation used to calibrate the star thresholds (`node scripts/sim.mjs 300 endless` for one mode) |

If you change a rule on purpose, run `npm run golden` and commit the new `tests/golden/board-hashes.json`. That changes every Daily board.

## Deploy

1. Create a **public** repository named exactly `colortilesgame.github.io` under the `colortilesgame` account.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Push `main`. The deploy workflow runs every gate before it publishes.
4. In **Settings > Pages**, turn on **Enforce HTTPS** if it is not already on.
5. Open a pull request once so GitHub learns the check name. Then protect `main` and require the `verify` check.
6. Check the live site: `curl -I https://colortilesgame.github.io/`
7. Run PageSpeed Insights (mobile) on the live homepage. Week 1 passes at 100 in all four categories.

## Content

| Where | What |
| --- | --- |
| `content/_index.md` | Home page text and the `faq:` list. The list feeds both the visible FAQ (`{{< faq >}}`) and the FAQPage JSON-LD |
| `content/guides/` | Three guides. `weight` sets the order. Guide cards on the home page list them automatically |
| `content/press.md` | Press kit, linked from the footer |
| `layouts/_shortcodes/board-diagram.html` | Small labelled board pictures for the text. `grid` lists the rows separated by a vertical bar, `hit` lists the outlined tiles as `row,col` pairs |
| `content/levels/` | `_index.md` and 30 generated pages (`level-N.md`, front matter only). The text comes from `data/levels/color-tiles.json` through `layouts/levels/page.html` |
| `layouts/guides/page.html` | Guide layout: breadcrumb, dates, related links. Article JSON-LD is in `_partials/head/schema.html` |

When a rule in `docs/aturan-color-tiles.md` changes, update the numbers in the home page and the guides. `tests/content.test.mjs` checks the main ones against `engine.js`.

## Before launch

Follow `docs/launch-checklist.md`. In short:

- Set `params.contactEmail` in `hugo.toml`. `npm run check:launch` fails until you do.
- Have the Privacy, Terms and Cookie pages reviewed. They are drafts.
- Check the "Color Tiles" name and trademark status.
- Play every tip in the guides once. The Editorial Policy says advice is tested.
- Test on real devices with `docs/uji-perangkat.md`.
- Add press screenshots (none are included).

## Differences from the plan

| Topic | Change | Reason |
| --- | --- | --- |
| Config | `locale`, `[pagination]` | Old keys are deprecated |
| Config | No `canonifyURLs` | Templates already emit absolute URLs where needed |
| Config | Taxonomies off | Avoids thin tag pages |
| Templates | `home.html`, `page.html`, `_partials/` | Current Hugo template system |
| Robots | `layouts/robots.txt` only | One source for the sitemap address |
| CSP | Hash for the theme script | A plain `script-src 'self'` blocks it |
| Colors | Separate link color, darker focus and some tile colors in light mode | Contrast |
| CSS | Prose styles in the core bundle | The homepage uses them too |
| Lighthouse | No `preset`; SEO not asserted on 404 | `mobile` is not a preset; 404 is `noindex` |
| Deploy | Calls CI first | A direct push cannot skip the gates |
| Analytics | Not added | Deferred until after the MVP |
| Board size | Daily is always 8×10. Classic and Zen use 10×8 on wide screens, not 14×9 | Same Daily for everyone; 14 columns make tiles about 33 px |
| Game rules | Written down in `docs/aturan-color-tiles.md` | Closes the open questions on Hint cost, power-ups in Daily and refill |
| Game boot | Starts after first paint, in small tasks | Keeps long tasks and TBT near zero |
| Tutorial | Opens on the first tap on the board, not at load | A dialog that appears after load can become the LCP element |
| Zen scores | Not saved as a best score; no stars, no Share | Unlimited Undo makes the number meaningless |
| Daily attempt | Used at the first accepted tap; later runs are practice | Stops restarting a bad run; the board is identical, so seeing it first gives nothing new |
| Themes | Light and dark only (header toggle from week 1) | The 4-theme set in rencana 11 is phase 2 |
| Large tiles option | Not built in week 3 | Decide after the real-device tests in week 4 |
| Guides | `layouts/guides/page.html`, `_shortcodes/`, `_markup/render-link.html` | Current Hugo template system; the link hook adds `rel="noopener"` to external links |
| Home page schema | WebApplication and FAQPage on `/`; Article on guides | Plan 7.3 |
| FAQ | Eight questions, written in front matter | One list for the page and the schema |
| Press kit | `/press/`, no screenshots yet | Needs the live site to capture |
| IndexNow | Key file in `static/`, a deploy step with `continue-on-error` | A ping must not fail a deploy |
| Lighthouse | Guides, `/guides/`, `/press/` added | Plan 16 asks for 100 on guides and static pages |
| Slide levels | Random boards proven by a solver, not a reverse generator | Slides and clears cannot be reversed uniquely. Levels 1 to 14 are exact (shortest solution); 15 to 30 use beam search and say so on the page |
| Level data | The single source is `data/levels/color-tiles.json`; the game fetches a trimmed copy (no solutions) built by a partial | Keeps the file the game downloads small and does not ship the answers |
| Endless | Every correct tap refunds time, and the refund shrinks | The first design (a stuck board ends the round) scored the same as Daily |
| Sprint 60 | A wrong tap costs 50 points, not time; no Hint | Rencana: "no time penalty, point penalty" |
| Service worker | A plain `static/sw.js`; pages use the network first, not stale-while-revalidate | New HTML could meet a script that is not cached yet and fail offline |
| Mode tabs | Six tabs in two rows on every screen | Fixed in the HTML, so no layout shift |
| Level pages | Linked from `/levels/` and the footer, not the header | The header has no room for a third link at 320 px |
| Tests | Plain `playwright` library on `node:test`, not `@playwright/test` | One runner for unit and browser tests |

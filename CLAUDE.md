# Schatkaart — CLAUDE.md

Phone-first Pokémon card scanner (camera → edge detection → OCR → pick the exact print → price; "pile" for yard sales, "collection" for sorting). Live: https://schatkaart.julietous.workers.dev. User-facing docs and changelog: `README.md` (English). Fan project; card data/prices from TCGdex.

## Purpose and customer needs

Draft of 30 Dec 2026, inferred from the docs; not yet confirmed by the owner or tested with users. A change should serve the goal or a need below. If it does not, say so before building it. If it touches "Not for", ask first.

- **Goal:** tell someone what a Pokémon card is worth while they are holding it.
- **Customer:** yard-sale buyers with a stack of cards; collectors sorting at home.
- **Needs:** speed; the exact print; an honest total; use on a phone with a weak connection.
- **Not for:** storing photos or readable collections on a server, or adding up different currencies.

## Commands (run from `apps/schatkaart`)

| Task | Command |
| --- | --- |
| Dev server (Worker + local KV) | `npm run dev` → http://127.0.0.1:8792 |
| Static only, no sync | `python -m http.server 8124 --bind 127.0.0.1 --directory site` |
| All tests | `npm test` (Playwright starts its own `wrangler dev` on port 8792 — stop `npm run dev` first, `reuseExistingServer` is false) |
| One layer | `npm run test:api` / `test:logic` / `test:ui` (ui = `chromium` + `mobile`, mobile runs only tests tagged `@mobile`) |
| Refresh second card source | `node scripts/build-extra-cards.mjs` → `site/data/extra-cards.json` |
| Refresh TCGplayer backup prices | `node scripts/update-backup-prices.mjs` → `site/data/tcgplayer-prices.json` (TCGCSV blocks Workers, so this runs locally) |
| Deploy | `npx wrangler deploy` from this folder (KV namespace `SYNC` already created; id in `wrangler.jsonc`) |

No build step: `site/` is served as-is (plain ES modules, no bundler). Camera needs localhost or HTTPS.

## Architecture

- `src/worker.js` — Cloudflare Worker. `/api/*` always reaches the Worker first (`run_worker_first`); everything else is a file from `./site`, and unknown addresses get `site/404.html` with status 404. API: `GET /api/health`, and `GET|PUT|DELETE /api/sync/<sha256 hex>` storing `{rev, updatedAt, box:{iv,ct}}` in KV key `c:<hash>`. PUT needs `baseRev` == current rev (else 409 `conflict`), max 8 MB (413). The Worker never sees the sync code or plaintext.
- `site/js/app.js` — UI, routing, state, sheets/dialogs, pile/collection, profiles, settings (large single file).
- `detect.js` — live card-edge detection (scanline edge points, RANSAC per side, corners) + perspective warp. Debug page: `test/detect.html`, fixture photo in `test/fixtures/`.
- `recognize.js` — Tesseract.js (from cdn.jsdelivr.net) OCR of collector number + name, matched to the local card index; image comparison ranks candidates / groups same-art prints.
- `catalog.js` — TCGdex card list (≈24k EN cards, cached in IndexedDB, refreshed every few days) + card details with Cardmarket EUR / TCGplayer USD prices; TCG Pocket sets excluded. Falls back to `data/tcgplayer-prices.json` and enriches with `data/extra-cards.json`.
- `db.js` — IndexedDB (kv + items per profile). `sync.js` — AES-GCM encryption in browser, random 20-char code, merge. `camera.js`, `mascot.js` (Schatje), `util.js`.
- `site/sw.js` — service worker: network-first app shell, cache-first for CDN/fonts/TCGdex images. **Bump `SHELL` (and `RUNTIME` if runtime caching changes) when shell files change**, and keep `FILES` in sync with `site/js/*`.

## Tests

Playwright + TypeScript in `tests/` (`api`, `logic`, `ui`, `formats`; 111 tests). The webServer wipes `.wrangler/test-state` and runs `wrangler dev --persist-to .wrangler/test-state`, so tests never touch real KV. TCGdex and the extra-card source are faked via `page.route` in `tests/support/tcgdex.ts` with fixtures in `tests/fixtures/tcgdex/`. Config: locale `en-GB` (prices like `€327.41`), service workers blocked, reduced motion, Google Fonts blocked. axe accessibility scans in UI tests. Known `test.fail`: detector's worst corner is 5.5% off on the binder photo (limit 5%) — keep it visible, don't loosen the threshold.

## Conventions

- Collections stay in the visitor's browser; no accounts, no server-side plaintext, no photo uploads. Keep it that way.
- Prices from another market are shown in their own currency and kept out of the total (v4 fix) — don't mix currencies.
- The hash picks the view (`#scan`, `#collection`, `#settings`), so never use plain `#id` links; the skip link moves the focus in `app.js`. Each view has its own h1.
- `icon-192.png`, `icon-512.png` and `apple-touch-icon.png` are rendered from `site/icon.svg`; redo them when it changes.
- Phone-first: no horizontal scroll, 44px touch targets, toasts top on phone / bottom-right on wide screens, radio groups are keyboard-navigable. New UI needs to pass the axe scans.
- Code comments and README in English; `wrangler.jsonc` comments in Dutch. Version history lives in README "What's new" sections; add one per release.
- Release flow (portfolio-wide): update entry in `apps/portal/site/apps.json`, push to its GitHub repo, Discord post — handled by the parent repo's workflow, not from this folder.
- Never scrape card portals; data comes only from TCGdex, the open pokemon-tcg-data set and TCGCSV.

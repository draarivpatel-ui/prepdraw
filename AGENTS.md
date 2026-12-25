# Prepdraw: rules for any agent working in this repository

Prepdraw is a free web app that runs one extemporaneous speaking practice round the way a tournament does: draw,
prep, speak, self-score, log. No account, no server, nothing uploaded; it works offline.

Read `docs/STATUS.md` first. It says which milestone is current, what passes, and the next exact step.

## Hard rules

- Zero dependencies, runtime or development. No `npm install`, no `npx` of a package, no bundler. Tools use Node
  built-ins only (Node 22 or newer; built and tested on Node 26).
- The app makes no network request. The Content-Security-Policy in `site/_headers` and in every page's meta tag has
  `connect-src 'none'`; `node tools/check-no-network.js` must pass. Links the user clicks to a league's rule book are
  the only outside URLs, as `<a rel="noopener noreferrer">` or a `url` field in `src/engine/formats.json`.
- Every rule the app shows comes from `src/engine/formats.json`, and every verified rule there carries the exact
  sentence from its primary source plus the source's URL, version and the time it was read. A rule nobody could read
  is marked `unverified` and the screen says "Unverified, check your league's rules". Never add a rule from memory.
- No personal data anywhere in the repository: no names of people, no school, no city, no email, no photo, no home
  folder paths. Fixtures and demo rounds are invented. `test/hygiene.test.js` checks the tracked files.
- Writing rules for everything a person reads (UI copy, README, docs): no em dashes or en dashes, no small all-caps
  labels above headings, no emoji as icons, plain words. Errors name the problem and the recovery.
- Relative paths only in pages and scripts: the app is meant to live under a subpath (`/prepdraw/`). The one
  exception is `site/404.html`, which uses the base from `tools/lib/site.js` (docs/DECISIONS.md D16).
- UIL, NSDA and TFA are named only to describe their formats, with the line "Prepdraw is an independent practice
  tool, not affiliated with or endorsed by UIL, the NSDA or TFA."

## Layout

- `site/` pages, styles, icons and `_headers`, copied into `dist/` as they are
- `src/engine/` pure logic: `clock.js` (timers over an injected time source), `bank.js` (topic lists and the draw),
  `formats.js` and `formats.json` (presets, rule sources, practice cues, ballot categories), `ballot.js` (self-scores
  and round records), `export.js` (JSON and CSV), `store.js` (the only module that writes browser storage; `src/ui/theme.js` reads
  the settings key once before paint, D25)
- `src/ui/` the page code: `main.js` (the room), `round.js` (the round as data), `ticker.js`, `timesource.js`,
  `text.js`, `motion.js` (the draw), `dom.js`, `sound.js`, `theme.js`, `announcer.js` (the live-region queue),
  `offline.js` (the service worker's registration), `recorder.js` (audio recording)
- `site/sw.js` the service worker (the one file allowed fetch, for the site's own files; D31, D32) and
  `site/manifest.webmanifest`
- Design: `site/assets/tokens.css` holds every token; `site/assets/site.css` uses only tokens and carries the
  Hallmark stamps on lines 1 and 2. `docs/reviews/M1-design.md` is the gate record; read it before changing the look.
- `tools/` `build.js` (site and src into `dist/`, with the policy and path checks), `serve.js` (local preview on
  127.0.0.1:8790 with the real headers), `check-no-network.js`, `e2e/` (headless Chrome over the DevTools protocol)
- `test/` `node --test` suites; `docs/` status, decisions, architecture, reviews and screenshots

## Commands

```
node --test --test-concurrency=2 "test/**/*.test.js"   # every test (the browser tests need Google Chrome)
node tools/check-no-network.js                          # no network call in site/ or src/
node tools/build.js                                     # builds dist/
node tools/serve.js                                     # preview at http://127.0.0.1:8790/
node tools/e2e/real-clock.js                            # 60-second timer in headless Chrome, within 100 ms
node tools/ui-dev/shoot.js                              # 84 screenshots in docs/screenshots/ (gitignored)
```

Set `PREPDRAW_SKIP_BROWSER=1` to skip the tests that start Chrome, `PREPDRAW_CHROME` to the path of a Chrome that is not
in the usual place, and `PREPDRAW_REQUIRE_BROWSER=1` (the online checks do) to fail when there is no Chrome.

## Lessons

- `document.fonts.check('16px Gloock')` is true when the face can load, even when no element uses it. In M1 a
  scripted edit deleted the `--font-display` token and every heading fell back to the body face while that check
  still passed. Test the computed `font-family` of real elements and the faces whose status is `loaded`
  (`test/ui-screens.test.js` does).
- Same-page hash navigation fires no load event, so a DevTools `goto` to `app/#log` from `app/#round` hangs; reload
  instead, or give each load its own query string.
- Test results in docs: run the tests after the last edit to any tracked file (including `docs/STATUS.md`), and copy
  the summary line into STATUS only from that run. A reviewer reruns it from the committed tree. In M0 a STATUS line
  said `fail 0` from a run made before STATUS itself was edited to hold an email address, and the review failed.
  Never write the commit handle or email into a tracked file; point to the build brief instead.
- Commit dates on this Mac: set `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` in two separate `export` lines. In zsh a
  single `export A="$(...)" B="$A"` expands `$A` before it is set, so the committer date silently falls back to the
  Mac clock, which ran about 9 hours slow during M1. Check with `git log -1 --format='%aI %cI'` after committing.
- A service worker obeys the policy sent with its own script, not the page's. Under `connect-src 'none'` its
  `cache.addAll` fails and it ends `redundant` (measured in M2), which is why `/sw.js` has its own rule in `_headers`.
  Tests that count requests to the server must wait for `data-offline` to settle first, or they count the worker's.
- Headless Chrome on the build Mac: `getUserMedia` never answers (fake device or not, permission granted or denied),
  and `Storage.overrideQuotaForOrigin` did not hold once the worker had run. The tests use `tools/e2e/fake-mic.js` and
  a thrown `QuotaExceededError` instead (D39, D40). A probe killed by `perl alarm` leaves its Chrome running; give
  probes their own time limit that closes Chrome, and check `ps` for `prepdraw-build/chrome-profile` afterwards.

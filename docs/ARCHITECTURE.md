# Architecture

Prepdraw is a static site with no server code, no build dependencies and no network use at run time. This file
explains how the parts fit; `docs/DECISIONS.md` says why each choice was made.

## The pieces

```
site/                     copied into dist/ as it is
  index.html              home page (what Prepdraw is, the four stages, where the rules come from)
  app/index.html          the practice room: every screen and form is written here; scripts only fill and show them
  privacy/index.html      what is stored and where
  404.html                the one page with root paths, under the site base /prepdraw/ (D16)
  sw.js                   the service worker: keeps the site's own files for offline use (D31); the build fills in
                          its file list and version
  manifest.webmanifest    the web app manifest (name, start page app/, icon, colours), so the room installs as an app
  robots.txt, _headers    _headers: response headers for every path, the Content-Security-Policy given path by path
  assets/tokens.css       every colour, face, size, space, easing and duration (the design tokens)
  assets/site.css         all styles, with the Hallmark stamps on lines 1 and 2; only references tokens
  assets/fonts/           Gloock 400, Barlow 500 and 600 (OFL 1.1, see THIRD_PARTY_NOTICES.md)

src/engine/               pure logic, no DOM, runs the same in Node and the browser
  clock.js                timers as plain objects; every function takes `now`
  bank.js                 topic lists: parse, read a .txt file (strict UTF-8, else Windows text with a notice),
                          merge, draw (seeded random for tests)
  starter.js              the 40 starter questions, tagged by event and scope
  formats.json            presets, rule sources (with short link labels), quotes, practice cues, ballot categories
  formats.js              validates formats.json and turns a preset into numbers and cues
  ballot.js               self-scores, round records, the trend of the last ten rounds
  export.js               JSON and CSV export (and JSON read-back)
  store.js                the only module that writes browser storage

src/ui/
  main.js                 the practice room: views by address hash, the four stages, topics, log, settings, keys
  round.js                the round in progress as pure data (deal, choose, prep, speech, ballot, record, restore)
  ticker.js               drives a timer on screen, waking only when the display changes
  timesource.js           the page clock, re-anchored to the wall clock after a sleep (D17)
  text.js                 words and numbers for the screens (local dates, "Over 7:00 by 0:12", spoken clocks)
  announcer.js            the live-region queue: words said in one moment are joined, each text held 1 s (D30)
  offline.js              registers the service worker and words its state for Settings; forget() for Delete all
  recorder.js             audio recording: feature check, the microphone request (with a time limit), MediaRecorder,
                          and the words for every microphone problem
  motion.js               the draw: deal, flip, choose, arrive (Web Animations; nothing under reduced motion)
  dom.js                  element helpers (text only, never markup), reduced-motion and key helpers
  sound.js                a soft cue tone made with Web Audio (off by default)
  theme.js                classic script in <head>: applies the saved theme before paint (reads storage, never writes
                          it), and turns the loading line into an error if the room never starts (D40)

tools/
  build.js                site/ and src/ into dist/, with formats-data.js generated, and every check
  serve.js                preview on 127.0.0.1:8790 with the real headers, also under /prepdraw/
  check-no-network.js     source scan for network calls and outside URLs
  lib/headers.js          _headers parsing and policy comparison
  lib/jslex.js            a small JavaScript tokenizer for the checks
  lib/site.js             the publishing base, /prepdraw/
  e2e/chrome.js           headless Chrome over the DevTools protocol (Node's built-in WebSocket), tabs on one profile
  e2e/app.js              drive the room: wait for it, click, press keys, move a saved round in time, seed demo rounds
  e2e/a11y.js             the built-in contrast, name, id and sideways-scroll pass, run inside the page
  e2e/real-clock.js       the 60-second real-time acceptance run
  e2e/fake-mic.js         a stand-in microphone and recorder for headless Chrome (D39)
  ui-dev/shoot.js         screenshots of every step at 1280 and 390, light and dark, with the a11y pass on each
```

## A round, as data

1. **Format.** `formats.getPreset(data, id)` or `formats.customPreset(data, numbers)` gives the numbers: draw,
   choose, prep seconds, speech seconds, overtime mode and grace seconds. A preset whose rules could not be read has
   `runnable: false`.
2. **Draw.** `bank.drawTopics(bank, preset.draw, {tags, avoid, random})` deals distinct topics, preferring ones not
   used recently. The decision cue (60 seconds by default) is an ordinary timer.
3. **Prep.** `clock.createTimer({durationMs, cues: formats.prepCuesFor(data, preset)})`, then `start`, and
   `ticker.runTicker` on screen. Each wake calls `clock.takeCues`, which returns the cues whose moment has passed,
   each once, with how late it was noticed (a sleeping tab gets them all on waking).
4. **Speech.** The same with `formats.speechCuesFor(data, preset)` and `continueAfterEnd: true`, so overtime keeps
   counting. `formats.speechStanding(preset, elapsedMs)` says within, grace, sentence or over.
5. **Ballot.** `ballot.emptyBallot(categories)`, `setScore`, `setNotes`, then `ballot.makeRoundRecord(...)`, which
   validates everything and works out overtime and `overLimit`.
6. **Log.** `store.rounds.add(record)`; `store.rounds.list()` returns valid records newest first and counts any damaged
   ones in `store.rounds.rejected`. `ballot.trend(records)` and `export.toJSON` / `export.toCSV` read the same records.
   The Log computes category averages from the same rounds as the sentence under the overall trend, the older and
   the newer half of the scored rounds among the last ten. Rounds without a score are left out, and so is the middle
   one of an odd number of scored rounds. Each cell counts only the scores entered for that category. It shows the
   count when some are missing and "Not scored" when all are. As in the individual ballots, older categories without a label use their ID.
   The comparison is calculated on display. Nothing changes in storage or exports.

The round in progress (phase, timer, topic, outline) is saved with `store.current.set(...)` on every change; timers
are plain JSON, and `clock.isTimer` checks one read back before it is used, so a refresh can restore the round.

## How the page gets its data

`formats.json` cannot be fetched (the policy blocks every network request, own origin included), so the build writes
it out as `dist/js/engine/formats-data.js`, a module the page imports. Node tests read the JSON file directly.

## The checks, and where each one runs

| Check | Where |
| --- | --- |
| formats.json schema (sources, quotes, statuses, numbers) | `formats.validateFormats`, at build time and in `test/formats.test.js` |
| No network API or outside URL in the source | `tools/check-no-network.js`, at build time on the built files and in `test/no-network.test.js` |
| Policy meta tag on every page, first, agreeing with `_headers` | `tools/build.js` and `test/headers.test.js` |
| Local references and module imports resolve | `tools/build.js` |
| No home-folder path in the build | `tools/build.js` (fails the build) and `test/build.test.js` |
| No personal data, no em or en dashes, ASCII-only scripts | `test/hygiene.test.js` over the tracked files |
| The policy really blocks requests; real IndexedDB works; clean load | `test/browser.test.js` in headless Chrome |
| A 60-second run ends within 100 ms | `node tools/e2e/real-clock.js` |
| A full UIL round, keyboard-only round, motion and reduced motion, restore, dates, file notice, refused storage, 404, faces and tabular figures, layout from 320 to 1920 px, contrast and labels | `test/ui.test.js` and `test/ui-screens.test.js` in headless Chrome |
| The service worker keeps exactly the build's file list, never an outside or unlisted address, and clears old caches | `test/sw.test.js` (the worker's own code in Node), `test/build.test.js` |
| After one load a full round runs with the network emulated offline and then with the server shut down; installable; canary folders never requested | `test/offline.test.js` in headless Chrome |
| JSON and CSV downloads through Chrome's real download path; Delete all asks, then clears every store and the worker | `test/logtools.test.js` in headless Chrome |
| A localStorage fallback log moves into IndexedDB without losing or overwriting a round | `test/browser.test.js` |
| Storage full, no IndexedDB, a room whose scripts never start, and a refresh at every stage | `test/hardening.test.js` in headless Chrome |
| Recording: asked for only when turned on, kept as it goes, plays, downloads, deletes with Undo, goes with its round; refused, missing and unsupported microphones | `test/recording.test.js` (stand-in microphone, D39), `test/recorder.test.js` |
| Every step at 1280 and 390, light and dark, with the a11y pass | `node tools/ui-dev/shoot.js` |

## Storage map

| What | Where | Key or store |
| --- | --- | --- |
| Settings | localStorage | `prepdraw:v1:settings` |
| Round in progress, one for each tab that has one | localStorage | `prepdraw:v1:current`, or `prepdraw:v1:current:` and random letters while that is taken |
| Which round is this tab's | sessionStorage | `prepdraw:v1:round` |
| By how much the clock was set back in this tab | sessionStorage | `prepdraw:v1:clock-back` |
| Log of rounds | IndexedDB `prepdraw` | object store `rounds` (fallback: `prepdraw:v1:table:rounds`) |
| Topic bank | IndexedDB `prepdraw` | object store `topics` (fallback: `prepdraw:v1:table:topics`) |
| Recordings | IndexedDB `prepdraw` | object store `recordings` (none when IndexedDB is unavailable) |
| App files for offline use | Cache Storage, written by `sw.js` | one cache named `prepdraw-` and the build's version hash |

"Delete all" (`store.wipeAll`, then `offline.forget`) clears every row above and removes the service worker, and
touches nothing that belongs to another site (D35).

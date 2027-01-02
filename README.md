# Prepdraw

A free web app that runs one extemporaneous speaking practice round the way a tournament does. Draw your topics,
choose one, prepare against the clock, give the speech against the clock, score yourself, and keep the round in a
log. There is no account and no server, nothing is uploaded, and after one visit it works with the Wi-Fi off.

Use it here: https://aariv.xyz/prepdraw/

Prepdraw is an independent practice tool, not affiliated with or endorsed by UIL, the NSDA or TFA.

## What it does

- **Formats.** UIL Informative and UIL Persuasive, NSDA United States and International Extemp, TFA United States and
  International Extemp, and Custom. Each league format shows its rules with the sentence it comes from, a link to the
  rule book and the date the rule was read. A rule nobody could read says "Unverified, check your league's rules".
- **Topic bank.** Paste a list or open a `.txt` file, one topic per line, with tags. A starter pack of 40 practice
  questions written for Prepdraw (not official) gets you going, and links point to pages that publish fresh ones.
- **The draw.** The cards are dealt face down, turned over, and you choose one. An optional decision cue (a practice
  cue, not a rule) counts down while you choose. Prep starts on the choice.
- **Prep.** A large clock, four practice milestones you can change, and an outline pad for your answer, three points
  and your sources. Setting the device clock forward can use up prep time, just like waking the device from sleep.
- **Speech.** A full-screen clock with practice time signals, then the grace period or the finish-the-sentence rule,
  with overtime counted in red. Optional audio recording of the speech (off unless you turn it on), kept in the
  browser with its round, to play back, download or delete.
- **Ballot and log.** Score yourself 1 to 5 on the UIL ballot categories (Prepdraw's own scale; UIL judges rank, they
  do not score), add notes, and see the trend of your last ten rounds. Once you have scored at least two of those
  rounds, open **Compare category averages** in the Log to compare each skill in your older and newer scored rounds. Download the log as JSON or CSV, delete one round, or delete everything.
- **Offline and installable.** A service worker keeps Prepdraw's own files in the browser, and the web app manifest
  lets you install it like an app.
- **Accessible.** The whole round runs on the keyboard; the clocks are announced to screen readers at sensible
  moments; it follows your reduced-motion setting and your light or dark theme.

## Privacy

Everything Prepdraw keeps stays in your browser on your device: settings and the round in progress in local storage,
the log, topic lists and any recordings in the browser's database (IndexedDB), and a copy of its own files in the
browser's cache for offline use. Unless the browser agrees to keep that data (Prepdraw asks when you save a round or
turn recording on), the browser may clear it on its own when space runs short or the site goes unused for a while, so
the Log says which applies and offers a download. The microphone is asked for when you turn recording on, and again when a speech starts with recording on. The page's
Content-Security-Policy blocks page scripts from fetching data. The service worker fetches Prepdraw's own files
for offline use. There are no analytics, outside fonts or outside scripts. [PRIVACY.md](PRIVACY.md) has the details.

## Run it on your own computer

You need Node.js 22 or newer. There is nothing to install: the app and its tools use only browser and Node built-ins.

```sh
node tools/build.js
node tools/serve.js
```

The first builds `dist/` from `site/` and `src/`, and refuses anything the policy would block. The second serves `dist/` at
http://127.0.0.1:8790/ (the practice room is at `/app/`) until you press Ctrl+C.

`tools/serve.js` listens on 127.0.0.1 only and sends every file with the headers from `site/_headers`, so the page
runs under its real Content-Security-Policy.

Checks:

```sh
node --test --test-concurrency=2 "test/**/*.test.js"
node tools/check-no-network.js
node tools/e2e/real-clock.js
node tools/ui-dev/shoot.js
```

In order, they run every test (the browser tests need Google Chrome), read the source for any network call, run a
60-second timer in headless Chrome that must end within 100 ms, and save screenshots of every step in `docs/screenshots/`.

The browser tests look for Chrome at its usual place on a Mac or Windows and for `google-chrome` or `chromium` on Linux. If yours is
somewhere else, set `PREPDRAW_CHROME` to its path. Without Chrome, `node --test` skips browser tests by default.
The clock and screenshot commands need Chrome and stop with an error if it is missing.

How the parts fit is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and why each choice was made in
[docs/DECISIONS.md](docs/DECISIONS.md).

## How it was made

Prepdraw was built by AI coding agents (Claude) directed by its owner. Nothing is published before the owner has
reviewed it. It is not entered in any contest.

## Licence

MIT, see [LICENSE](LICENSE). The typefaces (Gloock and Barlow) are under the SIL Open Font License 1.1, see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

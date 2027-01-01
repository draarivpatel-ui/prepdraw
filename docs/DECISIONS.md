# Decisions

Each decision says what was chosen, why, and the evidence. Later milestones add theirs below. Times are real UTC
from a server clock (the Mac clock was about 9 hours slow on the build night).

## M0, skeleton and engine (2026-10-27)

**D1. Relative paths everywhere.** The app is meant to live under a subpath (`https://aariv.me/prepdraw/`, not
deployed), so no page or script uses a root-absolute path like `/js/...`. Pages load `../js/ui/main.js`; the build
checks that every local reference resolves inside the build.

**D2. The formats data reaches the page as a JavaScript module.** `src/engine/formats.json` is the one file people
edit. `tools/build.js` validates it and writes `dist/js/engine/formats-data.js` (`export default {...}`). The reason is
the policy: with `connect-src 'none'`, `fetch('formats.json')` is blocked, and so is a JSON module import, because
the CSP Level 3 algorithm "Get the effective directive for request" maps the request destination "json" to
`connect-src` (W3C Working Draft of 16 September 2026, https://www.w3.org/TR/CSP3/, read 2026-10-27T04:04:11Z, after
reading https://www.w3.org/robots.txt, which has no Claude or Anthropic block). The JSON file itself is not shipped.

**D3. The policy, in two places, and two narrow additions.** `site/_headers` carries the APP-PLAN section 12 policy;
every page carries the same policy in a `<meta http-equiv="Content-Security-Policy">` tag, placed before any `<link>`
or `<script>`, minus the directives a meta tag cannot carry. The same Working Draft, section 3.3 "The meta element":
"Neither are the report-uri, frame-ancestors, and sandbox directives." (`tools/lib/headers.js` holds that list;
`test/headers.test.js` and the build check the two forms agree.) Two directives were added to the plan's list,
because `default-src 'none'` would otherwise block features the plan includes: `manifest-src 'self'` (destination
"manifest" maps to manifest-src in the same algorithm) for the web app manifest in M2, and `media-src 'self' blob:`
(destinations "audio", "track" and "video" map to media-src) so a recording made on the device can play back.
`Permissions-Policy` allows the microphone for this origin only; the app asks for it only when recording is on.

**D4. One time source, injected.** Every clock function takes `now` in milliseconds as an argument and never reads a
clock. The page uses `performance.timeOrigin + performance.now()`: steady inside a page (a system clock change does
not jump it) and close to wall time across page loads, which a refresh-restore needs. Tests use fake clocks.

**D5. The ticker wakes when the screen changes, not on a poll.** `clock.nextTickDelay` returns the time until the
countdown's next whole second, the next cue or the limit, whichever is first, and `src/ui/ticker.js` sleeps exactly
that long. Measured in headless Chrome on a 60-second run: ended 2.4 ms after the wall clock (performance.now), with
every second shown once in order (`node tools/e2e/real-clock.js`).

**D6. Storage split.** localStorage holds the small things that must be written synchronously (settings, the round
in progress for refresh restore). IndexedDB holds the log, the topic bank and recordings. If IndexedDB will not open
(or does not answer in 4 seconds), the log and bank fall back to localStorage and recordings are off; if localStorage
is refused too, everything lives in memory and `status.temporary` is true, so the screen can say nothing will be
kept. A full store throws `StoreError` with code `quota` and a message that names the problem and the way out; the
data already stored is never touched (IndexedDB transactions are atomic, and the store deliberately has no
`onerror` handler, because `preventDefault()` there would commit half a transaction).

**D7. Rules are recorded per field, with a status.** Each preset rule (draw, choose, prep, speech limit, overtime,
notes, devices in prep, time signals) is `verified` (with the exact sentence from the source), `unverified` (the
screen shows "Unverified, check your league's rules") or `not-stated` (the source was read and says nothing). A
preset can run only when its draw, choose, prep, speech and overtime rules all have values. The values come from
`docs/research/RULE-SOURCES.md` (the rules research lane, read 2026-10-27 between 04:00:46 and 04:03:38 UTC). The
builder re-fetched each source (robots.txt first, each its own request) between 04:09:05 and 04:12:19 UTC and
matched every quoted string in `formats.json` (rule quotes, ballot headings and questions) against the live text:
116 checked, 0 not found. UIL time signals stay
unverified: the UIL rules and procedures document sits under `/files/`, which UIL's robots.txt disallows.

**D8. TFA presets carry TFA's own names.** APP-PLAN called them "TFA DX and FX"; the TFA Constitution (2026-2027
Season, Amended October 2026) says "Divisions: There shall be two divisions: United States and International." The
presets are `tfa-usx` "TFA United States Extemp" and `tfa-ix` "TFA International Extemp".

**D9. Two overtime behaviours.** UIL: no grace period, "The speaker may complete only the sentence that is in
progress" (`overtime.mode` `finish-sentence`). NSDA and TFA: a 30-second grace period after 7:00, then the speaker
may not be ranked first (`grace`, 30). `formats.speechStanding()` returns `within`, `grace`, `sentence` or `over`; a
round record's `overLimit` is true past the limit plus any grace.

**D10. Practice cues are Prepdraw's own, labelled so, and scale.** The four prep milestones (5:00, 12:00, 22:00,
27:00 into prep, which the screens show as 25:00, 18:00, 8:00 and 3:00 left, D27) and the speech signals (6 to 1 minutes left, 30 seconds, time) live in `formats.json` under `practice`, with
the labels "Practice cues written for Prepdraw. They are not rules." and "Practice signals, not every league gives
them". Prep milestones scale with a custom prep length; speech signals at or past a custom speech length are dropped.

**D11. CSV export is spreadsheet-safe.** Text cells starting with `=`, `+`, `-`, `@`, a tab or a carriage return get
a leading apostrophe so a topic cannot run as a formula; the file has a byte-order mark and CRLF line ends.

**D12. The network check reads code, not text.** `tools/check-no-network.js` tokenizes JavaScript
(`tools/lib/jslex.js`), so a URL in a comment is ignored and `'fe' + 'tch'` is caught. Outside URLs are allowed only
in `url` or `landing` fields of JSON (rule sources, https only) and in `<a href>` with `rel="noopener noreferrer"`.
The service worker (`site/sw.js`, from M2) is the only file allowed to call `fetch` and `cache.addAll`.

**D13. Source files are plain ASCII.** During the build an editing tool turned the escape for a line separator in a
regular expression into the literal character, which is a syntax error. Every `.js` file now writes such characters
as `\u` escapes; `test/hygiene.test.js` fails on any non-ASCII byte in a `.js` file.

**D14. Visual design is not decided in M0.** `site/assets/site.css` and `src/ui/main.js` are a bare skeleton. The
tone, type, palette and layout are M1's, through the Hallmark and Impeccable gates in APP-PLAN section 11.

**D15. A topic file that is not UTF-8 is read as Windows text, and the screen says so** (fix for review round 1,
blocker B1). `readTopicFile` in `src/engine/bank.js` reads a file with no byte-order mark as strict UTF-8
(`TextDecoder('utf-8', { fatal: true })`). When that fails it reads the file as `windows-1252` (which also covers
Latin-1), so curly quotes, short dashes, accents and the euro sign survive, and returns
`notice: { code: 'windows-1252', message }`. Two cases keep the file's own encoding and return
`notice: { code: 'damaged', message }` with a count of replacement characters instead: a file with a byte-order
mark (the mark is the file's own claim), and a file with no mark whose valid non-ASCII characters outnumber its bad
bytes (mostly UTF-8 with a few bad bytes; reading it as Windows text would turn every accent into two wrong letters).
The two messages are in `FILE_NOTICES`; the screen shows them word for word. `decodeTopicFile` still returns only the
text; the import screen must call `readTopicFile` so it can show the notice. Both the strict decoder and
`windows-1252` were checked in headless Chrome (`test/browser.test.js`), not only in Node.

## M1, the round end to end (2026-10-27)

**D16. The 404 page uses the site base, and the preview serves under it too** (amends D1). A host serves the 404
page for a missing address at any depth, so relative links on it point somewhere else (`/no/such/assets/site.css`,
review round 2). `site/404.html` is the one page whose links start with the publishing base `/prepdraw/`, named once
in `tools/lib/site.js`. `tools/build.js` maps that base to the build's root when it checks references and refuses a
root path on any other page; `tools/serve.js` serves the same files at `/` and under `/prepdraw/` (with the same
headers, and a redirect from `/prepdraw` to `/prepdraw/`). `test/ui.test.js` requests the 404 at three depths and
follows every link on it. If the base ever changes, change `SITE_BASE` and the four paths in `site/404.html`.

**D17. The page clock re-anchors to the wall clock after a sleep** (extends D4). On some systems
`performance.now()` stops while a laptop sleeps, so a page clock built on it runs behind by the length of the sleep,
while a tournament runs on the wall clock. `src/ui/timesource.js` keeps the steady clock and, whenever it is read,
compares it with `Date.now()`. A forward gap over 2 seconds counts as sleep. A backward correction over 2 seconds
shifts the reference for later sleeps and the saved timer's timestamps, not the elapsed time on screen. When the clock
then jumps forward by the same amount (within 5 seconds, or one percent of a large step) or by more, that part is the correction taken back, not a
sleep. Only the time beyond it counts. A smaller forward jump still counts as sleep, because the page cannot tell the
two apart. The step back is remembered in the tab's session, because a real reload while the
clock is still back gets a new browser time origin on the shifted clock. Without that note, putting the clock right after
the reload looks like sleep. Saved timer timestamps are written on the wall clock as it stands at that save, so a round
begun after such a reload is not moved twice. It is not kept with the round: a clock that was rightly set back would then hide a real sleep days later. A correction made after
the tab is closed, or in a tab opened while the clock was back, cannot be told apart from elapsed time.
Small corrections below 2 seconds are ignored, so the display never stutters. On return to a hidden or frozen tab (`visibilitychange`,
`focus`, `pageshow`, `resume`) the page re-reads the clock and redraws at once, so a cue that Chrome's timer throttling held
back fires with its lateness. A cue up to 90 seconds late (Chrome wakes a long-hidden page about once a minute, and a
student may be researching in another tab) still sounds and is announced; one more than 90 seconds late (a refresh,
a long sleep) is marked done silently.
`test/timesource.test.js` covers both cases.

**D18. Faces: Gloock for display, Barlow for everything read at a glance.** Gloock (condensed high-contrast serif)
sets the headings and the questions on the cards, like a printed slip. For the clocks the face must have true
tabular figures: measured in Chrome at the clock size, Gloock's `tnum` does not take effect ("11:11" 184 px,
"00:00" 343 px, so it never sets numbers here). Atkinson Hyperlegible was tabular but draws a slashed zero, which
reads as "30:ØØ" on a stage clock. Instrument Sans was tabular with a plain zero, but the Impeccable detector lists
it as an overused face, and its own rule asks for another face when one fits. Barlow, a grotesk drawn from highway
signage (made to be read from a distance, as a standing speaker reads the clock), measured equal widths for every
time string with a plain zero. Only Barlow 500 and 600 are on this machine (installs are banned), so body text is
500 and labels and clocks 600. All files are OFL 1.1, shipped unmodified; `THIRD_PARTY_NOTICES.md` has the
copyright lines, checksums and the licence text read from openfontlicense.org.

**D19. Design direction.** Tone "austere stagecraft" from APP-PLAN section 11. Palette from the use scene (a quiet
room, a laptop, a nervous first-year): warm card stock and blue-black ink with one ballpoint-blue accent; the dark
theme is the stage. Red is kept for overtime alone and amber for the grace period and notices. Macrostructure
Narrative Workflow, because the round is a real sequence. The full gate record is `docs/reviews/M1-design.md`.

**D20. The round is plain data, saved on every change.** `src/ui/round.js` holds the phases (draw, prep, speech,
ballot) as pure functions that take `now`; `src/ui/main.js` saves the round with `store.current.set` after every
step, every outline keystroke and every cue, and `restoreRound` checks a saved round (and its timers with
`isTimer`) before using it, so a refresh in any phase comes back where it was and a damaged one is dropped. Focus
moves on purpose at every step: the first card after the deal, Pause when prep starts, Finish prep when prep reaches
0:00 (unless the speaker is typing), Start speaking, Stop, the ballot heading, the log heading.

**D21. The draw uses the format's natural half of the bank.** The starter questions carry tags for event
(informative, persuasive) and scope (domestic, international). "Draw from" defaults to the tag that matches the
format (UIL Persuasive draws persuasive questions, NSDA and TFA International draw international ones) when the bank
has enough of them, else all topics; the user can pick all topics or any tag. A deal never repeats a topic from the
last ten rounds while others are left (`bank.drawTopics` with `avoid`). A bank too small for the format is refused
with a message saying how many match and what to do, rather than dealing fewer cards than the rule says.

**D22. Undo instead of confirmation, and no success toast.** Abandoning or discarding a round, removing a topic and
deleting a logged round happen at once, with an Undo button for 8 seconds. Saving a round shows no toast, because
the log opening with the round highlighted is the confirmation (Hallmark gate 16).

**D23. Screenshots are build output.** `tools/ui-dev/shoot.js` writes 68 PNGs (84 from M2) to `docs/screenshots/` (gitignored;
`docs/screenshots/INDEX.md` lists them). Clock jumps in the screenshots (minute 12 of prep, overtime) move the saved
round's clocks back and reload, so they go through the real restore path. The earlier log rounds are invented and
stored with `demo: true`, and the log marks them "Demo data".

**D24. The browser tests use Chrome's virtual time for the 30-minute round.** `Emulation.setVirtualTimePolicy` moves
`Date.now()`, `performance.now()` and timers together (measured: 10 s of budget took 3 ms), so the full UIL round
runs the real ticker through 30:00 of prep and 7:12 of speech in under a second. IndexedDB does not complete while
virtual time is paused, so the test finishes the ballot in a second tab on the same profile, which also checks that
a scored round survives into a new page.

**D25. One read of storage outside `store.js`.** `src/ui/theme.js` is a classic script in `<head>` that reads the
settings key once, before the page paints, so a dark-theme user never sees a flash of light paper. It never writes.

**D26. No offline claim until M2.** The home page no longer says the app works with the Wi-Fi off: without the M2
service worker a reload offline fails. The page makes no network request once loaded, which is all M1 can promise.

**D27. Milestone times read as the prep clock shows them, on every screen.** The prep clock counts down, so the
milestone list beside it and the Settings editor both show time left (Settings labels the field "Time left"). M1 review
round 1 (B1) found Settings showing time into prep ("At 12:00") for the same milestone. The data keeps seconds into
prep (`atSeconds` in `formats.json` and in the saved settings), because that is what scales with a custom prep
length; `main.js` converts at the two edges (`renderSettings` and `saveCue`). `test/ui-screens.test.js` types 20:00 in
Settings, checks the prep list shows 20:00, and checks the cue fires as the clock reads 20:00.

**D28. Deal again checks the bank before it touches the table.** `planDeal()` draws the new cards without changing
anything; only a full deal replaces the round. When the bank no longer fills the format (a topic removed mid-draw,
M1 review round 1 B2), the dealt cards stay and keep working, and the reason shows beside Deal again in
`#redeal-problem`, not on the hidden setup screen.

**D29. A decision cue belongs to one deal, and Undo stops whatever runs.** The decision ticker stops itself and
stays silent once the round on screen is no longer its deal (a deal is known by its `cards` array, which every copy
of the round shares). Undo after an abandon or a discard waits for a running deal or choice animation, stops both
tickers, restores the round, moves focus to its screen heading and, when it replaced a newer deal, says so in a
toast (M1 review round 1 B3).

## M2, recording, offline, hardening, docs (2026-10-27)

**D30. One queue for the live region** (fix for M1 review round 2, F1). At 25:00 left the room says the milestone
cue and the five-minute clock line in the same moment, and the old `announce()` wrote them 30 ms apart in two timers,
so the second replaced the first before any frame rendered. `src/ui/announcer.js` joins everything said within 30 ms
into one text ("Prep cue: Answer chosen and three points named. 25 minutes left of prep."), keeps each text in the
region for at least one second before the next replaces it, empties the region for 30 ms before each text (so the
same words said twice are read twice), and lets a keyed message replace one still waiting (Pause, Resume, Pause says
"Prep paused." once). `test/announcer.test.js` runs the queue on a fake clock; `test/ui.test.js` moves a real round to
4:58 into prep and reads `#announcer` on every animation frame, as the reviewer did. With the old function in place
that test fails with the frames `["", "25 minutes left of prep."]` (checked once by swapping the old code back in).
Not tested with a real screen reader.

**D31. The service worker gets its own policy, so `_headers` gives the policy path by path** (amends D3 and D12).
Measured in headless Chrome through `tools/serve.js`: with the page policy (`connect-src 'none'`) on `/sw.js`, a
worker whose install calls `cache.addAll` ends `redundant` and keeps nothing; with `default-src 'none'; connect-src
'self'` on `/sw.js` alone it activates and keeps both files. A worker obeys the policy sent with its own script, not
the page's, so `/sw.js` gets that worker policy and nothing more, and every other path keeps the page policy with
`connect-src 'none'`. Hosts join two matching rules for the same header with a comma, so the policy cannot sit under
`/*` any more: `/*` carries the headers every file shares, and the policy is given for `/`, `/index.html`,
`/404.html`, `/robots.txt`, `/manifest.webmanifest`, `/app/*`, `/privacy/*`, `/assets/*` and `/js/*`. The build
fails when any built file gets no policy, gets a header from two rules, or when `/sw.js` gets anything but the worker
policy; `test/headers.test.js` checks the same on the source. One cost: a host that serves its 404 page for an
unknown top-level address (say `/prepdraw/nothing`) sends no policy header with it; `404.html` still carries the
policy in its meta tag, and `X-Frame-Options: DENY` stays on every path. GitHub Pages, the deploy target, sends none
of these headers anyway (D3).

**D32. What the service worker keeps, and how it answers.** The build writes into `dist/sw.js` an explicit list
(`offlineFiles` in `tools/build.js`): the pages as folders (`./`, `app/`, `privacy/`), `404.html`, the manifest, the
`.css`, `.woff2` and `.svg` files under `assets/` and the `.js` files under `js/`. Anything else in the build folder
(`robots.txt`, `_headers`, a stray note) is never kept. The version is a SHA-256 of every shipped file, so any change
makes a new cache (`prepdraw-<hash>`), and activation deletes older `prepdraw-` caches and no others. The worker
answers its own folder only, cache first, falling back to the network for an unlisted file and, offline, to the 404
page for a page; requests outside its folder or origin get no answer from it, so the page's own policy decides (and
refuses) them. `skipWaiting` and `clients.claim` make the first load controlled, so "after one load" holds; the
room loads every module at start-up, so a page never mixes two versions. `test/sw.test.js` runs the worker's own
code in Node against fake caches and fetch; `test/offline.test.js` runs a full round in Chrome with the network
emulated offline and then with the server shut down, because emulation alone does not prove the worker served it.

**D33. Offline is now claimed** (ends D26). The home page says "Open the practice room once with a connection and it
keeps working with the Wi-Fi off", and Settings shows the worker's state in words: saved, not supported by this
browser, or could not be saved (with the recovery: reload with a connection).

**D34. The CSV reads in the reader's own time** (carried from the M0 reviews). The first column is the round's
start in the reader's time zone as a spreadsheet sorts it (`2026-10-26 20:30`), the second the same moment in UTC,
and "Against the limit" uses the log's own words (`Over 7:00 by 0:12`, `In the grace period, 0:20 over`), next to the
plain seconds and the yes or no "Past limit". The file name carries the reader's date, not the UTC date
(`prepdraw-log-2026-10-26.csv` at 22:30 in Texas). The engine takes the time zone as an option, so Node tests set it
and the page uses the browser's own. JSON keeps every field as stored. Recordings are not in either file; each one
downloads from its round. The downloads are made in the page (a Blob and a link with `download`), so nothing is
sent; `test/logtools.test.js` saves both files through Chrome's real download path and reads them back.

**D35. Delete all asks once, and takes the offline copy with it** (amends D22 for this one action). Undo works for
one round or one topic, but Delete all also removes the service worker and its files, which an Undo cannot bring
back, so it asks first: the first press shows exactly what goes ("6 rounds, 2 recordings, 40 topics, your settings,
any round in progress and the offline copy") with the focus on "Keep everything"; "Yes, delete everything" then
clears the database, every `prepdraw:` key in local storage, every `prepdraw-` cache and the worker, and says so,
including that a reload with a connection saves the offline copy again. When anything could not be cleared the
screen names it and gives the way out (close other Prepdraw tabs and try again, or clear the site's data in the
browser). It waits up to 3 seconds for a worker still saving its files, so they cannot come back after the wipe.

**D36. A log kept in local storage moves into the database when it opens** (carried from the M0 reviews). When
IndexedDB would not open on an earlier visit, rounds and topics were kept in local storage (D6). On a later start
that opens the database, `openStore` adds every fallback row whose id the database does not have yet, in one
transaction per table, and removes the fallback key only after that transaction commits; a row already in the
database wins over an older fallback copy. If the move fails (storage full), the rows stay where they are, the
screen says they are kept and that Prepdraw tries again at each start, and nothing is lost.

**D37. The documents, and the licence holder.** `README.md` (what it is, what it does, how to run it, privacy, how it
was made, the non-affiliation line, the target address), `PRIVACY.md` (every store by name, what is in it and when it
goes), `docs/MORNING.md` (for the person directing the build, in the order of APP-PLAN section 14) and the site's privacy page, which now names
local storage, IndexedDB and the cache. `LICENSE` is the MIT text matched word for word against
https://spdx.org/licenses/MIT.txt (read 2026-10-27T08:35:02Z; spdx.org serves no robots.txt, so no restriction), with
the holder "The Prepdraw authors", because the repository may hold no person's name; the person directing the build can change that line
before publishing (MORNING.md says so). The README line about how it was made says only what is true tonight: "built
by AI coding agents (Claude) directed by its owner. Nothing is published before the owner has reviewed it."
`test/hygiene.test.js` now also checks that no all-caps label sits above a heading and no emoji appears in any
tracked page or document, and that the four documents are tracked with the non-affiliation line in the README.

**D38. Recording.** Off by default (APP-PLAN 7.5). Settings has "Record my speech, audio only" (the hint below it says the audio stays on the device);
turning it on is the one moment Prepdraw asks for the microphone, and it lets go of it at once. When the browser has
no MediaRecorder or getUserMedia, or no database (recordings are never kept in local storage), the switch is off and
disabled with the reason. A speech starts its clock at once and the recording joins a moment later; the Speak screen
says "Recording. The audio stays on this device." or why it is not recording. The recorder hands over what it has
every two seconds and Prepdraw writes the whole recording so far into the `recordings` store (one write at a time,
the newest waiting), marked `partial` until the speech stops, so a reload or a closed tab keeps everything up to two
seconds before it; the Speak screen then says the recording stopped at the reload. The round has its id from the
deal (`app.round.id`), so the recording (`rec-<round id>`) belongs to the round the log will keep. The ballot and the
Log play it (one shared player in the Log), download it and delete it with Undo; deleting a round deletes its
recording and Undo brings both back; a discarded or abandoned round's recording goes when its Undo runs out, and at
start-up any recording whose round is neither in the log nor in progress is removed. A microphone request the browser
never answers gives up after 15 seconds in Settings and 10 at a speech (and a stream that arrives later is stopped at
once), so a hung prompt never leaves the switch stuck or the microphone open. A full disk stops the recording with
"This device is out of storage space, so the recording stopped at 3:12. What was recorded before that is kept."; the
speech, the round and the log carry on.

**D39. The recording tests use a stand-in microphone, because headless Chrome's never answered here.** Measured on
the build Mac (2026-10-27, Chrome 155, `--headless=new`): `getUserMedia({audio: true})` gave no answer within 4
seconds with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` and the permission granted, and
also with the permission denied through `Browser.setPermission` (so the denial path could not be driven either); for
part of the night even the Web Audio clock and an `<audio>` element's clock stayed at 0. So `tools/e2e/fake-mic.js`
replaces exactly two browser parts before the page loads: `getUserMedia` (counting every request, and able to refuse
with a named error) and `MediaRecorder` (handing over the next piece of a real WAV file every slice). Everything else
is the app on the real browser: IndexedDB, Blob URLs, the download, and the `<audio>` element decoding the stored
file (its length must read 6 seconds and `play()` must be accepted with no media error). `test/recording.test.js` also
holds a test of the real path with Chrome's own fake microphone; it skips itself with the measured reason when the
microphone does not answer, and runs on any machine where it does. Not tested: a real microphone, Safari and Firefox
recording formats; MORNING.md asks for one recording by hand in Chrome before relying on it.

**D40. Hardening: every failure says what happened and what to do, and nothing already kept is lost.** A loading line
("Opening the practice room.") shows until the room starts; if its scripts never start (an old browser, a file that
would not load), `theme.js` replaces it after ten seconds with the problem and the way out. Every error message in the
room now names the problem and the recovery (a failed save keeps the round on screen and in local storage and says
to press Save round again or free space; a damaged saved round is counted and the rest of the log is said to be
safe). Storage full is tested in the browser by making the database's writes throw the browser's own
`QuotaExceededError` (`test/hardening.test.js`): the ballot shows the full-storage message, the round stays, the log
is untouched and still downloads, and the same round saves once there is room. Chrome's own
`Storage.overrideQuotaForOrigin` was tried first and did not hold on this Mac (with the quota set to 1 byte, writes of
300 bytes to 20 KB still went through once the service worker had run); the real asynchronous abort on a full
database stays covered on the fake database (`test/store.test.js`). With no IndexedDB the round runs, the log is
kept in local storage across a reload, and recording is off with its reason. A refresh restores the draw (the same
cards and the decision cue), prep, the running speech and a half-scored ballot.


**D41. Asking the browser to keep the data, and saying plainly that it may not** (M2 review round 1, B2). Until a
browser grants a site persistent storage, everything the site keeps is best-effort and the browser may delete all of
it on its own. Read this session, each host's robots.txt first in its own request (no Claude or Anthropic block on
any; read 2026-10-27T10:00:03Z) and the pages at 10:00:15Z:
https://webkit.org/blog/14403/updates-to-storage-policy/ ("Eviction means automatic website data deletion that is not
initiated by the user or website. It can happen under a few conditions: when exceeding the overall quota, when the
system is under storage pressure, or when the site has not been interacted with by the user for some time", "the data
of an origin will be deleted as a whole", "WebKit currently grants a request based on heuristics like whether the
website is opened as a Home Screen Web App");
https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria ("Persistent: ...
Data stored this way is only evicted, or deleted, if the user chooses to", "In Firefox, when a site chooses to use
persistent storage, the user is notified with a UI popup", "If an origin has no user interaction, such as click or
tap, in the last seven days of browser use, its data created from script will be deleted", "all of its data, not
parts of it, is deleted at the same time"; page last modified Jan 5, 2026);
https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist ("Thrown if obtaining a local storage shelf
failed"); https://web.dev/articles/persistent-storage ("Do not ask for persistent storage on page load", "If the user
decided not to grant permission, don't immediately prompt again on the next save", Chrome's heuristics "Has the site
been installed or bookmarked?", "If the request was denied, it can be requested again later", "there is no
programmatic way to tell the browser you no longer need persistent storage"). The Storage Standard
(https://storage.spec.whatwg.org/, robots.txt read the same minute) was fetched but not needed beyond these.

What the app does: `src/engine/store.js` has `keeper(navigator.storage)` (the store stays the only module that
touches storage), carried on the store as `keep`. `keep.state()` only reads `persisted()`, never prompts, and runs
once at start to set the line below. `keep.ask()` is the request: the page calls it after a round is saved and after
recording is turned on (once the microphone check passed), never on load, and it asks at most once per page load
(a second save shares the first answer), so a browser that prompts is not asked again on the next save; a new page
load may ask again, which is what lets Chrome and Safari grant it later, after the site is used more or installed. No
longer back-off is stored, so nothing new is kept and `PRIVACY.md`'s table gains no row. The caller never awaits the
answer: Firefox turns the request into a prompt that waits for the student, and a save must not wait with it. A
missing Storage API, or one that throws, answers 'unknown' and the cautious line stays.

What it says: the Log's Keep a copy section opens with `#keep-state`. The page's own text (shown until the browser
answers, and whenever it has not agreed) says the browser may clear the log, the topics and every recording on its own,
all at once, when the device runs short of space or Prepdraw has not been opened for a while, that opening Prepdraw
often or installing it makes that less likely, and that a downloaded copy keeps it safe. When `persisted()` is true it
says the browser has agreed to keep them, so they are much less likely to be cleared (first written as "until the
student removes them"; softened 2026-10-27 to match WebKit's own words, M2 review round 2, After v1 item 1). `PRIVACY.md` (every row's "When it goes" and
a new section), the privacy page (a new section) and `README.md` say the same. The ballot's "Kept on this device with
this round." and the Log's "N rounds, kept on this device." are left as they are: they say where the data is, and the
film shows them.

Tests: `test/store.test.js` (the keeper with a stand-in manager that refuses, grants, throws or is missing; no
request while the store opens), `test/keep.test.js` (in Chrome with a stand-in `StorageManager`: no request on load,
one after a saved round, none on the next save, one after turning recording on in a new page load, the kept line
after a grant and across a reload, a save that does not wait for a request nobody answers; and with Chrome's own
Storage API, the line matches `persisted()`, which headless Chrome on this Mac answered `false` after a saved round).
Not verified here: Firefox's prompt, Safari's heuristics and an installed app window. Process note: the four
robots.txt requests at 10:00:03Z went out with a shortened curl user-agent string ("curl/8") instead of curl's own;
every later request used curl's default.

**D42. One round open in two tabs can end as two entries in the log.** A new tab takes up a round that is still open in
another one, and from then on each tab has its own copy under the same round id. Nothing typed may be lost without a
word, and a round in the log is never written over by the other copy:

- At start, a saved copy whose round is already in the log is removed only when it holds nothing the log does not: the
  same scores, notes and times, or no outline and no speech yet. Any other copy comes back, and the screen says that the
  round is in the Log already and that saving keeps both.
- A saved copy is matched to the log by its round id or by the moment it was dealt, because a speech can get an id of its
  own.
- Saving a copy that differs from the entry in the log gives it an id of its own, with its own copy of the recording,
  and the screen says that the Log now has both.
- A recording is kept under its round's id. A speech that starts while another tab has the same round, or after it was
  saved, first gets an id of its own. Until one of them is saved, two copies made after the speech share one recording.
- With storage full there is no room for a second copy. A new tab then asks the open tabs which copies they hold
  (`BroadcastChannel`) and leaves those alone. A tab the browser has frozen does not answer, and then both use one copy.

Clearing out recordings that belong to no round reads the recordings, then the rounds in progress, then the log, so a
round that moves from one to the other in the meantime is always seen. Tests: `test/ui-tabs.test.js` and
`test/recording.test.js`, the ones that start with "two tabs".

**D43. Going back to a version from before the tabs had their own rounds can cost a recording.** Such a version reads
only `prepdraw:v1:current`. When it starts, it takes the recording of an unfinished round kept under `current:` and a
few letters for one that belongs to no round, and deletes it; the round itself and the log are not touched. A tab left
open on the old version does not do this: it clears recordings out only when it starts, and once the new service worker
is active (D32) every start gets the new version. (Discarding a round in such a tab does still delete its recording,
even when a new tab has the round too.) So it needs the site to be put back to the old version. Nothing in the new code
can stop the old code, so before doing that, finish or discard unfinished rounds with a recording, or download the
recording.

## Owner decisions before launch (the owner, 2026-10-27 about 16:40 CDT)

- Where it lives: https://aariv.me/prepdraw/ (yes). The page lives at https://aariv.xyz/prepdraw/ now.
- Licence: MIT, holder stays "The Prepdraw authors" (yes).
- Name: Prepdraw; the owner checked, no app of that name on the App Store.
- Starter questions and presets: approved as they are ("good").
- Film: the spoken lines and the cloned voice are approved (yes).
- Film fixes from the stranger review (docs/film/prepdraw-launch-draft.gemini-review.md): yes.
- Deploy (APP-PLAN section 15, steps 2 to 4): approved.

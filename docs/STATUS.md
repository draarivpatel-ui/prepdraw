# Prepdraw status

Updated 2026-10-27 17:11 CDT (22:11 UTC); the Mac clock matched a server Date header to the second.
Last edits: **the owner's launch decisions applied (film fixes and the kept-line wording), 2026-10-27 about 16:45 to
17:11 CDT.** The owner approved the spoken lines, the cloned voice, the stranger review's film fixes and deploy
(`docs/DECISIONS.md`, "Owner decisions before launch"). This round, in the order done:

- **Kept line (MORNING decision 6, M2 review round 2 After v1 item 1).** When the browser has agreed to keep the data,
  the Log now says "This browser has agreed to keep the log, your topics and your recordings, so they are much less
  likely to be cleared, even when the device runs short of space. A downloaded copy is still a good backup."
  (`src/ui/main.js`), and `PRIVACY.md` says "Data a browser has agreed to keep is much less likely to be cleared."
  `test/keep.test.js` holds the new line; D41 notes the change.
- **Cue fix in the app (`site/assets/site.css`).** The 25:00 cue's flash layer covered the cue's time while it ran:
  `.cue-label` had `position: relative; z-index: 1` and `.cue-time` did not. `.cue-time` now has the same two lines,
  so the numerals stay above the wash. No token or colour changed. `node tools/ui-dev/shoot.js` after it: `84
  screenshots`, `no accessibility failures, no page errors, no request outside the site`.
- **Film draft 3** (`docs/film/FILM.md`): the stranger review's fixes, with the words and voice unchanged (the audio
  stream is bit for bit draft 2's). Section below.
- **Hygiene.** The stranger review file committed in `9f3a062` held a home-folder link and en and em dashes, so the
  suite failed on two hygiene tests from that commit on; the links are now plain file names and the dashes are "to"
  or a colon.
- `docs/MORNING.md`: the film paragraph says draft 3, and decision 6 is marked done.

## M2 fix round 1 (builder, real 2026-10-27 09:58 to 10:17 UTC)

- **B1 fixed.** `docs/MORNING.md` now says "the owner" and "you" where it named people, drops the reason in decision
  1, and points to APP-PLAN section 15 step 3 for the repository command instead of spelling out the account.
  `docs/DECISIONS.md` D37 says "the person directing the build". `test/hygiene.test.js` has a new name-free test: no
  tracked file names a GitHub account in a `gh repo` command, a `github.io` address or a `github.com/<account>/<repo>`
  address (the two font projects' licence addresses are the only ones allowed); it fails on the old MORNING line 69.
  The private-word test was run with the director's name, the owner's first name in 15 phrasings that do not hit the
  fixed target address, the surname, the handle, the school and three place names set in `PREPDRAW_PRIVATE_WORDS`
  (never written down): `pass 9, fail 0` over the hygiene file; a regex grep for the first name not followed by `.me`
  over every tracked file printed nothing.
- **B2 fixed (D41).** Sources read this session after each robots.txt: WebKit's storage policy post, MDN's quotas and
  eviction page and its `persist()` page, web.dev's persistent storage article (URLs, quotes and read times in D41).
  `src/engine/store.js` has `keeper(navigator.storage)`, carried on the store as `keep`: `state()` only reads
  `persisted()` (runs at start, never prompts); `ask()` calls `persist()` and is made only after a saved round and
  after recording is turned on, at most once per page load, never awaited by the save. The Log's Keep a copy section
  opens with `#keep-state`: by default (and whenever the browser has not agreed) it says the browser may clear the
  log, topics and every recording on its own, all at once, when space runs short or Prepdraw has not been opened for a
  while, that opening it often or installing it makes that less likely, and that a download keeps it safe; once
  `persisted()` is true it says the browser agreed to keep them until the student removes them. `PRIVACY.md` (every
  row's "When it goes" plus a new section), the privacy page (a new section) and `README.md` say the same. Tests:
  `test/store.test.js` (five keeper tests) and the new `test/keep.test.js` (two file checks and four Chrome runs; with
  Chrome's own Storage API headless Chrome answered `persisted false` after a saved round, and the line matched).
- **Rules:** UIL's robots.txt read again at 2026-10-27T10:01:19Z still disallows `/files/`, so the two UIL time-signal
  rules stay unverified (`docs/research/RULE-SOURCES.md`). Every other preset was verified in M0.
- **Film:** the privacy page now has one more section and the Log's Keep a copy section one more line. The ballot
  line and the Log count line the film shows are unchanged. Whether S12 or S13 needs a recapture is the film agent's
  call (FILM.md remake steps); this fix does not touch the film.

## M2 docs check (docs agent, real 2026-10-27 09:22 UTC)

Checked against the repo, not against the docs: font SHA-256 sums match `THIRD_PARTY_NOTICES.md`; the copyright lines
and licence URLs and Barlow's "Version 1.408" read from each woff2 file's own name table; store names
(`prepdraw:v1:settings`, `prepdraw:v1:current`, IndexedDB `rounds`, `topics`, `recordings`), the `prepdraw-` cache
name, the two-second recording slice, the microphone asked for at turn-on and let go at once, the Log's "Keep a copy"
and "Delete all" sections, the ballot and Log recording downloads, the storage-refused message, `engines` node 22 and
port 8790 all match the text. Not re-run here: a real microphone, or any browser outside headless Chrome.

## Milestone

**M0, skeleton and engine: PASSED** at review round 3 (`docs/reviews/M0-review-3.md`).
**M1, the round end to end with the design bar: PASSED** at review round 2 (`docs/reviews/M1-review-2.md`).
**M2, recording, offline, hardening, docs: PASSED** at review round 2 (`docs/reviews/M2-review-2.md`, no blockers).
Review round 1 FAILED (`docs/reviews/M2-review-1.md`) on B1 (names and the account handle in MORNING and DECISIONS) and
B2 (no request for persistent storage, and nothing said the browser may clear the log); round 2 found both fixed.
After v1, first item (the Log's "kept" line and one `PRIVACY.md` sentence were a little stronger than WebKit's own
words for Safari): done 2026-10-27, "much less likely to be cleared".
**M3, the launch film: PASSED** at review round 2 (`docs/reviews/M3-review-2.md`, no blockers, three should-fixes). A
stranger review by agy (Gemini) followed (`docs/film/prepdraw-launch-draft.gemini-review.md`); the owner approved the
words, the voice and those fixes, and **draft 3 carries them** (not yet reviewed by a fresh agent).

## Film (M3), draft 3 (film fix agent, 2026-10-27 about 16:45 to 17:10 CDT)

- `docs/film/prepdraw-launch-draft.mp4` (tracked, 19,525,250 bytes, SHA-256 `a632bbe2...9f569c00`): draft 3, 51.15 s,
  1534 frames, 1920x1080 at 30 fps, AAC stereo 48 kHz; audio stream MD5 `2946cfab...5d78d`, the same as drafts 1
  and 2. Draft 2 is kept as `docs/film/prepdraw-launch-draft-v1.mp4` (the same blob git already held). Picture
  recaptured from this commit's working tree in a scratch copy, then deleted.
- Fixes: the end card shows `aariv.me/prepdraw` (reads at 640x360). The page lives at
  https://aariv.xyz/prepdraw/ now. Save round (S11) and the TFA rows (S14) are clear of the captions; S02, S12, S13
  and S14 push in on one readable thing each; S10 keeps the time card whole; the 25:00 cue reads through its flash
  (the app fix above, plus a push in on the cues); the band runs on S02 to S14 including S13 (S01 keeps the app's own
  footer line). FILM.md has the table, with the frame times checked.
- Checked on the final file: frames at 26 moments looked at, 12 of them at phone size; ffprobe; audio MD5; dark-edge
  count on all 1534 frames (content only, no border; 0 from 21.4 s to the end); freezedetect clean; the capture made
  no outside request. Not rerun (same sound): loudness, silence, Whisper. Not done: a stranger test of draft 3 and a
  person listening.

## Film (M3), draft 2 (film agent, round 2; finished real 2026-10-27 09:45 UTC = 04:45 CDT)

- `docs/film/prepdraw-launch-draft.mp4` (tracked, 17.0 MB, SHA-256 `66be5c39...69b7fc15`): draft 2, 51.15 s,
  1920x1080 at 30 fps, AAC stereo 48 kHz. Picture recaptured from commit `47c996c` (same `site/` and `src/` as
  `baba2f6`); the sound is draft 1's AAC stream copied unchanged (audio MD5 `2946cfab...5d78d` in both files), because
  the words and the timeline did not change and draft 1's voice and music files were deleted with its scratch.
  `docs/film/FILM.md` (rewritten for draft 2) has what changed and why, the shot list, the spoken words for the owner
  to approve (unchanged), every check with its numbers and the known issues; `docs/film/pipeline/` remakes it.
- Review round 1 B1 fixed: `pipeline/overlays.mjs` places each overlay at its own padding (0,0 for the full-frame
  `paper` and `band`) and stops if one would leave the viewport. Every frame measured (luma under 30 counted in from
  each edge at mid-frame): 0 on all four edges from 45 s to the end; the only non-zero edge in the film is the left
  edge at 6.4 to 7.9 s, 1 to 5 px, the topic card text passing the edge during S02's pan.
- Should-fix 1 to 4 done: opaque band (no footer ghost at 38 s); current privacy page order; speech shots reframed so
  the Stop row sits wholly under the band; the S10 caption is a callout beside the clock, up from 32.65 s when the
  clock turns red; S12's demo tag off the Delete column. Also: the end card's deck shadow no longer ends in a hard line,
  and S12 no longer ends with the wordmark cut. Should-fix 5 (25:00 milestone contrast) is the app's CSS, left for M2.
- Measured on the shipped file: ffprobe as above; freezedetect and silencedetect (both strengths) clean; -13.7 LUFS
  (ebur128), true peak -1.88 dBTP; still 13 percent, all of it the end card (46.5 to 51.0 s, allowed by VIDEO-PLAN
  check 5), 4 percent before 45.8 s; mlx Whisper 1 error ("your" heard as "our"); tesseract truth lint clean.
- Not done: the stranger test by a second model (the one agy call failed with HTTP 401 on both attempts, reported, not
  fixed); nobody has heard the voice or the music. Captions still cover some non-spoken parts of screens (FILM.md).
- Review round 2 (real 2026-10-27 09:58 UTC): PASS, no blockers (`docs/reviews/M3-review-2.md`). Should-fix: L15 may
  say "our" (Whisper hears it too), the app's wordmark is cut at the left edge at 2 to 4 s, and the fading caption at
  44 s reads through the TFA rows. If the M2 fix for B2 changes the Log line "kept on this device" or the privacy
  page, S12 or S13 must be recaptured (FILM.md remake steps 1, 3, 5, 6).
- Next: the owner listens, approves every spoken word and the use of the cloned voice; a working agy (or a Sonnet
  stranger) runs VIDEO-PLAN check 1.

## What M2 delivered (APP-PLAN section 10, M2), with where each is checked

1. F1 from M1 review round 2, the 25:00 announcement: `src/ui/announcer.js` joins words said in one moment and holds
   each text at least a second (D30). `test/announcer.test.js`; `test/ui.test.js` reads `#announcer` on every frame
   at 25:00 left (it fails with the old code: frames `["", "25 minutes left of prep."]`).
2. Offline and installable: `site/sw.js` (the build writes its file list and version, D32), `site/manifest.webmanifest`,
   a per-path policy in `_headers` with the worker's own `connect-src 'self'` (D31), the offline state in Settings and
   the home page's offline line (D33). `test/sw.test.js`, `test/offline.test.js`, `test/headers.test.js`,
   `test/build.test.js`.
3. Export JSON and CSV in the Log (local dates, the reader's date in the file name, "Against the limit" words, D34),
   Delete all with one confirmation that clears every store, the caches and the worker (D35), and a localStorage
   fallback log moved into IndexedDB when it opens (D36). `test/logtools.test.js`, `test/ballot.test.js`,
   `test/store.test.js`, `test/browser.test.js`.
4. `README.md`, `PRIVACY.md`, `LICENSE` (MIT, matched to the SPDX text; holder "The Prepdraw authors", D37),
   `docs/MORNING.md`, and a privacy page naming every store. `test/hygiene.test.js` (writing rules over every doc).
5. Audio self-recording (D38): off by default, feature-detected, the microphone asked for only when turned on, kept
   in IndexedDB every two seconds, played, downloaded and deleted with Undo, gone with its round.
   `test/recording.test.js`, `test/recorder.test.js`.
6. Hardening (D40): a loading line and a never-started error, every error with its recovery, storage full, no
   IndexedDB, microphone refused, missing and unsupported, and a refresh at the draw, prep, the running speech and a
   half-scored ballot. `test/hardening.test.js`, `test/recording.test.js`, `test/ui.test.js`.
7. Rules: UIL's robots.txt re-read at 2026-10-27T09:00:56Z and again at 10:01:19Z still disallows `/files/`, so the
   two UIL time-signal rules stay unverified; NSDA and TFA were verified in M0 and no quote changed
   (`docs/research/RULE-SOURCES.md`).
8. Keeping the data (D41, fix round 1 for B2): the browser is asked for persistent storage only after a saved round or
   turning recording on, once per page load, never awaited; the Log, the privacy page, `PRIVACY.md` and `README.md`
   say the browser may clear the data on its own until it agrees. `test/keep.test.js`, `test/store.test.js`.

## Acceptance lines, as the builder ran them in fix round 1 (in the repo, nice -n 10, perl alarm, after the last code edit)

- Headless Chrome with `Network.emulateNetworkConditions` offline after one load runs a full round:
  `test/offline.test.js`, "after one load the room works offline: a full round with the network cut and then with the
  server gone", passes. It also shuts the server down and runs the round again (draw, choose, prep to 0:00 across an
  offline reload, speech past 7:00, ballot saved, log row "Over 7:00 by 0:05"), and checks the worker kept exactly
  the build's list and that `Page.getInstallabilityErrors` is empty.
- A recording made in the headless run plays back and deletes: `test/recording.test.js`, "a speech is recorded as it
  goes, plays back on the ballot and in the Log, downloads, and deletes with Undo", passes with the stand-in
  microphone (D39); the real-microphone test skips itself with "headless Chrome's fake microphone gave no answer on
  this machine". Not checked here: a real microphone, or the audio clock moving (review round 1 ran Chrome's real
  encoder on a Web Audio stream and it played).
- The CSP meta and `_headers` agree: `test/headers.test.js` passes, and the build checks it again.
- `dist/` has no third-party URL but the rule-book and topic links: `test/build.test.js` passes.
- The privacy canary is never read: `test/offline.test.js` puts invented secrets inside the served folder and beside
  it; neither is requested or cached.
- Every doc reads clean under the writing rules: `test/hygiene.test.js` passes (dashes, labels, emoji, home paths,
  emails, phone numbers, and now no GitHub account); the private-word run with the names set passed (B1 above).
- B2: `test/keep.test.js` passes (no request on load; one after a saved round; none on the next save; one after
  turning recording on; the kept line after a grant; a save that never waits; the line matches real Chrome).

## Test summary (run after the last edit to any tracked file, this one included)

`node --test --test-concurrency=2 "test/**/*.test.js"`: `tests 235`, `pass 234`, `fail 0`, `cancelled 0`, `skipped 1`, exit 0 (the one skip is the private-word test, which
needs `PREPDRAW_PRIVATE_WORDS`; the real-microphone recording test, which skipped itself in every earlier run on this
Mac (D39), ran and passed this time). Run in the repository after the last edit to any tracked file, this one
included. Before it, after the last change under `site/` and `src/`: `node tools/check-no-network.js`: `OK, 29 files`;
`rm -rf dist && node tools/build.js`: `build: OK, 34 files in dist`; a search of `dist/` for a home-folder path prints nothing (exit
1); `node tools/ui-dev/shoot.js`: `84 screenshots`, `no accessibility failures, no page errors, no request outside the
site`. Not rerun this round: `node tools/e2e/real-clock.js` (no clock code changed).

## Next exact step

Deploy, which the owner approved (APP-PLAN section 15, steps 2 to 4), is the next step and belongs to another agent:
a clean copy with no history, the public repository and Pages, then the live check. Before or alongside it, optional:
a fresh agent reviews film draft 3 against `docs/film/prepdraw-launch-draft.gemini-review.md`, and a person listens
to the voice and music once. Still open from MORNING: one real-microphone recording by hand in Chrome.

## Known problems and notes

- Headless Chrome on this Mac: `getUserMedia` never answered (fake device or not, permission granted or denied), so
  the recording tests use `tools/e2e/fake-mic.js` (D39); `Storage.overrideQuotaForOrigin` did not hold once the worker
  had run, so storage full is a thrown `QuotaExceededError` (D40). MORNING.md asks for one recording by hand in Chrome.
  A macOS microphone prompt for Google Chrome may have been raised by those probes; nobody answered one.
- Persistent storage (D41) is checked in headless Chrome only, with a stand-in and with Chrome's own API (which
  answered `false` here). Firefox's prompt, Safari's heuristics and an installed app window were not tried.
- Git: pass the build brief's name and email with `git -c` on every commit (the repo's local `user.name` is wrong);
  never write the handle or the address into a tracked file. Add files by name.
- Commit dates: the Mac clock was correct on 2026-10-27 evening, and that round's commit used it. Earlier rounds set
  `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` from `realtime.py --iso` in two separate `export`
  lines, then check with `git log -1 --format='%aI %cI'`. Commits `3f8ccf1`, `da86ab1` and `39cd021` have a committer
  date about 9 hours behind; left as they are (rewriting history is ask-first).
- agy login fails with HTTP 401 since the clock was set back; the build brief says report it, do not fix it. Not used
  in M2.
- Both M1 reviews' "After v1" lists stay for the owner (`docs/reviews/M1-review-2.md`); none was changed in M2.
- Screenshots: `docs/screenshots/*.png` is gitignored; `shoot.js` deletes the old PNGs before a full run.
- The virtual-time round finishes its ballot in a second tab because IndexedDB does not complete while Chrome's
  virtual time is paused (D24).

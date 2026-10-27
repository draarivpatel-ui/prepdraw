# Prepdraw launch film, draft 3 (the stranger review's fixes)

Draft 3 made 2026-10-27 between about 16:45 and 17:10 CDT by a film fix agent, after the owner approved the spoken
lines, the cloned voice and the fixes from the stranger review (`docs/DECISIONS.md`, "Owner decisions before launch";
`prepdraw-launch-draft.gemini-review.md`). The words and the voice did not change: draft 3 carries draft 2's
soundtrack, bit for bit. **Nothing is public.**

## The file

- `docs/film/prepdraw-launch-draft.mp4`, 19,525,250 bytes, tracked in git (under the 40 MB limit), SHA-256
  `a632bbe2d1e38e17eafb03641a9f42e8742d1cfbe5b609b299e8e8929f569c00`.
- ffprobe: `duration=51.150000`, video `h264` 1920x1080 at `30/1`, 1534 frames, audio `aac` 48000 Hz, 2 channels.
- The picture is the real app on demo data, captured again for draft 3 from the working tree that this commit holds
  (the `site/` and `src/` below, including the cue fix and the softer kept line, which no film screen shows).
- The sound is draft 2's soundtrack copied in without re-encoding: the audio stream MD5 (`ffmpeg -i <file> -map 0:a -c
  copy -f md5 -`) is `2946cfab425dba68ef8d12c95f45d78d` for draft 1, draft 2 and draft 3.
- Draft 2 is kept beside it as `docs/film/prepdraw-launch-draft-v1.mp4` (16,976,318 bytes, SHA-256
  `66be5c3946d87877d5a0a7f780c488ef110afc4a1f3164c04c9a107469b7fc15`, the same blob git already held, so the
  repository does not grow by it).

## What changed from draft 2, and why

| Stranger review item | What draft 3 does | Checked on frames of the final file at |
|---|---|---|
| The end card gives no address, so a viewer cannot find it | A new line under "Free, in Your Browser": `aariv.me/prepdraw` in the app's accent blue, 64 px (about 21 px on a 640 px wide phone frame). The deck moved up 60 px to make room | 48 and 50 s, full size and scaled to 640x360 (reads by eye) |
| The caption covers Save round (S11, 34.7 to 38.3 s) | The S11 caption is a two-line plate ("Score Your Own / Ballot") pinned in the empty space right of the ballot column, the same beside-the-subject callout S10 already uses | 35.0 and 37.8 s: Save round and Discard round whole and clear |
| The caption covers the two TFA rows (S14, 43.8 to 45.8 s) | The setup still is captured scrolled down 180 px (`capture.mjs` logs `setupScroll`), so the whole format list sits above the caption; only the Custom row is under it | 44.0 and 45.5 s: all six league formats clear |
| Too fast to read: five topic cards (S02), the log (S12), the privacy page (S13), the format list (S14) | Framing, not time (the voice is fixed). S02 ends pushed in on cards 4 and 5 (zoom 2.4), so the card chosen next reads; S12 pushes in on the new round at the top of the log (zoom 1.8); S13 on the privacy page's opening paragraph ("Nothing is sent anywhere ... no accounts and no analytics", zoom 2.2); S14 holds the six formats at zoom 1.3 | 7.5 and 7.9, 39.0 and 39.5, 41.0 and 42.5, 44.0 and 45.5 s |
| S10 crops the time card off the right edge | The S10 camera ends at zoom 1.175 centred at x 712, so the view runs to x 1325 CSS px and the card (1030 to 1245) stays whole | 33.5 and 34.5 s |
| The highlighted 25:00 cue is unreadable | Two parts. In the app (`site/assets/site.css`): the cue flash layer sat above the time, because `.cue-label` had `position: relative; z-index: 1` and `.cue-time` did not, so the wash covered the numerals while the flash ran; `.cue-time` now has the same two lines, and the numerals stay on top in the app as well as in the film. In the film: S06 pushes in on the clock and the four cues (zoom 1.75), and its caption is a two-line plate right of the clock, so it no longer sits on the cue rows | 19.9, 20.0, 20.3 and 21.9 s: "25:00" readable through the flash |
| The disclaimer band is missing on S13 | The band now runs on every shot from S02 to S14, S13 included. S01 still shows the app's own footer line (the same sentence) and no band, because at S01's framing the band would sit on that footer and cut it in half | 42.5 s |
| Not in the review | S01 barely moves now (zoom 1.00 to 1.02), so neither the wordmark nor "Settings" is cut (the architect's "wordmark cut at 2 to 4 s"); S02's caption sits at the bottom right, on card 5's blank lower half, and the view ends above the key hint row; the S06 and S12 "Demo data" tags moved into empty space | 2.5, 7.9, 20.3 and 39.5 s |

## What a viewer sees and hears

The first five seconds say what it is: the voice says "This is Prepdraw, a free practice room for extemporaneous
speakers" from 0.4 s to 4.7 s while the real draw deals five cards face down and flips them, the app's own header
reads "Prepdraw", and the caption reads "A Practice Room for Extemp". Then one demo round, start to finish.

| Shot | Time (s) | Picture (the real app) | Caption |
|---|---|---|---|
| S01 | 0.00 to 5.08 | Draw screen; the deal and the flip, as the app animates them | A Practice Room for Extemp |
| S02 | 5.08 to 8.14 | The five face up topics; the camera glides right and pushes in on cards 4 and 5 | Practice Like It Counts, bottom right |
| S03 | 8.14 to 11.67 | Card 5 chosen by keyboard (key 5); the others fall away; prep starts at 30:00 | Run It Like a Tournament |
| S04 | 11.67 to 16.03 | The prep screen dims; Draw, Prep, Speak and Score land on their spoken words (the app's four steps) | the four words |
| S05 | 16.03 to 17.97 | The whole prep screen, the clock running | Start With Prep |
| S06 | 17.97 to 22.18 | Push in on the clock and the four cues; at 25:00 the first cue is marked done | Thirty Minutes, With Cues (two lines, right of the clock) |
| S07 | 22.18 to 26.88 | The outline pad; the third point and a second source are typed at an uneven pace | Your Outline as You Go |
| S08 | 26.88 to 29.44 | Prep finished, the speech screen at 7:00, speaking started with the space bar | Seven Minutes to Speak |
| S09 | 29.44 to 31.34 | 3:01 left; the practice signal card turns from 4 to 3 | Time Cards Count You Down |
| S10 | 31.34 to 34.67 | 0:02 left, then 7:00 passes at 32.65 s; overtime counts in red, "Time. Finish the sentence you are in, then stop."; the time card stays whole | Overtime Shows in Red, beside the clock, from 32.65 s |
| S11 | 34.67 to 38.32 | The ballot; seven scores set one by one as the page scrolls; a note typed; Save round in view at the end | Score Your Own Ballot (two lines, right of the ballot) |
| S12 | 38.32 to 40.40 | The log, pushing in on the new round on top; the six invented rounds are marked "Demo data" | Every Round in Your Log |
| S13 | 40.40 to 43.78 | The page "What Prepdraw stores", pushing in on its opening paragraph | No Account, Nothing Uploaded |
| S14 | 43.78 to 45.76 | The room ready for the next round, scrolled to the six formats, a slow push in | That's the Whole Round |
| S15 | 45.76 to 51.15 | End card on the app's paper colour: the deck card with the wordmark, "Free, in Your Browser", `aariv.me/prepdraw`, the non-affiliation line, "Shown with demo data"; music tail | the end card text |

Fixed lines: an opaque band along the bottom carries "Prepdraw is an independent practice tool, not affiliated with
or endorsed by UIL, the NSDA or TFA" (28 px) on every shot from S02 to S14, S13 included since draft 3; S01 shows the
app's own footer line (the same sentence) instead. A "Demo data" tag (30 px) sits on S06,
S07, S11 and S12, where invented outline, ballot and log content shows. The topic is from the app's starter pack
(practice questions written for Prepdraw); the outline text, the note and the six older log rounds are invented for
the film.

## The spoken words, for the owner to approve

Fifteen lines, 123 words, read by the local Chatterbox voice clone made from the owner's reference clip (read in place,
never copied or uploaded), `exaggeration` 0.35, `cfg_weight` 0.7, one line per file, niced, one job at a time.

| Line | Words |
|---|---|
| L01 | This is Prepdraw, a free practice room for extemporaneous speakers. |
| L02 | Practice alone never feels like the real thing. |
| L03 | Prepdraw runs the round the way a tournament does. |
| L04 | Draw your topics, pick one, then prep, speak, and score. |
| L05 | Let's start with prep. |
| L06 | Thirty minutes on a big clock, with cues that keep you on pace. |
| L07 | Your answer, three points and sources go on the outline as you work. |
| L08 | Then stand up and speak. |
| L09 | Time cards count you down. |
| L10 | Run past seven minutes, and it shows in red. |
| L11 | When you're done, score your own ballot and note what to fix. |
| L12 | Every round lands in your log. |
| L13 | No account, and nothing is ever uploaded. |
| L14 | That's the whole round. |
| L15 | Prepdraw, free in your browser. |

As one read: "This is Prepdraw, a free practice room for extemporaneous speakers. Practice alone never feels like the
real thing. Prepdraw runs the round the way a tournament does. Draw your topics, pick one, then prep, speak, and score.
Let's start with prep. Thirty minutes on a big clock, with cues that keep you on pace. Your answer, three points and
sources go on the outline as you work. Then stand up and speak. Time cards count you down. Run past seven minutes, and
it shows in red. When you're done, score your own ballot and note what to fix. Every round lands in your log. No
account, and nothing is ever uploaded. That's the whole round. Prepdraw, free in your browser."

Changes from `SCRIPT.md` (the research draft), and why:
- L01 says "extemporaneous" instead of "extemp". Whisper heard the clone's "extemp" as "XTEM" in three takes (two
  spellings, two seeds) and "extomp" once; the full word came back exact in both takes tried. A stranger also knows the
  full word. The caption keeps the short form, "A Practice Room for Extemp".
- "Prepdraw runs the round the way a tournament does" replaces "runs a real round for you", which is APP-PLAN's own
  description (section 7) and claims less.
- L04 names the app's four steps (Draw, Prep, Speak, Score, the step bar on every round screen).
- L13 is the fallback line SCRIPT.md gave for the case where the offline claim is not yet proven: "No account, and nothing
  is ever uploaded." The film makes no offline claim. M2 has since added a service worker and an offline round test;
  the line can go back to "it still works offline" once the M2 review passes and the owner wants it.
- L15 is the second take (seed 11): the first one transcribed as "WebDraw".

Every claim and where the app shows it: free (README and the end card, not deployed); a practice room for extemp
(the app); the round the way a tournament does (draw, prep 30:00, speak 7:00 from `src/engine/formats.json`); draw,
pick, prep, speak, score (the step bar); thirty minutes, big clock, cues (prep screen, the milestones); answer, three
points, sources, outline (the outline pad); time cards (the practice signal card, labelled "Practice signals, not
every league gives them"); past seven minutes in red (overtime screen); score your own ballot and note what to fix
(ballot, "Notes for next time"); every round in your log (log screen); no account and nothing uploaded (the page "What
Prepdraw stores": "Nothing is sent anywhere ... there are no accounts and no analytics"); in your browser (it is a web
app). No numbers, users, results, AI or league endorsement are claimed. No URL is spoken; since draft 3 the end card
shows the address the owner chose, `aariv.me/prepdraw` (nothing is deployed there yet).

## Checks run on the draft 3 file

Rerun on the final file: frames pulled with ffmpeg seeks at 2.5, 6.5, 7.5, 7.9, 9.0, 19.9, 20.0, 20.3, 21.9, 33.5,
34.5, 35.0, 37.8, 38.4, 39.0, 39.5, 40.3, 41.0, 42.5, 43.6, 44.0, 45.5, 45.6, 48, 50 and 50.9 s and looked at, twelve
of them at 640x360 (the phone test); the audio MD5 above; ffprobe above; the edge measurement on all 1534 frames
(luma under 30 counted in from each edge at mid-frame): 15 frames are non-zero, all content sliding past an edge
during a push-in, never a border: the left edge 1 to 5 px at 6.0 to 7.6 s (S02's card text), the right edge 1 to 2 px
at 19.5 s and the top edge 1 to 4 px at 21.0 to 21.3 s (S06's topic line); 0 on every edge from 21.4 s to the end;
`freezedetect=n=0.001:d=1` reports no freeze; frames whose mean change from the one before is under 0.15 (of 255):
7.2 percent before 45.8 s, 15.5 percent over the whole film (the end card drifts slowly). The capture made 0 requests
outside the local server and no page errors, and every seeded event ran within 3 ms of its plan. `test/hygiene.test.js`
passes with the address in `overlay.html`. Carried over from draft 2 without a rerun, because the sound is the same
stream: loudness, silence and the Whisper transcript. Not done: a second stranger test of draft 3, and a person
listening to the voice and music.

## Checks run on the shipped draft 2 file (VIDEO-PLAN.md, the nine checks, plus the edge measurement)

1. **Stranger test: not done by a second model.** The one agy call (gemini-3.8-flash-high, given only three sheets of
   one frame a second and the narration text, no product docs, no audio, playback forbidden) failed both wrapper
   attempts with `Eligibility check failed: UNAUTHENTICATED (code 401)`, as in round 1; reported, not fixed, as the
   build brief says. No second call was made. This agent has no subagent tool, so the Sonnet stranger was not run
   either. My own cold read of the frames: the product, its name and what it is for are on screen and spoken by 0:05;
   one benefit (a round run the way a tournament does) by 0:12.
2. **Phone test:** all 51 one-a-second frames looked at by eye at 640x360 (three sheets); every caption reads. The 28
   px band and the app's own small text are small at that size. tesseract at 640x360 is unreliable on the dark caption
   plates (it misses some captions at that size, before and after a 2x upscale), so the by-eye read is the evidence.
3. **Titler lint:** the 13 captions, the four title words and "Free, in Your Browser" are Title Case with no closing
   period (`pipeline/overlay.html`, unchanged). tesseract on the 51 full-size one-a-second frames found 13 of the 14
   caption strings as written; it never reads "No Account, Nothing Uploaded" whole (on a crop of the caption it gives
   "No count, Nothing Uploa ted"), and that caption was read by eye at 41, 42 and 43 s.
4. **Truth lint:** tesseract on the same 51 frames matched none of untitled, error, undefined, NaN, a home-folder path, an email address or
   any private word. Demo content is labelled.
5. **Motion:** the VIDEO-PLAN energy command on the shipped file: `51.0s sampled; still(<0.15)=13% low(<0.5)=30%`.
   The only still run of 0.5 s or more is the end card, 46.5 to 51.0 s, which VIDEO-PLAN check 5 allows (it drifts
   2.5 percent, below the stillness threshold on flat paper). Before 45.8 s still time is 4 percent. Draft 1 measured
   7 percent with no run over 0.5 s only because its end card's black border shrank as the card zoomed.
   freezedetect (`n=0.001:d=1` and `n=0.003:d=2`) reports no freeze.
6. **Sound:** ffmpeg ebur128 on the shipped file: integrated -13.7 LUFS, LRA 2.7 LU, true peak -1.9 dBFS; the
   loudnorm measure gives -13.88 LUFS and true peak -1.88 dBTP. `silencedetect=noise=-45dB:d=0.5` and the stricter
   `noise=-35dB:d=0.3`: no silence. mlx Whisper (large-v3-turbo, offline) on the shipped file against the words above,
   with "PrepDraw" counted as Prepdraw and "30" as thirty: 1 error, "your" heard as "our" in L15 (120 words when a
   contraction counts as one word, 0.83 percent; draft 1's count of 123 gives 0.81 percent). Faster-whisper has no
   cached model, so mlx Whisper did the check. **Nobody has listened to the voice or the music**: no local model hears
   them. A person must, before anything is public.
7. **Frames from the shipped MP4:** every check above ran on the final file; the frames looked at were pulled from it
   with ffmpeg seeks from the committed file (SHA-256 above), one a second (0 to 50 s) plus 1, 6.5, 17, 32.7, 33 and
   37.5 s, and full-size crops at 12, 22, 32.7 and 38 s.
8. **Privacy:** captured in a throwaway headless Chrome profile under `/private/tmp/prepdraw-build/`, deleted after,
   served on 127.0.0.1 from a `git archive` snapshot of `47c996c`; every request the pages made was recorded and none
   left the local server (`outside requests 0`, `errors []`). No personal window, name, school or city is in any frame.
   The log's dates come from the Mac clock (about 9 hours slow) and are not personal.
9. **Nothing public:** no upload, post or link. The film waits for the owner.
10. **Edges (added for round 2):** described in the table above; `0` on every edge from 45 s to the end.

Music: draft 1's single ACE-Step take (`pipeline/music.json`), carried over unchanged with the voice. Draft 1 measured
it at RMS per 5 s between -14.5 and -16.3 dBFS over the part used, sitting 13 dB under the voice while it speaks and
lifting about 4 dB under the end card, faded out over the last 1.6 s; those figures were not remeasured, since the
sound is the same stream.

## Known issues

- **The words and the voice need the owner.** The voice is a clone; the owner has not heard it. "your" in the last line
  may sound like "our" (Whisper heard "our"). "Prepdraw" may sound like two words (Whisper writes "PrepDraw").
- **Music and voice unheard by any person.** Levels and the transcript are measured; taste is not.
- **No second-model stranger test** (agy 401, above).
- **Captions still cover parts of some screens, none of them a control the film is showing:** S03 and S05 cover lower
  cue rows; S07 covers the line under the outline pad; S02 passes over the key hint row for about a second mid-push;
  S12 covers the left end of the fourth (demo) log row, which the frame edge cuts anyway; S13 covers the second and
  third lines of the first list item, below the paragraph the shot is about; S14 covers the Custom row. In S07 the
  "Demo data" tag sits on the right end of the outline's lower fields. S06's topic line slides off the top edge as the
  camera pushes in.
- S14 cuts the right end of the "Draw from" menu at the frame edge, to keep the formats large enough to read.
- The deal is made repeatable by a seeded `Math.random` injected into the capture tab, and the clock states (25:02 left,
  3:01 left, 0:02 left) are seeded through the app's own refresh-restore, so the film jumps in time only at cuts.
- On-screen dates in the log are the Mac clock's (Oct 26, about 7:27 PM) and the new round shows 5:08 of prep used,
  because the film finishes prep early.
- The S04 title dims the room to 18 percent; the clock still ticks under it.
- If a later commit changes a screen in the film, recapture with the pipeline below; draft 2's picture took about 5
  minutes end to end.

## How to remake it

All scripts are in `docs/film/pipeline/`; run them niced, one heavy job at a time, from a scratch folder `$S` under
`/private/tmp/prepdraw-build/`. Python is the launch-video-clone skill's venv (`~/.local/share/launch-video-clone/venv`),
Whisper is `~/.venvs/mlx-whisper`, Chatterbox is `~/chatterbox-venv`; no installs.

1. Snapshot: `git archive <commit> | tar -x -C $S/app`, then `node tools/build.js` in it, and copy `overlay.html` and
   `overlay.css` into `$S/app/dist/film/`.
2. Voice (only if the words change): `VOICE_REF=<the owner's reference clip, path in the build brief> nice -n 10
   ~/chatterbox-venv/bin/python voice.py lines.json $S/audio/v1`, then `words.py` (mlx Whisper per line) and
   `timeline.py $S/audio/v1 timeline.json` (cuts 0.42 s after each line's last sound).
3. Capture: `FORCE_DPR=1 PREPDRAW_SCRATCH=$S FILM_APP=$S/app node capture.mjs timeline.json $S/cap/v1` (real time,
   DevTools screencast, under a minute), then `FILM_APP=$S/app node overlays.mjs $S/cap/ovl`. Check each take's
   `index.json` event log (planned against ran) before trusting the seeded moments.
4. Music (only if the timeline changes): `ace_music.sh` with the values in `music.json`; run `silencedetect` on the take.
5. Picture: `compose.py timeline.json $S/cap/v1 $S/cap/ovl $S/out/picture.mp4` (under a minute); `--frames a:b --png
   <dir>` renders a few frames to look at first.
6. Sound and mux: with new voice or music, `mix.py timeline.json $S/audio/v1 <music.wav> $S/out/picture.mp4 <film.mp4>
   $S/out`. With the words and timeline unchanged (as in draft 2), copy the old film's sound instead:
   `ffmpeg -i picture.mp4 -i <old film> -map 0:v -map 1:a -c copy -t 51.15 -movflags +faststart <film.mp4>`, and compare
   the audio MD5 of both files.
7. Rerun the checks above on the result, the edge measurement included.

The capture tools import the snapshot's own `tools/serve.js`, `tools/e2e/chrome.js` and `tools/e2e/app.js`, so a
change to those helpers can break the capture. Lessons from making it: `docs/film/LESSONS.md`.

# Prepdraw, for the morning

## In one paragraph

Prepdraw is a free practice room for extemp speakers that runs in a web browser. It deals topic cards, runs the
30-minute prep clock with milestone cues and an outline pad, runs the 7-minute speech clock with time signals and
overtime in red, can record the speech (audio only, off unless turned on), lets the speaker score the speech on the
UIL ballot categories, and keeps a log that can be downloaded as a file. It has no account and no server, sends nothing
anywhere, and after one visit it opens with the Wi-Fi off. **It is ready to deploy.** All four milestones (the engine,
the round and its design, recording and offline and hardening, and the launch film) passed review by fresh agents, and
the final architect sign-off (`docs/reviews/ARCHITECT.md`) says **"SHIP"** with **no must-fix items**. The suite reran
green in a clean copy (235 tests, 233 passed, 0 failed, 2 skipped on purpose). What is still open is yours, listed
below. The app is **not deployed**, and nothing will be until you say yes.

## How to open it

In Terminal:

```sh
cd prepdraw   # the folder this repository was cloned into
node tools/build.js
node tools/serve.js
```

Then open http://127.0.0.1:8790/ in Chrome and press "Open the practice room". Press Ctrl and C in Terminal to stop it.

The first thing to try: once the room has loaded, **turn Wi-Fi off and reload the page. It still opens and runs a whole
round.** Settings shows "Saved in this browser" when the offline copy is ready.

Two things worth knowing. Until the browser agrees to keep Prepdraw's data, it may clear the whole log on its own (Safari
can, after seven days with no visit). Prepdraw asks the browser to keep it when a round is saved or recording is turned on,
and the Log's "Keep a copy" section says whether it agreed. Downloading the log now and then is the safe habit.
The second is recording. Headless Chrome's test microphone never answered on this Mac, so the automatic tests feed the
recorder a made-up tone. Please try it once by hand in Chrome (Settings, turn on "Record my speech", allow the
microphone, give a short speech, press play on the ballot). No person has pressed that button yet.

## The screenshots

They are in `docs/screenshots/`, 84 pictures, made fresh this morning from the built app
(not kept in git; `node tools/ui-dev/shoot.js` makes them again). Each step is shown at laptop width (1280) and phone
width (390), light and dark. The file name is `<number>-<step>-<width>-<theme>.png`, for example
`06-cards-1280-light.png`. The accessibility pass reported zero failures on all 84.

| No. | Step | What it shows |
| --- | --- | --- |
| 01 | home | The home page |
| 02 | round-empty | The practice room on a first visit |
| 03 | topics | The topic bank with the starter questions added |
| 04 | setup | The format chosen, with its rules and sources open |
| 05 | dealing | The deal, cards face down |
| 06 | cards | Cards face up, choosing, with the decision cue |
| 07 | prep-start | Prep begins and the clock is running |
| 08 | prep-cues | Prep at minute 12 with the outline filled in |
| 09 | prep-over | Prep over, clock at 0:00 |
| 10 | speech-ready | The speech screen before starting |
| 11 | speech-signals | The speech at 3:20 with a time card |
| 12 | speech-overtime | Past 7:00, overtime in red, "finish the sentence" |
| 13 | ballot | The self-ballot with scores and notes |
| 14 | log | The log with the new round and invented demo rounds |
| 15 | settings | Settings, recording on, offline copy saved |
| 16 | rec-speech | A second round, the speech being recorded |
| 17 | rec-ballot | The ballot with the recording to play, download or delete |
| 18 | rec-log | The log playing a recording |
| 19 | log-tools | Keep a copy and Delete all, with the one confirmation open |
| 20 | privacy | What Prepdraw stores |
| 21 | not-found | The page-not-found screen |

The Mac clock is about 9 hours slow, so any date inside a screenshot reads 9 hours behind. That is the machine, not the app.

## The film

`docs/film/prepdraw-launch-draft.mp4`, now draft 3 (the stranger review's fixes, same words
and voice; draft 2 is kept as `prepdraw-launch-draft-v1.mp4`), **51.15 seconds**, 1920 by 1080, made from the
real app running on invented demo data. The voice is a computer clone of the owner's voice made on this Mac, and the
music is computer-made. It is a draft. Nobody has listened to the voice or the music (they were only measured), and a
second AI model could not give a stranger's view because its login failed. `docs/film/FILM.md` has the shot list and the
checks.

**The owner must approve every spoken word, and you must say whether the cloned voice may be used at all, before the film
goes anywhere.** The fifteen lines (123 words), exactly as spoken:

1. This is Prepdraw, a free practice room for extemporaneous speakers.
2. Practice alone never feels like the real thing.
3. Prepdraw runs the round the way a tournament does.
4. Draw your topics, pick one, then prep, speak, and score.
5. Let's start with prep.
6. Thirty minutes on a big clock, with cues that keep you on pace.
7. Your answer, three points and sources go on the outline as you work.
8. Then stand up and speak.
9. Time cards count you down.
10. Run past seven minutes, and it shows in red.
11. When you're done, score your own ballot and note what to fix.
12. Every round lands in your log.
13. No account, and nothing is ever uploaded.
14. That's the whole round.
15. Prepdraw, free in your browser.

If it goes public, three small items remain. A new take of the last line (two checks heard "our" for "your"), the
app's name cut off at the left edge between 2 and 4 seconds, and a caption fading over the TFA rows at 44 seconds.
The film makes no offline claim.

## Decisions still open

Each has the exact step an agent takes after your yes. The numbered steps are APP-PLAN section 15
(the build's planning notes, not published).

1. **Where it lives.** (a) https://aariv.me/prepdraw/, the pick, or (b) the GitHub address only. After yes, the agent
   does step 3, the public repository and Pages, and for (a) checks that the aariv.me address opens the way the other
   project pages do. The page lives at https://aariv.xyz/prepdraw/ now.
2. **Licence holder.** MIT is in place, with the holder written as "The Prepdraw authors". After your answer, the agent
   edits one line of `LICENSE` and runs the tests again.
3. **Name.** Prepdraw (backup Drawprep). Someone does the 30-second App Store search for the exact name, and the agent
   re-runs the name screen (APP-PLAN section 6). This is step 1.
4. **The owner's read.** Before anything is public he reads the 40 starter questions and the six presets once and says
   whether they match what his coach teaches. The agent then changes only what he names. Two UIL time-signal rules are
   marked "unverified" on purpose, because UIL's robots.txt blocks the file that holds them.
5. **The film.** The owner listens, approves or edits each line above, and you say yes or no to the cloned voice. After
   that, if lines change, the agent runs the film's remake steps in `docs/film/FILM.md`.
6. **One word before publishing.** Done 2026-10-27: the Log and `PRIVACY.md` now say "much less likely to be cleared".
   Before: When the browser has agreed to keep the data, the Log and `PRIVACY.md` say it is
   deleted only by the student, which is a little stronger than Safari's own words. The agent changes it to "much less
   likely to be cleared" and reruns the tests.
7. **Deploy.** Your yes, then the agent runs APP-PLAN section 15, steps 2 to 4 in order. Step 2 makes a clean copy with
   no history, outside the working repository, and checks that it holds no home-folder path, email address or private name,
   then commits it once under the account's noreply address. Step 3 is `gh repo create` with the public flag, the push
   and Pages. Step 4 opens the live address in headless Chrome, runs a full round, checks no request leaves the site, and
   adds Prepdraw to the products list and the improvement log. Step 5 is yours alone (any domain purchase, any social
   post, any link from the club or school channels).

Nothing in that list touches Netlify, and nothing pushes this working repository's own history.

## How it was made

"Prepdraw was built by AI coding agents (Claude) directed by its owner. Nothing is published before the owner has
reviewed it. It is not entered in any contest."

That is the line in the README. To be plain about it, the code, the tests, the design and the film were made overnight by
AI agents, checked by other fresh AI agents, and no person has yet tried it by hand. Every rule it shows was read from
the league's own page, with the address and the date stored, or is marked unverified. Prepdraw is never to be entered in
a contest or described as the owner's own work in an application. He may use it, show his coach, and say an AI built it.

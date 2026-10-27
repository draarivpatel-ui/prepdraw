# Film shot list: Prepdraw, about 56 seconds

Written 2026-10-26 between 23:14 and 23:20 CDT (real time from `realtime.py`) by the M3 film research agent, before the UI existed. **Every screen named
here is the planned UI from APP-PLAN sections 7 and 11. The film agent re-checks each shot against the real built app
at M3, renames states to what the app actually shows, and drops any shot whose screen does not exist.** Spoken lines
and captions: `SCRIPT.md`. Measured reference: `REFERENCE.md`.

## How the film works

- Launch-video-clone in Original mode, type `ui-showcase` (the product's own interface doing one real task), with the
  HubSpot "Win Deals" Spotlight film as the measured feel: empathy and a promise up front, chapter signposts, cuts in the
  pause after each sentence, a quiet even music bed, never a still frame.
- What it shows: one demo round, start to finish, in the real app on demo data. The draw opens the film (APP-PLAN
  section 11: the one filmable moment).
- What it says in the first 5 s: the name and what it is, spoken and captioned (S01).
- Nobody on camera, no hands, no names, no school, no city. No cursor that moves in straight lines: drive the round by
  keyboard (the app is keyboard complete), so focus rings move, not a robot pointer.

## Capture

- Real app, real time, from a throwaway headless Chrome profile under `/private/tmp/prepdraw-build/` with an origin
  guard (127.0.0.1:8790 only), served by `tools/serve.js` under the real CSP. Light theme unless the dark one films
  better; record which.
- Viewport 1600x900 CSS at device scale 2 (3200x1800 pixels), so pushes up to about 1.3x stay sharp on a 1920x1080
  master. Capture each shot as its own take at 30 fps (CDP screencast or frame stepped screenshots, whichever the M3
  agent proves smooth; check by pulling every frame of one second and looking).
- Clock states: the engine takes an injected time source, so each take starts from a seeded round state (for example
  25:04 left in prep) and then runs on the real clock for the length of the shot. Jumps happen only at cuts. No time
  lapse inside a shot.
- Demo content: questions from `docs/research/STARTER-PACK.md` (invented for Prepdraw, still waiting on the owner's read),
  short ones so a card reads at film size, for example SP-12, SP-13, SP-22, SP-26 and SP-02. Outline and ballot text is
  invented and labelled "Demo data".
- Preset: UIL Informative Speaking (five cards, verified from the UIL Constitution in `src/engine/formats.json`). If the
  preset name is on screen, the non-affiliation line is on screen too. Alternative: a TFA preset (three cards).

## Motion rules for every shot (from the reference numbers)

- Cut about 0.4 s after the line's last word (reference median 0.41 s). One cut per sentence at most; 1 to 2 sentences
  per shot. Never cut to a music beat.
- No shot is ever still: real UI change in frame, or a slow ease-in-out push or drift of 4 to 5 s (reference camera
  moves 126 to 151 frames). Target still time under 20 percent, no hold over 1.5 s except the end card.
- Things the film adds (captions, the S04 title, panel lifts) enter with ease-out over 13 to 18 frames, a tiny settle at
  most, staggered 3 to 6 frames apart, and leave with the cut. Nothing slides up from below; nothing uses a bouncy
  spring. The app's own motion (the deal and flip, cue banners, time cards) is shown exactly as the app does it.
- One panel at a time, big: when a shot "lifts" a part of the app (the outline, a time card), it is a crop of the real
  capture scaled so its text is at least 48 px tall, never a redrawn mock. No frosted glass, no floating card stacks.
- Captions: bottom left inside the title safe area, at least 56 px, the app's own OFL face, in in 0.2 s after the cut.

## The shots

Times assume the voice reads as planned in SCRIPT.md; the real voice track moves every cut.

| Shot | Time (s) | Length | Picture (real app) | Voice | Caption | Motion |
|---|---|---|---|---|---|---|
| S01 | 0.0 to 4.8 | 4.8 | The draw screen. Five cards deal face down onto the table and flip, as the app animates them. | L01 "This is Prepdraw, a free practice room for extemp speakers." | A Practice Room for Extemp | the app's deal and flip; camera 1.00 to 1.05 ease-in-out over the whole shot |
| S02 | 4.8 to 8.3 | 3.5 | Close on the five face up questions; camera glides across them so each one reads for a moment. | L02a "Practice alone never feels like the real thing." | Practice Like It Counts | slow pan left to right at about 1.25x, ease-in-out |
| S03 | 8.3 to 11.5 | 3.2 | Keyboard focus moves to one card, Enter, the other four fall away, the prep clock appears at 30:00 and starts. | L02b "Prepdraw runs a real round for you." | It Runs a Real Round | the app's choose and clock start; no camera move needed |
| S04 | 11.5 to 15.1 | 3.6 | The live prep screen, dimmed a little, with four huge words landing one by one on their spoken word: Draw, Pick, Prep, Speak. They settle into the app's step labels if the app has a step bar; otherwise they fade with the cut. | L03 "Draw your topics, pick one, prep, and speak." | the four words are the caption, cap height about 19 percent of frame height (the reference's measured title size) | each word ease-out 15 frames, timed from Whisper word starts |
| S05 | 15.1 to 17.2 | 2.1 | Wide of the whole prep screen at 1.0x: clock ticking near 29:40, outline pad empty. | L04 "Let's start with prep." | Start With Prep | slow drift in, 1.00 to 1.03 |
| S06 | 17.2 to 22.8 | 5.6 | Push to the big clock. Seeded at 25:04 left; at 25:00 the first cue fires ("answer chosen and three points named", or whatever the app's default says). | L05 "Thirty minutes on a big clock, with cues that keep you on pace." | Thirty Minutes, With Cues | push 1.0 to 1.3 on the clock, ease-in-out over 4.5 s; cue appears in the app's own motion |
| S07 | 22.8 to 28.4 | 5.6 | The outline pad, lifted big. Demo text types in at a human, uneven pace: the answer line, three points, then two source lines; the source count goes up. | L06 "Your answer, three points and sources go on the outline as you work." | Your Outline as You Go | crop of the pad at about 1.3x, slow drift down as the text grows; "Demo data" line visible |
| S08 | 28.4 to 30.8 | 2.4 | Prep ends, the speech screen takes over: full screen clock at 7:00, starts counting. | L07 "Then stand up and speak." | Seven Minutes to Speak | the app's own transition; a 1.00 to 1.02 drift |
| S09 | 30.8 to 33.1 | 2.3 | Seeded at 3:02 left: the time card changes from 4 to 3 at 3:00. The app's label for the cards ("practice signals") stays visible. | L08a "Time cards count you down." | Time Cards Count You Down | none but the app's card change; keep it framed full |
| S10 | 33.1 to 37.1 | 4.0 | Seeded at 0:03 left: the clock reaches 0:00, the finish the sentence display shows, then overtime counts +0:01, +0:02 in red. | L08b "Run past seven minutes, and it shows in red." | Overtime Shows in Red | push 1.0 to 1.15 timed so 0:00 lands mid shot |
| S11 | 37.1 to 42.4 | 5.3 | The ballot: scores set 1 to 5 by keyboard across the UIL categories, then a short note typed ("Slow down in point two"). The line that the scale is Prepdraw's own stays in frame. | L09 "When you're done, score your own ballot and note what to fix." | Score Your Own Ballot | slow drift right along the categories; "Demo data" visible |
| S12 | 42.4 to 45.2 | 2.8 | The log: demo rounds marked "Demo data", the new round arrives at the top in the app's own motion, the ten round trend beside it. | L10 "Every round lands in your log." | Every Round in Your Log | slow push 1.00 to 1.06 |
| S13 | 45.2 to 49.2 | 4.0 | Recorded with the browser's network set to offline: a fresh draw runs anyway. A small fixed line reads "Recorded with the network off". If the app has a privacy panel saying what is stored and that nothing leaves the device, cut to it for the last 1.5 s. | L11 "No account, nothing uploaded, and it still works offline." | No Account, Works Offline | the app's deal again; no extra motion |
| S14 | 49.2 to 51.1 | 1.9 | Pull back from the finished ballot to the whole app at 1.0x, every step marked done. | L12a "That's the whole round." | That's the Whole Round | pull 1.15 to 1.00, ease-in-out |
| S15 | 51.1 to 55.7 | 4.6 | End card on the app's own background colour: the Prepdraw mark and name, "Free, in Your Browser", the non-affiliation line, "Demo data shown". No URL until the site is live and deploy is approved. | L12b "Prepdraw, free in your browser." then music tail | the end card text | elements in one by one, 4 frames apart; the only shot allowed to hold |

15 shots, mean 3.7 s (reference median 5.2 s over a 147 s film; its cross check film averages 4.2 s). Product UI is on
screen in every shot except the end card.

## Checks before anyone outside the build sees it (VIDEO-PLAN.md, all nine)

1. Stranger test: two cold reviewers say what Prepdraw is by 0:05 and name one benefit by 0:15.
2. Phone test: downscale to 640x360, every caption readable.
3. Titler lint on the caption table and by OCR.
4. Truth lint: OCR one frame a second for untitled, error, NaN, undefined, a home-folder path, an email address, the owner's name and any real
   name; "Demo data" wherever demo content shows; every claim in the SCRIPT.md table backed by the built app.
5. Motion: still under 20 percent, no hold over 1.5 s but S15, by the energy command in VIDEO-PLAN.md.
6. Sound: -14 LUFS, true peak under -1.5 dBTP, Whisper transcript of the shipped file against SCRIPT.md under 3 percent
   word error; a person listens before anything is public.
7. Frames pulled from the shipped MP4, never the source captures.
8. Privacy: throwaway profile, origin guard, no personal window, every frame looked at.
9. Nothing public until deploy is approved; the owner approves every spoken word and the use of the cloned voice.

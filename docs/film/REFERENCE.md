# Film reference: what we measured, what we borrow, what we never copy

Written 2026-10-26 between 23:14 and 23:20 CDT (real time from `realtime.py`; the Mac clock is about 9 hours slow), by the M3 film
research agent of the Prepdraw build. Read this before SHOTLIST.md and SCRIPT.md.

## The pick

**HubSpot, "Win Deals", Fall 2026 Spotlight film** (147.2 s, 1920x1080, 30 fps, AAC stereo 48 kHz).

- Official page: https://www.hubspot.com/spotlight (title "Fall 2026 Spotlight"). The page's own VideoObject data names
  the file `Win-Deals_DELIVERY_1920x1080`, duration `PT2M27.064S`, uploaded 2026-09-08.
- File studied: `https://53.fs1.hubspotusercontent-na1.net/hubfs/53/video_assets/221405359392/inherited/web_optimized.mp4`,
  downloaded with yt-dlp 2026.08.19 to `/private/tmp/prepdraw-build/video/reference/ref.mp4` for private study only.
  The film step deletes it (and the whole `reference/` folder) when the Prepdraw film is done.
- robots.txt, read first as its own fetch on 2026-10-26: `www.youtube.com` (allows `/watch`, disallows `/results` and
  `/youtubei/`), `www.hubspot.com` (no rule covers `/spotlight`, `/products` or `/hubfs`; no Claude or Anthropic
  block), `53.fs1.hubspotusercontent-na1.net` (only `/hub/53/<old pdf>` paths disallowed; no AI block), `stream.mux.com`
  (no robots.txt, HTTP 404). Honest note on order: the YouTube and hubspot.com robots files were read before any page,
  but the fs1 and mux robots files were read after a 40 second audio probe of the candidate films had already touched
  those hosts. Neither file disallows what was fetched.

### Why this one

HubSpot's launch event is Spotlight; its Fall 2026 page carries three launch films, one per hub, all in the same
grammar. I checked every video on the official pages I could reach and kept the ones with sound:

| Film (official page) | Length | Kind | Spoken? | Verdict |
|---|---|---|---|---|
| Win Deals (Spotlight) | 2:27 | launch film, presenter plus product | yes, from 0.5 s | **picked**: friendliest open, product UI on screen at 15.0 s, about 65 percent of running time shows product UI |
| Delight Customers (Spotlight) | 1:41 | same grammar | yes | runner up, shorter, but presenter only in 15 of 24 shots (one thumbnail per shot), UI first at 16.3 s; analysed as a cross check |
| Build Demand (Spotlight) | 2:39 | same grammar | yes | longest, not analysed |
| Agent Hub sizzle (products/artificial-intelligence) | 0:55 | music only animation | no (Whisper heard only music in 0 to 40 s) | not explanatory |
| Free CRM overview (products/crm) | 1:52 | evergreen walkthrough by a presenter | yes | friendly, but a product page tour, not a launch film |
| Marketing Hub overview (products/marketing) | 1:47 | customer testimonials | yes | not a launch film |

The HubSpot YouTube channel I could reach (`/user/HubSpot`, "HubSpot Marketing") holds marketing tutorials, not launch
films; channel search for Introducing, Spotlight, Breeze and launch found none newer than "Introducing HubSpot's Loop
Marketing Playbook" (1:54, a year old). So the official site, not YouTube, is where the launch films live.

No Hydra research fed this: `synth/research/` did not exist when this lane ran, so no AgentRouter or free-model text was
read and none was seen with instructions in it. `scan-untrusted.py` ran on the missing folder and found nothing. agy was
not used (this lane had no allowance).

## Measurements (all from the downloaded file, on this Mac, 2026-10-26)

Tools: the launch-video-clone `burst.py` (a scratch copy with one fix: the skill's copy crashes when ffmpeg returns one
frame fewer than asked at the end of the file; the fix maps the frames it got, the skill itself was not edited), mlx
Whisper large-v3-turbo with word timestamps, ffmpeg loudnorm, signalstats and numpy on full resolution frames.

### Structure and the shot list

28 shots, mean 5.26 s, median 5.18 s, shortest 1.70 s, longest 9.67 s; 5 shots under 2.5 s, 6 over 7 s.

| Time | Shot | Picture | What the voice does |
|---|---|---|---|
| 0:00.0 | 1 (2.0 s) | close on feet stepping onto a low stage in a warm, daylit room | silent, then "You've got a lot on your plate." |
| 0:02.0 | 2 (6.4 s) | the title "Win Deals" huge in white serif, five small feature chips under it (one per product in the film); the presenter walks in front of the title and sits | names the viewer's pressure in a list of three |
| 0:08.4 | 3 (1.9 s) | presenter close, looking off camera | "It doesn't end when they sign either." |
| 0:10.3 | 4 (4.7 s) | presenter to camera, name and role lower third | the promise at 10.2 s: "We built for that entire journey."; then a three verb summary of the whole product |
| 0:15.0 | 5 (7.7 s) | **first product UI**: a laptop screen, the app builds in section by section, slow push in | what it is made of, in one long sentence |
| 0:22.7 | 6 (1.8 s) | wide of the room | chapter signpost: "Let's start with the pipeline." |
| 0:24.5 | 7 to 13 | floating panels lifted out of the app beside the presenter, a laptop close up, two stat cards, presenter shots between | chapter one: honest problem ("Let's be honest, prospecting is the part that nobody actually wants to do"), the feature's name at 32.0 s, what it does, "your reps stay in control", one proof number |
| 0:57.6 | 13 to 17 | same grammar | chapter two, opens on a problem sentence |
| 1:25.4 | 17 to 22 | same grammar | chapter three, opens on a problem sentence |
| 1:54.1 | 23 to 26 | same grammar | chapter four |
| 2:15.0 | 27 (6.9 s) | presenter to camera | wrap: "And that's the entire journey." then a warm line back to the viewer |
| 2:22.0 | 28 (5.2 s) | end card, the event wordmark over the room wide | music tail, no voice after 2:24.0 |

Chapter signposts found in the transcript: "Let's start with...", "Once you're in a deal...", "And when the deal
closes...", "And if you need something...", "And that's the entire journey." Each chapter follows the same five beats:
problem, name, what it does, you stay in control, one proof.

How the product is introduced: named as a promise at 10.2 s (7 percent of the running time), product pixels on screen at
15.0 s (10 percent), the first feature named at 32.0 s. Product UI is on screen in 15 of 28 shots, about 96 s of 147 s
(65 percent; counted from one thumbnail per shot in `overview.png`, so a shot that shows UI for only part of its length
counts whole). UI is shown three ways: on a laptop in the set (the full screen, slow push), as one panel lifted out of
the app and enlarged in space (titles about 28 to 30 px tall on the 1080 frame, body text replaced by soft coloured bars
so nothing has to be read), and as big stat cards.

The Delight Customers cross check has the same skeleton: 24 shots, mean 4.20 s; empathy first ("I talk to customers
every single day"), the promise at 16.7 s ("And that's exactly what HubSpot is built to take care of"), product UI on a
laptop at 16.3 s.

### Cut rhythm against the voice

- 24 of 27 cuts sit in the pause after a sentence. The median cut lands 0.41 s after the sentence ends and 0.07 s before
  the next sentence starts. Only 3 cuts fall mid sentence (98.2 s, 106.7 s, 130.1 s), all inside long list sentences.
- 1 of 27 cuts sits within 50 ms of an audio onset, so the edit is cut to the voice, not to the music.
- 37 sentences over 28 shots: 1.3 sentences per shot. Median sentence 11 words, 2.9 s.
- Motion: still (frame change under 0.15 on a 0 to 255 scale at 10 fps) for 16 percent of the film, low (under 0.5) for
  29 percent, **no hold of 2 s or longer anywhere**. Our old films were 25 to 47 percent still with holds up to 4.6 s
  (VIDEO-PLAN.md finding 3). Even the "hold" shots move: the presenter breathes and gestures, the camera drifts.

### Voice pace

465 words from 0.50 s to 144.00 s: **194 words a minute** over the whole span, 204 excluding pauses over 0.6 s. 37
pauses over 0.25 s, median 0.42 s, longest 0.98 s. One presenter, second person throughout ("you", "your team"), first
person plural for the maker ("We built for that entire journey", "We rebuilt..."). Friendly comes from candour
("Let's be honest"), plain verbs and the viewer's own problem said before the product, not from jokes or hype.

### Type

- Title card: a light serif in white, Title Case, two words. Measured on frame 110: cap height 203 px (18.8 percent of
  the 1080 frame), the two words 1286 px wide (67 percent of the frame width), set behind the presenter so she walks in
  front of it. Entry: one ease-out with a small settle, 54 frames (1.8 s), peak speed in the first 11 frames.
- Lower third: serif name about 52 px cap height (4.8 percent), sans role line about 30 px, logo under it, bottom left,
  read by eye on frame 360 (about plus or minus 5 px).
- Stat cards: sans numerals about 95 px tall (8.8 percent), label above in sentence case about 25 px, an arrow glyph, read
  by eye on frame 1700.
- UI panel titles about 28 to 30 px, sentence case. In the frames measured, nothing on screen ends in a period except
  the event wordmark.

### Motion and easing (from `curve.png` hints and the bursts)

- UI elements: ease-out with a small overshoot, 13 to 17 frames (shot 4 f315 to f331, shot 5 f479 to f491); smaller
  moves ease-in-out with a small settle, 7 to 18 frames (shot 6 f727 to f733, shot 16 f2458 to f2475).
- The laptop UI builds in by section, top to bottom, over about 27 frames (f456 to f483), each section fading and
  rising a few pixels, about 3 to 6 frames apart. Nothing arrives all at once.
- Camera: slow ease-in-out drifts and pushes, 126 to 151 frames long (shot 5 f509 to f634, shot 10 f1138 to f1288), so a
  shot that holds a screen is never still. Scale of the push was not measured (camtrack not run).
- Floating panels and chips arrive one at a time with a fade and a slow drift (shot 7), never as a block.
- burst.py flags "animates on 2s" in 26 windows. That is a property of their rendered set and panels; do not copy it,
  our real app capture runs on every frame.

### Colour

Warm daylight. Dominant measured colours across shots: taupe `#a58671`, dark brown `#594435`, sand `#bda08f`, grey brown
`#7c6858`, near white `#e0deda`. The UI itself stays white and light grey, so it reads as the brightest thing in frame.
Accents are tiny: green up arrows, pink placeholder bars, one orange dot on the end wordmark.

### Sound and music shape

- Integrated loudness -20.6 LUFS, true peak -2.5 dBTP, loudness range 3.8 LU (very even). Our delivery target stays
  -14 LUFS (VIDEO-PLAN.md check 6); theirs is a quieter web embed.
- RMS by 10 s window sits between -22.4 and -26.3 dBFS for the whole film: no build, no drop, no section change.
- Music alone, measured in 21 gaps between words: -29 to -47 dBFS, mostly -36 to -39. Voice while speaking -23.7 dBFS.
  So the bed sits about 13 dB under the voice and simply continues. Sound effects were not measured and nobody listened
  (no local model hears music); the even levels suggest few or none.
- 0.45 s of near silence (-44 dB) before the first word; after the last word the music rises to -32.6 dB for the 3 s
  end card, about 5 dB above its level under speech.
- burst.py reports about 172.3 BPM for both Spotlight films, the identical figure for two different beds, so it is
  counting speech onsets, not a tempo; ignore it.

## What to borrow (feel and numbers, never pixels)

1. **Empathy, then promise, then a three verb summary**, before any feature. But our rule beats theirs: Prepdraw's name
   and what it is come in the first 5 s (brief and VIDEO-PLAN.md), and the empathy line follows.
2. **Chapter signposts in plain speech** ("Let's start with prep", "Then stand up and speak", "That's the whole round").
3. **Each beat: problem, name, what it does, you stay in control.** We have no proof numbers and must not invent any, so
   the "proof" beat becomes showing the thing actually happening in the real app.
4. **Cut in the pause after a sentence**, about 0.4 s after it ends. One to two sentences per shot.
5. **Never still**: every shot carries real UI change or a slow ease-in-out push of 4 to 5 s. Target still time under
   20 percent and no hold over 1.5 s except the end card (VIDEO-PLAN.md check 5). HubSpot gets 16 percent.
6. **Show the UI big and one thing at a time**: one panel of the app filling most of the frame, titles at least 48 px
   tall on the 1080 master (the brief's caption floor; their panel titles are about 30 px, ours must be larger because
   our captions carry the story with the sound off).
7. **UI builds in by section with a stagger of a few frames**, ease-out, short (13 to 18 frames) with at most a tiny
   settle. The app's own authored motion (the deal and flip) is shown as the app does it, not re-animated.
8. **One huge title moment** near the start, about 19 percent of frame height, two to four words, Title Case.
9. **Music as a quiet, even bed** about 12 to 14 dB under the voice, no hits, rising a little under the end card.
10. **Warm and light**: daylight feel, the UI as the brightest object in frame. Our colours come from the app's palette
    in `docs/DECISIONS.md`, not from HubSpot's browns.

## What never to copy

- HubSpot's footage, set (the daylit room, stage, chair, side table, laptop), presenter, lower thirds, logo, the
  "Spotlight" wordmark and its orange dot, their stat cards, their music, their copy or any sentence of their script.
- Their type: the serif and sans pairing is their brand system. Prepdraw uses the OFL faces chosen for the app.
- The frosted glass floating panels. They are HubSpot's look and also banned by the launch-video-clone skill's Original
  mode (no glassmorphism, no floating cards sliding up from below).
- Proof numbers. HubSpot quotes customer results ("82% more meetings"); Prepdraw has no users and no data, so the film
  states no number that is not a rule or a setting in the app (30 minutes, 7 minutes).
- A person on camera. Nobody appears in our film: no face, no hands that could identify anyone, no name (Hub privacy
  rules). The voice is the Chatterbox clone, as a draft for the owner to approve.
- Their pace. 194 words a minute is fast for a cloned voice and a first time viewer; we run 145 to 150 while
  speaking, about 130 to 140 across the whole voice span (SCRIPT.md).
- The "animates on 2s" cadence and the 2:27 length. Ours is one film of 45 to 60 s.

## Files kept for the film step

`/private/tmp/prepdraw-build/video/reference/`: `ref.mp4` (Win Deals), `analysis/` (burst output: ANALYSIS.md,
overview.png, per shot bursts and curves), `ref16k.json` (Whisper words), `energy.txt` (still measure), `frames/` (six
full resolution frames used for the type sizes), `delight/` (the cross check film and its analysis), `tools/`
(`burst_patched.py`, the fixed scratch copy of the skill's analyzer, and `speech.py`, the cut against sentence measure). The film step
deletes the whole folder when the Prepdraw film is finished.

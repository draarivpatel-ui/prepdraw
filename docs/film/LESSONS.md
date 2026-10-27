# Lessons from the Prepdraw film (launch-video-clone, Original mode)

Written 2026-10-27 by the M3 film agent, in the shape the skill's step 7 asks for; the last five lessons were added
with draft 2. The orchestrating agent decides whether any of it goes into the skill; this agent did not edit the
skill.

## Lessons

- RULE: Capture a web app for a film with the DevTools screencast in real time, with Chrome started with
  `--force-device-scale-factor=2` and `--hide-scrollbars` and the window made taller by the 87 px headless Chrome
  takes for itself; do not frame-step it under virtual time.
  EVIDENCE: under `Emulation.setVirtualTimePolicy` pause and advance, `Page.captureScreenshot` returned in about 70 ms
  while an animation ran but hung for minutes on a static page (2 frames in 590 s); a 1 px element repainted every
  frame did not unblock it. The screencast gave 121 frames in 2.6 s (about 60 a second) at 2880x1620 with real
  timestamps, and only frames that changed, so the 51 s film needed 426 captured frames. With a device metrics override
  the screencast frames came back at 1440x810, not 2880x1620; the Chrome flag fixed that.
  GOES IN: types/ui-showcase.md

- RULE: Map every captured frame by wall clock: record the second each take's first shot starts ("base") and the second
  each seeded event fires, then let the compositor pick the latest frame at or before base plus film time.
  EVIDENCE: the 25:00 cue, the 4 to 3 time card and 7:00 overtime each showed up where the edit planned them (looked
  at on frames pulled from the shipped file), with no frame counting during capture.
  GOES IN: SKILL.md section 4

- RULE: Upmix a mono voice mix to stereo before the true-peak limiter, and build the mix 6 dB down when the voice is
  Chatterbox.
  EVIDENCE: Chatterbox lines peak near full scale on plosives (0.9 to 1.0); a mono mix limited at -1.5 dBFS and then
  turned to stereo by the encoder came out at -4.2 dBTP and -15.1 LUFS however much gain went in front; with
  `pan=stereo|c0=c0|c1=c0` first and the limiter at 0.78 it measured -13.9 LUFS and -1.9 dBTP.
  GOES IN: SKILL.md section 6

- RULE: When Whisper keeps mishearing a jargon word from the voice clone, try the full word before respelling it.
  EVIDENCE: "extemp" came back as "XTEM" or "extomp" in four takes over two spellings; "extemporaneous" was exact in
  both takes tried.
  GOES IN: SKILL.md local rules (voice-over)

- RULE: When rendering overlay pieces as PNGs by screenshotting their bounding box, place each piece so its clip
  (box plus padding) starts at 0,0 and assert that the clip fits the viewport; check the alpha of the corner pixels of
  every full-frame piece before composing.
  EVIDENCE: draft 1 put every piece at 40,40 in a 1920x1080 viewport, so the full-frame paper and band PNGs came out
  with a 40 px transparent strip on the right and bottom; the end card showed a black L-shaped border for its last
  5.3 s and the S04 dim missed the right edge (M3 review 1, B1). Placed at 0,0, both PNGs have alpha 255 in all four
  corners and every frame of draft 2 measures 0 dark pixels in from each edge from 45 s to the end.
  GOES IN: types/ui-showcase.md

- RULE: Give a box-shadowed piece padding of at least its shadow's offset plus blur, and check the luma profile below
  it for a step.
  EVIDENCE: the end card's deck has `0 30px 60px`; with 40 px of padding its shadow ended in a hard line (luma 229 to
  242 in one pixel); with 100 px it fades smoothly to the paper colour.
  GOES IN: SKILL.md section 4

- RULE: Measure borders with a tool that is first shown to catch the known defect, then run it on every frame.
  EVIDENCE: the edge counter reproduced the review's numbers on draft 1 exactly (40/40 at 45.8 s, 31/35 at 48 s,
  16/27 at 51.1 s) before it was trusted on draft 2.
  GOES IN: SKILL.md section 5

- RULE: When only the picture changes, keep the shot timeline fixed and copy the old soundtrack stream into the new
  file (`-map 1:a -c copy`), then prove it is the same sound with the audio stream's MD5.
  EVIDENCE: draft 2 reused draft 1's voice and music this way (MD5 `2946cfab...5d78d` in both files), with no
  Chatterbox or ACE-Step rerun on a loaded machine; Whisper on the new file gave the same single error.
  GOES IN: SKILL.md section 6

- RULE: An explanatory caption next to the thing it explains can sit in the picture's own empty space, pinned to a
  point in the capture's coordinates so it moves with the camera.
  EVIDENCE: on the speech screen every fixed caption spot covered something (the step bar at the top; the clock's red
  lines at the bottom); pinned 40 CSS px right of the overtime clock, the callout covers nothing through S10's push in.
  GOES IN: types/ui-showcase.md

## Skill feedback

- A precaution, not measured: the capture closes the previous app tab before each new take, because an open tab keeps
  ticking and saving the round and could overwrite a seeded clock. Whether it ever did was not tested.

- GOT IN THE WAY: `ffmpeg -vf fps=1/2` (the review frame command) labels a frame two seconds early or late depending
  on `round`, which made a correct cut look like a wrong screen during review.
  FIX: in review commands use `fps=1/2:round=down` and number frames from the time of the first output frame.
- GOT IN THE WAY: `listen_agy.sh` and `agy-run.sh` fail with HTTP 401 after the Mac clock was set back, so no Gemini
  review was possible.
  FIX: none from here (the build brief says report, do not fix).

## Reviewer notes

- M3 review round 1 (`docs/reviews/M3-review-1.md`): FAIL on B1, the overlay clip lesson above. Its should-fix list
  (footer ghost through a semi-transparent band, stale screen, captions over controls, a caption ahead of the event
  it names) is the checklist draft 2 was made against.

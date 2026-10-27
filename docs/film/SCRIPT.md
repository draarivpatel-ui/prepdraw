# Film script: voice-over and captions

**Superseded for the words actually spoken: `FILM.md` holds the final 15 lines of draft 1 and why each change was made.**

Draft for the owner and the people directing the build, written 2026-10-26 between 23:14 and 23:20 CDT (real time from
`realtime.py`) by the M3 film research agent. **The owner approves every spoken word before anything is public**, and
decides whether the cloned voice may be used at all outside drafts.
Measured reference behind the choices: `REFERENCE.md`. Shot timing: `SHOTLIST.md`.

## Rules this script follows

- Plain spoken words, second person ("you"), so the cloned voice never tells a first person story the owner did not tell.
- No hyphens, no dashes, no colons in the spoken text (Chatterbox misreads hyphens; Hub writing rules). Numbers are
  spelled out so the voice reads them the same way every take.
- Every claim maps to a v1 feature in APP-PLAN section 7 (table at the end). No invented numbers, no users, no results.
- 118 words. Read at about 150 words a minute while speaking, with pauses of about 0.4 s between lines, the voice runs
  from 0.4 s to about 53 s, which is about 134 words a minute across the whole span. With a 2.6 s end card the film is
  about 56 s.
- HubSpot's reference reads at 194 words a minute. We go slower on purpose: a cloned voice and a first time viewer.

## The voice-over

One line per Chatterbox file (`L01.wav` to `L12.wav`), so each cut can sit in the pause after its line.

| Line | Words | Planned time | Spoken text |
|---|---|---|---|
| L01 | 10 | 0.4 to 4.4 | This is Prepdraw, a free practice room for extemp speakers. |
| L02 | 15 | 4.8 to 11.1 | Practice alone never feels like the real thing. Prepdraw runs a real round for you. |
| L03 | 8 | 11.5 to 14.7 | Draw your topics, pick one, prep, and speak. |
| L04 | 4 | 15.2 to 16.8 | Let's start with prep. |
| L05 | 13 | 17.2 to 22.4 | Thirty minutes on a big clock, with cues that keep you on pace. |
| L06 | 13 | 22.8 to 28.0 | Your answer, three points and sources go on the outline as you work. |
| L07 | 5 | 28.4 to 30.4 | Then stand up and speak. |
| L08 | 14 | 30.8 to 36.7 | Time cards count you down. Run past seven minutes, and it shows in red. |
| L09 | 12 | 37.2 to 42.0 | When you're done, score your own ballot and note what to fix. |
| L10 | 6 | 42.4 to 44.8 | Every round lands in your log. |
| L11 | 9 | 45.2 to 48.8 | No account, nothing uploaded, and it still works offline. |
| L12 | 9 | 49.2 to 53.1 | That's the whole round. Prepdraw, free in your browser. |

The same text as one read, for the owner to check aloud:

> This is Prepdraw, a free practice room for extemp speakers. Practice alone never feels like the real thing. Prepdraw
> runs a real round for you. Draw your topics, pick one, prep, and speak. Let's start with prep. Thirty minutes on a big
> clock, with cues that keep you on pace. Your answer, three points and sources go on the outline as you work. Then
> stand up and speak. Time cards count you down. Run past seven minutes, and it shows in red. When you're done, score
> your own ballot and note what to fix. Every round lands in your log. No account, nothing uploaded, and it still works
> offline. That's the whole round. Prepdraw, free in your browser.

## On-screen captions

Title Case, no closing periods, one caption per shot, at least 56 px tall on the 1080 master (the brief's floor is 48 px;
anything that must be read is at least 28 px). The S04 title is the one big type moment.

| Shot | Caption |
|---|---|
| S01 | A Practice Room for Extemp |
| S02 | Practice Like It Counts |
| S03 | It Runs a Real Round |
| S04 | Draw, Pick, Prep, Speak (title size, no separate caption) |
| S05 | Start With Prep |
| S06 | Thirty Minutes, With Cues |
| S07 | Your Outline as You Go |
| S08 | Seven Minutes to Speak |
| S09 | Time Cards Count You Down |
| S10 | Overtime Shows in Red |
| S11 | Score Your Own Ballot |
| S12 | Every Round in Your Log |
| S13 | No Account, Works Offline |
| S14 | That's the Whole Round |
| S15 | end card: Prepdraw, Free in Your Browser |

Fixed small lines (at least 28 px):
- "Independent practice tool, not affiliated with or endorsed by UIL, the NSDA or TFA" on every shot where a league's
  name is visible in the app (S01 to S04 if the demo round uses the UIL preset) and on the end card.
- "Demo data" wherever demo rounds or demo outline text are on screen (S07, S11, S12) and on the end card.

Titler lint before render: every caption above is Title Case with no final period (checked by grep), and after render
by OCR on one frame per second (VIDEO-PLAN.md check 3).

## Voice notes for the film agent

- Chatterbox: `~/chatterbox-venv/bin/python`, reference clip read in place (never copied or uploaded), cfg_weight 0.7,
  exaggeration about 0.35, one line per call, niced, after a check that the machine is not already under load.
- Test the two risky words in the first take and listen through the transcript: "Prepdraw" (fallback spelling
  "Prep draw") and "extemp" (fallback "ex temp"). If Whisper hears something else, change the spelling, not the word.
- After generation, measure: Whisper with word timestamps on the joined voice track; words a minute while speaking
  should land between 140 and 155. **The voice sets the cuts, not this table**: place every cut about 0.4 s after the
  line's last word ends (the reference's median is 0.41 s), and stretch or trim shots to fit.
- Lines L02, L08 and L12 hold two sentences; each has a cut in its middle pause (SHOTLIST S02 to S03, S09 to S10, S14 to
  S15).
- Music: an ACE-Step bed, even and quiet, about 12 to 14 dB under the voice, no hits, rising about 4 dB under the end
  card; `silencedetect` on every take; loudnorm to -14 LUFS then the limiter (VIDEO-PLAN.md check 6). A person listens
  before anything is public.

## Every claim and where it comes from

| Spoken claim | APP-PLAN section 7 item | Milestone it needs | If that milestone is not done |
|---|---|---|---|
| free | "a free web app" | none | keep |
| practice room for extemp speakers | sections 5 and 7 | none | keep |
| runs a real round | "runs one practice round the way a tournament does" | M1 | no film |
| draw your topics, pick one | item 3, the draw | M1 | no film |
| thirty minutes, big clock, cues | item 4, prep 30:00 with milestone cues; all six presets read 1800 s in `src/engine/formats.json` | M1 | no film |
| answer, three points, sources, outline | item 4, outline pad | M1 | cut L06 and S07 |
| time cards | item 5, judge style time cards | M1 | cut first half of L08 |
| past seven minutes shows in red | item 5, overtime counted in red; 420 s in every preset | M1 | cut second half of L08 |
| score your own ballot, note what to fix | item 6, self score and notes | M1 | cut L09 and S11 |
| every round lands in your log | item 7, log | M1 | cut L10 and S12 |
| no account, nothing uploaded | items 7 and 8, no account, no network calls | M0 to M2 | keep "no account, nothing uploaded" only if `check-no-network.js` passes |
| works offline | item 8, service worker | M2 | change L11 to "No account, and nothing is ever uploaded." (8 words) |
| free in your browser | item 8, web app | none | keep |

Not claimed on purpose: audio recording (off by default and an M2 extra), any league endorsement, any number of users,
any AI. The URL `https://aariv.me/prepdraw/` is not spoken or shown until it is live and the go ahead for deploy has been given.

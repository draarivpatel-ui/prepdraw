# Stranger review of the launch draft (agy, Gemini 3.8 Flash High, 2026-10-27 about 16:10 CDT). Leads, not a verdict: the conductor spot-checked two claims against extracted frames (44.5 s caption covers the TFA rows; 48 s end card has no URL) and both held. Gemini did not hear the voice or music; it measured them.

### Visual Review: Shot Breakdown

Each shot was verified by extracting and inspecting frames directly from `docs/film/prepdraw-launch-draft.mp4` (draft 2). The video runs 51.15 seconds (1,534 frames at 30.0 fps, 1920×1080).

| Shot | Time (s) | Frames | Visual Action & Screen State | Overlay Caption |
| :--- | :--- | :--- | :--- | :--- |
| **S01** | `0.00 to 5.08` | 0 to 152 | **Draw Screen:** Opens on a clean cream canvas with header `Prepdraw` and step bar (`1 Draw`, `2 Prep`, `3 Speak`, `4 Score`). Headline reads `Choose one topic` (`UIL Informative Speaking. 5 cards, choose 1.`). A navy deck card is dealt and animates into 5 face-down cards that flip over to reveal 5 extemp topics. Camera pushes in gently toward card 1. | `A Practice Room for Extemp` |
| **S02** | `5.08 to 8.14` | 152 to 244 | **Topic Selection:** Camera glides horizontally across the five face-up question cards. Card 1 slides off the left edge as the camera pans. Bottom disclaimer band appears. | `Practice Like It Counts` |
| **S03** | `8.14 to 11.67` | 244 to 350 | **Selection & Prep Start:** Card 5 (*"How are island nations adapting to rising sea levels?"*) is chosen via keyboard shortcut `5`; the other 4 cards drop away. Cuts into the `2 Prep` screen showing the 30-minute clock at `29:59`, the outline card on the right, and prep pacing milestones on the left. | `Run It Like a Tournament` |
| **S04** | `11.67 to 16.03` | 350 to 481 | **Four Core Steps:** The prep interface dims to ~18% brightness while the clock continues ticking. The four sequential words fade in sequentially in large black serif typography with blue step numerals: `1 Draw` (11.8s), `2 Prep` (14.0s), `3 Speak` (14.7s), and `4 Score` (15.2s). | Staged titles: `Draw`, `Prep`, `Speak`, `Score` |
| **S05** | `16.03 to 17.97` | 481 to 539 | **Prep Screen Overview:** Brightness restores fully; the prep room clock ticks from `29:53` down to `29:51`. Wide framing showing the entire prep interface. | `Start With Prep` |
| **S06** | `17.97 to 22.18` | 539 to 665 | **Prep Clock & Cues:** Camera pushes in on the big clock and left-hand milestones. Time jumps to `25:02` and ticks to `25:00`, where the first milestone (*"Answer chosen and three points named"*) turns blue with a completion bullet. A `Demo data` badge appears bottom-right. | `Thirty Minutes, With Cues` |
| **S07** | `22.18 to 26.88` | 665 to 806 | **Outline Pad:** Framing shifts to the `Outline` card. Point 3 (*"Pressure for climate funding"*) is populated, and live typing enters sources (*"A news magazine report on coastal defenses"*, then typing *"A rese..."*). | `Your Outline as You Go` |
| **S08** | `26.88 to 29.44` | 806 to 883 | **Speech Transition:** Step bar advances to `3 Speak`. The speech screen shows a 7:00 clock and a physical-style practice countdown card on the right reading `7 minutes to go`. Spacebar starts the speech timer. | `Seven Minutes to Speak` |
| **S09** | `29.44 to 31.34` | 883 to 940 | **Time Cards:** Clock sits at `3:01` remaining. As it crosses `3:00`, the digital signal card on the right flips from `4 minutes left` to `3`. | `Time Cards Count You Down` |
| **S10** | `31.34 to 34.67` | 940 to 1040 | **Overtime Warning:** Clock hits `0:00` and rolls into overtime (`+0:00`), instantly turning bold red. The right signal card displays red `Time` with `the limit is reached`. Camera pushes tightly into the red clock, cropping the right signal card. | `Overtime Shows in Red` *(fades in at 32.7s as the clock turns red)* |
| **S11** | `34.67 to 38.32` | 1040 to 1150 | **Self-Scoring Ballot:** Cuts to `4 Score`. A structured rubric ballot scrolls down as scores (1 to 5) are selected across delivery metrics (`Language Style: 4`, `Vocal Delivery: 3`, `Physical Delivery: 4`). Notes field receives typed feedback (*"Slow down in point two."*). | `Score Your Own Ballot` |
| **S12** | `38.32 to 40.40` | 1150 to 1212 | **Rounds Log:** Top navigation highlights `Log`. Shows an average self-score trend graph (7 scores: 2.7 to 3.6) and a log table showing the completed round at the top with 6 previous practice rounds marked `Demo data`. | `Every Round in Your Log` |
| **S13** | `40.40 to 43.78` | 1212 to 1313 | **Privacy Policy Screen:** Camera displays the `What Prepdraw stores` screen explaining local browser-only storage (LocalStorage, IndexedDB, Cache) and zero telemetry. Disclaimer band is absent. | `No Account, Nothing Uploaded` |
| **S14** | `43.78 to 45.76` | 1313 to 1373 | **Format Selection:** Resets back to `Draw your topics` showing tournament formats: UIL Informative, UIL Persuasive, NSDA US/International, TFA US/International. | `That's the Whole Round` |
| **S15** | `45.76 to 51.15` | 1373 to 1534 | **End Card:** Navy card with serif `Prepdraw` wordmark centered on paper background, drifting subtly (2.5% scale). Subtitle reads `Free, in Your Browser`. Bottom notes state non-affiliation and `Shown with demo data`. | End title card |

---

### Soundtrack Measurements

Measured locally using `ffmpeg` (v7.1) and SciPy/NumPy signal analysis on the extracted 48 kHz stereo PCM audio stream:

#### 1. Loudness Over Time
- **Integrated Loudness:** `-13.7 LUFS` (EBU R128 target standard: -14 LUFS)
- **Loudness Range (LRA):** `2.7 LU` (very narrow dynamic range; consistent broadcast profile)
- **True Peak:** `-1.9 dBFS` (-1.88 dBTP via `loudnorm`)
- **RMS Energy by 5-Second Windows:**
  - `0.0s to 5.0s`: `-17.26 dBFS`
  - `5.0s to 10.0s`: `-16.55 dBFS`
  - `10.0s to 15.0s`: `-15.65 dBFS`
  - `15.0s to 20.0s`: `-16.87 dBFS`
  - `20.0s to 25.0s`: `-16.79 dBFS`
  - `25.0s to 30.0s`: `-16.47 dBFS`
  - `30.0s to 35.0s`: `-16.53 dBFS`
  - `35.0s to 40.0s`: `-15.23 dBFS`
  - `40.0s to 45.0s`: `-16.77 dBFS`
  - `45.0s to 50.0s`: `-19.19 dBFS` (music underscore under end card)
  - `50.0s to 51.2s`: `-32.05 dBFS` (music fade out to end)

#### 2. Silences
- `silencedetect=noise=-45dB:d=0.25`: **Zero silences detected.**
- `silencedetect=noise=-35dB:d=0.20`: **Zero silences detected.**
- The acoustic guitar/piano underscore runs continuously under the voice from 0.0s until fading over the final 1.5s.

#### 3. Audio Onsets & Transient Hits
Spectral flux peak detection (half-wave rectified STFT magnitude differencing, threshold ≥ 2.5σ, min separation 200 ms) identified 58 prominent acoustic onsets (speech plosives, guitar plucks, piano chords). Key onset times:
- `0.58s`, `0.93s`, `1.97s`, `2.18s`, `2.41s`, `3.29s`, `3.51s`, `4.03s`, `5.29s`, `5.68s`, `6.94s`, `8.35s`, `10.48s`, `10.89s`, `12.34s`, `13.06s`, `13.94s`, `14.75s`, `15.19s`, `16.66s`, `16.95s`, `17.39s`, `18.19s`, `22.57s`, `27.56s`, `29.66s`, `31.55s`, `34.90s`, `38.55s`, `41.30s`, `44.30s`, `45.96s`.

#### 4. Alignment of Hits with Visual Cuts
- **The visual cuts do NOT line up with musical beats or acoustic hits.**
- The edit was cut strictly to voice boundaries (`speech_end + 0.42s`), not to the musical track (92 BPM, ~652 ms per beat).
- As a consequence, every cut into a new shot consistently leads the incoming voice line's initial acoustic onset by **~200 to 230 ms**:
  - Cut into S02 (`5.08s`) → Voice onset at `5.29s` (`+211 ms`)
  - Cut into S03 (`8.14s`) → Voice onset at `8.35s` (`+212 ms`)
  - Cut into S06 (`17.97s`) → Voice onset at `18.19s` (`+217 ms`)
  - Cut into S09 (`29.44s`) → Voice onset at `29.66s` (`+224 ms`)
  - Cut into S10 (`31.34s`) → Voice onset at `31.55s` (`+212 ms`)
  - Cut into S11 (`34.67s`) → Voice onset at `34.90s` (`+231 ms`)
  - Cut into S12 (`38.32s`) → Voice onset at `38.55s` (`+229 ms`)
  - Cut into S15 (`45.76s`) → Voice onset at `45.96s` (`+203 ms`)

---

### Verification Provenance & Limits

- **Derived from frame inspection:** Visual shot list, UI elements, button states, typography, text overlays, layout overlaps, color changes, and crop boundaries.
- **Derived from local CLI measurements:** Exact cut timestamps, frame counts, LUFS/dBFS/dBTP audio metrics, silence detection, STFT spectral flux onsets, and frame-differencing motion scores.
- **What could not be checked:** Per the strict instruction *"Never play the video or its audio aloud and open no browser,"* subjective acoustic aesthetic qualities (voice acting emotion, naturalness of cadence, pleasantness of the musical arrangement, or audio mixing balance to the human ear) and external URL resolution were not tested.

---

### Blunt Stranger Critique

#### (1) After only the first 5 seconds, what do you think the product is?
A browser-based flashcard topic generator and prep timer for high school speech and debate students practicing extemporaneous speaking.

#### (2) After the whole film, say in one sentence what it is and who it is for.
Prepdraw is a free, zero-login web app for high school extemp competitors that runs a complete solo practice round by managing topic draws, pacing prep time with milestone cues, flashing time signals during the speech, and recording self-scored ballots locally on the student's device.

#### (3) List every moment that is confusing, too fast to read, too slow, or a still frame held over 2 seconds:
- **`5.08s to 8.14s` (Shot 2, 3.06s): Too fast to read:** The camera sweeps across five dense policy topic cards; nobody can read five multi-clause political questions in 3 seconds while listening to narration.
- **`11.67s to 16.03s` (Shot 4, 4.36s): Confusing & Still Background (Hold `11.90s to 14.00s`, 2.10s):** The app suddenly dims to 18% brightness and pauses UI interaction while giant title cards flash in sequence. The background UI is held frozen underneath for 2.1s, creating an artificial break in the product walkthrough.
- **`17.97s to 22.18s` (Shot 6): Confusing / Poor Contrast:** The milestone cue at 25:00 is highlighted in pale blue, making the numerals `"25:00"` almost unreadable against the light blue bar. Additionally, the dark caption pill blocks the lower milestone rows.
- **`31.34s to 34.67s` (Shot 10): Confusing Framing:** The camera pushes in so aggressively on the red `+0:00` clock that the right-hand signal card (`Time`) gets cropped off at the right viewport edge.
- **`34.67s to 38.32s` (Shot 11, 3.65s): Too fast to read & Overlap:** The ballot scrolls through seven scoring criteria and types a comment in 3.6 seconds. Furthermore, the caption pill directly sits on top of the `"Save round"` button at the bottom left.
- **`38.32s to 40.40s` (Shot 12, 2.08s): Too fast to read:** The log page displays a 7-score numerical trend chart plus a 7-row data table with dates, speech lengths, topics, and scores. Flashing this dense dashboard for barely 2 seconds makes it impossible to parse.
- **`40.40s to 43.78s` (Shot 13, 3.38s): Too fast to read & Inconsistent:** Three technical bullet points detailing LocalStorage, IndexedDB, and Cache are displayed for 3.3 seconds. Also, the bottom legal disclaimer band jarringly disappears for this single shot.
- **`43.78s to 45.76s` (Shot 14, 1.98s): Too fast to read:** A list of six competition formats is flashed for under 2 seconds, with the bottom two TFA formats partially covered by the caption.
- **`45.76s to 51.15s` (Shot 15, 5.39s): Too slow & Still Hold (Low-motion hold `46.37s to 51.10s`, 4.73s):** The end card hangs for over 5 seconds with negligible motion (2.5% scale drift) displaying only `"Prepdraw: Free, in Your Browser"`. Holding this long without providing a website URL, domain name, or call to action brings the energy to a dead halt.

#### (4) Are the on-screen captions readable at phone size and do they change at sentence boundaries?
- **Readability:** **Yes for captions, No for app UI.** The caption pills use 62px display typography (~5.7% of frame height) with high contrast against a dark navy plate, making them easily legible on a phone. However, the 28px bottom disclaimer text and the app's internal UI text (topics, milestones, log rows) are unreadably small on a mobile screen.
- **Sentence Boundaries:** **Yes.** Every visual cut and caption change aligns with the termination of a spoken sentence (spaced exactly 0.42s after the line ends), with two deliberate exceptions: Shot 4 (which displays four sequential individual words to match the voice listing the steps) and Shot 10 (where the caption is delayed by 1.31s to appear precisely when the clock turns red).

#### (5) Does any frame show a real person's name, a school, a city, an email address or a file path?
**No.** 
Full OCR and frame audits confirmed:
- No personal names (data is completely anonymous/demo content).
- No specific schools (only the generic topic phrasing *"Should American high schools start later in the morning?"*).
- No cities (only broad geographical regions: Africa, Latin America, rural America, island nations).
- No email addresses (no `@` domain occurrences).
- No file paths, local paths, or URLs.

#### (6) One-line verdict: would a high school speech or debate student want to try it after watching, yes or no and why.
**Yes**, because it completely removes the headache of juggling stopwatches, timers, and notebook outlines during solo prep without requiring a login or fee, though they will be frustrated that the video never tells them the website URL to actually open it.
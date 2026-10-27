# Screenshots

Made by `node tools/ui-dev/shoot.js` (build output, not committed). One full-page PNG per step at 1280 and 390
pixels wide, light and dark: `<nn>-<step>-<width>-<theme>.png`, 21 steps, 84 files. Each width and theme starts from an
empty profile; the log's earlier rounds are invented and marked "Demo data".

| No. | Step | What it shows |
| --- | --- | --- |
| 01 | `home` | Home page |
| 02 | `round-empty` | Practice room on a first visit, empty topic bank |
| 03 | `topics` | Topic bank after adding the starter questions |
| 04 | `setup` | Draw screen: format chosen, rules and sources open |
| 05 | `dealing` | The deal, cards in flight and face down |
| 06 | `cards` | Cards face up, choosing, with the decision cue |
| 07 | `prep-start` | Prep begins: the chosen card is the topic and the clock is running |
| 08 | `prep-cues` | Prep at minute 12 with the outline filled and two milestones done |
| 09 | `prep-over` | Prep over: the clock at 0:00 and the next step offered |
| 10 | `speech-ready` | Speech screen before the speaker starts |
| 11 | `speech-signals` | Speech at 3:20 with the 4 minutes left practice signal |
| 12 | `speech-overtime` | Speech past 7:00: overtime in red, finish the sentence (UIL) |
| 13 | `ballot` | Self-ballot with scores and notes |
| 14 | `log` | Log with the new round and invented demo rounds |
| 15 | `settings` | Settings, with recording just turned on and the offline copy saved |
| 16 | `rec-speech` | A second round: the speech being recorded |
| 17 | `rec-ballot` | The ballot with the recording to play, download or delete |
| 18 | `rec-log` | The Log playing a recording, with Listen on its round |
| 19 | `log-tools` | Keep a copy and Delete all, with the one confirmation open |
| 20 | `privacy` | What Prepdraw stores |
| 21 | `not-found` | Page not found, at a nested address under the site base |

The recording steps use the stand-in microphone from `tools/e2e/fake-mic.js` (headless Chrome's own microphone never
answered on the build Mac, docs/DECISIONS.md D39).

Files per step: `<nn>-<step>-1280-light.png`, `<nn>-<step>-1280-dark.png`, `<nn>-<step>-390-light.png`,
`<nn>-<step>-390-dark.png`.

# Rule sources for the Prepdraw presets

Read live on Monday 26 October 2026 between 23:00 and 23:04 CDT (server `Date` headers 2026-10-27 04:00:46 to
04:03:38 GMT; the Mac clock is about 9 hours slow, so file times are wrong). Every number below comes from a
primary source fetched in that window, with its robots.txt read first in its own call. Nothing here comes from memory
or from the Hydra research: the file `synth/research/extemp-tool-2026-10-26-SYNTHESIS.md` did not exist (the folder
`synth/research/` was absent, so `scan-untrusted.py` scanned nothing and reported nothing), so it was not read and no
untrusted text was seen.

`formats.json` should copy the URL, version and read date of each preset from this file. Anything marked
**unverified** must show "unverified, check your league's rules" in the app.

## Three findings that change the plan

1. **TFA has no "Domestic" or "Foreign" extemp.** Both the 2026-2027 and the 2027-2028 TFA Constitution name the
   divisions "United States and International": `1. Divisions: There shall be two divisions: United States and
   International.` APP-PLAN section 7 item 1 calls them "TFA DX and FX". Name the presets after the source: TFA United
   States Extemp and TFA International Extemp.
2. **Overtime works differently by league, so the speech clock needs two behaviours, not one.**
   - UIL has no grace period, only the finished sentence: "The speaker may complete only the sentence that is in
     progress without disqualification, after the allotted time has expired."
   - NSDA: "The time limit in both Extemporaneous Speaking events is seven minutes with a 30-second "grace period."
     ... Should a student go beyond the grace period, the student may not be ranked 1st."
   - TFA: "Time limit is seven minutes maximum with a thirty-second grace period. Overtime violators SHALL NOT be ranked
     first in the round by the judge."
   So UIL shows "finish your sentence" at 7:00; NSDA and TFA show a grace window from 7:00 to 7:30 and overtime after
   7:30.
3. **Notes are not one flat rule.** UIL allows one 3x5 card. NSDA bans notes in the speech, but districts may pilot a
   4x6 card written during prep (not used at the 2026 National Tournament). TFA allows a note card in preliminary rounds
   of its qualifying tournaments only, never in elimination rounds and never at the TFA State Tournament.

Smaller notes against APP-PLAN (these confirm the plan, they do not correct it): no source read sets a decision timer
for choosing a topic, so the 60-second default stays labelled a practice cue. No source read sets judge time cards for
extemp, so the 6, 5, 4, 3, 2, 1, 0:30 cards stay labelled "practice signals, not every league gives them". Side note,
not shown in the app: UIL Sections 1004 and 1005 say each school may enter **four** students; a web search summary read
along the way said three, and the live text wins.

## Robots.txt checks (each its own call, before any page on that host)

| Host | Read (GMT) | Verdict |
| --- | --- | --- |
| www.uiltexas.org | 2026-10-27 04:00:46 | `User-agent: *` allows `/` but disallows `/files/` (and others). Every UIL PDF lives under `/files/`, so no UIL PDF was read. HTML pages under `/policy/` and `/speech/` are allowed. No Claude or Anthropic block. |
| www.speechanddebate.org | 2026-10-27 04:02:01 | `*` disallows only admin, search and one uploads folder. Named blocks: Yandex, AHC/2.1, Bytespider, GPTBot, OAI-SearchBot, ChatGPT-User (three forms), openai.com, YisouSpider. No Claude or Anthropic block. |
| docs.google.com | 2026-10-27 04:02:29 | `Allow: /document` (then `Disallow: /`). NSDA and TFA publish their rule books as public Google Docs; the plain-text export under `/document/d/<id>/export` was read with no sign-in. |
| texasforensicassociation.com | 2026-10-27 04:03:15 | Open (`Disallow:` empty in the Yoast block; only shop and admin paths blocked). |

Process note: the first UIL robots.txt request went out with an invented user-agent string. That breaks a standing
Hub rule (no made-up user agents). It did not change the result, since the file has only a `*` group; all later
requests used curl's default agent.

## UIL Extemporaneous Informative Speaking (Section 1004) and Persuasive Speaking (Section 1005)

- **Source:** UIL Constitution and Contest Rules, online edition, Subchapter A Academics, Speech and Debate.
  URL: https://www.uiltexas.org/policy/constitution/academics/speech-debate
- **Version:** the HTML page carries no year of its own. It is linked from https://www.uiltexas.org/policy/constitution,
  which is headed "2026-2027 Constitution & Contest Rules" and offers "Download the full 2026-2027 UIL Constitution and
  Contest Rules" (PDF at `/files/policy/2026-2027-UIL-Constitution.pdf`, **not read**: under the disallowed `/files/`).
  Record it as "UIL C&CR online edition, linked as 2026-2027".
- **Read:** 2026-10-27 04:01:15 GMT (Mon 26 Oct 2026, 23:01 CDT).
- The two sections are word for word the same except "informative" and "persuasive", so one table covers both.

| Field | Value | Exact sentence |
| --- | --- | --- |
| Topics drawn and chosen | draw 5, choose 1 | "Contestants draw five topics, select one and have thirty minutes to prepare an informative speech on the topic." (1005: "a persuasive speech") |
| Prep minutes | 30 | same sentence |
| Speech maximum | 7:00, no minimum | "Informative speeches shall not be longer than seven minutes. There shall be no minimum time." (1005: "Persuasive speeches") |
| Overtime | finish the sentence only, no grace period | "The speaker may complete only the sentence that is in progress without disqualification, after the allotted time has expired. The responsibility of keeping within the seven-minute time limit rests with the contestant." (1005 says "the sentence in progress") |
| Notes in the speech | one card, 3x5 inches or smaller, optional | "A speaker is allowed to use one notecard, but not required to do so. If used, the notecard shall be no larger than 3x5" when delivering the speech. No limit is placed on the quantity of information on that one card. Use of more than one notecard shall result in disqualification." |
| Devices in prep | laptops and tablets allowed with every connection off; no phones or smartwatches | "The use of laptop and other electronic retrieval devices by competitors in UIL Extemporaneous Speaking is allowed so long as wired or wireless connections are disabled and remain disabled throughout the contest. Cell phones, smartphones and smartwatches are prohibited in the preparation room." |
| Internet in prep | no | FAQ (below): "May I access the Internet in the prep room?" answered "No. This is a violation of the current UIL ERD rules." |
| Outlining on the device | no | FAQ: "Can I use my computer to outline or draft my contest speech in the prep room?" answered "No. Rules prohibit outlining or organizing your thoughts on the ERD." |
| Time signals | **unverified** | Not in Sections 1004 or 1005. The rules and procedures document (`/files/academics/speech/Extemp-Rules-Procedures.pdf`) and the handbook are under the disallowed `/files/`, so they were not read. |
| Recording | schools and individuals may not record contests | Section 1000(c): "Schools and/or individuals are prohibited from recording (audio and/or video) speech contests." (Relevant only as context: Prepdraw records practice, not contests.) |

### UIL evaluation criteria (for the ballot screen)

- URLs: https://www.uiltexas.org/speech/extemp/criteria-for-evaluating-informative-speakers and
  https://www.uiltexas.org/speech/extemp/criteria-for-evaluating-persuasive-speakers
- Version: undated web pages (footer "© UIL Texas 2026"). Read 2026-10-27 04:01:31 GMT (23:01 CDT).
- Ranking, not scoring: "Judges evaluate each performer individually based on the total presentation. At the end of
  the round, performers are ranked in order of the quality of the presentations: Best is first, second best is second,
  and so on. All contestants are ranked. There can be no ties."
- Weighting: "The following criteria are of equal importance in evaluating the speaker:"
- Categories, as headed on both pages: I. Analysis and Content; II. Organization (Introduction, Body, Conclusion);
  III. Delivery (Language Style, Vocal Delivery, Physical Delivery). The only wording difference between the pages is
  "informative" versus "persuasive" ("Was the content informative?" / "Was the content persuasive?"; "suitable to
  informing" / "suitable to persuading").
- Questions under each heading, informative page (quote these one tap away in the app):
  - Analysis and Content: "Did the speaker answer the question?" "Was the content informative?" "Was there sufficient
    use of logic, facts, examples, and/or expert opinion?" "Was the information adequately documented?" "Was the
    information pertinent to the specific topic?"
  - Introduction: "Did the speaker get attention?" "Was the topic clearly stated?" "Did the speaker preview and give
    focus to the key ideas?"
  - Body: "Were divisions clear and appropriate to the topic?" "Did the speaker make effective use of signposting,
    internal summaries, and transitions?" "Was adequate time devoted to each division within the 7 minute time limit?"
    "Was there a logical progression of ideas?"
  - Conclusion: "Did the speaker tie the speech together?" "Was the answer to the question clear?" "Was there a note of
    finality?"
  - Language Style: "Was the language suitable to informing the audience?" "Was the language precise, grammatically
    correct, and vivid?" "Was the delivery natural and spontaneous?" "Did it reinforce the ideas of the speech?"
  - Vocal Delivery: "Was enunciation clear?" "Was volume appropriate?" "Was there sufficient variety in rate, pause,
    and pitch?"
  - Physical Delivery: "Did the speaker exhibit poise and confidence?" "Were gestures varied, movement motivated, and
    eye contact direct?" "If note card was used, was it an unobtrusive part of the delivery?"
- The ballot line APP-PLAN proposes ("UIL judges rank, they do not score; this scale is Prepdraw's own") matches this
  source.

### Other UIL pages read (all 2026-10-27 04:01:32 to 04:01:33 GMT, undated pages)

- https://www.uiltexas.org/speech/extemp/frequently-asked-questions-concerning-the-extemporaneous-speaking-contest
  (internet and outlining answers quoted above; also "the only typed or handwritten materials allowed in the prep room
  is an index file which has been prepared by the student for the sole purpose of convenience in finding references to
  specific topics.")
- https://www.uiltexas.org/speech/extemp/common-questions-concerning-the-extemporaneous-speaking-contest (same answers,
  older wording)
- https://www.uiltexas.org/speech/extemp/extemp-prep-room-materials-guidelines (allowed: published periodicals, books,
  speeches, unmodified online printouts with URL, an index without annotation; not allowed: outlines, prepared notes,
  annotated index, "Smart phones and cell phones; smart watches.")
- Practice topic pages for the topic-bank links (HTML, both returned 200 at 04:04 GMT; content not read):
  https://www.uiltexas.org/speech/extemp/September-practice-extemp-topics and
  https://www.uiltexas.org/speech/extemp/october-practice-extemp-topics

## NSDA United States Extemporaneous Speaking (USX) and International Extemporaneous Speaking (IX)

- **Source:** NSDA High School Unified Manual, section "Extemporaneous Speaking (USX, IX)" and the two device guideline
  sections after it.
  Landing page: https://www.speechanddebate.org/high-school-unified-manual/ ("Access the current version of the manual
  here"). Document: https://docs.google.com/document/d/1hq7-DE6ls2ryVtOttxR4BNpRdP7xUbBr0M3SMYefek8/edit
- **Version:** the document's title page reads "2026-2027 High School Unified Manual ... Version 2027.1.2". The landing
  page still reads "Version 2027.1.0 Updated August 1, 2026." Record the document's own number, 2027.1.2.
- **Read:** document 2026-10-27 04:02:33 GMT (23:02 CDT); landing page 04:02 GMT.

| Field | Value | Exact sentence |
| --- | --- | --- |
| Divisions | USX and IX | "United States Division: Questions will cover U.S. domestic and U.S. foreign policy." / "International Division: Questions will cover the domestic affairs of foreign countries and the foreign affairs of all countries, including the United States." |
| Topics drawn and chosen | draw 3, choose 1 | "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one. Depending on tournament policy, they may return the other two questions or they may have a unique set of questions for each speaker position. At the National Tournament, each speaker position will receive a unique set of three questions to choose from." |
| Prep minutes | 30 | Same rule ("Thirty minutes before the contest is to begin"), plus the online-tournament section: "students must have 30 minutes to prepare a speech on a topic they just learned." Speakers draw "at intervals of seven minutes." |
| Speech maximum | 7:00 plus a 30-second grace period, no minimum | "The time limit in both Extemporaneous Speaking events is seven minutes with a 30-second "grace period. "If there are multiple judges in the round, all must agree that the student has gone beyond the grace period. Should a student go beyond the grace period, the student may not be ranked 1st. There is no other prescribed penalty for going over the grace period." ... "No minimum time is mandated." (The odd quote marks are in the source.) |
| Notes in the speech | none by default; district pilot allows one 4x6 card | "Contestants may make notes during the preparation time, but the use of notes, cards, briefs or other aids is prohibited during the speech. New in 2024-2025, District Committees may choose to pilot the following rule in International Extemp and United States Extemp at their district tournament: Competitors may use the front and back of a 4 x 6" or smaller notecard while speaking. The notecard must be prepared during the preparation period; notes may not be pre-written or re-used from round to round. This pilot rule will not be used at the 2026 National Tournament." |
| Devices and internet in prep (default) | internet allowed under the Current Guidelines | Current Guidelines: "These rules will be used at the National Tournament. ... If a district tournament does not state otherwise, these guidelines will govern their contest." Allowed sources include "Active research from the internet during the round that meets the established criteria found in the "Guidelines for Use of Internet Enabled Devices."" Also: "Students may not use the internet to gain help from coaches, other students, or any person, such that it would prevent the speech from being the original work of the competitor." |
| Devices and internet in prep (district option) | no internet under the Previous Guidelines | "Districts may choose to use the Previous Guidelines for Use of Internet-Enabled Devices in Extemporaneous Speaking provided they notify their district 60 days in advance." Previous Guidelines: "Extemporaneous Speaking contestants shall not access the internet or communicate electronically with any other individual while in the prep room at any Association tournament (district or national)." and "Students can retrieve extemporaneous files to read, but cannot write speeches or organize their thoughts on the computers." |
| Generative AI | no quoting or paraphrasing AI text (2027 Nationals) | National Tournament section: "At the 2027 National Tournament, in events in which speeches must be the original created work of a competitor (OO, INF, IX, USX, SW, EXC, IMP, EXP) students are prohibited from quoting or paraphrasing text directly from generative AI sources. Generative AI should not be cited as a source." |
| Time signals | self-timing encouraged; no set judge cards | National Tournament speech section: "Time Signals: Competitors are permitted to time themselves and are encouraged to do so. Time signals will not be grounds for protest." The extemp rule says "Judges who choose to time are to use accurate (stopwatch function) timing devices." No card schedule is given. Scope: the first sentence sits in the National Tournament section. |

## TFA United States Extemporaneous Speaking and International Extemporaneous Speaking

- **Source:** TFA Constitution and Contest Rules, section "Extemporaneous Speaking".
  Landing page: https://texasforensicassociation.com/constitution/ (lists "2026-2027 Constitution: This version of the
  Constitution includes all changes made at the 2026 Convention that took effect immediately.", linked as "Current
  Constitution"). Document: https://docs.google.com/document/d/14F0q0qDvhaVr8bEPhpaCG1sJQJfNOpT_Ycl5wmqC7kg/edit
- **Version:** title page "TFA Constitution and Contest Rules (2026-2027 Season) ... Amended October 2026".
- **Also read:** the 2027-2028 Season edition (https://docs.google.com/document/d/1BkJABRVGwNd4Ida22r8ZZi6alO84I3D2L6U7aRox9rk/edit,
  also "Amended October 2026", read 04:03:38 GMT). Its Extemporaneous Speaking section is identical line for line, so the
  presets need no change next season as things stand.
- **Read:** 2026-10-27 04:03:34 GMT (23:03 CDT); landing page 04:03:25 GMT.

| Field | Value | Exact sentence |
| --- | --- | --- |
| Divisions | United States, International | "Divisions: There shall be two divisions: United States and International." |
| Topics | questions from current periodicals | "Topics are to be phrased in the form of a question. Topics shall be from subjects discussed in standard periodicals of the current school year." |
| Topics drawn and chosen | draw 3, choose 1, return the rest | "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others. The other contestants shall draw in like manner, in their speaking order, at seven-minute intervals." |
| Prep minutes | 30 | same sentence; also "Once a contestant has chosen a topic, they may neither change from nor alter that topic." |
| Speech maximum | 7:00 plus a 30-second grace period | "Time limit is seven minutes maximum with a thirty-second grace period. Overtime violators SHALL NOT be ranked first in the round by the judge. Any other penalty is at the discretion of the judge." |
| Notes in the speech | one card in qualifying-tournament prelims only | "A note card may be used in preliminary rounds of Invitational Qualifying Tournaments but is NOT permitted in any elimination rounds of these tournaments. Violation shall result in being ranked last in the round in which the violation occurred. NOTE: A note card may not be used in any round of the State Tournament." No card size is stated. |
| Devices and internet in prep | allowed, including online retrieval; no communication | "The use of electronic devices (i.e. laptops, tablets or phones) by the competitors may be used during draw to retrieve information online or saved onto a storage device with the following provisions:" then "Competitors found engaging in online communication with other individuals not directly participating in the round will be disqualified." and "Tournament hosts are under no obligation to provide internet access to competitors." |
| AI | no conferring with AI | "the contestant shall withdraw to the preparation area and plan the speech without conferring or exchanging information with anyone, including artificial intelligence. The definition of AI will be restricted to Large Language Model chat bots, and generative AI texts, images, and voice." |
| Prepared material | none | "No pre-prepared notes, or outlines, or speeches may be used by the competitor." |
| Time signals | **none stated for extemp** | The extemp section sets no time signals. The constitution's time-signal sentences sit in debate sections only. |

## Fields for formats.json, in one place

| Preset | Draw | Choose | Prep | Speech max | Overtime rule | Notes in speech | Internet in prep | Time signals |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UIL Informative | 5 | 1 | 30:00 | 7:00 | finish the sentence, no grace | one 3x5 card | no (devices offline) | unverified |
| UIL Persuasive | 5 | 1 | 30:00 | 7:00 | finish the sentence, no grace | one 3x5 card | no (devices offline) | unverified |
| NSDA USX | 3 | 1 | 30:00 | 7:00 | 30 s grace, then not ranked 1st | none (district pilot: one 4x6 card made in prep) | yes by default; no if the district uses the Previous Guidelines | self-timing encouraged; no set cards |
| NSDA IX | 3 | 1 | 30:00 | 7:00 | 30 s grace, then not ranked 1st | none (district pilot: one 4x6 card made in prep) | yes by default; no if the district uses the Previous Guidelines | self-timing encouraged; no set cards |
| TFA United States | 3 | 1 | 30:00 | 7:00 | 30 s grace, then not ranked first | one card in qualifying prelims only; none in elims or at State | yes (retrieval only, no communication, no AI) | none stated |
| TFA International | 3 | 1 | 30:00 | 7:00 | 30 s grace, then not ranked first | one card in qualifying prelims only; none in elims or at State | yes (retrieval only, no communication, no AI) | none stated |

Source keys for `formats.json`:

- UIL: `https://www.uiltexas.org/policy/constitution/academics/speech-debate`, version "UIL C&CR online edition,
  linked as 2026-2027", read "2026-10-27T04:01:15Z"; ballot categories from the two criteria URLs above, read
  "2026-10-27T04:01:31Z".
- NSDA: `https://docs.google.com/document/d/1hq7-DE6ls2ryVtOttxR4BNpRdP7xUbBr0M3SMYefek8/edit`, version
  "High School Unified Manual 2026-2027, Version 2027.1.2", read "2026-10-27T04:02:33Z".
- TFA: `https://docs.google.com/document/d/14F0q0qDvhaVr8bEPhpaCG1sJQJfNOpT_Ycl5wmqC7kg/edit`, version
  "TFA Constitution and Contest Rules, 2026-2027 Season, Amended October 2026", read "2026-10-27T04:03:34Z".

## What stays unverified

- UIL time signals and anything in the UIL Extemp Rules and Procedures PDF, the 2025-26 electronics document and the
  Informative and Persuasive Speaking Handbook: all sit under `/files/`, which UIL's robots.txt disallows.
- The full UIL 2026-2027 Constitution PDF (same reason). The online HTML edition was read instead; if the two ever
  differ, the PDF is the official one.
- Any league's local tournament variations (NSDA district choices, TFA invitational policies). The app should say
  tournaments may differ and point to the source.

## Re-check during M2 (2026-10-27T09:00:56Z)

`https://www.uiltexas.org/robots.txt`, read again as its own request: still `User-agent: *` with `Disallow: /files/`
(also `/assets/`, `/images/`, `/resources/` and others), and no Claude or Anthropic block. The UIL rules and
procedures document stays under `/files/`, so the two UIL time-signal rules stay **unverified** and the screen keeps
saying "Unverified, check your league's rules". The NSDA and TFA presets were already verified from their primary
sources in M0 (every quote matched against the live text); no quote changed in M2, so they were not fetched again.

## Re-check during M2 fix round 1 (2026-10-27T10:01:19Z)

`https://www.uiltexas.org/robots.txt`, read again as its own request, unchanged: `User-agent: *` with
`Disallow: /files/` among others, and no Claude or Anthropic block. The two UIL time-signal rules stay **unverified**.
Nothing else in `formats.json` changed.

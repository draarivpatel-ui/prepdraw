# Security policy

## Reporting a vulnerability

Use the private GitHub Security Advisory form at [Report a vulnerability](https://github.com/draarivpatel-ui/prepdraw/security/advisories/new). Do not open a public issue, pull request or discussion with exploit details.

Never include a live secret, token, cookie, private key, victim hostname or proprietary payload in a report. Use synthetic values and redacted transcripts.

## Supported versions

| Version | Status |
| --- | --- |
| latest `main` | Supported |

Security fixes are applied to the latest state of the default branch.

## Scope

This policy covers the static Prepdraw browser application, including practice round state, topic draws, timers, self-scores, audio recording, browser storage, service worker caching, export output and rendering.

In scope:

- A cross-site scripting or HTML injection path through topic text, round records, ballot input, imported files, export output or rendering.
- A service worker or cache-control flaw that serves attacker-controlled application code across an update or keeps data after the documented deletion path.
- A browser storage or IndexedDB flaw that mixes records across rounds, loses data silently, or sends practice data off the device.
- A microphone or recording boundary flaw that captures audio without the documented user action or misrepresents where recording data is kept.
- A JSON, CSV or other export escaping flaw that makes generated output execute a formula or script when opened.

Out of scope:

- Browser vulnerabilities, operating system compromise or physical access to the machine.
- Damage caused by modified copies of the static application that do not come from this repository.
- Disagreement with a league interpretation, unless a report shows a specific validation, source-grounding or output integrity failure.

## Coordinated disclosure

- Acknowledgment: within 3 business days.
- Initial triage: within 14 calendar days.
- Fix or mitigation target: within 90 calendar days for confirmed reports.
- Coordinated public disclosure: up to 90 days by default, adjusted by mutual agreement when exploitation or user risk requires a different date.

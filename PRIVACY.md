# Privacy

Prepdraw has no server, no accounts and no analytics. Everything it keeps stays in your browser, on your device, and
the people who made it cannot see any of it. This page says what is kept, where, and how to remove it. The same
words, shorter, are on the site's own page "What Prepdraw stores" (`site/privacy/index.html`).

## Nothing is sent

Every page carries a Content-Security-Policy with `connect-src 'none'`: the browser refuses any request the page
tries to make, even to Prepdraw's own address. Fonts, styles and scripts come from Prepdraw's own files; nothing is
loaded from another site. The only links to other sites are the rule books and practice-topic pages you can choose to
open yourself. `node tools/check-no-network.js` reads the source for any network call, and the browser tests check
that the policy refuses them at run time.

The one part allowed to fetch is the service worker (`site/sw.js`), and only Prepdraw's own files, from its own
folder on its own address, so the practice room opens offline. It never reads your rounds, topics or settings.

## What is kept, and where

| What | Where in the browser | When it goes |
| --- | --- | --- |
| Settings (theme, motion, sound, cues, milestones, the format you picked) | Local storage, `prepdraw:v1:settings` | Delete all, clearing the site's data, or the browser clearing it on its own (below) |
| The round in progress (cards dealt, the topic, the clocks, your outline, your scores) | Local storage, `prepdraw:v1:current` (with a few random letters after it when more than one tab has a round) | When you save or discard the round, Delete all, clearing the site's data, or the browser clearing it on its own |
| Your log of rounds | The browser's database (IndexedDB), `prepdraw`, store `rounds` | Delete on a round, Delete all, clearing the site's data, or the browser clearing it on its own |
| Your topic lists | IndexedDB `prepdraw`, store `topics` | Remove on a topic, Delete all, clearing the site's data, or the browser clearing it on its own |
| Recordings of your speeches, only if you turn recording on (audio, kept with its round) | IndexedDB `prepdraw`, store `recordings` | Delete the recording, delete its round, discard the round, Delete all, clearing the site's data, or the browser clearing it on its own |
| A copy of Prepdraw's own pages, styles, fonts and scripts | The browser's cache (Cache Storage), `prepdraw-` and a version | Delete all, a new version of Prepdraw, clearing the site's data, or the browser clearing it on its own |

So that two open tabs do not mix up their rounds, each tab notes which round is its own (the round's key and random id)
in session storage, `prepdraw:v1:round`, until the round ends or the tab is closed. If the computer clock is set back
while a tab is open, it also notes by how many milliseconds, `prepdraw:v1:clock-back`, until the clock is put right or
the tab is closed.

When the browser will not open its database (some private windows), the log and topic lists are kept in local storage
instead, and moved into the database the next time it opens. When the browser refuses local storage too, Prepdraw
still runs, says that nothing will be kept, and forgets everything when the page closes.

## When the browser clears it on its own

Browsers keep a site's data in one of two modes. By default it is kept on a best-effort basis: the browser may delete
all of it on its own, the log, the topics, the recordings and the offline copy at once, when the device runs short of
space or when the site has not been used for a while. Safari, for one, can do this once the site has had no tap or
click in seven days of browser use.
A site can ask the browser to keep its data instead, and the browser decides: Chrome answers without asking you,
going by how often you use the site and whether it is installed; Safari goes by signs such as whether it was added to
the Home Screen; Firefox asks you. Data a browser has agreed to keep is much less likely to be cleared.

Prepdraw asks for that when you save a round and when you turn recording on, never when a page loads, and at most
once each time the page is opened, so a browser that asks you does not ask again on your next save. The Log's Keep a
copy section says which applies to your browser now. Until the browser has agreed, download the log (and any
recording you want to keep) now and then; opening Prepdraw often, or installing it as an app, makes clearing less
likely.

## The microphone

Recording is off unless you turn it on in Settings. Prepdraw asks the browser for the microphone at that moment, never
when a page loads, and lets it go at once; after that it uses the microphone only while a speech is running. The audio
is saved into the browser's database every two seconds while you speak, so a reload keeps what was said up to then.
When the browser has no database, recording stays off. A recording never leaves the device unless you download it.

## Taking it with you

Download JSON or Download CSV, at the bottom of the Log, makes a file of your log in the page itself and hands it to
your browser's downloads. Each recording has its own download on the ballot and in the Log. Prepdraw does not see the
files or where they go.

## Removing it

Delete all, at the bottom of the Log, asks once and then removes everything in the table above, including every
recording, the offline copy and the service worker. Clearing your browser's site data for Prepdraw does the same.
Whether the browser agreed to keep Prepdraw's data is the browser's own setting for the site, not something Prepdraw
stores, so Delete all leaves it as it is.

## Personal data in this repository

None. The starter questions and every demo round are invented, and `test/hygiene.test.js` checks the tracked files
for home-folder paths, email addresses and phone numbers.

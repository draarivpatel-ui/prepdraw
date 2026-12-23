// Repository hygiene over every tracked file: no personal data, the writing rules, and source files that stay plain
// ASCII (escapes, not literal invisible characters, so a line separator can never break a regular expression).
//
// Names of real people cannot be listed here without putting them in the repository, so this test checks the
// shapes of personal data (home-folder paths, email addresses, phone numbers). A reviewer can add words to look for
// with PREPDRAW_PRIVATE_WORDS="word1,word2"; they are read from the environment and never written down.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/formats.js';

function trackedFiles() {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

const files = trackedFiles();
const TEXT = /\.(md|js|mjs|json|html|css|svg|txt|webmanifest)$|(^|\/)(_headers|\.gitignore|LICENSE)$/;

function texts() {
  return /** @type {string[]} */ (files)
    .filter((f) => TEXT.test(f))
    .map((f) => ({ f, s: readFileSync(join(REPO_ROOT, f), 'utf8') }));
}

const skip = files === null ? 'not a git checkout' : false;

test('no tracked file holds a home-folder path', { skip }, () => {
  const bad = texts().filter(({ s }) => /\/Users\/[A-Za-z]|\/home\/[a-z][\w-]*\/|[A-Za-z]:\\Users\\[A-Za-z]/.test(s));
  assert.deepEqual(bad.map((x) => x.f), []);
});

test('no tracked file holds an email address or a phone number', { skip }, () => {
  const allowed = new Set(['noreply@anthropic.com']);
  const problems = [];
  for (const { f, s } of texts()) {
    for (const m of s.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
      if (allowed.has(m[0]) || /@example\.(org|com)$/.test(m[0]) || /^[\w.-]+@\d/.test(m[0])) continue;
      problems.push(`${f}: ${m[0]}`);
    }
    for (const m of s.matchAll(/\(\d{3}\)\s?\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b/g)) problems.push(`${f}: phone ${m[0]}`);
  }
  assert.deepEqual(problems, []);
});

test('no tracked file holds a word the reviewer marked private', { skip: skip || (!process.env.PREPDRAW_PRIVATE_WORDS && 'PREPDRAW_PRIVATE_WORDS not set') }, () => {
  const words = String(process.env.PREPDRAW_PRIVATE_WORDS).split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  const hits = [];
  for (const { f, s } of texts()) {
    const lower = s.toLowerCase();
    for (const w of words) if (lower.includes(w)) hits.push(`${f}: word ${words.indexOf(w) + 1}`);
  }
  assert.deepEqual(hits, []);
});

// The owner's GitHub account name is built from a person's name, so no tracked file may spell out an account: a
// deploy command points to APP-PLAN section 15 instead (M2 review round 1, B1). The two font projects' own source
// addresses are quoted from their licence lines. SECURITY.md may carry only this repository's own advisory link,
// identified by its SHA-256 digest so forks and remote-less copies pass without naming the account in source.
const ALLOWED_REPOS = new Set(['github.com/duartp/gloock', 'github.com/jpt/barlow']);
const OWN_ADVISORY_REPO_SHA256 = '658b48008813b4d92ddf0c959c88672ab12fba15abf6664a3ac4613e3285cc5f';

function findGitHubAccountProblems(entries) {
  const problems = [];
  for (const { f, s } of entries) {
    s.split('\n').forEach((line, i) => {
      if (/\bgh\s+repo\s+(create|clone|fork|view)\s+[\w.-]+\//.test(line)) problems.push(`${f}:${i + 1} gh command with an account`);
      if (/\b[\w-]+\.github\.io\b/i.test(line)) problems.push(`${f}:${i + 1} github.io address`);
      for (const m of line.matchAll(/github\.com\/[\w.-]+\/[\w.-]+/gi)) {
        const repoPath = m[0].toLowerCase();
        const isOwnAdvisory =
          f === 'SECURITY.md' &&
          createHash('sha256').update(repoPath).digest('hex') === OWN_ADVISORY_REPO_SHA256 &&
          line.toLowerCase().includes(`https://${repoPath}/security/advisories/new`);
        if (isOwnAdvisory) continue;
        if (!ALLOWED_REPOS.has(repoPath)) problems.push(`${f}:${i + 1} ${m[0].split('/')[0]} account`);
      }
    });
  }
  return problems;
}

test('no tracked file names a GitHub account outside the required security advisory link', { skip }, () => {
  const host = 'https://github' + '.com';
  assert.deepEqual(findGitHubAccountProblems(texts()), []);
  assert.deepEqual(
    findGitHubAccountProblems([{ f: 'README.md', s: `see ${host}/someone-else/other-repo\n` }]),
    ['README.md:1 github.com account']
  );
  assert.deepEqual(
    findGitHubAccountProblems([{ f: 'SECURITY.md', s: `${host}/someone-else/prepdraw/security/advisories/new\n` }]),
    ['SECURITY.md:1 github.com account']
  );
});

test('no em dash or en dash anywhere a person reads (writing rule)', { skip }, () => {
  const bad = [];
  for (const { f, s } of texts()) {
    s.split('\n').forEach((line, i) => {
      if (/[\u2013\u2014]/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('source files are plain ASCII', { skip }, () => {
  const bad = texts()
    .filter(({ f }) => /\.(m?js)$/.test(f))
    .filter(({ s }) => /[^\x09\x0A\x0D\x20-\x7E]/.test(s))
    .map(({ f }) => f);
  assert.deepEqual(bad, []);
});

test('every page that names a league carries the non-affiliation line, word for word as formats.json has it', () => {
  const { notice } = JSON.parse(readFileSync(join(REPO_ROOT, 'src', 'engine', 'formats.json'), 'utf8'));
  assert.equal(notice, 'Prepdraw is an independent practice tool, not affiliated with or endorsed by UIL, the NSDA or TFA.');
  for (const page of ['index.html', 'app/index.html', 'privacy/index.html', '404.html']) {
    const html = readFileSync(join(REPO_ROOT, 'site', page), 'utf8');
    assert.ok(html.includes(notice), `${page} lacks the non-affiliation line`);
  }
});

test('no dependencies of any kind', () => {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  for (const key of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies']) assert.equal(pkg[key], undefined, key);
});

test('no small all-caps label sits above a heading, and no emoji is used as an icon (writing rules)', { skip }, () => {
  const problems = [];
  for (const { f, s } of texts()) {
    if (!/\.(md|html)$/.test(f)) continue;
    const lines = s.split('\n');
    lines.forEach((line, i) => {
      const next = (lines[i + 1] || '').trim() || (lines[i + 2] || '').trim();
      const label = line.trim().replace(/<[^>]+>/g, '');
      if (/^[A-Z][A-Z0-9 ]{2,30}$/.test(label) && /[A-Z]{3}/.test(label) && /^(#{1,6} |<h[1-6])/.test(next)) problems.push(`${f}:${i + 1} kicker "${label}"`);
      if (/\p{Emoji_Presentation}|\uFE0F/u.test(line)) problems.push(`${f}:${i + 1} emoji`);
    });
  }
  assert.deepEqual(problems, []);
});

test('the commands in the README can be pasted as they are', () => {
  // zsh, the shell of a Mac's Terminal, does not take "#" as a comment when a person types or pastes. The words after
  // it become arguments, and one with a parenthesis stops the command with an error.
  const readme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8');
  const commands = [...readme.matchAll(/^```sh\r?\n([\s\S]*?)^```/gm)].flatMap((m) => m[1].split(/\r?\n/)).filter(Boolean);
  assert.ok(commands.length >= 2, 'the README has commands');
  assert.deepEqual(commands.filter((line) => /(^|\s)#/.test(line)), []);
});

test('the repository carries the documents a reader needs: README, PRIVACY, LICENSE (MIT), MORNING', { skip }, () => {
  for (const f of ['README.md', 'PRIVACY.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'docs/MORNING.md', 'docs/STATUS.md']) assert.ok(/** @type {string[]} */ (files).includes(f), `${f} is tracked`);
  const readme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8');
  const { notice } = JSON.parse(readFileSync(join(REPO_ROOT, 'src', 'engine', 'formats.json'), 'utf8'));
  assert.ok(readme.includes(notice), 'README has the non-affiliation line');
  assert.match(readme, /built by AI coding agents \(Claude\) directed by its owner/);
  assert.match(readFileSync(join(REPO_ROOT, 'LICENSE'), 'utf8'), /^MIT License\n/);
  assert.equal(JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).license, 'MIT');
});

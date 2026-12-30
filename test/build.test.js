import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BuildError, PRIVATE_PATH, build, offlineFiles } from '../tools/build.js';
import { isOutsideUrl } from '../tools/check-no-network.js';
import { REPO_ROOT, loadFormats } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

/** A copy of the repository's site/ and src/ in a temporary folder, to break on purpose. */
async function sandbox() {
  const dir = await scratchDir('build-test');
  await cp(join(REPO_ROOT, 'site'), join(dir, 'site'), { recursive: true });
  await cp(join(REPO_ROOT, 'src'), join(dir, 'src'), { recursive: true });
  return dir;
}

async function allFiles(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await allFiles(full, base)));
    else out.push(full);
  }
  return out;
}

test('the real build succeeds, writes formats-data.js and ships no home-folder path', async () => {
  const dir = await sandbox();
  try {
    const { out, files } = await build({ root: dir });
    assert.ok(files.includes('index.html'));
    assert.ok(files.includes('app/index.html'));
    assert.ok(files.includes('_headers'));
    assert.ok(files.includes('js/engine/clock.js'));
    assert.ok(files.includes('js/engine/formats-data.js'));
    assert.equal(files.includes('js/engine/formats.json'), false, 'the JSON itself is not shipped');
    const mod = await import(pathToFileURL(join(out, 'js', 'engine', 'formats-data.js')).href);
    assert.deepEqual(mod.default, loadFormats());
    for (const f of await allFiles(out)) {
      const text = await readFile(f, 'utf8');
      assert.equal(PRIVATE_PATH.test(text), false, `${f} has a private path`);
      assert.equal(text.includes('/Users/'), false, `${f} has /Users/`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses an invalid formats.json and leaves no output', async () => {
  const dir = await sandbox();
  try {
    const f = loadFormats();
    f.presets[0].rules.draw.quote = '';
    await writeFile(join(dir, 'src', 'engine', 'formats.json'), JSON.stringify(f));
    await assert.rejects(build({ root: dir }), (e) => e instanceof BuildError && /formats\.json/.test(e.message));
    await assert.rejects(readdir(join(dir, 'dist')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses a page whose policy meta tag disagrees with _headers', async () => {
  const dir = await sandbox();
  try {
    const p = join(dir, 'site', 'index.html');
    const html = await readFile(p, 'utf8');
    await writeFile(p, html.replace("connect-src 'none'", "connect-src 'self'"));
    await assert.rejects(build({ root: dir }), (e) => e instanceof BuildError && /connect-src differs/.test(e.message));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses a page with no policy meta tag, or with it after a script', async () => {
  const dir = await sandbox();
  try {
    const p = join(dir, 'site', 'privacy', 'index.html');
    const html = await readFile(p, 'utf8');
    await writeFile(p, html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''));
    await assert.rejects(build({ root: dir }), (e) => /exactly one <meta http-equiv="Content-Security-Policy">/.test(e.message));
    const meta = html.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
    await writeFile(p, html.replace(meta, '').replace('<link rel="stylesheet"', `${meta}<link rel="stylesheet"`).replace('<meta charset="utf-8">', '<meta charset="utf-8"><script src="../js/ui/main.js"></script>'));
    await assert.rejects(build({ root: dir }), (e) => /must come before every <link> and <script>/.test(e.message));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses a home-folder path anywhere in the output', async () => {
  const dir = await sandbox();
  try {
    // The path is put together here so this test file itself holds no home-folder path.
    await writeFile(join(dir, 'site', 'notes.txt'), `built on ${['', 'Users', 'someone', 'project'].join('/')}\n`);
    await assert.rejects(build({ root: dir }), (e) => /notes\.txt: contains a home-folder path/.test(e.message));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses broken local links, broken imports and outside resources', async () => {
  const dir = await sandbox();
  try {
    await writeFile(join(dir, 'src', 'ui', 'extra.js'), "import { nothing } from './missing.js';\nexport const x = nothing;\n");
    const p = join(dir, 'site', 'index.html');
    const html = await readFile(p, 'utf8');
    await writeFile(p, html.replace('</main>', '<img src="assets/gone.png" alt=""><img src="https://example.org/t.gif" alt=""></main>'));
    const err = await build({ root: dir }).catch((e) => e);
    assert.ok(err instanceof BuildError);
    const all = err.problems.join('\n');
    assert.match(all, /missing\.js" does not resolve/);
    assert.match(all, /assets\/gone\.png, which is not in the build/);
    assert.match(all, /outside URL in <img src>/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses to start without _headers or with a weak policy', async () => {
  const dir = await sandbox();
  try {
    await rm(join(dir, 'site', '_headers'));
    await assert.rejects(build({ root: dir }), (e) => /_headers is missing/.test(e.message));
    await mkdir(join(dir, 'site'), { recursive: true });
    await writeFile(join(dir, 'site', '_headers'), "/*\n  Content-Security-Policy: default-src 'self'; connect-src 'none'\n");
    await assert.rejects(build({ root: dir }), (e) => /default-src 'none'/.test(e.message));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build will not delete a folder it did not make', async () => {
  const dir = await sandbox();
  try {
    await mkdir(join(dir, 'dist'));
    await writeFile(join(dir, 'dist', 'precious.txt'), 'keep');
    await assert.rejects(build({ root: dir }), (e) => /was not made by this build/.test(e.message));
    assert.equal(await readFile(join(dir, 'dist', 'precious.txt'), 'utf8'), 'keep');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses an output folder with an unrelated marker file', async () => {
  const dir = await sandbox();
  try {
    const out = join(dir, 'dist');
    await mkdir(out);
    await writeFile(join(out, '.prepdraw-build'), 'not a build marker\n');
    await writeFile(join(out, 'precious.txt'), 'keep');
    const error = await build({ root: dir, outDir: out }).then(() => null, (e) => e);
    assert.ok(error instanceof BuildError, 'the build accepted an unrelated output folder');
    assert.match(error.message, /was not made by this build/);
    assert.equal(await readFile(join(out, 'precious.txt'), 'utf8'), 'keep');
    assert.equal(await readFile(join(out, '.prepdraw-build'), 'utf8'), 'not a build marker\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build refuses a staging folder it did not make', async () => {
  const dir = await sandbox();
  try {
    const out = join(dir, 'dist');
    const staging = `${out}.staging`;
    await mkdir(staging);
    await writeFile(join(staging, 'precious.txt'), 'keep');
    const error = await build({ root: dir, outDir: out }).then(() => null, (e) => e);
    assert.ok(error instanceof BuildError, 'the build accepted an unrelated staging folder');
    assert.match(error.message, /was not made by this build/);
    assert.equal(await readFile(join(staging, 'precious.txt'), 'utf8'), 'keep');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the build fills in the service worker: an explicit file list, a content hash, nothing dropped in by hand', async () => {
  const dir = await sandbox();
  try {
    await mkdir(join(dir, 'site', 'assets', 'notes'), { recursive: true });
    await writeFile(join(dir, 'site', 'assets', 'notes', 'secret.txt'), 'invented canary, not a real secret\n');
    await writeFile(join(dir, 'site', 'assets', '.hidden'), 'dot file\n');
    // A new top-level file with no _headers rule fails the build, so every served path keeps a policy.
    await writeFile(join(dir, 'site', 'extra.txt'), 'no rule for me\n');
    await assert.rejects(build({ root: dir }), (e) => e instanceof BuildError && /\/extra\.txt gets no Content-Security-Policy/.test(e.message));
    await rm(join(dir, 'site', 'extra.txt'));
    const { out, files } = await build({ root: dir });
    assert.ok(files.includes('assets/notes/secret.txt'), 'the stray file is copied (the site folder is copied as it is)');
    const sw = await readFile(join(out, 'sw.js'), 'utf8');
    const list = JSON.parse(/** @type {RegExpMatchArray} */ (sw.match(/^const FILES = (\[.*\]);$/m))[1]);
    const version = /** @type {RegExpMatchArray} */ (sw.match(/^const VERSION = '([0-9a-f]{16})';$/m))[1];
    assert.ok(version);
    assert.deepEqual(list, offlineFiles(files));
    for (const want of ['./', 'app/', 'privacy/', '404.html', 'manifest.webmanifest', 'assets/site.css', 'assets/tokens.css', 'assets/icon.svg', 'js/ui/main.js', 'js/ui/offline.js', 'js/engine/formats-data.js']) assert.ok(list.includes(want), want);
    for (const never of ['assets/notes/secret.txt', '_headers', 'robots.txt', 'sw.js', 'assets/.hidden', 'index.html', 'app/index.html']) assert.equal(list.includes(never), false, never);
    for (const f of list) assert.equal(isOutsideUrl(f), false, f);
    // A changed file gives a new version, so the old cache is replaced.
    await writeFile(join(dir, 'site', 'assets', 'site.css'), `${await readFile(join(dir, 'site', 'assets', 'site.css'), 'utf8')}\n`);
    await build({ root: dir });
    const again = await readFile(join(out, 'sw.js'), 'utf8');
    assert.notEqual(/** @type {RegExpMatchArray} */ (again.match(/^const VERSION = '([0-9a-f]{16})';$/m))[1], version);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the built service worker passes the network check under its own name, and other files may not copy it', async () => {
  const dir = await sandbox();
  try {
    await build({ root: dir });
    // The same fetch call in any other script fails the build.
    await writeFile(join(dir, 'site', 'assets', 'copy.js'), "self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request)));\n");
    await assert.rejects(build({ root: dir }), (e) => e instanceof BuildError && /assets\/copy\.js:1: fetch is a network API/.test(e.message));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the built site holds no third-party address except the rule-book and topic links a person clicks', async () => {
  const dir = await sandbox();
  try {
    const { out } = await build({ root: dir });
    const f = loadFormats();
    const allowed = new Set(['http://www.w3.org/2000/svg', 'https://aariv.xyz/prepdraw/', 'https://aariv.xyz/prepdraw/docs/og-preview.png']);
    for (const s of Object.values(f.sources)) for (const k of ['url', 'landing']) if (s[k]) allowed.add(s[k]);
    for (const s of f.topicSources) allowed.add(s.url);
    const found = new Map();
    for (const file of await allFiles(out)) {
      if (!/\.(html|js|css|svg|json|webmanifest|txt)$|_headers$/.test(file)) continue;
      const text = await readFile(file, 'utf8');
      for (const m of text.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'`)<>\\]+/g)) found.set(m[0], file.slice(out.length + 1).replaceAll(sep, '/'));
    }
    const strangers = [...found].filter(([u]) => !allowed.has(u)).map(([u, where]) => `${where}: ${u}`);
    assert.deepEqual(strangers, []);
    // The social preview meta is inert in a browser; executable and loading elements are checked separately.
    assert.deepEqual([...new Set([...found.values()])].sort(), ['assets/icon.svg', 'index.html', 'js/engine/formats-data.js']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

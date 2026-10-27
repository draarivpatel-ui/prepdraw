import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { checkCss, checkHtml, checkJs, checkJson, checkRepo, isOutsideUrl } from '../tools/check-no-network.js';
import { tokenize } from '../tools/lib/jslex.js';
import { REPO_ROOT } from './helpers/formats.js';

const js = (src, file = 'src/ui/x.js') => checkJs(src, file).map((f) => f.rule);

test('the repository source passes the check', async () => {
  const { findings, scanned } = await checkRepo();
  assert.deepEqual(findings, []);
  assert.ok(scanned >= 10);
});

test('the command line tool exits 0 and says OK', () => {
  const out = execFileSync(process.execPath, [join(REPO_ROOT, 'tools', 'check-no-network.js')], { encoding: 'utf8' });
  assert.match(out, /check-no-network: OK/);
});

test('every network API is caught when called by name', () => {
  for (const name of ['fetch', 'fetchLater', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport', 'importScripts']) {
    assert.ok(js(`${name}('/x');`).includes('network'), name);
  }
  assert.ok(js('navigator.sendBeacon("/log", data);').includes('network'));
  assert.ok(js('new XMLHttpRequest().open("GET", u);').includes('network'));
  assert.ok(js('cache.addAll(["./a.js"]);').includes('network'));
});

test('network APIs hidden in strings, joined strings and computed lookups are caught', () => {
  assert.ok(js("window['fetch']('/x');").includes('network'));
  assert.ok(js("globalThis['fe' + 'tch']('/x');").includes('network'));
  assert.ok(js('const n = "send" + "Beacon"; navigator[n](u);').includes('network'));
  assert.ok(js('self[key](u);').includes('network'));
  assert.ok(js('const name = `fetch`;').includes('network'));
});

test('a mention in a comment or a longer word is not a finding', () => {
  assert.deepEqual(js('// fetch is banned here\n/* XMLHttpRequest too */\nconst prefetchCount = 1; const fetched = 2;'), []);
  assert.deepEqual(js("const ok = location.hash; const p = url.protocol === 'https:';"), []);
});

test('outside URLs in code are caught, wherever they hide', () => {
  assert.ok(js("const u = 'https://example.org/track';").includes('url'));
  assert.ok(js('const u = "//cdn.example.org/x.js";').includes('url'));
  assert.ok(js('const u = `wss://example.org/${id}`;').includes('url'));
  assert.ok(js("const html = '<img src=\"http://example.org/p.gif\">';").includes('url'));
  assert.ok(js("const u = 'https\\u003a//example.org';").includes('url'), 'escaped colon');
});

test('loading from a computed address is caught', () => {
  assert.ok(js('import(name);').includes('load'));
  assert.ok(js("import('https://example.org/m.js');").includes('load'));
  assert.ok(js("import x from 'https://example.org/m.js';").includes('load'));
  assert.ok(js("import x from 'lodash';").includes('load'));
  assert.ok(js("export * from 'https://example.org/m.js';").includes('load'));
  assert.ok(js('new Worker(url);').includes('load'));
  assert.ok(js('navigator.serviceWorker.register(path);').includes('load'));
  assert.ok(js('img.src = base + data;').includes('load'));
  assert.ok(js("el.setAttribute('src', u);").includes('load'));
  assert.ok(js('el.setAttribute(attr, u);').includes('load'));
  assert.ok(js('location.href = u;').includes('load'));
  assert.ok(js('location = u;').includes('load'));
  assert.ok(js('location.assign(u);').includes('load'));
  assert.ok(js('window.open(u);').includes('load'));
  assert.ok(js("document.createElement('script');").includes('load'));
  assert.ok(js("document.createElement('iframe');").includes('load'));
  assert.ok(js('document.createElement(tag);').includes('load'));
  assert.ok(js('new Audio(u);').includes('load'));
});

test('what the app legitimately does is allowed', () => {
  assert.deepEqual(js("import { a } from './a.js';\nimport '../b.js';\nexport { c } from './c.js';\nconst m = await import('./lazy.js');"), []);
  assert.deepEqual(js('audio.src = URL.createObjectURL(blob);'), []);
  assert.deepEqual(js("a.href = source.url; a.rel = 'noopener noreferrer';"), []);
  assert.deepEqual(js("navigator.serviceWorker.register('./sw.js');"), []);
  assert.deepEqual(js("document.createElement('a'); document.createElement('audio');"), []);
  assert.deepEqual(js("const re = /https?:\\/\\//; location.hash = '#prep';"), []);
});

test('the service worker may use fetch and the Cache API for its own files, but never an outside URL', () => {
  assert.deepEqual(js("self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request))); cache.addAll(['./index.html']);", 'site/sw.js'), []);
  assert.ok(js("fetch('https://example.org/x');", 'site/sw.js').includes('url'));
  assert.ok(js("fetch('/x');", 'site/other.js').includes('network'));
});

test('inline code the policy would block is caught', () => {
  assert.ok(js('eval(code);').includes('inline'));
  assert.ok(js('new Function("return 1");').includes('inline'));
  assert.ok(js("document.write('<p>');").includes('inline'));
  assert.ok(js("el.setAttribute('onclick', 'go()');").includes('inline'));
  assert.ok(js("const s = 'javascript:alert(1)';").includes('inline'));
});

test('a file that cannot be read as JavaScript is reported, not passed', () => {
  assert.deepEqual(js('const s = "unterminated;'), ['parse']);
});

test('HTML: outside resources, inline code and loading elements are caught', () => {
  const rules = (html) => checkHtml(html, 'site/x.html').map((f) => f.rule);
  assert.ok(rules('<script src="https://cdn.example.org/a.js"></script>').includes('url'));
  assert.ok(rules('<link rel="stylesheet" href="//fonts.example.org/css">').includes('url'));
  assert.ok(rules('<img src="http://example.org/p.gif">').includes('url'));
  assert.ok(rules('<img srcset="a.png 1x, https://example.org/b.png 2x">').includes('url'));
  assert.ok(rules('<form action="https://example.org/post"></form>').includes('url'));
  assert.ok(rules('<video poster="https://example.org/p.jpg"></video>').includes('url'));
  assert.ok(rules('<a href="https://example.org/" ping="https://example.org/p">x</a>').includes('load'));
  assert.ok(rules('<script>alert(1)</script>').includes('inline'));
  assert.ok(rules('<style>p{}</style>').includes('inline'));
  assert.ok(rules('<p style="color:red">x</p>').includes('inline'));
  assert.ok(rules('<button onclick="go()">x</button>').includes('inline'));
  assert.ok(rules('<a href="javascript:go()">x</a>').includes('inline'));
  assert.ok(rules('<iframe src="x.html"></iframe>').includes('load'));
  assert.ok(rules('<base href="./">').includes('load'));
  assert.ok(rules('<meta http-equiv="refresh" content="0;url=https://example.org">').includes('load'));
  assert.ok(rules('<a href="http://example.org/" rel="noopener noreferrer">x</a>').includes('url'), 'links must be https');
  assert.ok(rules('<a href="https://example.org/">x</a>').includes('url'), 'links need rel');
});

test('HTML: a source link the user clicks, relative paths and comments are fine', () => {
  const html = '<!-- <script src="https://x.org/a.js"></script> -->\n<a href="https://www.uiltexas.org/" rel="noopener noreferrer">UIL</a>\n<script type="module" src="../js/ui/main.js"></script>\n<link rel="stylesheet" href="assets/site.css"><img src="data:image/png;base64,AAAA">';
  assert.deepEqual(checkHtml(html, 'site/x.html'), []);
});

test('CSS: outside url(), @import and image-set are caught, also behind escapes', () => {
  const rules = (css) => checkCss(css, 'site/x.css').length;
  assert.equal(rules('body { background: url(https://example.org/bg.png); }'), 1);
  assert.equal(rules('@import "https://fonts.example.org/x.css";'), 1);
  assert.equal(rules('a { background: url("h\\74tps://example.org/x.png"); }'), 1);
  assert.equal(rules('a { background-image: image-set("https://example.org/a.png" 1x); }'), 1);
  assert.equal(rules('@font-face { src: url(../fonts/face.woff2) format("woff2"); } /* url(https://x.org) */'), 0);
});

test('JSON: links are allowed only in url and landing fields, and only https', () => {
  assert.deepEqual(checkJson('{"sources":{"a":{"url":"https://example.org/rules"}}}', 'src/engine/formats.json'), []);
  assert.equal(checkJson('{"sources":{"a":{"url":"http://example.org/rules"}}}', 'src/engine/formats.json').length, 1);
  assert.equal(checkJson('{"note":"see https://example.org"}', 'src/engine/formats.json').length, 1);
  assert.equal(checkJson('{"icons":[{"src":"https://example.org/i.png"}]}', 'site/manifest.webmanifest').length, 1);
  assert.equal(checkJson('{"start_url":"./"}', 'site/manifest.webmanifest').length, 0);
});

test('isOutsideUrl tells addresses from look-alikes', () => {
  for (const u of ['https://x.org', 'http:x.org', ' //x.org/a', 'wss://x', 'FTP://x', '\\\\server\\share']) assert.equal(isOutsideUrl(u), true, u);
  for (const u of ['https:', './a.js', '/a.js', 'a//b', 'data:image/png;base64,AA', 'blob:abc', '#top']) assert.equal(isOutsideUrl(u), false, u);
});

test('the tokenizer separates strings, templates, regular expressions and comments', () => {
  const t = tokenize("const a = 'x//y'; // gone\nconst b = `t${1 + 2}u`; const r = /a\\/b/g; x = y / 2;");
  assert.deepEqual(t.filter((k) => k.type === 'string').map((k) => k.value), ['x//y']);
  assert.deepEqual(t.filter((k) => k.type === 'template').map((k) => k.value), ['t', 'u']);
  assert.deepEqual(t.filter((k) => k.type === 'regex').map((k) => k.value), ['/a\\/b/g']);
  assert.equal(t.some((k) => k.value === 'gone'), false);
});

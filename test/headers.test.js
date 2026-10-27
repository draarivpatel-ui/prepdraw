// The Content-Security-Policy is delivered twice: as a response header from site/_headers (hosts that read it, and
// tools/serve.js) and as a <meta> tag in every page (GitHub Pages ignores _headers). These tests check that the two
// agree on every directive a meta tag can carry, that the header carries the rest, and that the policy is the one
// APP-PLAN section 12 asks for.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { META_UNSUPPORTED, compareCsp, headerConflicts, headersFor, metaPolicyFor, parseCsp, parseHeaders } from '../tools/lib/headers.js';
import { htmlTags } from '../tools/check-no-network.js';
import { REPO_ROOT } from './helpers/formats.js';

const SITE = join(REPO_ROOT, 'site');

async function htmlFiles(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await htmlFiles(full)));
    else if (e.name.endsWith('.html')) out.push(full);
  }
  return out;
}

async function headerPolicy() {
  const rules = parseHeaders(await readFile(join(SITE, '_headers'), 'utf8'));
  return { rules, policy: /** @type {string} */ (headersFor(rules, '/').get('content-security-policy')) };
}

test('_headers sets the APP-PLAN policy on every path', async () => {
  const { policy } = await headerPolicy();
  const p = parseCsp(policy);
  const want = {
    'default-src': ["'none'"],
    'script-src': ["'self'"],
    'style-src': ["'self'"],
    'img-src': ["'self'", 'data:'],
    'font-src': ["'self'"],
    'worker-src': ["'self'"],
    'connect-src': ["'none'"],
    'form-action': ["'none'"],
    'base-uri': ["'none'"],
    'frame-ancestors': ["'none'"],
  };
  for (const [name, values] of Object.entries(want)) assert.deepEqual(p.get(name), [...values].sort(), name);
  // Two additions the plan's features need, each narrow: recordings play from blob: URLs, and the manifest.
  assert.deepEqual(p.get('media-src'), ["'self'", 'blob:']);
  assert.deepEqual(p.get('manifest-src'), ["'self'"]);
  assert.equal([...p.keys()].length, 12, 'no other directive');
  for (const values of p.values()) for (const v of values) assert.notEqual(v, "'unsafe-inline'");
});

test('no served path gets the same header from two rules (hosts would join them), and every one gets a policy', async () => {
  const { rules } = await headerPolicy();
  const paths = ['/', '/index.html', '/404.html', '/robots.txt', '/manifest.webmanifest', '/sw.js', '/app/', '/app/index.html', '/privacy/', '/privacy/index.html', '/assets/site.css', '/assets/fonts/barlow-500-latin.woff2', '/js/ui/main.js', '/js/engine/formats-data.js'];
  for (const path of paths) {
    assert.deepEqual(headerConflicts(rules, path), [], path);
    const h = headersFor(rules, path);
    assert.ok(h.get('content-security-policy'), `${path} has a policy`);
    assert.equal(h.get('x-content-type-options'), 'nosniff', path);
    assert.match(h.get('permissions-policy') || '', /microphone=\(self\)/, path);
  }
  assert.deepEqual(headerConflicts(parseHeaders('/*\n  A: 1\n/x\n  A: 2\n'), '/x'), ['A']);
});

test('the service worker alone gets connect-src \'self\', and nothing else beyond default-src \'none\'', async () => {
  const { rules, policy } = await headerPolicy();
  const sw = parseCsp(/** @type {string} */ (headersFor(rules, '/sw.js').get('content-security-policy')));
  assert.deepEqual([...sw.entries()], [['default-src', ["'none'"]], ['connect-src', ["'self'"]]]);
  for (const path of ['/', '/app/', '/privacy/', '/404.html', '/assets/site.css', '/js/ui/main.js', '/manifest.webmanifest']) {
    assert.equal(headersFor(rules, path).get('content-security-policy'), policy, path);
  }
});

test('every page carries one policy meta tag that agrees with _headers', async () => {
  const { policy } = await headerPolicy();
  const files = await htmlFiles(SITE);
  assert.ok(files.length >= 4);
  for (const f of files) {
    const { tags } = htmlTags(await readFile(f, 'utf8'));
    const metas = tags.filter((t) => t.name === 'meta' && (t.attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy');
    assert.equal(metas.length, 1, relative(REPO_ROOT, f));
    assert.deepEqual(compareCsp(metas[0].attrs.content, policy), [], relative(REPO_ROOT, f));
    const firstLoad = tags.find((t) => ['link', 'script'].includes(t.name));
    assert.ok(!firstLoad || firstLoad.index > metas[0].index, `${relative(REPO_ROOT, f)}: the meta tag comes before anything that loads`);
  }
});

test('the meta form leaves out exactly what a meta tag cannot carry, and the header keeps it', async () => {
  assert.deepEqual([...META_UNSUPPORTED].sort(), ['frame-ancestors', 'report-uri', 'sandbox']);
  const { policy } = await headerPolicy();
  const meta = parseCsp(metaPolicyFor(policy));
  assert.equal(meta.has('frame-ancestors'), false);
  assert.equal(parseCsp(policy).has('frame-ancestors'), true);
});

test('compareCsp reports every kind of disagreement', () => {
  const header = "default-src 'none'; connect-src 'none'; frame-ancestors 'none'";
  assert.deepEqual(compareCsp("default-src 'none'; connect-src 'none'", header), []);
  assert.match(compareCsp("default-src 'none'", header).join(), /missing connect-src/);
  assert.match(compareCsp("default-src 'none'; connect-src 'self'", header).join(), /connect-src differs/);
  assert.match(compareCsp("default-src 'none'; connect-src 'none'; frame-ancestors 'none'", header).join(), /cannot carry/);
  assert.match(compareCsp("default-src 'none'; connect-src 'none'; img-src 'self'", header).join(), /img-src, the header does not/);
  assert.throws(() => parseCsp("img-src 'self'; img-src data:"), /twice/);
});

test('the headers parser reads paths, splats and comments', () => {
  const rules = parseHeaders('# comment\n/*\n  A: 1\n/app/*\n  B: 2\n/:name/x\n  C: 3\n');
  assert.deepEqual(Object.fromEntries(headersFor(rules, '/app/index.html')), { a: '1', b: '2' });
  assert.deepEqual(Object.fromEntries(headersFor(rules, '/foo/x')), { a: '1', c: '3' });
  assert.throws(() => parseHeaders('  A: 1\n'), /before any path/);
});

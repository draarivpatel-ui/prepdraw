import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from '../tools/build.js';
import { DEFAULT_PORT, resolveSafe, startServer } from '../tools/serve.js';
import { parseCsp } from '../tools/lib/headers.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

let dir;
let srv;
let hasSymlink = false;

/** A raw GET (no URL normalising, so "/../" reaches the server as typed). */
function get(path, method = 'GET') {
  const u = new URL(srv.url);
  return new Promise((ok, fail) => {
    const req = request({ host: u.hostname, port: u.port, path, method }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', fail);
    req.end();
  });
}

before(async () => {
  dir = await scratchDir('serve-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  await writeFile(join(dir, 'secret.txt'), 'outside the site');
  try {
    await symlink(join(dir, 'secret.txt'), join(out, 'link-out.txt'));
    hasSymlink = true;
  } catch (e) {
    if (e.code !== 'EPERM') throw e;
  }
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  await rm(dir, { recursive: true, force: true });
});

test('the default port is 8790 and the server listens on 127.0.0.1 only', () => {
  assert.equal(DEFAULT_PORT, 8790);
  assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
});

test('pages are served with the policy from _headers', async () => {
  const r = await get('/app/');
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
  const csp = parseCsp(r.headers['content-security-policy']);
  assert.deepEqual(csp.get('connect-src'), ["'none'"]);
  assert.deepEqual(csp.get('default-src'), ["'none'"]);
  assert.deepEqual(csp.get('frame-ancestors'), ["'none'"]);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['referrer-policy'], 'no-referrer');
});

test('modules get a JavaScript type and the same policy', async () => {
  const r = await get('/js/engine/clock.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'text/javascript; charset=utf-8');
  assert.ok(r.headers['content-security-policy']);
});

test('a folder without its slash is redirected; a missing page gets the 404 page with headers', async () => {
  const r = await get('/app');
  assert.equal(r.status, 301);
  assert.equal(r.headers.location, '/app/');
  const m = await get('/nope.html');
  assert.equal(m.status, 404);
  assert.match(m.body, /That page is not here/);
  assert.ok(m.headers['content-security-policy']);
});

test('nothing outside the site is ever served', async () => {
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/js/..%2f..%2fsecret.txt', '/_headers', '/.prepdraw-build', '/%00', '/%E0%A4%A']) {
    const r = await get(p);
    assert.ok(r.status === 404 || r.status === 400, `${p} gave ${r.status}`);
    assert.equal(r.body.includes('outside the site'), false, p);
  }
});

test('symlinks pointing outside the site are never served', async (t) => {
  if (!hasSymlink) return t.skip('symlinks require Developer Mode or elevated privileges on Windows');
  const r = await get('/link-out.txt');
  assert.ok(r.status === 404 || r.status === 400, `/link-out.txt gave ${r.status}`);
  assert.equal(r.body.includes('outside the site'), false, '/link-out.txt');
});

test('only GET and HEAD are allowed', async () => {
  assert.equal((await get('/', 'POST')).status, 405);
  const head = await get('/', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('resolveSafe refuses traversal, dot-files and bad encodings', () => {
  const root = resolve('/srv/site');
  assert.equal(resolveSafe(root, '/a/b.js'), join(root, 'a', 'b.js'));
  assert.equal(resolveSafe(root, '/../x'), null);
  assert.equal(resolveSafe(root, '/a/%2e%2e/%2e%2e/x'), null);
  assert.equal(resolveSafe(root, '/.git/config'), null);
  assert.equal(resolveSafe(root, '/a\\..\\x'), null);
  assert.equal(resolveSafe(root, '/%zz'), null);
  assert.equal(resolveSafe(root, '/'), root);
});

test('the server refuses to start on a folder with no _headers', async () => {
  const empty = join(dir, 'empty');
  await mkdir(empty);
  await assert.rejects(startServer({ root: empty, port: 0 }), /No _headers file/);
});

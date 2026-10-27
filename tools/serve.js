#!/usr/bin/env node
// A small local static server for the built site (dist/), for previews and the headless-browser checks.
// Zero dependencies (node:http). It listens on 127.0.0.1 only, serves GET and HEAD only, never serves a file
// outside its folder (no "..", no symbolic link out, no dot-files), and sends every response with the headers that
// site/_headers gives its path, so the page runs under the real Content-Security-Policy.
//
// Usage: node tools/serve.js [--port 8790] [--root dist] [--headers <file>]
//   Build first: node tools/build.js

import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headersFor, parseHeaders } from './lib/headers.js';
import { SITE_BASE } from './lib/site.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');
export const DEFAULT_PORT = 8790;

/** @type {Record<string, string>} */
export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.xml': 'application/xml; charset=utf-8',
};

/**
 * Maps a request path to a file inside root, or null when the path must not be served.
 * @param {string} root  absolute, real path
 * @param {string} urlPath  the path part of the request URL, still percent-encoded
 */
export function resolveSafe(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/');
  if (segments.some((s) => s === '..' || (s.startsWith('.') && s !== ''))) return null;
  const full = resolve(root, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`);
  if (full !== root && !full.startsWith(root + sep)) return null;
  return full;
}

/**
 * @param {{root: string, headersText?: string | null, onRequest?: (method: string, path: string) => void}} options
 *   onRequest is called for every request that reaches the server (the browser tests count them)
 */
export async function createSiteServer({ root, headersText = null, onRequest = () => {} }) {
  const realRoot = await realpath(root);
  let rulesText = headersText;
  if (rulesText === null) {
    try {
      rulesText = await readFile(join(realRoot, '_headers'), 'utf8');
    } catch {
      throw new Error(`No _headers file in ${root}. Run node tools/build.js first.`);
    }
  }
  const rules = parseHeaders(rulesText);

  /** Finds the file for a path: the file itself, or index.html inside a folder. */
  async function locate(urlPath) {
    const full = resolveSafe(realRoot, urlPath);
    if (!full) return null;
    let target = full;
    try {
      let info = await stat(target);
      if (info.isDirectory()) {
        if (!urlPath.endsWith('/')) return { redirect: `${urlPath}/` };
        target = join(target, 'index.html');
        info = await stat(target);
      }
      if (!info.isFile()) return null;
      const real = await realpath(target);
      if (real !== realRoot && !real.startsWith(realRoot + sep)) return null;
      if (real.endsWith(`${sep}_headers`)) return null;
      return { file: real };
    } catch {
      return null;
    }
  }

  const server = createServer(async (req, res) => {
    onRequest(String(req.method), String(req.url));
    const send = (status, headers, body) => {
      res.writeHead(status, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    let pathname;
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      send(400, { 'content-type': 'text/plain; charset=utf-8' }, 'Bad request\n');
      return;
    }
    // The same files are served at / and under the publishing base (SITE_BASE), so links in 404.html work here too.
    let prefix = '';
    if (pathname === SITE_BASE.slice(0, -1)) {
      send(301, { ...Object.fromEntries(headersFor(rules, '/')), location: SITE_BASE }, '');
      return;
    }
    if (pathname.startsWith(SITE_BASE)) {
      prefix = SITE_BASE.slice(0, -1);
      pathname = pathname.slice(prefix.length);
    }
    const base = Object.fromEntries(headersFor(rules, pathname));
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(405, { ...base, allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' }, 'Method not allowed\n');
      return;
    }
    const found = await locate(pathname);
    if (found && 'redirect' in found) {
      send(301, { ...base, location: `${prefix}${found.redirect}` }, '');
      return;
    }
    if (!found) {
      let body = 'Not found\n';
      let type = 'text/plain; charset=utf-8';
      try {
        body = await readFile(join(realRoot, '404.html'), 'utf8');
        type = MIME['.html'];
      } catch {
        // no 404 page in this folder
      }
      send(404, { ...Object.fromEntries(headersFor(rules, '/404.html')), 'content-type': type }, body);
      return;
    }
    try {
      const body = await readFile(found.file);
      const type = MIME[extname(found.file).toLowerCase()] || 'application/octet-stream';
      send(200, { ...base, 'content-type': type, 'content-length': String(body.length) }, body);
    } catch {
      send(500, { 'content-type': 'text/plain; charset=utf-8' }, 'Could not read the file\n');
    }
  });
  return server;
}

/**
 * Starts a server and resolves with its address once it is listening.
 * @param {{root?: string, port?: number, host?: string, headersText?: string | null, onRequest?: (method: string, path: string) => void}} [options]
 */
export async function startServer({ root = join(REPO_ROOT, 'dist'), port = DEFAULT_PORT, host = '127.0.0.1', headersText = null, onRequest } = {}) {
  const server = await createSiteServer({ root, headersText, onRequest });
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, host, () => ok(undefined));
  });
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
  return { server, url: `http://${host}:${addr.port}/`, close: () => new Promise((ok) => server.close(() => ok(undefined))) };
}

function argValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const port = Number(argValue(args, '--port') ?? DEFAULT_PORT);
  const root = resolve(argValue(args, '--root') ?? join(REPO_ROOT, 'dist'));
  const headersPath = argValue(args, '--headers');
  const headersText = headersPath ? await readFile(headersPath, 'utf8') : null;
  try {
    const { url } = await startServer({ root, port, headersText });
    console.log(`Prepdraw preview: ${url}  (Ctrl+C to stop)`);
  } catch (e) {
    console.error(`Could not start the preview: ${/** @type {Error} */ (e).message}`);
    process.exit(1);
  }
}

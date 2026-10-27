#!/usr/bin/env node
// Builds the static site into dist/. Zero dependencies, no bundler:
//   site/        copied as it is (pages, styles, fonts, icons, _headers)
//   src/         copied to dist/js/ with its folders kept (src/ui/main.js becomes dist/js/ui/main.js)
//   src/engine/formats.json  checked against its schema and written as the module dist/js/engine/formats-data.js,
//                because the Content-Security-Policy (connect-src 'none') blocks fetch() and JSON modules alike
//
// It refuses to produce a build that would break the policy or reach another origin. It fails when:
//   - formats.json is not valid (src/engine/formats.js, validateFormats)
//   - _headers is missing, or its rule for every path does not set a policy that starts from default-src 'none'
//   - an HTML page lacks the <meta http-equiv="Content-Security-Policy"> tag as the first element of <head>, or the
//     tag does not match _headers on every directive a meta tag can carry (tools/lib/headers.js)
//   - any source check of tools/check-no-network.js finds something in the built files
//   - a local script, stylesheet, image, link or module import points at a file the build does not contain
//   - any built file contains a home-folder path (/Users/, /home/, C:\Users) or a file: URL
//
// The build is made in a staging folder and moved into place only when every check passes, so a failed build never
// leaves a half-made dist/ behind.
//
// Usage: node tools/build.js [--out <dir>]

import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertFormats } from '../src/engine/formats.js';
import { createHash } from 'node:crypto';
import { SERVICE_WORKER, checkCss, checkHtml, checkJs, checkJson, htmlTags, isOutsideUrl } from './check-no-network.js';
import { compareCsp, headerConflicts, headersFor, parseCsp, parseHeaders } from './lib/headers.js';
import { tokenize } from './lib/jslex.js';
import { SITE_BASE } from './lib/site.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');
const MARKER = '.prepdraw-build';
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.webmanifest', '.txt', '.xml', '']);
/** Home-folder paths and file URLs that must never ship. */
export const PRIVATE_PATH = /\/Users\/|\/home\/[a-z]|[A-Za-z]:\\Users\\|file:\/\//;

/**
 * The files the service worker keeps for offline use, as addresses relative to the site root: the pages (a folder's
 * index.html as the folder), the manifest, the styles, fonts and icons under assets/ and the scripts under js/. An
 * explicit allowlist by name and type, so a file someone drops into the build folder (a note, a secret) is never
 * cached or fetched by the worker.
 * @param {string[]} files built files, relative to the build root
 */
export function offlineFiles(files) {
  const pages = { 'index.html': './', 'app/index.html': 'app/', 'privacy/index.html': 'privacy/', '404.html': '404.html', 'manifest.webmanifest': 'manifest.webmanifest' };
  const out = [];
  for (const f of [...files].sort()) {
    if (Object.hasOwn(pages, f)) out.push(pages[f]);
    else if (/^(assets\/[\w/-]+\.(css|woff2|svg)|js\/[\w/-]+\.js)$/.test(f)) out.push(f);
  }
  return out;
}

/** The paths a host serves a built file at: the file itself, and a folder's index.html at the folder too. */
export function servedPaths(file) {
  const paths = [`/${file}`];
  if (file === 'index.html') paths.push('/');
  else if (file.endsWith('/index.html')) paths.push(`/${file.slice(0, -'index.html'.length)}`);
  return paths;
}

export class BuildError extends Error {
  /** @param {string[]} problems */
  constructor(problems) {
    super(`Build failed:\n  - ${problems.join('\n  - ')}`);
    this.name = 'BuildError';
    this.problems = problems;
  }
}

/** @param {string} dir @returns {Promise<string[]>} files, relative to dir, with forward slashes */
async function listFiles(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.well-known') continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(full, base)));
    else if (e.isFile()) out.push(relative(base, full).split(sep).join('/'));
  }
  return out;
}

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a local reference from a built file to a built file path, or null for something that is not a file
 * reference (outside URL, fragment, data:, blob:, mailto:).
 * @param {string} fromFile  relative to the build root
 * @param {string} ref
 */
function localTarget(fromFile, ref) {
  const r = ref.trim();
  if (r === '' || r.startsWith('#') || isOutsideUrl(r) || /^(data|blob|mailto|tel|about):/i.test(r)) return null;
  const clean = r.split('#')[0].split('?')[0];
  if (clean === '') return null;
  if (clean.startsWith('/') && !clean.startsWith(SITE_BASE)) return { outside: true, path: clean, absolute: true };
  const joined = clean.startsWith(SITE_BASE) ? clean.slice(SITE_BASE.length) : posix.join(posix.dirname(fromFile), clean);
  const normal = posix.normalize(joined);
  if (normal.startsWith('../')) return { outside: true, path: normal };
  return { outside: false, path: normal.endsWith('/') || normal === '.' ? posix.join(normal, 'index.html') : normal };
}

/**
 * @param {{root?: string, outDir?: string}} [options]
 */
export async function build({ root = REPO_ROOT, outDir } = {}) {
  const siteDir = join(root, 'site');
  const srcDir = join(root, 'src');
  const out = resolve(outDir ?? join(root, 'dist'));
  const staging = `${out}.staging`;
  /** @type {string[]} */
  const problems = [];

  // formats.json first: a bad rules file must never ship.
  const formatsText = await readFile(join(srcDir, 'engine', 'formats.json'), 'utf8');
  let formats;
  try {
    formats = assertFormats(JSON.parse(formatsText));
  } catch (e) {
    throw new BuildError([`src/engine/formats.json: ${/** @type {Error} */ (e).message}`]);
  }

  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  await writeFile(join(staging, MARKER), 'Made by tools/build.js. This folder is deleted and rebuilt on every build.\n');

  for (const f of await listFiles(siteDir)) {
    await mkdir(dirname(join(staging, f)), { recursive: true });
    await copyFile(join(siteDir, f), join(staging, f));
  }
  for (const f of await listFiles(srcDir)) {
    if (extname(f) === '.json') continue;
    await mkdir(dirname(join(staging, 'js', f)), { recursive: true });
    await copyFile(join(srcDir, f), join(staging, 'js', f));
  }
  await writeFile(
    join(staging, 'js', 'engine', 'formats-data.js'),
    `// Made by tools/build.js from src/engine/formats.json. Edit that file, not this one.\nexport default ${JSON.stringify(formats, null, 2)};\n`,
  );

  // The service worker's file list and version, written into the built sw.js.
  const shipped = (await listFiles(staging)).filter((f) => f !== MARKER);
  if (shipped.includes('sw.js')) {
    const list = offlineFiles(shipped);
    const hash = createHash('sha256');
    for (const f of shipped.filter((x) => x !== 'sw.js').sort()) hash.update(`${f}\n`).update(await readFile(join(staging, f)));
    const version = hash.digest('hex').slice(0, 16);
    const swPath = join(staging, 'sw.js');
    let sw = await readFile(swPath, 'utf8');
    const marks = [
      ["const VERSION = 'dev';", `const VERSION = '${version}';`],
      ['const FILES = [];', `const FILES = ${JSON.stringify(list)};`],
    ];
    for (const [mark, line] of marks) {
      if (sw.split(mark).length !== 2) problems.push(`sw.js: needs the line ${mark} exactly once, for the build to fill in`);
      else sw = sw.replace(mark, line);
    }
    await writeFile(swPath, sw);
  }

  // _headers and the policy: one Content-Security-Policy for every served path, the page policy everywhere except
  // the service worker, which gets the worker policy (connect-src 'self', so it can keep the site's files).
  /** @type {Map<string, string>} */
  const policyFor = new Map();
  if (!(await exists(join(staging, '_headers')))) problems.push('site/_headers is missing: without it the host sends no Content-Security-Policy');
  else {
    const rules = parseHeaders(await readFile(join(staging, '_headers'), 'utf8'));
    const pagePolicy = headersFor(rules, '/').get('content-security-policy') ?? null;
    if (!pagePolicy) problems.push('_headers sets no Content-Security-Policy for "/"');
    for (const f of shipped) {
      if (f === '_headers') continue;
      for (const path of servedPaths(f)) {
        const conflicts = headerConflicts(rules, path);
        if (conflicts.length) problems.push(`_headers: ${path} gets ${conflicts.join(', ')} from more than one rule`);
        const policy = headersFor(rules, path).get('content-security-policy');
        if (!policy) {
          problems.push(`_headers: ${path} gets no Content-Security-Policy; add a rule for it`);
          continue;
        }
        policyFor.set(path, policy);
        const p = parseCsp(policy);
        if ((p.get('default-src') || []).join(' ') !== "'none'") problems.push(`_headers: the policy for ${path} must start from default-src 'none'`);
        if (f === 'sw.js') {
          const worker = [...p.entries()].map(([k, v]) => `${k} ${v.join(' ')}`).sort().join('; ');
          if (worker !== "connect-src 'self'; default-src 'none'") problems.push(`_headers: the service worker's policy must be exactly default-src 'none'; connect-src 'self', not ${policy}`);
        } else {
          if ((p.get('connect-src') || []).join(' ') !== "'none'") problems.push(`_headers: connect-src must be 'none' for ${path}`);
          if (pagePolicy && policy !== pagePolicy) problems.push(`_headers: ${path} gets a different policy from the pages`);
        }
      }
    }
  }

  const files = await listFiles(staging);
  for (const f of files) {
    const ext = extname(f).toLowerCase();
    if (!TEXT_EXT.has(ext) && f !== '_headers') continue;
    const text = await readFile(join(staging, f), 'utf8');
    if (PRIVATE_PATH.test(text)) problems.push(`${f}: contains a home-folder path or file: URL`);

    if (ext === '.html') {
      for (const x of checkHtml(text, f)) problems.push(`${f}:${x.line}: ${x.message}`);
      const { tags } = htmlTags(text);
      const head = tags.find((t) => t.name === 'head');
      const headClose = text.search(/<\/head\s*>/i);
      const metas = tags.filter((t) => t.name === 'meta' && (t.attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy');
      if (metas.length !== 1) problems.push(`${f}: needs exactly one <meta http-equiv="Content-Security-Policy">, found ${metas.length}`);
      else {
        const meta = metas[0];
        const before = tags.filter((t) => t.index < meta.index && ['link', 'script', 'style', 'img', 'base'].includes(t.name));
        if (before.length > 0) problems.push(`${f}: the policy meta tag must come before every <link> and <script>`);
        if (!head || meta.index < head.index || headClose < 0 || meta.index > headClose) problems.push(`${f}: the policy meta tag must sit inside <head>`);
        const headerPolicy = policyFor.get(`/${f}`);
        if (headerPolicy) for (const d of compareCsp(meta.attrs.content || '', headerPolicy)) problems.push(`${f}: ${d}`);
      }
      for (const t of tags) {
        const refs = [];
        if (t.name === 'script' && t.attrs.src) refs.push(t.attrs.src);
        if (t.name === 'link' && t.attrs.href) refs.push(t.attrs.href);
        if ((t.name === 'img' || t.name === 'source' || t.name === 'audio') && t.attrs.src) refs.push(t.attrs.src);
        if (t.name === 'a' && t.attrs.href) refs.push(t.attrs.href);
        for (const ref of refs) {
          const target = localTarget(f, ref);
          if (!target) continue;
          if (ref.trim().startsWith('/') && f !== '404.html') problems.push(`${f}: ${ref} must be a relative path (only 404.html may use the site base ${SITE_BASE})`);
          else if (target.outside) problems.push(`${f}: ${ref} points outside the site${target.absolute ? ` (a root path must start with ${SITE_BASE})` : ''}`);
          else if (!files.includes(target.path)) problems.push(`${f}: ${ref} points at ${target.path}, which is not in the build`);
        }
      }
    } else if (ext === '.js' || ext === '.mjs') {
      // The built service worker is checked under its source name, the one file allowed fetch and the Cache API.
      if (f !== 'js/engine/formats-data.js') for (const x of checkJs(text, f === 'sw.js' ? SERVICE_WORKER : f)) problems.push(`${f}:${x.line}: ${x.message}`);
      try {
        const tokens = tokenize(text);
        for (let k = 0; k < tokens.length; k += 1) {
          const t = tokens[k];
          const isFrom = t.type === 'ident' && t.value === 'from' && tokens[k + 1] && tokens[k + 1].type === 'string';
          const isBare = t.type === 'ident' && t.value === 'import' && tokens[k + 1] && tokens[k + 1].type === 'string';
          if (!isFrom && !isBare) continue;
          const spec = tokens[k + 1].value;
          const target = localTarget(f, spec);
          if (!target || target.outside || !files.includes(target.path)) problems.push(`${f}: import "${spec}" does not resolve to a built file`);
        }
      } catch (e) {
        problems.push(`${f}: ${/** @type {Error} */ (e).message}`);
      }
    } else if (ext === '.css') {
      for (const x of checkCss(text, f)) problems.push(`${f}:${x.line}: ${x.message}`);
      for (const m of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)) {
        const ref = m[1] ?? m[2] ?? m[3] ?? '';
        const target = localTarget(f, ref);
        if (target && (target.outside || !files.includes(target.path))) problems.push(`${f}: url(${ref}) is not in the build`);
      }
    } else if (ext === '.svg') {
      for (const x of checkHtml(text, f)) problems.push(`${f}:${x.line}: ${x.message}`);
    } else if (ext === '.json' || ext === '.webmanifest') {
      for (const x of checkJson(text, f)) problems.push(`${f}:${x.line}: ${x.message}`);
    }
  }

  if (problems.length > 0) {
    await rm(staging, { recursive: true, force: true });
    throw new BuildError(problems);
  }

  if (await exists(out)) {
    if (!(await exists(join(out, MARKER)))) {
      await rm(staging, { recursive: true, force: true });
      throw new BuildError([`${out} exists and was not made by this build; move it away first`]);
    }
    await rm(out, { recursive: true, force: true });
  }
  await rename(staging, out);
  return { out, files: files.filter((f) => f !== MARKER) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--out');
  try {
    const { out, files } = await build({ outDir: i >= 0 ? resolve(args[i + 1]) : undefined });
    console.log(`build: OK, ${files.length} files in ${relative(process.cwd(), out) || '.'}`);
  } catch (e) {
    console.error(/** @type {Error} */ (e).message);
    process.exitCode = 1;
  }
}

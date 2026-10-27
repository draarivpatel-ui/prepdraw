#!/usr/bin/env node
// check-no-network: proves by reading the source that the app makes no network request. It scans site/ and src/
// (JavaScript, HTML, SVG, CSS, JSON and the web app manifest) and reports, with file and line:
//
//   network   a network API anywhere (fetch, fetchLater, XMLHttpRequest, WebSocket, WebSocketStream, EventSource,
//             sendBeacon, RTCPeerConnection and its prefixed names, WebTransport, importScripts, Cache add/addAll),
//             whether called by name, written as a string or a joined string ('fe' + 'tch'), or looked up with a
//             computed key on a global object (window[name]). The one exception is the service worker, site/sw.js,
//             which may use fetch and the Cache API for its own files (milestone M2), but never an outside URL.
//   url       an outside URL (http:, https:, ws:, wss:, ftp: or //host) in JavaScript, in an HTML or SVG resource
//             attribute (src, srcset, href on anything but a link the user clicks, action, formaction, poster, data,
//             background, ping, manifest, xlink:href), in CSS (url(), image-set(), @import, after decoding CSS
//             escapes), or in a JSON file outside a "url" or "landing" field. An <a href="https://..."> is allowed
//             when it carries rel="noopener noreferrer": the user's own click is a navigation, not a request the
//             page makes.
//   load      code that could load from a computed address: dynamic import() or a static import of anything but a
//             relative path; new Worker or SharedWorker or serviceWorker.register of anything but a relative path;
//             a computed value put in a src, srcset, poster, action or formAction property or attribute (except
//             URL.createObjectURL(...) for a recording); navigation by script (location, window.open);
//             document.createElement of script, iframe, frame, link, object, embed, base, meta, form or portal;
//             <iframe>, <object>, <embed>, <frame>, <portal>, <base> or <meta http-equiv="refresh"> in HTML.
//   inline    what the Content-Security-Policy blocks anyway, so it would break the page: inline <script>, <style>
//             elements, style="" and on...="" attributes, javascript: URLs, eval, new Function, document.write.
//
// Usage: node tools/check-no-network.js [--root <repo>]
// Exit code 0 when clean, 1 with a list of findings.

import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lineOf, tokenize } from './lib/jslex.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');
export const SCAN_DIRS = ['site', 'src'];
/** The service worker: the only file allowed to call fetch and the Cache API (for its own files). */
export const SERVICE_WORKER = 'site/sw.js';

export const NETWORK_NAMES = Object.freeze([
  'fetch',
  'fetchLater',
  'XMLHttpRequest',
  'WebSocket',
  'WebSocketStream',
  'EventSource',
  'sendBeacon',
  'RTCPeerConnection',
  'webkitRTCPeerConnection',
  'mozRTCPeerConnection',
  'RTCDataChannel',
  'WebTransport',
  'importScripts',
  'addAll',
]);
const SW_ALLOWED = new Set(['fetch', 'addAll']);
const GLOBALS = new Set(['window', 'self', 'globalThis', 'navigator', 'document', 'top', 'parent', 'frames', 'opener']);
const RESOURCE_PROPS = new Set(['src', 'srcset', 'poster', 'action', 'formAction', 'codebase', 'background']);
const RESOURCE_ATTRS = new Set(['src', 'srcset', 'poster', 'action', 'formaction', 'data', 'background', 'ping', 'manifest', 'codebase', 'xlink:href', 'href']);
const BANNED_ELEMENTS = new Set(['script', 'iframe', 'frame', 'link', 'object', 'embed', 'base', 'meta', 'form', 'portal']);
const BANNED_TAGS = new Set(['iframe', 'object', 'embed', 'frame', 'portal', 'base', 'applet']);

/** True for an address that leaves the page's own origin. */
export function isOutsideUrl(value) {
  const v = String(value).trim().replace(/[\u0000-\u001F\u007F\s]/g, '');
  // A scheme name alone ('https:', as in url.protocol === 'https:') is not an address; 'https:host' is.
  return /^(?:https?|wss?|ftp):./i.test(v) || /^\/\/[^/]/.test(v) || /^\\\\/.test(v);
}

/** A string literal that names a relative module or file (./x, ../x), not a bare or absolute address. */
function isRelativePath(value) {
  return /^\.\.?\//.test(value) && !isOutsideUrl(value);
}

/**
 * @typedef {object} Finding
 * @property {string} file
 * @property {number} line
 * @property {'network' | 'url' | 'load' | 'inline' | 'parse'} rule
 * @property {string} message
 */

/**
 * @param {string} src
 * @param {string} file  repository-relative, with forward slashes
 * @returns {Finding[]}
 */
export function checkJs(src, file) {
  /** @type {Finding[]} */
  const out = [];
  let tokens;
  try {
    tokens = tokenize(src);
  } catch (e) {
    return [{ file, line: 1, rule: 'parse', message: `could not read this file as JavaScript: ${/** @type {Error} */ (e).message}` }];
  }
  const isSw = file === SERVICE_WORKER;
  const add = (tok, rule, message) => out.push({ file, line: lineOf(src, tok.start), rule, message });
  const at = (k) => tokens[k] || { type: 'punct', value: '', start: src.length };

  for (let k = 0; k < tokens.length; k += 1) {
    const t = tokens[k];
    const prev = at(k - 1);
    const next = at(k + 1);

    if (t.type === 'ident') {
      if (NETWORK_NAMES.includes(t.value) && !(isSw && SW_ALLOWED.has(t.value))) {
        add(t, 'network', `${t.value} is a network API`);
      }
      // window[name], navigator[x]: a computed lookup on a global could reach any API.
      if (GLOBALS.has(t.value) && prev.value !== '.' && next.value === '[') {
        const key = at(k + 2);
        const close = at(k + 3);
        if (!((key.type === 'string' || key.type === 'number') && close.value === ']')) add(t, 'network', `computed lookup ${t.value}[...] could reach a network API`);
      }
      if (t.value === 'import' && next.value === '(') {
        const arg = at(k + 2);
        if (!(arg.type === 'string' && isRelativePath(arg.value) && at(k + 3).value === ')')) add(t, 'load', 'dynamic import() of anything but a relative path');
      }
      if (t.value === 'import' && next.value !== '(' && next.value !== '.') {
        // static import: find its "from" string or a bare string (import './x.js')
        let j = k + 1;
        while (j < tokens.length && tokens[j].type !== 'string' && tokens[j].value !== ';') j += 1;
        const spec = at(j);
        if (spec.type === 'string' && !isRelativePath(spec.value)) add(spec, 'load', `import of "${spec.value}": only relative paths are allowed`);
      }
      if (t.value === 'export' && (next.value === '*' || next.value === '{')) {
        let j = k + 1;
        while (j < tokens.length && tokens[j].value !== 'from' && tokens[j].value !== ';' && tokens[j].value !== '}') j += 1;
        if (at(j).value === '}' && at(j + 1).value === 'from') j += 1;
        if (at(j).value === 'from') {
          const spec = at(j + 1);
          if (spec.type === 'string' && !isRelativePath(spec.value)) add(spec, 'load', `export from "${spec.value}": only relative paths are allowed`);
        }
      }
      if ((t.value === 'Worker' || t.value === 'SharedWorker') && prev.value === 'new') {
        const arg = at(k + 2);
        if (!(next.value === '(' && arg.type === 'string' && isRelativePath(arg.value))) add(t, 'load', `new ${t.value} needs a relative path written out`);
      }
      if (t.value === 'register' && prev.value === '.' && at(k - 2).value === 'serviceWorker') {
        const arg = at(k + 2);
        if (!(next.value === '(' && arg.type === 'string' && isRelativePath(arg.value))) add(t, 'load', 'serviceWorker.register needs a relative path written out');
      }
      if ((t.value === 'Audio' || t.value === 'Image') && prev.value === 'new' && next.value === '(' && at(k + 2).value !== ')') {
        const arg = at(k + 2);
        if (arg.type !== 'string' || isOutsideUrl(arg.value)) add(t, 'load', `new ${t.value}(...) with a computed or outside address`);
      }
      // el.src = <computed>
      if (RESOURCE_PROPS.has(t.value) && prev.value === '.' && next.value === '=') {
        const rhs = at(k + 2);
        const objectUrl = rhs.value === 'URL' && at(k + 3).value === '.' && at(k + 4).value === 'createObjectURL';
        if (!(rhs.type === 'string' && !isOutsideUrl(rhs.value)) && !objectUrl) add(t, 'load', `a computed value put in .${t.value}`);
      }
      if (t.value === 'setAttribute' && prev.value === '.' && next.value === '(') {
        const name = at(k + 2);
        const comma = at(k + 3);
        const value = at(k + 4);
        if (name.type !== 'string') add(t, 'load', 'setAttribute with a computed attribute name');
        else if (RESOURCE_ATTRS.has(name.value.toLowerCase()) && name.value.toLowerCase() !== 'href') {
          if (!(comma.value === ',' && value.type === 'string' && !isOutsideUrl(value.value))) add(t, 'load', `setAttribute('${name.value}', ...) with a computed value`);
        } else if (/^on/i.test(name.value)) add(t, 'inline', `setAttribute('${name.value}') adds an inline event handler`);
      }
      // navigation by script
      if (t.value === 'location' && (next.value === '=' || (next.value === '.' && ['href', 'assign', 'replace', 'pathname', 'search', 'hash', 'host', 'hostname', 'protocol'].includes(at(k + 2).value) && ['=', '('].includes(at(k + 3).value)))) {
        if (!(next.value === '.' && at(k + 2).value === 'hash')) add(t, 'load', 'navigation by script (location)');
      }
      if (t.value === 'open' && prev.value === '.' && GLOBALS.has(at(k - 2).value) && next.value === '(') add(t, 'load', 'window.open');
      if (t.value === 'createElement' && prev.value === '.' && next.value === '(') {
        const arg = at(k + 2);
        if (arg.type !== 'string') add(t, 'load', 'createElement with a computed tag name');
        else if (BANNED_ELEMENTS.has(arg.value.toLowerCase())) add(t, 'load', `createElement('${arg.value}') can load from another address`);
      }
      if (t.value === 'createElementNS' && prev.value === '.' && next.value === '(') {
        const tag = at(k + 4);
        if (tag.type !== 'string' || BANNED_ELEMENTS.has(tag.value.toLowerCase())) add(t, 'load', 'createElementNS of a loading element');
      }
      if (t.value === 'eval' && next.value === '(') add(t, 'inline', 'eval');
      if (t.value === 'Function' && prev.value === 'new') add(t, 'inline', 'new Function');
      if (t.value === 'write' || t.value === 'writeln') {
        if (prev.value === '.' && at(k - 2).value === 'document') add(t, 'inline', 'document.write');
      }
    }

    if (t.type === 'string' || t.type === 'template') {
      if (isOutsideUrl(t.value) || /(?:https?|wss?|ftp):\/\//i.test(t.value)) add(t, 'url', `outside URL in code: ${t.value.slice(0, 80)}`);
      // a network API named in a string, alone or joined with + ('fe' + 'tch')
      if (prev.type !== 'string' && !(prev.value === '+' && at(k - 2).type === 'string')) {
        let joined = t.value;
        let j = k;
        const parts = [t.value];
        while (at(j + 1).value === '+' && (at(j + 2).type === 'string' || at(j + 2).type === 'template')) {
          joined += at(j + 2).value;
          parts.push(at(j + 2).value);
          j += 2;
        }
        const names = NETWORK_NAMES.filter((name) => !(isSw && SW_ALLOWED.has(name)));
        if (names.includes(joined.trim())) add(t, 'network', `the string "${joined.trim()}" names a network API`);
      }
      if (/<\s*(script|iframe|object|embed|base|link)\b/i.test(t.value)) add(t, 'load', 'markup for a loading element inside a string');
      if (/\bon[a-z]+\s*=/i.test(t.value) && /</.test(t.value)) add(t, 'inline', 'markup with an inline event handler inside a string');
      if (/javascript:/i.test(t.value)) add(t, 'inline', 'javascript: URL inside a string');
    }
  }
  return out;
}

/** Splits HTML into tags with their attributes (comments removed). Enough for the site's own pages. */
export function htmlTags(src) {
  const clean = src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  const tags = [];
  const re = /<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
  let m;
  while ((m = re.exec(clean))) {
    /** @type {Record<string, string>} */
    const attrs = {};
    const are = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let a;
    while ((a = are.exec(m[2]))) {
      const name = a[1].toLowerCase();
      const value = a[3] ?? a[4] ?? a[5] ?? '';
      attrs[name] = value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
    }
    tags.push({ name: m[1].toLowerCase(), attrs, index: m.index, end: m.index + m[0].length });
  }
  return { tags, clean };
}

/**
 * @param {string} src
 * @param {string} file
 * @returns {Finding[]}
 */
export function checkHtml(src, file) {
  /** @type {Finding[]} */
  const out = [];
  const add = (index, rule, message) => out.push({ file, line: lineOf(src, index), rule, message });
  const { tags, clean } = htmlTags(src);
  for (const tag of tags) {
    const { name, attrs } = tag;
    if (name === 'script') {
      const close = clean.indexOf('</script', tag.end);
      const body = close === -1 ? '' : clean.slice(tag.end, close);
      if (!('src' in attrs)) add(tag.index, 'inline', 'inline <script> (every script needs src=)');
      else if (body.trim() !== '') add(tag.index, 'inline', '<script src> with code inside it');
    }
    if (name === 'style') add(tag.index, 'inline', '<style> element (use a stylesheet file)');
    if (BANNED_TAGS.has(name)) add(tag.index, 'load', `<${name}> element`);
    if (name === 'meta' && (attrs['http-equiv'] || '').toLowerCase() === 'refresh') add(tag.index, 'load', '<meta http-equiv="refresh">');
    for (const [attr, value] of Object.entries(attrs)) {
      if (attr === 'style') add(tag.index, 'inline', `style="" attribute on <${name}>`);
      if (/^on/.test(attr)) add(tag.index, 'inline', `${attr}="" event handler on <${name}>`);
      if (/^\s*javascript:/i.test(value)) add(tag.index, 'inline', `javascript: URL in ${attr}`);
      if (attr === 'ping') add(tag.index, 'load', `ping="" on <${name}>`);
      if (!RESOURCE_ATTRS.has(attr)) continue;
      const values = attr === 'srcset' ? value.split(',').map((s) => s.trim().split(/\s+/)[0]) : [value];
      for (const v of values) {
        if (!isOutsideUrl(v)) continue;
        if (attr === 'href' && (name === 'a' || name === 'area')) {
          const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
          if (!/^\s*https:/i.test(v)) add(tag.index, 'url', `<${name} href> to a non-https address: ${v}`);
          else if (!(rel.includes('noopener') && rel.includes('noreferrer'))) add(tag.index, 'url', `<${name} href="${v}"> needs rel="noopener noreferrer"`);
          continue;
        }
        add(tag.index, 'url', `outside URL in <${name} ${attr}>: ${v}`);
      }
    }
  }
  return out;
}

/** Decodes CSS escapes (\74 or \t) so url(h\74tps://...) cannot hide an address. */
function decodeCss(src) {
  return src.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch));
}

/**
 * @param {string} src
 * @param {string} file
 * @returns {Finding[]}
 */
export function checkCss(src, file) {
  /** @type {Finding[]} */
  const out = [];
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const decoded = decodeCss(noComments);
  const add = (index, message) => out.push({ file, line: lineOf(decoded, index), rule: 'url', message });
  const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)|@import\s+(?:"([^"]*)"|'([^']*)')|image-set\(([^)]*)\)/gi;
  let m;
  while ((m = re.exec(decoded))) {
    const value = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? '';
    if (m[6] !== undefined) {
      for (const s of m[6].match(/"[^"]*"|'[^']*'/g) || []) if (isOutsideUrl(s.slice(1, -1))) add(m.index, `outside URL in image-set(): ${s}`);
      continue;
    }
    if (isOutsideUrl(value)) add(m.index, `outside URL in CSS: ${value}`);
  }
  return out;
}

/**
 * JSON: an outside URL may sit only in a "url" or "landing" field, and must be https there (formats.json keeps the
 * rule sources as links for the user to open).
 * @param {string} src
 * @param {string} file
 * @returns {Finding[]}
 */
export function checkJson(src, file) {
  /** @type {Finding[]} */
  const out = [];
  let data;
  try {
    data = JSON.parse(src);
  } catch (e) {
    return [{ file, line: 1, rule: 'parse', message: `not valid JSON: ${/** @type {Error} */ (e).message}` }];
  }
  const manifest = file.endsWith('.webmanifest');
  const walk = (v, path, key) => {
    if (typeof v === 'string') {
      if (!(isOutsideUrl(v) || /(?:https?|wss?|ftp):\/\//i.test(v))) return;
      const linkField = !manifest && (key === 'url' || key === 'landing');
      if (!linkField) out.push({ file, line: lineOf(src, src.indexOf(JSON.stringify(v).slice(1, -1))), rule: 'url', message: `outside URL at ${path}` });
      else if (!/^https:\/\//.test(v)) out.push({ file, line: lineOf(src, src.indexOf(v)), rule: 'url', message: `link at ${path} must be https` });
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, k);
  };
  walk(data, '$', '');
  return out;
}

/** @param {string} dir @returns {Promise<string[]>} */
async function walkFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) files.push(...(await walkFiles(full)));
    else if (e.isFile()) files.push(full);
  }
  return files;
}

/**
 * Scans the source folders of a repository.
 * @param {{root?: string, dirs?: string[]}} [options]
 */
export async function checkRepo({ root = REPO_ROOT, dirs = SCAN_DIRS } = {}) {
  /** @type {Finding[]} */
  const findings = [];
  let scanned = 0;
  for (const d of dirs) {
    for (const full of await walkFiles(join(root, d))) {
      const rel = relative(root, full).split(sep).join('/');
      const ext = extname(full).toLowerCase();
      let text;
      if (['.js', '.mjs', '.html', '.htm', '.svg', '.css', '.json', '.webmanifest'].includes(ext)) text = await readFile(full, 'utf8');
      else continue;
      scanned += 1;
      if (ext === '.js' || ext === '.mjs') findings.push(...checkJs(text, rel));
      else if (ext === '.html' || ext === '.htm' || ext === '.svg') findings.push(...checkHtml(text, rel));
      else if (ext === '.css') findings.push(...checkCss(text, rel));
      else findings.push(...checkJson(text, rel));
    }
  }
  return { findings, scanned };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--root');
  const root = i >= 0 ? resolve(args[i + 1]) : REPO_ROOT;
  const { findings, scanned } = await checkRepo({ root });
  if (findings.length === 0) {
    console.log(`check-no-network: OK, ${scanned} files in ${SCAN_DIRS.join(' and ')} make no network request.`);
  } else {
    for (const f of findings) console.log(`${f.file}:${f.line}  [${f.rule}]  ${f.message}`);
    console.log(`check-no-network: FAILED, ${findings.length} finding(s) in ${scanned} files.`);
    process.exitCode = 1;
  }
}

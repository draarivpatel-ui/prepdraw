// Reading site/_headers and comparing Content-Security-Policy forms. Shared by tools/build.js, tools/serve.js and
// the tests. Zero dependencies.

/**
 * Directives a policy delivered in a <meta http-equiv="Content-Security-Policy"> element cannot carry. From the
 * W3C Content Security Policy Level 3 Working Draft of 16 September 2026, section 3.3 "The meta element"
 * (https://www.w3.org/TR/CSP3/, read 2026-10-27T04:04:11Z): "Neither are the report-uri, frame-ancestors, and
 * sandbox directives."
 */
export const META_UNSUPPORTED = Object.freeze(['frame-ancestors', 'report-uri', 'sandbox']);

/**
 * @typedef {object} HeaderRule
 * @property {string} pattern
 * @property {RegExp} re
 * @property {[string, string][]} headers
 */

/**
 * Parses a Netlify or Cloudflare style _headers file: a path line (no leading space), then indented "Name: value"
 * lines. "#" starts a comment line. "*" matches anything, ":name" one path segment.
 * @param {string} text
 * @returns {HeaderRule[]}
 */
export function parseHeaders(text) {
  /** @type {HeaderRule[]} */
  const rules = [];
  /** @type {HeaderRule | null} */
  let current = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      current = { pattern: trimmed, re: patternToRegExp(trimmed), headers: [] };
      rules.push(current);
      continue;
    }
    if (!current) throw new Error(`_headers: a header line comes before any path: ${trimmed}`);
    const colon = trimmed.indexOf(':');
    if (colon <= 0) throw new Error(`_headers: not a "Name: value" line: ${trimmed}`);
    current.headers.push([trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim()]);
  }
  return rules;
}

/** @param {string} pattern */
function patternToRegExp(pattern) {
  let re = '';
  for (const part of pattern.split(/(\*|:[A-Za-z_]+)/)) {
    if (part === '*') re += '.*';
    else if (part.startsWith(':') && part.length > 1) re += '[^/]+';
    else re += part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/**
 * The headers for one URL path, in rule order. A later rule's value for the same name is joined with ", ", which is
 * what the hosts do (and why each name must appear in one rule only).
 * @param {HeaderRule[]} rules
 * @param {string} path
 * @returns {Map<string, string>}
 */
export function headersFor(rules, path) {
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const rule of rules) {
    if (!rule.re.test(path)) continue;
    for (const [name, value] of rule.headers) {
      const key = name.toLowerCase();
      out.set(key, out.has(key) ? `${out.get(key)}, ${value}` : value);
    }
  }
  return out;
}

/**
 * Header names that one path gets from more than one rule (hosts would join their values with a comma).
 * @param {HeaderRule[]} rules
 * @param {string} path
 * @returns {string[]}
 */
export function headerConflicts(rules, path) {
  const seen = new Map();
  const twice = new Set();
  for (const rule of rules) {
    if (!rule.re.test(path)) continue;
    for (const [name] of rule.headers) {
      const key = name.toLowerCase();
      if (seen.has(key)) twice.add(name);
      seen.set(key, rule.pattern);
    }
  }
  return [...twice];
}

/**
 * Parses a policy into directive name and sorted source list.
 * @param {string} policy
 * @returns {Map<string, string[]>}
 */
export function parseCsp(policy) {
  /** @type {Map<string, string[]>} */
  const out = new Map();
  for (const part of String(policy).split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const name = tokens[0].toLowerCase();
    if (out.has(name)) throw new Error(`the policy names ${name} twice`);
    out.set(name, tokens.slice(1).sort());
  }
  return out;
}

/** The policy a meta tag should carry for a given header policy: the same minus what a meta tag cannot carry. */
export function metaPolicyFor(headerPolicy) {
  const parsed = parseCsp(headerPolicy);
  return [...parsed.entries()]
    .filter(([name]) => !META_UNSUPPORTED.includes(name))
    .map(([name, values]) => [name, ...values].join(' '))
    .join('; ');
}

/**
 * Compares a meta policy with the header policy. Returns a list of differences (empty when they agree): every
 * directive the meta form can express must be in both with the same sources, the meta form must not hold a
 * directive it cannot carry, and the header form must hold the rest.
 * @param {string} metaPolicy
 * @param {string} headerPolicy
 */
export function compareCsp(metaPolicy, headerPolicy) {
  const meta = parseCsp(metaPolicy);
  const header = parseCsp(headerPolicy);
  const problems = [];
  for (const name of META_UNSUPPORTED) if (meta.has(name)) problems.push(`the meta policy has ${name}, which a meta tag cannot carry`);
  for (const [name, values] of header) {
    if (META_UNSUPPORTED.includes(name)) continue;
    if (!meta.has(name)) problems.push(`the meta policy is missing ${name}`);
    else if (meta.get(name).join(' ') !== values.join(' ')) problems.push(`${name} differs: meta "${meta.get(name).join(' ')}", header "${values.join(' ')}"`);
  }
  for (const name of meta.keys()) if (!header.has(name)) problems.push(`the meta policy has ${name}, the header does not`);
  return problems;
}

// A small JavaScript tokenizer for the source checks. It knows enough of the language to tell code from comments,
// strings, template literals and regular expressions, which is what a regular-expression scan of raw text gets
// wrong (a "//" inside a URL string is not a comment; "fetch" inside a comment is not a call). It is written for
// this repository's own modules, not as a general parser.

/**
 * @typedef {object} Token
 * @property {'ident' | 'string' | 'template' | 'number' | 'regex' | 'punct'} type
 * @property {string} value   for strings and template parts, the cooked text (escapes decoded)
 * @property {number} start
 */

const PUNCT3 = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??='];
const PUNCT2 = ['=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '**'];
const REGEX_AFTER_WORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/** Decodes the escapes in a string literal body. */
function cook(raw) {
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[0-7]{1,3}|\r\n|[\s\S])/g, (_, e) => {
    if (e[0] === 'u' && e[1] === '{') return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
    if (e[0] === 'u') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]+$/.test(e)) return String.fromCharCode(parseInt(e, 8));
    if (e === '\n' || e === '\r\n' || e === '\r') return '';
    return { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v' }[e] ?? e;
  });
}

/**
 * @param {string} src
 * @returns {Token[]}
 */
export function tokenize(src) {
  /** @type {Token[]} */
  const tokens = [];
  /** Brace stack: 'b' for a normal brace, 't' for the brace that opened a ${ } inside a template. */
  const braces = [];
  let i = 0;
  const n = src.length;

  const lastSignificant = () => tokens[tokens.length - 1];
  const regexAllowed = () => {
    const t = lastSignificant();
    if (!t) return true;
    if (t.type === 'punct') return !(t.value === ')' || t.value === ']' || t.value === '}');
    if (t.type === 'ident') return REGEX_AFTER_WORDS.has(t.value);
    return false;
  };

  /** Reads a template literal from just after a backtick or a closing "}" of a substitution. */
  function readTemplate(startAt) {
    let j = startAt;
    let raw = '';
    while (j < n) {
      const c = src[j];
      if (c === '\\') {
        raw += src.slice(j, j + 2);
        j += 2;
        continue;
      }
      if (c === '`') {
        tokens.push({ type: 'template', value: cook(raw), start: startAt });
        return j + 1;
      }
      if (c === '$' && src[j + 1] === '{') {
        tokens.push({ type: 'template', value: cook(raw), start: startAt });
        braces.push('t');
        tokens.push({ type: 'punct', value: '${', start: j });
        return j + 2;
      }
      raw += c;
      j += 1;
    }
    throw new SyntaxError(`unterminated template literal at offset ${startAt}`);
  }

  while (i < n) {
    const c = src[i];
    // whitespace
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    // comments
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end === -1) throw new SyntaxError(`unterminated comment at offset ${i}`);
      i = end + 2;
      continue;
    }
    // a hashbang on the first line
    if (i === 0 && c === '#' && src[1] === '!') {
      const end = src.indexOf('\n');
      i = end === -1 ? n : end + 1;
      continue;
    }
    // strings
    if (c === '"' || c === "'") {
      let j = i + 1;
      let raw = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') {
          raw += src.slice(j, j + 2);
          j += 2;
          continue;
        }
        if (src[j] === '\n') throw new SyntaxError(`unterminated string at offset ${i}`);
        raw += src[j];
        j += 1;
      }
      if (j >= n) throw new SyntaxError(`unterminated string at offset ${i}`);
      tokens.push({ type: 'string', value: cook(raw), start: i });
      i = j + 1;
      continue;
    }
    if (c === '`') {
      i = readTemplate(i + 1);
      continue;
    }
    // regular expression literal
    if (c === '/' && regexAllowed()) {
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const d = src[j];
        if (d === '\\') {
          j += 2;
          continue;
        }
        if (d === '\n') throw new SyntaxError(`unterminated regular expression at offset ${i}`);
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) break;
        j += 1;
      }
      j += 1;
      while (j < n && /[a-z]/i.test(src[j])) j += 1;
      tokens.push({ type: 'regex', value: src.slice(i, j), start: i });
      i = j;
      continue;
    }
    // identifiers (including private names and unicode escapes are not needed here)
    if (/[A-Za-z_$\u00C0-\uFFFF]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w$\u00C0-\uFFFF]/.test(src[j])) j += 1;
      tokens.push({ type: 'ident', value: src.slice(i, j), start: i });
      i = j;
      continue;
    }
    if (c === '#' && /[A-Za-z_$]/.test(src[i + 1] || '')) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(src[j])) j += 1;
      tokens.push({ type: 'ident', value: src.slice(i, j), start: i });
      i = j;
      continue;
    }
    // numbers
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(src[j])) j += 1;
      tokens.push({ type: 'number', value: src.slice(i, j), start: i });
      i = j;
      continue;
    }
    // braces, with template substitution tracking
    if (c === '{') {
      braces.push('b');
      tokens.push({ type: 'punct', value: '{', start: i });
      i += 1;
      continue;
    }
    if (c === '}') {
      const top = braces.pop();
      if (top === 't') {
        tokens.push({ type: 'punct', value: '}', start: i });
        i = readTemplate(i + 1);
        continue;
      }
      tokens.push({ type: 'punct', value: '}', start: i });
      i += 1;
      continue;
    }
    const three = PUNCT3.find((p) => src.startsWith(p, i));
    if (three) {
      tokens.push({ type: 'punct', value: three, start: i });
      i += three.length;
      continue;
    }
    const two = PUNCT2.find((p) => src.startsWith(p, i));
    if (two) {
      tokens.push({ type: 'punct', value: two, start: i });
      i += 2;
      continue;
    }
    tokens.push({ type: 'punct', value: c, start: i });
    i += 1;
  }
  return tokens;
}

/** 1-based line number of an offset. */
export function lineOf(src, offset) {
  let line = 1;
  for (let k = 0; k < offset && k < src.length; k += 1) if (src.charCodeAt(k) === 10) line += 1;
  return line;
}

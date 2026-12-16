/**
 * A minimal DOM for the awkward-NAME rows (sdc-client-cleanups). Unlike `rulesPendingNotice.testkit.js`, the part a
 * fake has to get right here is SELECTOR PARSING: `querySelector(All)` tokenizes the selector as CSS does and throws
 * a `SyntaxError` on a malformed one, as the browser does for `.item-button[data-item=""Nostalgia""]`. A string's
 * backslash escapes are decoded, so `[data-item="a\b"]` looks for `a` + U+000B and silently matches nothing, as a
 * browser does. `innerHTML` parses each start tag's attributes by the HTML rules (a double-quoted value ends at the
 * first `"`), so markup built by interpolating a name breaks the same way it does in a page. `CSS.escape` follows the
 * CSSOM algorithm. Not a test file: imported by them.
 *
 * Supported selector grammar: compound selectors (`tag`, `.class`, `#id`, `[attr]`, `[attr="string"]`,
 * `[attr=ident]`), joined by descendant whitespace or `>`, and lists split by `,` outside strings and brackets.
 */

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

class FakeNode {
  constructor(doc) { this.ownerDocument = doc; this.parent = null; }
  get parentNode() { return this.parent; }
  get parentElement() { return this.parent instanceof FakeEl ? this.parent : null; }
}

class FakeText extends FakeNode {
  constructor(doc, text) { super(doc); this.data = String(text); }
  get textContent() { return this.data; }
}

export class FakeEl extends FakeNode {
  constructor(doc, tag = 'div') {
    super(doc);
    this.tagName = tag.toUpperCase(); this.childNodes = []; this.attrs = new Map(); this.style = {};
    const el = this;
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' ? el.attrs.get(`data-${kebab(k)}`) : undefined),
      set: (_, k, v) => { el.attrs.set(`data-${kebab(k)}`, String(v)); return true; },
      has: (_, k) => el.attrs.has(`data-${kebab(k)}`),
    });
    this.classList = {
      contains: (c) => el.classes().includes(c),
      add: (...cs) => { el.className = [...new Set([...el.classes(), ...cs])].join(' '); },
      remove: (...cs) => { el.className = el.classes().filter((c) => !cs.includes(c)).join(' '); },
      toggle: (c, force) => {
        const on = force === undefined ? !el.classes().includes(c) : !!force;
        if (on) el.classList.add(c); else el.classList.remove(c);
        return on;
      },
    };
    this.scrolledIntoView = 0;
  }
  classes() { return (this.attrs.get('class') ?? '').split(/\s+/).filter(Boolean); }
  get className() { return this.attrs.get('class') ?? ''; }
  set className(v) { this.attrs.set('class', String(v)); }
  get id() { return this.attrs.get('id') ?? ''; }
  set id(v) { this.attrs.set('id', String(v)); }
  get title() { return this.attrs.get('title') ?? ''; }
  set title(v) { this.attrs.set('title', String(v)); }
  setAttribute(n, v) { this.attrs.set(n.toLowerCase(), String(v)); }
  getAttribute(n) { return this.attrs.get(n.toLowerCase()) ?? null; }
  hasAttribute(n) { return this.attrs.has(n.toLowerCase()); }
  get children() { return this.childNodes.filter((c) => c instanceof FakeEl); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.clear(); if (v !== '' && v != null) this.appendChild(new FakeText(this.ownerDocument, v)); }
  /** The HTML parse that matters for names: tags and their attributes, per the HTML attribute rules. */
  set innerHTML(html) {
    this.clear();
    const stack = [this];
    const re = /<\/\s*([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
    let m;
    while ((m = re.exec(String(html)))) {
      const top = stack[stack.length - 1];
      if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
      if (m[2]) {
        const e = new FakeEl(this.ownerDocument, m[2]);
        const attrRe = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
        let a;
        while ((a = attrRe.exec(m[3]))) {
          const name = a[1].toLowerCase();
          if (!e.attrs.has(name)) e.attrs.set(name, a[2] ?? a[3] ?? a[4] ?? '');
        }
        top.appendChild(e);
        if (!/^(br|img|input|hr)$/i.test(m[2])) stack.push(e);
        continue;
      }
      if (m[4].trim()) top.appendChild(new FakeText(this.ownerDocument, m[4].replace(/&quot;/g, '"').replace(/&amp;/g, '&')));
    }
  }
  clear() { this.childNodes.forEach((c) => { c.parent = null; }); this.childNodes = []; }
  appendChild(c) {
    if (c.parent) c.parent.childNodes.splice(c.parent.childNodes.indexOf(c), 1);
    c.parent = this; this.childNodes.push(c); return c;
  }
  remove() { if (this.parent) { this.parent.childNodes.splice(this.parent.childNodes.indexOf(this), 1); this.parent = null; } }
  descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
  closest(sel) {
    const list = parseSelectorList(sel);
    for (let e = this; e instanceof FakeEl; e = e.parent) if (list.some((s) => matchesComplex(e, s, null))) return e;
    return null;
  }
  matches(sel) { return parseSelectorList(sel).some((s) => matchesComplex(this, s, null)); }
  querySelectorAll(sel) {
    const list = parseSelectorList(sel);
    return this.descendants().filter((d) => list.some((s) => matchesComplex(d, s, this)));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  scrollIntoView() { this.scrolledIntoView++; }
}

export function fakeDocument() {
  const doc = {
    createElement: (tag) => new FakeEl(doc, tag),
    createTextNode: (text) => new FakeText(doc, text),
  };
  doc.body = new FakeEl(doc, 'body');
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  return doc;
}

/** An element of `tag` with `className` (and attributes), appended to `parent` when given. */
export function el(doc, parent, tag = 'div', className = '', attrs = {}) {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
}

// ---- CSS ---------------------------------------------------------------------------------------------------------

const syntax = (sel, why) => {
  const e = new SyntaxError(`Failed to execute 'querySelectorAll': '${sel}' is not a valid selector (${why}).`);
  e.name = 'SyntaxError';
  return e;
};

/** CSS Syntax §4.3.7 "consume an escaped code point", from just after the backslash. */
function consumeEscape(s, i) {
  const hex = /^[0-9a-fA-F]{1,6}/.exec(s.slice(i));
  if (hex) {
    let j = i + hex[0].length;
    if (/\s/.test(s[j] ?? '')) j++;
    const cp = parseInt(hex[0], 16);
    return [cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(cp), j];
  }
  return [s[i] ?? '\uFFFD', i + 1];
}

function consumeIdent(s, i, sel) {
  let out = '';
  while (i < s.length) {
    const c = s[i];
    if (/[A-Za-z0-9_\-\u0080-\uFFFF]/.test(c)) { out += c; i++; } else if (c === '\\') {
      if (s[i + 1] === '\n' || i + 1 >= s.length) throw syntax(sel, 'bad escape');
      const [ch, j] = consumeEscape(s, i + 1); out += ch; i = j;
    } else break;
  }
  if (!out || /^-?[0-9]/.test(out) || out === '-') throw syntax(sel, `expected an identifier at ${i}`);
  return [out, i];
}

function consumeString(s, i, sel) {
  const q = s[i++];
  let out = '';
  while (i < s.length) {
    const c = s[i];
    if (c === q) return [out, i + 1];
    if (c === '\n') throw syntax(sel, 'newline in string');
    if (c === '\\') {
      if (s[i + 1] === '\n') { i += 2; continue; }
      const [ch, j] = consumeEscape(s, i + 1); out += ch; i = j;
    } else { out += c; i++; }
  }
  return [out, i]; // an unclosed string at EOF closes, as CSS does
}

function splitList(sel) {
  const parts = []; let depth = 0; let q = null; let start = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '\\') i++;
    else if (c === '[') depth++; else if (c === ']') depth--;
    else if (c === ',' && depth === 0) { parts.push(sel.slice(start, i)); start = i + 1; }
  }
  parts.push(sel.slice(start));
  return parts;
}

/** → [{ compound, combinator }] where combinator joins this compound to the PREVIOUS one (' ' or '>'). */
function parseComplex(s, sel) {
  const out = []; let i = 0; let comb = null;
  const ws = () => { const st = i; while (/\s/.test(s[i] ?? '')) i++; return i > st; };
  ws();
  if (i >= s.length) throw syntax(sel, 'empty selector');
  while (i < s.length) {
    const compound = { tag: null, ids: [], classes: [], attrs: [] };
    let any = false;
    if (s[i] === '*') { i++; any = true; } else if (/[A-Za-z_\\]/.test(s[i])) { [compound.tag, i] = consumeIdent(s, i, sel); any = true; }
    for (;;) {
      const c = s[i];
      if (c === '.') { let n; [n, i] = consumeIdent(s, i + 1, sel); compound.classes.push(n); any = true; } else if (c === '#') { let n; [n, i] = consumeIdent(s, i + 1, sel); compound.ids.push(n); any = true; } else if (c === '[') {
        i++; ws();
        let name; [name, i] = consumeIdent(s, i, sel); ws();
        let value = null;
        if (s[i] === '=') {
          i++; ws();
          if (s[i] === '"' || s[i] === "'") [value, i] = consumeString(s, i, sel);
          else [value, i] = consumeIdent(s, i, sel);
          ws();
        }
        if (s[i] !== ']') throw syntax(sel, `expected ] at ${i}`);
        i++; compound.attrs.push({ name: name.toLowerCase(), value }); any = true;
      } else break;
    }
    if (!any) throw syntax(sel, `unexpected '${s[i]}' at ${i}`);
    out.push({ compound, combinator: comb });
    const hadWs = ws();
    if (i >= s.length) break;
    if (s[i] === '>') { i++; ws(); comb = '>'; } else if (hadWs) comb = ' ';
    else throw syntax(sel, `unexpected '${s[i]}' at ${i}`);
    if (i >= s.length) throw syntax(sel, 'dangling combinator');
  }
  return out;
}

function parseSelectorList(sel) {
  if (typeof sel !== 'string') throw syntax(String(sel), 'not a string');
  return splitList(sel).map((p) => parseComplex(p, sel));
}

function matchesCompound(e, c) {
  if (c.tag && e.tagName !== c.tag.toUpperCase()) return false;
  if (c.ids.some((id) => e.id !== id)) return false;
  if (c.classes.some((k) => !e.classes().includes(k))) return false;
  return c.attrs.every(({ name, value }) => e.attrs.has(name) && (value === null || e.attrs.get(name) === value));
}

/** Right-to-left match of a complex selector; ancestors are bounded by `scope` (exclusive) when given. */
function matchesComplex(e, parts, scope, k = parts.length - 1) {
  if (!matchesCompound(e, parts[k].compound)) return false;
  if (k === 0) return true;
  const comb = parts[k].combinator;
  for (let a = e.parent; a instanceof FakeEl && a !== scope; a = a.parent) {
    if (matchesComplex(a, parts, scope, k - 1)) return true;
    if (comb === '>') return false;
  }
  return false;
}

/** CSSOM §2.1.1 `CSS.escape`. */
export function cssEscape(value) {
  const s = String(value); let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i); const ch = s[i];
    if (c === 0) out += '\uFFFD';
    else if ((c >= 0x1 && c <= 0x1f) || c === 0x7f || (i === 0 && c >= 0x30 && c <= 0x39)
      || (i === 1 && c >= 0x30 && c <= 0x39 && s.charCodeAt(0) === 0x2d)) out += `\\${c.toString(16)} `;
    else if (i === 0 && s.length === 1 && c === 0x2d) out += `\\${ch}`;
    else if (c >= 0x80 || c === 0x2d || c === 0x5f || (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) out += ch;
    else out += `\\${ch}`;
  }
  return out;
}

/** Install `document` / `CSS` globals for code that reaches for them; returns the restore function. */
export function installGlobals(doc) {
  const prev = { document: globalThis.document, CSS: globalThis.CSS };
  globalThis.document = doc;
  globalThis.CSS = { escape: cssEscape };
  return () => { globalThis.document = prev.document; globalThis.CSS = prev.CSS; };
}

/** The awkward names: the real committed ones first (osrs item + location, undertale regions), then the classes. */
export const AWKWARD_NAMES = Object.freeze([
  '"Nostalgia"', // osrs item, quotes included
  'Activate the "Protect Item" Prayer', // osrs location
  'Papyrus" Home', // undertale region
  'Undyne"s Home', // undertale region
  "Link's House", // a single quote
  'C:\\Path', // a backslash
  '[Bracketed] Item', // brackets
  'a, b > c', // a list comma and a combinator
  '<b>Bold</b>', // markup characters
  '1st Item', // a leading digit (an identifier would need escaping)
]);

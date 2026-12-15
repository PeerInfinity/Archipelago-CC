/**
 * substrateIdUses — the ONE matcher behind every "this shared source names no
 * registered substrate id" guard.
 *
 * ⚖ the maintainer 2026-12-14 ("Yes, please implement the smarter guard."): the
 * guards used to forbid the WORD — any quoted `'bounce'`, or (three of them) the
 * bare word anywhere, comments and prose included — so a shared module could not
 * say "bounce" or "maze" at all. This matcher flags an id only where the source
 * USES it as a substrate id; the plain word in a comment, in a string's prose, in
 * a template literal's prose or in a message passes.
 *
 * What counts as a use (each is a `kind` in the hits):
 *
 *   - `literal`   a string literal whose WHOLE value is the id, in any quote
 *                 style (`'bounce'`, `"bounce"`, `` `bounce` ``). This is every
 *                 comparison (`=== 'bounce'`, `!==`), `case 'bounce':`,
 *                 `substrate: 'bounce'`, `substrateRegistry.get('bounce')` (and
 *                 the registry's other lookups), `['bounce']`, a quoted key
 *                 `'bounce': …` and a list `['bounce', 'maze']`, whatever the
 *                 context — a string that is exactly an id is an id.
 *   - `embedded`  the id in its own quotes INSIDE a string, template text or
 *                 regex: `'No region editor for "jta"'`,
 *                 `'[data-substrate="maze"]'`, `'["cloudberry"]'`, `/'maze'/`.
 *   - `segment`   the id as a whole segment of a whitespace-free string split
 *                 on `: . = | , ;` — a name in the substrate's namespace
 *                 (`'maze:loadRegion'`, `'mystery.papers.'`, `'bounce=99'`).
 *   - `key`       the id as an unquoted object key: `{ bounce: … }`, or a
 *                 shorthand one, `{ bounce }` (a substrate-keyed map, or the
 *                 same read back by destructuring).
 *   - `member`    the id as a property read: `loaders.bounce`, `byId?.maze`.
 *   - `module`    a module specifier (`from '…'`, `import('…')`,
 *                 `require('…')`) with the id as a word in its path
 *                 (`'../omsi-loops/x.js'`): importing a substrate's code.
 *
 * What passes: comments; a string, or a template literal's text, that holds the
 * id among other words ("a bounce off the wall"); an identifier that is merely
 * named like the word (`const bounce = …`, `bounceMode`); a compound name that
 * contains the word (`'maze-room-panel'`, `'demo-bounce-pack.json'`).
 *
 * Each guard keeps its own file scope, its own id source and its own allow-list;
 * only this matcher is shared. A guard calls `substrateIdUses(src, ids)` and
 * expects `[]`.
 */

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;
/** After one of these a `/` starts a regex literal, not a division. */
const REGEX_AFTER_PUNCT = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/**
 * Tokenize JavaScript source into the tokens the matcher reads: strings (with
 * their quote and value), template literals (with whether they interpolate),
 * identifiers and single punctuators. Comments and regex literals are consumed
 * and dropped. Not a full parser — just enough to tell code from prose.
 *
 * @param {string} src
 * @returns {Array<{type: 'string'|'template'|'ident'|'punct', value: string, line: number, quote?: string, interpolated?: boolean}>}
 */
export function tokenize(src) {
    const out = [];
    let i = 0;
    let line = 1;
    // Each entry is the `{`-depth at which a template's `${` was opened; a `}`
    // at that depth resumes the template.
    const templateStack = [];
    let braceDepth = 0;
    // the open brackets, innermost last: an identifier records which one it is in
    const brackets = [];
    const lastSignificant = () => out[out.length - 1];
    const regexAllowed = () => {
        const t = lastSignificant();
        if (!t) return true;
        if (t.type === 'punct') return REGEX_AFTER_PUNCT.has(t.value);
        if (t.type === 'ident') return REGEX_AFTER_WORD.has(t.value);
        return false;
    };
    const readTemplate = (startLine) => {
        // i points just past the opening backtick (or the closing `}` of a `${`).
        let value = '';
        while (i < src.length) {
            const c = src[i];
            if (c === '\\') { value += src.slice(i, i + 2); if (src[i + 1] === '\n') line += 1; i += 2; continue; }
            if (c === '`') { i += 1; return { value, closed: true }; }
            if (c === '$' && src[i + 1] === '{') { i += 2; templateStack.push(braceDepth); braceDepth += 1; brackets.push('${'); return { value, closed: false }; }
            if (c === '\n') line += 1;
            value += c;
            i += 1;
        }
        return { value, closed: true, line: startLine };
    };
    while (i < src.length) {
        const c = src[i];
        if (c === '\n') { line += 1; i += 1; continue; }
        if (/\s/.test(c)) { i += 1; continue; }
        if (c === '/' && src[i + 1] === '/') {
            while (i < src.length && src[i] !== '\n') i += 1;
            continue;
        }
        if (c === '/' && src[i + 1] === '*') {
            const end = src.indexOf('*/', i + 2);
            const stop = end === -1 ? src.length : end + 2;
            for (let k = i; k < stop; k += 1) if (src[k] === '\n') line += 1;
            i = stop;
            continue;
        }
        if (c === '\'' || c === '"') {
            const startLine = line;
            let value = '';
            i += 1;
            while (i < src.length && src[i] !== c) {
                if (src[i] === '\\') { value += src.slice(i, i + 2); i += 2; continue; }
                if (src[i] === '\n') break; // unterminated: stop at the line end
                value += src[i];
                i += 1;
            }
            i += 1;
            out.push({ type: 'string', quote: c, value, line: startLine });
            continue;
        }
        if (c === '`') {
            const startLine = line;
            i += 1;
            const part = readTemplate(startLine);
            // A template that closes at once has no interpolation: its value is whole.
            out.push({ type: 'template', value: part.value, interpolated: !part.closed, line: startLine });
            continue;
        }
        if (c === '}' && templateStack.length && templateStack[templateStack.length - 1] === braceDepth - 1) {
            templateStack.pop();
            braceDepth -= 1;
            brackets.pop();
            i += 1;
            const startLine = line;
            const part = readTemplate(startLine);
            // the tail chunk of an interpolated template: prose, never a whole value
            out.push({ type: 'template', value: part.value, interpolated: true, line: startLine });
            continue;
        }
        if (c === '/' && regexAllowed()) {
            const from = i + 1;
            i += 1;
            let inClass = false;
            while (i < src.length && src[i] !== '\n') {
                if (src[i] === '\\') { i += 2; continue; }
                if (src[i] === '[') inClass = true;
                else if (src[i] === ']') inClass = false;
                else if (src[i] === '/' && !inClass) break;
                i += 1;
            }
            const body = src.slice(from, i);
            i += 1;
            while (i < src.length && IDENT_PART.test(src[i])) i += 1; // flags
            out.push({ type: 'regex', value: body, line });
            continue;
        }
        if (IDENT_START.test(c)) {
            let j = i + 1;
            while (j < src.length && IDENT_PART.test(src[j])) j += 1;
            out.push({ type: 'ident', value: src.slice(i, j), line, inside: brackets[brackets.length - 1] ?? '' });
            i = j;
            continue;
        }
        if (/[0-9]/.test(c)) {
            let j = i + 1;
            while (j < src.length && /[0-9A-Za-z_.]/.test(src[j])) j += 1;
            out.push({ type: 'number', value: src.slice(i, j), line });
            i = j;
            continue;
        }
        if (c === '{') braceDepth += 1;
        if (c === '}') braceDepth -= 1;
        if (c === '{' || c === '(' || c === '[') brackets.push(c);
        if (c === '}' || c === ')' || c === ']') brackets.pop();
        // `?.` is one punctuator (optional chaining), so `a?.maze` reads as a member.
        if (c === '?' && src[i + 1] === '.' && !/[0-9]/.test(src[i + 2] ?? '')) {
            out.push({ type: 'punct', value: '?.', line });
            i += 2;
            continue;
        }
        out.push({ type: 'punct', value: c, line });
        i += 1;
    }
    return out;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The id as a word: the boundary the old bare-word guards used. */
const wordRe = (id) => new RegExp(`(?<![A-Za-z0-9_])${escapeRe(id)}(?![A-Za-z0-9_])`);
/** The id between a matching pair of quotes INSIDE a string: `'no editor for "jta"'`. */
const quotedRe = (id) => new RegExp(`(['"\`])${escapeRe(id)}\\1`);
/** A whitespace-free string split on these: `maze:loadRegion`, `bounce=99`, `|maze`, `mystery.papers.`. */
const SEGMENT_SEPARATORS = /[:.=|,;]/;
const isSpecifierAt = (toks, k) => {
    const prev = toks[k - 1];
    if (!prev) return false;
    if (prev.type === 'ident') return prev.value === 'from' || prev.value === 'import';
    return prev.value === '(' && toks[k - 2]?.type === 'ident'
        && (toks[k - 2].value === 'import' || toks[k - 2].value === 'require');
};

/**
 * Every place `src` USES one of `ids` as a substrate id.
 *
 * @param {string} src JavaScript source text
 * @param {Iterable<string>} ids the registered substrate ids
 * @returns {Array<{id: string, kind: 'literal'|'embedded'|'segment'|'module'|'key'|'member', line: number}>}
 */
export function substrateIdUses(src, ids) {
    const idSet = new Set(ids);
    const words = [...idSet].map((id) => [id, wordRe(id)]);
    const quoted = [...idSet].map((id) => [id, quotedRe(id)]);
    const toks = tokenize(src);
    const hits = [];
    const hit = (id, kind, t) => hits.push({ id, kind, line: t.line });
    for (let k = 0; k < toks.length; k += 1) {
        const t = toks[k];
        if (t.type === 'string' || t.type === 'template') {
            // a whole value: a string, or a template with no interpolation
            const whole = t.type === 'string' || !t.interpolated;
            if (whole && idSet.has(t.value)) {
                hit(t.value, 'literal', t);
                continue;
            }
            const plain = t.value.replace(/\\(['"`])/g, '$1');
            for (const [id, re] of quoted) if (re.test(plain)) hit(id, 'embedded', t);
            if (!/\s/.test(plain)) {
                const segs = new Set(plain.split(SEGMENT_SEPARATORS));
                for (const id of idSet) if (segs.has(id)) hit(id, 'segment', t);
            }
            if (t.type === 'string' && isSpecifierAt(toks, k)) {
                for (const [id, re] of words) if (re.test(t.value)) hit(id, 'module', t);
            }
            continue;
        }
        if (t.type === 'regex') {
            // a pattern that matches a quoted id is looking for that id
            for (const [id, re] of quoted) if (re.test(t.value)) hit(id, 'embedded', t);
            continue;
        }
        if (t.type !== 'ident' || !idSet.has(t.value)) continue;
        const prev = toks[k - 1];
        const next = toks[k + 1];
        if (prev?.type === 'punct' && (prev.value === '.' || prev.value === '?.')) hit(t.value, 'member', t);
        else if (next?.type === 'punct' && next.value === ':') hit(t.value, 'key', t);
        // a shorthand key, `{ maze, bounce }` (or the same read back, `const { maze } = byId`)
        else if (t.inside === '{' && prev?.type === 'punct' && (prev.value === '{' || prev.value === ',')
            && next?.type === 'punct' && (next.value === ',' || next.value === '}' || next.value === '=')) hit(t.value, 'key', t);
    }
    return hits;
}

/** The hits as `id (kind) @ line N` strings — a readable `toEqual([])` failure. */
export const describeSubstrateIdUses = (src, ids) => substrateIdUses(src, ids)
    .map((h) => `${h.id} (${h.kind}) @ line ${h.line}`);

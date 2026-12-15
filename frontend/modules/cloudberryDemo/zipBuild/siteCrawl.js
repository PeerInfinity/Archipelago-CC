/**
 * The Cloudberry site's file list, found by crawling the build itself — shared by the browser
 * (cross-origin import-from-URL, `buildStore.js`) and Node (`scripts/setup/fetch-cloudberry-site.mjs`).
 * No Node or DOM imports: it runs in both.
 *
 * The crawl starts at the page (`index.html`) and the files the build publishes about itself
 * (`build-info.json`, `content-manifest.json` — every Content file the page reads,
 * `_framework/blazor.boot.json` — every runtime file the .NET loader fetches), then follows every
 * relative reference written as a plain string in the HTML and the JavaScript it reaches
 * (`src=`/`href=`, `import … from '…'`, `import('…')`, `fetch('…')`). A file the page builds its
 * name for at run time with a template literal is not followed; only the beacon/log endpoints are
 * written that way today, and they are not files.
 */

/** The files a build publishes about itself; the crawl's roots. */
export const ROOT_FILES = Object.freeze(['index.html', 'build-info.json', 'content-manifest.json', '_framework/blazor.boot.json']);

/** Files the crawl reads for more names. */
export const TEXT_EXT = /\.(html|js|mjs|json|css)$/;

/** POSIX dirname / join+normalize, without node:path (this module runs in the browser too). */
function dirname(p) {
    const i = p.lastIndexOf('/');
    return i < 0 ? '.' : (i === 0 ? '/' : p.slice(0, i));
}
export function joinNormalize(dir, ref) {
    const parts = [];
    for (const seg of `${dir}/${ref}`.split('/')) {
        if (seg === '' || seg === '.') continue;
        if (seg === '..') {
            if (parts.length && parts[parts.length - 1] !== '..') parts.pop();
            else parts.push('..');
        } else parts.push(seg);
    }
    return parts.join('/') || '.';
}

/**
 * Relative references a text file makes, as paths relative to the site root. Only string
 * literals: `src="…"`, `href="…"`, `from '…'`, `import('…')`, `fetch('…')`. Absolute URLs,
 * protocol-relative ones, anchors and query-only strings are skipped.
 */
export function referencesIn(text, fromPath) {
    const out = new Set();
    const patterns = [
        /\b(?:src|href)\s*=\s*["']([^"'#?]+)/g,
        /\bfrom\s+["']([^"'#?]+)["']/g,
        /\bimport\s*\(\s*["']([^"'#?]+)["']\s*\)/g,
        /\bfetch\s*\(\s*["']([^"'#?]+)["']/g,
    ];
    for (const re of patterns) {
        for (const m of text.matchAll(re)) {
            const ref = m[1].trim();
            if (!ref || /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//') || ref.startsWith('/')) continue;
            if (!/\.[A-Za-z0-9]+$/.test(ref)) continue;   // a file, not a route
            const resolved = joinNormalize(dirname(fromPath), ref);
            if (resolved.startsWith('..')) continue;          // outside the site
            out.add(resolved);
        }
    }
    return [...out];
}

/** The files a published build-description names (content manifest, .NET boot config). */
export function filesNamedBy(relPath, text) {
    if (relPath === 'content-manifest.json') {
        const list = JSON.parse(text);
        if (!Array.isArray(list)) throw new Error('content-manifest.json is not a list');
        return list.filter((p) => typeof p === 'string');
    }
    if (relPath.endsWith('blazor.boot.json')) {
        const boot = JSON.parse(text);
        const dir = dirname(relPath);
        const names = new Set();
        for (const [key, value] of Object.entries(boot.resources ?? {})) {
            if (key === 'hash' || !value || typeof value !== 'object') continue;
            for (const name of Object.keys(value)) names.add(name);
        }
        return [...names].map((n) => joinNormalize(dir, n));
    }
    return [];
}

/**
 * Crawl a site: `read(rel)` → its bytes (Uint8Array-like). `onFile(rel, bytes)` sees each file once,
 * in crawl order. `roots` adds start files (the browser import adds the layout's REQUIRED list, so a
 * build that names a required file in a way the crawl does not follow still arrives whole).
 * Returns the list of paths read. Text decoding is the crawl's own (UTF-8).
 */
export async function crawlSite({ read, onFile = () => {}, roots = ROOT_FILES }) {
    const seen = new Set();
    const queue = [...new Set([...ROOT_FILES, ...roots])];
    const utf8 = new TextDecoder();
    while (queue.length) {
        const rel = queue.shift();
        if (seen.has(rel)) continue;
        seen.add(rel);
        // eslint-disable-next-line no-await-in-loop
        const data = await read(rel);
        // eslint-disable-next-line no-await-in-loop
        await onFile(rel, data);
        if (TEXT_EXT.test(rel)) {
            const text = utf8.decode(data);
            for (const next of [...filesNamedBy(rel, text), ...(rel.endsWith('.json') ? [] : referencesIn(text, rel))]) {
                if (!seen.has(next)) queue.push(next);
            }
        }
    }
    return [...seen];
}

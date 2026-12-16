/**
 * What a Cloudberry build looks like — pure, shared by the panel's store (`buildStore.js`) and Node
 * (`scripts/setup/fetch-cloudberry-site.mjs --zip`). No DOM, no Node imports.
 *
 * Adapted from PeerInfinity/cloudberry-kingdom-fna-revival, branch `browser`, commit 9bbf8ba
 * (`loader/loader.js` store(): its site-root search, REQUIRED list, the "this is the SOURCE" message
 * and the content types; authored in that fork, 7ce5ea6; no upstream FNA/Pwnee code).
 */

/** Files every playable build has, relative to its site root. */
export const REQUIRED = Object.freeze(['index.html', 'main.js', 'build-info.json', 'content-manifest.json', '_framework/dotnet.js']);

export const TYPES = Object.freeze({
    html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
    wasm: 'application/wasm', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8',
});

/** The Content-Type the service worker serves a stored file with. */
export function contentTypeOf(rel) {
    const ext = String(rel).split('.').pop().toLowerCase();
    return TYPES[ext] || 'application/octet-stream';
}

/** How to make a build: the fork's script (shown by the panel and in the errors). */
export const BUILD_HOWTO = 'scripts/build_wasm_zip.sh <your Cloudberry-Kingdom clone or ZIP> cloudberry-build.zip '
    + '(in PeerInfinity/cloudberry-kingdom-fna-revival, branch browser)';

/** A layout error the panel shows as is. `code` names the case for tests. */
export class BuildLayoutError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'BuildLayoutError';
        this.code = code;
    }
}

/**
 * The site root among `names` (paths inside a ZIP or a picked folder): the one directory holding
 * index.html next to _framework/dotnet.js — at the top or inside folders. Returns `{ prefix }`
 * ('' or 'dir/…/'). Throws BuildLayoutError: `source` (the game's source, not a build),
 * `no-site` (none or several), `incomplete` (REQUIRED files missing).
 */
export function findSiteRoot(names) {
    const set = new Set(names);
    const roots = [...set].filter((n) => /(^|\/)index\.html$/.test(n) && set.has(n.replace(/index\.html$/, '_framework/dotnet.js')));
    if (roots.length !== 1) {
        if ([...set].some((n) => n.endsWith('Game/MainClass/CloudberryKingdom.cs'))) {
            throw new BuildLayoutError('source', `This is the game's SOURCE, not a build. Build it first: ${BUILD_HOWTO}`);
        }
        throw new BuildLayoutError('no-site', roots.length
            ? `This holds ${roots.length} builds (${roots.join(', ')}); give it exactly one.`
            : 'This has no built site in it (expected index.html next to _framework/dotnet.js).');
    }
    const prefix = roots[0].slice(0, -'index.html'.length);
    const missing = REQUIRED.filter((r) => !set.has(prefix + r));
    if (missing.length) throw new BuildLayoutError('incomplete', `The build is incomplete; missing: ${missing.join(', ')}`);
    return { prefix };
}

/**
 * Picked-folder files → the entry shape readZip returns ({ name, size, data() }). The name is the
 * file's `webkitRelativePath` (`<folder>/…`), or `relPath` when the caller gives one (a folder
 * dropped on the drop zone walks its entries itself).
 */
export function entriesFromFiles(files) {
    return [...files].map((f) => ({
        name: f.relPath ?? f.webkitRelativePath ?? f.name,
        size: f.size,
        async data() { return new Uint8Array(await f.arrayBuffer()); },
    }));
}

#!/usr/bin/env node
/**
 * OPTIONAL DEV TOOL: put a Cloudberry Kingdom build in a gitignored folder of this repo
 * (`frontend/external/cloudberry/`), where the Cloudberry panel's **"A path on this server"** option
 * plays it (type `./external/cloudberry/`), and where the node instruments
 * (`scripts/procgen/check-cloudberry-*.mjs`, `cloudberrySite.mjs`) read it from disk.
 *
 * ⚖ the maintainer 2026-12-01: nothing assumes a hosted Cloudberry site any more. The panel plays the
 * build YOU drop on it (a ZIP from the fork's `scripts/build_wasm_zip.sh`); this script is never
 * required. It is the same-origin copy for the local-path option, made one of three ways:
 *
 *   node scripts/setup/fetch-cloudberry-site.mjs --zip <build.zip>     # unpack YOUR build ZIP → frontend/external/cloudberry/
 *   node scripts/setup/fetch-cloudberry-site.mjs --link <dir>          # a LOCAL unzipped build: symlink it
 *   node scripts/setup/fetch-cloudberry-site.mjs [--base <url>]        # crawl a served site (default: the hosted
 *                                                                      # cloudberry-kingdom-wasm site, which stays up for
 *                                                                      # now — ⚖ Q4 "decide later" — but is not required)
 *   node scripts/setup/fetch-cloudberry-site.mjs --force               # crawl again even when the build is unchanged
 *   node scripts/setup/fetch-cloudberry-site.mjs --out <dir>           # another destination (a worktree's own copy, say)
 *   node scripts/setup/fetch-cloudberry-site.mjs --check               # is the copy there (and, for a crawl, the live build)?
 *
 * ⛔ Nothing put here is ever committed (the game's compiled code and data are not ours to
 * redistribute): `frontend/external/` is in .gitignore.
 *
 * The crawl's file list comes from the build, not from this script: `zipBuild/siteCrawl.js`.
 *
 * Writes `.cloudberry-site.json` beside the copy: the source (URL, or `zip:<file>`), the build id
 * (`build-info.json` → `build`), the file count and bytes. `--check` compares a crawl's build id
 * with the live one; an unpacked ZIP or a `--link`ed build is checked for its index.html only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crawlSite } from '../../frontend/modules/cloudberryDemo/zipBuild/siteCrawl.js';
import { readZip } from '../../frontend/modules/cloudberryDemo/zipBuild/zip.js';
import { findSiteRoot } from '../../frontend/modules/cloudberryDemo/zipBuild/buildLayout.js';

const HELP = `usage: node scripts/setup/fetch-cloudberry-site.mjs [--zip <build.zip> | --link <site dir> | --base <url>] [--out <dir>] [--force] [--check]`;
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

export const DEFAULT_BASE = 'https://peerinfinity.github.io/cloudberry-kingdom-wasm/';
export const DEFAULT_OUT = path.join(repoRoot, 'frontend/external/cloudberry');
export const RECORD_FILE = '.cloudberry-site.json';

// The crawl (ROOT_FILES, referencesIn, filesNamedBy) is shared with the browser's import-from-URL:
// frontend/modules/cloudberryDemo/zipBuild/siteCrawl.js. Re-exported here for this script's callers.
export { ROOT_FILES, referencesIn, filesNamedBy } from '../../frontend/modules/cloudberryDemo/zipBuild/siteCrawl.js';

/**
 * ⛓ P5d — **THE RETRY POLICY** (a GitHub Pages 503 once turned a whole CI run red, P5c).
 * A request is tried `tries` times in all. Only a 5xx answer or a network error (fetch
 * threw, or the body failed mid-read) is retried, after `backoffMs[i]` before try i+2;
 * a 4xx is a real answer and fails at once. Exhausted, it is `SITE_FETCH_FAILED` by
 * name, with each try's reason. Each try awaits the request's own completion; the
 * backoff is the only wait, and it is bounded by this table.
 */
export const FETCH_RETRY_POLICY = Object.freeze({ tries: 3, backoffMs: Object.freeze([2000, 6000]) });

/** ⛓ The name of an exhausted (or a non-retriable) fetch. EXPORTED for the test. */
export const SITE_FETCH_FAILED = 'CloudberrySiteFetchFailed';

/** Is this try's failure worth another try? A 5xx status or a network error (no status). */
export function retriableFetchFailure({ status }) {
    return status === undefined || status >= 500;
}

const realSleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * GET `url` → its bytes, under `FETCH_RETRY_POLICY`. Throws `SITE_FETCH_FAILED: <url> …`
 * naming every try (`503 Service Unavailable`, `network: …`).
 *
 * @param {string|URL} url
 * @param {{fetchImpl?: Function, sleep?: Function, policy?: {tries: number, backoffMs: number[]}, log?: Function}} [io]
 */
export async function fetchOk(url, { fetchImpl = fetch, sleep = realSleep, policy = FETCH_RETRY_POLICY, log = console.warn } = {}) {
    const reasons = [];
    for (let attempt = 1; attempt <= policy.tries; attempt += 1) {
        let failure;
        try {
            // eslint-disable-next-line no-await-in-loop
            const res = await fetchImpl(url);
            if (res.ok) {
                // eslint-disable-next-line no-await-in-loop
                return Buffer.from(await res.arrayBuffer());
            }
            failure = { status: res.status, why: `${res.status} ${res.statusText ?? ''}`.trim() };
        } catch (e) {
            failure = { why: `network: ${e?.cause?.code ?? e?.message ?? e}` };
        }
        reasons.push(failure.why);
        if (!retriableFetchFailure(failure)) {
            throw new Error(`${SITE_FETCH_FAILED}: ${url} answered ${failure.why} (not retried: not a 5xx or network error)`);
        }
        if (attempt < policy.tries) {
            const wait = policy.backoffMs[Math.min(attempt - 1, policy.backoffMs.length - 1)] ?? 0;
            log(`  ${url}: ${failure.why} — try ${attempt + 1} of ${policy.tries} in ${wait} ms`);
            // eslint-disable-next-line no-await-in-loop
            await sleep(wait);
        }
    }
    throw new Error(`${SITE_FETCH_FAILED}: ${url} after ${policy.tries} tries (${reasons.join('; ')})`);
}

/** Crawl `base` into `out` (written to a temp dir, then swapped in). Returns the record. */
export async function fetchSite({ base = DEFAULT_BASE, out = DEFAULT_OUT, log = console.log } = {}) {
    const baseUrl = new URL(base.endsWith('/') ? base : `${base}/`);
    const tmp = `${out}.partial`;
    fs.rmSync(tmp, { recursive: true, force: true });
    let bytes = 0;
    let count = 0;
    const files = await crawlSite({
        read: (rel) => fetchOk(new URL(rel, baseUrl)),
        onFile: (rel, data) => {
            bytes += data.length;
            count += 1;
            const dest = path.join(tmp, rel);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.writeFileSync(dest, data);
            if (count % 50 === 0) log(`  … ${count} files, ${(bytes / 1048576).toFixed(1)} MB`);
        },
    });
    const seen = new Set(files);
    const buildInfo = JSON.parse(fs.readFileSync(path.join(tmp, 'build-info.json'), 'utf8'));
    const record = {
        source: baseUrl.href,
        build: buildInfo.build ?? null,
        files: seen.size,
        bytes,
        fetchedAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(tmp, RECORD_FILE), `${JSON.stringify(record, null, 2)}\n`);
    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(tmp, out);
    return record;
}

/** Unpack a build ZIP (the fork's `build_wasm_zip.sh` output) into `out`. Returns the record. */
export async function unpackZip({ zip, out = DEFAULT_OUT }) {
    const buf = fs.readFileSync(zip);
    const entries = await readZip(new Blob([buf]));
    const root = findSiteRoot(entries.map((e) => e.name));
    const tmp = `${out}.partial`;
    fs.rmSync(tmp, { recursive: true, force: true });
    let bytes = 0;
    let files = 0;
    for (const e of entries) {
        if (!e.name.startsWith(root.prefix)) continue;
        // eslint-disable-next-line no-await-in-loop
        const data = await e.data();
        const dest = path.join(tmp, e.name.slice(root.prefix.length));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, data);
        bytes += data.length;
        files += 1;
    }
    let build = null;
    try { build = JSON.parse(fs.readFileSync(path.join(tmp, 'build-info.json'), 'utf8')).build ?? null; } catch { /* shown as null */ }
    const record = { source: `zip:${path.basename(zip)}`, build, files, bytes, fetchedAt: new Date().toISOString() };
    fs.writeFileSync(path.join(tmp, RECORD_FILE), `${JSON.stringify(record, null, 2)}\n`);
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.renameSync(tmp, out);
    return record;
}

export function readRecord(out = DEFAULT_OUT) {
    try { return JSON.parse(fs.readFileSync(path.join(out, RECORD_FILE), 'utf8')); } catch { return null; }
}

async function liveBuild(base) {
    return JSON.parse((await fetchOk(new URL('build-info.json', base))).toString('utf8')).build ?? null;
}

async function main() {
    const argv = process.argv.slice(2);
    if (argv.includes('--help') || argv.includes('-h')) { console.log(HELP); return 0; }
    const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
    const base = arg('--base') ?? DEFAULT_BASE;
    const out = path.resolve(arg('--out') ?? DEFAULT_OUT);
    const link = arg('--link');
    const rel = path.relative(repoRoot, out);

    if (argv.includes('--check')) {
        const isLink = fs.existsSync(out) && fs.lstatSync(out).isSymbolicLink();
        if (!fs.existsSync(path.join(out, 'index.html'))) {
            console.error(`--check FAILED: no Cloudberry site at ${rel} (run this script without --check)`);
            return 1;
        }
        if (isLink) { console.log(`--check OK: ${rel} → ${fs.readlinkSync(out)} (a linked local build)`); return 0; }
        const rec = readRecord(out);
        if (rec?.source?.startsWith('zip:')) {
            console.log(`--check OK: ${rel} holds build ${rec.build ?? '?'} unpacked from ${rec.source.slice(4)}`);
            return 0;
        }
        const live = await liveBuild(rec?.source ?? base);
        if (!rec || rec.build !== live) {
            console.error(`--check FAILED: ${rel} holds build ${rec?.build ?? '(no record)'}, the live site is ${live}`);
            return 1;
        }
        console.log(`--check OK: ${rel} holds the live build ${live} (${rec.files} files, ${(rec.bytes / 1048576).toFixed(1)} MB)`);
        return 0;
    }

    const zip = arg('--zip');
    if (zip) {
        const rec = await unpackZip({ zip: path.resolve(zip), out });
        console.log(`unpacked build ${rec.build ?? '?'}: ${rec.files} files, ${(rec.bytes / 1048576).toFixed(1)} MB → ${rel}`);
        return 0;
    }

    if (link) {
        const target = path.resolve(link);
        if (!fs.existsSync(path.join(target, 'index.html'))) {
            console.error(`--link: ${target} has no index.html (build it with build/build.sh --out <dir> in the Cloudberry repo)`);
            return 1;
        }
        fs.rmSync(out, { recursive: true, force: true });
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.symlinkSync(target, out, 'dir');
        let build = null;
        try { build = JSON.parse(fs.readFileSync(path.join(target, 'build-info.json'), 'utf8')).build; } catch { /* optional */ }
        console.log(`linked ${rel} → ${target} (build ${build ?? '?'})`);
        return 0;
    }

    if (!argv.includes('--force')) {
        const rec = readRecord(out);
        if (rec && !rec.source?.startsWith('zip:')) {
            const live = await liveBuild(rec.source);
            if (rec.build === live && rec.source === new URL(base.endsWith('/') ? base : `${base}/`).href) {
                console.log(`${rel} already holds the live build ${live} (--force fetches it again)`);
                return 0;
            }
        }
    }
    console.log(`fetching ${base} → ${rel}`);
    const rec = await fetchSite({ base, out });
    console.log(`fetched build ${rec.build}: ${rec.files} files, ${(rec.bytes / 1048576).toFixed(1)} MB → ${rel}`);
    return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    main().then((code) => process.exit(code), (err) => { console.error(err); process.exit(1); });
}

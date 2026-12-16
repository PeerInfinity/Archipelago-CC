/**
 * The cloudberry batch's build (⚖ the maintainer 2026-12-01, Q3 "C: e2e manual-only, run locally with your own
 * ZIP"): `npm test -- --mode=test-substrates --batch=cloudberry --cloudberry-zip=<your build ZIP>`.
 *
 * run-tests.js REFUSES a run whose rows need a build when no ZIP is given (`refusalIfNoZip`), before
 * the box lock and before any row runs: the rows must never pass green with no build. app.spec.js
 * hands the ZIP to the page through Playwright routes (`readTestBuild`): the ZIP's bytes (the rows
 * drop it on the panel, exactly as a user does) and its unpacked files (a same-origin served build,
 * for the URL row). Nothing is written to disk and nothing reaches the dev server.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readZip } from '../../frontend/modules/cloudberryDemo/zipBuild/zip.js';
import { contentTypeOf, findSiteRoot } from '../../frontend/modules/cloudberryDemo/zipBuild/buildLayout.js';
import { batchNeedsCloudberryZip } from '../../frontend/modules/tests/testBatches.js';

export const CLOUDBERRY_ZIP_FLAG = '--cloudberry-zip=';
export const CLOUDBERRY_ZIP_ENV = 'CLOUDBERRY_ZIP';

/**
 * The refusal for a run that needs a build and has none, or null. `batch` = --batch; `testBatches` =
 * the batches of the --test rows (testWebgpu.runNeedsWebgpu's `batches`).
 */
export function refusalIfNoZip({ batch = '', testBatches = [], zip = '' }) {
    const needs = [
        ...(batchNeedsCloudberryZip(batch) ? [`--batch=${batch}`] : []),
        ...testBatches.filter((b) => batchNeedsCloudberryZip(b.batch)).map((b) => `--test=${b.id} (batch ${b.batch})`),
    ];
    if (!needs.length) return null;
    if (!zip) {
        return `REFUSED: ${needs.join(', ')} needs a Cloudberry build: cloudberry batch needs ${CLOUDBERRY_ZIP_FLAG}<your build ZIP> `
            + `(or ${CLOUDBERRY_ZIP_ENV}=<path>). Build one with scripts/build_wasm_zip.sh in PeerInfinity/cloudberry-kingdom-fna-revival `
            + '(branch browser); nothing of the game is in this repository, so no row can run without it.';
    }
    if (!fs.existsSync(zip) || !fs.statSync(zip).isFile()) return `REFUSED: ${CLOUDBERRY_ZIP_FLAG}${zip}: no such file.`;
    return null;
}

/** The ZIP's bytes and its site files ({ rel → { body, type } }), checked like the panel checks a drop. */
export async function readTestBuild(zipPath) {
    const body = fs.readFileSync(zipPath);
    const entries = await readZip(new Blob([body]));
    const { prefix } = findSiteRoot(entries.map((e) => e.name));
    const files = new Map();
    for (const e of entries) {
        if (!e.name.startsWith(prefix)) continue;
        const rel = e.name.slice(prefix.length);
        // eslint-disable-next-line no-await-in-loop
        files.set(rel, { body: Buffer.from(await e.data()), type: contentTypeOf(rel) });
    }
    return { name: path.basename(zipPath), body, files };
}

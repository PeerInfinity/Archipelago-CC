/**
 * engineRelease.mjs — read the NES maze engine release (node only).
 *
 * The release is the `frontend/modules/nesRom/engine/` submodule: the orphan `release`
 * branch of PeerInfinity/ap-nes-maze-engine (engine.nes, engine.layout.json,
 * release.json). Each file's sha256 must equal release.json's; engine.layout.json's
 * image.sha256 must equal engine.nes's. The converter library itself
 * (nesRom/romImage.js) takes bytes + a parsed layout, never a path.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const ENGINE_DIR = join(REPO_ROOT, 'frontend/modules/nesRom/engine');

/**
 * `NES_ENGINE_DIR` (env) points the loader at another release tree (a local engine build
 * made with the engine repo's tools/make-release.mjs, or a mutant build): the same checks.
 */
export function loadEngineRelease(dir = process.env.NES_ENGINE_DIR || ENGINE_DIR) {
    const need = ['engine.nes', 'engine.layout.json', 'release.json'];
    for (const f of need) {
        if (!existsSync(join(dir, f))) {
            throw new Error(`engine release: ${join(dir, f)} is missing (is the submodule initialised? `
                + '`git submodule update --init frontend/modules/nesRom/engine`)');
        }
    }
    const release = JSON.parse(readFileSync(join(dir, 'release.json'), 'utf8'));
    const files = {};
    for (const f of ['engine.nes', 'engine.layout.json']) {
        const b = readFileSync(join(dir, f));
        const sha = createHash('sha256').update(b).digest('hex');
        const want = release.files?.[f];
        if (!want || want.sha256 !== sha || want.size !== b.length) {
            throw new Error(`engine release: ${f} (sha256 ${sha}, ${b.length} B) is not the one release.json names`);
        }
        files[f] = b;
    }
    const engine = new Uint8Array(files['engine.nes']);
    const layout = JSON.parse(files['engine.layout.json'].toString('utf8'));
    return { dir, engine, layout, release };
}

/** A preset dir's parsed rules.json (the one *_rules.json in it). */
export function readPresetRules(presetDir) {
    const dir = resolve(presetDir);
    const f = readdirSync(dir).find((x) => x.endsWith('_rules.json'));
    if (!f) throw new Error(`no *_rules.json in ${dir}`);
    return JSON.parse(readFileSync(join(dir, f), 'utf8'));
}

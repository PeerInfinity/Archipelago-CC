/**
 * The non-build directories of the seedling-wasm submodule, declared by exact
 * file list — the library half of `check-seedling-wasm-pins.mjs`, pure so that
 * `seedlingWasmCarveOuts.test.js` drives the SAME functions the gate calls.
 *
 * ⛓ WHY A CARVE-OUT AT ALL. View 3 of the gate reads the FIRST PATH SEGMENT of
 * every tracked file in the submodule as a build directory — exact while every
 * directory there is one. A directory that is not a build must therefore be
 * DECLARED here, by its exact contents: view 3 skips its prefix, and row (d)
 * refuses anything under that prefix that is not on the list. Without the
 * exact list the carve-out is a HOLE — view 3 skips the whole prefix, so a
 * stray file (or a build directory somebody moved under it) would be tracked,
 * unwhitelisted by no rule, and invisible to all four views.
 *
 * Two carve-outs, two rules about PRESENCE:
 *
 * - `docs/` (slice W2) — the pin law and the history that the README used to
 *   carry inline. REQUIRED: both files must be tracked at every pin.
 *
 * - `licenses/` — the third-party licence texts shipped with the builds.
 *   ⚖ ALL-OR-NONE, NOT REQUIRED. The pin it was declared under has no
 *   `licenses/` folder, and the gate must stay green there; the folder lands
 *   in a later submodule commit, and from then on it must be COMPLETE:
 *     (a) no `licenses/` file tracked  → pass;
 *     (b) exactly the declared files   → pass;
 *     (c) a non-empty strict subset    → fail, naming every missing file;
 *     (d) any file not on the list     → fail, naming it.
 */

export const DOC_DIR = 'docs';
export const DOC_FILES = [`${DOC_DIR}/pin-policy.md`, `${DOC_DIR}/history.md`];
export const isDocFile = (p) => p.startsWith(`${DOC_DIR}/`);

export const LICENSE_DIR = 'licenses';
export const LICENSE_FILES = [
    'SWFModernRuntime-MIT.txt',
    'ruffle-MIT.txt',
    'h263-rs-MIT.txt',
    'rust-flash-lso-MIT.txt',
    'zlib.txt',
    'libtess2-SGI-B-2.0.txt',
    'c-hashmap-BSD-3.txt',
    'o1heap-MIT.txt',
    'stb-MIT-or-PD.txt',
    'quickjs-libregexp-MIT.txt',
    'lzma-sdk-public-domain.md',
    'emscripten-MIT-NCSA.txt',
    'emdawnwebgpu-BSD-3.txt',
    'NotoSans-OFL-1.1.txt',
].map((f) => `${LICENSE_DIR}/${f}`);
export const isLicenseFile = (p) => p.startsWith(`${LICENSE_DIR}/`);

/** True for a tracked path view 3 must NOT read as a build directory. */
export const isCarvedOut = (p) => isDocFile(p) || isLicenseFile(p);

/**
 * Row (d)'s judgement over the carve-outs, given every path the submodule
 * tracks. Returns the FAIL messages (empty = clear). The `docs/` messages are
 * the gate's pre-existing wording, unchanged.
 */
export function carveOutProblems(subTracked) {
    const problems = [];
    for (const f of DOC_FILES) {
        if (!subTracked.includes(f)) problems.push(`the submodule does not track ${f}`);
    }
    for (const d of subTracked.filter(isDocFile).filter((p) => !DOC_FILES.includes(p))) {
        problems.push(`the submodule tracks ${d}, which is not one of the declared prose files `
            + `[${DOC_FILES.join(', ')}] — view 3 skips this prefix, so anything else here `
            + 'is a tracked file no view can see');
    }

    const licenses = subTracked.filter(isLicenseFile);
    for (const l of licenses.filter((p) => !LICENSE_FILES.includes(p))) {
        problems.push(`the submodule tracks ${l}, which is not one of the ${LICENSE_FILES.length} `
            + `declared licence files [${LICENSE_FILES.join(', ')}] — view 3 skips this prefix, `
            + 'so anything else here is a tracked file no view can see');
    }
    if (licenses.length > 0) {
        const missing = LICENSE_FILES.filter((f) => !licenses.includes(f));
        if (missing.length) {
            problems.push(`the submodule tracks ${LICENSE_DIR}/ but not all of it — `
                + `${LICENSE_DIR}/ is all-or-none, and these ${missing.length} of the `
                + `${LICENSE_FILES.length} declared files are missing: ${missing.join(', ')}`);
        }
    }
    return problems;
}

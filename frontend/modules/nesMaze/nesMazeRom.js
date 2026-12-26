/**
 * nesMazeRom — Build ROM in a PAGE (slice S5; ⚖ the maintainer 2026-12-13 53308e3a Q2, "Yes, add a Build ROM button").
 *
 * The loaded world (a committed preset or a world generated in the app: the rules.json OBJECT, never a path) +
 * the engine release under `frontend/modules/nesRom/engine/`, fetched as bytes → a playable .nes, in memory.
 * The same library call as the CLI (`scripts/nesrom/make-nes-maze-rom.mjs`): `nesRom/romImage.buildRomImage`,
 * with the art from `nesMazeArt.loadNesArtSources`. So the ROM built here is byte-identical to the CLI's for the
 * same world (nesMazeRom.test.js pins that as a property). Still on demand: no committed .nes, no hash file
 * (852cb36e). Looks: "Art key, else colour + letter" (Q6).
 *
 *   const release = await fetchEngineRelease();        // engine.nes + engine.layout.json, checked against release.json
 *   const rom = await buildNesRom({ rules, player, release, artIo });
 *   rom.bytes / rom.built (buildRomImage's result) / rom.fileName
 *
 * Refusals are by name, before any art is fetched (`NesRomRefusal`):
 *   - a world with no maze rooms (`preset_sidecars`) for the player;
 *   - a world that fails the NES feature check (`nesRom/features.js` against the RELEASE's feature list): the
 *     message names every room and the feature it uses (`missing: [{ room, feature, detail }]`);
 *   - an engine release whose files are not the ones its release.json names, or whose layout the converter does
 *     not know (romImage.checkEngineLayout).
 * What buildRomImage refuses about the world later (`nesRom/worldRefusal.js`: too big for the data banks, a rule the ROM does
 * not check, looks the NES cannot show) is an `NesRomRefusal` with its own message too, so the panel goes back to the JS view
 * and says why (⚖ the maintainer 2026-12-24). Any other error is a program error and passes as it is.
 *
 * Download name: `<game>-<rom_id>.nes` from the game name and rom_id only (no preset path): rom_id is a hash of
 * the game name and the packed world (⚖ 8aa75dd8), so two different worlds get two names.
 */
import { buildRomImage, checkEngineLayout } from '../nesRom/romImage.js';
import { checkWorldFeatures, mazeRoomsOf } from '../nesRom/features.js';
import { WorldRefusal } from '../nesRom/worldRefusal.js';
import { sha256, toHex } from '../nesRom/hash.js';
import { browserNesArtIo, loadNesArtSources } from './nesMazeArt.js';

export class NesRomRefusal extends Error {
    constructor(message, extra = {}) {
        super(message);
        this.name = 'NesRomRefusal';
        Object.assign(this, extra);
    }
}

/** The engine release's folder: beside this module in the ES-module boot, under the page in the bundled boot. */
export function engineBaseUrl(moduleUrl = import.meta.url, pageHref = globalThis.location?.href) {
    if (moduleUrl.includes('/dist/') && pageHref) return new URL('./modules/nesRom/engine/', pageHref).href;
    return new URL('../nesRom/engine/', moduleUrl).href;
}

/** A page's fetch of bytes / JSON (node passes its own: the test reads files). */
export function browserReleaseIo(win = globalThis) {
    const get = async (url) => {
        const r = await win.fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new NesRomRefusal(`the NES engine release is missing ${url} (HTTP ${r.status}); is the engine submodule checked out?`);
        return r;
    };
    return {
        bytes: async (url) => new Uint8Array(await (await get(url)).arrayBuffer()),
        json: async (url) => (await get(url)).json(),
    };
}

/**
 * Fetch the engine release and check it as `scripts/nesrom/engineRelease.mjs` does: each file's sha256 and size
 * equal release.json's; the layout is one the converter knows. (buildRomImage checks the image against the layout.)
 */
export async function fetchEngineRelease({ base = engineBaseUrl(), io = browserReleaseIo() } = {}) {
    const url = (f) => new URL(f, base).href;
    const release = await io.json(url('release.json'));
    const files = {};
    for (const f of ['engine.nes', 'engine.layout.json']) {
        const b = await io.bytes(url(f));
        const want = release?.files?.[f];
        const got = toHex(sha256(b));
        if (!want || want.sha256 !== got || want.size !== b.length) {
            throw new NesRomRefusal(`the NES engine release's ${f} (sha256 ${got}, ${b.length} B) is not the one its release.json names`);
        }
        files[f] = b;
    }
    const layout = JSON.parse(new TextDecoder().decode(files['engine.layout.json']));
    try {
        checkEngineLayout(layout);
    } catch (e) {
        throw new NesRomRefusal(e.message);
    }
    return { engine: files['engine.nes'], layout, release };
}

/** The refusals that need no art: not a maze world, or a feature the release lacks (named by room). */
export function checkNesBuildable(rules, player, layout) {
    const p = String(player);
    const sidecars = rules?.preset_sidecars?.[p];
    if (!sidecars || typeof sidecars !== 'object' || Object.keys(sidecars).length === 0) {
        throw new NesRomRefusal(`this world has no maze rooms for player ${p}: only a maze world can be an NES ROM`);
    }
    try {
        return checkWorldFeatures(mazeRoomsOf(sidecars), layout.features, `${layout.engine} ${layout.engine_version}`);
    } catch (e) {
        if (e instanceof WorldRefusal) throw new NesRomRefusal(e.message, { cause: e });
        if (!Array.isArray(e.missing)) throw e;
        throw new NesRomRefusal(`this world cannot be an NES ROM: ${e.message.replace(/^nesRom features: /, '')}`, { missing: e.missing });
    }
}

/** `<game>-<rom_id>.nes`: letters, digits and dashes only. */
export function romFileName(game, romId) {
    const name = String(game ?? 'world').trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'world';
    const id = String(romId ?? '').replace(/^0x/i, '');
    if (!/^[0-9a-f]{8}$/i.test(id)) throw new Error(`romFileName: rom_id ${romId} is not 8 hex digits`);
    return `${name}-${id.toLowerCase()}.nes`;
}

/**
 * @param {{ rules: object, player?: string, release: {engine, layout}, artIo?: object }} o
 * @returns {Promise<{ bytes: Uint8Array, built: object, fileName: string, art: object }>}
 */
export async function buildNesRom({ rules, player = '1', release, artIo = null }) {
    if (!release?.engine || !release?.layout) throw new Error('buildNesRom: no engine release (fetchEngineRelease)');
    const p = String(player);
    checkNesBuildable(rules, p, release.layout);
    const art = await loadNesArtSources(rules, p, artIo ?? browserNesArtIo());
    let built;
    try {
        built = buildRomImage({ engine: release.engine, layout: release.layout, rules, art, player: p, packOpts: { mixedWorlds: true } });
    } catch (e) {
        throw e instanceof WorldRefusal ? new NesRomRefusal(e.message, { cause: e }) : e;
    }
    return { bytes: built.bytes, built, art, fileName: romFileName(built.manifest.game, built.manifest.rom_id) };
}

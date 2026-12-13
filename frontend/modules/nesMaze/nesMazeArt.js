/**
 * nesMazeArt — the art SOURCES of a maze world for nesRom/chr.js, read in a PAGE (slice S5).
 *
 * The browser twin of `scripts/nesrom/nesArt.mjs` (node: fs + decodePng), and the same steps in the same order
 * (⚖ Q6 "Art key, else colour + letter"; ⚖ the maintainer 2026-12-13 53308e3a Q2: "Reuse the maze's own
 * loadMazeTileArt and fetch SeedlingFont.png"):
 *   - the FONT: `packs/seedling/art/sheets/SeedlingFont.png`, decoded to `{ width, height, rgba }`;
 *   - the FRAMES: the world's effective content stack exactly as the maze panel builds it (the maze's default pack,
 *     then the slot's recorded "what exists" packs and its content), loaded by the maze's own `loadMazeTileArt`
 *     with no rasteriser (a SHAPE key has no PNG: it lands in `failed` and its look falls back to colour + letter),
 *     and each fixed thing, concept gate and concept item whose key resolves to a decoded sheet cropped to a frame.
 * Nothing is read from where the world came from: an app-built world gets its preset twin's sources.
 *
 * I/O is injected so node can run the very same code (nesMazeArt.test.js holds it equal to nesArt.mjs):
 *   io = { base, readJson(url), decode(url) → { width, height, rgba } }
 * `browserNesArtIo()` is the page's: fetch for JSON, and a PNG decode that keeps the file's bytes
 * (`createImageBitmap` with premultiplyAlpha 'none' and colorSpaceConversion 'none', read back through a canvas),
 * so an RGBA frame is not colour-managed on its way to the NES quantiser. A canvas keeps its pixels premultiplied,
 * so a semi-transparent pixel's colour can round; alpha is exact. The font is read by alpha only (chr.js
 * `glyphInk`: alpha >= 128), and no committed procgen maze world has art frames (README § art sources).
 */
import { conceptArtFrame, loadMazeTileArt, tileArtFrame } from '../mazeRoom/mazeTileArt.js';
import { MAZE_CONTENT_ROLES, MAZE_DEFAULT_CONTENT_PACK } from '../mazeRoom/mazeContent.js';
import {
    RECORDED_EXISTS_KEY, documentContentOf, documentWorldSettingsOf, effectiveContentStack,
} from '../procgenPipeline/worldContent.js';
import { packsBaseUrl } from '../contentPacks/contentPacks.js';
import { FIXED_LOOKS } from '../nesRom/chr.js';

/** The font sheet, under the packs base (the same file nesArt.mjs's NES_FONT_PATH reads). */
export const NES_FONT_PACK_PATH = 'seedling/art/sheets/SeedlingFont.png';
/** The maze substrate as `effectiveContentStack` needs it (its id and default pack), without the panel's module. */
const MAZE_ONLY_REGISTRY = { getAll: () => [{ id: 'maze', defaultContentPack: MAZE_DEFAULT_CONTENT_PACK }] };

/** The world's effective content stack for the maze's art (as `mazeRoomUI._tileArtStack` and nesArt.mjs). */
export function nesArtStack(rules, player = '1') {
    const p = String(player);
    const content = documentContentOf(rules, p);
    const exists = documentWorldSettingsOf(rules, p)[RECORDED_EXISTS_KEY];
    return effectiveContentStack({ substrateIds: ['maze'], exists, content, registry: MAZE_ONLY_REGISTRY });
}

function crop(f) {
    const { image, sx, sy, sw, sh } = f;
    const rgba = new Uint8Array(sw * sh * 4);
    for (let y = 0; y < sh; y++) {
        const from = ((sy + y) * image.width + sx) * 4;
        rgba.set(image.rgba.subarray(from, from + sw * 4), y * sw * 4);
    }
    return { width: sw, height: sh, rgba };
}

/** A decoded image as chr.js reads it: `{ width, height, rgba: Uint8Array }` (a copy). */
function asRgba(img, what) {
    if (!img || !Number.isInteger(img.width) || !Number.isInteger(img.height) || !img.rgba) {
        throw new Error(`nesMazeArt: ${what} did not decode to { width, height, rgba }`);
    }
    return { width: img.width, height: img.height, rgba: new Uint8Array(img.rgba) };
}

/**
 * @param {object} rules a maze world's rules.json, parsed
 * @param {string|number} player
 * @param {{ base: string, readJson: Function, decode: Function }} io
 * @returns {Promise<{ font, frames, stack, failed }>} what `buildRomImage({ art })` takes
 */
export async function loadNesArtSources(rules, player, io) {
    if (!io?.readJson || !io?.decode) throw new Error('nesMazeArt: io needs readJson(url) and decode(url)');
    const base = io.base ?? packsBaseUrl();
    const stack = nesArtStack(rules, player);
    const decode = async (url) => asRgba(await io.decode(String(url)), String(url));
    const loaded = await loadMazeTileArt(stack, { base, readJson: io.readJson, decode, rasterise: null, contentRoles: MAZE_CONTENT_ROLES });
    const frames = { thing: new Map(), gate: new Map(), item: new Map() };
    const ta = loaded.tileArt;
    if (ta) {
        for (const f of FIXED_LOOKS) {
            const fr = tileArtFrame(ta, f.thing);
            if (fr) frames.thing.set(f.thing, { key: fr.key, frame: crop(fr) });
        }
        for (const role of ['gate', 'item']) {
            for (const concept of Object.keys(ta.conceptArt?.[role] ?? {})) {
                const fr = conceptArtFrame(ta, role, concept);
                if (fr) frames[role].set(concept, { key: fr.key, frame: crop(fr) });
            }
        }
    }
    const fontUrl = new URL(NES_FONT_PACK_PATH, base).href;
    const font = Object.freeze(asRgba(await io.decode(fontUrl), fontUrl));
    return { font, frames, stack, failed: loaded.failed };
}

/** The page's io: fetch for JSON, and a byte-faithful PNG decode (see the file comment). */
export function browserNesArtIo({ win = globalThis, base = packsBaseUrl() } = {}) {
    return {
        base,
        readJson: async (url) => {
            const r = await win.fetch(url, { cache: 'no-store' });
            if (!r.ok) throw new Error(`nesMazeArt: ${url}: HTTP ${r.status}`);
            return r.json();
        },
        decode: async (url) => {
            const r = await win.fetch(url);
            if (!r.ok) throw new Error(`nesMazeArt: ${url}: HTTP ${r.status}`);
            const bmp = await win.createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
            const { width, height } = bmp;
            const canvas = typeof win.OffscreenCanvas === 'function'
                ? new win.OffscreenCanvas(bmp.width, bmp.height)
                : Object.assign(win.document.createElement('canvas'), { width: bmp.width, height: bmp.height });
            const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
            ctx.drawImage(bmp, 0, 0);
            const data = ctx.getImageData(0, 0, bmp.width, bmp.height, { colorSpace: 'srgb' }).data;
            bmp.close?.();
            return { width, height, rgba: new Uint8Array(data.buffer.slice(0)) };
        },
    };
}

/**
 * nesArt.mjs — the art SOURCES of a maze world, read from disk for nesRom/chr.js (node only; slice S3c).
 *
 * ⚖ Q6: a look whose art key the world's content stack resolves to a PNG frame is drawn from that frame;
 * otherwise colour + the symbol's first letter from SeedlingFont.png. This file does the reading:
 *   - `loadNesFont()`: `frontend/packs/seedling/art/sheets/SeedlingFont.png`, decoded by `decodePng`
 *     (`scripts/procgen/extract-seedling-masks.mjs`), as `{ width, height, rgba }`;
 *   - `resolveNesArtFrames(rules, player)`: the world's effective content stack, exactly as the maze panel
 *     builds it (`mazeRoomUI._tileArtStack`: the maze's default pack, then the slot's recorded "what exists"
 *     packs and its content), loaded by the maze's own `loadMazeTileArt`. Each fixed thing, concept gate and
 *     concept item whose key resolves to a decoded PNG sheet gives a frame. A SHAPE key (the `meta` theme's
 *     art) has no PNG: with no rasteriser it is in `failed` and its look falls back to colour + letter.
 *   - `nesArtSources(rules, player)` = both, plus what fell back and why (`failed`).
 *   - `nesArtSourcesSync(rules, player)`: the same for a world whose content stack carries NO art layer (every
 *     committed procgen maze world today: the stack is the maze's default pack, which has none). It reads the
 *     stack's pack.json files and REFUSES a world whose stack has art, by pack, rather than drawing it without:
 *     such a world takes the async `nesArtSources`. Tests and the differential harness (sync) use this one.
 * It never reads where the world came from: an app-built world gets the same sources as its preset twin.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { decodePng } from '../procgen/extract-seedling-masks.mjs';
import { REPO_ROOT } from './engineRelease.mjs';
import { conceptArtFrame, loadMazeTileArt, tileArtFrame } from '../../frontend/modules/mazeRoom/mazeTileArt.js';
import { MAZE_CONTENT_ROLES, MAZE_DEFAULT_CONTENT_PACK } from '../../frontend/modules/mazeRoom/mazeContent.js';
import {
    RECORDED_EXISTS_KEY, documentContentOf, documentWorldSettingsOf, effectiveContentStack,
} from '../../frontend/modules/procgenPipeline/worldContent.js';
import { nodePackIo } from '../../frontend/modules/contentPacks/nodePackIo.js';
import { FIXED_LOOKS } from '../../frontend/modules/nesRom/chr.js';

export const NES_FONT_PATH = join(REPO_ROOT, 'frontend/packs/seedling/art/sheets/SeedlingFont.png');
/** The maze substrate as `effectiveContentStack` needs it (its id and default pack), without the panel's module. */
const MAZE_ONLY_REGISTRY = { getAll: () => [{ id: 'maze', defaultContentPack: MAZE_DEFAULT_CONTENT_PACK }] };

const fonts = new Map();
export function loadNesFont(path = NES_FONT_PATH) {
    if (!fonts.has(path)) {
        const { width, height, rgba } = decodePng(readFileSync(path), path);
        fonts.set(path, Object.freeze({ width, height, rgba: new Uint8Array(rgba) }));
    }
    return fonts.get(path);
}

/** The world's effective content stack for the maze's art (as `mazeRoomUI._tileArtStack`). */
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

export async function resolveNesArtFrames(rules, player = '1') {
    const stack = nesArtStack(rules, player);
    const decode = async (url) => {
        const { width, height, rgba } = decodePng(readFileSync(new URL(url)), String(url));
        return { width, height, rgba: new Uint8Array(rgba) };
    };
    const loaded = await loadMazeTileArt(stack, { ...nodePackIo(), decode, rasterise: null, contentRoles: MAZE_CONTENT_ROLES });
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
    return { stack, frames, failed: loaded.failed };
}

export async function nesArtSources(rules, player = '1') {
    const { stack, frames, failed } = await resolveNesArtFrames(rules, player);
    return { font: loadNesFont(), frames, stack, failed };
}

export function nesArtSourcesSync(rules, player = '1') {
    const stack = nesArtStack(rules, player);
    const withArt = stack.filter((id) => {
        const f = join(REPO_ROOT, 'frontend/packs', id, 'pack.json');
        if (!existsSync(f)) throw new Error(`nesArt: the world's content stack names pack "${id}", which has no ${f}`);
        return !!JSON.parse(readFileSync(f, 'utf8')).layers?.art;
    });
    if (withArt.length) {
        throw new Error(`nesArt: the world's content stack [${stack.join(', ')}] has art (${withArt.join(', ')}); `
            + 'its looks may come from art frames, so build it with the async nesArtSources');
    }
    return { font: loadNesFont(), frames: null, stack, failed: [] };
}

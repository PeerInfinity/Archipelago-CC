/**
 * rules-l5-water-arrival — the arms, the candidate rows and the room helpers, shared by the model search
 * (`reach.mjs`) and the game probe (`probe.mjs`), so the tape the game plays and the tape the model replays are
 * one tape. EVIDENCE TOOL: it lives under the slice's evidence dir, never in `scripts/procgen/` (no roster).
 *
 * The question (⚖ the maintainer 2026-12-21): L12's `stairsdown@96,240` lands at L5 (16,32) — the water tile
 * (1,2) under `stairsup@16,16` → L12. Can a player without Swim get back out, and which floor tiles would let them?
 *
 * The candidate rows are `seedlingSetPatches.tileRow`s, built here, NOT added to the committed table: the probe
 * mounts them from a scratch copy of the table (`scratchPatchModule`) inside the evidence dir.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..', '..', '..');
const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
export const { parseTape } = await M('tapeFormat.js');
export const { runTape } = await M('tapeRunner.js');
export const { levelSourceFromAtlas } = await M('levelSource.js');
export const { tileRow, patchedMapDocument, SEEDLING_SET_PATCHES } = await M('seedlingSetPatches.js');
export const { stepOffStagingAt } = await M('fidelityStepOff.js');
export const MAP = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));

/** The arrival (L12 `stairsdown@96,240`'s playerx/playery) and the door back (`stairsup@16,16` → L12). */
export const L12_STAIRS = MAP.levels.find((r) => r.level === 12).entities
    .find((e) => e.type === 'stairsdown' && e.attrs?.to === '5');
export const ARRIVAL = Object.freeze({ level: 5, x: Number(L12_STAIRS.attrs.playerx), y: Number(L12_STAIRS.attrs.playery) });
export const L5 = MAP.levels.find((r) => r.level === 5);
export const DOOR_BACK = L5.entities.find((e) => e.type === 'stairsup' && e.attrs?.to === '12');
/** L5's arrival in L12 when the player leaves by `DOOR_BACK` (its playerx/playery): the real-crossing arm boots here. */
export const L12_LANDING = Object.freeze({ level: 12, x: Number(DOOR_BACK.attrs.playerx), y: Number(DOOR_BACK.attrs.playery) });

/** L4's `stairsdown` → L5 landing (its playerx/playery): the Swim route's other end. */
const L4_STAIRS = MAP.levels.find((r) => r.level === 4).entities.find((e) => e.type === 'stairsdown' && e.attrs?.to === '5');
export const L4_LANDING = Object.freeze({ level: 5, x: Number(L4_STAIRS.attrs.playerx), y: Number(L4_STAIRS.attrs.playery) });

/** Tile ids, read off the neighbours (the brief's legend; the floor the stairs and (5,2) stand on is tx 96). */
export const TX = Object.freeze({ water: 32, wall: 48, floor80: 80, floor: 96 });
const cell = (x, y) => L5.layers[0].tiles.find((t) => t[0] === x && t[1] === y);
const ax = Math.floor(ARRIVAL.x / 16);
const ay = Math.floor(ARRIVAL.y / 16);
const dx = Math.floor(Number(DOOR_BACK.x) / 16);
const dy = Math.floor(Number(DOOR_BACK.y) / 16);
/** The candidate cells, derived: the arrival cell; its right-hand neighbour; the door tile's right-hand neighbour. */
const ARR = [ax, ay];
const ARR_RIGHT = [ax + 1, ay];
const DOOR_RIGHT = [dx + 1, dy];
const toFloor = (id, [x, y], why) => tileRow(id, 5, 'tiles', x, y, [cell(x, y)[2], 0], [TX.floor, 0], why);

export const CANDIDATES = Object.freeze({
    today: Object.freeze([]),
    A: Object.freeze([toFloor('l5-arrival-floor', ARR, 'the arrival cell (water) becomes the stairs tile\'s own floor')]),
    B: Object.freeze([toFloor('l5-arrival-floor', ARR, 'the arrival cell (water) becomes floor'),
        toFloor('l5-arrival-floor-right', ARR_RIGHT, 'the wall right of the arrival becomes floor')]),
    C: Object.freeze([toFloor('l5-arrival-floor', ARR, 'the arrival cell (water) becomes floor'),
        toFloor('l5-door-floor-right', DOOR_RIGHT, 'the wall right of the stairs tile becomes floor')]),
});
export const CANDIDATE_CELLS = Object.freeze({ today: [], A: [ARR], B: [ARR, ARR_RIGHT], C: [ARR, DOOR_RIGHT] });

/** The delivered table plus a candidate's rows (the patches the scratch module exports). */
export const patchesFor = (cand) => [...SEEDLING_SET_PATCHES, ...CANDIDATES[cand]];
export const mapFor = (cand) => patchedMapDocument(MAP, patchesFor(cand));
export const sourceFor = (cand) => levelSourceFromAtlas(mapFor(cand));

/**
 * The scratch copy of the committed patch table with the candidate's rows appended to `SEEDLING_SET_PATCHES`
 * (the app page loads it in place of the committed module, by a Playwright route): every other export is the
 * committed file's own text.
 */
export function scratchPatchModule(cand) {
    const src = readFileSync(join(REPO, 'frontend/modules/seedlingDemo/seedlingSetPatches.js'), 'utf8');
    const rows = CANDIDATES[cand].map((p) => `tileRow(${JSON.stringify(p.id)}, ${p.level}, ${JSON.stringify(p.layer)}, `
        + `${p.cell.x}, ${p.cell.y}, ${JSON.stringify(p.before)}, ${JSON.stringify(p.after)}, ${JSON.stringify(p.why)})`);
    const anchor = '    ...L37_STAIRS_TILES,\n]);';
    if (!src.includes(anchor)) throw new Error('scratchPatchModule: the table\'s closing anchor moved');
    return src.replace(anchor, `    ...L37_STAIRS_TILES,\n${rows.map((r) => `    ${r},\n`).join('')}]);`);
}

/** The flags a staging carries per inventory. */
export const INVENTORIES = Object.freeze({
    bare: [], swim: ['canSwim'], feather: ['hasFeather'], sword: ['hasSword'],
});
export const GRANTS = Object.freeze({
    swim: { item: 'Progressive Swim', flag: 'canSwim' },
    feather: { item: "Penguin's Feather", flag: 'hasFeather' },
    sword: { item: 'Progressive Sword', flag: 'hasSword' },
});

export const tapeAt = (name, boot, inv, tickCount, inputs) => parseTape({
    tape_version: 8, game: 'seedling', name, ...stepOffStagingAt(boot, INVENTORIES[inv]), tick_count: tickCount, inputs,
});

/** Held keys in sequence: `[[key|null, n], …]` → inputs (null = idle). */
export function seq(steps) {
    let t = 0;
    const out = [];
    for (const [k, n] of steps) {
        if (k) for (const key of k.split('+')) out.push({ key, from: t, to: t + n });
        t += n;
    }
    return { inputs: out, ticks: t };
}

/**
 * The arms. `boot` is the arrival unless named; `cands` the variants it runs on; `inv` the inventory.
 * Today's room (the brief's 1a–1d), the real crossing, then the candidates' own arms and the Swim route.
 */
const IDLE = 200;
function arm(id, cands, inv, steps, boot = ARRIVAL, presses = []) {
    const s = seq(steps);
    const inputs = [...s.inputs, ...presses.map((t) => ({ key: 'primary', from: t, to: t + 1 }))];
    return Object.freeze({ id, cands, inv, boot, ticks: s.ticks, inputs });
}
export const ARMS = Object.freeze([
    arm('idle', ['today', 'A', 'B'], 'bare', [[null, IDLE]]),
    arm('up', ['today', 'A', 'B', 'C'], 'bare', [['up', 60]]),
    arm('down-up', ['today'], 'bare', [['down', 20], ['up', 60]]),
    // each direction in turn, 40 ticks each (one 31-tick drown cycle fits in each), then up.
    arm('each-dir', ['today'], 'bare', [['left', 40], ['right', 40], ['down', 40], ['up', 60]]),
    // the real crossing: from L5's own landing in L12, walk down onto `stairsdown@96,240`, stand through two drown
    // cycles in L5, then hold up.
    arm('cross-from-L12', ['today'], 'bare', [['down', 20], [null, 80], ['up', 60]], L12_LANDING),
    // B: step right onto the new floor, come back, up onto the stairs.
    arm('right-back-up', ['B'], 'bare', [['right', 24], ['left', 24], ['up', 40]]),
    // C: up-right onto the floor right of the stairs tile, back left, then up.
    arm('upright-back', ['C'], 'bare', [['up+right', 24], [null, 4], ['left', 24], ['up', 30]]),
    // Swim: the normal way through L5 both ways must still work — from the L12 arrival down the water, right along
    // row 3 over the button, up to the L4 stairs (5,1); and from the L4 arrival (5,2) down, left along row 3, up the
    // water column to the L12 stairs. Hand-authored: the solver refuses both (its combat ladder exhausts on the
    // `bob@16,64` chaser's leash), and the down holds keep row 3's upper half, clear of that bob.
    arm('swim-to-L4', ['today', 'A', 'B', 'C'], 'swim', [['down', 15], ['right', 88], ['up', 18], [null, 30]]),
    arm('swim-from-L4', ['today', 'A', 'B', 'C'], 'swim', [['down', 10], ['left', 90], ['up', 50], [null, 20]], L4_LANDING),
    // NEW-ROUTE witnesses (the model search `reach.mjs` found them; each also runs where it should fail, as control):
    // B — a BARE player from the L4 landing: down, left onto the button (3,3), then up-left over the water corner
    // (2,3) onto the new floor (2,2), then (1,2) and the stairs. Drowns in today's room, A and C.
    arm('bare-L4-corner', ['today', 'A', 'B', 'C'], 'bare', [['down', 10], ['left', 30], ['up+left', 24], [null, 20]], L4_LANDING),
    // A/C — the Sword dash from the arrival floor straight down over the one water cell (1,3) to (1,4) (the dash
    // keying `reach.mjs` uses: `primary` at t0, t2 and t7). Drowns in today's room (two water cells).
    arm('sword-dash-down', ['today', 'A', 'C'], 'sword', [['down', 8], [null, 8], ['down', 8], [null, 30]], ARRIVAL, [0, 2, 7]),
]);

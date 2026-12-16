/**
 * mazeRoom/mazeLabFeatureDraw — **THE MAZE LAB DRAWS EVERY SEEDLING FEATURE A ROOM CARRIES** (slice F2
 * lab-maze-derived-view-copy; ⚖ the maintainer R5 "the lab opens them view-only with every feature drawn").
 *
 * ── THE TABLE, KEYED BY C0's REALISATION IDS ─────────────────────────────────────────────────────────────────────
 * `FEATURE_DRAW` holds one row per maze feature realisation (`mazeFeatureEditHalf.MAZE_FEATURE_REALISATIONS`), and the
 * census test holds the two to the same ids, both ways: a row names WHICH draw shows the feature —
 *   · `{ by: 'drawWorld' }`: `mazeRoomRender.drawWorld` already draws it (the panel's own art: exits, obstacles,
 *     traps, buttons, blocks, pulls, pulsers, hazards), once the room's capture carries the field (`mazeLabCapture` (3));
 *   · `{ by: '<export of this file>' }`: art this file adds, a LAB-ONLY pass drawn after `drawWorld`;
 *   · `{ reason: '…' }`: not drawn on a cell, and why.
 * ⛓ DRAW-FILL-1 (train 361): C0's edit halves now fill every `draw` slot FROM this table (`mazeFeatureEditHalf`
 * reads `FEATURE_DRAW`); this file still reads nothing back from them.
 *
 * ⛔ NOT IN `drawWorld`: that is the Maze Room panel's draw too (the frame dump is an identity pin). This pass runs only
 * in the lab, beside `drawMazeTileKinds`.
 * ⛔ DRAW ONLY (⚖ design-13 D13-4): nothing reads a rule, a field or a copy back from what is drawn here.
 */

/** ⛓ What shows each feature realisation. */
export const FEATURE_DRAW = Object.freeze({
    interior_exit: { by: 'drawWorld' },
    entry_gate: { by: 'drawEntryGates' },
    rule_gate: { by: 'drawWorld' },
    held_door: { by: 'drawWorld' },
    breakable_rock: { by: 'drawWorld' },
    light_pole: { by: 'drawWorld' },
    rope: { by: 'drawWorld' },
    one_sided_lock: { by: 'drawWorld' },
    strike_action: { reason: 'an item action is not a cell: the room\'s strike rows are listed under the canvas (strikeLegendOf)' },
    button: { by: 'drawWorld' },
    latching_button: { by: 'drawWorld' },
    block_kind: { by: 'drawWorld' },
    block_sink: { by: 'drawBlockSinks' },
    arrow_trap: { by: 'drawWorld' },
    lava_pull: { by: 'drawWorld' },
    pulser: { by: 'drawWorld' },
    moving_hazard: { by: 'drawWorld' },
});

/** ⛓ The base payload field this pass also draws (not a feature realisation: the room's ownership by AP region). */
export const BASE_FIELD_DRAW = Object.freeze({ shared_world: { by: 'drawSharedWorld' } });

export const FEATURE_COLORS = Object.freeze({
    gateOpen: '#5fd0e0', // an entry that needs a gate's clearance
    gateShut: '#e05050', // no entry that way at all (`gate: null`)
    sink: '#3a6fd0',
    owner: 'rgba(255,255,255,0.55)',
    selectedExit: '#f0d040', // F3: the Exit (interior) tool's selected exit
});

/**
 * ⛓ F3 lab-maze-exits-entry-gates — the Exit (interior) tool's SELECTED exit: a thick outline inside its cell. A tool-time
 * overlay (drawn only while the tool is armed and has a selection); not a feature of the room.
 * @returns {boolean} whether an outline was drawn
 */
export function drawSelectedExit(ctx, exit, { tilePx }) {
    if (!exit) return false;
    ctx.save();
    ctx.strokeStyle = FEATURE_COLORS.selectedExit;
    ctx.lineWidth = Math.max(2, Math.round(tilePx / 6));
    const inset = ctx.lineWidth / 2;
    ctx.strokeRect(exit.x * tilePx + inset, exit.y * tilePx + inset, tilePx - 2 * inset, tilePx - 2 * inset);
    ctx.restore();
    return true;
}

/** The edge a move in `dir` ENTERS a cell through: moving N enters through the cell's S edge. */
const ENTRY_EDGE = Object.freeze({ N: 'S', S: 'N', E: 'W', W: 'E' });

/**
 * ⛓ ENTRY GATES: a bar on the edge a gated move enters the cell through — cyan when the move needs a gate's clearance,
 * red when there is no entry that way. Reads the engine's `world.entryGates` (`Map<"x,y,dir", id|null>`).
 * @returns {number} the gates drawn
 */
export function drawEntryGates(ctx, world, { tilePx }) {
    let n = 0;
    for (const [key, gate] of world.entryGates ?? []) {
        const [x, y, dir] = key.split(',');
        const edge = ENTRY_EDGE[dir];
        if (!edge) continue;
        const x0 = Number(x) * tilePx;
        const y0 = Number(y) * tilePx;
        const t = Math.max(2, Math.round(tilePx / 6));
        ctx.fillStyle = gate === null ? FEATURE_COLORS.gateShut : FEATURE_COLORS.gateOpen;
        if (edge === 'N') ctx.fillRect(x0, y0, tilePx, t);
        else if (edge === 'S') ctx.fillRect(x0, y0 + tilePx - t, tilePx, t);
        else if (edge === 'W') ctx.fillRect(x0, y0, t, tilePx);
        else ctx.fillRect(x0 + tilePx - t, y0, t, tilePx);
        n++;
    }
    return n;
}

/**
 * ⛓ BLOCK SINKS: an inset outline on each cell that swallows a pushed block. Reads `world.blockSinks` (Set of posKeys).
 * @returns {number} the sinks drawn
 */
export function drawBlockSinks(ctx, world, { tilePx }) {
    let n = 0;
    const inset = Math.max(2, Math.round(tilePx / 5));
    ctx.save();
    ctx.strokeStyle = FEATURE_COLORS.sink;
    ctx.lineWidth = Math.max(1, Math.round(tilePx / 10));
    for (const key of world.blockSinks ?? []) {
        const [x, y] = key.split(',').map(Number);
        ctx.strokeRect(x * tilePx + inset, y * tilePx + inset, tilePx - 2 * inset, tilePx - 2 * inset);
        n++;
    }
    ctx.restore();
    return n;
}

/** The owner index of a cell of a shared level world, or null for "no news" (`.`). */
function ownerAt(sw, x, y) {
    const ch = sw.rows[y]?.[x];
    return ch === undefined || ch === '.' ? null : ch;
}

/**
 * ⛓ SHARED WORLD: a dashed line on every edge where cell ownership CHANGES (`world.sharedWorld`): between two cells of
 * different AP regions, and between an owned cell and an unowned one (`.`) or the grid's edge — so a room owned by one
 * region shows its outline, and a room split between several shows each part.
 * @returns {number} the owner edges drawn
 */
export function drawSharedWorld(ctx, world, { tilePx }) {
    const sw = world.sharedWorld;
    if (!sw) return 0;
    let n = 0;
    ctx.save();
    ctx.strokeStyle = FEATURE_COLORS.owner;
    ctx.lineWidth = 1;
    ctx.setLineDash?.([3, 3]);
    ctx.beginPath();
    const at = (x, y) => (x >= 0 && y >= 0 && x < world.width && y < world.height ? ownerAt(sw, x, y) : null);
    // every vertical edge x = 0..width between (x-1, y) and (x, y); every horizontal edge likewise
    for (let y = 0; y < world.height; y++) {
        for (let x = 0; x <= world.width; x++) {
            if (at(x - 1, y) === at(x, y)) continue;
            ctx.moveTo(x * tilePx, y * tilePx);
            ctx.lineTo(x * tilePx, (y + 1) * tilePx);
            n++;
        }
    }
    for (let y = 0; y <= world.height; y++) {
        for (let x = 0; x < world.width; x++) {
            if (at(x, y - 1) === at(x, y)) continue;
            ctx.moveTo(x * tilePx, y * tilePx);
            ctx.lineTo((x + 1) * tilePx, y * tilePx);
            n++;
        }
    }
    ctx.stroke();
    ctx.restore();
    return n;
}

/** ⛓ The room's strike rows, one line each (`world.actionLib`): what `strike_action` shows instead of a cell. */
export function strikeLegendOf(world) {
    return Object.entries(world.actionLib ?? {})
        .map(([id, a]) => `${id}: ${a.primitive ?? 'action'} with ${a.item ?? '?'}${a.key ? ` (key ${a.key})` : ''}`);
}

const PASSES = Object.freeze({ drawEntryGates, drawBlockSinks, drawSharedWorld });

/**
 * ⛓ The lab's feature pass: every draw this file adds, in a fixed order. Returns what it drew, per feature, so the
 * in-app row reads a readout rather than pixels.
 * @returns {{entry_gate: number, block_sink: number, shared_world: number}}
 */
export function drawLabFeatures(ctx, world, { tilePx }) {
    return {
        shared_world: PASSES.drawSharedWorld(ctx, world, { tilePx }),
        block_sink: PASSES.drawBlockSinks(ctx, world, { tilePx }),
        entry_gate: PASSES.drawEntryGates(ctx, world, { tilePx }),
    };
}

/**
 * ⛓ What the room on the canvas carries, per feature id, counted off the WORLD (the draw's input) — the readout the
 * in-app row compares with what the pass says it drew, and with the room's own payload.
 */
export function featureCellsOf(world) {
    return {
        entry_gate: world.entryGates?.size ?? 0,
        block_sink: world.blockSinks?.size ?? 0,
        arrow_trap: world.traps?.length ?? 0,
        button: world.buttons?.size ?? 0,
        block_kind: world.blocks?.size ?? 0,
        lava_pull: world.pulls?.length ?? 0,
        pulser: world.pulsers?.length ?? 0,
        strike_action: Object.keys(world.actionLib ?? {}).length,
        shared_world: world.sharedWorld ? world.sharedWorld.regions.length : 0,
        obstacle: world.obstacles?.size ?? 0,
    };
}


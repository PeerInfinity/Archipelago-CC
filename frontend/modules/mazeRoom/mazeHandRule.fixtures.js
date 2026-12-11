/**
 * mazeRoom/mazeHandRule.fixtures — **THE COMMITTED HAND-RULE ROOMS** (lab slice F7, `lab-maze-hand-rules`): the rows of
 * `mazeHandRule.test.js`, the smallest-fixture row of `verify-hand-rules.mjs`, and the nightly Full check
 * (`test-substrates-nightly.yml`) all read THESE, so the three can never check different rooms.
 *
 * Each is a maze-native room (no `level`) built from content sets C0's own hand rooms (`mazeDerivationStatus.fixture.js`),
 * with `hand_rules` added, and the verdict the check gives it at axis/state bounds far below the caps (`expect`).
 */
import { ROOMS, forcePriced, room } from './mazeDerivationStatus.fixture.js';

const byName = (n) => {
    const r = ROOMS.find((x) => x.name === n);
    if (!r) throw new Error(`mazeHandRule.fixtures: no C0 room "${n}"`);
    return structuredClone(r.sc);
};
const has = (item_name, count) => ({ rule: 'Has', args: count ? { item_name, count } : { item_name } });

/** An always-armed arrow trap (C0: `refuse` in a path room), covered whole (its row + its `trapLib` entry). */
const trapRoom = (rule) => {
    const p = byName('arrow trap, no source (always armed) — path mode');
    p.hand_rules = [{ id: 'trap_rule', at: { x: 3, y: 1 }, opens_from: null, covers: [{ field: 'traps', id: 't' }, { lib: 'trapLib', id: 't' }], rule }];
    return p;
};

/**
 * A lava pull (C0: `refuse`, both contexts) whose disc catches the corridor and reels into a side cell, on ONE floor
 * component (the export's structural flood refuses a split floor before any hand rule is read). Covered by its row.
 */
const pullRoom = (rule) => {
    const p = room(['########', '#P...LX#', '###.####', '########'], {}, {
        obstacleLib: { pull_3_2: { id: 'pull_3_2', kind: 'pull', clear_set_type: 'rule', clear_rule: has('Dark Suit') } },
        pulls: [{ x: 3, y: 2, from: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_3_2' }],
    });
    p.hand_rules = [{ id: 'pull_rule', at: { x: 3, y: 1 }, opens_from: null, covers: [{ field: 'pulls', x: 3, y: 2 }, { lib: 'obstacleLib', id: 'pull_3_2' }], rule }];
    return p;
};

/**
 * A counted rule gate (2× Shield) in a PRICED room — a reachable button prices it — on one floor component (C0:
 * `refuse`: the priced search holds a SET inventory).
 */
const countedPricedRoom = (rule) => {
    const p = room(['P.K.L.X', '#.#####', '#b#####'], { K: { obstacle: 'gate_k' }, b: { button: 'button_Z' } }, {
        obstacleLib: { gate_k: { id: 'gate_k', name: 'gate_k', color: '#888888', clear_set_type: 'rule', clear_rule: has('Progressive Shield', 2) } },
        buttonLib: { button_Z: { kind: 'button', holds: 'sw_Z' } },
    });
    p.hand_rules = [{ id: 'gate_rule', at: { x: 2, y: 0 }, opens_from: null, covers: [{ lib: 'obstacleLib', id: 'gate_k' }], rule }];
    return p;
};

/**
 * A covered trap (in its own side branch) plus a ONE-WAY pocket off the corridor: a player who steps into it can never
 * reach the exit again — a STRANDING witness (no Reset Player). Corridor y=1, exit at (8,1); pocket (4,2) entered from
 * (4,1) moving S, and no move back north into (4,1).
 */
const strandingRoom = () => {
    const p = byName('arrow trap, no source (always armed) — path mode');
    const rows = ['##########', '#P.L....X#', '####.##.##', '#######.##', '##########'];
    const width = rows[0].length;
    p.width = width;
    p.height = rows.length;
    p.tiles = rows.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0)));
    p.entrance = { x: 1, y: 1 };
    p.exits = [{ exit_id: 'exit_0', x: 8, y: 1 }];
    p.items = [{ x: 3, y: 1, id: 'loc_0' }];
    p.traps = [{ x: 8, y: 3, id: 't', lane: [{ x: 7, y: 3 }] }];
    p.entry_gates = [{ x: 4, y: 1, dir: 'N', gate: null }];
    p.hand_rules = [{ id: 'trap_rule', at: { x: 7, y: 3 }, opens_from: null, covers: [{ field: 'traps', id: 't' }, { lib: 'trapLib', id: 't' }], rule: { rule: 'False_' } }];
    return p;
};

/**
 * The covered trap room with a SECOND exit on the entrance tile, behind a `False_` rule gate — the shape of a procgen
 * topdown room's way back (11 corpus rooms). The start stands on that exit's cell; no move ever takes it.
 */
const startExitRoom = () => {
    const p = trapRoom({ rule: 'False_' });
    p.entrance = { x: 0, y: 1 };
    p.tiles[1 * p.width + 0] = 0;
    p.exits.push({ exit_id: 'exit_back', x: 0, y: 1, side: 'W' });
    p.obstacles = [...(p.obstacles ?? []), { x: 0, y: 1, id: 'logic_gate_0' }];
    p.obstacleLib = { ...(p.obstacleLib ?? {}), logic_gate_0: { id: 'logic_gate_0', name: 'Logic Gate', color: '#b06eb8', clear_set_type: 'rule', clear_rule: { rule: 'False_' } } };
    return p;
};

/**
 * Every exit made a real EDGE exit on the last column (its `side` as the geometry derives it), as the lab's own rooms have them: the C0
 * rooms place their exit one cell in, and a capture would turn a side-less exit interior (`replace-room` refuses that).
 * The cell the exit leaves is kept floor, so the room's reach is unchanged.
 */
function edgeExits(p) {
    for (const e of p.exits) {
        if (e.side) continue; // already an edge exit
        const x = p.width - 1;
        for (let cx = e.x; cx <= x; cx++) p.tiles[e.y * p.width + cx] = 0;
        e.x = x;
        // the side the geometry derives (a corner reads as its N/S line, as mazeAtlasDerivation reads it)
        e.side = e.y === 0 ? 'N' : e.y === p.height - 1 ? 'S' : 'E';
    }
    return p;
}

/**
 * ⛓ The rooms, by name: `{payload, expect: {verdict, reason?}}`. `expect` is what the check gives with no time budget.
 */
const FIXTURES = {
    trap_false_verified: { payload: trapRoom({ rule: 'False_' }), expect: { verdict: 'verified' } },
    trap_shield_looser: { payload: trapRoom(has('Progressive Shield')), expect: { verdict: 'looser', reason: 'reach' } },
    /* ⛓ derived replaces hand: in a PRICED room an arrow trap derives (C0), so its hand rule is not used (S4/S5). */
    trap_priced_unused: { payload: forcePriced(trapRoom({ rule: 'False_' })), expect: { verdict: null, unused: ['trap_rule'] } },
    pull_suit_verified: { payload: pullRoom(has('Dark Suit')), expect: { verdict: 'verified' } },
    pull_true_verified: { payload: pullRoom({ rule: 'True_' }), expect: { verdict: 'verified' } },
    counted_priced_verified: { payload: countedPricedRoom(has('Progressive Shield', 2)), expect: { verdict: 'verified' } },
    counted_priced_looser: { payload: countedPricedRoom(has('Progressive Shield', 1)), expect: { verdict: 'looser', reason: 'reach' } },
    stranding_looser: { payload: strandingRoom(), expect: { verdict: 'looser', reason: 'stranding' } },
    /* ⛓ a way back ON the start tile behind a `False_` gate (procgen_topdown's shape): never taken, so never "lost" */
    start_exit_gated_verified: { payload: startExitRoom(), expect: { verdict: 'verified' } },
};
for (const f of Object.values(FIXTURES)) edgeExits(f.payload);
export const HAND_RULE_FIXTURES = Object.freeze(FIXTURES);

/** ⛓ The smallest fixture (the CLI's default-tier row runs only this one). */
export const SMALLEST_HAND_RULE_FIXTURE = 'trap_false_verified';

/** A one-room region library holding `payload` (the shape the lab downloads), for the real loader. */
export function oneRoomLibrary(name, payload) {
    return {
        schema_version: 1, library_id: `hand-rules-${name}`, name: `hand rules: ${name}`,
        entries: [{
            entry_id: name, name, substrate: 'maze', region_size: { width: payload.width, height: payload.height },
            exit_sides: [...new Set(payload.exits.filter((e) => e.side).map((e) => e.side))].sort(), payload, carried_rules: null, location_slots: (payload.items ?? []).length,
            ...(Array.isArray(payload.hand_rules) && payload.hand_rules.length > 0 ? { hand_rules: payload.hand_rules.length } : {}),
        }],
    };
}

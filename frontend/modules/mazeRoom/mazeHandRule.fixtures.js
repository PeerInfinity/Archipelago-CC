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
 * A block room (priced) whose block can be pushed onto the exit's only neighbour — shut for that visit, no way back:
 * the ROOM strands — plus a counted rule gate (refused in a priced room) on a side cell, covered by an honest hand rule.
 */
const blockRoom = () => {
    const p = room(['######', '#P..K#', '#.B.##', '###X##'], { K: { obstacle: 'gate_k' } }, {
        obstacleLib: { gate_k: { id: 'gate_k', name: 'gate_k', color: '#888888', clear_set_type: 'rule', clear_rule: has('Key', 2) } },
    });
    p.blocks = [{ x: 2, y: 2 }];
    p.exits = p.exits.map((e) => ({ ...e, side: 'S' }));
    p.hand_rules = [{ id: 'gate_rule', at: { x: 4, y: 1 }, opens_from: null, covers: [{ lib: 'obstacleLib', id: 'gate_k' }], rule: has('Key', 2) }];
    return p;
};

/**
 * A two-wide corridor to the exit, and a lava pull at (3,3) that catches (3,2) and reels the player into a pocket
 * (3,3)–(3,4) with no move back north (a null entry gate on (3,2) from the south): the pull's crossing strands. The
 * hand rule covers the pull; without it (the token false) (3,2) is never entered.
 */
const pullPocketRoom = () => {
    const p = room(['########', '#P....X#', '#......#', '###.####', '###.####', '########'], {}, {
        obstacleLib: { pull_3_3: { id: 'pull_3_3', kind: 'pull', clear_set_type: 'rule', clear_rule: has('Dark Suit') } },
        pulls: [{ x: 3, y: 3, from: [{ x: 3, y: 2 }], gate: 'pull_3_3' }],
    });
    p.entry_gates = [{ x: 3, y: 2, dir: 'N', gate: null }];
    p.hand_rules = [{ id: 'pull_rule', at: { x: 3, y: 2 }, opens_from: null, covers: [{ field: 'pulls', x: 3, y: 3 }, { lib: 'obstacleLib', id: 'pull_3_3' }], rule: { rule: 'True_' } }];
    return p;
};

/**
 * ⛓ design-16's SET tightening: the room's OWN block strands exit A (push it onto A's only neighbour, (3,3)), and the
 * covered pull at (6,1) reels the player off (6,2) into a one-way pocket (6,1)–(6,0) (a null entry gate on (6,2) from
 * the north) from which exit B is lost. The room without the rule ((6,2) never passable) still reaches B by the bypass
 * (5,2)–(5,3)–…–(7,2) and never loses it: B is charged to the rule, A is the room's.
 */
const blockAndPullRoom = () => {
    const p = room(['######.###', '######.###', '#P.......B', '#.B.#....#', '###A######'], {}, {
        obstacleLib: { pull_6_1: { id: 'pull_6_1', kind: 'pull', clear_set_type: 'rule', clear_rule: has('Dark Suit') } },
        pulls: [{ x: 6, y: 1, from: [{ x: 6, y: 2 }], gate: 'pull_6_1' }],
    });
    p.blocks = [{ x: 2, y: 3 }];
    p.exits = [{ exit_id: 'exit_A', x: 3, y: 4, side: 'S' }, { exit_id: 'exit_B', x: 9, y: 2, side: 'E' }];
    p.tiles[4 * p.width + 3] = 0;
    p.tiles[2 * p.width + 9] = 0;
    p.entry_gates = [{ x: 6, y: 2, dir: 'S', gate: null }];
    p.hand_rules = [{ id: 'pull_rule', at: { x: 6, y: 2 }, opens_from: null, covers: [{ field: 'pulls', x: 6, y: 1 }, { lib: 'obstacleLib', id: 'pull_6_1' }], rule: { rule: 'True_' } }];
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
    /* ⛓ (b) ⚖ the maintainer c0e00b94: the room's OWN one-way pocket (not the covered trap's) strands with or without the rule */
    stranding_room_own_verified: { payload: strandingRoom(), expect: { verdict: 'verified' } },
    /* ⛓ (b): a block pushed shut strands the ROOM; the honest hand rule on a counted gate elsewhere is verified */
    block_room_own_verified: { payload: blockRoom(), expect: { verdict: 'verified' } },
    /* ⛓ (b): the covered pull reels into a one-way pocket — the crossing the rule claims strands: looser */
    pull_pocket_looser: { payload: pullPocketRoom(), expect: { verdict: 'looser', reason: 'stranding' } },
    /* ⛓ design-16's SET tightening: the room loses A on its own, the rule's pull loses B — charged with B */
    block_a_pull_b_looser: { payload: blockAndPullRoom(), expect: { verdict: 'looser', reason: 'stranding' } },
    /* ⛓ a way back ON the start tile behind a `False_` gate (procgen_topdown's shape): never taken, so never "lost" */
    start_exit_gated_verified: { payload: startExitRoom(), expect: { verdict: 'verified' } },
};
for (const f of Object.values(FIXTURES)) edgeExits(f.payload);
export const HAND_RULE_FIXTURES = Object.freeze(FIXTURES);

/** ⛓ The smallest fixture (the CLI's default-tier row runs only this one). */
export const SMALLEST_HAND_RULE_FIXTURE = 'trap_false_verified';

/** ⛓ One room per thing REPORT can say of a hand rule, and a verified one it says nothing of (`mazeHandRuleReport.test.js`, the in-app row). */
export function handRuleReportRooms() {
    const rooms = Object.fromEntries([['looser', 'trap_shield_looser'], ['unverified', 'trap_false_verified'], ['unused', 'trap_priced_unused'], ['verified', 'trap_false_verified']]
        .map(([room, fixture]) => [room, structuredClone(HAND_RULE_FIXTURES[fixture].payload)]));
    rooms.unverified.hand_rules[0].rule = { rule: 'Or', children: Array.from({ length: 11 }, (_, i) => ({ rule: 'Has', args: { item_name: `Item ${i}` } })) };
    return rooms;
}

/** ⛓ …and REPORT's lines for them, in the approved words (⚖ the maintainer 9696ab76, 2026-12-11: S7b, S14, S4). */
export const HAND_RULE_REPORT_LINES = Object.freeze([
    '[hand_rule_looser] looser: hand rule "trap_rule" is LOOSER than the room (exported, tracked): exit "exit_0" holds under {Progressive Shield} and the room does not reach it',
    '[hand_rule_unverified] unverified: hand rule "trap_rule" in room "unverified" exported UNVERIFIED: too many items to check (more than 10) (11 items > 10)',
    '[hand_rule_unused] unused: hand rule "trap_rule" in room "unused" is not used: the feature it covers now has a derived rule (derived replaces hand).',
]);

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

/**
 * A PRICED open room (one pushable block), W×H, nine vertical walls each with a one-cell gap holding a rule gate (gate 0
 * counted: `Has(Key 0, 2)`, refused in a priced room), every gate covered by its own hand rule: axis 9, 768 inventories.
 * ⛓ lab-maze-export-worker: shared by `mazeHandRule.slow.test.js` and the in-app export-worker row (its export runs
 * long enough — seconds — to press REPORT and Cancel while it runs).
 */
export function heavyHandRuleRoom(W = 24, H = 16) {
    const tiles = new Array(W * H).fill(0);
    const obstacles = [];
    const obstacleLib = {};
    for (let k = 0; k < 9; k++) {
        const x = Math.floor(((k + 1) * W) / 11);
        for (let y = 0; y < H; y++) tiles[y * W + x] = 1;
        const gy = (k * 3) % H;
        tiles[gy * W + x] = 0;
        const id = `gate_${k}`;
        obstacles.push({ x, y: gy, id });
        obstacleLib[id] = { id, name: id, color: '#888888', clear_set_type: 'rule',
            clear_rule: { rule: 'Has', args: k === 0 ? { item_name: 'Key 0', count: 2 } : { item_name: `Key ${k}` } } };
    }
    return {
        width: W, height: H, tiles, entrance: { x: 0, y: 0 }, exits: [{ exit_id: 'exit_0', x: W - 1, y: H - 1, side: 'S' }],
        obstacles, obstacleLib, items: [{ x: W - 2, y: 0, id: 'loc_0' }], blocks: [{ x: 1, y: H - 2 }],
        hand_rules: obstacles.map((o, k) => ({ id: `gate_rule_${k}`, at: { x: o.x, y: o.y }, opens_from: null,
            covers: [{ lib: 'obstacleLib', id: o.id }], rule: obstacleLib[o.id].clear_rule })),
    };
}

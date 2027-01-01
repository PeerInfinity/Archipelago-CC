/**
 * The committed `seedling_playthrough_maze` preset and the certifier's named rows, SHARED by the two tiers that certify it:
 * `deriveLevelWorldLogic.slow.test.js` (native, every region: on every push) and `deriveLevelWorldLogic.train.test.js` (the
 * SCRIPTED tile definition on `SAMPLE`: on train pushes and dispatch). ⚖ the maintainer 2026-11-02 CI manual-only P3 split the two;
 * one copy of `SAMPLE` and the OPEN rows keeps them from drifting apart. The sample's history (which ruling added which
 * region, and what each costs scripted) is the slow file's header.
 */
import { readFileSync } from 'node:fs';
import { playthroughPermissiveLocations } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';

export const RULES = JSON.parse(readFileSync(
    new URL('../../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
export const ATLAS = JSON.parse(readFileSync(new URL('../../flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
export const SAMPLE = ['level_14', 'level_15__r1c5', 'level_15__r1c9', 'level_15__r6c8', 'level_16__r1c1', 'level_16__r4c21',
    'level_18__r1c1', 'level_18__r7c10', 'level_0__r7c6', 'level_19__r5c5', 'level_20__r1c4',
    'level_3__r0c4', 'level_8__r1c6', 'level_94__r2c16', 'level_12__r42c28', 'level_67__r3c2', 'level_28__r0c6', 'level_30__r0c4', 'level_32',
    // ⛓ rules-ap-chest-solid: L38 is two sub-regions (its one-sided AP chest, latched): both halves, so the sample keeps L38's press
    //   (r0c9) and now also certifies the chest's latch event (r8c9, its probe side)
    'level_38__r0c9', 'level_38__r8c9',
    'level_39__r25c9', 'level_40__r23c29', 'level_61__r0c10', 'level_63__r0c1', 'level_62', 'level_63__r10c2', 'level_58__r3c3', 'level_65__r0c8',
    'level_80__r0c2', 'level_71__r0c6', 'level_78__r0c2', 'level_101__r4c2'];
/**
 * The one OPEN row (⚖ 2026-10-29 "Land, name it; route to rules", session tile-primitives-sphere-order-8) was r6c9 → r10c2 derived
 * false: from the L65 pocket landing, L63 r0c1's east end is cut from its west by the DarkTrap at (4,6) and the spear block that jams
 * (5,6) (a block never enters an Enemy's tile, `PushableBlock.as:28`), so the world needs L61's press (L63 flag 1). ⛓ RULES
 * l63-pole-crossings closed it: the rules charge r6c9 -> r0c1 that flag too (`playthroughBlockCrossings`), and r10c2 now agrees. The
 * row left is its mirror, the ACCEPTED framing row (design-2): r6c9's world entrance is the L65 pocket cell (8,19), whose dark trap
 * (8,17) costs f7 (or the swing); the witness pushes the block (7,6) → (5,6), where it stops at the trap, and stands on (6,6), a cell
 * of the dead end (5,5)/(5,6)/(6,6) the partition gives r0c1 — per-cell ownership, which the game agrees with (the probe's
 * east-no-f1 tape halts the block on [5,6]). AP's crossing into r0c1 proper still costs f1.
 * ⛓ `OPEN_L63` is CLOSED (slice rules-checker-fixes, F2; ⚖ the maintainer 2026-12-20): the certifier's pairs read the FOOTHOLD
 * rule (`deriveLevelWorldLogic`'s `foothold`): r0c1 counts as reached only where one of its arrival cells is reachable inside it,
 * so the dead end (6,6) behind the parked block no longer counts. The pair is STRICTER from r6c9's fresh pocket arrival now (it
 * also costs f1, as AP's does from r6c9 proper), accepted by that arrival's unadmitted-fresh excuse. No problem row is left.
 */
/**
 * ⛓ `OPEN_ARM_PRIME` is CLOSED. It held the Wand-only reaches Rule K's ARM' (a per-ROW term) left open in the tiles, whose cut is
 * per CELL: the L78 r0c16 → r8c8 row left with r8c8 (tile-dead-prune), and L77 r18c6 → r15c6 agrees since tile-weapon-effect
 * stamps a LavaRunner's cut without the Wand, so the maze derivation stops a Wand-only player where the atlas does.
 */
/**
 * ⛓ `OPEN_L53` and `OPEN_L60` are CLOSED (session tile-encounter-kill-arms; ⚖ the maintainer 2026-11-10 "A: Encounter-lock kill arms
 * (Recommended)"). Both came from the maze derivation's model of a latched ENCOUNTER (kill-to-open) lock (`RockLock.as`: tSet -1
 * opens when `totalEnemies() == 0`), erring in opposite directions:
 *   - L53 `lock@144,208` (from session rules-l26-rocklock-pocket): the derivation fired its event from the L54 door pocket
 *     `level_53__r14c9`, where the room is never cleared (`puncher@136,96` is 120 px away, beyond its `runRange` 80, `Puncher.as:22`;
 *     game witness `probe-seedling-killlock-arms.mjs --only=53 --include-fired`: no arm alone writes `{53,2}`). LOOSER than the game.
 *   - L60 `lock@128,80` (from session rules-l60-l71-killlock): the rules price the pocket's entry `Or(<L60 flag 0>, Ghost Spear)`
 *     (the Spear's thrust kills the jellyfish ACROSS the shut lock; witness 49/49 + 30/30), and the maze world laid the latch
 *     knowing only its event. STRICTER than the rules.
 * The fix reads the rules' own side grades (`encounterLockSides`, via `playthroughEncounterLockOpeners`) onto the event as
 * `opens_from`: `deriveTileLogic.eventAdjacentCell` fires it only from a clears/across neighbour, and the projection's
 * `latchEntry` lays an across side's entry as `Or(event, arms)`. The same grades closed three hidden firings with no row of
 * their own (L18's and L26's pockets with any arm, L60's pocket with the Sword alone). The strings stay for the red-first mutants
 * in `encounterKillArms.test.js`, which strip the field and see each row come back.
 */
/**
 * ⛓ `OPEN_WALK_INS` (slice rules-checker-fixes, F3; ⚖ the maintainer 2026-12-20: a row the new checks reveal is REPORTED, not
 * fixed — no excuse, no rule change). Pricing a rooted member's own rows from each sibling root's walk-in shows seven LOOSER
 * rows (the maze reaches the target, the AP rule does not): five events the maze fires from the SIBLING's cells that AP binds
 * to the far member (L11/L25/L38 chests opened from the line under them, `Chest.as:61-65`; L101's pole struck from r4c9;
 * L60's lock opened by the Spear across it, the CLOSED_L60 grade below), and L16 r3c7 → L17 holding Fire, where the AP rule
 * names the rope-cut event the walk produces (the comparison judges AP at the bare point). AP is the stricter side in all seven.
 * The rows, their witnesses and their sources: the slice's report. Pinned here by name so a new one is a diff.
 * ⛓ rules-near-side-fixes Part 1 (⚖ the maintainer 2026-12-21 "Fix the maze"): the four CHEST rows are CLOSED. The game opens a
 * chest only from the line UNDER it (`APChest.as:75`; slice rules-strict-walkins: GAME NO from the near side, 2 pages + vanilla
 * each), so the maze was the wrong side: its chest event now carries `raised_from: 'S'` from the overlay's `chest` row
 * (`overlayOpeningSide`), and `eventAdjacentCell` raises it from the cell below only. Those walk-ins now derive L11 r0c2
 * `[[Swim]]` (round by the water to the cell below) and L25 r2c7 / r3c2 and L38 r0c9 `[]` (never), as AP binds them.
 * ⛓ rules-near-side-fixes Part 2 (⚖ the maintainer 2026-12-21 "All three"): the L60 and L101 rows are CLOSED the other way — the
 * game earns both events from the near side too (slice rules-strict-walkins: L60 from r5c9 with the Ghost Spear alone, tick 479;
 * L101 from r4c9 by one Spear thrust, tick 18), so the RULES gained a CREDIT there (`seedlingObstacleEvents.eventCreditAt`, the
 * same event item), and the certifier asks an event's row whether the walk reaches ANY of its places. L16 stays: a comparison
 * artefact (the AP rule names the rope-cut event the walk itself produces).
 * ⛓ rules-er-arrival-charges: that last row is CLOSED (the AP rule is free now), so none is left.
 */
export const OPEN_WALK_INS = Object.freeze([]);
/**
 * ⛓ `OPEN_TURN_ROUNDS` (slice rules-er-arrival-charges; ⚖ the maintainer 2026-12-21, L5 "No new tiles"): the AP rules free the
 * staircase arrival L12 → L5's water, because a player without the Swim is back out of the door before the drown
 * (`arrivalTurnsRound`). The certifier does not count that turn-round: it treats the arrival cell as shut, so it reports the
 * crossing as STRICTER rows. No check depends on it: the AP region it reaches gives nothing without the charge
 * (`unsealedTurnRounds` holds that on every compile). In PLAY the maze player steps back onto the stairs, as in the game.
 * ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): L17 → L16's armed lane was the other freed arrival, 16 rows here (one
 * per subset of the lane's items). L16's stairs stand outside the lane now, so those rows are CLOSED.
 * L12's one world asks its door from r13c6 and from each sibling's walk-in, at the smallest inventory that gets there.
 */
export const OPEN_TURN_ROUNDS = Object.freeze([
    'level_12__r13c6 → level_5__r1c1 holding []: derived false, atlas true',
    ...[
        ['r0c19', 'L12 flag 11: bosslock@112,192 cleared,Yellow Key'],
        ['r0c37', 'L12 flag 11: bosslock@112,192 cleared,L12 flag 4: bosslock@416,240 cleared,Red Key,Yellow Key'],
        ['r40c4', 'Fire,Green Key,L12 flag 11: bosslock@112,192 cleared,Yellow Key'],
        ['r42c28', 'Fire,L12 flag 11: bosslock@112,192 cleared,L12 flag 12: bosslock@32,864 cleared,L12 flag 4: bosslock@416,240 cleared,'
            + 'L12 flag 7: magicallock@32,864 cleared,Red Key,Wand,Yellow Key'],
        ['r43c21', 'L12 flag 10: shieldlocknorm@288,704 cleared,L12 flag 11: bosslock@112,192 cleared,Progressive Shield,Yellow Key'],
    ].map(([from, held]) => `level_12__r13c6 → level_5__r1c1 (walk-in from level_12__${from}) holding [${held}]: derived false, atlas true`),
]);
/**
 * ⛓ `OPEN_SAND_TRAPS` (slice rules-l8-weapon; ⚖ the maintainer 2026-12-31 "2A for now"): the AP rules ask for a weapon past the
 * live sand traps of L8 (south to north) and under L36's chest; the maze worlds have no sand traps and let everybody
 * through (`seedlingSandTrapCut.withoutSandTrapCuts`). LOOSER rows, AP the stricter side; they close when the maze gets the traps.
 */
export const OPEN_SAND_TRAPS = Object.freeze([
    'level_36 @ Level 036 - Chest (landing 2,7) holding []: derived true, atlas false',
    'level_8__r1c6 → level_7 (walk-in from level_8__r6c6) holding []: derived true, atlas false',
    'level_8__r6c6 → level_8__r1c6 holding []: derived true, atlas false',
]);
/**
 * ⛓ `OPEN_DRILLS` (slice rules-l88-drill; ⚖ the maintainer 2027-01-01, and "2A for now" as above): the same for the drills of L28's
 * top left part (its rope too), L88 and L91. The maze worlds have no drills.
 */
export const OPEN_DRILLS = Object.freeze([
    'level_28__r0c6 @ L28 flag 0: rope@160,64 cleared (walk-in from level_28__r6c0) holding [Fire]: derived true, atlas false',
    'level_28__r0c6 @ L28 flag 0: rope@160,64 cleared holding [Fire]: derived true, atlas false',
    'level_28__r0c6 → level_25__r7c6 (walk-in from level_28__r6c0) holding []: derived true, atlas false',
    'level_28__r0c6 → level_28__r6c0 holding []: derived true, atlas false',
    'level_28__r6c0 → level_26__r13c8 (walk-in from level_28__r0c6) holding []: derived true, atlas false',
    'level_28__r6c0 → level_28__r0c6 holding []: derived true, atlas false',
    'level_88__r0c2 → level_87__r1c3 (walk-in from level_88__r9c7) holding []: derived true, atlas false',
    'level_88__r0c2 → level_88__r9c7 holding []: derived true, atlas false',
    'level_88__r9c7 → level_12__r0c19 (walk-in from level_88__r0c2) holding []: derived true, atlas false',
    'level_88__r9c7 → level_88__r0c2 holding []: derived true, atlas false',
    'level_91__r1c9 → level_91__r4c1 holding []: derived true, atlas false',
    'level_91__r1c9 → level_92__r4c2 (walk-in from level_91__r4c1) holding []: derived true, atlas false',
    'level_91__r4c1 → level_89__r1c10 (walk-in from level_91__r1c9) holding [Progressive Swim]: derived true, atlas false',
    'level_91__r4c1 → level_91__r1c9 holding []: derived true, atlas false',
]);
/** Every row the preset's certifier reports today, by name: a test filters this to the regions it certifies. */
export const OPEN_ROWS = Object.freeze([...OPEN_WALK_INS, ...OPEN_TURN_ROUNDS, ...OPEN_SAND_TRAPS, ...OPEN_DRILLS]);
export const CLOSED_L53 = 'level_53__r9c10 @ L53 flag 2: lock@144,208 cleared (from level_53__r14c9) holding [Ghost Spear]: derived true, atlas false';
export const CLOSED_L60 = 'level_60__r5c9 → level_60__r5c0 holding [Ghost Spear,Progressive Swim]: derived false, atlas true';
/**
 * ⛓ The second OPEN row, `OPEN_L3_L111` (⚖ user 2026-10-31, session tile-primitives-sphere-order-12: "Going from L3 to L111 requires
 * swim, and the rules should model that"), is GONE: `level_3__r0c4 → level_111 holding [Ghost Spear,Ghost Sword Fusion,Progressive
 * Sword]: derived false, atlas true` closed when ⛓ RULES rules-certifier-tail landed (⚖ 2026-11-02 "Yes, land it"). A door now costs
 * what EVERY way onto its tile pays (`chargeNecessaryApproaches`), and the only way onto L3's teleporter (0,4) is the water at (1,4),
 * so the rules charge the Swim the world always did. Its pin and both expectations were removed with it. (⛓ rules-l3-west-shift,
 * ⚖ the maintainer 2026-12-23: the exit stands on floor of its own now, level_3__r4c0, and the water is charged on the way into it.)
 */
export const PERMISSIVE = playthroughPermissiveLocations();

/**
 * ⛓ L40'S THREE LATCHES (session tile-latch-prune measured them; session tile-lay-l40-latches LAYS them from the data —
 * `seedlingAtlasAnalysis.seedlingLevelEntities` from the rules' in-room press events). Read from the game's three in-level
 * ButtonRooms and the wandlocks each opens, by GROUP (the ButtonRoom's `tset`). ⛔ Not an input: the producer never reads it.
 * `latchSandwich.test.js` asserts the committed payload lays exactly these (a literal only ever CHECKS).
 */
export const L40_LATCHES = Object.freeze({
    0: { button: [17, 13], locks: [[13, 8], [13, 9], [13, 10]] },
    1: { button: [10, 8], locks: [[11, 5], [11, 13]] },
    3: { button: [55, 48], locks: [[30, 35]] },
});
/** L20's one laid latch (session tile-rules-automation-r-a4b): the ButtonRoom behind the ShieldLock and the lock it opens. A literal that only CHECKS the producer. */
export const L20_LATCHES = Object.freeze({
    0: { button: [12, 1], locks: [[2, 5]] },
});
/** L40's AP regions, read off the committed atlas (⛓ R-A5: was a literal list of five; L40's wand locks now split it into seven). */
export const L40_REGIONS = ATLAS.regions.find((r) => r.region_id === 'level_40').subgraph.sub_regions.map((c) => `level_40__${c}`);

/**
 * The latches a payload LAYS, by group: `{<group>: {button: [x, y], locks: [[x, y]…], event}}` — each latching button
 * (`buttonLib.<id>.latch`) and the doors its held token clears. Read off the payload, for the equality pin.
 */
export function payloadLatches(payload) {
    const out = {};
    for (const [id, entry] of Object.entries(payload.buttonLib ?? {})) {
        if (!entry.latch) continue;
        const group = id.replace(/^button_/, '');
        const cells = (payload.buttons ?? []).filter((b) => b.id === id).map((b) => [b.x, b.y]);
        const locks = (payload.obstacles ?? []).filter((o) => (payload.obstacleLib?.[o.id]?.clear_set ?? []).some((c) => c.includes(entry.holds)))
            .map((o) => [o.x, o.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        out[group] = { button: cells.length === 1 ? cells[0] : cells, locks, event: entry.latch.event };
    }
    return out;
}

/**
 * Every latch UNLAID (the sandwich pins' "not laid" arm, no level named): each latching button, its entry, and the doors on
 * its held token are removed, which leaves those cells the plain floor the grid has them as (the overlay rules a latched
 * group's locks open). Returns a deep copy of `rules`.
 */
export function unlayLatches(rules = RULES) {
    const r = structuredClone(rules);
    for (const sc of Object.values(r.preset_sidecars['1'])) {
        const p = sc.playable_payload;
        if (!p?.buttonLib) continue;
        const latched = Object.entries(p.buttonLib).filter(([, e]) => e.latch);
        if (latched.length === 0) continue;
        const tokens = new Set(latched.map(([, e]) => e.holds));
        const ids = new Set(latched.map(([id]) => id));
        const doors = new Set(Object.entries(p.obstacleLib ?? {})
            .filter(([, o]) => (o.clear_set ?? []).some((c) => c.some((t) => tokens.has(t)))).map(([id]) => id));
        p.buttons = p.buttons.filter((b) => !ids.has(b.id));
        for (const id of ids) delete p.buttonLib[id];
        p.obstacles = p.obstacles.filter((o) => !doors.has(o.id));
        for (const id of doors) delete p.obstacleLib[id];
        if (p.buttons.length === 0) { delete p.buttons; delete p.buttonLib; }
    }
    return r;
}

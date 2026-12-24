/**
 * mazeRoom/mazeFeatureEditHalf — **THE MAZE'S EDIT HALF OF EVERY FEATURE CONCEPT** (content sets C0; ⚖ the user
 * 2026-12-05 R4 "Maze edit half + labels", R5 "Maze-native first").
 *
 * One entry per feature concept (`procgenCore/featureConcepts.js`): the payload records it lives in (`fields`), the
 * engine primitive it configures (`primitive`, which this file NAMES and never edits), its link-wire role, whether
 * it claims cells, and the editor slots a later slice fills (`pending`). The contract is
 * `procgenCore/editHalf.assertEditHalf`; the registry entry carries this as `featureRealisations`.
 *
 * C0 DECLARED and migrated nothing: the lab palette, edit ops, capture, link wires, validator and renderer legend
 * keep their own code until the slice named in each `pending` reads them from here (F3–F9 tools and ops, by feature
 * group). ⛓ F4 filled its five halves' tool, ops and format, and declared the tool and ops F3 had built for its two
 * (and `entry_gate`'s format, the engine's own check). ⛓ F5 filled held_door, button, latching_button,
 * one_sided_lock, arrow_trap and pulser. ⛓ F6 filled block_sink, and lava_pull (lab-maze-pull-tool). A filled slot names its code, `{modules: {<module>: [<export>, …]}}`, resolved by the contract.
 * ⛓ F8 filled rule_gate.
 * ⛓ DRAW-FILL-1: every `draw` slot is filled from lab slice F2's table (`mazeLabFeatureDraw.FEATURE_DRAW`, keyed by
 * these ids): `byWorld` for what `mazeRoomRender.drawWorld` draws, `byLab(fn)` for an F2 export drawn by the lab-only
 * pass `drawLabFeatures`, and `onCell: false` (with the export that shows it instead) for a feature drawn on no cell.
 * The test holds the two tables equal, both ways (same ids, same function). DECLARED only: nothing reads `draw` to draw.
 * ⛓ C0-FMT: `interior_exit.format` is filled with what lab slice F1 built (the capture writes `interior_exits`, the
 * entry's content check and the library validator hold it, the schema declares it). F1 delivered interior_exit ONLY;
 * any other feature's format rule lands with its tool slice, so its `pending.format` names that slice.
 *
 * The `fields` are pinned EXACTLY, both ways, to the record keys the committed Seedling-derived maze rooms carry
 * (`mazeFeatureEditHalf.test.js`, measured from the presets at test time), together with `MAZE_BASE_PAYLOAD_FIELDS`.
 *
 * ⛔ PLAIN DATA, NO IMPORTS: the registry entry (`mazeRoomLibrary.js`) imports this, so it must not pull the feature
 * table, the contract or the engine into the planner's import closure (`featureConcepts.test.js` pins that). The
 * concept ids and engine names here are checked by the test, against the real tables and the real engine.
 */

const freeze = (o) => Object.freeze(o);
const claim = (c) => freeze({ ...c, keys: freeze([...c.keys]) });
/* ⛓ F1 delivered interior_exit only; any other feature's format rule lands with its tool slice. */
const pendingTools = (tools, filled) => freeze(Object.fromEntries(
    Object.entries({ tool: tools, ops: tools, draw: 'F2', format: tools }).filter(([slot]) => !filled.includes(slot)),
));
/* ⛓ DRAW-FILL-1: the two shapes of a drawn `draw` slot (F2's `{by: 'drawWorld'}` and `{by: '<lab export>'}`). */
const byWorld = { modules: { mazeRoomRender: ['drawWorld'] } };
const byLab = (fn) => ({ modules: { mazeLabFeatureDraw: [fn, 'drawLabFeatures'] } });
/* ⛓ F4 lab-maze-strike-family: the tool slots. F3's and F4's tools are one box of the lab (`mazeLabFeatureTools`). */
const byFeatureTool = { modules: { mazeLabFeatureTools: ['createLabFeatureTool'] } };
const byStrikeTool = { modules: { mazeLabStrikeTools: ['createLabStrikeTool'], mazeLabFeatureTools: ['createLabFeatureTool'] } };
/* ⛓ F5 lab-maze-mechanisms: buttons, signal doors, one-sided locks, arrow traps and pulsers. */
const byMechanismTool = { modules: { mazeLabMechanismTools: ['createLabMechanismTool'], mazeLabFeatureTools: ['createLabFeatureTool'] } };
/* ⛓ F6 lab-maze-hazards: places where blocks sink and traps that pull you in. */
const byHazardTool = { modules: { mazeLabHazardTools: ['createLabHazardTool'], mazeLabFeatureTools: ['createLabFeatureTool'] } };
/* ⛓ F8 lab-maze-rule-locks: a lock with its own rule. Its checks run at the press: no half-made rule reaches the room. */
const byRuleLockTool = { modules: { mazeLabRuleLockTools: ['createLabRuleLockTool'], mazeLabFeatureTools: ['createLabFeatureTool'] } };
const ruleLockFormat = { modules: { mazeRuleLocks: ['ruleProblem', 'ruleLockRefusal'] } };
/* ⛓ the check a save runs on them, for what the engine's loader accepts silently. */
const mechanismFormat = { modules: { mazeMechanisms: ['mechanismProblems'] } };
/* ⛓ F6 lab-maze-pull-tool: the check that really runs on a trap that pulls you in — every finished press asks the loader of the place
 * the room belongs to (`mazePressRefusal`), whose `checkPulls` refuses what the tool must never make. */
const pullFormat = { modules: { mazePressRefusal: ['roomLoadError', 'setRoomLoadError'] } };
/* ⛓ the check a save runs on a strike feature, for what the engine's loader accepts silently. */
const strikeFormat = { modules: { mazeStrikeFeatures: ['strikeFeatureProblem'] } };
/* ⛓ lab-moving-hazards: moving hazards. Their format check is the export's own (`readableHazards`). */
const byMovingHazardTool = { modules: { mazeLabMovingHazardTool: ['createLabMovingHazardTool'], mazeLabFeatureTools: ['createLabFeatureTool'] } };
const freezeSlot = (v) => (v === null ? null : freeze({ ...v, modules: freeze(Object.fromEntries(
    Object.entries(v.modules).map(([m, names]) => [m, freeze([...names])]))) }));

/**
 * ⛓ One edit half. `tools` is the slice that adds its palette tool and edit ops (the features plan § 6: F3 exits +
 * entry gates, F4 the strike family, F5 mechanisms, F6 sinks and pulls, F9 moving hazards).
 */
const half = ({ fields, tile, exports, runtime, none, linkRole = null, claimsCells, derivation, tools, tool = null, ops = [], format = null, draw = null }) => freeze({
    fields: freeze(fields.map(claim)),
    primitive: freeze({
        tile, exports: freeze([...exports]),
        ...(runtime ? { runtime: freeze({ module: runtime.module, exports: freeze([...runtime.exports]) }) } : {}),
        ...(none ? { none } : {}),
    }),
    linkRole,
    claimsCells,
    tool: freezeSlot(tool),
    ops: freeze([...ops]),
    draw: freezeSlot(draw),
    format: freezeSlot(format),
    pending: pendingTools(tools, [
        ...Object.entries({ tool, format, draw }).filter(([, v]) => v !== null).map(([slot]) => slot), ...(ops.length > 0 ? ['ops'] : []),
    ]),
    derivation,
});

const kindIs = (k) => (e) => e.kind === k;

/**
 * ⛓ The payload fields (and record keys) that belong to NO feature: the room itself. `records` are containers whose
 * record keys the census pin checks; `opaque` are fields it checks by name only.
 */
export const MAZE_BASE_PAYLOAD_FIELDS = freeze({
    /* ⛓ seedling-maze-mana1 (⚖ the maintainer 2026-12-23, bf71e608): the Seedling playthrough maze's steps cost mana in Loop
     * mode only (`loopModeMana`), priced per step by `longestShortestPath`; the room's own pricing, no feature's. */
    opaque: freeze(['tiles', 'width', 'height', 'tile_size', 'entrance', 'origin', 'level', 'atlas_region', 'atlas_sub_region', 'shared_world',
        'loopModeMana', 'longestShortestPath']),
    records: freeze([
        claim({ field: 'items', keys: ['x', 'y', 'id', 'locationName'] }),
        claim({ field: 'obstacles', keys: ['x', 'y', 'id'] }),
        /* ⛓ shared by every library obstacle: its identity and colour, the event that opens it (`opened_by`), and the
         * Seedling preset's mark "the game saves this, and it has no event" (`memory`, `mazeObstacleMemory.js`: on rocks
         * and on a chest's side gates; no lab room ever carries it). */
        claim({ lib: 'obstacleLib', keys: ['id', 'name', 'color', 'opened_by', 'memory'] }),
        /* ⛓ lab-maze-hand-rules F7 (⚖ the maintainer R8, 9696ab76): a room's hand-entered lock rules — the room's own data, no
         * feature's. Top-level record keys only; the rest is `mazeHandRule.handRuleShapeErrors`'. */
        claim({ field: 'hand_rules', keys: ['id', 'at', 'opens_from', 'covers', 'rule', 'checked'] }),
    ]),
    /* ⛓ Declared, and held ABSENT from every committed preset by the census test (a Seedling-derived room never carries
     * one): the day a producer writes one, the pin names it. Not `MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS` — that list
     * means "a feature claims it". */
    absentFromCensus: freeze(['hand_rules']),
});

/** ⛓⛓⛓ **THE MAZE'S `featureRealisations`.** */
export const MAZE_FEATURE_REALISATIONS = freeze({
    interior_exit: half({
        fields: [{
            field: 'exits',
            keys: ['exit_id', 'x', 'y', 'side', 'exitName', 'targetRegion', 'targetExitId', 'isTeleporter', 'atlas_exit_id', 'arrivalTile'],
            match: (e) => e.side === null,
        }],
        tile: 'cell', exports: ['getExitAt'], claimsCells: true, derivation: 'interior_exit', tools: 'F3',
        tool: byFeatureTool, ops: ['setExit', 'clearExit'],
        draw: byWorld,
        /* ⛓ F1 lab-maze-interior-exits (⚖ the maintainer R3): the capture writes the count of side-null exits as
         * `interior_exits` (edge sides only in `exit_sides`), the tile entry's content check holds it equal to the
         * payload, the library validator and `region-library.schema.json` declare it. The test resolves every name. */
        format: {
            modules: {
                mazeLibraryEntry: ['captureTileGridLibraryEntry', 'interiorExitCount', 'validateTileGridLibraryEntry'],
                regionLibraryValidator: ['validateRegionLibrary'],
            },
            schemaField: 'interior_exits',
        },
    }),
    entry_gate: half({
        fields: [{ field: 'entry_gates', keys: ['x', 'y', 'dir', 'gate'] }],
        tile: 'cell', exports: ['checkEntryGates'], claimsCells: true, derivation: 'entry_gate', tools: 'F3',
        tool: byFeatureTool, ops: ['setEntryGate', 'clearEntryGate'], format: { modules: { mazeRoomEngine: ['checkEntryGates'] } },
        draw: byLab('drawEntryGates'),
    }),
    rule_gate: half({
        /* ⛓ a lab-made lock's own entry gates (`lock_N_side`) are `rule` records too, so this half claims them; the lock tool
         * (F5) makes them, not F8. */
        fields: [{ lib: 'obstacleLib', keys: ['clear_set_type', 'clear_rule', 'display'], match: (e) => e.clear_set_type === 'rule' && e.kind === undefined }],
        tile: 'cell', exports: ['extractPathsAndObstacles'], claimsCells: false, derivation: 'rule_gate', tools: 'F8',
        tool: byRuleLockTool, ops: ['setRuleLock'], format: ruleLockFormat,
        draw: byWorld,
    }),
    held_door: half({
        fields: [{ lib: 'obstacleLib', keys: ['kind', 'clear_set'], match: kindIs('door') }],
        tile: 'cell', exports: ['isFloor'], linkRole: 'responder', claimsCells: false, derivation: 'held_door', tools: 'F5',
        tool: byMechanismTool, ops: ['setSignalDoor'], format: mechanismFormat,
        draw: byWorld,
    }),
    breakable_rock: half({
        fields: [{ lib: 'obstacleLib', keys: ['kind', 'clear_set', 'struck_by', 'struck_from', 'at'], match: kindIs('rock') }],
        tile: 'cell', exports: ['checkActionLib', 'strikeTargets', 'stanceStrikes'], claimsCells: true, derivation: 'breakable_rock', tools: 'F4',
        tool: byStrikeTool, ops: ['setStruck', 'setStance', 'clearStance', 'setStruckBy'], format: strikeFormat,
        draw: byWorld,
    }),
    light_pole: half({
        fields: [{
            lib: 'obstacleLib',
            keys: ['kind', 'clear_set', 'struck_by', 'struck_from', 'at', 'activates', 'event', 'side'],
            match: kindIs('pole'),
        }],
        tile: 'rope', exports: ['ropeLatch', 'stanceStrikes'], linkRole: 'both', claimsCells: true, derivation: 'light_pole', tools: 'F4',
        tool: byStrikeTool, ops: ['setStruck', 'setStance', 'clearStance', 'setStruckBy'], format: strikeFormat,
        draw: byWorld,
    }),
    rope: half({
        fields: [{ lib: 'obstacleLib', keys: ['kind', 'clear_set', 'struck_by', 'at', 'activates', 'event'], match: kindIs('rope') }],
        tile: 'rope', exports: ['ropeLatch'], linkRole: 'both', claimsCells: true, derivation: 'rope', tools: 'F4',
        tool: byStrikeTool, ops: ['setStruck', 'setStruckBy'], format: strikeFormat,
        draw: byWorld,
    }),
    one_sided_lock: half({
        fields: [{
            lib: 'obstacleLib',
            /* ⛓ each entry `{name, side, probe?, opens_from?, raised_from?, rule?, local?}`; `raised_from` (the AP chest's one
             * opening side) marks no lock, so it does not match here; `local`: a name of the room's own, no AP event
             * (a placed library room's, `mazeLibraryEntry.withoutEventNames`, or a lock made in the maze lab,
             * `mazeMechanisms`). */
            keys: ['events'],
            match: (e) => Array.isArray(e.events) && e.events.some((ev) => ev?.probe !== undefined || ev?.opens_from !== undefined),
        }],
        tile: 'lock', exports: ['sidedOpeners'], claimsCells: false, derivation: 'one_sided_lock', tools: 'F5',
        tool: byMechanismTool, ops: ['setSidedLock'], format: mechanismFormat,
        draw: byWorld,
    }),
    strike_action: half({
        fields: [{ lib: 'action_lib', keys: ['item', 'primitive', 'condition', 'key', 'footprint', 'rule'] }],
        tile: null, exports: ['checkActionLib', 'actionItems', 'useInput'], claimsCells: false, derivation: 'strike_action', tools: 'F4',
        tool: byStrikeTool, ops: ['setStrikeItem'], format: strikeFormat,
        draw: { modules: { mazeLabFeatureDraw: ['strikeLegendOf'] }, onCell: false },
    }),
    button: half({
        fields: [{ field: 'buttons', keys: ['x', 'y', 'id'] }, { lib: 'buttonLib', keys: ['kind', 'holds'] }],
        tile: 'button', exports: ['checkButtonLib'], linkRole: 'presser', claimsCells: true, derivation: 'button', tools: 'F5',
        tool: byMechanismTool, ops: ['setMechButton'], format: mechanismFormat,
        draw: byWorld,
    }),
    latching_button: half({
        fields: [{ lib: 'buttonLib', keys: ['latch'], match: (e) => e.latch !== undefined }],
        tile: 'button', exports: ['latchCells', 'checkButtonLib'], linkRole: 'presser', claimsCells: false, derivation: 'latching_button', tools: 'F5',
        tool: byMechanismTool, ops: ['setMechButton'], format: mechanismFormat,
        draw: byWorld,
    }),
    block_kind: half({
        fields: [{ field: 'blocks', keys: ['x', 'y', 'kind'] }, { lib: 'block_lib', keys: ['walk', 'struck_by'] }],
        tile: 'block', exports: ['checkBlockLib'], claimsCells: true, derivation: 'block_kind', tools: 'F4',
        tool: byStrikeTool, ops: ['setBlockKind'], format: { modules: { mazeRoomEngine: ['checkBlockLib'] } },
        draw: byWorld,
    }),
    block_sink: half({
        fields: [{ field: 'block_sinks', keys: ['x', 'y'] }],
        tile: 'block', exports: ['checkBlockSinks', 'sinksBlock'], claimsCells: true, derivation: 'block_sink', tools: 'F6',
        tool: byHazardTool, ops: ['toggleSink'], format: { modules: { mazeRoomEngine: ['checkBlockSinks'] } },
        draw: byWorld,
    }),
    arrow_trap: half({
        fields: [{ field: 'traps', keys: ['x', 'y', 'id', 'label', 'lane'] }, { lib: 'trapLib', keys: ['kind', 'name', 'active', 'fires'] }],
        tile: 'trap', exports: ['checkTraps', 'armedTrapAt'], linkRole: 'responder', claimsCells: true, derivation: 'arrow_trap', tools: 'F5',
        tool: byMechanismTool, ops: ['setArrowTrap', 'toggleLane'], format: mechanismFormat,
        draw: byWorld,
    }),
    lava_pull: half({
        fields: [
            { field: 'pulls', keys: ['x', 'y', 'from', 'gate', 'passes', 'range', 'yields'] },
            { lib: 'obstacleLib', keys: ['kind', 'clear_set_type', 'clear_rule'], match: kindIs('pull') },
        ],
        tile: 'pull', exports: ['checkPulls', 'pullCatching'], claimsCells: true, derivation: 'lava_pull', tools: 'F6',
        tool: byHazardTool, ops: ['setPull', 'togglePull'], format: pullFormat,
        draw: byWorld,
    }),
    pulser: half({
        fields: [{ field: 'pulsers', keys: ['x', 'y', 'token', 'reach'] }],
        tile: 'pulser', exports: ['checkPulsers'], linkRole: 'responder', claimsCells: true, derivation: 'pulser', tools: 'F5',
        tool: byMechanismTool, ops: ['setPulser', 'toggleReach'], format: mechanismFormat,
        draw: byWorld,
    }),
    moving_hazard: half({
        fields: [{ field: 'hazards', keys: ['shape', 'length', 'tiles', 'cycleLength'] }],
        /* ⛓ `step` and the rule extractor never read them; PLAY applies them (`hazardRuntime`: a move into a hazard is
         * a no-op, no valid action sends the player back to the entrance; the autopather plans around them). */
        tile: null, exports: [], runtime: { module: 'hazardRuntime', exports: ['validateMove', 'tickHazards', 'hasAnyValidMove'] },
        claimsCells: true, derivation: 'moving_hazard', tools: 'F9',
        tool: byMovingHazardTool, ops: ['setMovingHazard'], format: { modules: { mazeHazardRule: ['readableHazards'] } },
        draw: byWorld,
    }),
});

/**
 * ⛓ The payload containers a feature claims that NO Seedling-derived room carries today: declared from the engine's
 * deserializer (`pulsers`, `hazards`), and held absent from the census by the test, so the day a producer writes one
 * the pin names it.
 */
export const MAZE_FEATURE_FIELDS_ABSENT_FROM_CENSUS = freeze(['pulsers', 'hazards']);

/**
 * seedlingDemo/solverEnvChannel — **THE PAGE'S CHANNEL FOR THE SOLVER'S OFF SWITCHES** (⛓⛓ SEEDLING HAMMER-PHASE
 * CPWIT; measurement only).
 *
 * The solver's switches are read from `globalThis.process?.env?.SEEDLING_*` when their module loads (`solverBot.js`'s
 * `CHOOSER_PAIR`, `contactFidelity.js`'s set, …). The page's solve worker has no `process`, so before this channel a
 * switch could be turned on only in a node process, and every hammer switch (OPP, CPAIR, ICEST, LWEIGH) shipped
 * node-witnessed only. This channel sets those SAME env names in the solve worker, for one page load:
 *
 *   page URL   `?seedlingSolverEnv=SEEDLING_CHOOSER_PAIR=1;SEEDLING_CHOOSER_PAIR_SIZE=3` (entries `NAME=VALUE`, `;`
 *              between them; a value may hold commas, e.g. `SEEDLING_CONTACT_FIDELITY=a,b`)
 *   → the page's solve service (`jsRuntimeSolveService`'s default worker, `jsRuntimePage`'s) builds its worker URL
 *     with the CANONICAL spec in the same param (`solveWorkerUrl`);
 *   → the worker's FIRST import (`solverEnvShim.js`) reads it off `self.location` and installs
 *     `globalThis.process = {env}` before any solver module is evaluated, so every `SEEDLING_*` read sees it;
 *   → every answer the worker posts carries `solverEnv` (the canonical spec it installed), and so does its plan.
 *
 * ⛔ It defaults to NOTHING: no param → the worker URL is today's, no shim is installed, no answer is stamped
 * (byte-identical). ⛔ It is per page load and never persisted: a URL param (a probe's or sweep's input), never a
 * setting. ⛔ The WORKER only: the page's main-thread module copies keep their defaults (the game, not the page's
 * model, is the judge of a played plan) — ONE exception, a goal-MAPPER switch read through `pageSolverEnvSwitchOn`
 * (today `SEEDLING_TALK_CLEAR_GOAL`, and `SEEDLING_ROCKLOCK_KILL` for its mapper row — ROCKLOCK-MAPPER; `SEEDLING_FRONTIER_DOOR_RETRY`, its opt-out twin, for the page's `laterAsk` mark): the mapper runs on the main thread before any worker is asked. ⛔ A key whose module has its own request stamp (`contactFidelity`,
 * `killLockBodies`, `axeDodgeAskPerPreview`, `dashOnlyWindow`, `dashShape`) is overridden by that stamp when the
 * page sends one; at the panel's defaults it sends none.
 *
 * THE ONE TABLE: `SOLVER_ENV_NAMES` is every `SEEDLING_*` name a module in the worker's static import closure reads
 * (`solverEnvChannel.test.js` holds the two equal, so a new switch is one line here and needs no new plumbing). A name
 * outside it refuses BY NAME, on the page side before a worker is built and in the worker itself.
 */

/** The URL param (page and worker URL alike). */
export const SOLVER_ENV_PARAM = 'seedlingSolverEnv';

/** Every `SEEDLING_*` env name the solve worker's modules read (sorted). */
export const SOLVER_ENV_NAMES = Object.freeze([
    'SEEDLING_APITEM_START_WAIT', 'SEEDLING_APPROACH_CIRCLE', 'SEEDLING_APPROACH_DOOR', 'SEEDLING_APPROACH_SAME_HIT', 'SEEDLING_AP_CHEST_ITEM', 'SEEDLING_AP_REPORT_BOSSES', 'SEEDLING_ARMED_BUTTON_ROUTE', 'SEEDLING_ARRIVAL_BUTTON_ARM',
    'SEEDLING_ARROW_LANE_CROSSING', 'SEEDLING_ARROW_LANE_WALLS', 'SEEDLING_ARROW_TRAP_BLOCK_LAG', 'SEEDLING_AWAKE_BOSS_FIRST', 'SEEDLING_AXE_DODGE_ASK_PER_PREVIEW', 'SEEDLING_AXE_DOORSTEP_KEEP', 'SEEDLING_AXE_GATE_TRANSIT', 'SEEDLING_AXE_HUB_HUG', 'SEEDLING_AXE_PARTIAL_STALL',
    'SEEDLING_AXE_PRICED_CROSSING', 'SEEDLING_AXE_TIMING_RUNG', 'SEEDLING_AXE_TIMING_SWORD_SWAP', 'SEEDLING_AXE_TURN_SIDE', 'SEEDLING_AXIS_STRIKE', 'SEEDLING_BAIT_AFTER_KILL', 'SEEDLING_BAIT_ALIGN_SAFE_MEMO',
    'SEEDLING_BAIT_ALL_CHASERS', 'SEEDLING_BAIT_COMPONENT_MEMO', 'SEEDLING_BAIT_FORECAST', 'SEEDLING_BAIT_PARKED_TAIL', 'SEEDLING_BAIT_TARGET_GONE',
    'SEEDLING_BEAMTOWER_BEAM_HIT', 'SEEDLING_BEAMTOWER_DRIFT', 'SEEDLING_BEAM_LANE_WALK', 'SEEDLING_BEAM_WALL_LANE', 'SEEDLING_BLOCK_PRESSES_FALL_ROCK_BUTTON_SAME_FRAME', 'SEEDLING_BLOCK_STOPS_ON_OTHER_ENEMIES', 'SEEDLING_BLOCK_STOPS_ON_SAND_TRAP', 'SEEDLING_BLOCK_SWEEP_BODIES',
    'SEEDLING_BOB_ARENA_ROCK_CLEAR', 'SEEDLING_BOMB_BLAST_BODY', 'SEEDLING_BOMB_PHASE_WAIT', 'SEEDLING_BRIDGE_OPEN_STRAY',
    'SEEDLING_BULB_KNOCKBACK_REACH', 'SEEDLING_BULB_SHOVE',
    'SEEDLING_BUTTON_FALL_RELEASE_STEP', 'SEEDLING_CEREMONY_PRESS_FORECAST', 'SEEDLING_CEREMONY_SHOVE',
    'SEEDLING_CEREMONY_WALK_HANDOFF',
    'SEEDLING_CHASER_ORBIT_FIRST', 'SEEDLING_CHASER_ORBIT_KILL', 'SEEDLING_CHASER_PASS', 'SEEDLING_CHASER_SPINNER_WALLS', 'SEEDLING_CHASER_STAGED_HUNT',
    'SEEDLING_CHEST_BODY_PLACEMENT_PROBE', 'SEEDLING_CHEST_COVER_FENCEPOST', 'SEEDLING_CHEST_LEG_DELTA',
    'SEEDLING_CHEST_PROBE_LINE_END',
    'SEEDLING_CHEST_SEAL_REMOVAL', 'SEEDLING_CHOOSER_CUT', 'SEEDLING_CHOOSER_HIT_SOURCES',
    'SEEDLING_CHOOSER_HIT_SOURCES_MODE', 'SEEDLING_CHOOSER_PAIR', 'SEEDLING_CHOOSER_PAIR_SIZE',
    'SEEDLING_CLEARTAG_CHAIN', 'SEEDLING_CLEARTAG_STAND', 'SEEDLING_CLOSE_IN', 'SEEDLING_COLLECT_SPAN_AIM',
    'SEEDLING_CONTACT_FIDELITY', 'SEEDLING_CORNER_SMOOTH', 'SEEDLING_CORPSE_BUMP_REST_READ', 'SEEDLING_CORPSE_BUMP_WEIGH',
    'SEEDLING_CORPSE_IS_GONE', 'SEEDLING_CORRIDOR_BODY_PRICING', 'SEEDLING_CORRIDOR_FORECAST_MEMO', 'SEEDLING_COVERED_GOAL_REFUSAL', 'SEEDLING_COVER_HELD_FADE',
    'SEEDLING_COVER_WEIGH_REFINE', 'SEEDLING_CRUSHER_BAIT', 'SEEDLING_CRUSHER_BAIT_PRESS_GOAL', 'SEEDLING_CRUSHER_JAM_AWARE', 'SEEDLING_CRUSHER_PASS',
    'SEEDLING_DARK_SUIT_BOSS_RETALIATION', 'SEEDLING_DARK_SUIT_STATIC_RETALIATION',
    'SEEDLING_DASH_CALM_LEG', 'SEEDLING_DASH_CERT_SIGHT', 'SEEDLING_DASH_DOOR_CHECK', 'SEEDLING_DASH_KEEP_PARTIAL', 'SEEDLING_DASH_LEG_PRECHECK', 'SEEDLING_DASH_LEG_STOP',
    'SEEDLING_DASH_NEAR', 'SEEDLING_DASH_NO_SWING_PREFIX', 'SEEDLING_DASH_ONLY_WINDOW', 'SEEDLING_DASH_RESUME', 'SEEDLING_DASH_SPINNER_FORECAST',
    'SEEDLING_DASH_STAND_SIGHT', 'SEEDLING_DASH_STAND_WHOLE', 'SEEDLING_DASH_WINDOW_REFILL', 'SEEDLING_DEAD_FRAME_RESPONDER_STEP', 'SEEDLING_DEAD_TURRET_NO_RANGE', 'SEEDLING_DECLINE_IDLE_REASK', 'SEEDLING_DETOUR_LAZY_VIAS', 'SEEDLING_DETOUR_VIA_BOUND', 'SEEDLING_DIALOGUE_FRAME_FREEZE', 'SEEDLING_DRILL_EXIT_PASS', 'SEEDLING_DRILL_KILL_ARM', 'SEEDLING_DRILL_KILL_FIRST',
    'SEEDLING_DRILL_MIXED_ROOMS', 'SEEDLING_DRILL_PASS_CHASER_KILL', 'SEEDLING_DRILL_SIGHT_LINE_GAME', 'SEEDLING_DRILL_TERRAIN_SWITCH', 'SEEDLING_DRILL_TIMED_PASS',
    'SEEDLING_DRILL_TIMED_PASS_EXIT', 'SEEDLING_DRIVE_DEATH_REFUSED', 'SEEDLING_DYING_BODY_WAIT', 'SEEDLING_EDGE_WAIT', 'SEEDLING_ENCLOSED_PIT_CORNER', 'SEEDLING_ENCOUNTER_SWING_IN_FLIGHT', 'SEEDLING_ENEMY_PRESSES_FALL_ROCK_BUTTON',
    'SEEDLING_ESCAPE_CROSS_PASS_CACHE', 'SEEDLING_ESCAPE_CROSS_PASS_CACHE_VERIFY',
    'SEEDLING_FADE_MOVE', 'SEEDLING_FADE_MOVE_ATTACK',
    'SEEDLING_FALLROCK_POSTFALL',
    'SEEDLING_FALL_HOLDS_HIT_TIMER', 'SEEDLING_FALL_ROCK_HOLDS_BUTTON',
    'SEEDLING_FEWER_HITS_RANK', 'SEEDLING_FIFTH_ORDER', 'SEEDLING_FINE_FRONTIER_FLOOD', 'SEEDLING_FINE_FRONTIER_HIDDEN_DOOR',
    'SEEDLING_FINE_IF_TOUCHES', 'SEEDLING_FINE_STANCE_WALK', 'SEEDLING_FINE_SWING_STANCE', 'SEEDLING_FINE_WAND_STANCE',
    'SEEDLING_FIRE_BLOCK_PULSE_SHOVE', 'SEEDLING_FIRE_BLOCK_ROUTE', 'SEEDLING_FIRE_BREAK_ARM',
    'SEEDLING_FIRE_LIVE_TURRET_REACH', 'SEEDLING_FIRE_ROCK_ARM', 'SEEDLING_FIRE_ROCK_ROUTE',
    'SEEDLING_FIRE_SPINNER_ARM', 'SEEDLING_FIRE_WAND_USE', 'SEEDLING_FLYER_LIVE', 'SEEDLING_FORCED_HITS',
    'SEEDLING_FORCED_HIT_LAST', 'SEEDLING_FORCED_HIT_WITNESS_FIRST', 'SEEDLING_FORECAST_CORPSE_FADE',
    'SEEDLING_FORECAST_SHIELD_BUMP', 'SEEDLING_FORECAST_SPEED_BY_TERRAIN', 'SEEDLING_FREEZE_EDGE_FRAMES', 'SEEDLING_FREEZE_FRAMES_STEP_RESPONDERS', 'SEEDLING_FREEZE_ICE_TIMER', 'SEEDLING_FREEZE_RELEASE_TICK', 'SEEDLING_FREEZE_SPAN_UPDATES', 'SEEDLING_FREEZE_SWORD_WINDOW', 'SEEDLING_FRONTIER_DOOR_RETRY', 'SEEDLING_FRONTIER_DOOR_ROUTE', 'SEEDLING_FROZEN_PRESS_FORECAST', 'SEEDLING_FROZEN_TICK_UNGATED', 'SEEDLING_GHOSTMOTION',
    'SEEDLING_GHOSTSWORD', 'SEEDLING_GHOST_KILL_RUNG', 'SEEDLING_GHOST_ROPE_CUT', 'SEEDLING_GHOST_SEARCH_BUCKETS',
    'SEEDLING_GHOST_SPINNER_PRESS', 'SEEDLING_GOAL_START_WAIT', 'SEEDLING_GUARD_APPROACH_STANCE', 'SEEDLING_HAMMER_APPROACH', 'SEEDLING_HAMMER_BODY_GATE',
    'SEEDLING_HAMMER_ESCAPE', 'SEEDLING_HAMMER_FIGHT', 'SEEDLING_HAMMER_FIGHT_FALLBACK',
    'SEEDLING_HAMMER_FIGHT_FALLBACK_MODE', 'SEEDLING_HAMMER_RUNG_STALL_SHARE', 'SEEDLING_HELD_RETRY_CONTINUE', 'SEEDLING_HELD_RETRY_FULL_FIRST', 'SEEDLING_HIT_AVOID_PASS', 'SEEDLING_HIT_AVOID_PLAN_PASS', 'SEEDLING_HIT_AVOID_STAND_BOMBS', 'SEEDLING_HIT_AWARE_ANSWER', 'SEEDLING_HIT_PLAN_RETRY', 'SEEDLING_HOLD_WAIT_PRICED', 'SEEDLING_ICETURRET_STATIC_KILL',
    'SEEDLING_ICETURRET_STATIC_KILL_MODE', 'SEEDLING_ICE_BLAST_SHIELD', 'SEEDLING_ICE_TURRET_DEATH_ANIM',
    'SEEDLING_ICE_TURRET_SPEAR_ARM', 'SEEDLING_IGNEOUS_DEAD_FRAMES', 'SEEDLING_IGNEOUS_LAVA',
    'SEEDLING_IN_PIT_FALL_OUT', 'SEEDLING_IN_ROOM_POLE_THRUST', 'SEEDLING_ITEM_PRESS_HELD_BY_SLASH', 'SEEDLING_KEYLOCK_TURRET', 'SEEDLING_KEYLOCK_TURRET_ARRIVAL', 'SEEDLING_KEYLOCK_TURRET_EDGE_BAIT',
    'SEEDLING_KEYLOCK_WAIT_PRICED', 'SEEDLING_KEYLOCK_WALK_ROUND', 'SEEDLING_KILLLOCK_BODIES', 'SEEDLING_KILLLOCK_CHASER_REWIND',
    'SEEDLING_KILLLOCK_CLEAR_WRITE', 'SEEDLING_KILLLOCK_LINE_STANCE', 'SEEDLING_KILLLOCK_PINNED_SPEAR', 'SEEDLING_KILLLOCK_STANCE_AS_FORECAST',
    'SEEDLING_KILLLOCK_STANDOUT_GUARD',
    'SEEDLING_KILL_HIT_BODY', 'SEEDLING_KILL_STANCE_AS_FORECAST', 'SEEDLING_KILL_STANCE_SIGHT',
    'SEEDLING_KILL_STANCE_TARGET_RESCAN',
    'SEEDLING_KING_OF_FIRE_FIGHT', 'SEEDLING_L39_SHAFT_PRESS', 'SEEDLING_LANE_WEIGH', 'SEEDLING_LAPSE_NARROW_RETRY',
    'SEEDLING_LATCHED_HOLD_MOVE', 'SEEDLING_LATCH_WEIGH_FIRST', 'SEEDLING_LAVATRAP_FERRY', 'SEEDLING_LAVATRAP_WAND', 'SEEDLING_LAVA_CHAIN_PLAYER_HIT', 'SEEDLING_LAVA_TRAP_TONGUE', 'SEEDLING_LIGHTS_BOSS_FIGHT',
    'SEEDLING_LIGHTS_DEBUG', 'SEEDLING_LIGHTS_ROLLOUT_SHARE', 'SEEDLING_LIGHTS_SORTIE_PORTFOLIO', 'SEEDLING_LOCK_FLAGS_EARNED', 'SEEDLING_LOCK_RECLOSE_LAG', 'SEEDLING_MODEL_LIMIT_REFUSAL', 'SEEDLING_MOVING_WAIT',
    'SEEDLING_NESTED_ROCK_CEREMONY', 'SEEDLING_NON_CHASER_REMOVAL_BLOCKS', 'SEEDLING_OPEN_CHEST_NO_VOLUME', 'SEEDLING_OPEN_NO_VOLUME', 'SEEDLING_OPPORTUNISTIC_STRIKE', 'SEEDLING_OPP_AIM_CHASERS', 'SEEDLING_OPP_DASH_DEFERS', 'SEEDLING_OPP_FALLBACK_HITS', 'SEEDLING_OPP_PRESS_FALLBACK', 'SEEDLING_ORBIT_FLOOR_CLEAR', 'SEEDLING_ORBIT_FREE_AIM', 'SEEDLING_OWL_BOSS_FIGHT', 'SEEDLING_OWL_CONTACT_IN_STEP', 'SEEDLING_OWL_SHIELD_BUMP',
    'SEEDLING_PARTIAL_DODGE_REPROBE', 'SEEDLING_PHASE_DODGE_ARRIVAL_STALL', 'SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW', 'SEEDLING_PHASE_PARTIAL_PREFIX', 'SEEDLING_PHASE_SERIES_PARTIAL', 'SEEDLING_PICKUP_REMOVED_NEXT',
    'SEEDLING_PICKUP_SPAN_DRILL_ICE_TURRET', 'SEEDLING_PICKUP_TEXTLESS_HIT_TIMER', 'SEEDLING_PICKUP_TEXT_CLOCK', 'SEEDLING_PICKUP_TICK_FREEZE', 'SEEDLING_PICKUP_TOUCH_RELEASE', 'SEEDLING_PIT_LANDING_PICK', 'SEEDLING_PIT_TELEPORTER_CROSSING', 'SEEDLING_PIXEL_MASK_SIGHT_LINES', 'SEEDLING_PLACED_GRENADE_LEAVES_COUNT', 'SEEDLING_PLAIN_FIRE_PUSH', 'SEEDLING_PLAIN_PICKUP_IN_FREEZE', 'SEEDLING_PLAIN_WEAPON_FREEZE', 'SEEDLING_PLAIN_WEAPON_ROOM_END', 'SEEDLING_POD_HOLDS_PLAYER', 'SEEDLING_PRESSER_RECURSION_HANG', 'SEEDLING_PRESS_ESCAPE_EXACT',
    'SEEDLING_PRESS_ESCAPE_SHIELD_CLAIM', 'SEEDLING_PRESS_GLIDE_FOLLOW', 'SEEDLING_PRESS_KILL_BOMBS', 'SEEDLING_PRESS_KILL_CHASERS',
    'SEEDLING_PRESS_KILL_COST', 'SEEDLING_PRESS_KILL_DONE_ON_WALK', 'SEEDLING_PRESS_KILL_HOLD', 'SEEDLING_PRESS_KILL_HOLD_MODEL_UNDO', 'SEEDLING_PRESS_KILL_REBOOT_GUARD', 'SEEDLING_PRESS_KILL_REFUGE_BOMBS', 'SEEDLING_PRESS_KILL_SHAKE_GUARD', 'SEEDLING_PRESS_KILL_START_WAIT', 'SEEDLING_PRESS_KILL_STRIKE_BOMBS', 'SEEDLING_PRESS_NO_FACING', 'SEEDLING_PRESS_WAIT_HIT_REFUSED', 'SEEDLING_PREVIEW_BEAM_TOWER_DRIFT', 'SEEDLING_PREVIEW_METER', 'SEEDLING_PUBLISHED_BUTTON_ROOM_SETTER', 'SEEDLING_PULSER_DEAD_FRAME_UPDATE', 'SEEDLING_PULSER_FORECAST_PULSE', 'SEEDLING_PULSER_PUBLISH_LAG', 'SEEDLING_PUNCH_GATE_TIMED', 'SEEDLING_PUSH_SPEAR_DIRECTION', 'SEEDLING_REFUGE_ETA_CUT', 'SEEDLING_REFUSAL_STAND_BOMBS', 'SEEDLING_REMOVED_BODY_BLOCKS', 'SEEDLING_REPLAN_PER_DRIVE', 'SEEDLING_RESPONDER_STEP_AFTER_READERS', 'SEEDLING_RESTING_HOLDER', 'SEEDLING_REWIND_CARRY_DROP_KILL', 'SEEDLING_ROCKLOCK_KILL', 'SEEDLING_ROCK_BREAK_EQUIP', 'SEEDLING_ROCK_FALL_PLAYER_HIT_TIMER', 'SEEDLING_ROCK_GONE_FENCEPOST', 'SEEDLING_ROCK_LEFT_MID_BREAK',
    'SEEDLING_ROCK_SPEAR_BREAK', 'SEEDLING_ROPE_CUT_ANY_WEAPON', 'SEEDLING_ROPE_CUT_VERB',
    'SEEDLING_SEAL_DOOR_APPROACH', 'SEEDLING_SECONDARY_USE', 'SEEDLING_SHAKE_BAND_MOOT', 'SEEDLING_SHAKE_EXACT_SPLIT',
    'SEEDLING_SHOVED_BODY_LOOKAHEAD',
    'SEEDLING_SPEAR_ARM', 'SEEDLING_SPEAR_BRIDGE_VERB', 'SEEDLING_SPEAR_GAME_TEST', 'SEEDLING_SPEAR_PRESS_GATE_WAIT', 'SEEDLING_SPINNER_LAST', 'SEEDLING_SPINNER_LOCK_LAG',
    'SEEDLING_SPINNER_POINT_EXACT', 'SEEDLING_SPINNER_REMOVE_READ', 'SEEDLING_SPINNER_ROSTER_GONE',
    'SEEDLING_SPINNER_SWING_LOS', 'SEEDLING_SPINNING_AXE_PLAYER_HIT',
    'SEEDLING_STAGED_HUNT_SCAN_MEMO', 'SEEDLING_STANCE_BURN', 'SEEDLING_STANCE_REENTRY_NEXT_DOOR',
    'SEEDLING_STANCE_ROCKS', 'SEEDLING_STAND_CELL', 'SEEDLING_STATIC_SWORD_ARM',
    'SEEDLING_STATUE_TALK_RANGE', 'SEEDLING_STRATEGY_BOUND_DISTINCT', 'SEEDLING_STRATEGY_SWITCH',
    'SEEDLING_STRIKE_ETA_FLOOR', 'SEEDLING_STRIKE_IFRAME_LAPSE', 'SEEDLING_STRIKE_PREVIEW_LEAN',
    'SEEDLING_STRIKE_RELOOK', 'SEEDLING_STRIKE_SCAN_COST', 'SEEDLING_STRIKE_SLOT', 'SEEDLING_STRIKE_UNSAFE_STOP', 'SEEDLING_STRIKE_WALK_REACH',
    'SEEDLING_STRING_PULL_FAST', 'SEEDLING_STUN_LOOKAHEAD', 'SEEDLING_SUBWALK_ANCESTOR_CROSSING',
    'SEEDLING_SWORD_GATE_TIMED', 'SEEDLING_TALK_CLEAR_GOAL', 'SEEDLING_TB_WEAPON_ARMS', 'SEEDLING_TENTACLE_BEAST_FIGHT',
    'SEEDLING_TENTACLE_HITLESS_FIRST', 'SEEDLING_TENTACLE_HITLESS_GRID', 'SEEDLING_TOTEM_BOSS_FIGHT', 'SEEDLING_TOTEM_WAKE_RESTART', 'SEEDLING_TREE_LEFT_MID_BURN', 'SEEDLING_TURRET_APPROACH',
    'SEEDLING_TURRET_APPROACH_VOLLEY_ORDER', 'SEEDLING_TURRET_CIRCLE_KILL', 'SEEDLING_TURRET_SNAP_PRICING',
    'SEEDLING_TURRET_SUIT_RETALIATION', 'SEEDLING_UNBILLED_DAMAGE_GATE', 'SEEDLING_UNHELD_LOCK_NEXT_DOOR',
    'SEEDLING_WALKER_BEAM_TOWERS', 'SEEDLING_WALK_BLADE_ARM', 'SEEDLING_WALK_BLADE_ARM_VERB_HOLD', 'SEEDLING_WALK_DEATH_REFUSED', 'SEEDLING_WALK_KILL_APPROACH', 'SEEDLING_WALK_KILL_ROUTE', 'SEEDLING_WALLFLYER_CORPSE_GONE', 'SEEDLING_WALLFLYER_KILL_ARM', 'SEEDLING_WALL_LANE_LEASH_STALL', 'SEEDLING_WAND_CHASER_WINDOW', 'SEEDLING_WAND_KILL_BLAST_BODIES', 'SEEDLING_WAND_SHOT_CHASER_BODIES', 'SEEDLING_WAND_SHOT_CHASER_HIT', 'SEEDLING_WAND_SHOT_CHASER_KILL', 'SEEDLING_WAND_SHOT_ENEMY_BODIES', 'SEEDLING_WAND_SHOT_KILL', 'SEEDLING_WAND_SHOT_TRAP_BODIES', 'SEEDLING_WAND_VERB', 'SEEDLING_WAND_WINDOW_EQUIP',
    'SEEDLING_WATCHER_TALK_VERB', 'SEEDLING_WATERFALL_PUSH_PRICING', 'SEEDLING_WAYPOINT_SLIDE',
    'SEEDLING_WEIGH_HYPOTHESIS_CHAIN', 'SEEDLING_WHIRLPOOL_DROWN', 'SEEDLING_YETI_TALK',
]);

const KNOWN = new Set(SOLVER_ENV_NAMES);

/**
 * A spec (`NAME=VALUE;…`) → a frozen `{NAME: VALUE}`, or null when the spec is empty. Throws BY NAME on an unknown
 * name, a repeated name, an entry without `=`, or an empty value. `what` names the input in the message.
 */
export function parseSolverEnv(spec, what = SOLVER_ENV_PARAM) {
    const s = String(spec ?? '').trim();
    if (!s) return null;
    const env = {};
    for (const raw of s.split(';')) {
        const entry = raw.trim();
        if (!entry) continue;
        const eq = entry.indexOf('=');
        if (eq <= 0) throw new Error(`${what}: "${entry}" is not NAME=VALUE`);
        const name = entry.slice(0, eq).trim();
        const value = entry.slice(eq + 1).trim();
        if (!KNOWN.has(name)) throw new Error(`${what}: unknown switch "${name}" (not a SEEDLING_* name the solve worker reads; see SOLVER_ENV_NAMES)`);
        if (Object.hasOwn(env, name)) throw new Error(`${what}: switch "${name}" is named twice`);
        if (!value || /[\s;]/.test(value)) throw new Error(`${what}: switch "${name}" has no usable value (${JSON.stringify(value)})`);
        // ⛓ The comma trap (STACK4-MEASURE, 2026-11-26): `A=1,B=1` is ONE entry, `A` = `"1,B=1"`, so B is never set
        // and A reads OFF; every switch in the spec reads OFF with no error. No switch's value holds `=` (a comma alone
        // stays legal: `SEEDLING_CONTACT_FIDELITY` takes a comma list of keys), so a value with `=` is refused by name.
        if (value.includes('=')) throw new Error(`${what}: switch "${name}" has "=" in its value (${JSON.stringify(value)}): separate entries with ';', not ','`);
        env[name] = value;
    }
    return Object.keys(env).length ? Object.freeze(env) : null;
}

/** `{NAME: VALUE}` → the canonical spec (names sorted), or null when empty. */
export function formatSolverEnv(env) {
    const names = Object.keys(env ?? {}).sort();
    return names.length ? names.map((n) => `${n}=${env[n]}`).join(';') : null;
}

/** Any spec → its canonical form (validated), or null when empty. */
export function canonicalSolverEnv(spec, what) {
    return formatSolverEnv(parseSolverEnv(spec, what));
}

/** A URL query string (`location.search`) → the canonical spec it carries, or null (no param, or an empty one). */
export function solverEnvFromSearch(search) {
    let value = null;
    try { value = new URLSearchParams(search ?? '').get(SOLVER_ENV_PARAM); } catch { value = null; }
    return canonicalSolverEnv(value, `?${SOLVER_ENV_PARAM}`);
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE YETI-TALK — a MAPPER switch's page-side read: `NAME=1` in the page URL's own
 * `?seedlingSolverEnv=` (`scope.location.search`). The switch itself reads `process.env.NAME === '1' ||
 * pageSolverEnvSwitchOn('NAME')`, so a node process and the worker (after `solverEnvShim.js`) read the env as every
 * other switch does, and the page's MAIN thread reads the same spec off its own URL.
 *
 * ⚠ The ONE place this channel reaches the page's main thread, on purpose and only for a switch read through here: the
 * goal MAPPER (`jsRuntimeSolver.solverGoalFor`) runs on the main thread (`wasmArrival.continuationSolveRequest`) before
 * any worker is asked, so a mapper switch the channel set in the worker alone would map with OFF and send nothing for
 * the worker's ON to answer. Every other switch keeps the channel's "WORKER only" rule. A malformed spec reads OFF here
 * (the worker refuses it by name, `solveWorkerUrl`); no `location` (node) → OFF. No param → OFF: byte-identical.
 */
export function pageSolverEnvSwitchOn(name, scope = globalThis) {
    let spec = null;
    try { spec = solverEnvFromSearch(scope?.location?.search ?? ''); } catch { return false; }
    return parseSolverEnv(spec)?.[name] === '1';
}

/**
 * The OPT-OUT twin of `pageSolverEnvSwitchOn`, for a mapper switch that ships ON (the TALK flip): `NAME=0` in the page
 * URL's own `?seedlingSolverEnv=`. The switch reads `process.env.NAME !== '0' && !pageSolverEnvSwitchOff('NAME')`. A
 * malformed spec, no `location` (node) or no param → false (the default stands).
 */
export function pageSolverEnvSwitchOff(name, scope = globalThis) {
    let spec = null;
    try { spec = solverEnvFromSearch(scope?.location?.search ?? ''); } catch { return false; }
    return parseSolverEnv(spec)?.[name] === '0';
}

/**
 * The solve worker's URL for a page whose query is `search`:`base` itself (the SAME URL object) when the page sets
 * no switch, else a copy carrying the spec in `SOLVER_ENV_PARAM` — canonical when it parses, and AS GIVEN when it does
 * not, so the worker refuses every solve naming the bad switch (`solverEnvShim.js`) rather than this page throwing
 * out of a worker factory.
 */
export function solveWorkerUrl(base, search) {
    let raw = null;
    try { raw = new URLSearchParams(search ?? '').get(SOLVER_ENV_PARAM); } catch { raw = null; }
    if (raw === null || !raw.trim()) return base;
    let spec;
    try { spec = canonicalSolverEnv(raw); } catch { spec = raw; }
    if (spec === null) return base;
    const url = new URL(base.href ?? String(base));
    url.searchParams.set(SOLVER_ENV_PARAM, spec);
    return url;
}

/**
 * Install `spec` into `scope`'s `process.env` (the worker's global; a node row passes its own): each named switch is
 * set, nothing else is touched. Where `scope` has no `process`, a bare `{env}` is made. Returns the canonical spec, or
 * null (nothing installed, `scope` untouched).
 */
export function installSolverEnv(spec, scope = globalThis) {
    const env = parseSolverEnv(spec);
    if (env === null) return null;
    if (!scope.process) scope.process = { env: {} };
    if (!scope.process.env) scope.process.env = {};
    Object.assign(scope.process.env, env);
    return formatSolverEnv(env);
}

/** Stamp an answer (and its plan) with the spec the worker installed; at the defaults (`spec` null) the answer as is. */
export function stampSolverEnv(answer, spec) {
    if (spec === null || !answer || typeof answer !== 'object') return answer;
    answer.solverEnv = spec;
    if (answer.ok && answer.plan && typeof answer.plan === 'object') answer.plan.solverEnv = spec;
    return answer;
}

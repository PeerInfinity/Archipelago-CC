/**
 * ⛓⛓ **THE PLAYBACK BOT'S CONTROLLER FOR GENERATED SEEDLING ROOMS** (Seedling
 * JS runtime J2).
 *
 * The registry entry `flash_seedling_gen` returns this from
 * `getPlaybackController()`. It is a HOST-SIDE object that answers the
 * contract (`docs/json/developer/procgen/substrate-registry.md#playback`) and
 * walks nothing itself: the walk is the JS runtime page's own
 * (`seedlingDemo/jsRuntimeWalker.js`, asked once per tick INSIDE the page's
 * clock — no second clock), reached through the page's same-origin handle
 * `window.__seedlingJsRuntime.playback`.
 *
 * ── ⛓ WHY A DIRECT HANDLE AND NOT AN EVENT-BUS PROXY (W0 decision) ───────
 *
 * Bounce's controller is a `PlaybackProxy`: fire-and-forget over the event
 * bus, so `walkTo` returns nothing. This one must be able to say NO
 * synchronously — the bot turns `walkTo(...) === false` into a terminal, named
 * status (`playbackBotUI._publishWalkTo`), and a Seedling region under the wasm
 * runtime, or an AP name the generated rooms do not hold, must reach that
 * status rather than a silent wait. The flash panel's iframe is same-origin
 * and `WasmBridgeAdapter` already calls into its window synchronously, so the
 * controller does the same. ⛔ Nothing here imports the model: the panel's
 * static import closure is unchanged (the model is the PAGE's closure).
 *
 * ── WHAT `walkTo` ANSWERS ───────────────────────────────────────────────
 *
 *   false  + `lastRefusal`  the panel runs the Flash (Ruffle) runtime, the one
 *                           runtime with no feet (⛓ W2/WG: the JS page and the
 *                           wasm engine both walk); the wasm runtime on a goal
 *                           it cannot tape (a moonrock room, a `tile` target in
 *                           a generated room); the name is not a location /
 *                           exit of the rooms; the page refused the resolved
 *                           goal.
 *   true                    accepted — handed to the page, or HELD until the
 *                           page and the generated arm's report are up (the
 *                           bot's first walkTo can outrun both). A held goal
 *                           is retried on a timer.
 *
 * ⛔ AN ACCEPTED GOAL THAT FAILS LATER IS NOT SILENT EITHER: a held goal whose
 * panel comes up on another runtime, one never handed over within
 * `PENDING_GIVE_UP_MS`, and a live walk the page gives up on
 * (`jsRuntimeWalker`'s FAILED) all go out through `onWalkFailed` — which
 * `flashPanel/index.js` publishes as `playback:walkFailed`, the bot's terminal
 * named status (`PlaybackBotUI.onWalkFailed`).
 *
 * Name → cell maps come from the generated arm's assembly REPORT
 * (`assembleGeneratedSeedlingSet(...).report`: `apitems` and `doors`, and
 * ⛓ `chestDoors`, `lootChests` and `goalChests` — a door, loot or goal chest is a location too), which the panel keeps
 * from its load. Exit names arrive in either spelling the
 * graph uses — bare `exit_0` or `{regionId}__{exitName}` — as
 * `flashSubstrate/bridge.js` `_translateWalkTo` accepts them; a bare name is
 * read against the room the player is IN (the live level), the one fact that
 * cannot lag a region move.
 *
 * `play`/`stop`/`step`/`reset` pass through to the page's walker; `instant` is
 * `play` (the game has one 30 tick/s clock, and a burst of ticks off it would
 * be a second one); `setRate` is a no-op (bounce's answer: no scriptable clock).
 *
 * ⛓ SOLVER-WALK S1 — the surface's `solverWalk` (`flashPanel.seedlingSolverWalk`,
 * default OFF) is handed to the page with every goal (`playback.setSolverWalk`):
 * on, the page's walk asks the REAL solver for the room's plan first
 * (`seedlingDemo/jsRuntimeSolver.js`). With it on, `instant` asks the page to
 * play a solved plan in one burst (`playback.instant`) — still one page tick
 * per key set, so the checks and crossings report exactly as on the clock.
 *
 * ── ⛓ J3 — THE SAME CLASS WALKS THE ATLAS ROOMS (`flash_seedling`) ───────
 *
 * One page, one walker, two name → cell maps: a second instance is built with
 * `substrate: 'flash_seedling'`, `resolve: resolveSeedlingAtlasGoal` and
 * `mapOf: (surface) => surface.atlas`. The atlas map is the atlas arm's BOUND
 * entries (`seedlingAtlasCheckTable`: location → `{level, tag, entityType}`)
 * plus the rules' own `flash_seedling` sidecars (an exit → its `exit_tiles` in
 * its level). A location the arm REFUSED is refused here by the same name and
 * reason — a check that cannot fire is never walked to.
 *
 * ── ⛓ W2 — THE ATLAS INSTANCE ALSO WALKS ON THE WASM RUNTIME ────────────
 *
 * Built with `wasm: true` (the atlas instance only), a `walkTo` under the wasm
 * runtime no longer refuses: it goes to the wasm playback ENGINE
 * (`seedlingWasmPlayback.js`) — solve the room at an ARRIVAL in the S2 worker,
 * ship ONE host tape, the game plays it. The engine is loaded by a
 * COMPUTED-URL dynamic import on the first wasm goal (`loadWasmEngine`), so
 * this file still imports no model; until it is up (and its map document in)
 * the goal is HELD on the same retry timer a not-yet-mounted JS page uses.
 * The engine's notes and late failures come back through `onWalkNote` /
 * `onWalkFailed`, exactly as the JS page's do.
 *
 * ── ⛓ WG — THE GENERATED INSTANCE WALKS ON WASM TOO ────────────────────
 *
 * Built with `wasm: true` and `wasmLevelSetOf` (the surface's
 * `wasm.levelSet`, the set the generated arm delivered), the engine stages
 * that MOUNTED set — not a map document. ⛓ §5.36 — its tapes come from the
 * SOLVER, as the atlas rooms' do (an apitem is F2's strategy `apitem`). A
 * location and an exit are served; a `tile` target is refused on wasm BY
 * NAME (the solver has no tile goal kind), as is a goal the solver declines
 * (the engine's named failure). A new delivered set (a new object) is a new
 * engine, like a new game.
 */

// ⛓ VANILLA MAP — both import-free, so the controller still imports no model.
import { RANDOMIZER_ARMS } from './seedlingRandomizerEligibility.js';
import { ATLAS_CHECK_PLAYER, atlasRoomRegions, roomPlayerOf } from '../seedlingDemo/seedlingAtlasCheckTable.js';
// ⛓ WAVE-6 CONSUMER — import-free too (an arrival-inside-solid's way out, translated to AP exits).
import { arrivalEscape, isArrivalInsideSolid } from './seedlingArrivalEscape.js';
// ⛓ SOLVE AHEAD — model-free: the route → goals helper (the chain itself lives beside each runtime's solve service).
import { aheadGoalsOf } from '../seedlingDemo/solveAheadCore.js';
// ⛓ OBSTACLE EVENTS — import-free (the rules' game-state events, read off the raw rules).
import { GAME_STATE_EVENT_KIND } from '../procgenCore/eventRoute.js';
// ⛓ ENCOUNTERS — data, not a model: the playthrough atlas is where an encounter location's tile is written (the
// survey's `encounterCoords` reads the same document). The same spelling `flashSeedlingLibrary.js` imports it by.
import SEEDLING_PLAYTHROUGH_ATLAS_DOC from './atlases/seedling-playthrough.json' with { type: 'json' };
// ⛓ LIGHTS WIRING — import-free (the model's switches as data; the panel's closure already holds it through
// `seedlingContactSettings.js`): a wired boss fight is walked only while its switch is ON (`BOUND_BOSS_FIGHTS`).
import { CONTACT_FIDELITY } from '../seedlingDemo/contactFidelity.js';
import { pitExitsField, pitSiblingsField } from '../seedlingDemo/pitLandingPick.js';

/** The substrate this controller walks (the default instance; J3 builds a second for the atlas rooms). */
export const SEEDLING_PLAYBACK_SUBSTRATE = 'flash_seedling_gen';
/** ⛓ J3 — the atlas rooms' substrate, the second instance's. */
export const SEEDLING_ATLAS_PLAYBACK_SUBSTRATE = 'flash_seedling';
/** How often a held goal is retried, and when one is given up on (logged). */
export const PENDING_RETRY_MS = 250;
export const PENDING_GIVE_UP_MS = 60000;

/**
 * Map an AP-vocabulary target to a goal in the generated set's own terms.
 *
 * @param {{kind:string, name?:string, x?:number, y?:number}} target
 * @param {{apitems:Array, doors:Array, chestDoors?:Array, lootChests?:Array, goalChests?:Array}} report  the assembly report
 * @param {{liveLevel?:number|null, region?:string|null}} [where]
 * @returns {{goal:object}|{refused:string}}
 */
export function resolveSeedlingGoal(target, report, { liveLevel = null, region = null } = {}) {
    const name = target?.name;
    if (target?.kind === 'location') {
        const a = (report?.apitems ?? []).find((x) => x.location === name);
        if (a) return { goal: { kind: 'location', level: a.room, tag: a.tag, name } };
        // ⛓ DOOR CHESTS — a door chest is no apitem (`seedlingGeneratedSet.placeApItems` keeps the chest): its check
        // is the chest's own clear at its FIXED tag, so the goal names the entity, and the page and the wasm engine
        // walk it as a real room's chest (`locationEntityOf` → the solver's `collect-placement` → strategy `chest`).
        // ⛓ LOOT CHESTS (seedling gen B1) — the same: no apitem, its own fixed tag, kept in `report.lootChests`.
        // ⛓ GOAL CHESTS (goal-chest-pipeline) — the same: a room's location 0 when its goal is a chest, kept in
        // `report.goalChests`.
        const c = (report?.chestDoors ?? []).find((x) => x.location === name)
            ?? (report?.lootChests ?? []).find((x) => x.location === name)
            ?? (report?.goalChests ?? []).find((x) => x.location === name);
        if (c) return { goal: { kind: 'location', level: c.room, tag: c.tag, entityType: 'chest', name } };
        return { refused: `"${name}" is not an AP location of the generated Seedling rooms` };
    }
    if (target?.kind === 'exit') {
        const doors = report?.doors ?? [];
        const door = doors.find((d) => name === `${d.region}__${d.exitName}` || name === `${d.region}__${d.exit_id}`)
            ?? (Number.isInteger(liveLevel) ? doors.find((d) => d.room === liveLevel
                && (d.exitName === name || d.exit_id === name)) : null)
            ?? (region ? doors.find((d) => d.region === region && (d.exitName === name || d.exit_id === name)) : null);
        if (!door) {
            return { refused: `"${name}" is not an exit of ${Number.isInteger(liveLevel)
                ? `the generated room the player is in (level ${liveLevel})` : 'the generated Seedling rooms'}` };
        }
        return { goal: { kind: 'exit', level: door.room, tile: [door.cell.tx, door.cell.ty], name } };
    }
    if (target?.kind === 'tile') {
        if (!Number.isInteger(liveLevel)) return { refused: 'a tile target needs the player in a generated room' };
        return { goal: { kind: 'tile', level: liveLevel, tile: [target.x, target.y] } };
    }
    return { refused: `not a walk target: ${JSON.stringify(target)}` };
}

/**
 * ⛓ J3 — a bound map entry's walk goal: `{kind: 'location', level, tag, entityType, name}`. ⛓ ENCOUNTERS — an
 * `encounter` entry is still a `location` goal (the engines, the queue and the bot read it as one), with no tag
 * and an `encounter: {at, drop: {item}}` the solver mapping reads (`jsRuntimeSolver.solverGoalFor`). One spelling
 * for the page and the node instruments (`seedling-divergence-bare.mjs`).
 */
export function atlasLocationGoal(e, name = e.location) {
    if (e.kind === 'encounter') {
        return { kind: 'location', level: e.level, tag: null, entityType: e.entityType ?? null, name,
            encounter: { at: { ...e.at }, drop: { ...e.drop } } };
    }
    return { kind: 'location', level: e.level, tag: e.tag, entityType: e.entityType ?? null, name };
}

/**
 * ⛓ J3 — map an AP-vocabulary target to a goal in a REAL room: `atlas` is the
 * panel's `{entries, refused, regions}` (the atlas arm's bound table, its
 * refusals, and `regionId → flash_seedling payload`).
 *
 * @returns {{goal:object}|{refused:string}}
 */
export function resolveSeedlingAtlasGoal(target, atlas, { liveLevel = null, region = null } = {}) {
    const name = target?.name;
    if (target?.kind === 'location') {
        // ⛓ OBSTACLE EVENTS — a saved obstacle's event is no pickup: its check is the game's flag (the collector's).
        // ⛓ EVENT GOALS — it is walked as the solver's `clear-tag` (`atlasEventGoal`), anchored in the room the rules
        // reach it from (its `side` region's level); a record that names no flag or no obstacle cell is refused.
        // ⛓ rules-near-side-fixes: an event CREDIT is its event's goal, anchored in the CREDIT's side room (the near side).
        const ev = (atlas?.events ?? []).find((x) => x.location === name)
            ?? (atlas?.credits ?? []).find((x) => x.location === name);
        if (ev) {
            const regions = atlas?.regions instanceof Map ? atlas.regions : new Map(Object.entries(atlas?.regions ?? {}));
            const goal = atlasEventGoal(ev, regions.get(ev.side)?.level ?? null, name);
            return goal ? { goal } : { refused: EVENT_GOAL_REFUSAL(ev) };
        }
        const e = (atlas?.entries ?? []).find((x) => x.location === name);
        // ⛓ LIGHTS WIRING — a boss kill whose fight the solver executes (its switch ON) is the fight's `clear-tag`.
        const boss = !e ? wiredBossOf(atlas, name) : null;
        if (boss) return { goal: atlasBossGoal(boss, name) };
        if (!e) {
            const why = (atlas?.refused ?? []).find((r) => r.location === name)?.why ?? null;
            // ⛓ VANILLA MAP — the map names its arm (absent = the atlas arm's map, J3's shape).
            const arm = atlas?.arm ?? 'atlas';
            return { refused: why ? `"${name}" is a location the ${arm} arm's map did NOT bind — ${why}`
                : `"${name}" is not a bound AP location of the atlas rooms` };
        }
        return { goal: atlasLocationGoal(e, name) };
    }
    if (target?.kind === 'exit') {
        const regions = atlas?.regions instanceof Map ? atlas.regions : new Map(Object.entries(atlas?.regions ?? {}));
        const order = [...(region && regions.has(region) ? [[region, regions.get(region)]] : []), ...regions];
        for (const [, payload] of order) {
            const exit = (payload?.exits ?? []).find((x) => x.exitName === name || x.exit_id === name);
            if (!exit) continue;
            if (!Array.isArray(exit.exit_tiles) || exit.exit_tiles.length === 0) {
                return { refused: `the atlas exit "${name}" marks no exit tiles to walk onto` };
            }
            // ⛓ PIT PIN SOURCE GUARD: `atlas.pitExits` exists only with `PIT_LANDING_PICK` ON (`realRoomPlaybackMap`).
            return { goal: { kind: 'exit', level: payload.level, tiles: exit.exit_tiles, name,
                ...pitSiblingsField(atlas?.pitExits, name) } };
        }
        // ⛓ VANILLA MAP — a rules exit between two sub-regions of ONE level is a LOGICAL link (it carries a
        // rule, not a door): no sidecar marks a tile for it. ⛓ LOGICAL LINKS (§5.17) — it is answered as a
        // `link`, which the controller asks the region binding to CREDIT (no walk: the next door is walked).
        const link = (atlas?.links ?? []).find((l) => l.name === name);
        if (link) return { link };
        return { refused: `"${name}" is not an exit of the atlas rooms` };
    }
    if (target?.kind === 'tile') {
        if (!Number.isInteger(liveLevel)) return { refused: 'a tile target needs the player in an atlas room' };
        return { goal: { kind: 'tile', level: liveLevel, tile: [target.x, target.y] } };
    }
    return { refused: `not a walk target: ${JSON.stringify(target)}` };
}

/**
 * ⛓ VANILLA MAP — why a logical sub-region link has no cell; ⛓ LOGICAL LINKS (§5.17) — said only when no
 * region binding is there to credit it (the surface carries no `creditLink`).
 */
export const SUB_REGION_LINK_REFUSAL = (link) => `the exit "${link.name}" links two sub-regions of level `
    + `${link.level} (${link.from} → ${link.to}): a LOGICAL link that carries a rule, not a door — no sidecar `
    + 'marks a tile for it, and no region binding is there to credit the move';

/** ⛓ LOGICAL LINKS — the binding refused to credit a link the route named. */
export const LINK_CREDIT_REFUSAL = (link, why) => `the logical link "${link.name}" (${link.from} → ${link.to}) `
    + `was not credited: ${why}`;

/**
 * ⛓ VANILLA MAP — the rules' LOGICAL links between real-room regions: every rules exit whose two ends
 * are `flash_seedling` regions of the SAME level and that no sidecar names (a sidecar exit is a door
 * with tiles). Read off the rules alone: `regions` (the exits) and `preset_sidecars` (region → level).
 *
 * @param {object} rules  the raw rules.json
 * @param {Map<string, object>|object} regions  regionId → `flash_seedling` payload
 * @returns {Array<{name:string, from:string, to:string, level:number}>}
 */
export function realRoomLinks(rules, regions) {
    const payloads = regions instanceof Map ? regions : new Map(Object.entries(regions ?? {}));
    const doors = new Set([...payloads.values()].flatMap((p) => (p?.exits ?? []).map((x) => x.exitName)).filter(Boolean));
    const out = [];
    for (const slot of Object.values(rules?.regions ?? {})) {
        for (const [from, region] of Object.entries(slot ?? {})) {
            const level = payloads.get(from)?.level;
            if (!Number.isInteger(level)) continue;
            for (const exit of region?.exits ?? []) {
                const to = exit.connected_region;
                if (doors.has(exit.name) || payloads.get(to)?.level !== level) continue;
                out.push({ name: exit.name, from, to, level });
            }
        }
    }
    return out;
}

/**
 * ⛓ OBSTACLE EVENTS — the rules' EVENT locations as the playback map sees them (`event_kind`, rules
 * `seedlingObstacleEvents.js`). A `'game_state'` event is a GOAL whose check is the game's persistence flag
 * `{level, tag}` turning set (`seedlingEventCollector.js` collects it, on both runtimes) — not a delivered entity and
 * not a pickup, so it is neither a bound entry nor a refusal: it is listed in `events`. ⛔ FAIL-CLOSED: an event of
 * any OTHER kind is refused by name, never bound as a pickup.
 *
 * @param {object} rules  the raw rules.json
 * @param {string} [playerId='1']
 * ⛓ rules-near-side-fixes: an event CREDIT (`credit_of`) is listed in `credits` (the same record plus `creditOf`), never
 * in `events`: the collector reads `events`, so a flag collects its event's own location once.
 *
 * @returns {{events: Array<{location, eventId, level, tag, obstacle, action, side, across}>,
 *   credits: Array<{location, creditOf, eventId, level, tag, obstacle, action, side, across}>, refused: Array<{location, why}>}}
 */
export function runtimeEventsOf(rules, playerId = ATLAS_CHECK_PLAYER) {
    const events = [];
    const credits = [];
    const refused = [];
    for (const region of Object.values(rules?.regions?.[String(playerId)] ?? {})) {
        for (const loc of region?.locations ?? []) {
            const kind = loc?.event_kind;
            if (kind === undefined || kind === null) continue;
            if (kind !== GAME_STATE_EVENT_KIND) {
                refused.push({ location: loc.name, why: `an event of kind ${JSON.stringify(kind)}, which the playback map `
                    + `does not know — not bound as a pickup (only '${GAME_STATE_EVENT_KIND}' events are read)` });
                continue;
            }
            const row = { location: loc.name, eventId: loc.event_id ?? null, level: loc.obstacle?.level ?? null,
                tag: loc.obstacle?.tag ?? null, obstacle: loc.obstacle ?? null, action: loc.action ?? null,
                side: loc.side ?? null, across: [...(loc.across ?? [])] };
            // ⛓ rules-near-side-fixes: an event's CREDIT (`credit_of`, a second place to earn the same flag, holding the same
            // item — `seedlingObstacleEvents.eventCreditAt`) is not a second event: the flag collects the event's own location,
            // once, whichever side set it (`SeedlingEventCollector` reads `events` only), and the item it grants is the one
            // every rule names. It is the map's FOURTH class: a walk goal (its event's clear-tag, from the credit's side).
            if (loc.credit_of !== undefined) { credits.push({ ...row, creditOf: loc.credit_of }); continue; }
            events.push(row);
        }
    }
    return { events, credits, refused };
}

/**
 * ⛓ EVENT GOALS — a game-state event's walk goal: a `location` goal (the engines, the queue and the bot read it as
 * one) with no tag and an `event` the solver mapping reads (`jsRuntimeSolver.solverGoalFor` → the solver's
 * `clear-tag {tag, at, obstacle, presser?}`, fidelity's executor):
 *   · `level` — the ARRIVAL's room: `arrivalLevel`, the level of the region the rules reach the event from (its
 *     `side`), else the flag's own level. The bot plans one goal in one room, and that is the room it stands in;
 *   · `event.tag` — the persistence flag `{level, tag}` the game writes when the obstacle goes (the CHECK: the
 *     runtime's collector reads it off the game, `seedlingEventCollector.js`; nothing here writes it);
 *   · `event.at` / `event.obstacle` — the obstacle's OEL cell and its `<class>@<x>,<y>` id;
 *   · `event.presser` — ⛓ CROSSROOM: the rules' `action.presser` (`{level, class, x, y}`), passed ONLY when the
 *     flag's level is not the arrival's room (L39's `wandlock` flag 8, pressed from L38's `buttonroom@32,48`).
 * null when the record names no integer flag or no obstacle cell (`EVENT_GOAL_REFUSAL` says so).
 */
export function atlasEventGoal(e, arrivalLevel = null, name = e.location) {
    const o = e?.obstacle;
    if (!Number.isInteger(e?.level) || !Number.isInteger(e?.tag) || e.tag < 0 || typeof o?.class !== 'string'
        || !Number.isFinite(o?.x) || !Number.isFinite(o?.y)) return null;
    const level = Number.isInteger(arrivalLevel) ? arrivalLevel : e.level;
    const p = e.action?.presser;
    const presser = level !== e.level && p ? { level: p.level, class: p.class, x: p.x, y: p.y } : null;
    return { kind: 'location', level, tag: null, entityType: null, name,
        event: { eventId: e.eventId ?? null, tag: { level: e.level, tag: e.tag }, at: { x: o.x, y: o.y },
            obstacle: `${o.class}@${o.x},${o.y}`, ...(presser ? { presser } : {}) } };
}

/**
 * ⛓ OBSTACLE EVENTS → ⛓ EVENT GOALS — why a walk to a game-state event is refused AT THE MAP: its record names no
 * integer flag `{level, tag}` or no obstacle cell, so there is no `clear-tag` goal to hand the solver (fail-closed —
 * nothing is guessed). Every well-formed event is a goal (`atlasEventGoal`); whether the solver can execute it is the
 * solver mapping's question, refused there BY THE SOLVER'S REASON (`jsRuntimeSolver.EVENT_CLEAR_TAG_REFUSAL`).
 */
export const EVENT_GOAL_REFUSAL = (e) => `"${e.location}" is a saved-obstacle EVENT (${e.eventId}; `
    + `${e.obstacle?.class ?? '?'}@${e.obstacle?.x},${e.obstacle?.y} in level ${e.level}, ${e.action?.verb ?? 'no action named'}): `
    + `its check is the game's persistence flag {${e.level},${e.tag}} turning set, which the runtime collects; but its `
    + 'record names no integer flag {level, tag} or no obstacle cell {class, x, y}, so there is no solver `clear-tag` '
    + 'goal to break it on purpose — none is guessed';

/** ⛓ VANILLA MAP — why a vanilla-arm encounter row has no cell (⛓ ENCOUNTERS: one whose drop has no executor). */
export const ENCOUNTER_REFUSAL = (e) => `"${e.location}" is an ENCOUNTER (a ${e.entityType} in level ${e.level}): `
    + 'the vanilla arm does not rewrite it (it grants through a fight or a trade, not a pickup) and its check '
    + 'comes from the property path — there is no entity to walk onto';

/**
 * ⛓ R4b — why a vanilla-arm BOSS KILL has no cell in the BOT's map: the row reports at its fixed address (the
 * game's own clear) and is never rewritten, and the bot has no fight executor for it. ⛓ R4b part 2: its CHECK is
 * bound (a `bossreport` build's clear, `SeedlingCheckBinding`'s fixed table row); only the walk is refused. Refused
 * by name, so every location is still accounted for (entries + refusals + events).
 */
export const BOSS_REPORT_REFUSAL = (r) => `"${r.location}" is a BOSS KILL (a ${r.entityType} in level ${r.level}, `
    + `reported at {${r.address?.level},${r.address?.tag}}): its check is bound, but the vanilla arm does not rewrite `
    + 'it and the bot has no fight executor for it — there is no entity to walk onto';

/**
 * ⛓ LIGHTS WIRING (slice `seedling-js-lights-wiring`) — the boss bodies whose FIGHT the solver executes as a
 * `clear-tag` on the kill's report address, each with the `CONTACT_FIDELITY` switch that registers its verb
 * (`solverBot.OBSTACLE_STRATEGIES['solid:<type>']`, a switch-gated row). This file imports no model, so the rows are
 * restated here and PINNED against the solver's tables (`seedlingBossFightBinding.test.js`: registered with the
 * switch ON, absent with it OFF). While the switch is OFF the boss stays `BOSS_REPORT_REFUSAL`, byte for byte.
 * ⚠ Wire only what is listed: a body whose verb is registered by default (`shieldboss` → `fight`) is a separate
 * wiring, not this table's default.
 */
export const BOUND_BOSS_FIGHTS = Object.freeze({
    lightbosscontroller: 'lightsBossFight',
    // ⛓ BOSS WIRING (slice `seedling-js-boss-wiring`) — fidelity BOSSKILLS' two fights (`solid:lavaboss` → `lavaboss`,
    // `solid:tentaclebeast` → `tentaclebeast`, both switch-gated rows): L82's King of Fire {82,0} and L57's beast {57,0}.
    lavaboss: 'kingOfFireFight',
    tentaclebeast: 'tentacleBeastFight',
    // ⛓ fidelity L67BK4 (wave 31; js-11's wiring, in the harvest): L43's Totem of Lacste {43,5} (`solid:bosstotem` →
    // `totem`, a switch-gated row), bound only while `totemBossFight` is ON.
    bosstotem: 'totemBossFight',
    // ⛓ hammer-owl (⚖ the maintainer 2027-01-01): L112's Owl {112,0} (`solid:finalboss` → `owl`, a switch-gated row).
    finalboss: 'owlBossFight',
});

/**
 * ⛓ LIGHTS WIRING — a boss kill's FIGHT anchor, read off the DELIVERED room: the one entity of the report's
 * `entityType` in its level (the vanilla arm never rewrites a boss). null when the room holds none or several.
 */
export function bossAnchorOf(report, rooms) {
    const record = rooms.get(report.level)?.source?.record ?? null;
    const hits = (record?.entities ?? []).filter((x) => x.type === report.entityType);
    if (hits.length !== 1 || !Number.isFinite(hits[0].x) || !Number.isFinite(hits[0].y)) return null;
    return { x: hits[0].x, y: hits[0].y };
}

/** ⛓ LIGHTS WIRING — the map's boss row for `name` whose fight is wired NOW (its switch ON), or null. */
export function wiredBossOf(atlas, name) {
    const b = (atlas?.bosses ?? []).find((x) => x.location === name);
    const sw = b ? BOUND_BOSS_FIGHTS[b.entityType] : undefined;
    return sw && CONTACT_FIDELITY[sw] === true ? b : null;
}

/**
 * ⛓ LIGHTS WIRING — a wired boss kill's walk goal, in the EVENT goal's shape (`atlasEventGoal`): a `location` whose
 * `event.tag` is the report address — the check the game writes when the fight ends (`locationGoalServed` reads it
 * off the game) — and whose `event.obstacle` is the body, so the solver mapping hands its `clear-tag`
 * (`jsRuntimeSolver.solverGoalFor`) and refuses an unregistered verb by the solver's own reason.
 */
export function atlasBossGoal(b, name = b.location) {
    return { kind: 'location', level: b.level, tag: null, entityType: null, name,
        event: { eventId: null, tag: { level: b.address.level, tag: b.address.tag }, at: { x: b.at.x, y: b.at.y },
            obstacle: `${b.entityType}@${b.at.x},${b.at.y}` } };
}

/**
 * ⛓⛓ ENCOUNTERS — the drops the solver has an encounter EXECUTOR for: `solverBot.ENCOUNTER_EXECUTORS`'s keys
 * (L32's Bob Boss → `Fire`, L12's Witch → `Progressive Sword`, the dark sword). This file imports no model, so
 * the list is restated here and PINNED equal to the registry (`seedlingVanillaArmMap.test.js`): a new executor
 * fails that row until it is bound. An encounter row whose drop is NOT here stays refused by name
 * (`ENCOUNTER_REFUSAL`).
 */
export const BOUND_ENCOUNTER_DROPS = Object.freeze(['Fire', 'Progressive Sword']);

/** ⛓ ENCOUNTERS — why an encounter with an executor still has no cell: the atlas writes no tile for it. */
export const ENCOUNTER_ANCHOR_REFUSAL = (e, atlasId) => `"${e.location}" is an ENCOUNTER (a ${e.entityType} in level `
    + `${e.level}) the solver can serve, but ${atlasId ? `the atlas \`${atlasId}\` writes no tile for it`
        : 'the rules name no atlas this page carries'} — its goal is anchored at the location's atlas tile, and `
    + 'none is guessed';

/**
 * ⛓⛓ ENCOUNTERS — an encounter location's ANCHOR: its tile in the atlas (`regions[map_ref = level].locations[name]
 * .tile` × `tile_space.tile_size`), the coordinates the route survey's `encounterCoords` hands the solver as the
 * `encounter` goal's `at`. null when the atlas writes none.
 */
export function encounterAnchorOf(atlasDoc, e) {
    const size = Number(atlasDoc?.tile_space?.tile_size);
    const region = (atlasDoc?.regions ?? []).find((r) => r.map_ref === e.level);
    const tile = (region?.locations ?? []).find((l) => l.name === e.location)?.tile;
    if (!Number.isInteger(size) || !Array.isArray(tile) || !tile.every(Number.isInteger)) return null;
    return { x: tile[0] * size, y: tile[1] * size };
}

/** ⛓ ENCOUNTERS — the atlas a rules document names (`region_atlas[p].atlas_id`) among `atlases`, or null. */
export function rulesAtlasOf(rules, atlases = [SEEDLING_PLAYTHROUGH_ATLAS_DOC], playerId = ATLAS_CHECK_PLAYER) {
    const id = rules?.region_atlas?.[String(playerId)]?.atlas_id ?? null;
    return { atlasId: id, atlasDoc: id ? (atlases.find((a) => a?.atlas_id === id) ?? null) : null };
}

/**
 * ⛓⛓ VANILLA MAP — the Playback Bot's name → cell map for the VANILLA randomizer arm
 * (`seedling_playthrough`), in the atlas map's shape (`{entries, refused, regions, links}`), so
 * `resolveSeedlingAtlasGoal` serves both arms unchanged. Nothing is typed by hand:
 *
 *   locations  the arm's own placement table (`loaded.entries`: location → `{level, tag, entity}`),
 *              each entry's `entityType` read off the DELIVERED set — the room the game plays holds the
 *              rewrite's entity at that tag and position, not the vanilla one. An entry the delivered room
 *              does not hold is REFUSED by name. ⛓ ENCOUNTERS — an `encounters` row whose drop has an executor
 *              (`BOUND_ENCOUNTER_DROPS`) is BOUND as `{location, level, kind: 'encounter', at, drop: {item}, flag}`:
 *              `at` the location's atlas tile (`encounterAnchorOf`), `item` the row's vanilla item (the game's
 *              own drop — the row is never rewritten), `flag` the ledger's game flag (the check's source). Any
 *              other encounter row stays REFUSED by name.
 *   exits      the rules' own `flash_seedling` sidecars (`regions`), as on the atlas arm, plus the logical
 *              sub-region links (`realRoomLinks`), each refused by name.
 *   events     ⛓ OBSTACLE EVENTS — the rules' game-state events (`runtimeEventsOf`); an unknown kind is refused.
 *   credits    ⛓ rules-near-side-fixes — the events' CREDITS (`runtimeEventsOf`): each walks to its event from its own side.
 *
 * @param {object} o
 * @param {Array} o.entries      the vanilla arm's placement entries
 * @param {Array} [o.encounters] the vanilla arm's encounter rows
 * @param {Array} [o.reports]    ⛓ R4b — the boss-kill rows (`buildPlacementTable`'s `reports`), refused by name
 * @param {object} o.set         the delivered (rewritten) level set: `rooms[]` of `{id, source:{record}}`
 * @param {Map<string, object>} o.regions  regionId → `flash_seedling` payload
 * @param {object} o.rules       the raw rules.json (for the links)
 * @param {object} [o.atlasDoc]  ⛓ ENCOUNTERS — the atlas the rules name (`rulesAtlasOf`): the encounters' anchors
 * @param {string} [o.atlasId]   the id the rules name (for the refusal's wording)
 * @param {string|number|null} [o.playerId]  the loaded slot whose events are read (default `ATLAS_CHECK_PLAYER`)
 */
export function vanillaArmPlaybackMap({ entries = [], encounters = [], reports = [], set = null, regions, rules = null,
    atlasDoc = null, atlasId = null, playerId = null }) {
    const rooms = new Map((set?.rooms ?? []).map((r) => [r.id, r]));
    const bound = [];
    const refused = reports.map((r) => ({ location: r.location, why: BOSS_REPORT_REFUSAL(r) }));
    // ⛓ LIGHTS WIRING — the listed fights' rows (`BOUND_BOSS_FIGHTS`), each still REFUSED above: the resolve binds
    // one only while its switch is ON (`wiredBossOf`), so entries + refused + events still account for every location.
    const bosses = reports.filter((r) => BOUND_BOSS_FIGHTS[r.entityType] !== undefined).map((r) => ({ r, at: bossAnchorOf(r, rooms) }))
        .filter(({ at }) => at).map(({ r, at }) => ({ location: r.location, level: r.level, entityType: r.entityType,
            address: { ...r.address }, at }));
    for (const e of encounters) {
        if (!BOUND_ENCOUNTER_DROPS.includes(e.vanillaItem)) {
            refused.push({ location: e.location, why: ENCOUNTER_REFUSAL(e) });
            continue;
        }
        const at = encounterAnchorOf(atlasDoc, e);
        if (!at) {
            refused.push({ location: e.location, why: ENCOUNTER_ANCHOR_REFUSAL(e, atlasDoc ? atlasDoc.atlas_id : atlasId) });
            continue;
        }
        bound.push({ location: e.location, level: e.level, kind: 'encounter', at, drop: { item: e.vanillaItem },
            flag: e.flag ?? null, entityType: e.entityType });
    }
    for (const e of entries) {
        const record = rooms.get(e.level)?.source?.record ?? null;
        const held = (record?.entities ?? []).find((x) => x.x === e.entity?.x && x.y === e.entity?.y
            && Number(x.attrs?.tag) === e.tag);
        if (!held) {
            refused.push({ location: e.location, why: `the delivered level ${e.level} holds no entity with tag ${e.tag} `
                + `at (${e.entity?.x}, ${e.entity?.y}) — ${record ? 'the rewrite did not land there' : 'the set carries no record of that room'}` });
            continue;
        }
        bound.push({ location: e.location, level: e.level, tag: e.tag, entityType: held.type });
    }
    const ev = runtimeEventsOf(rules, roomPlayerOf(playerId));
    return { arm: RANDOMIZER_ARMS.VANILLA, entries: bound, refused: [...refused, ...ev.refused], events: ev.events,
        credits: ev.credits, regions,
        links: realRoomLinks(rules, regions), ...(bosses.length ? { bosses } : {}) };
}

/**
 * ⛓⛓ VANILLA MAP — the `flash_seedling` instance's name → cell map for a finished AP placement load
 * (`loadSeedlingRandomizer`'s result), or null. ONE decision for every arm, so the panel holds no
 * per-arm recipe:
 *   atlas      J3's map — the arm's bound table and refusals, the rules' sidecars (+ the links);
 *   vanilla    `vanillaArmPlaybackMap` over the table it built and the set it DELIVERED;
 *   generated  null (that arm's map is its assembly report, the other instance's).
 *
 * @param {object} loaded    the load's result (`arm`, `entries`, `refused`, `encounters`, `set`)
 * @param {object} rawRules  the raw rules.json
 * @param {object} [o]
 * @param {object[]} [o.atlases]  ⛓ ENCOUNTERS — the atlases this page carries (the encounters' anchors)
 * @param {string|number|null} [o.playerId]  the loaded slot (`staticData.playerId`): a room's server-built rules
 *   are keyed under the ROOM slot, so its sidecars, regions, events and atlas are read there (default
 *   `ATLAS_CHECK_PLAYER`, the slot every committed preset is keyed under)
 */
export function realRoomPlaybackMap(loaded, rawRules, { atlases = [SEEDLING_PLAYTHROUGH_ATLAS_DOC], playerId = null } = {}) {
    if (!loaded?.eligibility?.eligible || loaded.arm === RANDOMIZER_ARMS.GENERATED) return null;
    const player = roomPlayerOf(playerId);
    const regions = new Map(atlasRoomRegions(rawRules, player).map(({ region }) => [region,
        rawRules.preset_sidecars[player][region].playable_payload]));
    // ⛓ PIT PIN SOURCE GUARD (`PIT_LANDING_PICK` ON only, read on this MAIN thread): the AP pit exits' source and
    // target regions, for the exit resolve's `pitSiblings`. OFF `{}`: the map is byte-identical.
    const pit = pitExitsField(rawRules, player);
    if (loaded.arm === RANDOMIZER_ARMS.ATLAS) {
        const ev = runtimeEventsOf(rawRules, player);
        return { arm: RANDOMIZER_ARMS.ATLAS, entries: loaded.entries ?? [], refused: ev.refused.length ? [...(loaded.refused ?? []), ...ev.refused] : loaded.refused ?? [],
            events: ev.events, credits: ev.credits, regions, links: realRoomLinks(rawRules, regions), ...pit };
    }
    // The vanilla arm's result carries no `arm` field (its shape predates the other two): it is the arm
    // whose load DELIVERED a rewritten set.
    if (!loaded.set) return null;
    return { ...vanillaArmPlaybackMap({ entries: loaded.entries ?? [], encounters: loaded.encounters ?? [],
        reports: loaded.reports ?? [], set: loaded.set, regions, rules: rawRules, playerId: player,
        ...rulesAtlasOf(rawRules, atlases, player) }), ...pit };
}

const ROOMS_OF = Object.freeze({ flash_seedling_gen: 'generated rooms', flash_seedling: 'atlas rooms' });

/**
 * ⛓ W2 — the default engine loader: the engine module by a COMPUTED URL (so
 * no bundler follows it and the panel's static closure stays model-free —
 * the `seedlingRandomizerWiring` precedent in `flashPanelUI.js`).
 */
export async function defaultLoadWasmEngine(deps) {
    const url = new URL('modules/flashPanel/seedlingWasmPlayback.js', document.baseURI).href;
    const mod = await import(/* @vite-ignore */ url);
    return mod.loadWasmPlaybackEngine({ ...deps, baseUrl: document.baseURI });
}

/**
 * The refusal for a panel that is not running a runtime this instance walks:
 * the JS runtime, and ⛓ W2/WG (`wasm` true) the wasm runtime too.
 */
export function notJsRuntimeRefusal(transport, setting, substrate = SEEDLING_PLAYBACK_SUBSTRATE, wasm = false) {
    return `${substrate} regions are walked only on the Seedling JS${wasm ? ' or wasm' : ''} runtime — the Flash Panel `
        + `is running the ${transport ?? 'unknown'} runtime (setting '${setting ?? 'auto'}'); set Flash Panel → `
        + `Runtime to 'js'${wasm ? " or 'wasm'" : ''} to let the Playback Bot walk ${ROOMS_OF[substrate] ?? 'these rooms'}`;
}

/** ⛓ SOLVE AHEAD — which controller relays a chain's events (one per chain; see `_listenAhead`). */
const AHEAD_RELAYS = new WeakMap();

export class SeedlingPlaybackController {
    /**
     * @param {object} deps
     * @param {() => object|null} deps.getSurface  the panel's
     *   `seedlingPlaybackSurface()` — `{transport, setting, report, jsRuntime}`
     *   — or null when no panel is mounted
     * @param {(msg:string, level?:string) => void} [deps.log]
     * @param {(e:{substrate:string, target:object, reason:string}) => void} [deps.onWalkFailed]
     * @param {(e:{substrate:string, target:object, note:string|null, hold?:object}) => void} [deps.onWalkNote]  ⛓ S2 —
     *   the page's solver-mode notes ("solving…", a decline, a retry; null clears); ⛓ SHOW THE HOLD — a held JS
     *   solve's note also carries `hold: {elapsedMs, limitMs, budgetWork}` (the bot's Stop rides on it)
     * @param {object} [deps.timers] `{setInterval, clearInterval}` (tests)
     * @param {() => number} [deps.now]
     * @param {string} [deps.substrate]  ⛓ J3 — which substrate this instance walks
     * @param {function} [deps.resolve]  `(target, map, where) → {goal}|{refused}`
     * @param {(surface:object) => object|null} [deps.mapOf]  the name → cell map off the surface
     * @param {boolean} [deps.wasm]  ⛓ W2 — this instance walks under the wasm runtime too
     * @param {(surface:object) => object|null} [deps.wasmLevelSetOf]  ⛓ WG — the MOUNTED level set the
 *   engine stages (the generated instance); absent = the preset's map document (`wasm.mapPath`)
 * @param {(surface:object) => object|null} [deps.wasmDeliveredSetOf]  ⛓ VANILLA MAP — the REAL-room set
 *   an arm delivered (the vanilla arm's rewrite; an atlas arm's retag): the engine stages it, solver flow
 * @param {(deps:object) => Promise<object>} [deps.loadWasmEngine]  ⛓ W2 — builds the engine
     *   (`seedlingWasmPlayback.loadWasmPlaybackEngine`'s shape); tests inject a fake
     */
    constructor({
        getSurface, log = () => {}, onWalkFailed = () => {}, onWalkNote = () => {}, onAheadEvent = () => {}, getLastPlan = () => null, hostArrivals = () => false, now = () => Date.now(),
        timers = { setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h) },
        substrate = SEEDLING_PLAYBACK_SUBSTRATE, resolve = resolveSeedlingGoal, mapOf = (surface) => surface?.report ?? null,
        wasm = false, loadWasmEngine = defaultLoadWasmEngine, wasmLevelSetOf = null, wasmDeliveredSetOf = null,
    } = {}) {
        this.wasm = wasm;
        this._wasmLevelSetOf = wasmLevelSetOf;
        this._wasmDeliveredSetOf = wasmDeliveredSetOf;
        /** ⛓ VANILLA MAP — the delivered real-room set the current engine stages (null = the map document). */
        this._wasmDelivered = null;
        /** ⛓ WG — the level set the current engine was built from (null = the map document). */
        this._wasmSet = null;
        this._loadWasmEngine = loadWasmEngine;
        /** ⛓ W2 — the engine, the game it was built for, and a load in flight / its failure. */
        this._wasmEngine = null;
        this._wasmGame = null;
        this._wasmLoading = null;
        this._wasmLoadError = null;
        this._wasmLoadErrorGame = null;
        this.substrate = substrate;
        this._resolve = resolve;
        this._mapOf = mapOf;
        this._getSurface = getSurface;
        this._log = log;
        this._onWalkFailed = onWalkFailed;
        this._onWalkNote = onWalkNote;
        /** ⛓ SOLVE AHEAD — the chain's events reach the host bus through this (`flashPanel/index.js`). */
        this._onAheadEvent = onAheadEvent;
        this._getLastPlan = getLastPlan;
        this._hostArrivals = hostArrivals;
        this._aheadListened = null;
        this._aheadOff = null;
        /** ⛓ S2 — the last note relayed (null = none). */
        this.lastNote = null;
        /** ⛓ SHOW THE HOLD — the held solve's `{elapsedMs, limitMs, budgetWork}` with the last note, or null. */
        this.lastHold = null;
        this._now = now;
        this._watched = null;
        this._unwatch = null;
        this._lastTarget = null;
        this._timers = timers;
        this._pending = null;
        this._playing = false;
        this._instant = false;
        this._retry = null;
        this.lastRefusal = null;
        /** ⛓ WAVE-6 CONSUMER — the last failure's solver obstacle (plain data), or null. */
        this.lastObstacle = null;
        this.lastGoal = null;
    }

    /**
     * ⛓ SEEDLING LOOP MODE — a goal STARTS the walk: `walkTo` sets the clock running, as the Playback Bot's own
     * `walkTo` → `play()` pair always has (`playbackBotUI._publishWalkTo`). The Loops Bot block sends `walkTo`
     * alone (`loopState._handleBotExecutedAction`), and without this the JS page held its goal with a stopped
     * clock — the block parked forever (measured in-app: STUCK 90 s, nothing walked; the wasm engine plays on
     * `walkTo` already). `stop` / `reset` still stop it; `instant` keeps its mode.
     */
    walkTo(target) {
        this.lastRefusal = null;
        this._playing = true;
        const s = this._getSurface?.() ?? null;
        if (s && s.transport && !this._walks(s.transport)) return this._refuse(notJsRuntimeRefusal(s.transport, s.setting, this.substrate, this.wasm));
        const out = this._apply(target, s);
        if (out === 'pending') {
            this._hold(target);
            return true;
        }
        this._clearPending();
        return out;
    }

    play() { this._playing = true; this._instant = false; this._page()?.play(); }
    stop() { this._playing = false; this._instant = false; this._clearPending(); this.cancelAhead('stop'); this._page()?.stop(); this._wasmEngine?.stop(); }
    step() { this._page()?.step(); }
    /** The walk is played by the game's own page, which lives in the panel. */
    needsPanel() { return true; }
    instant() {
        this._playing = true;
        this._instant = true;
        this._go(this._page());
    }
    reset() { this._playing = false; this._instant = false; this._clearPending(); this.cancelAhead('reset'); this._page()?.reset(); this._wasmEngine?.stop(); }
    setRate() { /* the game's own 30 tick/s clock is the only clock */ }

    /**
     * ⛓ WALK IDENTITY (b) — the Playback Bot asks before it takes a RESTART step: null = restart now (no wasm
     * tape is playing — the JS page and every other substrate answer so, as before), else a promise that
     * resolves when the playing tape reached its held end (`engine.legEnd`), so the Restart never cuts a tape
     * at a wall-clock tick.
     */
    settleBeforeRestart() {
        if (this._page()) return null;
        return this._wasmEngine?.legEnd?.() ?? null;
    }

    /** ⛓ WALK IDENTITY — a Restart's start hop is coming: the wasm engine watches for it (`engine.expectArrival`). */
    expectArrival() {
        if (this._page()) return false;
        return this._wasmEngine?.expectArrival?.() === true;
    }

    /**
     * ⛓ SOLVER LIMIT OFF — the panel's Stop: stop the solve in flight on whichever runtime walks (the JS page's
     * `stopSolve`, the wasm engine's). Each TERMINATES its worker and FAILS the goal by name. false = none in flight.
     */
    stopSolve() {
        const p = this._page();
        if (p?.stopSolve) return p.stopSolve() === true;
        return this._wasmEngine?.stopSolve?.() === true;
    }

    /** ⛓ SOLVER LIMIT OFF — is a solve in flight on this instance's runtime (Stop is enabled only then)? */
    get solving() {
        const p = this._page();
        if (p) return p.solving === true;
        return this._wasmEngine?.solving === true;
    }

    /** ⛓ SOLVE PROGRESS — the wasm engine's solve service, or null (no engine built: nothing has solved here). */
    wasmSolveService() {
        try { return this._wasmEngine?.solveService ?? null; } catch { return null; }
    }

    /**
     * ⛓ SOLVE AHEAD (slice `seedling-solve-ahead`) — the runtime's ahead chain (`solveAheadCore.createSolveAhead`'s
     * `api`): the JS page's (`jsRuntime.solveAhead`), or this instance's wasm engine's; null = none (no page, no engine
     * built yet, a runtime that does not solve).
     */
    aheadApi(s = this._getSurface?.() ?? null) {
        try {
            if (s?.transport === 'js') return s.jsRuntime?.solveAhead ?? null;
            if (s?.transport === 'wasm' && this.wasm) return this._wasmEngine?.solveAhead ?? null;
        } catch { /* gone */ }
        return null;
    }

    /**
     * ⛓ SOLVE AHEAD — the Playback Bot's route (`playbackBot:planUpdated`'s payload; DISPLAY-ONLY for the bot's choices,
     * read here and nothing chosen from it) handed to the runtime's ahead chain as goals in rooms, read through THIS
     * instance's resolver (the mapping its `walkTo` uses). A route none of whose hops this instance resolves is not its
     * own: nothing is touched ('not-mine'). An empty plan cancels the chain. Returns the chain's answer or a reason.
     */
    setAheadRoute(plan) {
        const s = this._getSurface?.() ?? null;
        const api = this.aheadApi(s);
        if (!api) return 'no-runtime';
        if (!plan || !Array.isArray(plan.path) || plan.path.length === 0) return api.setGoals([]);
        const map = this._mapOf(s);
        if (!map) return 'no-map';
        let goals = aheadGoalsOf(plan, (target, region) => this._resolve(target, map, { liveLevel: null, region }));
        if (goals.length === 0) return 'not-mine';
        // ⛓ the JS page under a host that re-boots every arrival (the region glue's arrival teleport): each room after
        // the first is asked from that BOOT (`solveAheadPredict.predictJsArrivalRequest`), not as a continuation.
        // The head (goals[0], the room the player is in) is solved live either way; the flag rides on the goals.
        let hostReboots = false;
        try { hostReboots = s?.transport === 'js' && this._hostArrivals() === true; } catch { hostReboots = false; }
        if (hostReboots) goals = goals.map((g) => ({ ...g, arrivalBoot: true }));
        this._listenAhead(api);
        return api.setGoals(goals);
    }

    /** ⛓ SOLVE AHEAD — the wasm engine's ahead service (the route store's tap listens to it too), or null. */
    wasmAheadService() {
        try { return this._wasmEngine?.solveAhead?.aheadService ?? null; } catch { return null; }
    }

    /** ⛓ SOLVE AHEAD — a goal was handed over: a runtime that holds no route yet takes the bot's last one. */
    _aheadCatchUp(s) {
        try {
            const api = this.aheadApi(s);
            if (api && api.goals.length === 0) { const plan = this._getLastPlan?.() ?? null; if (plan) this.setAheadRoute(plan); }
        } catch { /* the chain is an addition: never the walk's failure */ }
    }

    /** ⛓ SOLVE AHEAD — stop / reset / a source change: the chain is cancelled (named). */
    cancelAhead(why) {
        const api = this.aheadApi();
        return api ? api.cancel(why) : false;
    }

    /** ⛓ SOLVE AHEAD — relay the chain's events (`deps.onAheadEvent`), once per api (a new page or engine re-listens). */
    _listenAhead(api) {
        if (this._aheadListened === api) return;
        // ONE relay per chain: the JS page's chain is shared by every controller on that page (the generated rooms' and the
        // atlas's); the one whose route it is relays it, and a second relay would publish each event twice.
        const relay = AHEAD_RELAYS.get(api);
        if (relay && relay !== this) { try { relay._aheadOff?.(); } catch { /* gone */ } relay._aheadOff = null; relay._aheadListened = null; }
        try { this._aheadOff?.(); } catch { /* gone */ }
        const runtime = this._getSurface?.()?.transport ?? null;
        this._aheadOff = api.listen?.((e) => {
            try { this._onAheadEvent({ substrate: this.substrate, runtime, ...e }); } catch { /* a listener's bug */ }
        }) ?? null;
        this._aheadListened = api; // only once listening: a throw above leaves the next call to try again
        AHEAD_RELAYS.set(api, this);
    }

    /** The page's walk state, for readouts and rows: `{state, reason, goal}` or null. */
    status() {
        const p = this._page();
        if (!p && this._wasmEngine) {
            const w = this._wasmEngine.status();
            return { state: w.phase, reason: this.lastNote, goal: w.goal, pending: this._pending?.target ?? null, wasm: w };
        }
        return p ? { state: p.state, reason: p.reason, goal: p.goal, pending: this._pending?.target ?? null } : null;
    }

    // ── internals ─────────────────────────────────────────────────────────

    /** Does this instance walk under `transport`? 'js' always; ⛓ W2 'wasm' when built with `wasm: true`. */
    _walks(transport) {
        return transport === 'js' || (this.wasm && transport === 'wasm');
    }

    /**
     * ⛓ W2 — the engine for the panel's CURRENT game, or null while it loads
     * (a load is started). A different game object (a preset switch, a
     * remount) is a new engine: the old one is stopped, never reused.
     */
    _engineFor(s) {
        const game = s.wasm?.getGame?.() ?? null;
        if (!game) return null;
        const levelSet = this._wasmLevelSetOf ? (this._wasmLevelSetOf(s) ?? null) : null;
        if (this._wasmLevelSetOf && !levelSet) return null;
        // ⛓ VANILLA MAP — the game plays the DELIVERED rooms (an apitem where the map document has a chest):
        // the engine stages those, and a new delivered set is a new engine, like a new game.
        const deliveredSet = this._wasmDeliveredSetOf ? (this._wasmDeliveredSetOf(s) ?? null) : null;
        if (this._wasmEngine && this._wasmGame === game && this._wasmSet === levelSet
            && this._wasmDelivered === deliveredSet) return this._wasmEngine;
        if (this._wasmEngine) { try { this._wasmEngine.dispose(); } catch { /* gone */ } this._wasmEngine = null; }
        if (this._wasmLoading?.game === game && this._wasmLoading.levelSet === levelSet
            && this._wasmLoading.deliveredSet === deliveredSet) return null;
        // ⛔ A load that FAILED for this game is not retried: `_applyWasm` turns it into a named refusal.
        if (this._wasmLoadError && this._wasmLoadErrorGame === game) return null;
        const loading = { game, levelSet, deliveredSet };
        this._wasmLoading = loading;
        this._wasmLoadError = null;
        this._wasmLoadErrorGame = null;
        const deps = {
            mapPath: s.wasm.mapPath,
            ...(levelSet ? { levelSet } : {}),
            ...(deliveredSet ? { deliveredSet } : {}),
            getGame: () => this._getSurface?.()?.wasm?.getGame?.() ?? null,
            getWin: () => this._getSurface?.()?.wasm?.getWin?.() ?? null,
            teleport: (p) => this._getSurface?.()?.wasm?.teleport?.(p) ?? false,
            getCheckBinding: () => this._getSurface?.()?.checkBinding ?? null,
            // ⛓ seedling-p4h-beside — the running build's manifest `capabilities` (the adoption reads AP chests by them).
            getCapabilities: () => this._getSurface?.()?.wasm?.capabilities ?? [],
            // ⛓ seedling-p4h-capability-plumbing — the same build's capabilities FOR THE MODEL (null = unknown → the default
            // build's answer, p4g): every shadow, delivery model and solve request the engine makes is built for them.
            getModelCapabilities: () => this._getSurface?.()?.wasm?.modelCapabilities ?? null,
            // ⛓ W7 — the glue query: may the engine hold the arrival it just saw (no redirect in flight)?
            getSwapState: () => this._getSurface?.()?.swapState?.() ?? null,
            // ⛓ ARRIVAL JITTER — push that teleport now (the door's room runs unheld until it lands).
            pushSwapNow: () => this._getSurface?.()?.pushSwap?.() ?? false,
            // ⛓ O3 — the solve budget knob (work units), read live at each solve's start (null = the engine's own).
            getBudgetWork: () => this._getSurface?.()?.wasm?.solverBudgetWork ?? null,
            // ⛓ SHOULD-STOP — the upgrade window (work units), read live at each solve's start (null = the engine's own).
            getUpgradeWindowWork: () => this._getSurface?.()?.solverUpgradeWindowWork ?? null,
            // ⛓ SOLVER LIMIT OFF — the backstop (ms; 0 = off), read live at each solve's start (null = the engine's own).
            getBackstopMs: () => this._getSurface?.()?.solverBackstopMs ?? null,
            // ⛓ AXE_DODGE HOOK — `on` / `off` / `default`, applied to the engine's own model at each solve.
            getAxeDodgeAskPerPreview: () => this._getSurface?.()?.wasm?.axeDodgeAskPerPreview ?? null,
            // ⛓ DASH-ONLY WINDOW — `on` / `off` / `default`, applied to the engine's own solver at each solve.
            getDashOnlyWindow: () => this._getSurface?.()?.wasm?.dashOnlyWindow ?? null,
            // ⛓ DASH-SHAPE STAMP — `{key: on/off/default}`, applied to the engine's own dash shape at each solve.
            getDashShape: () => this._getSurface?.()?.wasm?.dashShape ?? null,
            // ⛓ MID-ROOM REPLAN — the delivery gate's handle (re-read per call: a remount is a new adapter).
            getDelivery: () => this._getSurface?.()?.wasm?.delivery ?? null,
            log: this._log,
            onNote: (n) => this._relayNote(n),
            onFailed: (reason, extra) => this._fail(this._lastTarget, `the wasm playback failed: ${reason}`, extra?.obstacle ?? null, extra?.cause ?? null),
        };
        Promise.resolve().then(() => this._loadWasmEngine(deps)).then((engine) => {
            if (this._wasmLoading !== loading) { try { engine?.dispose?.(); } catch { /* gone */ } return; }
            this._wasmLoading = null;
            this._wasmEngine = engine;
            this._wasmGame = game;
            this._wasmSet = levelSet;
            this._wasmDelivered = deliveredSet;
        }, (err) => {
            if (this._wasmLoading !== loading) return;
            this._wasmLoading = null;
            this._wasmLoadError = String(err?.message ?? err);
            this._wasmLoadErrorGame = game;
        });
        return null;
    }

    _relayNote(note) {
        this.lastNote = note ?? null;
        this.lastHold = null;   // ⛓ SHOW THE HOLD — the wasm engine's notes carry no hold (JS runtime only)
        try { this._onWalkNote({ substrate: this.substrate, target: this._lastTarget, note: this.lastNote }); } catch { /* a listener's bug */ }
    }

    /** ⛓ W2 — `_apply` under the wasm runtime: true / false (refused) / 'pending'. */
    _applyWasm(target, s) {
        // ⛓ WG → §5.36 — refused before anything loads: the solver (the wasm engine's only producer) has no
        // tile goal kind — it serves a location or an exit — so waiting for the game would only delay the NO.
        if (this._wasmLevelSetOf && target?.kind !== 'location' && target?.kind !== 'exit') {
            return this._refuse(`a ${target?.kind ?? 'missing'} target is not walked in the ${ROOMS_OF[this.substrate] ?? this.substrate} `
                + 'on the wasm runtime — their tapes come from the solver, which serves a location or an exit (it has no tile goal kind)');
        }
        const map = this._mapOf(s);
        if (!map) return this._noMap(s);
        const engine = this._engineFor(s);
        if (!engine) {
            if (this._wasmLoadError && this._wasmLoadErrorGame === (s.wasm?.getGame?.() ?? null)) {
                const why = this._wasmLoadError;
                // Cleared, so the NEXT walkTo tries a fresh load (a fixed server, a new page).
                this._wasmLoadError = null;
                this._wasmLoadErrorGame = null;
                return this._refuse(`the wasm playback engine did not load: ${why}`);
            }
            return 'pending';
        }
        const liveLevel = engine.liveLevel();
        const r = this._resolve(target, map, { liveLevel, region: s.region ?? null });
        if (r.refused) return this._refuse(r.refused);
        if (r.link) return this._creditLink(r.link, s, target);
        this._lastTarget = target;
        const answer = engine.walkTo(r.goal);
        if (!answer?.ok) return this._refuse(`the wasm runtime refused ${JSON.stringify(r.goal)}: ${answer?.reason ?? 'no answer'}`);
        this.lastGoal = r.goal;
        this._aheadCatchUp(s);
        return true;
    }

    /**
     * ⛓⛓ LOGICAL LINKS (§5.17) — the route names a link between two sub-regions of one level: the region
     * binding CREDITS it at once (`surface.creditLink`; it refuses a link its gate keeps closed), and the
     * move reaches the bot as an ordinary `user:regionMove` on the next turn. Nothing is walked: the next
     * goal is a door or a location, and the solver plans the whole room to it.
     */
    _creditLink(link, s, target) {
        if (typeof s?.creditLink !== 'function') return this._refuse(SUB_REGION_LINK_REFUSAL(link));
        const out = s.creditLink(link.name);
        if (!out?.ok) return this._refuse(LINK_CREDIT_REFUSAL(link, out?.reason ?? 'no answer'));
        this._lastTarget = target;
        this.lastGoal = { kind: 'link', name: link.name, from: link.from, to: link.to, level: link.level };
        return true;
    }

    /**
     * ⛓ LOGICAL LINKS — is a walk of this instance in flight? The region glue reads no position while one
     * is (the route credits its own links); only an idle engine (or none) is not walking.
     */
    busy() {
        const p = this._page();
        if (p) return p.state === 'walking' || p.state === 'waiting';
        const w = this._wasmEngine?.status?.() ?? null;
        // 'held' counts: the game is frozen between the bot's goals, and its next goal is coming.
        return !!w && w.phase !== 'idle';
    }

    /**
     * ⛓ VANILLA MAP — no name → cell map: 'pending' while the AP placement load may still bind one, or a
     * refusal BY THE LOAD'S OWN REASON once it bound none (an ineligible load) — never
     * a silent hold until `PENDING_GIVE_UP_MS`.
     */
    _noMap(s) {
        if (!s?.apRefusal) return 'pending';
        return this._refuse(`no name → cell map for the ${ROOMS_OF[this.substrate] ?? this.substrate}: the AP placement load `
            + `bound none — ${s.apRefusal}`);
    }

    _page(surface = this._getSurface?.()) {
        return surface?.transport === 'js' ? (surface.jsRuntime?.playback ?? null) : null;
    }

    _refuse(reason) {
        this.lastRefusal = reason;
        this._log(`[playback] walkTo refused — ${reason}`, 'warn');
        return false;
    }

    /** Has the game been started (▶ Start pressed, or the page has its run)? A running game can still lack its map or its engine. */
    _gameRuns(s) {
        return s?.transport === 'wasm' ? Boolean(s.wasm?.getGame?.()) : Boolean(s?.jsRuntime?.run);
    }

    /** true / false (refused) / 'pending' (not resolvable YET). */
    _apply(target, s) {
        if (s?.transport === 'wasm' && this.wasm) return this._applyWasm(target, s);
        const page = this._page(s);
        const map = this._mapOf(s);
        if (s?.transport && !map) return this._noMap(s);
        if (!s || !s.transport || !page || !map) return 'pending';
        const delivered = this._deliveredSetGate(s);
        if (delivered !== true) return delivered;
        const liveLevel = s.jsRuntime?.run?.level ?? null;
        const r = this._resolve(target, map, { liveLevel, region: s.region ?? null });
        if (r.refused) return this._refuse(r.refused);
        if (r.link) return this._creditLink(r.link, s, target);
        // ⛓ S1 — the solver mode travels with the goal (the page may be newer than the setting's last push).
        page.setSolverWalk?.(s.solverWalk === true);
        // ⛓ SHOULD-STOP — and the upgrade window, once the panel has read it (a page's own URL knob otherwise).
        if (s.solverUpgradeWindowWork !== undefined && s.solverUpgradeWindowWork !== null) {
            page.setSolverUpgradeWindowWork?.(s.solverUpgradeWindowWork);
        }
        // ⛓ SOLVER LIMIT OFF — and the two limits, once the panel has read them: "no work limit" hands the page 0,
        // un-ticked hands it null (the page's own budget: 640, or its URL knob); the backstop hands its ms (0 = off),
        // or null at the setting's default (the page's own: 300 s, or its URL knob). The wasm engine reads the same
        // values through `getBudgetWork` / `getBackstopMs`. undefined = the panel has not read them yet.
        if (s.solverNoWorkLimit !== undefined && s.solverNoWorkLimit !== null) {
            page.setSolverBudgetWork?.(s.solverNoWorkLimit ? 0 : null);
        }
        if (s.solverBackstopMs !== undefined) page.setSolverBackstopMs?.(s.solverBackstopMs);
        const answer = page.walkTo(r.goal);
        if (!answer?.ok) return this._refuse(`the JS runtime refused ${JSON.stringify(r.goal)}: ${answer?.reason ?? 'no answer'}`);
        this.lastGoal = r.goal;
        this._lastTarget = target;
        this._aheadCatchUp(s);
        this._watch(page);
        if (this._playing) this._go(page);
        return true;
    }

    /**
     * ⛓ THE DELIVERED ROOMS FIRST (JS runtime) — true once the page PLAYS the set the AP load delivers; 'pending'
     * until then; a refusal by the delivery's own reason if it was refused. The name → cell map is bound BEFORE the
     * delivery runs (`flashPanelUI._startSeedlingRandomizer`), and the page's mount clears any goal it holds
     * (`jsRuntimeCore.mount` → `walker.setGoal(null)`), so a walk handed over in that window was dropped and the
     * bot waited on it forever (measured on CI: `bot: waiting` → `bot: idle` → `level set … mounted`). The wasm
     * engine waits the same way: it is built for the set the game plays (`_engineFor`). No delivery = nothing to wait for.
     */
    _deliveredSetGate(s) {
        const delivery = s?.levelSetDelivery ?? null;
        const want = delivery?.set?.set_id ?? null;
        if (!want) return true;
        if (s.jsRuntime?.mounted?.set?.set_id === want) return true;
        if (delivery.state === 'refused') {
            return this._refuse(`the ${ROOMS_OF[this.substrate] ?? this.substrate} were not delivered to the JS runtime: `
                + `${delivery.result?.why ?? 'the level-set delivery was refused'}`);
        }
        return 'pending';
    }

    /** Start the page's walk: `instant` (a solved plan in one burst) when asked and offered, else `play`. */
    _go(page) {
        if (!page) return;
        if (this._instant && typeof page.instant === 'function') page.instant();
        else page.play();
    }

    /** Relay the page's FAILED walks and ⛓ S2 its solver notes (one subscription per page; a remount is a new page). */
    _watch(page) {
        if (this._watched === page) return;
        this._unwatch?.();
        this._watched = page;
        this._unwatch = typeof page.onWalk === 'function' ? page.onWalk((e) => {
            if (e?.type === 'solver') {
                this.lastNote = e.message ?? null;
                // ⛓ SHOW THE HOLD — while the room is held, the note carries `hold` ({elapsedMs, limitMs, budgetWork}):
                // the bot shows Stop beside it, which calls this controller's `stopSolve` (the panel's Stop).
                this.lastHold = this.lastNote && e.hold ? { ...e.hold } : null;
                try {
                    this._onWalkNote({ substrate: this.substrate, target: this._lastTarget, note: this.lastNote,
                        ...(this.lastHold ? { hold: { ...this.lastHold } } : {}) });
                } catch { /* a listener's bug */ }
                return;
            }
            if (e?.state !== 'failed') return;
            this._fail(this._lastTarget, `the JS runtime's walk failed: ${e.message ?? page.reason ?? 'no reason given'}`, e.obstacle ?? null, e.cause ?? null);
        }) : null;
    }

    /**
     * ⛓ WAVE-6 CONSUMER — a failure that carries the solver's `obstacle` also carries, for an
     * `arrival-inside-solid`, its way out in the AP's terms (`seedlingArrivalEscape.arrivalEscape`: the Restart
     * offer and the other arrivals as AP exits, read off this instance's map `regions`). The bot decides.
     * `cause`: what the Loops panel says in the player's words (`procgenCore/playbackEvents.js`); none where it has none.
     * Never for an `arrival-inside-solid`: only a Restart helps there, so "found no way, you may need an item" would mislead.
     */
    _fail(target, reason, obstacle = null, cause = null) {
        this.lastRefusal = reason;
        this.lastObstacle = obstacle ?? null;
        this._log(`[playback] ${reason}`, 'warn');
        let escape = null;
        if (obstacle) {
            try { escape = arrivalEscape(obstacle, this._mapOf(this._getSurface?.() ?? null)?.regions ?? null); } catch { escape = null; }
        }
        try {
            this._onWalkFailed({ substrate: this.substrate, target, reason,
                ...(obstacle ? { obstacle } : {}), ...(escape ? { escape } : {}), ...(cause && !isArrivalInsideSolid(obstacle) ? { cause } : {}) });
        } catch { /* a listener's bug */ }
    }

    _hold(target) {
        this._pending = { target, since: this._now() };
        if (this._retry) return;
        this._retry = this._timers.setInterval(() => this._retryPending(), PENDING_RETRY_MS);
    }

    _retryPending() {
        if (!this._pending) { this._clearPending(); return; }
        const s = this._getSurface?.() ?? null;
        if (s && s.transport && !this._walks(s.transport)) {
            const { target } = this._pending;
            this._clearPending();
            this._fail(target, notJsRuntimeRefusal(s.transport, s.setting, this.substrate, this.wasm));
            return;
        }
        const { target } = this._pending;
        const out = this._apply(target, s);
        if (out !== 'pending') {
            this._clearPending();
            if (out === false) this._fail(target, this.lastRefusal);
            return;
        }
        if (this._now() - this._pending.since > PENDING_GIVE_UP_MS) {
            this._clearPending();
            this._fail(target, `the walkTo was never handed to the JS runtime — no `
                + `${!s ? 'flash panel' : !this._mapOf(s) ? `name → cell map for the ${ROOMS_OF[this.substrate] ?? this.substrate} (the AP placement load)`
                    : s.transport === 'wasm' ? 'started wasm game / playback engine' : 'JS runtime page'} `
                + `within ${PENDING_GIVE_UP_MS / 1000} s`, null, this._gameRuns(s) ? null : 'notRunning');
        }
    }

    _clearPending() {
        this._pending = null;
        if (this._retry) { this._timers.clearInterval(this._retry); this._retry = null; }
    }
}

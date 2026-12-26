/**
 * nesRom/features — what a world needs vs what the engine implements
 * (plan §2 "Feature check", README § Features).
 *
 * Every key of every room's payload, every obstacle library entry's keys and
 * every room's size map to ONE feature name. The engine declares a feature list
 * (S2's `engine.layout.json`; S1 uses `ENGINE_FEATURES_V1`, a placeholder). A
 * world that needs a feature the engine lacks is REFUSED BY NAME, room and
 * feature together, never half-played. A payload key nobody classified is a
 * feature too (`payload:<key>`), so a new maze mechanism is refused until
 * somebody decides what it means here: default deny.
 */

import { TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';

/** S1's placeholder engine feature list: the v1 features (plan §4). S2's layout JSON replaces it. */
export const ENGINE_FEATURES_V1 = Object.freeze(['walls', 'moves', 'rule_gates', 'items_locations', 'exits']);

/**
 * The largest room one NES screen shows, in 16 px cells, with no scrolling. The screen is 16 cells wide, but the
 * engine draws a room from tile x = 2 and an emulator or TV crops the outer 8 px, so the 16th column would be lost:
 * a room is at most 15 cells wide (⚖ the maintainer 2026-12-13 469f982b, "Cap at 15; wider waits for scrolling";
 * before S6 this allowed 16 and the engine clipped the last column). At most 14 tall (⚖ the maintainer 2026-12-14
 * 181d7db6 Q3 "Raise to 14 in S7": (30 − 2) / 2; until S7 chr.js kept rooms to 11, for the S3d hud strip). The
 * engine draws a 14-tall room 8 px higher (a vertical scroll), so all 14 rows show inside the TV crop. A wider or
 * taller room needs `scrolling` (engine 0.10.0, S10), up to `ROOM_LIMIT`.
 */
export const SCREEN_CELLS = Object.freeze({ width: 15, height: 14 });

/**
 * The largest room the NES plays at all: the largest one it was MEASURED on, Seedling's level 40 (60×58; S22, engine
 * 0.16.0, ⚖ the maintainer 2026-12-23 "A: the whole world"; from S10 to S21 it was 1,200 cells, 2026-12-15 92620a11). Every
 * step there ends inside its frame. Not a property of the data format (`ENGINE_MAX_CELLS`), so nothing derives it: a
 * bigger room is refused by name until one is measured. It needs `room_size`, a feature no engine lists.
 */
export const ROOM_LIMIT = Object.freeze({ cells: 3480, side: 64 });

/**
 * Payload key → feature. `null` = inert for the ROM (drawing or loop-mode
 * metadata nothing in `step` reads). Every other maze mechanism is named so
 * its refusal says what it is.
 */
export const PAYLOAD_FEATURES = Object.freeze({
    width: 'walls',
    height: 'walls',
    tiles: 'walls',
    entrance: 'moves',
    exits: 'exits',
    exit: 'exits', // the legacy single-exit shorthand `deserializeMazeWorld` still reads
    arrival: 'exits', // read by `resolveMazeArrival` (exitTable.js), so it only moves an entrance cell
    obstacles: 'rule_gates',
    obstacleLib: 'rule_gates',
    items: 'items_locations',
    itemLib: 'items_locations',
    longestShortestPath: null, // loop-mode cost metadata: no move reads it
    loopModeMana: null, // steps cost mana in Loop mode: charged as `manaEnabled` below
    fogEnabled: null, // a drawing flag of the maze panel
    // ── maze mechanisms the v1 engine does not implement (a later engine may: its layout's feature list decides) ──
    // S8 (engine 0.8.0): blocks, sinks and buttons. Their library entries are read key by key below (`BLOCK_KIND_KEYS`,
    // `BUTTON_KEYS`); the retired `block_strike` stays a feature of its own (deserializeMazeWorld refuses it by name).
    blocks: 'blocks',
    block_lib: 'blocks',
    block_strike: 'block_strike',
    block_sinks: 'block_sinks',
    buttons: 'buttons',
    buttonLib: 'buttons',
    action_lib: 'item_actions',
    // S15 (engine 0.13.0): the limits are `trapLimits` below
    traps: 'arrow_traps',
    trapLib: 'arrow_traps',
    // S17 (engine 0.14.0): the limits are `pullLimits` below
    pulls: 'pulls',
    pulsers: 'pulsers',
    // S9 (engine 0.9.0): a shared level world (the carrier's `shared_world`: members, owner map, links) and entry gates
    shared_world: 'shared_world',
    hazards: 'hazards',
    consumableTiles: 'consumables',
    manaTiles: 'mana',
    manaEnabled: null, // the maze panel charges the steps the ROM makes (nesMazeSession `payStep`)
    entry_gates: 'entry_gates',
    things: 'things',
    // the atlas provenance a Seedling maze carries (its room is painted from Seedling art in the JS view). Inert for
    // the ROM: ⚖ the maintainer 2026-12-14 181d7db6 Q2 "Plain look for now": a Seedling room converts with the plain
    // look (colour + letter, as a procgen maze room); Seedling art and CHR banking come later. Until S7: `atlas_art`.
    level: null,
    tile_size: null,
    origin: null,
    atlas_region: null,
    atlas_sub_region: null,
});

/**
 * ⛓ ITEM ACTIONS (S7, engine 0.7.0): the obstacle library keys of a STRUCK obstacle. `struck_by`, `struck_from` and
 * `at` are the strike (the maze's `strikeTargets`); `kind` is read only as one of `STRUCK_KINDS` (a door or a pull (S17) is
 * another mechanism): any other kind is refused as `obstacle:kind=<kind>`.
 * S20 (engine 0.15.0): a ROPE and a light POLE `activates` a token once struck (`strikeTokens.js`), and stays struck while
 * its `event` or its `opened_by` is carried. `side` is the event's provenance. On an obstacle nothing strikes, `activates`,
 * `event` and `side` are refused as `obstacle:<key>`; `opened_by` is then only the name its rule asks for (a door an event
 * opens).
 */
const OBSTACLE_ITEM_ACTION_KEYS = new Set(['struck_by', 'struck_from', 'at']);
export const STRUCK_KINDS = Object.freeze(['rock', 'rope', 'pole']);
const STRIKE_TOKEN_KEYS = new Set(['activates', 'event', 'opened_by', 'side']);

/**
 * The `action_lib` entry keys the engine reads (packWorld `roomItemActions`): `item` / `rule` (what the use needs),
 * `primitive` (`strike`, the only one the maze models), `footprint`. `condition` names the scripted step's helper and
 * `key` the JS panel's keyboard key: neither changes `step`. `push` (S8): how a use moves a struck block; `'facing'`
 * (the spear's, also the default) is played, `'away'` (Fire's `awayDelta`) is refused as `action:push=away`. Any other
 * key is refused as `action:<key>`.
 */
const ACTION_KEYS = new Set(['item', 'rule', 'primitive', 'condition', 'key', 'footprint']);
export const PUSH_MODES_PLAYED = Object.freeze(['facing']);

/**
 * ⛓ BLOCKS (S8, engine 0.8.0; the planner's Q-A ruling: as S7 played kind=rock only). A `block_lib` kind's keys:
 * `walk` (pushed by walking into it) and `struck_by` (the room actions that push it, facing) are played; `pulsed`
 * (a pulser pushes it) and `wake` (a use turns it into another kind) are refused as `block:pulsed` / `block:wake`.
 * A `pulsed: false` is no mechanism.
 */
const BLOCK_KIND_KEYS = new Set(['walk', 'struck_by']);

/**
 * ⛓ BUTTONS (S8): a `buttonLib` entry's keys. `kind` and `holds` (the token a pressed button derives) are played;
 * `latch` is played per visit (`state.latched`). A latch's `event` (a press carried as an AP event item from an earlier
 * visit) is refused as `buttons:latch_event` while LATCH_EVENT_PLAYED is false (⚖ the maintainer 2026-12-14 31a25dc5
 * Q-S8-1 "Per-visit now": latches last one visit; the event moves to S9). Any other key is refused as `button:<key>`.
 */
const BUTTON_KEYS = new Set(['kind', 'holds', 'latch']);
/**
 * S9 (engine 0.9.0; ⚖ the maintainer 2026-12-14 31a25dc5 moved it here, planner ruling 2026-12-14 Q2 (a)): a latch's
 * `event` is played as the maze plays it: the button is down while the event item is carried (the AP state carries it
 * by name; the host sends it through the ring as a local item, manifest `event`). It needs the engine's `latch_event`.
 */
export const LATCH_EVENT_PLAYED = true;

/**
 * S11 (engine 0.11.0; ⚖ the maintainer 2026-12-15 248d671d Q1 "Rocks, chest gates and locks stay open after you leave a
 * room and come back"): the keys of one entry of an obstacle's `events`. `name` is the AP event; `probe` is the side a
 * key-side lock opens from (the maze's `sidedOpeners`); `side`, `opens_from` and `raised_from` (the AP chest's one opening
 * side, slice rules-near-side-fixes) are provenance `step` never reads (the entry gates carry them). A second
 * event on one obstacle, and a `rule` of its own, are played in one form only (S22, `stackedLockPlayed`) and else refused by name.
 */
const OBSTACLE_EVENT_KEYS = new Set(['name', 'probe', 'side', 'opens_from', 'raised_from']);

/**
 * S9: obstacle kinds that are a plain gate for the ROM: a `door` (the atlas lock a button's token opens) is a
 * clear_set gate like any other; `step` never reads its kind.
 */
export const GATE_KINDS = Object.freeze(['door']);

/**
 * Obstacle library entry keys the v1 engine reads or may ignore (presentation). Any other key is a mechanism.
 * `concept` and `placement` are a concept gate's provenance (`mazeConcepts.conceptGateFor`: which concept, which of
 * its placements was selected); the gate is a SKIN over the rule gate (tier `skin`), so `step` reads neither, only
 * `clear_rule` (nes-maze-rom S4: the first maze-only concept world, `concept_maze`).
 */
const OBSTACLE_KEYS_V1 = new Set(['id', 'name', 'clear_set_type', 'clear_set', 'clear_rule',
    'color', 'symbol', 'feature', 'display', 'concept', 'placement']);

/**
 * ⛓ ARROW TRAPS (S15, engine 0.13.0; ⚖ the maintainer 2026-12-20 2817a95a "All as recommended."). The keys of a
 * `trapLib` entry: `active` (the token) and `fires` are played; any other is refused as `trap:<key>`. The engine plays one
 * trap group a room (one token, armed one way), its token held by a button of the room, each trap on a floor cell of its
 * own lane; a room that differs is refused by name (`trapLimits`).
 */
const TRAP_KEYS = new Set(['kind', 'name', 'active', 'fires']);

/** What of a room's arrow traps the engine does not play: `[feature, detail]` pairs. */
function trapLimits(p) {
    const out = [];
    const traps = p.traps ?? [], lib = p.trapLib ?? {};
    for (const [id, entry] of Object.entries(lib)) {
        for (const k of Object.keys(entry ?? {})) if (!TRAP_KEYS.has(k)) out.push([`trap:${k}`, `trap ${id} key "${k}"`]);
    }
    const groups = new Map(traps.map((t) => [`${lib[t.id]?.active}|${lib[t.id]?.fires}`, lib[t.id]]));
    if (groups.size > 1) out.push(['arrow_traps:two_groups', `${groups.size} groups of traps: ${[...groups.values()].map((e) => `"${e?.active}" ${e?.fires}`).join(', ')}`]);
    const held = new Set([...(p.buttons ?? []).map((b) => p.buttonLib?.[b.id]?.holds),
        ...(p.obstacles ?? []).map((o) => p.obstacleLib?.[o.id]?.activates)]); // S20: a rope's or a pole's
    for (const token of new Set([...groups.values()].map((e) => e?.active))) {
        if (!held.has(token)) out.push(['arrow_traps:token', `no button, rope or pole of the room holds "${token}"`]);
    }
    for (const t of traps) {
        const onLane = (t.lane ?? []).some((c) => c.x === t.x && c.y === t.y);
        if (!onLane || p.tiles?.[t.y * p.width + t.x]) out.push(['arrow_traps:cell', `the trap at (${t.x},${t.y}) is not on a floor cell of its own lane`]);
    }
    return out;
}

/**
 * ⛓ PULLS (S17, engine 0.14.0; ⚖ the maintainer 2026-12-20 a8132c46). The keys of a pull, as `checkPulls` reads them; any
 * other is refused as `pull:<key>`. The engine plays up to 8 traps a room, all with one clearance (the dots of a room turn
 * together), in a room without blocks, buttons or item actions, and no cell a trap reaches has anything on it that a step
 * would report: the maze takes an item on the cell a reel starts from, a host asks for the cell it ends on.
 * A room that differs is refused by name (`pullLimits`).
 */
const PULL_KEYS = new Set(['x', 'y', 'from', 'gate', 'yields', 'passes', 'range']);
export const MAX_ROOM_PULLS = 8;

/** What of a room's pulls the engine does not play: `[feature, detail]` pairs. */
function pullLimits(p) {
    const out = [];
    const pulls = p.pulls ?? [];
    if (pulls.length === 0) return out;
    for (const t of pulls) for (const k of Object.keys(t)) if (!PULL_KEYS.has(k)) out.push([`pull:${k}`, `the trap at (${t.x},${t.y}) has a key "${k}"`]);
    if (pulls.length > MAX_ROOM_PULLS) out.push(['pulls:count', `${pulls.length} traps, over ${MAX_ROOM_PULLS} a room`]);
    const has = [['blocks', p.blocks], ['buttons', p.buttons], ['item actions', Object.keys(p.action_lib ?? {})]].filter(([, v]) => v?.length).map(([n]) => n);
    if (has.length) out.push(['pulls:room', `a room with pulls and ${has.join(' and ')}`]);
    const clearance = (id) => { const e = p.obstacleLib?.[id] ?? {}; return JSON.stringify([e.clear_set_type ?? null, e.clear_set ?? null, e.clear_rule ?? null]); };
    if (new Set(pulls.map((t) => clearance(t.gate))).size > 1) out.push(['pulls:two_gates', `traps with different clearances: ${pulls.map((t) => `"${t.gate}"`).join(', ')}`]);
    const tells = [
        ...(p.items ?? []).map((i) => [i, 'an item']),
        ...[...(p.exits ?? []), ...(p.exit ? [p.exit] : [])].map((e) => [e, 'an exit']),
        ...(p.obstacles ?? []).filter((o) => p.obstacleLib?.[o.id]?.events?.length || p.obstacleLib?.[o.id]?.memory).map((o) => [o, 'an obstacle that stays open']),
    ];
    for (const t of pulls) {
        for (const [c, what] of tells) {
            if (c.x === t.x && c.y === t.y) out.push(['pulls:cell', `the trap at (${t.x},${t.y}) stands on ${what}`]);
            else if ((t.from ?? []).some((f) => f.x === c.x && f.y === c.y)) out.push(['pulls:cell', `the trap at (${t.x},${t.y}) grabs from (${c.x},${c.y}), which has ${what}`]);
        }
    }
    return out;
}

/** The sidecar (around `playable_payload`) keys a maze room may carry. */
const SIDECAR_KEYS = new Set(['substrate', 'render_hint', 'grid_cell', 'playable_payload', 'biome', 'grow_telemetry']);

/**
 * The maze rooms of a mixed world (⚖ the maintainer 2026-12-25 028b9ddf: the NES view plays them in the app; a room of another kind
 * stays in its own panel). A world with no maze room comes back whole, so it is refused by the name of each of its rooms.
 */
export function mazeRoomsOf(sidecars) {
    const maze = Object.entries(sidecars).filter(([, s]) => s?.substrate === 'maze');
    return maze.length ? Object.fromEntries(maze) : sidecars;
}

/**
 * Every feature each room of a world needs: `[{ room, feature, detail }]`, in
 * room order then key order. `sidecars` is `{ roomName: sidecar }` (a rules.json
 * `preset_sidecars[player]`).
 */
export function worldFeatures(sidecars) {
    const out = [];
    for (const [room, sidecar] of Object.entries(sidecars)) {
        const add = (feature, detail) => out.push({ room, feature, detail });
        if (sidecar?.substrate !== 'maze') { add(`substrate:${sidecar?.substrate}`, 'not a maze room'); continue; }
        for (const k of Object.keys(sidecar)) {
            if (SIDECAR_KEYS.has(k)) continue;
            // S9: a member of a shared level world (`shared_world: <key>`, no payload of its own) plays in its carrier's
            if (k === 'shared_world' && typeof sidecar.shared_world === 'string') { add('shared_world', `member of shared world "${sidecar.shared_world}"`); continue; }
            add(`sidecar:${k}`, `sidecar key "${k}"`);
        }
        if (sidecar.playable_payload === undefined && typeof sidecar.shared_world === 'string') continue;
        const p = sidecar.playable_payload ?? {};
        for (const k of Object.keys(p)) {
            if (!Object.hasOwn(PAYLOAD_FEATURES, k)) { add(`payload:${k}`, `unclassified payload key "${k}"`); continue; }
            const f = PAYLOAD_FEATURES[k];
            if (f === null) continue;
            // an empty mechanism list is no mechanism (the serializer omits most, a few ride as [] / {})
            const v = p[k];
            const empty = v === undefined || (Array.isArray(v) && v.length === 0)
                || (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);
            if (empty && !ENGINE_FEATURES_V1.includes(f)) continue;
            add(f, `payload key "${k}"`);
        }
        if (Number.isInteger(p.width) && Number.isInteger(p.height)
            && (p.width > SCREEN_CELLS.width || p.height > SCREEN_CELLS.height)) {
            add('scrolling', `${p.width}×${p.height} is over one screen (at most ${SCREEN_CELLS.width} wide and ${SCREEN_CELLS.height} tall)`);
            if (p.width * p.height > ROOM_LIMIT.cells || p.width > ROOM_LIMIT.side || p.height > ROOM_LIMIT.side) {
                add('room_size', `${p.width}×${p.height} is ${p.width * p.height} cells, too big for the NES (at most ${ROOM_LIMIT.cells} cells and ${ROOM_LIMIT.side} a side)`);
            }
        }
        for (const [id, entry] of Object.entries(p.obstacleLib ?? {})) {
            for (const k of Object.keys(entry ?? {})) {
                if (OBSTACLE_KEYS_V1.has(k)) continue;
                if (k === 'events') {
                    add('obstacle_events', `obstacle ${id} events`);
                    const stacked = (entry.events ?? []).length > 1, played = stacked && stackedLockPlayed(p, id, entry);
                    if (stacked && !played) add('obstacle:events_stacked', `obstacle ${id} has ${entry.events.length} events`);
                    for (const ev of entry.events ?? []) {
                        for (const ek of Object.keys(ev)) {
                            if (!OBSTACLE_EVENT_KEYS.has(ek) && !(played && ek === 'rule')) add(`obstacle:event_${ek}`, `obstacle ${id} event "${ev.name}" key "${ek}"`);
                        }
                    }
                    continue;
                }
                // The maze page's obstacle memory (`mazeRoom/mazeObstacleMemory.js`): `true` says this rock or
                // chest side stays open between visits. The ROM plays it as an obstacle with an event (`rememberedPlaces.js`,
                // S14), so it needs that feature. Any other value is refused by name.
                if (k === 'memory' && entry.memory === true) { add('obstacle_events', `obstacle ${id} is remembered`); continue; }
                if (STRIKE_TOKEN_KEYS.has(k) && entry.struck_by) {
                    add('struck_tokens', `obstacle ${id} key "${k}"`);
                    if (k === 'event' && entry.events?.length) add('obstacle:events_stacked', `obstacle ${id} has an event of its own and ${entry.events.length} more`);
                    continue;
                }
                if (k === 'opened_by') { add('rule_gates', `obstacle ${id} opened by "${entry.opened_by}"`); continue; }
                if (OBSTACLE_ITEM_ACTION_KEYS.has(k)) { add('item_actions', `obstacle ${id} key "${k}"`); continue; }
                if (k === 'kind') {
                    if (STRUCK_KINDS.includes(entry.kind)) add('item_actions', `obstacle ${id} kind "${entry.kind}"`);
                    else if (entry.kind === 'pull') add('pulls', `obstacle ${id} kind "pull"`);
                    else if (GATE_KINDS.includes(entry.kind)) add('rule_gates', `obstacle ${id} kind "${entry.kind}"`);
                    else add(`obstacle:kind=${entry.kind}`, `obstacle ${id} kind "${entry.kind}"`);
                    continue;
                }
                add(`obstacle:${k}`, `obstacle ${id} key "${k}"`);
            }
        }
        for (const [id, entry] of Object.entries(p.action_lib ?? {})) {
            for (const k of Object.keys(entry ?? {})) {
                if (k === 'push') {
                    if (!PUSH_MODES_PLAYED.includes(entry.push)) add(`action:push=${entry.push}`, `action ${id} push "${entry.push}"`);
                    continue;
                }
                if (!ACTION_KEYS.has(k)) add(`action:${k}`, `action ${id} key "${k}"`);
            }
        }
        for (const [kind, entry] of Object.entries(p.block_lib ?? {})) {
            for (const k of Object.keys(entry ?? {})) {
                if (BLOCK_KIND_KEYS.has(k) || (k === 'pulsed' && entry.pulsed === false)) continue;
                add(`block:${k}`, `block kind ${kind} key "${k}"`);
            }
        }
        for (const [feature, detail] of [...trapLimits(p), ...pullLimits(p)]) add(feature, detail);
        for (const [id, entry] of Object.entries(p.buttonLib ?? {})) {
            for (const k of Object.keys(entry ?? {})) {
                if (!BUTTON_KEYS.has(k)) { add(`button:${k}`, `button ${id} key "${k}"`); continue; }
                if (k === 'latch' && entry.latch?.event !== undefined) {
                    if (LATCH_EVENT_PLAYED) add('latch_event', `button ${id} latch event "${entry.latch.event}"`);
                    else add('buttons:latch_event', `button ${id} latch event "${entry.latch.event}" (a press carried from an earlier visit)`);
                }
            }
        }
    }
    return out;
}

/** Does `rule` hold only when `asked(part)` is true of a part of it that has to hold? (`Or`: every branch; `And`: one.) */
function impliesPart(rule, asked) {
    if (asked(rule)) return true;
    const parts = rule?.children ?? [];
    if (rule?.rule === 'And') return parts.some((c) => impliesPart(c, asked));
    return rule?.rule === 'Or' && parts.length > 0 && parts.every((c) => impliesPart(c, asked));
}

/** The move that enters a cell from its neighbour on that side. */
const MOVE_FROM = Object.freeze({ N: 'S', E: 'W', S: 'N', W: 'E' });
const PROBE_SIDE = Object.freeze({ N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } });

/**
 * ⛓ TWO LOCKS ON ONE CELL (S22, ⚖ the maintainer 2026-12-23): the one stack of events the ROM plays. One lock opens from
 * its `probe` side (the maze's `sidedOpeners`: its own `rule` is asked where the player stands before it); the other opens
 * when the cell is stepped onto. The ROM reports the first at the stand cell and the second on the cell, so a step onto the
 * cell must always have the first lock's event told or held already:
 *   - from the probe side: the cell's clearance asks for that lock's rule, or for its event;
 *   - from any other side: a wall, the room's edge, or an entry gate that asks for its event.
 * And one of those gates names the event: `sidedOpeners` sees no lock without it. Every other stack is refused by name.
 */
function stackedLockPlayed(p, id, entry) {
    const sided = entry.events.filter((e) => e.probe);
    if (entry.events.length !== 2 || sided.length !== 1 || entry.struck_by) return false;
    const [lock] = sided;
    if (!lock.rule || !PROBE_SIDE[lock.probe] || entry.clear_set_type !== 'rule') return false;
    const itsEvent = (r) => r?.rule === 'Has' && r.args?.item_name === lock.name;
    const itsRule = JSON.stringify(lock.rule);
    if (!impliesPart(entry.clear_rule, (r) => itsEvent(r) || JSON.stringify(r) === itsRule)) return false;
    const asksEvent = (gate) => gate === null || impliesPart(p.obstacleLib?.[gate]?.clear_rule, itsEvent);
    return (p.obstacles ?? []).filter((o) => o.id === id).every((o) => {
        const gates = (p.entry_gates ?? []).filter((g) => g.x === o.x && g.y === o.y);
        return gates.some((g) => g.gate !== null && asksEvent(g.gate)) && Object.entries(PROBE_SIDE).every(([side, d]) => {
            if (side === lock.probe) return true;
            const x = o.x + d.x, y = o.y + d.y;
            const wall = x < 0 || y < 0 || x >= p.width || y >= p.height || p.tiles?.[y * p.width + x] === TILE_WALL;
            const gate = gates.find((g) => g.dir === MOVE_FROM[side]);
            return wall || (gate !== undefined && asksEvent(gate.gate));
        });
    });
}

/** The distinct features of a world, sorted. */
export function featureSet(sidecars) {
    return [...new Set(worldFeatures(sidecars).map((f) => f.feature))].sort();
}

/**
 * Refuse a world that needs a feature the engine lacks. Throws one Error naming
 * every (room, feature) pair; returns the feature set when all are implemented.
 */
export function checkWorldFeatures(sidecars, engineFeatures = ENGINE_FEATURES_V1, engineName = 'engine v1 (placeholder)') {
    const have = new Set(engineFeatures);
    const missing = worldFeatures(sidecars).filter((f) => !have.has(f.feature));
    if (missing.length > 0) {
        const grouped = new Map();
        for (const m of missing) {
            const k = `room ${m.room} uses ${m.feature}`;
            if (!grouped.has(k)) grouped.set(k, []);
            grouped.get(k).push(m.detail);
        }
        const lines = [...grouped].map(([k, details]) => `${k} (${details.join('; ')})`);
        const err = new Error(`nesRom features: ${engineName} does not implement what this world needs:\n  ${lines.join('\n  ')}`);
        err.missing = missing;
        throw err;
    }
    return featureSet(sidecars);
}

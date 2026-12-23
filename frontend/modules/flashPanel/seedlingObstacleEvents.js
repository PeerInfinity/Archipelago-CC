/**
 * flashPanel/seedlingObstacleEvents — **A SAVED OBSTACLE STATE AS AN AP EVENT**
 * (RULES `rules-obstacle-events`).
 *
 * ⚖ The user (2026-10-05): *"The broken state of some obstacles is saved in the
 * save data. We might need to set up Archipelago logic to track which things
 * were broken."* The guarantee is **break before first use**: a door whose game
 * landing is INSIDE such an obstacle is usable only once the obstacle's flag is
 * cleared, so the edge needs the flag, and the planner treats an unmet flag as a
 * goal visited first (like fetching a key). Not eager breaking. The backstop is
 * the Menu's Restart (`exporter[p].return_to_menu`) plus the solver's named
 * refusal (`obstacle.kind 'arrival-inside-solid'`).
 *
 * ⛓ THE INPUT IS THE FIDELITY ARRIVAL CENSUS (`seedlingDemo/fidelityArrival.js`
 * `arrivalSolidCensus`): one row per (game landing, persistence-decided solid),
 * each MEASURED on the model with the flag held and with it cleared. Which rows
 * become events is read off those measurements, never off a class list:
 *   - held: inside AND stuck, cleared: outside (or free once every flag of a
 *     stacked landing is cleared) → the flag gates the landing edge;
 *   - held: inside but NOT stuck → nothing to gate (`skipped`, named);
 *   - a clear that ADDS the solid (`flagHolds.inside` false, a FallRock) or one
 *     that leaves the box inside → REFUSED by name: AP has no `Not(event)`, and
 *     a rule this module cannot state is never guessed.
 *
 * THE SCHEMA (reviewed with the JS arc; the readers key on `event_id`):
 *   one EVENT LOCATION per flag `{level, tag}`, in the AP region on the
 *   obstacle's OPEN side, holding a locked event item of the same name:
 *     name        `L<level> flag <tag>: <class>@<x>,<y> cleared`
 *     event_id    `flag:L<level>:<tag>`
 *     event_kind  `'game_state'` — the state manager NEVER auto-collects it
 *                 (`stateManager/core/eventKinds.js`): the game's own flag does
 *     obstacle    `{level, tag, class, x, y}` (the solid entity)
 *     action      `{verb, item}` — the census's `FLAG_ACTIONS` row: what clears
 *                 the flag, and the game inventory flag it needs (or null)
 *     side        the AP region the event sits in
 *     across      the AP regions on the obstacle's FAR side (the other sub-regions its footprint
 *                 touches; empty when it touches only `side`). A walk that crosses between `side`
 *                 and one of them at the event's cost passes THROUGH the obstacle — which, in the
 *                 game, breaks it (the survey credits the event there; added for the leg walk)
 *     access_rule the obstacle's own crossing cost, as the transcription prices
 *                 it (True_ when it prices none)
 *   EDGES: every departure whose landing is inside the obstacle gets
 *   `And(<its rule>, Has(<event item>))`; a landing inside STACKED solids needs
 *   every one of their events.
 *
 * Pure: the caller (the playthrough generator) supplies the atlas-side answers
 * through `ctx`, so the rows can be driven from a fixture in the unit tests.
 */

/** The kind every obstacle event carries: state the GAME keeps, which logic must never assume. */
export const OBSTACLE_EVENT_KIND = 'game_state';

/** `flag:L<level>:<tag>` — the stable id the runtime collector keys on. */
export const obstacleEventId = ({ level, tag }) => `flag:L${level}:${tag}`;

/** `{level, tag}` back out of an event id, or null when it is not one. */
export function parseObstacleEventId(id) {
    const m = /^flag:L(\d+):(\d+)$/.exec(String(id ?? ''));
    return m ? { level: Number(m[1]), tag: Number(m[2]) } : null;
}

/**
 * ⛓ rules-spinner-alias-guards (b) — **NO EVENT ON A TAG −1 ALIAS SLOT.** A writer carrying tag −1 in level N+1 writes
 * `levelPersistence[30(N+1) − 1]` = `{N, 29}` (`Main.as:222`, no bounds check; `Game.as:1902-1904`), so an event minted
 * there would be collected by that writer's kill or break, an action its rule never prices. Refused BY NAME, with the
 * writer(s) named.
 *
 * Pure like the rest of this module: `writers` is `seedlingDemo/outOfBandAliases.aliasWritersOf(map)` — `[{level, tag,
 * from, id, as3}]`, `level`/`tag` the alias address — handed in by the producer.
 *
 * @param {object[]} events every event the producer will compile (`fields.event_id` = `flag:L<level>:<tag>`)
 * @param {object[]} writers the map's tag −1 writers and the address each lands on
 * @returns {object[]} `events`, unchanged, when none sits on an alias slot
 */
export function refuseAliasedEvents(events, writers) {
    if (!Array.isArray(writers)) throw new Error('alias events: `writers` must be the map\'s tag -1 writers (an array)');
    const at = new Map();
    for (const w of writers) {
        const k = obstacleEventId(w);
        if (!at.has(k)) at.set(k, []);
        at.get(k).push(`${w.id} (L${w.from}, ${w.as3})`);
    }
    const refused = [];
    for (const e of events ?? []) {
        const id = e?.fields?.event_id;
        if (at.has(id)) {
            refused.push(`"${e.name}" (${id}) sits on the slot the tag -1 write of ${at.get(id).join(', ')} clears — `
                + 'Main.as:222 indexes level * 30 + tag with no bounds check, so -1 in level N+1 is {N,29}');
        }
    }
    if (refused.length > 0) {
        throw new Error(`alias events: ${refused.length} event(s) on a tag -1 alias slot refused —\n  ${refused.join('\n  ')}`);
    }
    return events;
}

/** The event's display name (also its event item's name). */
export const obstacleEventName = ({ level, tag, cls, x, y }) => `L${level} flag ${tag}: ${cls}@${x},${y} cleared`;

/** `breakablerock@80,112` → `{cls, x, y}`. */
export function parseSolidId(id) {
    const m = /^([a-z0-9_]+)@(-?\d+),(-?\d+)$/i.exec(String(id ?? ''));
    if (!m) throw new Error(`obstacle events: solid id "${id}" is not <class>@<x>,<y>`);
    return { cls: m[1], x: Number(m[2]), y: Number(m[3]) };
}

const landingKey = (L) => `L${L.from} ${L.door} -> L${L.level} (${L.x},${L.y})`;

/**
 * One census row's verdict: `'gate'`, `'skip'` (the box can walk out), or a
 * refusal reason.
 */
export function rowVerdict(row) {
    if (!row.flag) return { refuse: `${row.solid}: no persistence flag decides it — the map would have to be wrong` };
    if (!row.flagHolds?.inside) {
        return { refuse: `${row.solid} flag {${row.flag.level},${row.flag.tag}}: a clear ADDS this solid (${row.response}) — `
            + 'the edge would need NOT(event), which an AP rule cannot say' };
    }
    if (!row.flagHolds.stuck) return { skip: `${row.solid}: the landing is inside it but the box walks out` };
    if (!row.flagCleared) return { refuse: `${row.solid}: the census did not measure the cleared state` };
    if (row.flagCleared.inside) {
        return { refuse: `${row.solid} flag {${row.flag.level},${row.flag.tag}}: clearing the flag leaves the box inside — `
            + 'the flag is not what decides this arrival' };
    }
    if (row.flagCleared.stuck && !(row.allCleared && !row.allCleared.stuck && !row.allCleared.inside)) {
        return { refuse: `${row.solid}: the box is still stuck with every measured flag cleared — another solid decides it` };
    }
    return { gate: true };
}

/**
 * ⛓ The SELECTION pass of `deriveObstacleEvents` — which census rows become events (`rowVerdict`, one solid per flag),
 * keyed by flag, and the landings they gate. It depends on the rows alone (no atlas), so a reader that needs only the
 * NAMES the producer will mint (`obstacleEventNames`) asks the same pass the events are made from (session
 * tile-fire-breaks-rocks: a rock's own cleared event is credited only where it is minted). Throws by name on a refusal.
 */
export function selectObstacleEvents(rows) {
    const byFlag = new Map();
    const byLanding = new Map();
    const skipped = [];
    const refused = [];
    for (const row of rows) {
        const v = rowVerdict(row);
        if (v.skip) { skipped.push(`${landingKey(row.landing)}: ${v.skip}`); continue; }
        if (v.refuse) { refused.push(`${landingKey(row.landing)}: ${v.refuse}`); continue; }
        const id = obstacleEventId(row.flag);
        const solid = parseSolidId(row.solid);
        if (!byFlag.has(id)) {
            byFlag.set(id, { row, solid });
        } else if (byFlag.get(id).row.solid !== row.solid) {
            refused.push(`${landingKey(row.landing)}: flag ${id} decides two solids (${byFlag.get(id).row.solid}, ${row.solid})`);
            continue;
        }
        const lk = landingKey(row.landing);
        if (!byLanding.has(lk)) byLanding.set(lk, { landing: row.landing, ids: [] });
        if (!byLanding.get(lk).ids.includes(id)) byLanding.get(lk).ids.push(id);
    }
    if (refused.length > 0) {
        throw new Error(`obstacle events: ${refused.length} census row(s) refused —\n  ${refused.join('\n  ')}`);
    }
    return { byFlag, byLanding, skipped, refused };
}

/** The names of the obstacle events `deriveObstacleEvents(rows, …)` mints, in its order. */
export function obstacleEventNames(rows) {
    return [...selectObstacleEvents(rows).byFlag].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
        .map(([, { row, solid }]) => obstacleEventName({ ...row.flag, ...solid }));
}

/**
 * Census rows → the compiler's `events` + `exitGates`.
 *
 * @param {object[]} rows `arrivalSolidCensus` rows
 * @param {object} ctx
 * @param {(landing:object) => {region_id:string, exit_id:string}|Array<{region_id:string, exit_id:string}>} ctx.departure
 *   the atlas endpoint(s) whose connection lands on the landing (⛓ ER E4a: under a shuffled layout, the doc's
 *   connections that end at its arrival exit — each gets the gate)
 * @param {(row:object, solid:{cls,x,y}) => {region_id:string, sub_region?:string, side:string, across?:string[]}} ctx.place
 *   where the event sits (the obstacle's open side); throws by name when it cannot say
 * @param {(row:object, solid:{cls,x,y}) => object|null} ctx.rule the obstacle's own crossing cost as a
 *   rules.json rule, null when the transcription prices none
 * @returns {{events:object[], exitGates:object[], skipped:string[], refused:string[]}}
 */
export function deriveObstacleEvents(rows, ctx) {
    const { byFlag, byLanding, skipped, refused } = selectObstacleEvents(rows);

    const events = [];
    const nameOf = new Map();
    for (const [id, { row, solid }] of [...byFlag].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))) {
        const name = obstacleEventName({ ...row.flag, ...solid });
        const place = ctx.place(row, solid);
        nameOf.set(id, name);
        events.push({
            region_id: place.region_id,
            ...(place.sub_region === undefined ? {} : { sub_region: place.sub_region }),
            name,
            access_rule: ctx.rule(row, solid) ?? null,
            fields: {
                event_id: id,
                event_kind: OBSTACLE_EVENT_KIND,
                obstacle: { level: row.flag.level, tag: row.flag.tag, class: solid.cls, x: solid.x, y: solid.y },
                action: { verb: row.action ?? null, item: row.item ?? null },
                side: place.side,
                across: place.across ?? [],
            },
        });
    }

    const exitGates = [];
    for (const { landing, ids } of [...byLanding.values()]) {
        const has = ids.map((id) => ({ rule: 'Has', args: { item_name: nameOf.get(id) } }));
        for (const dep of [].concat(ctx.departure(landing))) {
            exitGates.push({ ...dep, rule: has.length === 1 ? has[0] : { rule: 'And', children: has } });
        }
    }
    exitGates.sort((a, b) => a.region_id.localeCompare(b.region_id, 'en', { numeric: true })
        || a.exit_id.localeCompare(b.exit_id, 'en', { numeric: true }));
    return { events, exitGates, skipped, refused };
}

/** Every item name a rules.json rule mentions (`Has`, `HasAny`/`HasAll`, nested). */
export function ruleItemNames(rule) {
    if (!rule || typeof rule !== 'object') return [];
    return [
        ...(typeof rule.args?.item_name === 'string' ? [rule.args.item_name] : []),
        ...(Array.isArray(rule.args?.item_names) ? rule.args.item_names : []),
        ...(rule.children ?? []).flatMap(ruleItemNames),
    ];
}

/**
 * ⛓⛓ RULES lock-events — **A LATCHING ONE-SIDED LOCK AS AN AP EVENT.** A BossLock opens only from the row
 * under it (`BossLock.as:58-63`) and, once open, its tag keeps it open (`setPersistence(tag, false)`; `check()`
 * removes it on every later build). From the north the game BUILDS it closed unless that flag was cleared
 * (fidelity STANCE; witnessed on the wasm by `probe-seedling-bosslock-latch.mjs`). RULES (A) priced the far
 * side's return as `And(CanReachRegion(<south>), <key>)`, which never asks whether the lock was OPENED; this
 * prices it as the lock's event, which the game's own flag sets.
 *
 * The input is the analyzer's `latch_projection` (`regionAtlasAnalyzer.analyzeRegion` with `latchEvent`): the
 * internal exit rows whose rule changed when each latched cell is priced as `Has(<its event>)`. So the set is
 * derived, never typed: a lock no return row crosses (it separates nothing, or both sides open) mints no event.
 *
 * Same schema as the obstacle events (`event_id: flag:L<level>:<tag>`, `event_kind: 'game_state'`, `obstacle`,
 * `action`, `side`, `across`); `access_rule` = what OPENING it costs from its open side, as the analyzer priced
 * the step into the cell (its key, and whatever material lies between); `side` = the one component that opens it.
 * An event the obstacle census already minted (same `event_id`) is REUSED, never duplicated; one whose name or
 * side disagrees is refused by name.
 *
 * @param {object[]} projection `{region_id, from, to, base_rule, access_rule}` per changed internal exit
 * @param {object} ctx
 * @param {(itemName:string, regionId:string) => object|undefined} ctx.lockOf the lock behind an event item name
 *   minted for that region's latches: `{level, tag, cls, x, y}`
 * @param {(lock:object, regionId:string) => {region_id, sub_region?, side, across}} ctx.place its open side
 * @param {(lock:object, regionId:string) => object} ctx.rule what opening it costs (a rules.json rule)
 * @param {(cls:string) => {verb:string|null, item:string|null}} ctx.action
 * @param {object[]} [ctx.existing] events already minted (the obstacle events)
 * @returns {{events:object[], internalExitRules:object[], reused:string[]}}
 */
export function deriveLockEvents(projection, ctx) {
    const existing = new Map((ctx.existing ?? []).map((e) => [e.fields?.event_id, e]));
    const events = new Map();
    const reused = new Set();
    const internalExitRules = [];
    for (const row of projection) {
        const names = [...new Set(ruleItemNames(row.access_rule).filter((n) => ctx.lockOf(n, row.region_id)))];
        if (names.length === 0) {
            throw new Error(`lock events: ${row.region_id} ${row.from} -> ${row.to} changed with no lock event in its rule`);
        }
        for (const name of names) {
            const lock = ctx.lockOf(name, row.region_id);
            const id = obstacleEventId(lock);
            if (events.has(id) || reused.has(id)) continue;
            const place = ctx.place(lock, row.region_id);
            const prior = existing.get(id);
            if (prior) {
                if (prior.name !== name || prior.fields.side !== place.side) {
                    throw new Error(`lock events: ${id} is already the obstacle event "${prior.name}" @ ${prior.fields.side}; `
                        + `the lock would be "${name}" @ ${place.side}`);
                }
                reused.add(id);
                continue;
            }
            const { verb = null, item = null } = ctx.action(lock.cls) ?? {};
            events.set(id, {
                region_id: place.region_id,
                ...(place.sub_region === undefined ? {} : { sub_region: place.sub_region }),
                name,
                access_rule: ctx.rule(lock, row.region_id) ?? null,
                fields: {
                    event_id: id,
                    event_kind: OBSTACLE_EVENT_KIND,
                    obstacle: { level: lock.level, tag: lock.tag, class: lock.cls, x: lock.x, y: lock.y },
                    action: { verb, item },
                    side: place.side,
                    across: place.across ?? [],
                },
            });
        }
        internalExitRules.push({ region_id: row.region_id, from: row.from, to: row.to, expect: row.base_rule, rule: row.access_rule });
    }
    const byId = (a, b) => a.fields.event_id.localeCompare(b.fields.event_id, 'en', { numeric: true });
    return { events: [...events.values()].sort(byId), internalExitRules, reused: [...reused].sort() };
}

/**
 * ⛓⛓ RULES rocklock-pocket — **AN ENCOUNTER LOCK THAT ONE SIDE CANNOT CLEAR IS THAT SIDE'S EVENT, NOT ITS WEAPON.**
 * A `tSet == -1` lock (`Lock.checkEnemies`, `Puzzlements/Lock.as:111`; `RockLock.update`, `RockLock.as:52`) opens
 * when `Game.totalEnemies() == 0`, and the kill-lock census (`seedlingPlaythroughOverlay.killLockRoomRuling`) prices
 * crossing it as the conjunction of its counted bodies' kill arms — from EITHER side. That holds only on a side the
 * player can reach those bodies from. While the lock is shut it is `Solid` (`RockLock.as:19,27`, `Lock.as:34`), so it
 * CUTS the room. A body is reached from a side when:
 *   - it stands in that side's own component, every kill-lock of the room shut (the player walks up to it); or
 *   - it can be hit ACROSS the cut. The slash is `collideLine("Solid", …)`-tested EXCEPT with the Ghost Sword or on a
 *     Flyer (`Player.as:917`); the Spear's thrust is NOT line-tested at all (`Player.as:966-985`: a 32x5
 *     `collideRectInto`); a `WandShot` stops at `Solid` (`WandShot.as:69`, its `solids`). So a body the farther of
 *     those two rects could reach from the side's tiles (`a.reach` / the body's `reach`), or a chaser that comes within
 *     its own `runRange` of them (`combat.ENEMY_CLASSES[tag].aggro`, e.g. `Puncher.as:22`) and parks against the
 *     Solid between them, is reached ACROSS: by those two arms and no other.
 * A side with a body reached by NEITHER cannot clear the room with any inventory: it `cannot`.
 *
 * ⛓ RULES l60-l71-killlock — **`across` IS THE GAME'S VERDICT, NOT A DOUBT.** This grade was `undecided` (today's
 * weapon rule kept) until the game was asked (`probe-seedling-killlock-arms.mjs`, wasm, one arm at a time, the player
 * kept to the side's own tiles):
 *   - L60's L61 pocket: `jellyfish@120,112` floats over the pit to the pocket's edge, where any arm kills it;
 *     `jellyfish@56,64` (`runRange` 160, `Jellyfish.as:22`) runs at the player and parks on the far face of
 *     `lock@128,80`. The sword, the dark sword, the wand and the dark shield never hurt it there; the Spear's thrust and
 *     the Ghost Sword's slash each kill it through the shut lock, and the game then writes the flag and opens the lock.
 *   - L71's `lock@112,192`: the five lavarunners (`runRange` 80, `Bob.as:21`) stand on floor in a walled 3x3 chamber
 *     neither side walks into. From the L85 pocket and from the button cell alike they run at the player and park on
 *     the far face of the WALL, where the same two arms kill them and no other does.
 * So a side graded `across` clears the room with an arm that passes a `Solid`, and with nothing else.
 *
 * A side that cannot clear crosses only once the lock is OPEN, which the game records when its tag is >= 0
 * (`RockLock.check`, `RockLock.as:34-37`; `Lock.check`, `Lock.as:42`: removed on every later build): the caller makes
 * the cell a LATCH entered from that side, and the analyzer prices the crossing as the lock's event, collected on the
 * side that clears it (`deriveLockEvents`). A tag < 0 records nothing: that entry is then walled. An `across` side
 * crosses on the same event OR its own across-the-cut arm.
 *
 * Pure geometry over the grid: the caller supplies passability and the bodies.
 *
 * @param {object} a
 * @param {number} a.width
 * @param {number} a.height
 * @param {number} a.tile the tile size in pixels
 * @param {(x:number, y:number) => boolean} a.passable a cell the flood may walk (permissive: any cell that is not
 *   wall or sink — gated material counts, which can only make a side clear MORE rooms, the old rule's direction)
 * @param {number[][]} a.lockTiles this lock's tiles
 * @param {Set<string>} a.closed every `"x,y"` the room's shut kill-locks claim (never walked)
 * @param {{at:string, centre:number[], runRange:number|null, reach?:number, through?:boolean}[]} a.bodies the counted
 *   bodies that do not die on their own; `runRange` = the distance under which it runs at the player (null = it never
 *   does); `reach` = the farthest an across-the-cut arm reaches it from (default `a.reach`); `through: false` = no
 *   arm that passes a `Solid` hurts this body (it is then reached only by standing in the side)
 * @param {number} [a.reach] the farthest an across-the-cut arm reaches from the player's centre
 * @param {(start:number[], tiles:Set<string>) => number[][]} [a.reachable] ⛓⛓ RULES l99-sided-killlock: the player's
 *   reachable CENTRES (pixels) from the cell `start`, never leaving `tiles` (the side's tile flood). When given, a side
 *   is one component of those points, not of tiles — a tile side the model's own solids cut in two (L99: a cliffside's
 *   pixel mask) is two sides — and a body's distance is measured from those points, the way a chaser measures its
 *   `runRange` (`Bob.as:58`: to the player's position), not from the nearest corner of a tile no centre reaches. Without
 *   it, the tile reading stands (every caller before this one).
 * @returns {{steps:{tile:number[], dir:string}[], size:number, verdict:'clears'|'cannot'|'across',
 *   beyond:string[], across:string[], nearest?:object}[]} per side: the steps INTO the lock from it, and why
 *   (`nearest`, with `reachable`: per body not standing in the side, its distance from the side's nearest centre)
 */
export const ENCOUNTER_DIRS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
export function encounterLockSides({ width, height, tile, passable, lockTiles, closed, bodies, reach, reachable }) {
    const inGrid = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
    const walk = (x, y) => inGrid(x, y) && !closed.has(`${x},${y}`) && passable(x, y);
    const flood = (sx, sy) => {
        const seen = new Set([`${sx},${sy}`]);
        const queue = [[sx, sy]];
        while (queue.length > 0) {
            const [x, y] = queue.pop();
            for (const [dx, dy] of Object.values(ENCOUNTER_DIRS)) {
                const k = `${x + dx},${y + dy}`;
                if (seen.has(k) || !walk(x + dx, y + dy)) continue;
                seen.add(k);
                queue.push([x + dx, y + dy]);
            }
        }
        return seen;
    };
    const sides = [];
    for (const [tx, ty] of lockTiles) {
        for (const [dir, [dx, dy]] of Object.entries(ENCOUNTER_DIRS)) {
            // The step INTO the lock moving `dir` starts on the cell behind it.
            const [nx, ny] = [tx - dx, ty - dy];
            if (!walk(nx, ny)) continue;
            if (reachable) {
                // ⛓⛓ RULES l99-sided-killlock: the start cell's reachable centres, inside its tile side.
                const tileSide = sides.find((s) => s.tileSide.has(`${nx},${ny}`))?.tileSide ?? flood(nx, ny);
                const points = reachable([nx, ny], tileSide);
                // A cell the tile flood walks but where the player's box has no free position is no step into the lock.
                if (points.length === 0) continue;
                let side = sides.find((s) => s.tileSide === tileSide && points.some(([x, y]) => s.keys.has(`${x},${y}`)));
                if (!side) {
                    const keys = new Set(points.map(([x, y]) => `${x},${y}`));
                    const tiles = new Set(points.map(([x, y]) => `${Math.floor(x / tile)},${Math.floor(y / tile)}`));
                    side = { tiles, tileSide, points, keys, steps: [] };
                    sides.push(side);
                }
                side.steps.push({ tile: [tx, ty], dir });
                continue;
            }
            let side = sides.find((s) => s.tiles.has(`${nx},${ny}`));
            if (!side) {
                side = { tiles: flood(nx, ny), steps: [] };
                sides.push(side);
            }
            side.steps.push({ tile: [tx, ty], dir });
        }
    }
    // The nearest a point of the side's tiles comes to a body's centre (⛓⛓ RULES l99-sided-killlock: with `reachable`,
    // the nearest reachable centre).
    const distance = (side, [cx, cy]) => {
        let best = Infinity;
        if (side.points) {
            for (const [x, y] of side.points) best = Math.min(best, Math.hypot(x - cx, y - cy));
            return best;
        }
        for (const k of side.tiles) {
            const [x, y] = k.split(',').map(Number);
            const px = Math.max(x * tile, Math.min(cx, (x + 1) * tile));
            const py = Math.max(y * tile, Math.min(cy, (y + 1) * tile));
            best = Math.min(best, Math.hypot(px - cx, py - cy));
        }
        return best;
    };
    // A body stands in a side when its centre's tile, or (a body whose own solid fills its tile) a 4-neighbour of it, is there.
    const standsIn = (side, [cx, cy]) => {
        const [x, y] = [Math.floor(cx / tile), Math.floor(cy / tile)];
        return [[0, 0], ...Object.values(ENCOUNTER_DIRS)].some(([dx, dy]) => side.tiles.has(`${x + dx},${y + dy}`));
    };
    return sides.map((side) => {
        const beyond = [];
        const across = [];
        const nearest = {};
        for (const b of bodies) {
            if (standsIn(side, b.centre)) continue;
            const d = distance(side, b.centre);
            if (side.points) nearest[b.at] = Math.round(d * 10) / 10;
            if (b.through !== false && (d <= (b.reach ?? reach) || (b.runRange !== null && d <= b.runRange))) across.push(b.at);
            else beyond.push(b.at);
        }
        const verdict = beyond.length > 0 ? 'cannot' : across.length > 0 ? 'across' : 'clears';
        return { steps: side.steps, size: side.tiles.size, verdict, beyond, across, ...(side.points ? { nearest } : {}) };
    });
}

/**
 * ⛓⛓ RULES l38-button-event — **A CROSS-ROOM BUTTON PRESS AS AN AP EVENT.** A `ButtonRoom` whose `room >= 0`
 * writes `Game.setPersistence(t, persist, room)` (`ButtonRoom.as:93`): its TSET, as a tag, in ANOTHER level, with
 * `persist = !flip` — `flip` = a CLEAR. L38's `buttonroom@32,48 {t 8, flip 1, room 39}` clears `{39,8}`, and
 * L39's plug `wandlock@144,592 {tset -1, tag 8}` is then left out of the build (`Lock.check()`). The overlay priced
 * that plug FREE ("the button half is choreography", `seedlingPlaythroughOverlay.lockRuling`), which never asked
 * whether the button was PRESSED — RULES (A)'s `CanReachRegion` shape one level over. Witnessed on the wasm by
 * `probe-seedling-cross-room-button.mjs` (the press writes `{39,8}` to `persistence_cleared`; the plug is built
 * gone with it and standing without it).
 *
 * The rows are every cross-room button of the map (`crossRoomButtonsOf`), never a list. Per (button, target):
 *   - a CLEAR of a target the caller says it prices FREE on the button's account → ONE event: `obstacle` = the
 *     TARGET `{level, tag, class, x, y}` (the flag the game writes, so the collector keys off it), `side` = the
 *     presser's AP region (in the PRESSER's level — the one schema delta: `obstacle.level` may differ from
 *     `side`'s), `across` = [] (pressing is not crossing: no hop credits it; a route meets it goal-first),
 *     `action {verb: 'press', item: null, presser: {level, class, x, y}}`, `access_rule` = standing on the
 *     button within `side` (`ctx.reach`); and the caller's `gates(target)` departures get `Has(<event>)`;
 *   - ⛓⛓ RULES darktrap-events: a target solid in neither state whose clear REMOVES other bodies (`ctx.kills`: a
 *     `LightPole` whose light then kills the `DarkTrap`s it reaches, `poleLightReaches`) opens the same way — the
 *     barrier is those bodies, and the event is still the TARGET's flag (the flag the press writes; the solver's
 *     `execCrossRoomPress` checks `presser.room === flag.level && presser.t === flag.tag`). When the target's own
 *     level has a second way to clear it (`ctx.inRoom`: a pole is also lit by a Spear thrust), every gate is
 *     `Or(Has(<event>), <that way>)` — ⛓ RULES l63-darktrap: except a door `ctx.gates` marks `arm: false` (its side
 *     holds no STANCE for that way, `poleThrustStances`), which costs `Has(<event>)` alone;
 *   - a clear that ADDS the target's solid (a FallRock's `arm`), a target that is solid in neither state and kills
 *     nothing, or one the rules already price without the button → `skipped`, by name;
 *   - a SET (`flip` 0) of a target the clear would open → REFUSED by name (it would need `Not(event)`).
 * An event already minted with the same `event_id` is reused (refused by name if its name or side differs).
 *
 * @param {object[]} rows `crossRoomButtonsOf(map)`
 * @param {object} ctx
 * @param {(target:object) => {effect:'opens'|'closes'|null, why:string}} ctx.effect what a clear does to its solid
 * @param {(target:object) => {free:boolean, why:string}} ctx.pricedByButton does the transcription price it free
 *   only because of the button
 * @param {(presser:object) => {region_id, sub_region?, side}} ctx.place the presser's AP region
 * @param {(presser:object) => object|null} ctx.reach standing on the presser within `side` (null = True_)
 * @param {(target:object, eventName:string) => {region_id:string, exit_id:string, arm?:boolean}[]} ctx.gates the
 *   crossings through the target, as departures (throws by name when it cannot say); `arm: false` = the in-room way
 *   cannot be taken from that door's side; ⛓ RULES l20-button-latch: a row `{region_id, from, to}` names an
 *   INTERNAL crossing instead (returned as `internalExitGates`); an empty list skips a cross-room target by name, and an
 *   in-room one still mints its event, with no gate (session tile-lay-l40-latches)
 * @param {(target:object) => {bodies:string[], why:string}|null} [ctx.kills] the bodies a clear of a target that is
 *   solid in neither state removes (none = the target is cosmetic)
 * @param {(target:object) => object|null} [ctx.inRoom] another way, in the target's own level, to clear it (a
 *   rules.json rule), or null
 * @param {(target:object, eventName:string) => {region_id:string, sub_region?:string, side:string, reach:object, action:object}[]}
 *   [ctx.credits] ⛓ rules-pole-credits: the places of the target's OWN level the same flag is set from (a pole struck where it
 *   stands), each a CREDIT (`eventCreditAt`) at its own `reach` and with its own `action`; returned as `credits`
 * @param {object[]} [ctx.existing] events already minted
 * @returns {{events:object[], exitGates:object[], internalExitGates:object[], skipped:string[], reused:string[], credits:object[]}}
 */
export function deriveButtonEvents(rows, ctx) {
    const existing = new Map((ctx.existing ?? []).map((e) => [e.fields?.event_id, e]));
    const events = new Map();
    const exitGates = [];
    const internalExitGates = [];
    const skipped = [];
    const refused = [];
    const reused = new Set();
    const credits = [];
    for (const { presser: p, write, targets } of rows) {
        const who = `L${p.level} buttonroom@${p.x},${p.y} -> {${write.level},${write.tag}}`;
        if (targets.length === 0) { skipped.push(`${who}: no entity of L${write.level} carries tag ${write.tag}`); continue; }
        for (const t of targets) {
            const what = `${who} ${t.type}@${t.x},${t.y}`;
            let { effect, why } = ctx.effect(t);
            const kills = effect === null && ctx.kills ? ctx.kills(t) : null;
            if (kills?.bodies?.length) ({ effect, why } = { effect: 'opens', why: kills.why });
            if (write.value) {
                if (effect === 'opens') refused.push(`${what}: the press SETS the flag that opens it (${why}) — the gate would need NOT(event)`);
                else skipped.push(`${what}: the press sets the flag (flip 0)`);
                continue;
            }
            if (effect === 'closes') { skipped.push(`${what}: a clear ADDS this solid (${why}) — no event can say NOT(event)`); continue; }
            if (effect !== 'opens') { skipped.push(`${what}: solid in neither state (${why})`); continue; }
            const priced = ctx.pricedByButton(t);
            if (!priced.free) { skipped.push(`${what}: the rules do not price it free on the button's account (${priced.why})`); continue; }
            const id = obstacleEventId({ level: t.level, tag: t.tag });
            const name = obstacleEventName({ level: t.level, tag: t.tag, cls: t.type, x: t.x, y: t.y });
            // ⛓ ONE PRESS, ONE EVENT (session tile-lay-l40-latches): an in-room row's id is the BUTTON's flag, so every
            // target of one press shares it — a later target of the SAME presser reuses the event its first target minted
            // (named after that first target, in map order) and adds its own gates. Two different pressers on one id refuse.
            const mine = events.get(id);
            const samePresser = mine && ['level', 'x', 'y'].every((k) => mine.fields.action.presser[k] === p[k]);
            if (mine && !samePresser) { refused.push(`${what}: ${id} is already this slice's event for another button`); continue; }
            const eventName = mine ? mine.name : name;
            // ⛓ RULES l20-button-latch: the gates are asked BEFORE the event is minted. A CROSS-ROOM row's `ctx.gates`
            // throws when it cannot say, so its rows are unchanged. ⛓ An IN-ROOM press whose target no crossing passes
            // through (session tile-lay-l40-latches, ⚖ the maintainer 2026-11-03 "B: Prune, then lay") still MINTS its event, with
            // no gate: the game writes the button's flag (`ButtonRoom.as:96`), and the maze world lays the press as a latch
            // location (`seedlingAtlasAnalysis.seedlingLevelEntities`), which the AP layer must hold.
            const deps = ctx.gates(t, eventName);
            if (deps.length === 0 && !t.inRoom) { skipped.push(`${what}: no crossing passes through it`); continue; }
            const place = ctx.place(p);
            const prior = existing.get(id);
            if (mine) {
                // The presser's event is already minted here. Its record names EVERY target the press opens (`targets`,
                // written only when there are several, so a one-target press's record is unchanged): the name's single
                // target never hides another (rules-4, 2026-11-03).
                const row = { level: t.level, tag: t.tag, class: t.type, x: t.x, y: t.y };
                mine.fields.targets = [...(mine.fields.targets ?? [mine.fields.obstacle]), row];
            } else if (prior) {
                if (prior.name !== name || prior.fields.side !== place.side) {
                    refused.push(`${what}: ${id} is already the event "${prior.name}" @ ${prior.fields.side}; `
                        + `the button would make "${name}" @ ${place.side}`);
                    continue;
                }
                reused.add(id);
            } else {
                events.set(id, {
                    region_id: place.region_id,
                    ...(place.sub_region === undefined ? {} : { sub_region: place.sub_region }),
                    name,
                    access_rule: ctx.reach(p) ?? null,
                    fields: {
                        event_id: id,
                        event_kind: OBSTACLE_EVENT_KIND,
                        obstacle: { level: t.level, tag: t.tag, class: t.type, x: t.x, y: t.y },
                        action: { verb: 'press', item: null, presser: { level: p.level, class: 'buttonroom', x: p.x, y: p.y } },
                        side: place.side,
                        across: [],
                    },
                });
            }
            // ⛓ rules-pole-credits: the target's own room can set the same flag (a struck pole): a CREDIT per place it is set from.
            const primary = events.get(id) ?? prior;
            for (const { action, reach, ...place } of ctx.credits?.(t, eventName) ?? []) {
                const credit = eventCreditAt(primary, place, reach);
                if (place.side === primary.fields.side || credits.some((c) => c.name === credit.name)) continue;
                credits.push({ ...credit, fields: { ...credit.fields, action } });
            }
            const has = { rule: 'Has', args: { item_name: eventName } };
            const other = ctx.inRoom?.(t) ?? null;
            const rule = other ? { rule: 'Or', children: [has, other] } : has;
            // ⛓ RULES l63-darktrap: a door whose side holds no stance for the in-room way (`arm: false`) costs the
            // event alone.
            // ⛓ RULES l63-pole-crossings: a door whose side holds only a SECOND arm's stances (`armRule`) costs that.
            for (const dep of deps) {
                const gateRule = dep.arm === false ? has : dep.armRule ? { rule: 'Or', children: [has, dep.armRule] } : rule;
                // ⛓ RULES l20-button-latch: a gate naming an INTERNAL crossing (`from`/`to`, an in-room latch's lock
                // between two sub-regions) is the compiler's `internalExitGates` row, ANDed onto that one direction.
                if (dep.from !== undefined) {
                    internalExitGates.push({ region_id: dep.region_id, from: dep.from, to: dep.to, kind: IN_ROOM_PRESS_GATE_KIND, rule: gateRule });
                } else {
                    exitGates.push({ region_id: dep.region_id, exit_id: dep.exit_id, kind: BUTTON_GATE_KIND, rule: gateRule });
                }
            }
        }
    }
    if (refused.length > 0) {
        throw new Error(`button events: ${refused.length} cross-room write(s) refused —\n  ${refused.join('\n  ')}`);
    }
    const byId = (a, b) => a.fields.event_id.localeCompare(b.fields.event_id, 'en', { numeric: true });
    exitGates.sort((a, b) => a.region_id.localeCompare(b.region_id, 'en', { numeric: true })
        || a.exit_id.localeCompare(b.exit_id, 'en', { numeric: true }));
    internalExitGates.sort((a, b) => a.region_id.localeCompare(b.region_id, 'en', { numeric: true })
        || a.from.localeCompare(b.from, 'en', { numeric: true }) || a.to.localeCompare(b.to, 'en', { numeric: true }));
    return { events: [...events.values()].sort(byId), exitGates, internalExitGates, skipped, reused: [...reused].sort(), credits };
}

/**
 * ⛓⛓ RULES darktrap-events — **THE BODIES A LIT POLE KILLS.** A `LightPole` is solid in neither state, so a
 * cross-room clear of its tag looked cosmetic to `persistenceEffect` (the model's `PERSISTENCE_RESPONSE` said
 * `'cosmetic'` before fidelity wave 19, `'light'` from it: nothing the model's GEOMETRY consults reads `activate`).
 * It is not: `activate =
 * !checkPersistence(tag)` drives a `Light` with `radiusMin` 28, and `DarkTrap.update` starts dying the first tick a
 * non-player light comes within `radiusMin` of it (`enemyDamage.DARKTRAP_LIGHT_DEATH`; fidelity STATICLADDER D2).
 * A darktrap's contact is a barrier (fidelity DARKTRAPQ W1/W1c: frozen, then killed, at any walk or dash timing),
 * so the bodies a lit pole reaches are what a clear of its tag REMOVES.
 *
 * The band is `levelRun.darkTrapsNow`'s `poles[]` (the light at `(x + originY, y ± bob)`, the body at its
 * census centre), and a body is reached when the band's MIN is within `radiusMin` — `solverBot.deriveLightPole`'s
 * test: the bob sweeps the whole band every `period` ticks and the first tick inside starts the death.
 *
 * @param {{x:number, y:number}} pole the pole's placement (`.oel` x, y)
 * @param {{id:string, cx:number, cy:number}[]} bodies the level's `DarkTrap` census rows
 * @param {object} D `enemyDamage.DARKTRAP_LIGHT_DEATH`
 * @returns {{id:string, min:number, max:number}[]} the bodies reached, nearest first
 */
export function poleLightReaches(pole, bodies, D) {
    const P = D.pole;
    const lx = pole.x + P.originY;
    const ys = [pole.y - P.bob, pole.y + P.bob];
    return bodies.map((b) => {
        const dx2 = (lx - b.cx) ** 2;
        const ends = ys.map((ly) => Math.sqrt(dx2 + (ly - b.cy) ** 2));
        const min = (b.cy >= ys[0] && b.cy <= ys[1]) ? Math.sqrt(dx2) : Math.min(...ends);
        return { id: b.id, min, max: Math.max(...ends) };
    }).filter((r) => r.min <= P.radiusMin).sort((a, b) => a.min - b.min);
}

/**
 * The bodies a cleared `target` removes besides itself, read off the MODEL (injected, so this module stays pure):
 * the target must be one of the level's `LightPole` press responders and not `invert`ed (a clear then LIGHTS it:
 * `activate = !checkPersistence(tag)`, lit = `activate` XOR `invert` — an inverted pole would go OUT), and the
 * bodies are the level's census `DarkTrap`s its light reaches (`poleLightReaches`). null = it removes nothing.
 *
 * @param {object} level the level record (`seedling-map.json` shape)
 * @param {{x:number, y:number}} target
 * @param {{buildLevelWorld:Function, combatCensusOf:Function, contactRect:Function, DARKTRAP_LIGHT_DEATH:object}} model
 * @returns {{id, type, x, y, cx, cy, rect, min, max}[]|null}
 */
export function poleKillsOf(level, target, model) {
    const pole = model.buildLevelWorld(level).pressResponders
        .find((r) => r.as3 === 'LightPole' && r.x === target.x && r.y === target.y);
    if (!pole) return null;
    const placed = (level.entities ?? []).find((e) => e.type === 'lightpole' && e.x === target.x && e.y === target.y);
    if (Number.parseInt(placed?.attrs?.invert ?? '0', 10) !== 0) return null;
    const bodies = model.combatCensusOf(level).enemies.filter((e) => e.as3 === 'DarkTrap')
        .map((e) => ({ id: `${e.tag}@${e.x},${e.y}`, type: e.tag, x: e.x, y: e.y, cx: e.cx, cy: e.cy, rect: model.contactRect(e) }));
    const reached = poleLightReaches(pole, bodies, model.DARKTRAP_LIGHT_DEATH);
    return reached.length === 0 ? null : reached.map((r) => ({ ...bodies.find((b) => b.id === r.id), min: r.min, max: r.max }));
}

/**
 * ⛓⛓ RULES darktrap-events — the IN-ROOM way to light a pole: `Player.genericHit` calls `(e as LightPole).hit()`
 * only under `t == "Spear"` (`Player.as:1083-1088`, the model's `pressResponders` arm for `LightPole`), and
 * `LightPole.hit()` toggles `activate`, whose setter writes the tag. So the Spear's thrust clears the same flag the
 * cross-room press does, from the pole's own room. Nothing derives the inventory flag: the model states the arm in
 * prose (`levelWorld`'s press-responder `arm`) and `solverBot.deriveLightPole` tests `hasSpear` by name. Witnessed
 * on the game (rules-darktrap-events W0): the Spear alone crosses L62's and L63's darktraps both ways.
 * ⛓ RULES l63-pole-crossings: the Ghost Sword's swing passes `"Spear"` too — `POLE_GHOST_ARM`, from its own stances
 * (`poleSwingStances`).
 */
export const POLE_LIGHT_ARM = Object.freeze({
    item: 'hasSpear', verb: 'lit by a Spear thrust', cite: 'Player.as:1083-1088 + Scenery/LightPole.as:45',
});

/**
 * ⛓⛓ RULES l63-pole-crossings — **THE GHOST SWORD SWING AS A SECOND POLE ARM.** `Player.slash` with `hasGhostSword`
 * (`Player.as:892-929`) hits as `"Spear"` (:924) with a 24 x 48 rect (`h = width·2`, :934), a 24 px reach gate (:915)
 * and NO line test (`|| hasGhostSword`, :917), so it lights a pole as the thrust does — from other tiles: L63's two
 * L65 landing pockets light lightpole@48,272 and @112,272 from their arrivals [2,18] and [8,18] facing N, which no
 * thrust reaches (`census-seedling-weapon-reach.mjs`, witnessed 8x by `probe-seedling-weapon-reach.mjs`). The item is
 * the fusion flag (`hasGhostSword` = the Fusion with the Spear and a Sword). A side whose doors hold a thrust stance
 * keeps the thrust's arm (the Ghost Sword implies the Spear, so nothing is lost); a side with only swing stances gets
 * this one.
 */
export const POLE_GHOST_ARM = Object.freeze({
    item: 'hasGhostSword', verb: 'lit by a Ghost Sword swing', cite: 'Player.as:892-929,934 + Scenery/LightPole.as:45',
});

/**
 * ⛓ RULES l63-darktrap — the KIND each derivation stamps on its `exitGates` rows, so a consumer that keeps some of a
 * layer's gates (the maze producer) selects them by what made them, never by level. The compiler reads only
 * `region_id`, `exit_id` and `rule`, so the tag changes no rules output.
 */
export const BUTTON_GATE_KIND = 'cross-room-press';
/** ⛓ RULES l20-button-latch — an in-room latching press's gate on an INTERNAL crossing (`internalExitGates`). */
export const IN_ROOM_PRESS_GATE_KIND = 'in-room-press';
export const IN_ROOM_POLE_GATE_KIND = 'in-room-pole';

/**
 * ⛓⛓ RULES l63-darktrap — **WHERE A SPEAR THRUST REACHES A POLE FROM.** The in-room arm (`POLE_LIGHT_ARM`) is not
 * free on every side of the bodies the pole kills: the thrust is a 32 x 5 rect (`presses.spearHitRect`,
 * `Player.as:955-990`) and the pole's press box is its bob envelope (`levelWorld.LIGHTPOLE_PRESS_BOX`), so from some
 * tiles no facing touches it. Witnessed on the game (`probe-seedling-l63-darktrap.mjs`, `probe-seedling-inroom-darktraps.mjs`):
 * L63's poles over its two L65 landings are lit only from the trap's NORTH side, L101's only from its landing.
 *
 * A STANCE is a tile the caller says can be stood on (`walkable`), not overlapping any `avoid` rect (the killed
 * bodies: a stance inside the trap is a hit), whose centre — where a player standing on the tile is, as the game
 * lands one (the L65 landing (128,288) puts the player at (136,296)) — thrusts a rect that touches `box` in at least
 * one facing. Pure: the press geometry is injected (`spearHitRect`, `pressRectTouches`), so the model's switches
 * decide it.
 *
 * @param {{x:number, y:number, right:number, bottom:number}} box the pole's press rect (its `pressResponders` row)
 * @param {{width:number, height:number, origin?:{x:number,y:number}, tile:number, walkable:(tx:number, ty:number) => boolean,
 *   avoid?:object[], spearHitRect:Function, pressRectTouches:Function, rectsOverlap:Function}} g
 * @returns {{tile:number[], dirs:number[]}[]} the stances, row-major
 */
export function poleThrustStances(box, g) {
    const ox = g.origin?.x ?? 0;
    const oy = g.origin?.y ?? 0;
    const out = [];
    for (let gy = 0; gy < g.height; gy++) {
        for (let gx = 0; gx < g.width; gx++) {
            const tx = gx + ox;
            const ty = gy + oy;
            if (!g.walkable(tx, ty)) continue;
            const r = { x: tx * g.tile, y: ty * g.tile, w: g.tile, h: g.tile, right: (tx + 1) * g.tile, bottom: (ty + 1) * g.tile };
            if ((g.avoid ?? []).some((a) => g.rectsOverlap(r, a))) continue;
            const cx = tx * g.tile + g.tile / 2;
            const cy = ty * g.tile + g.tile / 2;
            const dirs = [0, 1, 2, 3].filter((d) => g.pressRectTouches(g.spearHitRect(cx, cy, d), box));
            if (dirs.length) out.push({ tile: [tx, ty], dirs });
        }
    }
    return out;
}

/**
 * ⛓⛓ RULES l63-pole-crossings — **WHERE A GHOST SWORD SWING REACHES A POLE FROM**, the `POLE_GHOST_ARM` analogue of
 * `poleThrustStances`, on the same convention: a tile the caller says can be stood on, clear of every `avoid` rect,
 * whose CENTRE swings (`swingHits` with `sword: 'ghostsword'`, the game's slash: reach gate, no line test) into `box`
 * in at least one facing. The centre is a stance the game allows, so this is never looser than the game; a holder
 * off-centre reaches more (the fine lattice of `census-seedling-weapon-reach.mjs`), which only makes it stricter.
 * Pure: the swing is injected.
 *
 * @param {{x:number, y:number, right:number, bottom:number}} box the pole's press rect
 * @param {{width:number, height:number, origin?:{x:number,y:number}, tile:number, walkable:(tx:number, ty:number) => boolean,
 *   avoid?:object[], swingHits:Function, rectsOverlap:Function}} g
 * @returns {{tile:number[], dirs:number[]}[]} the stances, row-major
 */
export function poleSwingStances(box, g) {
    const ox = g.origin?.x ?? 0;
    const oy = g.origin?.y ?? 0;
    const target = { id: 'pole', box, type: 'LightPole', cx: (box.x + box.right) / 2, cy: (box.y + box.bottom) / 2 };
    const out = [];
    for (let gy = 0; gy < g.height; gy++) {
        for (let gx = 0; gx < g.width; gx++) {
            const tx = gx + ox;
            const ty = gy + oy;
            if (!g.walkable(tx, ty)) continue;
            const r = { x: tx * g.tile, y: ty * g.tile, w: g.tile, h: g.tile, right: (tx + 1) * g.tile, bottom: (ty + 1) * g.tile };
            if ((g.avoid ?? []).some((a) => g.rectsOverlap(r, a))) continue;
            const p = { x: tx * g.tile + g.tile / 2, y: ty * g.tile + g.tile / 2 };
            const dirs = [0, 1, 2, 3].filter((d) => g.swingHits(p, d, [target], { sword: 'ghostsword' }).length > 0);
            if (dirs.length) out.push({ tile: [tx, ty], dirs });
        }
    }
    return out;
}

/**
 * ⛓ WHERE A TALK IS STARTED FROM (session tile-primitives-sphere-order-8, ⚖ 2026-10-29 "Talk location + portal door"). A
 * placed NPC centres itself on its tile (`NPCs/NPC.as:47`, `super(_x + Tile.w / 2, _y + Tile.h / 2)`) and opens its dialogue
 * while `FP.distance(x, y, p.x, p.y) <= talkRange` (`NPC.as:190`; 24, `NPC.as:27`, the Statue's 32): a circle on ENTITY
 * positions. A stance is a tile whose centre — where a player standing on it is, the convention `poleThrustStances` keeps —
 * lies inside that circle. Pure: the range is injected (the class's own, `endingChain.talkRangeOf`).
 *
 * @param {{x:number, y:number}} npc the NPC's placement (its `.oel` x/y, the tile's top-left)
 * @param {{range:number, tile:number}} g
 * @returns {number[][]} the stance tiles, nearest first, then row-major
 */
export function talkStances(npc, g) {
    const cx = npc.x + g.tile / 2;
    const cy = npc.y + g.tile / 2;
    const reach = Math.ceil(g.range / g.tile) + 1;
    const out = [];
    for (let ty = Math.floor(cy / g.tile) - reach; ty <= Math.floor(cy / g.tile) + reach; ty++) {
        for (let tx = Math.floor(cx / g.tile) - reach; tx <= Math.floor(cx / g.tile) + reach; tx++) {
            if (tx < 0 || ty < 0) continue;
            const d = Math.hypot(tx * g.tile + g.tile / 2 - cx, ty * g.tile + g.tile / 2 - cy);
            if (d <= g.range) out.push({ tile: [tx, ty], d });
        }
    }
    return out.sort((a, b) => (a.d - b.d) || (a.tile[1] - b.tile[1]) || (a.tile[0] - b.tile[0])).map((s) => s.tile);
}

/**
 * ⛓⛓ RULES l63-darktrap — every `LightPole` of a map extract that NO cross-room `ButtonRoom` writes (its tag is in
 * no `crossRoomButtonsOf` write): the poles only the in-room arm lights. `{level, type, x, y, tag}`; an untagged
 * pole (tag < 0) writes nothing and is left out.
 */
export function inRoomPolesOf(map) {
    return taggedPolesOf(map).filter((p) => !p.pressed).map(({ pressed, ...p }) => p);
}

/**
 * ⛓ rules-pole-credits — the other half of the tagged poles: every `LightPole` whose flag a cross-room `ButtonRoom` writes.
 * A thrust in the pole's own room writes the same flag (`LightPole.as:94-97`), so each is lit in two places.
 */
export function crossRoomPolesOf(map) {
    return taggedPolesOf(map).filter((p) => p.pressed).map(({ pressed, ...p }) => p);
}

function taggedPolesOf(map) {
    const written = new Set(crossRoomButtonsOf(map).map((b) => `${b.write.level}|${b.write.tag}`));
    return map.levels.flatMap((l) => (l.entities ?? []).filter((e) => e.type === 'lightpole').map((e) => ({
        level: l.level, type: e.type, x: e.x, y: e.y, tag: Number(e.attrs?.tag),
    }))).filter((p) => Number.isInteger(p.tag) && p.tag >= 0)
        .map((p) => ({ ...p, pressed: written.has(`${p.level}|${p.tag}`) }));
}

/**
 * ⛓⛓ RULES l63-darktrap — **AN IN-ROOM POLE'S LIGHT AS AN AP EVENT.** darktrap-events made the cross-room press that
 * lights a pole an event and left the four darktraps only the room's own Spear can kill "moot": they cut landing
 * pockets, but every region they touch needs the Ghost Spear, so `Or(<event>, Has(Ghost Spear))` was `True_`. That
 * assumed the thrust works from either side. It does not (`poleThrustStances`): L63's landings from L65 are sealed
 * until the pole is lit from the NORTH, and the rules let L65's doors in for free.
 *
 * The rows are `inRoomPolesOf(map)`, never a list. Per pole:
 *   - its light kills no body (`ctx.kills` null) → `skipped`, by name;
 *   - else ONE event, the cross-room shape: `obstacle` = the pole `{level, tag, class, x, y}` (the flag its hit writes,
 *     `LightPole.as:94-97`), `action {verb, item}` = `ctx.action`, `across` = [], placed and priced by `ctx.cut`
 *     (`{place: {region_id, sub_region?, side}, reach, gates}`: where a stance stands and what reaching it costs, and
 *     the barrier's doors with their `arm`), and each gate `Has(<event>)`, or `Or(Has(<event>), ctx.arm)` on a door
 *     whose side holds a stance;
 *   - an `event_id` another derivation already minted → REFUSED by name (one flag, two meanings);
 *   - ⛓ rules-near-side-fixes: `cut.credits` (places) → a CREDIT each (`eventCreditAt`, at `cut.reach`), returned as `credits`;
 *     `cut.freed` (doors the cut found owe no gate, with why) → no gate, returned as `freed`; `cut.unlanded` (doors that
 *     would be free but are kept gated, see the writer) → returned as `unlanded`, for the report.
 *
 * @param {object[]} poles `inRoomPolesOf(map)`
 * @param {object} ctx
 * @param {(pole:object) => {bodies:string[], why:string}|null} ctx.kills
 * @param {(pole:object, eventName:string) => {place:{region_id, sub_region?, side}, reach:object|null,
 *   gates:{region_id:string, exit_id:string, arm:boolean, armRule?:object}[]}} ctx.cut (throws by name when it cannot
 *   say; `armRule` = a door whose side holds only a second arm's stances, `Or(Has(<event>), armRule)`)
 * @param {object} ctx.arm the in-room way, a rules.json rule
 * @param {{verb:string, item:string}} ctx.action
 * @param {object[]} [ctx.existing] events already minted
 * @returns {{events:object[], exitGates:object[], skipped:string[]}}
 */
export function deriveInRoomPoleEvents(poles, ctx) {
    const existing = new Set((ctx.existing ?? []).map((e) => e.fields?.event_id));
    const events = [];
    const exitGates = [];
    const skipped = [];
    const refused = [];
    const credits = [];
    const freed = [];
    const unlanded = [];
    for (const p of poles) {
        const what = `L${p.level} ${p.type}@${p.x},${p.y} {${p.level},${p.tag}}`;
        const kills = ctx.kills(p);
        if (!kills?.bodies?.length) { skipped.push(`${what}: its light kills no body`); continue; }
        const id = obstacleEventId({ level: p.level, tag: p.tag });
        if (existing.has(id) || events.some((e) => e.fields.event_id === id)) {
            refused.push(`${what}: ${id} is already another event`);
            continue;
        }
        const name = obstacleEventName({ level: p.level, tag: p.tag, cls: p.type, x: p.x, y: p.y });
        const cut = ctx.cut(p, name);
        events.push({
            region_id: cut.place.region_id,
            ...(cut.place.sub_region === undefined ? {} : { sub_region: cut.place.sub_region }),
            name,
            access_rule: cut.reach ?? null,
            fields: {
                event_id: id,
                event_kind: OBSTACLE_EVENT_KIND,
                obstacle: { level: p.level, tag: p.tag, class: p.type, x: p.x, y: p.y },
                action: { verb: ctx.action.verb, item: ctx.action.item },
                side: cut.place.side,
                across: [],
            },
        });
        // ⛓ rules-near-side-fixes: a second place to earn it (`cut.credits`, `eventCreditAt`), and the doors the cut freed.
        for (const place of cut.credits ?? []) credits.push(eventCreditAt(events[events.length - 1], place, cut.reach ?? null));
        for (const f of cut.freed ?? []) freed.push({ ...f, event: name });
        for (const f of cut.unlanded ?? []) unlanded.push({ ...f, event: name });
        const has = { rule: 'Has', args: { item_name: name } };
        const or = { rule: 'Or', children: [has, ctx.arm] };
        // ⛓ RULES l63-pole-crossings: a door whose side holds only a second arm's stances (`armRule`) costs that.
        for (const g of cut.gates) {
            const rule = !g.arm ? has : g.armRule ? { rule: 'Or', children: [has, g.armRule] } : or;
            exitGates.push({ region_id: g.region_id, exit_id: g.exit_id, kind: IN_ROOM_POLE_GATE_KIND, rule });
        }
    }
    if (refused.length > 0) {
        throw new Error(`in-room pole events: ${refused.length} pole(s) refused —\n  ${refused.join('\n  ')}`);
    }
    exitGates.sort((a, b) => a.region_id.localeCompare(b.region_id, 'en', { numeric: true })
        || a.exit_id.localeCompare(b.exit_id, 'en', { numeric: true }));
    return { events, exitGates, skipped, credits, freed, unlanded };
}

/**
 * ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three") — **ONE EVENT, A SECOND PLACE TO EARN IT.** An event
 * the game also sets from another sub-region than the one its location stands in (L60's lock, cleared by the Spear
 * from across it; L101's pole, lit by a thrust from the pocket it seals; a pole a button in ANOTHER room lights, struck in its
 * own room — ⛓ rules-pole-credits, ⚖ the maintainer 2026-12-22 "Fix it") gets a SECOND location there, a CREDIT: its own
 * name (`<event> (from <side>)` — an AP location name is unique), the SAME event item (`item`, so every rule that names
 * the event reads either), the same flag (`event_id`, `event_kind`, `obstacle`, `action`), its own `side` and rule, and
 * `credit_of` naming the event's first location. The writers decide where (`playthroughLockEvents`,
 * `playthroughInRoomPoleEvents`, `playthroughButtonEvents`); this only shapes the row. Readers: the compiler mints the item once per event and
 * counts it per location (`regionAtlasCompiler`), the event collector collects a flag's locations together
 * (`SeedlingEventCollector`), the certifier judges an event by any of its places (`certifyPlaythroughMaze`), the maze
 * preset keeps a credit while it keeps its event (`neededEvents`).
 * @param {{name:string, item?:string, fields:object}} primary the event's first location (a layer row)
 * @param {{region_id:string, sub_region?:string, side:string}} place where the credit stands
 * @param {object} rule what earning it there costs (a rules.json rule)
 */
export function eventCreditAt(primary, place, rule) {
    return {
        region_id: place.region_id,
        ...(place.sub_region === undefined ? {} : { sub_region: place.sub_region }),
        name: `${primary.name} (from ${place.side})`,
        item: primary.item ?? primary.name,
        access_rule: rule,
        fields: { ...primary.fields, side: place.side, across: [], credit_of: primary.name },
    };
}

/**
 * Every cross-room `ButtonRoom` of a map extract (`room >= 0`) and what its write reaches: `{presser: {level, x, y,
 * t, tag, flip, room}, write: {level, tag, value}, targets: [{level, type, x, y, tset, tag}]}`. `value` is the
 * persistence the press writes (`!flip`, `ButtonRoom.as:80-93`): false = CLEARED, the only value
 * `persistence_cleared` shows. The targets are the entities of the written level carrying that tag.
 */
export function crossRoomButtonsOf(map) {
    const levelOf = (n) => map.levels.find((l) => l.level === n);
    return map.levels.flatMap((l) => (l.entities ?? []).filter((e) => e.type === 'buttonroom'
        && Number.isInteger(Number(e.attrs?.room)) && Number(e.attrs.room) >= 0).map((e) => {
        const room = Number(e.attrs.room);
        const t = Number(e.attrs.tset);
        const flip = Number(e.attrs.flip) === 1;
        return {
            presser: { level: l.level, x: e.x, y: e.y, t, tag: Number(e.attrs.tag), flip, room },
            write: { level: room, tag: t, value: !flip },
            targets: (levelOf(room)?.entities ?? []).filter((x) => Number(x.attrs?.tag) === t).map((x) => ({
                level: room, type: x.type, x: x.x, y: x.y, tset: Number(x.attrs?.tset), tag: t,
            })),
        };
    }));
}

/**
 * ⛓⛓ RULES l20-button-latch — every IN-ROOM latching `ButtonRoom` of a map extract (`room == -1`, `tset >= 0`, its own
 * `tag >= 0`), in `crossRoomButtonsOf`'s row shape so `deriveButtonEvents` prices it the same way. Such a button
 * publishes its group in its OWN level (`ButtonRoom.as:79-89`: every other `Activators` with `t == tset` gets
 * `activate = persist`), then writes its own slot `setPersistence(tag, !activate)` (`:96`) — under `if (a)`, so the
 * write is always a CLEAR, whatever `flip` says. Its `check()` reads that slot back on every build
 * (`:43-44`, `_active = !checkPersistence(tag); activate = _active`) and so re-publishes the group: the press LATCHES,
 * and the flag the game keeps is the BUTTON's own `{level, tag}` (the target's own tag is inert — law 2 of
 * `seedlingPlaythroughOverlay`). So `write` = `{level, tag: <the button's tag>, value: false}` and every target carries
 * that tag (the event's `obstacle` is the target, its flag the one the game writes, as for a cross-room row);
 * `targets` = the level's other entities whose `tset` is the button's (`inRoom: true`, `publish` = the `activate` the
 * press hands them: `!flip`, `ButtonRoom.as:74-78`).
 */
export function inRoomLatchButtonsOf(map) {
    return map.levels.flatMap((l) => (l.entities ?? []).filter((e) => e.type === 'buttonroom'
        && Number(e.attrs?.room) === -1 && Number(e.attrs?.tset) >= 0 && Number(e.attrs?.tag) >= 0).map((e) => {
        const t = Number(e.attrs.tset);
        const tag = Number(e.attrs.tag);
        const flip = Number(e.attrs.flip) === 1;
        return {
            presser: { level: l.level, x: e.x, y: e.y, t, tag, flip, room: -1 },
            write: { level: l.level, tag, value: false },
            targets: (l.entities ?? []).filter((x) => x !== e && x.attrs?.tset !== undefined && Number(x.attrs.tset) === t)
                .map((x) => ({ level: l.level, type: x.type, x: x.x, y: x.y, tset: t, tag, inRoom: true, publish: !flip })),
        };
    }));
}

/**
 * What a CLEARED tag does to a target's solidity, read off the model's per-class answer
 * (`seedlingDemo/levelWorld.PERSISTENCE_RESPONSE`, passed in as `response`): `'opens'` for `despawn` (and
 * `lock-despawn` with `tSet < 0`, `Lock.as:42`), `'closes'` for `arm` (a FallRock built FALLEN), else null.
 */
export function persistenceEffect(target, response) {
    if (response === 'despawn') return { effect: 'opens', why: 'despawn' };
    if (response === 'lock-despawn') {
        return target.tset < 0 ? { effect: 'opens', why: 'lock-despawn, tSet < 0' }
            : { effect: null, why: `lock-despawn, but tSet ${target.tset} >= 0: check() ignores the tag` };
    }
    if (response === 'arm') return { effect: 'closes', why: 'arm: built FALLEN, Solid' };
    return { effect: null, why: response ? `response '${response}'` : 'no declared persistence response' };
}

/**
 * ⛓⛓ RULES watcher-event — **A FLAG ONE ROOM READS FROM ANOTHER AS AN AP EVENT.** The FinalDoor (L113) opens on
 * all sixteen seals AND `!checkPersistence(0, namedLevel("watcher_text"))` (`FinalDoor.as:50`); the speaking
 * Watcher in that room clears its tag when its dialogue ends (`Watcher.as:126-135`). The rules priced the seals and
 * named the talk "implied", which never asked whether it HAPPENED — the game shows "Face the Watcher and return" and
 * keeps the door shut (`r6-final-door-control`).
 *
 * The rows are `crossRoomPrerequisitesOf` (the overlay's `CROSS_ROOM_PREREQUISITES` read against the map and the
 * level set's named rooms), never a list. Per row:
 *   - ONE event: `obstacle` = the WRITER `{level, tag, class, x, y}` (the flag the game writes, so the collector
 *     keys off it; here the obstacle's level IS the side's), `side` = the writer's AP region, `across` = [] (talking
 *     is not crossing), `action {verb, item: null, gates: [{level, class, x, y}]}` (the solids the flag opens),
 *     `access_rule` = reaching the writer within `side` (`ctx.reach`; null = True_);
 *   - every departure `ctx.gates(gated, name)` returns gets `Has(<event>)`, and so does every event already
 *     minted for a gated solid (`ctx.existing` whose `obstacle` is it: its own flag cannot clear before it opens);
 *   - refused by name: no writer or several (the flag is never written, or the event cannot say which), no gated
 *     solid, a gated solid with no departure on it, a gated entity the write CLOSES (`closes`), or an `event_id`
 *     already minted under another name or side.
 * ⛓ RULES yeti-event: the gated entity may be a TELEPORTER in the writer's own room (the L58 Yeti opens the portal
 * to L46); `ctx.gates` is the same footprint rule, the teleporter's footprint being its own tile.
 *
 * @param {object[]} rows `crossRoomPrerequisitesOf(...)`
 * @param {object} ctx
 * @param {(writer:object) => {region_id, sub_region?, side}} ctx.place the writer's AP region
 * @param {(writer:object) => object|null} ctx.reach standing in the writer's reach within `side` (null = True_)
 * @param {(gated:object, eventName:string) => {region_id:string, exit_id:string}[]} ctx.gates the crossings
 *   standing on the gated solid, as departures
 * @param {object[]} [ctx.existing] events already minted
 * @returns {{events:object[], exitGates:object[], eventGates:{event_id:string, item_name:string}[]}}
 */
export function deriveTalkEvents(rows, ctx) {
    const existing = new Map((ctx.existing ?? []).map((e) => [e.fields?.event_id, e]));
    const events = [];
    const exitGates = [];
    const eventGates = [];
    const refused = [];
    for (const { flag, writers, gated, closes = [], verb } of rows) {
        const who = `{${flag.level},${flag.tag}}`;
        if (closes.length > 0) {
            refused.push(`${who}: the ${verb} CLOSES ${closes.map((g) => `L${g.level} ${g.type}@${g.x},${g.y}`).join(', ')} `
                + '(invert set) — the gate would need NOT(event)');
            continue;
        }
        if (writers.length !== 1) {
            refused.push(`${who}: ${writers.length} writer(s) [${writers.map((w) => `${w.type}@${w.x},${w.y}`).join(', ')}] — `
                + 'exactly one entity must clear it');
            continue;
        }
        if (gated.length === 0) { refused.push(`${who}: no solid reads it`); continue; }
        const w = writers[0];
        const id = obstacleEventId(flag);
        const name = obstacleEventName({ ...flag, cls: w.type, x: w.x, y: w.y });
        const place = ctx.place(w);
        const prior = existing.get(id);
        if (prior) {
            refused.push(`${who}: ${id} is already the event "${prior.name}" @ ${prior.fields.side}; `
                + `the ${verb} would make "${name}" @ ${place.side}`);
            continue;
        }
        events.push({
            region_id: place.region_id,
            ...(place.sub_region === undefined ? {} : { sub_region: place.sub_region }),
            name,
            access_rule: ctx.reach(w) ?? null,
            fields: {
                event_id: id,
                event_kind: OBSTACLE_EVENT_KIND,
                obstacle: { level: flag.level, tag: flag.tag, class: w.type, x: w.x, y: w.y },
                action: { verb, item: null, gates: gated.map((g) => ({ level: g.level, class: g.type, x: g.x, y: g.y })) },
                side: place.side,
                across: [],
            },
        });
        for (const g of gated) {
            const deps = ctx.gates(g, name);
            if (deps.length === 0) { refused.push(`${who}: L${g.level} ${g.type}@${g.x},${g.y} has no crossing on it`); continue; }
            for (const dep of deps) exitGates.push({ ...dep, rule: { rule: 'Has', args: { item_name: name } } });
            for (const e of ctx.existing ?? []) {
                const o = e.fields?.obstacle;
                if (o && o.level === g.level && o.class === g.type && o.x === g.x && o.y === g.y) {
                    eventGates.push({ event_id: e.fields.event_id, item_name: name });
                }
            }
        }
    }
    if (refused.length > 0) {
        throw new Error(`talk events: ${refused.length} prerequisite(s) refused —\n  ${refused.join('\n  ')}`);
    }
    exitGates.sort((a, b) => a.region_id.localeCompare(b.region_id, 'en', { numeric: true })
        || a.exit_id.localeCompare(b.exit_id, 'en', { numeric: true }));
    return { events, exitGates, eventGates };
}

/**
 * Every `CROSS_ROOM_PREREQUISITES` row against a map extract. Returns `{flag: {level, tag}, writers, gated, closes,
 * verb, cite}` per row; a declaration may yield several rows (one per writer) or a refusal row.
 *
 * The FLAG's room is one of two kinds:
 *   - `flag.namedRoom`: the level set's named room (`namedRooms[flag.namedRoom].level`); the writers are the
 *     `writer`-class entities of that level carrying the flag's tag (the writer clears its OWN tag);
 *   - `flag.room === 'writer'` (⛓ RULES yeti-event): the writer's OWN room, the tag a constant of its class (a
 *     `setPersistence(<tag>, false)` with no level argument writes `Main.level`, `Game.as:1902-1904`); every
 *     `writer`-class entity of the map is a writer, ONE ROW EACH, so a second writer mints its own event. No
 *     writer anywhere is one refusal row (the flag is never written).
 * In both, a writer must carry a non-empty `text` (`NPC.as:188`: a silent NPC never talks, so never writes).
 *
 * The GATED entities read the flag one of two ways:
 *   - by default, the class reads the flag as a constant (the FinalDoor): every `gated`-class entity of the map;
 *   - `gatedReads === 'ownTag'` (⛓ RULES yeti-event): an entity reads its OWN tag (`Teleporter.as:86`,
 *     `deactivated = tag >= 0 && (!checkPersistence(tag) == invert)`), so the gated ones are the `gated`-class
 *     entities of the flag's room whose tag is the flag's; one with `invert` set is CLOSED by the write
 *     (`closes`, refused by `deriveTalkEvents`: its gate would need `Not(event)`).
 */
export function crossRoomPrerequisitesOf(map, declarations, namedRooms) {
    const levelEntities = (level) => map.levels.find((l) => l.level === level)?.entities ?? [];
    const speaks = (e) => String(e.attrs?.text ?? '').length > 0;
    return declarations.flatMap((d) => {
        const rowFor = (level, writers) => {
            const all = d.gatedReads === 'ownTag'
                ? levelEntities(level).filter((e) => e.type === d.gated && Number(e.attrs?.tag) === d.flag.tag)
                    .map((e) => ({ level, type: e.type, x: e.x, y: e.y, invert: Number(e.attrs?.invert ?? 0) !== 0 }))
                : map.levels.flatMap((l) => (l.entities ?? []).filter((e) => e.type === d.gated)
                    .map((e) => ({ level: l.level, type: e.type, x: e.x, y: e.y, invert: false })));
            const strip = ({ invert, ...g }) => g;
            return {
                flag: { level, tag: d.flag.tag }, writers,
                gated: all.filter((g) => !g.invert).map(strip), closes: all.filter((g) => g.invert).map(strip),
                verb: d.verb, cite: d.cite,
            };
        };
        if (d.flag.room === 'writer') {
            const writers = map.levels.flatMap((l) => (l.entities ?? []).filter((e) => e.type === d.writer && speaks(e))
                .map((e) => ({ level: l.level, type: e.type, x: e.x, y: e.y })));
            if (writers.length === 0) return [{ flag: { level: `<no ${d.writer}>`, tag: d.flag.tag }, writers, gated: [], closes: [], verb: d.verb, cite: d.cite }];
            return writers.map((w) => rowFor(w.level, [w]));
        }
        const room = namedRooms?.[d.flag.namedRoom];
        if (!Number.isInteger(room?.level)) throw new Error(`talk events: the level set names no room "${d.flag.namedRoom}"`);
        const level = room.level;
        const writers = levelEntities(level)
            .filter((e) => e.type === d.writer && Number(e.attrs?.tag) === d.flag.tag && speaks(e))
            .map((e) => ({ level, type: e.type, x: e.x, y: e.y }));
        return [rowFor(level, writers)];
    });
}

/**
 * ⛓⛓ RULES rope-events — **A CUT ROPE AS AN AP EVENT.** A `RopeStart` hit (the Sword's or ghost sword's slash,
 * `Player.as:917` — the "Rope" type skips the line-of-sight test; the Spear's thrust, `:989`; Fire, `:1032`: all
 * through `genericHit` → `(e as RopeStart).hit()`, `:1095-1097`, which checks no weapon) clears the rope's OWN tag
 * (`RopeStart.as:46`) and sets `activate` on every `Activators` of the room with the same `t` (`:79-91`). On every
 * later entry `check()` (`Game.as:868-877`, once per world) sees the cleared tag and hits it again (`:31-38`), so the
 * group is re-published on every visit: the cut is a CROSS-VISIT state, and logic must not assume it — it is an
 * event in the region the rope is cut from (game-witnessed, `probe-seedling-rope-events.mjs` + fidelity F7's
 * `probe-seedling-f7-reentry.mjs`).
 *
 * The event is keyed on the ROPE's own tag (`flag:L<level>:<tag>`, named `L<level> flag <tag>: rope@<x>,<y> cleared`).
 * What the cut OPENS is read off its group, per peer (`ropePeerEffect`); a rope is minted only when every peer opens
 * something and nothing closes:
 *   - `silences` an `ArrowTrap` with `shoot = 1` fires while `activate XOR shootDefault` (`ArrowTrap.as:30-40`), so
 *                the cut stops it: its LANE is crossable only with the event (the caller charges the lane cells);
 *   - `holds`    a `FallRock` whose landing tile is a `Button`'s: the rock falls on the cut (`FallRock.as:103-109`),
 *                is rebuilt fallen from its own tag (`:42-47`), and as a Solid presses the button on every visit — a
 *                holder for the button's re-closing lock (`seedlingBlockPaths` reads it through the event);
 *   - REFUSED by name (the rope is NOT minted): a trap the cut ARMS (`shoot = 0`), a rock that lands on anything but
 *                a button (it CLOSES that tile — the gate would need `Not(event)`), a `Pulser` (the cut arms it:
 *                `pulser-arm`, a push the model does not place), or any other peer.
 * The cut condition is the transcription's (`seedlingSemantics`' rope row: Sword|Spear|Fire, ⚖ the user 2026-10-21
 * "Yes, fire should count too"), priced from the cells beside the rope's own tile (the melee reach; Fire's reach is
 * not widened here).
 */
export const ROPE_EVENT_CITE = 'Puzzlements/RopeStart.as:31-49,79-91 + Player.as:917,989,1032,1095-1097 + Game.as:868-877';

/** The rope's event name (also its event item's name). */
export const ropeEventName = ({ level, tag, x, y }) => obstacleEventName({ level, tag, cls: 'rope', x, y });

/** The analyzer condition "this rope was cut" — resolved to `Has(<event>)` by the playthrough's resolver. */
export const ropeEventCondition = (rope) => ({ event: ropeEventName(rope) });

/**
 * Every rope of a map extract and its tset group: `{level, x, y, tag, tset, peers: [{type, x, y, tset, tag, attrs}]}`,
 * the peers being the level's other entities with the same `tset` (what `set activate` reaches).
 */
export function ropesOf(map) {
    return map.levels.flatMap((l) => (l.entities ?? []).filter((e) => e.type === 'rope').map((r) => {
        const tset = Number(r.attrs?.tset);
        return {
            level: l.level, x: r.x, y: r.y, tag: Number(r.attrs?.tag), tset,
            peers: (l.entities ?? []).filter((e) => e !== r && e.attrs?.tset !== undefined && Number(e.attrs.tset) === tset)
                .map((e) => ({ type: e.type, x: e.x, y: e.y, tset, tag: e.attrs?.tag === undefined ? null : Number(e.attrs.tag), attrs: e.attrs })),
        };
    }));
}

/**
 * What a cut does to one peer of the rope's group (`ropesOf` row), in its level (`level.entities`).
 * @returns {{effect:'silences'|'holds'|'arms'|'closes'|'unknown', why:string}}
 */
export function ropePeerEffect(peer, level) {
    if (peer.type === 'arrowtrap') {
        return Number(peer.attrs?.shoot) === 1
            ? { effect: 'silences', why: 'arrowtrap shoot=1: fires while activate XOR shootDefault (ArrowTrap.as:30-40), the cut stops it' }
            : { effect: 'arms', why: 'arrowtrap shoot=0: the cut STARTS it firing (ArrowTrap.as:30-40)' };
    }
    if (peer.type === 'fallrock') {
        const under = (level.entities ?? []).filter((e) => e.x === peer.x && e.y === peer.y && e.type !== 'fallrock');
        if (under.some((e) => e.type === 'button')) {
            return { effect: 'holds', why: 'fallrock lands on a button and presses it on every visit (FallRock.as:42-47,103-109)' };
        }
        return { effect: 'closes', why: `fallrock lands as a Solid on ${under.map((e) => `${e.type}@${e.x},${e.y}`).join(', ') || 'its tile'} — `
            + 'the gate would need NOT(event)' };
    }
    if (peer.type === 'pulser') return { effect: 'arms', why: 'pulser: the cut arms it (pulser-arm; its pushes are not placed by the model)' };
    return { effect: 'unknown', why: `${peer.type}: no ruled response to its group's activate` };
}

/**
 * One rope's verdict: its peers' effects, and `refuse` (a named reason) unless every peer opens something.
 * @returns {{effects:{peer:object, effect:string, why:string}[], refuse:string|null}}
 */
export function ropeVerdict(row, level) {
    const who = `L${row.level} rope@${row.x},${row.y} {${row.level},${row.tag}}`;
    if (!Number.isInteger(row.tag) || row.tag < 0) return { effects: [], refuse: `${who}: no persistence tag — the cut is not saved` };
    const effects = row.peers.map((p) => ({ peer: p, ...ropePeerEffect(p, level) }));
    if (effects.length === 0) return { effects, refuse: `${who}: its group holds no other entity` };
    const bad = effects.filter((e) => e.effect !== 'silences' && e.effect !== 'holds');
    if (bad.length > 0) return { effects, refuse: `${who}: ${bad.map((e) => `${e.peer.type}@${e.peer.x},${e.peer.y} ${e.effect} (${e.why})`).join('; ')}` };
    return { effects, refuse: null };
}

/**
 * The rope rows → the events (ONE per minted rope) and, by name, the ropes refused.
 *
 * @param {object[]} rows `ropesOf(map)`
 * @param {object} ctx
 * @param {(n:number) => object} ctx.level the level record
 * @param {(row:object) => {region_id:string, sub_region?:string, side:string}} ctx.place the sub-region the rope is
 *   cut from (throws by name when it cannot say)
 * @param {(row:object) => object|null} ctx.rule the cut's own condition as a rules.json rule
 * @returns {{events:object[], minted:object[], refused:string[]}}
 */
export function deriveRopeEvents(rows, ctx) {
    const events = [];
    const minted = [];
    const refused = [];
    for (const row of rows) {
        const { effects, refuse } = ropeVerdict(row, ctx.level(row.level));
        if (refuse) { refused.push(refuse); continue; }
        const place = ctx.place(row);
        minted.push({ ...row, effects });
        events.push({
            region_id: place.region_id,
            ...(place.sub_region === undefined ? {} : { sub_region: place.sub_region }),
            name: ropeEventName(row),
            access_rule: ctx.rule(row) ?? null,
            fields: {
                event_id: obstacleEventId(row),
                event_kind: OBSTACLE_EVENT_KIND,
                obstacle: { level: row.level, tag: row.tag, class: 'rope', x: row.x, y: row.y },
                action: { verb: 'cut', item: null, opens: effects.map((e) => ({ class: e.peer.type, x: e.peer.x, y: e.peer.y, effect: e.effect })) },
                side: place.side,
                across: [],
            },
        });
    }
    const byId = (a, b) => a.fields.event_id.localeCompare(b.fields.event_id, 'en', { numeric: true });
    return { events: events.sort(byId), minted, refused };
}

/**
 * The LANE cells a silenced trap guards, as analyzer charges: every cell of the tile columns its lane covers, from the
 * trap's row DOWN to the first `wall` (an arrow stops only on a Solid, `Arrow.as:18,55-60`, and a breakable rock it
 * stops on is gone once broken — so the lane runs through every non-wall cell, the state where every rock is broken).
 * A lane cell becomes crossing material charged `condition` — except a DOOR tile (a landing or a link), which stays
 * open: the analyzer binds a door to a component, so the doors in a lane form their own pocket, and every way out of
 * it crosses the charged cells. Refused by name: a kept-open door with a neighbour that is neither a lane cell, a wall,
 * nor another such door (the pocket would leak round the lane).
 *
 * @param {{width:number, height:number, cells:object[]}} grid the uncharged grid
 * @param {{x0:number, x1:number, fromY:number}[]} lanes pixel lanes (`arrowTrap.arrowLane`)
 * @param {object} condition the charge (`ropeEventCondition`)
 * @param {Set<string>} doorTiles `"tx,ty"` of the level's landings and links
 * @param {number} tile the tile size
 * @returns {{tile:[number,number], condition:object, open:boolean}[]}
 */
export function ropeLaneCharges(grid, lanes, condition, doorTiles, tile = 16) {
    const { width, height, cells } = grid;
    const lane = new Set();
    for (const l of lanes) {
        for (let tx = Math.floor(l.x0 / tile); tx * tile < l.x1; tx += 1) {
            if (tx < 0 || tx >= width) continue;
            for (let ty = Math.max(0, Math.floor(l.fromY / tile)); ty < height; ty += 1) {
                if (cells[ty * width + tx]?.kind === 'wall') break;
                lane.add(`${tx},${ty}`);
            }
        }
    }
    const open = new Set([...lane].filter((k) => doorTiles.has(k)));
    for (const k of open) {
        const [x, y] = k.split(',').map(Number);
        for (const [nx, ny] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) {
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const nk = `${nx},${ny}`;
            if (lane.has(nk) || cells[ny * width + nx]?.kind === 'wall') continue;
            throw new Error(`rope lanes: the door [${k}] stands in a lane, but its neighbour [${nk}] is outside it — `
                + 'the pocket would be entered without crossing the lane');
        }
    }
    return [...lane].sort((a, b) => {
        const [ax, ay] = a.split(',').map(Number);
        const [bx, by] = b.split(',').map(Number);
        return ay - by || ax - bx;
    }).map((k) => ({ tile: k.split(',').map(Number), condition, open: open.has(k) }));
}

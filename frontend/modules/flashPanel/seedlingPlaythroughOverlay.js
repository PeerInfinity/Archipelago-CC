// Seedling HONEST-PLAYTHROUGH overlay — the rulings `seedlingSemantics.js`
// deliberately refuses (R7 slice 4, kickoff §3.5 + §4 slice 4).
//
// `seedlingSemantics.js` is a TRANSCRIPTION: where the source gives no
// item-shaped rule it says `manual` and splits the region rather than invent
// one. That is right for a transcription and useless for an AP logic graph — a
// `manual` crossing is a wall AP can never cross, and a target unreachable in
// our logic is a defect in the logic until proven otherwise at source (the
// user's standing instruction, kickoff §3.5).
//
// This module is the other half: for every `manual` family, either a rule read
// off the game's own source, or a REFUSAL that says so in the artifact. It is
// OPINIONATED where the transcription is not, and every row carries `cite`
// (the source it was read from) and `why` (what the reading was), because the
// generator stamps them into the artifact's provenance block.
//
// ── THE PUZZLE POLICY (⚖ user, 2026-08-09, R7 design session) ───────────────
//
//   An item-dependent puzzle's ITEM dependency is the rule.
//   A pure-choreography puzzle is FREE in logic — the choreography is the tape
//   generator's burden, never a pseudo-terrain.
//
// So a button-and-lock room is `open` here: AP's fill may route through it, and
// producing the button presses is M2's problem. A block that only FIRE can push
// keeps its fire requirement, because no amount of choreography substitutes for
// the item.
//
// ── THE TWO LAWS (R7 §12.9 item 3, source-verified below) ───────────────────
//
//   1. A `ButtonRoom` re-publishes its group at every `check()`, so a
//      room-latched opening is PERMANENT — a durable gate.
//   2. A GROUPED `Lock` (tSet >= 0) writes persistence and never reads it, so
//      its persistence write is INERT and must never become a rules row.
//
// ── DIRECTION OF TRAVEL (the firewall, §6.3) ────────────────────────────────
//
// This module may read the physics model's tables; the physics model imports
// nothing from here. It is analyzer-side, and the artifact it feeds is
// generated one way.
//
// Headless-safe: no top-level await, no literal node: imports.

import { allOf, anyOf, entityClaims, entitySemantics, flag, key, tileTypeForPlacement } from './seedlingSemantics.js';
import { PUSHABLE_KINDS } from './seedlingBlockPaths.js';
import { PROFILE } from '../seedlingDemo/seedlingProfile.js';
import { BOSS_TOTEM } from '../seedlingDemo/bossTotem.js';
import { obstacleEventName, ropeEventCondition } from './seedlingObstacleEvents.js';

/**
 * ⛔ THE WEAPON DISJUNCTION, and it is the ONE conservative approximation in
 * this module — named rather than buried.
 *
 * `Player.genericHit` is reached by the sword slash (`Player.as:895`, under
 * `hasSword`) and by the spear thrust (`Player.as:960`, under `hasSpear`), and
 * `Enemy.hit` takes damage from either. So "the room can be cleared" is at
 * least this — and for a room holding an enemy that needs MORE (a boss with an
 * activation gate, an enemy only one weapon reaches) it is too weak.
 *
 * ⚠ THE BOUND, stated: this is a lower bound on the requirement, so a rules row
 * built on it can be too PERMISSIVE and never too strict. A segment that
 * reaches such a room and cannot clear it REFUTES the row — which is what
 * `REFUTATION_LOG` exists to record (a finding, not a quiet edit).
 */
export const A_WEAPON = anyOf(flag('hasSword'), flag('hasSpear'));

/** Semantics helpers, matching seedlingSemantics' own shorthand. */
const OPEN = (cite, why) => ({ kind: 'open', cite, why });
const GATED = (condition, cite, why) => ({ kind: 'gated', condition, cite, why });
const WALL = (cite, why) => ({ kind: 'wall', cite, why });
/**
 * ⛓ RULES location-crossing — a GATED row whose BODY the game makes solid (its `type` is in
 * `Mobile.solids`, `Mobile.as:17`) and which only its item removes. `solidCite` says where the source
 * shows both. The playthrough generator counts such a body as an item-gated SOLID the way it counts
 * the transcription's own (`gameGatedSolidTiles`), so a door or a LOCATION inside it costs it. A row
 * that only PRICES a policy (a kill-lock, a puzzle) is never marked: its body is not the thing in the
 * way.
 */
const SOLID_BODY = (row, solidCite) => ({ ...row, solidBody: solidCite });

/**
 * ⛔⛔⛔ THE FIRST FINDING OF THIS SLICE, AND IT REFUTES THE BRIEF.
 *
 * The slice-4 brief asked for `wandlock -> wand SHOT`. **A `WandLock` has no
 * wand logic at all.** `Puzzlements/WandLock.as` is nine lines: it extends
 * `Lock` and passes a different Spritemap. Nothing else. And the shot cannot
 * reach it either — `Projectiles/WandShot.as:checkEntity` handles exactly two
 * cases, `_e is Enemy` and `_e is MagicalLock`, and dies on anything else.
 *
 * ⇒ a `wandlock` is a `lock` wearing a different picture, and its rule is the
 * `lock` rule: kill-lock when `tSet == -1`, choreography otherwise. The wand
 * belongs to `magicallock`, which the transcription already gates correctly.
 *
 * `seedlingSemantics.js`'s own note ("wand-shot puzzle") is misleading for the
 * same reason, but its CLASSIFICATION (`manual`, no rule) was never wrong, so
 * that table is left alone.
 */
export const WANDLOCK_IS_A_LOCK = Object.freeze({
    cite: 'Puzzlements/WandLock.as (whole file) + Projectiles/WandShot.as:checkEntity',
    why: 'WandLock extends Lock and overrides only the sprite; WandShot.checkEntity '
        + 'handles Enemy and MagicalLock and nothing else, so a wand shot cannot open one.',
});

/**
 * The `Activators` family, ruled by its `tSet`.
 *
 * `Lock.check()` removes the lock when `tag >= 0 && tSet < 0 &&
 * !Game.checkPersistence(tag)` — so an UNGROUPED lock honours persistence and a
 * GROUPED one does not, which is law 2 above, read straight off the guard.
 * `Lock.checkEnemies()` sets `activate` when `tSet == -1 && totalEnemies() == 0`
 * — so `tSet == -1` is a KILL-LOCK and `tSet == -2` (the value `ShieldLock`
 * passes) is neither.
 */
const LOCK_FAMILY = new Set(['lock', 'wandlock', 'grasslock', 'rocklock']);
/**
 * ⛓ R-A5 — the classes a group publish OPENS: every `LOCK_FAMILY` member takes `activate` from its group and fades out
 * (`Lock.as:64-98` for Lock/WandLock/GrassLock; `RockLock.as:40-46,56-66`: RockLock extends Activators, fades on activate and
 * types itself ""). The in-room press rule and the rules producer's in-room effect both read this one predicate.
 */
export const isPublishOpenedLock = (type) => LOCK_FAMILY.has(type);

/**
 * ⛓⛓ EVERY CROSS-LEVEL PERSISTENCE WRITE, as a set of `"<level>:<tag>"`.
 *
 * `ButtonRoom.as:93` — `Game.setPersistence(t, persist, room)` — lets a button
 * in ONE room clear a persistence tag in ANOTHER. Four sites in the game; two
 * of them move a BLOCKING entity (`probe-seedling-r7-map-triggers.mjs` is the
 * census). ⛔ It was missed on the first pass because the overlay ruled each
 * entity from the entity alone, and this mechanism is not visible from there —
 * the opener is in a different level.
 */
export function buildCrossLevelOpeners(mapDoc) {
    const out = new Set();
    for (const level of mapDoc?.levels ?? []) {
        for (const e of level.entities ?? []) {
            if (e.type !== 'buttonroom') continue;
            const room = Number(e.attrs?.room);
            if (!Number.isInteger(room) || room < 0) continue;
            out.add(`${room}:${e.attrs.tset}`);
        }
    }
    return out;
}

/**
 * ⛓⛓ RULES re-closing locks — WHICH GROUPED LOCKS THE GAME REBUILDS CLOSED.
 *
 * Law 2 above, followed through: `Lock.check()` removes a lock on entry only
 * when `tag >= 0 && tSet < 0 && !Game.checkPersistence(tag)`, so a GROUPED
 * lock (tSet >= 0) is rebuilt CLOSED on every entry, whatever its tag says. It
 * opens only while something re-publishes its group THIS visit:
 *
 * - a `ButtonRoom` with `room == -1` re-publishes at every `check()`
 *   (`ButtonRoom.as:41-44` reads its own tag, then `set activate` walks the
 *   group, `:80-89`), and a `RopeStart` is removed by its own persistence tag
 *   (`RopeStart.as:31-46`): LATCHING openers — law 1, a durable gate;
 * - a plain `Button` publishes `activateAll(this, t, pressed)` only while a
 *   body sits on it (`Button.as:28-47`), and the lock returns to Solid the
 *   moment it is released and nothing overlaps it (`Lock.as:activationStep`,
 *   `returnToNormal`). A HOLDING opener: the opening lasts one visit.
 *
 * So a grouped `Lock`/`WandLock`/`GrassLock` whose in-level group holds no
 * latching opener and at least one holding one RE-CLOSES. Its crossing exists
 * only from a side where a button can be worked on this visit; an arrival on
 * the far side meets it closed. `RockLock` is not in the set: its `check()`
 * honours the tag whatever its tSet (`RockLock.as:31-37`).
 *
 * Returns `"<level>:<tset>"` -> `{ latching, holders: [[tx, ty], ...], latchers, opened }`, the
 * holders as the tiles their buttons stand on; `latchers` the latching openers (with the tag a press
 * clears); `opened` the group's `isPublishOpenedLock` members, in MAP ORDER (⛓ R-A5: a press mints
 * ONE event, named after its first opening target in map order, `deriveButtonEvents`; every lock of the
 * group names that one event — see `IN_ROOM_PRESS_LOCK`).
 */
const RECLOSING_LOCK_CLASSES = new Set(['lock', 'wandlock', 'grasslock']);
const LATCHING_OPENER = (e) => (e.type === 'buttonroom' && Number(e.attrs?.room) === -1) || e.type === 'rope';
const HOLDING_OPENER = (e) => e.type === 'button';
/** ⛓ RULES l20-button-latch — the two opener predicates, for the rules producer's in-room press census. */
export const isLatchingOpener = LATCHING_OPENER;
export const isHoldingOpener = HOLDING_OPENER;

export function buildGroupOpeners(mapDoc, tileSize = 16) {
    const out = new Map();
    const opened = new Map();
    for (const level of mapDoc?.levels ?? []) {
        for (const e of level.entities ?? []) {
            const latching = LATCHING_OPENER(e);
            const t = Number(e.attrs?.tset);
            if (!Number.isInteger(t) || t < 0) continue;
            const k = `${level.level}:${t}`;
            if (!latching && !HOLDING_OPENER(e)) {
                if (isPublishOpenedLock(e.type)) {
                    if (!opened.has(k)) opened.set(k, []);
                    opened.get(k).push({ type: e.type, x: e.x, y: e.y });
                }
                continue;
            }
            if (!out.has(k)) out.set(k, { latching: false, holders: [], latchers: [], opened: [] });
            const row = out.get(k);
            if (latching) row.latching = true;
            // ⛓ R-A4: the group's in-level latching openers, with the tag the press clears (`IN_ROOM_PRESS_LOCK`'s
            // press cost reads it; a rope is a latching opener with no press).
            if (latching) row.latchers.push({ type: e.type, x: e.x, y: e.y, tag: Number(e.attrs?.tag) });
            else row.holders.push([Math.floor(e.x / tileSize), Math.floor(e.y / tileSize)]);
        }
    }
    for (const [k, row] of out) row.opened = opened.get(k) ?? [];
    return out;
}

/**
 * ⛓ RULES block-path — WHO CAN HOLD A RE-CLOSING LOCK'S BUTTON, per level.
 *
 * The re-closing ruling below prices an entry at "the player reaches a
 * button". That is not the game: the player cannot hold a button and cross its
 * lock (the 4x5 box overlaps no button hitbox and a different 16x16 lock tile
 * at once — `seedlingBlockPaths.js` has the arithmetic and the citations), so
 * the holder is another body. ⚖ Enemies are not holders (the user,
 * 2026-10-20: "Enemies don't count"), so the bodies are the PUSHABLE BLOCKS and the rope-opened FALLING ROCKS:
 *   `blocks`  — every pushable (`PUSHABLE_KINDS`), with the claim its own start
 *               cell carries (a fire/spear block is a gated cell);
 *   `pulser`  — a Pulser stands in the room, a second arm that moves a FIRE
 *               block with no item (`Pulser.as:100`); `pulsers` — their tiles
 *               (the reach `blockHolderVerdict` reads, rules-l39);
 *   `fallers` — every `fallrock` opened only by ropes: its landing tile and
 *               each rope's tiles and cutting condition (`FallRock.as:31-38`),
 *               plus `event` — ⛓ RULES rope-events: the cut as a cross-visit
 *               event (`ropeEventCondition`), since the rock is rebuilt fallen
 *               on every later visit (one rope = one event; several = none).
 * `buildSeedlingRegionGrid` prices an entry by the block paths where
 * `blockHolderVerdict` decides it, and keeps the player-reach price, by name,
 * where it does not.
 *
 * @returns {Map<number, {blocks:object[], pulser:boolean, pulsers:object[], fallers:object[]}>}
 */
export function buildBlockHolders(mapDoc, { tileSize = 16 } = {}) {
    const groups = buildGroupOpeners(mapDoc, tileSize);
    const out = new Map();
    for (const level of mapDoc?.levels ?? []) {
        const entities = level.entities ?? [];
        const reclosing = entities.some((e) => {
            const g = groups.get(`${level.level}:${Number(e.attrs?.tset)}`);
            return RECLOSING_LOCK_CLASSES.has(e.type) && Number(e.attrs?.tset) >= 0 && g && !g.latching && g.holders.length > 0;
        });
        if (!reclosing) continue;
        out.set(level.level, {
            blocks: entities.filter((e) => PUSHABLE_KINDS[e.type]).map((e) => ({
                tx: Math.floor(e.x / tileSize),
                ty: Math.floor(e.y / tileSize),
                kind: e.type,
                condition: entitySemantics(e)?.condition ?? null,
            })),
            pulser: entities.some((e) => e.type === 'pulser'),
            pulsers: entities.filter((e) => e.type === 'pulser')
                .map((e) => ({ tx: Math.floor(e.x / tileSize), ty: Math.floor(e.y / tileSize) })),
            fallers: entities.filter((e) => e.type === 'fallrock').flatMap((e) => {
                const opener = entities.filter((o) => o !== e && Number(o.attrs?.tset) === Number(e.attrs?.tset)
                    && !RECLOSING_LOCK_CLASSES.has(o.type) && !['fallrock', 'fallrocklarge', 'cover'].includes(o.type));
                if (opener.length === 0 || !opener.every((o) => o.type === 'rope')) return [];
                return [{
                    tx: Math.floor(e.x / tileSize),
                    ty: Math.floor(e.y / tileSize),
                    ...(opener.length === 1 ? {
                        event: ropeEventCondition({ level: level.level, tag: Number(opener[0].attrs?.tag), x: opener[0].x, y: opener[0].y }),
                    } : {}),
                    triggers: opener.map((o) => {
                        const sem = entitySemantics(o);
                        return { tiles: entityClaims(o, sem, { pixelMaskFootprints: true }).map((c) => c.tile), condition: sem?.condition ?? null };
                    }),
                }];
            }),
        });
    }
    return out;
}

/** The re-closing ruling's provenance, shared by the overlay row and its tests. */
export const RECLOSING_LOCK = Object.freeze({
    cite: 'Puzzlements/Lock.as:check (`tag >= 0 && tSet < 0`) + Lock.as:activationStep (`returnToNormal`) '
        + '+ Puzzlements/Button.as:28-47 (`activateAll` only while pressed) + Puzzlements/ButtonRoom.as:41-44,80-89',
    why: 'a GROUPED lock opened only by a plain Button: the game rebuilds it CLOSED on every entry '
        + '(check() reads persistence only while tSet < 0) and it stays open only while a body holds the '
        + 'button THIS visit. So it is entered only from a side where a button can be reached freely; '
        + 'leaving is free (the opener side held it open on the way in).',
});

/**
 * ⛔⛔⛔ A GROUPED LOCK WHOSE ONLY OPENER IS ONE IN-ROOM PRESS COSTS THAT PRESS (⛓ R-A5).
 *
 * The `tSet >= 0` arm below calls a grouped lock FREE because "its group's
 * Button/ButtonRoom is pressed by any body, which is choreography". That
 * premise is a claim about the PRESSER's reachability, and the free ruling
 * never checks it. Where the presser stands behind the lock, or behind an item
 * gate, the premise is false and the lock is exactly as strong as reaching the
 * press.
 *
 * THE RULE, from the data (`buildGroupOpeners`), never a list: a grouped lock
 * (`isPublishOpenedLock`: the lock family, RockLock included; `tSet >= 0`) whose in-level group has NO holding Button and
 * exactly ONE latching opener, and that opener is a tagged `room == -1`
 * ButtonRoom, is GATED on that press's AP event (`inRoomPressCondition`).
 *
 * The game, every writer of `Activators.activate` (vendor/seedling/src):
 *   - `ButtonRoom` room -1: every Activators of its OWN level with `t == tset`
 *     gets `activate = !flip`, then `setPersistence(tag, !activate)`
 *     (`ButtonRoom.as:79-89,96`); its `check()` reads the slot back on every
 *     build (`:43-44`) and the setter never publishes false (`:69`): it LATCHES;
 *   - `ButtonRoom` room >= 0 writes persistence only (`:93`), which a tSet >= 0
 *     lock ignores (`Lock.as:42`); `Button` publishes only while held
 *     (`Button.as:46,50-58`); `RopeStart` its group on the cut (`:80-90`); the
 *     `Wand` pickup its OWN room's tset-0 group (`Wand.as:23-24,58-68`, L43
 *     only); `FinalBoss` group 0 (`FinalBoss.as:218`, L112 only);
 *     `Lock.checkEnemies` itself, tSet -1 only (`Lock.as:109-115`).
 *   - A lock handed `activate = true` fades and `turnOff()` types it "" (`Lock.as:64-98`);
 *     a `WandLock` is a `Lock` with another sprite (`WandLock.as:8-16`, `WANDLOCK_IS_A_LOCK`).
 * So such a lock opens when, and only when, its one press has happened, and stays open.
 *
 * The event is the one `deriveButtonEvents` mints for the press: ONE per press,
 * named after its FIRST opening target in map order (`seedlingObstacleEvents.js`).
 * So every lock of the group names `opened[0]` (`buildGroupOpeners`), never
 * itself: naming the ruled lock wrote `Has` of an item that does not exist for
 * every target after the first (measured on R-A5's predict arm, 3 such rules on
 * L40, refused by no check — now pinned, and a Has-name guard holds AP_1).
 *
 * WHERE IT BITES (the census, `inRoomLatchButtonsOf`, 7 presses): L20's
 * `lock@32,80` and L40's six wand locks. L38's and L107's presses publish to a
 * Pulser (a hazard switched on, `Pulser.as:54`) or a Cover, not a lock.
 *
 * ⛓ L20, the first site (R7 slice 6; R6 §13.8), kept here because it is why the
 * rule must GATE and not merely price: `shield@112,48` -> `shieldlocknorm@176,16`
 * (tSet -2) -> `buttonroom@192,16` (tSet 0) -> `lock@32,80` (tSet 0) ->
 * `stairsup@16,48`. `stairsdown@96,32` in L13 drops the player into a four-cell
 * ALCOVE (0,3),(1,3),(2,3),(2,4) whose only other exit is the lock at (2,5).
 * Ruled OPEN, the analyzer folds the alcove into the room and AP takes **Level
 * 020 - Shield at sphere 0.4 for free**, through a wall. Until R-A4 a keyed row
 * charged `hasShield` (the presser's reach); R-A4 made it the press itself
 * (⚖ the maintainer 2026-11-04 "Yes, in R-A4 (Recommended)"; the Shield term was
 * redundant: the press room's one entrance is the ShieldLock). ⛓ R-A5 (⚖ the maintainer
 * 2026-11-11 "A now, C after A lands (Recommended)") retires that keyed row,
 * `GROUPED_LOCK_EXCEPTIONS['20:lock@32,80']`: this rule gives L20 the same
 * condition, and every producer output is byte-identical without the row
 * (measured). The alcove pins are `seedlingInRoomPressGate.test.js`.
 *
 * ⛓ L40 (R-A5): `wandlock@480,560` (t3) is opened only by `buttonroom@880,768`
 * in `r48c54`, behind Fire and a weapon; ruled OPEN it merged L40's body with the
 * t2-button column. Under this rule the body is `level_40__r26c13` and the
 * column keeps `level_40__r23c29`; `r4c4` (the t1 press's room) splits from
 * `r0c53`. The tile engine derives the same costs (`r26c13 > r23c29` agrees).
 */
export const IN_ROOM_PRESS_LOCK = Object.freeze({
    cite: 'Puzzlements/ButtonRoom.as:43-44,69,79-89,96 + Puzzlements/Lock.as:42,64-98 + Puzzlements/WandLock.as:8-16 '
        + '+ the group census (`buildGroupOpeners`): no holder, one latching opener, a tagged room -1 ButtonRoom',
    why: 'a GROUPED lock whose ONLY in-level opener is one in-room latching press: it opens when, and only '
        + 'when, that press has happened (the press latches), so it costs the press\'s AP event. "Any body '
        + 'presses it" is a claim about reaching the presser, which stands behind this lock or an item gate.',
});

/**
 * ⛓ R-A5 — the group's ONE in-room press, or null: no holding Button, exactly one latching opener, and that opener a
 * tagged `room == -1` ButtonRoom (`buildGroupOpeners` rows; a rope is latching but presses nothing).
 */
export function inRoomPressOf(group) {
    if (!group || group.holders.length > 0 || group.latchers.length !== 1) return null;
    const [l] = group.latchers;
    return l.type === 'buttonroom' && Number.isInteger(l.tag) && l.tag >= 0 ? l : null;
}

/**
 * ⛓ R-A5 — the cost of an `IN_ROOM_PRESS_LOCK`: the AP event its group's press mints, as an `{event}` condition
 * (`resolveOverlayCondition` → `Has(<event>)`), named as `deriveButtonEvents` names it: the press's tag on the group's
 * FIRST lock in map order (`group.opened[0]`). Throws by name when the group lists no lock (it was just ruled one).
 */
function inRoomPressCondition(level, group, press, site) {
    const first = group.opened?.[0];
    if (!first) throw new Error(`IN_ROOM_PRESS_LOCK ${site}: its group lists no lock (buildGroupOpeners.opened) — the press's event cannot be named`);
    return { event: obstacleEventName({ level, tag: press.tag, cls: first.type, x: first.x, y: first.y }) };
}

/**
 * ⛓⛓ RULES l112-owl-rocklock — THE GROUP OPENERS THAT ARE NOT BUTTONS.
 *
 * The `tSet >= 0` arm calls a grouped lock free because "its group's
 * Button/ButtonRoom is pressed by any body". That premise names an IN-LEVEL
 * opener, and `buildGroupOpeners` is its census (a Button, a `room == -1`
 * ButtonRoom, a rope). Where the level holds none, the lock's group is opened
 * by a SCRIPT, or by nothing — and the premise is false.
 *
 * The scripts are read off the AS3: `Button.activateAll` has exactly two
 * callers, `Puzzlements/Button.as:46` (the button itself) and
 * `Enemies/FinalBoss.as:218`, so there is ONE row. A row names the class tag
 * whose code opens the group, the group it publishes, the persistence tag it
 * clears relative to its own (`tagOffset`), and the overlay row whose
 * condition is that body's kill rule — the lock costs exactly what killing the
 * body costs. `seedlingPlaythroughOverlay.test.js` re-reads the AS3 callers.
 */
export const SCRIPT_GROUP_OPENERS = Object.freeze({
    finalboss: Object.freeze({
        group: 0,
        tagOffset: 1,
        killRule: 'finalboss',
        cite: 'Enemies/FinalBoss.as:212-224 (`endAnim` "dead": `Button.activateAll(null, 0, true)` '
            + '+ `Game.setPersistence(tag+1, false)`) + Puzzlements/RockLock.as:31-37 (`check()` removes the rock '
            + 'when its tag is cleared, whatever its tSet)',
        why: 'a GROUPED lock whose level holds no Button/ButtonRoom/rope of its group: the Owl\'s DEATH opens '
            + 'it (`activateAll` on group 0) and clears its tag (the Owl\'s tag + 1), so the rock is gone on '
            + 'every later entry. It costs the Owl\'s own kill rule (the overlay\'s `finalboss` row).',
    }),
});

/**
 * `"<level>:<group>"` -> `{ opener, tag, row }` for every placed body whose
 * class is a `SCRIPT_GROUP_OPENERS` row, `tag` being the persistence tag its
 * script clears (its own + `tagOffset`).
 */
export function buildScriptOpeners(mapDoc) {
    const out = new Map();
    for (const level of mapDoc?.levels ?? []) {
        for (const e of level.entities ?? []) {
            const row = SCRIPT_GROUP_OPENERS[e.type];
            if (!row) continue;
            out.set(`${level.level}:${row.group}`, {
                opener: `${e.type}@${e.x},${e.y}`, tag: Number(e.attrs?.tag) + row.tagOffset, row,
            });
        }
    }
    return out;
}

/**
 * ⛓ The census the premise check stands on: every GROUPED lock-family
 * placement whose level holds no in-level opener of its group, and the
 * script opener that resolves it (null where none does — `lockRuling` throws
 * on that one by name).
 */
export function groupedLocksWithoutOpener(mapDoc) {
    const groups = buildGroupOpeners(mapDoc);
    const scripts = buildScriptOpeners(mapDoc);
    const out = [];
    for (const level of mapDoc?.levels ?? []) {
        for (const e of level.entities ?? []) {
            const t = Number(e.attrs?.tset);
            if (!LOCK_FAMILY.has(e.type) || !(t >= 0) || groups.has(`${level.level}:${t}`)) continue;
            out.push({ site: `${level.level}:${e.type}@${e.x},${e.y}`, script: scripts.get(`${level.level}:${t}`)?.opener ?? null });
        }
    }
    return out;
}

/**
 * ⛓⛓⛓ RULES kill-locks — **WHAT A KILL-LOCK ROOM REALLY COSTS, read from the
 * game's own kill paths rather than assumed to be "a weapon".**
 *
 * A `tset == -1` lock opens when `Game.totalEnemies() == 0`
 * (`Puzzlements/Lock.as:111`, `RockLock.as:51`). That sum is `classCount` over
 * 25 EXACT classes (`Game.as:1855-1882`; FlashPunk's `World.classCount` keys by
 * the instance's own class), so the rule for crossing one is the conjunction,
 * over the room's COUNTED bodies, of each body's disjunction of ways to die.
 *
 * Three tables, each one source-cited, then one function that combines them:
 *   · `KILL_ARM_ITEMS` — the player's item arms that reach `Enemy.hit`;
 *   · `KILL_LOCK_BODY_CLASSES` — per placed tag: its counted class and the ways
 *     the game lets it die with no item (tile deaths, self-removal), or why it
 *     needs more than a hit (the IceTurret's corpse);
 *   · `KILL_LOCK_MEASURED_ARMS` — a room whose environmental kill was WITNESSED.
 * An environmental arm the room holds but nothing measured is UNDECIDED, and an
 * undecided room keeps today's rule (`A_WEAPON`) — it is listed, never guessed.
 */

/**
 * ⛓ rules-no-wand-kills (PROTOTYPE, not for landing) — **WHICH HIT ARMS THE RULES COUNT AS A KILL WEAPON.**
 * ⚖ the maintainer 2026-12-16: "the rules never expect a Wand kill" (normal, entrance-randomizer and maze versions;
 * no setting). Every hit makes a body immune for `hitsTimerMax` ticks (`Enemy.as:24`, 30), whatever the weapon, and the
 * plain Wand shot does 0.5 (`WandShot.as:29`), so an ordinary `hitsMax` 3 body costs 6 shots and 5 waits.
 *
 * Each `KILL_ARM_ITEMS` row carries `hitType` (the `t` it hands `Enemy.hit`) and `killWeapon` (does a rule count it as
 * a way to kill an ordinary body). A body whose class sets `onlyHitBy` (`Enemy.as:47,149`) is killed by exactly the arms
 * of that `hitType`, `killWeapon` or not (`killArmsFor`): that is the Totem (`BossTotem.as:262`, `onlyHitBy = "Wand"`).
 * A `fusedOf` row is a strictly stronger holding of its base (`hasFireWand` ⊂ `hasWand`); it counts only where its base
 * does not.
 *
 * The prototype measures three variants by `SEEDLING_WAND_KILL_VARIANT` (default `A`; read in node only):
 *   base — today: the Wand counts;  A — no Wand counts, fused or not;  B — only the fused Wand (`hasFireWand`) counts.
 */
export const WAND_KILL_VARIANT = (() => {
    const v = globalThis.process?.env?.SEEDLING_WAND_KILL_VARIANT ?? 'A';
    if (!['base', 'A', 'B'].includes(v)) throw new Error(`SEEDLING_WAND_KILL_VARIANT=${v}: expected base, A or B`);
    return v;
})();

/**
 * The player's item arms that reach `Enemy.hit` (`Enemies/Enemy.as:138-176`: hits accumulate to `hitsMax`, then
 * `startDeath`). Each row is a flag, the call site that hands the body to `hit()`, its `hitType`, and `killWeapon`.
 */
export const KILL_ARM_ITEMS = Object.freeze({
    hasSword: Object.freeze({
        hitType: 'Sword', killWeapon: true,
        cite: 'Player.as:924 (the slash → genericHit → Enemy.hit, t "Sword"; "Spear" with the Ghost Sword)',
    }),
    hasSpear: Object.freeze({ hitType: 'Spear', killWeapon: true, cite: 'Player.as:989 (the thrust → genericHit, t "Spear", damage 2)' }),
    hasWand: Object.freeze({
        hitType: 'Wand', killWeapon: WAND_KILL_VARIANT === 'base',
        cite: 'Projectiles/WandShot.as:70 (`solids.push("Enemy")`) + :116 (`Enemy.hit(force, …, damage 0.5, "Wand")`); '
            + 'the Fire Wand shot is the same class with damage 1 (:57)',
        notKill: '⚖ the maintainer 2026-12-16 ("the rules never expect a Wand kill"): 0.5 a shot (WandShot.as:29) against '
            + 'the same `hitsTimerMax` immunity every weapon meets (Enemy.as:24) — 6 shots and 5 waits for a hitsMax 3 body',
    }),
    hasFireWand: Object.freeze({
        hitType: 'Wand', killWeapon: WAND_KILL_VARIANT === 'B', fusedOf: 'hasWand',
        cite: 'Projectiles/WandShot.as:57 (the fused shot: damage 1, the Sword\'s figure) + :116; Player.as `hasFireWand`',
        notKill: WAND_KILL_VARIANT !== 'A' ? undefined
            : '⚖ the maintainer 2026-12-16: no Wand kill, fused or not (variant A)',
    }),
    hasDarkShield: Object.freeze({
        hitType: 'Shield', killWeapon: true,
        cite: 'Player.as:1695-1701 (`shieldBump`: `hasDarkShield && o.hitsTimer <= 0` → `o.hit(…, 0.5, "Shield")`); '
            + 'game-witnessed on L98\'s IceTurret by fidelity KILLLOCK (K5)',
    }),
});

/**
 * The kill weapons among `flags` (hit-arm flags, in order): a flag counts when its row is a `killWeapon`; a flag that does
 * not is REPLACED by its fused row when that one does (the fused Wand for the Wand, variant B), else dropped. With
 * `onlyHitBy` (the class's `Enemy.onlyHitBy`), the arms of that `hitType` alone, `killWeapon` or not, and a fused row only
 * where its base is absent (it implies the base). Never empty: refused by name.
 */
export function killArmsFor(flags = Object.keys(KILL_ARM_ITEMS).filter((f) => !KILL_ARM_ITEMS[f].fusedOf), { onlyHitBy = '' } = {}) {
    const fusedOf = (base) => Object.keys(KILL_ARM_ITEMS).find((f) => KILL_ARM_ITEMS[f].fusedOf === base);
    const out = [];
    for (const f of flags) {
        const row = KILL_ARM_ITEMS[f];
        if (!row) throw new Error(`killArmsFor: ${f} is not a KILL_ARM_ITEMS arm`);
        if (onlyHitBy) {
            if (row.hitType === onlyHitBy) out.push(f);
            continue;
        }
        if (row.killWeapon) out.push(f);
        else if (fusedOf(f) && KILL_ARM_ITEMS[fusedOf(f)].killWeapon) out.push(fusedOf(f));
    }
    if (out.length === 0) throw new Error(`killArmsFor: no kill arm among ${flags.join(', ')}${onlyHitBy ? ` (onlyHitBy ${onlyHitBy})` : ''}`);
    return out;
}

/**
 * The item arms the AS3 offers that this rule does NOT count, each with why.
 * Leaving one out makes a room STRICTER, so each is a named finding rather
 * than a silent omission.
 */
export const KILL_ARM_EXCLUDED = Object.freeze({
    hasDarkSuit: 'Player.as:1384-1386 — the suit hits a body only when that body HURTS the player (`hits += d` '
        + 'on the same call), so a 3-hit body costs 3 player hits = the base `hitsMax`. Whether a kill is '
        + 'survivable depends on the Health count: UNDECIDED, not counted.',
    hasFire: 'Enemy.as:145 — `if (hitByFire || t != "Fire")`; every counted class read here keeps `hitByFire` '
        + 'false, so fire only knocks back. Also `fireDamage` is 0 (Player.as:178).',
    hasShield: 'Player.as:1703 — the plain shield only KNOCKS BACK (`o.knockback`). It can push a body into a '
        + 'fatal tile, which is the tile-hazard arm below (geometry: undecided).',
    ...Object.fromEntries(Object.entries(KILL_ARM_ITEMS).filter(([, r]) => !r.killWeapon && r.notKill).map(([f, r]) => [f, r.notKill])),
});

/** The disjunction a body that dies to any player kill weapon costs. */
export const KILL_ARM_CONDITION = anyOf(...killArmsFor().map((f) => flag(f)));

/** The Totem's arm: the class's `onlyHitBy` (`BossTotem.as:262`, `bossTotem.BOSS_TOTEM.kill`), the Wand in every variant. */
export const TOTEM_KILL_ARM = anyOf(...killArmsFor(undefined, { onlyHitBy: BOSS_TOTEM.kill.onlyHitBy }).map((f) => flag(f)));

/**
 * Per PLACED tag (`Game.as:2276-2416`): the counted class, and what the game
 * lets kill it beyond the item arms. Only the classes that stand in a kill-lock
 * room are READ; a counted tag missing here makes its room undecided.
 *   `dies` — the fatal tile types (`Enemy.update`, Enemy.as:63-84: 1 water,
 *            6 pit, 17 lava), from the class's `dieInWater`/`dieInLava`/
 *            `canFallInPit` (defaults true, Enemy.as:32-38).
 *   `self` — the body removes itself with no item (free).
 *   `corpse` — `death()` keeps a counted corpse until it drowns: the kill
 *            opens nothing unless the body stands on Water.
 */
export const KILL_LOCK_BODY_CLASSES = Object.freeze({
    bob: Object.freeze({ class: 'Bob', dies: [1, 6, 17], cite: 'Enemies/Bob.as (no override of the three defaults)' }),
    lavarunner: Object.freeze({
        class: 'LavaRunner', dies: [1, 6], cite: 'Enemies/LavaRunner.as:38 (`dieInLava = false`), :41 (`hitsMax = 2`); extends Bob',
    }),
    spinner: Object.freeze({ class: 'Spinner', dies: [1, 6, 17], cite: 'Enemies/Spinner.as (no override of the three defaults)' }),
    puncher: Object.freeze({ class: 'Puncher', dies: [1, 6, 17], cite: 'Enemies/Puncher.as (no override of the three defaults)' }),
    jellyfish: Object.freeze({
        class: 'Jellyfish', dies: [], cite: 'Enemies/Jellyfish.as:31-37 (`dieInWater`, `dieInLava`, `canFallInPit` all false)',
    }),
    iceturret: Object.freeze({
        class: 'IceTurret', dies: [], corpse: true, centre: [16, 16],
        cite: 'Enemies/IceTurret.as:135-150 (`death()` consumes the first destroy: the corpse stays counted) '
            + '+ :56 (`dieInWater = hits >= hitsMax`: a corpse on Water drowns) + :32 (centre = x+16, y+16); '
            + 'game-witnessed on L98 by fidelity KILLLOCK (corpse t39, removed t50)',
    }),
    grenade: Object.freeze({
        class: 'Grenade', dies: [], self: true,
        cite: 'Enemies/Grenade.as:70-71 (`hit()` is empty) + :90-104 (the fuse) + :146-148 (`animEnd` removes it): '
            + 'it leaves once the player comes within 32 px, no item',
    }),
});

/** The tags `Game.totalEnemies()` counts that this module has NOT read. A room holding one is undecided. */
export const KILL_LOCK_UNREAD_COUNTED_TAGS = Object.freeze([
    'bobsoldier', 'bobboss1', 'bobboss2', 'bobboss3', 'bosstotem', 'finalboss', 'flyer', 'bulb',
    'tentaclebeast', 'drill', 'sandtrap', 'darktrap', 'turret', 'shieldboss', 'wallflyer',
]);

/** Entities that SPAWN a counted class at run time (a room holding one is undecided). */
export const KILL_LOCK_SPAWNERS = Object.freeze({
    lavaboss: 'Enemies/LavaBoss.as:231 (LavaRunner)',
    tentaclebeast: 'Enemies/TentacleBeast.as:188 (Tentacle)',
    lightbosscontroller: 'Enemies/LightBossController.as:79 (LightBoss)',
    finalboss: 'Enemies/FinalBoss.as:160 (Grenade)',
    fallrocklarge: 'Scenery/FallRockLarge.as:117 (BobBoss)',
});

/** Entities whose shots or sweeps HIT ENEMIES — an environmental kill arm. */
export const KILL_LOCK_ENEMY_HITTERS = Object.freeze({
    arrowtrap: 'Puzzlements/ArrowTrap.as:57-59 → Projectiles/Arrow.as:52',
    pulser: 'Puzzlements/Pulser.as:110',
    crusher: 'Puzzlements/Crusher.as:102',
    lavachain: 'Puzzlements/LavaChain.as:86',
    turret: 'Projectiles/TurretSpit.as:56',
    iceturret: 'Enemies/IceTurret.as:160-163 → Projectiles/IceTurretBlast.as:56 (`hit(0, p)`: d defaults to 1)',
    lavaboss: 'Enemies/LavaBoss.as:254 → Projectiles/LavaBall.as:72',
});

/**
 * Rooms whose environmental kill was WITNESSED in the game. The arm makes the
 * listed bodies free.
 */
export const KILL_LOCK_MEASURED_ARMS = Object.freeze({
    5: Object.freeze({
        arm: 'ceiling', bodies: ['bob'],
        cite: 'tape `f1-l5-lock-removal` (grants [], noDamage false: the three bobs die to the arrow traps at '
            + 't124/t127/t166, the last leaves the world at t201, the game crosses lock@48,112 to L6 on t303) + '
            + 'the model\'s ceiling-kill arm (`resolveKillStrategy`, I50)',
    }),
});

const tileTypesOf = (level) => {
    const at = new Map();
    for (const layer of level?.layers ?? []) {
        if (layer.name === 'cliffsides') continue;
        for (const p of layer.tiles ?? []) {
            const t = tileTypeForPlacement(p);
            if (t !== null) at.set(`${p[0]},${p[1]}`, t);
        }
    }
    return at;
};

/** Is the disjunction `d` (flag names) implied by the conjunction `cnf` (an array of flag-name disjunctions)? */
const impliedBy = (cnf, d) => cnf.some((c) => c.every((f) => d.includes(f)));

/**
 * ⛓ THE CENSUS AND THE RULING for one level's kill-lock room. Pure: the level
 * record in, a row out —
 * `{level, verdict: 'free'|'gated'|'undecided', condition, bodies, hazards, why}`,
 * or null when the level holds no `tset == -1` lock.
 *   free      — every counted body has a free arm (measured or self-removal);
 *   gated     — the conjunction of the bodies' item disjunctions (`condition`);
 *               a body with an unmeasured environmental arm is absorbed only when
 *               the conjunction already implies its item disjunction;
 *   undecided — anything else: today's rule (`A_WEAPON`) is kept and the reason
 *               is listed.
 */
export function killLockRoomRuling(level) {
    const entities = level?.entities ?? [];
    const locks = entities.filter((e) => LOCK_FAMILY.has(e.type) && Number(e.attrs?.tset) === -1);
    if (locks.length === 0) return null;
    const id = level.level;
    const tiles = tileTypesOf(level);
    const present = new Set();
    for (const t of tiles.values()) present.add(t);
    const hitters = entities.filter((e) => KILL_LOCK_ENEMY_HITTERS[e.type]).map((e) => `${e.type}@${e.x},${e.y}`);
    const spawners = entities.filter((e) => KILL_LOCK_SPAWNERS[e.type]).map((e) => `${e.type}@${e.x},${e.y}`);
    const measured = KILL_LOCK_MEASURED_ARMS[id] ?? null;
    const items = killArmsFor();
    const undecided = [];
    const bodies = [];
    for (const e of entities) {
        const row = KILL_LOCK_BODY_CLASSES[e.type];
        const at = `${e.type}@${e.x},${e.y}`;
        if (!row) {
            if (KILL_LOCK_UNREAD_COUNTED_TAGS.includes(e.type)) undecided.push(`${at}: a counted class this module has not read`);
            continue;
        }
        const body = { at, class: row.class, items, env: 'none', free: false };
        if (row.self) {
            body.free = true;
            body.env = 'self';
        } else if (measured?.bodies.includes(e.type)) {
            body.free = true;
            body.env = `measured:${measured.arm}`;
        } else if (row.corpse) {
            const [ox, oy] = row.centre;
            const t = tiles.get(`${Math.floor((e.x + ox) / 16)},${Math.floor((e.y + oy) / 16)}`);
            if (t !== 1) {
                body.items = [];
                undecided.push(`${at}: its corpse stays counted unless it stands on Water (tile ${t ?? 'none'})`);
            }
        } else {
            // A body standing on lava it survives is reached only across lava
            // (fidelity KILLLOCK residue 3: L71/L99's lavarunners stay on their
            // islands, out of their 80 px leash): whether an item arm reaches it
            // is a REACH question this table cannot answer.
            const on = tiles.get(`${Math.floor((e.x + 8) / 16)},${Math.floor((e.y + 8) / 16)}`);
            if (on === 17 && !row.dies.includes(17)) undecided.push(`${at}: stands on lava it survives (reach undecided)`);
            const fatal = row.dies.filter((t) => present.has(t));
            const envHits = hitters.filter((h) => !h.startsWith(`${e.type}@${e.x},${e.y}`));
            if (fatal.length > 0 || envHits.length > 0) {
                body.env = `unmeasured:${[...fatal.map((t) => `tile${t}`), ...envHits].join('+')}`;
            }
        }
        bodies.push(body);
    }
    if (spawners.length > 0) undecided.push(`spawns a counted class at run time: ${spawners.join(', ')}`);
    const needed = bodies.filter((b) => !b.free && b.env === 'none');
    const cnf = [];
    for (const b of needed) {
        const k = [...b.items].sort();
        if (!cnf.some((c) => c.join() === k.join())) cnf.push(k);
    }
    for (const b of bodies.filter((x) => !x.free && x.env.startsWith('unmeasured:'))) {
        if (!impliedBy(cnf, b.items)) undecided.push(`${b.at}: an environmental arm nothing measured (${b.env.slice(11)})`);
    }
    const base = { level: id, locks: locks.map((l) => `${l.type}@${l.x},${l.y}`), bodies, hazards: { tiles: [...present].filter((t) => [1, 6, 17].includes(t)).sort((a, b) => a - b), hitters, spawners } };
    if (undecided.length > 0) return { ...base, verdict: 'undecided', condition: A_WEAPON, why: undecided };
    if (cnf.length === 0) return { ...base, verdict: 'free', condition: null, why: measured ? [measured.cite] : ['every counted body removes itself'] };
    const condition = allOf(...cnf.map((c) => anyOf(...c.map((f) => flag(f)))));
    return { ...base, verdict: 'gated', condition, why: [] };
}

/** `"<level>"` → the room ruling, over every level of the map. */
export function buildKillLockRulings(mapDoc) {
    const out = new Map();
    for (const level of mapDoc?.levels ?? []) {
        const row = killLockRoomRuling(level);
        if (row) out.set(level.level, row);
    }
    return out;
}

function lockRuling(entity, ctx) {
    const tSet = Number(entity.attrs?.tset);
    const tag = entity.attrs?.tag;
    if (tSet === -1) {
        // ⛔ A KILL-LOCK IS NOT ALWAYS A KILL-LOCK. `Lock.check()` honours
        // persistence whenever `tSet < 0`, so a lock whose tag is cleared by a
        // ButtonRoom in ANOTHER LEVEL opens from that button too — and the
        // button half is pure choreography, which the policy makes free. The
        // weapon rule would be too STRICT here, which is the one direction a
        // rules row must not be (it seals the map rather than admitting a
        // hand-authoring row).
        if (ctx?.crossLevelOpeners?.has(`${ctx.level}:${tag}`)) {
            return OPEN(
                'Puzzlements/ButtonRoom.as:93 (`Game.setPersistence(t, persist, room)`) '
                + '+ Puzzlements/Lock.as:check (the `tSet < 0` persistence guard)',
                `a kill-lock whose tag is ALSO cleared by a ButtonRoom in another level, so `
                + '`Or(a weapon, that button)` — and the button half is choreography, which '
                + 'makes the whole disjunction free. The census is '
                + '`probe-seedling-r7-map-triggers.mjs`.');
        }
        // ⛓ RULES kill-locks — the room's census decides when the caller
        // supplies it (`buildKillLockRulings`); without one, today's rule.
        const room = ctx?.killLocks?.get(ctx.level);
        if (room?.verdict === 'free') {
            return OPEN(`Puzzlements/Lock.as:111 + Game.as:1855-1882 + ${room.why.join('; ')}`,
                'a KILL-LOCK whose every counted body dies with no item (`killLockRoomRuling`).');
        }
        if (room?.verdict === 'gated') {
            return GATED(room.condition,
                'Puzzlements/Lock.as:111 + Game.as:1855-1882 + `KILL_ARM_ITEMS` / `KILL_LOCK_BODY_CLASSES`',
                `a KILL-LOCK: the conjunction over its counted bodies (${room.bodies.filter((b) => !b.free).map((b) => b.at).join(', ')}) `
                + `of each one's item arms (\`killLockRoomRuling\`). DURABLE while tSet < 0 (tag ${tag}).`);
        }
        return GATED(A_WEAPON,
            'Puzzlements/Lock.as:checkEnemies + Game.as:1811-1839 (totalEnemies) '
            + '+ Player.as:895,960 (genericHit\'s two callers)',
            'a KILL-LOCK: it opens when the room holds no enemy of the 25 counted '
            + 'classes, which needs a weapon. DURABLE — `Lock.check()` honours '
            + `persistence while tSet < 0 (this one carries tag ${tag}).`
            + (room?.verdict === 'undecided' ? ` ⚠ UNDECIDED (kept): ${room.why.join('; ')}` : ''));
    }
    if (tSet >= 0) {
        // ⛔ THE PREMISE IS CHECKED BEFORE IT IS USED. See
        // `IN_ROOM_PRESS_LOCK`: "any body presses it" is a claim about the
        // PRESSER's reachability; where the group's only opener is one in-room
        // press, the lock costs that press (⛓ R-A5, from the census).
        const site = `${ctx?.level}:${entity.type}@${entity.x},${entity.y}`;
        const group = ctx?.groupOpeners?.get(`${ctx.level}:${tSet}`);
        // Only the classes a group publish opens (`isPublishOpenedLock`: the whole lock family, RockLock included).
        const press = isPublishOpenedLock(entity.type) ? inRoomPressOf(group) : null;
        if (press) return GATED(inRoomPressCondition(ctx.level, group, press, site), IN_ROOM_PRESS_LOCK.cite, IN_ROOM_PRESS_LOCK.why);
        // ⛓ RULES l112-owl-rocklock — and the premise's OTHER half: the group
        // has an in-level opener at all. Checkable only where the caller
        // supplies the census (`buildGroupOpeners`); where the level holds
        // none, a `SCRIPT_GROUP_OPENERS` body opens it, or nothing does.
        if (ctx?.groupOpeners && !ctx.groupOpeners.has(`${ctx.level}:${tSet}`)) {
            const script = ctx.scriptOpeners?.get(`${ctx.level}:${tSet}`);
            const durable = script && entity.type === 'rocklock' && Number(tag) === script.tag;
            if (!durable) {
                throw new Error(`seedlingPlaythroughOverlay: grouped lock ${site} (tSet ${tSet}, tag ${tag}) has no `
                    + 'in-level opener of its group'
                    + (script ? ` and its script opener ${script.opener} clears tag ${script.tag}, not a durable opening of it`
                        : ' and no SCRIPT_GROUP_OPENERS row') + ' — read the AS3 before ruling it');
            }
            const rule = PLAYTHROUGH_ENTITY_OVERLAY[script.row.killRule];
            return GATED(rule.condition, `${script.row.cite} + the overlay's \`${script.row.killRule}\` row (${rule.cite})`,
                `${script.row.why} Opened by ${script.opener}.`);
        }
        // ⛓ RULES re-closing locks — see `buildGroupOpeners`. `directional`
        // with no condition: free to cross, but `buildSeedlingRegionGrid`
        // (under `directionalLocks`) walls every ENTRY from a side that cannot
        // reach one of `opensFrom` freely.
        if (RECLOSING_LOCK_CLASSES.has(entity.type) && group && !group.latching && group.holders.length > 0) {
            const heldBy = ctx?.blockHolders?.get(ctx.level);
            return {
                kind: 'directional', opensFrom: group.holders, cite: RECLOSING_LOCK.cite, why: RECLOSING_LOCK.why,
                ...(heldBy ? { heldBy } : {}),
            };
        }
        return OPEN(
            'Puzzlements/Button.as:activateAll + Puzzlements/Lock.as:check (the '
            + '`tSet < 0` guard) + Puzzlements/ButtonRoom.as:check',
            'a GROUPED lock: opened by its group\'s Button/ButtonRoom, which any body '
            + 'presses — pure choreography, FREE under the puzzle policy. ⛔ LAW 2: its '
            + '`turnOff()` persistence write is INERT (check() reads persistence only '
            + 'while tSet < 0), so it is never a rules row.');
    }
    // tSet <= -2 reaches here only for a hand-constructed lock; ShieldLock is
    // classified by tag, not by this path.
    return null;
}

/**
 * The per-tag overlay. Every entry replaces a `manual` row in
 * `ENTITY_SEMANTICS` — nothing here contradicts a row the transcription already
 * gave a rule to, which `seedlingPlaythroughOverlay.test.js` asserts.
 */
export const PLAYTHROUGH_ENTITY_OVERLAY = Object.freeze({
    // --- choreography: free in logic, per the ruled policy --------------------
    cover: OPEN('Puzzlements/Cover.as:20,34,48',
        'a Cover clears while something sits under it — choreography, no item.'),
    // ⛓ rules-ap-chest-solid (⚖ the maintainer 2026-10-27/10-30/11-11, launched 2026-11-22): a playthrough chest is delivered as
    // `<apitem kind="chest">` (`apPlacementRewriter.apItemAttrs`), which the p4h build constructs as `Pickups/APChest`:
    // `type = "Solid"` + `setHitbox(16, 16, 8, 8)` (`APChest.as:57-58`, as `Chest.as:29-30`), opened only for a player on
    // the one-pixel line under its bottom edge while no other Solid overlaps it (`APChest.as:75` = `Chest.as:62-63`), then
    // `type = ""` (`APChest.as:89`): the cell is a passage once opened. That is the one-sided lock primitive the BossLock
    // already uses (`probe: 'S'`: under `directionalLocks` every ENTRY but the step north from the cell below is walled,
    // leaving is free). No item, so no condition. `pocketReentry` (`buildSeedlingRegionGrid`): a walled entry whose side
    // holds no landing is free, since whoever stands there came through the chest and opened it; a side WITH a landing is
    // LATCHED (the transcription's `persistAttr: 'tag'`: an opened chest stays open, `APChest.as:66-68,92`), so its entry
    // costs the chest's lock event, minted by the rules where a return crosses it and priced as reaching the probe cell.
    // The Cover that may share the cell (`Cover.as:58`) is ruled OPEN below, so it adds no price.
    chest: {
        kind: 'directional', probe: 'S', pocketReentry: true,
        cite: 'Pickups/APChest.as:57-58,75,89 (Seedling p4h-as3 0451516252) = Chest.as:29-30,62-63,77',
        why: 'an AP chest is a Solid until opened, opened with no item but only from the one-pixel line under its bottom '
            + 'edge: entered only by the step north from the cell below; every other entry is walled.',
    },
    pushableblock: OPEN('Puzzlements/PushableBlock.as + Player.as:1092-1098',
        'the PLAIN block is moved by walking into it. No item, so no rule.'),

    // --- moving solids: they move, so the cell is not permanently blocked -----
    crusher: OPEN('Puzzlements/Crusher.as', 'a moving hazard sweeps and returns; timing is the tape generator\'s burden, not a wall.'),
    // ⛓ RULES rules-l39: a Pulser never moves (`Pulser.as:47-48`: `setHitbox(16, 16, 8, 8)`, `type = "Solid"`);
    // only its pulse grows and shrinks round it, so its own tile is a wall, as BeamTower's.
    pulser: WALL('Puzzlements/Pulser.as:47-48', 'the PULSER itself is a stationary Solid; only its pulse moves.'),
    spinningaxe: OPEN('Puzzlements/SpinningAxe.as', 'a moving hazard, as Crusher.'),
    // ⛓ tile-base-walls: the BASE of each is a Solid that never moves; only the chain's arm and the pusher's bombs do, and
    // those stay a matter of timing. The rounding law (`entitySealedTiles`) walls only the tiles a hitbox covers whole, so
    // L72's lavachain@240,152 (half of two tiles) walls none.
    lavachain: WALL('Puzzlements/LavaChain.as:44-45',
        'the chain\'s BASE is a stationary Solid (`type = "Solid"`, `setHitbox(16, 16, 8, 8)`); only its arm moves.'),
    bombpusher: WALL('Enemies/BombPusher.as:28-31',
        'the PUSHER is a stationary 48x48 Solid (`setHitbox(48, 48, 24, 24)`, `type = "Solid"`; `hit` and `knockback` '
        + 'are empty); only its bombs move.'),
    beamtower: WALL('Puzzlements/BeamTower.as', 'the TOWER itself is a stationary Solid; only its beam moves.'),

    // --- rocks that are not there yet ----------------------------------------
    fallrock: OPEN('Scenery/FallRock.as (parked at y = -16, type "")',
        'a FallRock is off-map with no type until its trigger fires — it blocks '
        + 'nothing where the .oel places it, and where it LANDS is per-visit run state.'),
    fallrocklarge: OPEN('Scenery/FallRockLarge.as', 'as fallrock.'),

    // --- bosses whose BODY is the door (layer 3) ------------------------------
    shieldboss: SOLID_BODY(GATED(flag('hasSword'),
        'Enemies/ShieldBoss.as (type "ShieldBoss", which Mobile.as:17 lists in '
        + '`solids`) + Player.as:895',
        'the ShieldBoss body is a real wall until it dies, and killing it needs a '
        + 'weapon. The spear is not an option here: it is D6 and this is D2, so the '
        + 'sword is the only reachable arm — stated as the sword rather than as the '
        + 'disjunction so the row cannot be read as licensing a spear-first route.'),
        'Enemies/ShieldBoss.as:47-49 (`type = "ShieldBoss"`, `setHitbox(48, 48, 24, 24)`) + Mobile.as:17 '
        + '(`solids` lists "ShieldBoss") + ShieldBoss.as:56-61 (removed only once its death cleared the tag)'),
    // ⛓ R4b (rules-totem-gate-as3 D3 finding (3)) — THE WAND, NOT A WEAPON. This row said the totem "takes
    // damage from either weapon. ⛔ NOT the wand", and the source says the opposite: the constructor sets
    // `onlyHitBy = "Wand"` (`BossTotem.as:262`) and `Enemy.hit` drops every other `t` (`Enemy.as:149`); the
    // only `t == "Wand"` caller is `WandShot.checkEntity` (`WandShot.as:116`, fired by `Player.wand()`).
    // Vanilla never showed it (the Wand lies in this arena and is taken before the fight); a randomized set
    // can arrive with the sword and no Wand. STRICTER: the crossing past the body now costs the Wand.
    // rules-no-wand-kills: the arm is the class's own `onlyHitBy` (`BOSS_TOTEM.kill.onlyHitBy`), read through `killArmsFor`.
    bosstotem: GATED(allOf(flag('hasTotemPartsAll'), TOTEM_KILL_ARM),
        'Enemies/BossTotem.as:262 (`onlyHitBy = "Wand"`) + Enemies/Enemy.as:149 + Projectiles/WandShot.as:116 '
        + '+ BossTotem.as:715-721 (hit() passes through only while `fullyActivated && activationRestTime <= 0`) '
        + '+ the five totempart pickups',
        'the totem must be ACTIVATED by the five parts before any hit registers, and then only a WAND shot '
        + 'damages it (`onlyHitBy = "Wand"`); the sword and the spear are dropped by `Enemy.hit`.'),
    finalboss: GATED(A_WEAPON,
        'Enemies/FinalBoss.as:231-236 (startDeath) + R6 §19.7 (the 109-tick death schedule)',
        'the Owl dies to shoves and its corpse becomes a Solid; a shove needs a weapon.'),
    finaldoor: SOLID_BODY(GATED({ seals: 16 },
        'Puzzlements/FinalDoor.as + End/4.oel:131',
        'the FinalDoor opens on all sixteen seals plus the {114,0} clear — the seal '
        + 'count is the item half and the only half a rules row can carry.'),
        'Scenery/FinalDoor.as:25-26 (`setHitbox(32, 32, 16, 16)`, `type = "Solid"`) + :85-86 (removed when '
        + 'its "open" animation ends)'),

    // --- ⛓⛓⛓ THE NPC THAT IS A DOOR ----------------------------------------
    //
    // `NPCs/Karlore.as:added()` — **`if (Player.hasFire) FP.world.remove(this)`**.
    // Sardol stands on tile (7,17) of L48, the ONE cell joining the arrival
    // from L47 to the rest of the room, and his own dialogue says what he is:
    // *"Coming so quickly to the north. But you are unprepared, fool. … Turn
    // and come back in due time."* He is the door to Dungeon 5 and his key is
    // FIRE.
    //
    // ⛔ THIS ONE ROW IS WHY 34 REGIONS WERE UNREACHABLE. The transcription
    // classifies every NPC as an unconditional `wall` — right for the twelve
    // that are scenery, wrong for the one that is a gate — and D5, D6, D7 and
    // D8 all hang off it. It was misdiagnosed twice before the source settled
    // it: first as a 4-connectivity resolution defect, then as a physics-model
    // one. Neither survived reading `added()`.
    //
    // ⛓ THE SWEEP THAT BOUNDS IT, so this is a census and not an anecdote:
    // every `.as` in the game was searched for a self-removal conditioned on a
    // `Player` flag. **Karlore is the only BLOCKING one.** `BobBoss` shares
    // the `hasFire` test but is an Enemy (type "Enemy", absent from
    // `Mobile.solids`); `BossKey` and `BossTotemPart` are pickups vanishing
    // once collected. No other solid in the game opens on an item this way.
    karlore: SOLID_BODY(GATED(flag('hasFire'),
        'NPCs/Karlore.as:26-33 (`added()` -> `if (Player.hasFire) FP.world.remove(this)`) '
        + '+ Dungeon5 entrance geometry, L48 tile (7,17)',
        'an NPC that is a DOOR: Sardol seals the north entrance until the player holds '
        + 'Fire, and removes himself entirely once they do. Bounded sweep: he is the only '
        + 'blocking entity in the game with an item-conditional self-removal.'),
        'NPCs/Karlore.as:23 (`setHitbox(16, 16, 8, 8)`; `extends NPC`, and NPCs/NPC.as:59 types it "Solid") + :29-31 '
        + '(`if (Player.hasFire) FP.world.remove(this)`)'),

    // --- the moonrock: a wall the SHIELD builds ------------------------------
    moonrock: WALL('Scenery/Moonrock.as:88-118 -> Game.moonrockSet -> Main.rockSet '
        + '(R7 §8.2 item 2, §8.8 item 5)',
        'CONSERVATIVE BY CHOICE. Once `rockSet` is written the dropped rock is a 48x48 '
        + 'Solid that is not otherwise there, and `rockSet` is written on the way to the '
        + 'shield — i.e. early. A rules row that assumed the OPEN state would be a row '
        + 'the second half of the run refutes, so the wall is the honest reading and the '
        + 'cost is at most a split on L0.'),

    // --- refusals that STAY refusals ----------------------------------------
    // The pixel-mask families. The physics model has their exact outlines
    // (`seedlingDemo/levelWorld.ENTITY_CLASSES` + `seedlingPixelMasks.js`,
    // byte-verified against the real game over 121 tapes), and the generator
    // resolves them THROUGH the model rather than approximating here — see
    // `pixelMaskTags`. Listed so the census can prove nothing was forgotten.
});

/**
 * ⛔ THE ONE ROW THAT OVERRULES A TRANSCRIBED RULING RATHER THAN FILLING A
 * REFUSAL — an ALLOWLIST, so a second one can never appear silently.
 *
 * `seedlingSemantics` classifies every NPC as an unconditional `wall`, which is
 * right for the twelve that are scenery. `karlore` is the thirteenth and the
 * source contradicts the table outright: `added()` removes him on `hasFire`.
 * Overruling a transcription is a stronger act than filling one of its
 * refusals, so it is enumerated here and the test asserts that every OTHER
 * overlay row replaces a `manual` one.
 */
export const OVERRULES_TRANSCRIPTION = Object.freeze({
    karlore: 'the transcription calls every NPC an unconditional wall; `Karlore.added()` '
        + 'removes this one on `Player.hasFire`, so the table is wrong about exactly one '
        + 'of the thirteen and right about the rest.',
});

/**
 * Tags whose outline is a per-pixel mask. The overlay does not rule on them:
 * the generator asks the physics model, which has the real bitmaps.
 */
export const PIXEL_MASK_TAGS = Object.freeze([
    'building', 'building1', 'building2', 'building3', 'building4',
    'building5', 'building6', 'building7', 'building8',
    'treelarge', 'opentree', 'snowhill', 'tentaclebeast',
]);

/**
 * The overlay's ruling for one placed entity, or null to keep the
 * transcription's. Signature matches `buildSeedlingRegionGrid`'s
 * `entityOverride` hook.
 */
/**
 * ⛓⛓ RULES rules-fire-breaks-rocks — AN ORDINARY ROCK'S BREAKERS, WITH THE FLAME'S SIDE. The transcription's
 * `breakablerock` row is the swing's (`anyOf(hasSword, hasSpear)`); the game also breaks the rock under `Player.fire()`
 * (`Player.as:1032` -> `genericHit` -> `BreakableRock.hit(hasGhostSword ? 1 : 0)`, `rockType` 0), but only from a stance
 * whose flame reaches that rock and nothing else (`seedlingRockBreakers.rockFireSides`, the caller's `ctx.rockFire`:
 * `L<level>:<rock id>` -> `{stances, fireDirs, swingDirs}`). A rock with a stance is occupied on
 * `anyOf(hasSword, hasSpear, hasFire)` and every entry direction with no stance behind it is gated back to the swing
 * (`enter`); a rock with none (L40, L41) keeps the transcription's row. No `ctx.rockFire`: the transcription's row.
 */
export const ROCK_FIRE_CONDITION = anyOf(flag('hasSword'), flag('hasSpear'), flag('hasFire'));
/**
 * ⛓⛓ tile-fire-breaks-rocks §4 — A ROCK'S OWN CLEARED EVENT, WHERE IT IS MINTED. ⚖ the maintainer 2026-11-12, via the liaison:
 * "Credit where created (Recommended)"; shape ruled by rules-6. A tagged rock is gone once its flag is cleared
 * (`BreakableRock.check`, `BreakableRock.as:47-54`), so holding its event the rock is no obstacle from any side. Where
 * the producer MINTS that event (`ctx.mintedEvents`, the names its own event layer makes: `obstacleEventNames`), every
 * swing-only `enter` gate also opens on it. A rock whose event is not minted (L16, L53, L100's)
 * is unchanged: crediting an event nothing grants would be a `Has` of no item.
 */
export function rockOwnEvent(entity, ctx) {
    const tag = Number(entity.attrs?.tag);
    if (!Number.isInteger(tag) || tag < 0 || !ctx?.mintedEvents) return null;
    const name = obstacleEventName({ level: ctx.level, tag, cls: entity.type, x: entity.x, y: entity.y });
    return ctx.mintedEvents.has(name) ? { event: name } : null;
}
function rockFireRuling(entity, base, ctx) {
    const row = ctx?.rockFire?.get(`L${ctx.level}:${entity.type}@${entity.x},${entity.y}`);
    if (!row || row.stances.length === 0) return null;
    const own = rockOwnEvent(entity, ctx);
    const swing = own ? anyOf(base.condition, own) : base.condition;
    return {
        ...base,
        // ⚠ The occupancy is NOT credited with the event: it is also the event's own location rule (the producer prices
        // the event at the obstacle's crossing cost), which would then name itself. Holding the event already implies
        // Sword | Spear | Fire (its rule), so only the swing-only sides need it.
        condition: ROCK_FIRE_CONDITION,
        ...(row.swingDirs.length ? { enter: Object.fromEntries(row.swingDirs.map((d) => [d, swing])) } : {}),
        ...(own ? { ownEvent: own.event } : {}),
        fireStances: row.stances.map(({ x, y }) => [x, y]),
        cite: 'Player.as:924,989,1032 -> genericHit -> BreakableRock.hit (BreakableRock.as:57-67)',
    };
}

export function overlayEntitySemantics(entity, base, ctx = null) {
    const tag = entity?.type;
    if (tag === undefined) return null;
    if (tag === 'breakablerock') return rockFireRuling(entity, base, ctx);
    if (LOCK_FAMILY.has(tag)) {
        const ruled = lockRuling(entity, ctx);
        return ruled ? { ...base, ...ruled } : null;
    }
    const row = PLAYTHROUGH_ENTITY_OVERLAY[tag];
    if (!row) return null;
    return { ...base, ...row };
}

/**
 * ⛔ THE TRAP ROOM — never-enter, and the ruling is §6.1's (it named TWO; L57 is lifted, below).
 *
 * L57 (TentacleBeast) and L69 (LightBoss) have NO EXIT until their boss dies
 * (`TentacleBeast.as:213`, `LightBossController.as:104` create the exit
 * teleporter on death), so a planner that wanders in unprepared soft-locks the
 * run. §8.1 measured the exclusion's cost as a PAIR against a positive control:
 * NONE — no item, no key, no goal target is lost in either the never-enter or
 * the never-touch arm.
 *
 * The rules artifact encodes this by refusing to emit the CONNECTIONS into
 * them: AP's fill can then never route a collectible through a room there are
 * no collectibles in.
 *
 * ⛓ RULES (B) — L82 (LavaBoss) WAS THE THIRD, AND IS NO LONGER (⚖ the user,
 * 2026-10-04: "Lift; gate both ways"). §8.1's flood ran on a graph whose exits
 * were auto-detected bidirectional, so Dungeon 7 could "climb back" up its
 * one-way pits (L83 -> L84 -> L85 -> L71). On the directed graph the exclusion
 * stranded all of D7 — 23 regions, the Dark Shield and the Dark Suit among
 * them — because L82 is D7's ONLY exit. It is not a dynamic exit like L57/L69:
 * its `teleporter@144,0 {to 96}` is static level data, and the boss BODY is the
 * door (R7 §2.4). The census of exits the AS3 builds at runtime finds exactly
 * three sites (Moonrock.as:134, TentacleBeast.as:213,
 * LightBossController.as:104), none in L71-L85. So L82 is wired, and the
 * arena is gated in BOTH directions by `LAVABOSS_ARENA` below.
 *
 * ⛓ RULES game-truth-gaps — L57 (TentacleBeast) IS LIFTED TOO (⚖ the user, 2026-10-06: "lift L57 like
 * L82"). The L49 pocket (L48 r4c3 back to r2c10 only through `bosslock@48,144`, which `BossLock.as`
 * tests from the SOUTH only) has a second way out in the game: L56's pit falls into L57, the beast's
 * death spawns the mouth teleporter (`TentacleBeast.as:213`, the manifest's `tentacle_beast_mouth`) to
 * L58, and L58's `teleporter@80,16 {to 46}` leaves. Its exit is a RUNTIME exit, so it is wired from the
 * runtime-exit census as data (`DEATH_EXIT_ARENAS` below), and the arena is gated both ways
 * (`TENTACLE_ARENA`). L69 is unchanged.
 */
// ⛓ R4b (rules-boss-locations) — L69 IS LIFTED TOO, like L57: the Lights kill is a LOCATION now (⚖ the user
// 2026-10-19, "All 7 bosses"), and a location in a never-entered room is a lost collectible. Its exit is the
// manifest's `light_boss_exit` (`LightBossController.as:104`), wired as `DEATH_EXIT_ARENAS` data and gated
// both ways by `LIGHTS_ARENA`. The list stays exported (empty) so a reader of the ruling still finds it.
export const NEVER_ENTER_LEVELS = Object.freeze([]);

export const NEVER_ENTER_CITE = Object.freeze({});

/**
 * ⛓ RULES game-truth-gaps — WHAT THE TENTACLE BEAST'S ARENA COSTS, charged on every connection INTO
 * or OUT OF L57 (the L82 precedent: "gate both ways", so the logic never sends a player in who cannot
 * get out).
 *
 * - The way out is the mouth, created when the beast dies (`TentacleBeast.as:93-103`): it dies once
 *   `maxTentacles` reaches 0, and each Tentacle that is CUT decrements it (`Tentacle.as:77-88`), eight
 *   in all (`maxTentacles = 8`).
 * - A Tentacle is an `Enemy` with `hitsMax = 1` that takes a hit only while it SITS (`canHit`,
 *   `Tentacle.as:66`); `Enemy.hit` counts any type but `"Fire"` (`hitByFire` false, `Enemy.as:149-151`).
 *   So it is cut by `Player.genericHit` (the sword slash, the spear thrust: `Player.as:1085`) and by a
 *   wand shot (`WandShot.checkEntity` -> `Enemy.hit(…, "Wand")`, `WandShot.as:116`). The Dark Suit's
 *   answer to a blow (`Player.as:1385-1387`) lands while the tentacle is HITTING, when it cannot be hit:
 *   not a way.
 * - The arena is water (the R2 landing gates charge Swim on its landings; not repeated here).
 */
export const TENTACLE_ARENA = Object.freeze({
    level: 57,
    // rules-no-wand-kills: the hand-ruled arms (sword, spear, wand shot) through `killArmsFor`.
    condition: anyOf(...killArmsFor(['hasSword', 'hasSpear', 'hasWand']).map((f) => flag(f))),
    cite: 'Enemies/TentacleBeast.as:29,93-103,213 + Enemies/Tentacle.as:52,66,77-88 + Enemies/Enemy.as:141-160 '
        + '+ Player.as:1085 + Projectiles/WandShot.as:116 + ⚖ the user 2026-10-06 (lift L57 like L82)',
    why: 'the arena is left only by the mouth the beast\'s death creates, and it dies when eight '
        + 'tentacles are cut — by the sword, the spear or a wand shot, while each sits.',
});

/**
 * ⛓ RULES game-truth-gaps — **ARENAS WHOSE EXIT IS CREATED ON DEATH**, one row per arena: the level,
 * its `named_rooms` manifest key (`levelSetValidator.NAMED_ROOMS`, the runtime-exit census as DATA:
 * the trigger element, the AS3 site, the vanilla destination) and what the arena costs. The playthrough
 * generator wires exactly these manifest warps (never the rest of the manifest: the Oracle's and the
 * Watcher's are not exits of an arena) and gates every connection into or out of the arena. L69's
 * `light_boss_exit` would be one more row, once it is lifted.
 */
/**
 * ⛓ R4b (rules-boss-locations) — WHAT THE LIGHTS ARENA COSTS, charged on every connection INTO or OUT OF
 * L69 (the L57 precedent). The way out is the teleporter `LightBossController.endState` creates when the
 * last flier dies (`LightBossController.as:102-108`; the manifest's `light_boss_exit`, to L36). A
 * `LightBoss` flier is an `Enemy` with `hitsMax = 3` and no `onlyHitBy` (`LightBoss.as:47`), so, as a
 * Tentacle, it takes the sword slash, the spear thrust (`Player.genericHit`, `Player.as:1085`) and a wand
 * shot (`WandShot.as:116`), and never Fire (`hitByFire` false, `Enemy.as:149-151`). The way in is L70's pit.
 */
export const LIGHTS_ARENA = Object.freeze({
    level: 69,
    // rules-no-wand-kills: the hand-ruled arms (sword, spear, wand shot) through `killArmsFor`.
    condition: anyOf(...killArmsFor(['hasSword', 'hasSpear', 'hasWand']).map((f) => flag(f))),
    cite: 'Enemies/LightBossController.as:79,102-108 + Enemies/LightBoss.as:47 + Enemies/Enemy.as:141-160 '
        + '+ Player.as:1085 + Projectiles/WandShot.as:116 + ⚖ the user 2026-10-19 ("All 7 bosses")',
    why: 'the arena is left only by the teleporter the last flier\'s death creates, and a flier dies to '
        + 'the sword, the spear or a wand shot.',
});

export const DEATH_EXIT_ARENAS = Object.freeze([
    Object.freeze({ level: TENTACLE_ARENA.level, namedRoom: 'tentacle_beast_mouth', ...TENTACLE_ARENA }),
    Object.freeze({ level: LIGHTS_ARENA.level, namedRoom: 'light_boss_exit', ...LIGHTS_ARENA }),
]);

/**
 * ⛓ RULES (B) — WHAT LEAVING THE LAVABOSS ARENA COSTS, charged on BOTH of its
 * doors so the logic never sends a player in who cannot get out.
 *
 * - The way out, `teleporter@144,0 {to 96}` at L82 (9,0), is reached only
 *   through the lava corridor (columns 9-10, rows 0-8; every cell is lava),
 *   which is the DARK SUIT.
 * - The boss body stands in it until the boss dies. A hit counts only inside
 *   a LavaBall stun window or once `hitByDarkStuff` latches
 *   (`LavaBoss.as:143-165`), and the latch itself is set only BY a counted
 *   hit. So the kill needs a REFLECTED LavaBall: `Player.genericHit` reflects
 *   one with any attack (`Player.as:1129` -> `LavaBall.hit`). Fire never
 *   counts unless `hitByFire`. That attack is `A_WEAPON`.
 * - The ctor sends every L82 arrival to (152,176) (`LavaBoss.as:53`), the
 *   arena floor, whichever door it came by — hence the same gate on the
 *   way IN from L96. L71's pit needs no charge: it leaves from L71's
 *   r14c12, which is already behind the Dark Suit, and the weapon is long held.
 */
export const LAVABOSS_ARENA = Object.freeze({
    level: 82,
    condition: allOf(flag('hasDarkSuit'), A_WEAPON),
    cite: 'Enemies/LavaBoss.as:53,143-165 + Projectiles/LavaBall.as:45-53 + Player.as:1129 '
        + '+ Dungeon7 L82 teleporter@144,0 behind the lava corridor + R7 kickoff §2.4 + ⚖ RULES (B) 2026-10-04',
    why: 'the arena is left only across lava (the Dark Suit) and past the LavaBoss, which dies only to '
        + 'reflected LavaBalls and a follow-up hit (a weapon); its ctor puts every arrival on the arena floor.',
});

/**
 * ⛓ L40's SUBREGION RULE, delivered by slice 3 (§12.9 item 1) and used here
 * rather than re-derived.
 *
 * The east half of L40 has exactly ONE door — `wandlock@512,480` at tile
 * (32,30) — and `wandlock@448,432 {tag 9}` opens nothing. Slice 3's measured
 * route reaches it by holding `button@480,384 {t 2}` with the iceturret's
 * CORPSE while the block makes the long journey, which costs a kill and thirty
 * four FIRE presses; links 1-3 cost a burnable tree, which is FIRE again.
 *
 * ⇒ the ITEM dependency is fire and a weapon; the rest is choreography, which
 * the policy makes free. The generic `lockRuling` would have said `open` (a
 * grouped lock), so this row is STRICTLY STRONGER than the general rule, which
 * is the shape a hand ruling is allowed to take.
 */
export const L40_EAST_RULE = Object.freeze({
    level: 40,
    door: 'wandlock@512,480',
    tile: [32, 30],
    condition: allOf(flag('hasFire'), A_WEAPON),
    cite: 'R7 kickoff §12.2-12.4 (probe-seedling-r7-l40-holder.mjs, 12 claims) '
        + '+ Dungeon4/2.oel',
    why: 'the second holder is a BLOCK (`pushableblockfire@480,480`, 34 fire presses to '
        + 'the t5 button) and the corpse takes t2 in two — so the half costs FIRE and a '
        + 'kill, and nothing else an item can buy.',
});

/**
 * ⛓ THE D7 APPROACH DOOR — the one exit whose dropped approach cost distorts the
 * sphere order, hand-ruled where the general charge is refused (R7 slice 5).
 *
 * `level_12/out_teleporter_32_848` is the teleporter to L83 and the only way
 * into Dungeon 7. It sits on a CAVE tile at (2,53); the only approach is from
 * the south through (2,54), which carries a `bosslock {keyType 4}` and a
 * `magicallock` stacked in one cell. The exit binds to the component that
 * reaches it — R7 slice 5's analyzer fix — but the binding does not carry the
 * charge, and the general charge is measured to seal the map, so this door
 * carries it by hand.
 *
 * THREE INDEPENDENT SOURCES AGREE ON THE SAME GATE, which is why this one is
 * hand-ruled and the other twenty are logged:
 *   - the map: the stacked locks at L12 (2,54), read by the analyzer itself as
 *     `key 4 AND (Wand OR Fire Wand)`;
 *   - `region1.oel:2969-2971` (R7 §2.4's "with the wand gates the D7 approach");
 *   - `worlds/seedling/Rules.py`, whose `Dark Shield` wants
 *     `Conch + Fire + Ghost Spear + Wand + Yellow Key` — the same gate from the
 *     far side.
 *
 * And the symptom it fixes is in the sphere log: without it AP takes the DARK
 * SHIELD in sphere 1.12, before Fire, the Conch, the Wand and the Ghost Spear.
 * Strictly stronger than the computed row, which is the only shape a hand
 * ruling may take.
 */
export const CHARGED_DOORS = Object.freeze([
    Object.freeze({
        level: 12,
        exitId: 'out_teleporter_32_848',
        condition: allOf(key(4), anyOf(flag('hasWand'), flag('hasFireWand'))),
        cite: 'Dungeon-side region1.oel:2969-2971 + the stacked bosslock{keyType 4} + magicallock '
            + 'at L12 (2,54) + worlds/seedling/Rules.py Dark Shield',
        why: 'the door to L83 stands on a cave tile whose only approach crosses the stacked '
            + 'key-4-and-wand lock, so using it costs what the lock costs.',
    }),
    // ⛓⛓⛓ THE ENDGAME DOOR — the same defect standing on the GOAL.
    //
    // `finaldoor@112,0 {tag 0}` is a 32x32 Solid at L113 (7,0)..(8,1)
    // (`Scenery/FinalDoor.as:23-27`), and the two teleporters to L115 sit ON
    // (7,0) and (8,0). So the door is not BETWEEN anything — it is UNDER the
    // exits, the binding dropped its cost, and AP took The Seed in sphere 5.3
    // holding TWELVE of the sixteen seals. The goal itself was ungated.
    //
    // ⛓ RULES location-crossing — ITS TWO ROWS ARE RETIRED, NOT DROPPED: the `finaldoor` overlay row is a
    // `solidBody` now (a "Solid" only its seals remove), so the generator's general rule — a door inside an
    // item-gated solid costs that solid (`chargeSealedDoor`) — charges both exits the same `Has(Seal, 16)`
    // from the cells the door covers. A hand row on top would charge it twice.
    // ⛓ RULES (B) — the LavaBoss arena's two doors (`LAVABOSS_ARENA`).
    Object.freeze({
        level: LAVABOSS_ARENA.level,
        exitId: 'out_teleporter_144_0',
        condition: LAVABOSS_ARENA.condition,
        cite: LAVABOSS_ARENA.cite,
        why: `the way OUT of the arena: ${LAVABOSS_ARENA.why}`,
    }),
    Object.freeze({
        level: 96,
        exitId: 'out_teleporter_32_64',
        condition: LAVABOSS_ARENA.condition,
        cite: LAVABOSS_ARENA.cite,
        why: `the way INTO the arena from L96, gated the same so it is never a trap: ${LAVABOSS_ARENA.why}`,
    }),
]);

/**
 * ⛓⛓ THE HAND EXIT TERMS (session tile-rules-automation-r-a2, ⚖ the maintainer 2026-11-03 "3: Both at once"; the designer's GO:
 * "a pure hand-terms function in seedlingPlaythroughOverlay.js, called by applyHandRulings … and the maze"). The exit
 * rules this overlay AUTHORS, as terms: every `CHARGED_DOORS` row, then every connection into or out of a
 * `DEATH_EXIT_ARENAS` level (the L82 precedent: gated both ways), in that order. Nothing here is composed from the
 * grid. The rules producer ANDs each term onto its exit (`applyHandRulings`), and the maze compile gates its worlds on
 * these terms ALONE (the input/output split: never on the producer's composed charges, which the maze must derive).
 * Pure. Refuses by name a door whose region or exit the atlas lacks, a term that does not resolve, and an arena with no
 * warp out.
 * @param {object} atlas the atlas (its regions' exits and `vanilla_layout.connections`)
 * @param {{resolveCondition: (c: object) => object|null, regionIdFor: (level: number) => string, namedRooms?: object}} deps
 * @returns {Array<{region_id: string, exit_id: string, rule: object, source: 'charged-door'|'death-exit-arena',
 *   why: string, cite: string, level?: number, arenaLevel?: number, to?: string[]}>}
 */
export function handExitTerms(atlas, { resolveCondition, regionIdFor }) {
    const out = [];
    const exitOf = (regionId, exitId) => (atlas.regions ?? []).find((r) => r.region_id === regionId)?.exits?.find((e) => e.exit_id === exitId);
    for (const door of CHARGED_DOORS) {
        const regionId = regionIdFor(door.level);
        if (!exitOf(regionId, door.exitId)) {
            throw new Error(`charged door ${door.level}/${door.exitId} is not in the atlas — `
                + 'a hand ruling whose target vanished is a silent hole, not a no-op');
        }
        const rule = resolveCondition(door.condition);
        if (!rule) throw new Error(`charged door ${door.level}/${door.exitId} does not resolve to a rule`);
        out.push({ region_id: regionId, exit_id: door.exitId, rule, source: 'charged-door', why: door.why, cite: door.cite, level: door.level });
    }
    for (const arena of DEATH_EXIT_ARENAS) {
        const arenaRegion = regionIdFor(arena.level);
        const rule = resolveCondition(arena.condition);
        if (!rule) throw new Error(`death-exit arena L${arena.level} does not resolve to a rule`);
        const conns = (atlas.vanilla_layout?.connections ?? []).filter((c) => c.from[0] === arenaRegion || c.to[0] === arenaRegion);
        if (!conns.some((c) => c.from[0] === arenaRegion && c.to[1].startsWith(`in_${arena.namedRoom}_`))) {
            throw new Error(`death-exit arena L${arena.level}: the atlas wires no ${arena.namedRoom} warp out of it`);
        }
        for (const c of conns) {
            if (!exitOf(c.from[0], c.from[1])) throw new Error(`death-exit arena L${arena.level}: ${c.from.join('/')} is not in the atlas`);
            out.push({
                region_id: c.from[0], exit_id: c.from[1], rule, source: 'death-exit-arena', why: arena.why, cite: arena.cite,
                arenaLevel: arena.level, to: c.to,
            });
        }
    }
    return out;
}

/**
 * ⚠ THE COMPLETION CONDITION, STATED — and the branch that is NOT the goal.
 *
 * The goal is the BLOODLESS Seed: `seed@(4,4)` in L115, whose own text is *"You
 * have taken a step towards morality"*. Reaching it is the FinalDoor's
 * condition, which is TWO terms:
 *
 *   1. `SealController.hasAllSealParts()` — all sixteen seals. Carried on L113's
 *      two exits to L115, which stand inside the FinalDoor: the `finaldoor` row is
 *      a `solidBody`, so the generator charges them its seals (they were hand rows
 *      in `CHARGED_DOORS` until RULES location-crossing).
 *   2. `talkedToWatcher = !Game.checkPersistence(0, 114)` — the Watcher's speech
 *      in L114 must have been heard. ⛓ RULES watcher-event: CARRIED as a
 *      game_state event (`CROSS_ROOM_PREREQUISITES` below). It was once named
 *      "implied" (L114 is free from L113), but the game keeps the door shut
 *      without the talk ("Face the Watcher and return", game-witnessed by
 *      `r6-final-door-control`), and no route visited the Watcher before the
 *      door — implied is not the same as done.
 *
 * ⛔ THE BLOODY BRANCH IS A NAMED NON-GOAL. `NPCs/Watcher.as:97-103` adds a
 * SECOND Seed — *"covered in the blood of the Watcher"* — when the Watcher is
 * killed. It is a real second ending and rules v1 does not model it: it would
 * be an alternate completion reachable without any seals at all, which would
 * make every seal optional and collapse the collect-everything goal this rung
 * exists to produce. Excluded deliberately, not overlooked (R7 §13.2d class H
 * first raised it).
 */
export const COMPLETION = Object.freeze({
    goal: 'the bloodless Seed, L115 seed@(4,4)',
    witness: 'the credits — menu_state 2',
    carried: ['all sixteen seals, on L113\'s two exits to L115 (inside the FinalDoor, a `solidBody`)',
        'the Watcher\'s speech in L114, via CROSS_ROOM_PREREQUISITES (the event flag:L114:0)'],
    implied: [],
    excludedBranch: 'the BLOODY seed (NPCs/Watcher.as:97-103) — a second ending reachable with no '
        + 'seals, which would make every seal optional. A named non-goal.',
    cite: 'Scenery/FinalDoor.as:52-64 + NPCs/Watcher.as:97-103 + End/4.oel:131',
});

/**
 * ⛓⛓ RULES watcher-event — **A FLAG ONE ROOM READS FROM ANOTHER, AND THE ENTITY THAT WRITES IT.** A gated solid
 * whose opening reads a persistence flag of ANOTHER room carries that flag as a `game_state` event: the solid's
 * own event and every crossing standing on its footprint need it, and the event sits where the WRITER stands
 * (`seedlingObstacleEvents.deriveTalkEvents` holds the schema).
 *
 * Two rows today, read at source (the second, the L58 Yeti, is commented at its row):
 *   - `Scenery/FinalDoor.as:50`: `talkedToWatcher = !Game.checkPersistence(0,
 *     LevelSet.active().namedLevel("watcher_text"))`. The tag 0 is the class's constant; the ROOM is the level
 *     set's `watcher_text` named room (vanilla 114), so it is read off the set's manifest, never typed here.
 *   - `NPCs/Watcher.as:126-135`: `doneTalking()` clears the Watcher's own tag in its own room. `NPC.talk()` runs
 *     only for a non-empty text (`NPCs/NPC.as:188`), so of the game's eleven Watchers only the speaking one can
 *     write it. Its `keyNeeded = !checkPersistence(tag)` is false before the talk, so the dialogue opens on
 *     entering the 24 px circle; it needs nothing held. Game-witnessed: `watcher-l114-talk` (the talk writes
 *     {114,0}), `r6-final-door` (16 seals + {114,0} open the door), `r6-final-door-control` (no talk: shut).
 */
export const CROSS_ROOM_PREREQUISITES = Object.freeze([
    Object.freeze({
        gated: 'finaldoor',
        flag: Object.freeze({ namedRoom: 'watcher_text', tag: 0 }),
        writer: 'watcher',
        verb: 'talk',
        cite: 'Scenery/FinalDoor.as:50 + NPCs/Watcher.as:126-135 + NPCs/NPC.as:188',
        why: 'the FinalDoor opens on all sixteen seals AND the Watcher\'s talk; without the talk the ceremony says '
            + '"Face the Watcher and return" and the door stays shut.',
    }),
    // ⛓ RULES yeti-event — the same rule, generalised in two ways (no room is special-cased): the flag's room is
    // the WRITER's own room with a tag constant to its class (`flag.room: 'writer'`), and the gated entity reads it
    // through its OWN tag (`gatedReads: 'ownTag'`).
    //   - `NPCs/Yeti.as:41-49`: `doneTalking()` clears its own tag AND `setPersistence(1, false)` — no level
    //     argument, so `Main.level` (`Game.as:1902-1904`): "the portal in DeadBoss.oel must have tag 1". The vanilla
    //     map has one speaking Yeti, L58 @56,56 (tag 0), and L58's `teleporter@80,16 {to 46}` carries tag 1.
    //   - `Teleporter.as:86`: `deactivated = tag >= 0 && (!checkPersistence(tag) == invert)`, re-read every update,
    //     so with `invert` 0 the portal is shut on a fresh room and opens on the frame the talk ends.
    //   - ⚠ KEY-PRESS, NOT AUTO-TALK: the Yeti keeps `NPC.keyNeeded = true` (`NPCs/NPC.as:41`), so its dialogue opens
    //     on the talk key released inside the 24 px circle (`NPC.as:190-191,225`), unlike the Watcher's
    //     `keyNeeded = !checkPersistence(tag)`. Either way nothing is HELD, so the event's item is null; the press
    //     is the walker's to model (fidelity's `yetiTalk`), not the logic's.
    Object.freeze({
        gated: 'teleporter',
        gatedReads: 'ownTag',
        flag: Object.freeze({ room: 'writer', tag: 1 }),
        writer: 'yeti',
        verb: 'talk',
        cite: 'NPCs/Yeti.as:41-49 + Teleporter.as:86 + Game.as:1902-1904 + NPCs/NPC.as:41,188,225',
        why: 'the L58 portal to L46 is shut until the Yeti\'s dialogue ends; its doneTalking clears tag 1 of its own '
            + 'room, the tag the portal reads.',
    }),
]);

/**
 * ⛔⛔ LOCATION GUARDS — the gate that is not a door (R7 slice 5).
 *
 * Terrain analysis can only ever produce CROSSING rules, so an item guarded by
 * something standing in the same room with it is unguarded in the compiled
 * graph. Slice 4 met the symptom and named it from the other side: §13.6 found
 * that the overlay's `bosstotem` row "never reached a compiled rules row, so the
 * L43 Wand is not gated on the five totem parts". The reason is geometric — the
 * BossTotem is at L43 tile (9,10) and the Wand at (9,14), both inside the same
 * 98-cell arena `r8c7`, with the stairs from L40 in it too. There is no crossing
 * for the rule to live on. It has to be the LOCATION's own rule.
 *
 * ⛓ THE SPHERE LOG IS WHAT MADE THE SECOND ONE VISIBLE. AP's first order took
 * `Level 012 - Witch` in sphere 1.2 and the Wand in 1.12 — the Dark Sword ten
 * steps before the item the Witch demands for it.
 *
 * Every row is a source read, and every row makes the logic STRICTER, which is
 * the direction a guard may only move with a citation behind it.
 */
export const LOCATION_GUARDS = Object.freeze({
    // ⛔ R4b — NOT `hasWand`, though the totem's kill is (below): this row is the WAND's own location, and a
    // Wand behind the Wand is a self-lock (vanilla placement unbeatable). Its condition is UNCHANGED; the
    // weapon half is upstream parity (`Rules.py:625-627` Wand = Fire ∧ Shards), not a source fact about the
    // kill, since the Wand is taken BEFORE the fight (vanilla `Wand.as:78` waits for the parts only).
    'wand@L43': Object.freeze({
        condition: allOf({ flag: 'hasTotemPartsAll' }, A_WEAPON),
        cite: 'Pickups/Wand.as:78 (inert until `Player.hasAllTotemParts()`) '
            + '+ Dungeon4/Boss.oel:238 — the Wand and the totem share one arena',
        why: 'the vanilla Wand cannot be taken until all five parts are held, and it lies in the '
            + 'totem\'s arena, so this is a location guard and not a crossing. The weapon half is kept '
            + 'as it stood (stricter than the source; R4b changes no existing guard\'s condition here).',
    }),
    'darksword@L12': Object.freeze({
        condition: flag('hasWand'),
        cite: 'NPCs/Witch.as:47-52 — `doneTalking()` spawns the DarkSword only under '
            + '`Main.hasWand && !Main.hasDarkSword`',
        why: 'the Witch trades the Dark Sword FOR the Wand. The trade is a dialogue in a room '
            + 'nothing gates, so no crossing can ever carry it.',
    }),
    'fire@L32': Object.freeze({
        condition: A_WEAPON,
        cite: 'Enemies/BobBoss.as:185-199 — the THIRD BobBoss\'s death is what adds the Fire; '
            + 'the fight is started by `FallRockLarge.as:115-117`',
        why: 'Fire is a boss DROP in an arena you walk into freely, so the fight is the gate and '
            + 'the location is the only place to hang it.',
    }),
    // ⛓⛓ R4b (rules-boss-locations) — THE SEVEN BOSS KILLS. Each fight stands in its arena with no crossing
    // to hang a rule on, so the kill condition is the location's own guard; the arena's ACCESS is the region
    // graph's. Each condition is the overlay's own body ruling where one exists, read against the AS3:
    'owl@L112': Object.freeze({
        condition: A_WEAPON,
        cite: 'Enemies/FinalBoss.as:61 (`onlyHitBy = "Lava"`) + :116-123 (a lava tile hits it) + Enemy.as:173-178 '
            + '(a filtered hit still knocks back) — the overlay\'s `finalboss` row',
        why: 'the Owl only takes damage from lava, and the player drives it there by the knockback of any '
            + 'strike; a strike needs a weapon.',
    }),
    'shieldspire@L19': Object.freeze({
        condition: flag('hasSword'),
        cite: 'Enemies/ShieldBoss.as:130-150 (hit) + Player.as:1099 — the overlay\'s `shieldboss` row',
        why: 'the ShieldBoss dies to strikes while its shield is moved; the overlay rules the sword the only '
            + 'reachable arm in D2.',
    }),
    'times@L32': Object.freeze({
        condition: A_WEAPON,
        cite: 'Enemies/BobBoss.as:167-179 (hit, no `onlyHitBy`) + :181-199 (the third death) — as `fire@L32`',
        why: 'the third BobBoss\'s death IS the kill; the Fire drop (`fire@L32`) is priced the same.',
    }),
    'tentacledbeast@L57': Object.freeze({
        condition: TENTACLE_ARENA.condition,
        cite: 'Enemies/TentacleBeast.as:93-104 (`maxTentacles <= 0` → dead) + Enemies/Tentacle.as:52,66 '
            + '(hitsMax 1, `canHit` while sitting; no `onlyHitBy`)',
        why: 'the beast dies when its eight tentacles are cut — the sword, the spear or a wand shot (`TENTACLE_ARENA`).',
    }),
    'totem@L43': Object.freeze({
        condition: allOf({ flag: 'hasTotemPartsAll' }, TOTEM_KILL_ARM),
        cite: 'Enemies/BossTotem.as:262 (`onlyHitBy = "Wand"`) + Enemy.as:149 + r4-boss-report ccdf189 '
            + '(the fight waits for `Player.hasAllTotemParts()`); upstream Rules.py:660-667',
        why: 'the fight starts only with all five parts, and only a Wand shot damages the totem.',
    }),
    'lights@L69': Object.freeze({
        condition: LIGHTS_ARENA.condition,
        cite: 'Enemies/LightBoss.as:47 (hitsMax 3; no `onlyHitBy`) + LightBossController.as:102-108 (endState)',
        why: 'every LightBoss flier dies to the sword, the spear or a wand shot (`LIGHTS_ARENA`); the '
            + 'controller clears its tag when the last goes.',
    }),
    'kingoffire@L82': Object.freeze({
        condition: A_WEAPON,
        cite: 'Enemies/LavaBoss.as:143-160 (hit needs a LavaBall first) + Projectiles/LavaBall.as:45-53,75 + '
            + 'Player.as:1129-1132 (a strike reflects the ball)',
        why: 'the King of Fire is hurt only after its own LavaBall is struck back into it; a strike needs a weapon.',
    }),
});

/** The guard on one ledger row, or null. */
export function locationGuard(ledgerId) {
    return LOCATION_GUARDS[ledgerId] ?? null;
}

/**
 * ⛓ THE HAND LOCATION TERMS (session tile-rules-automation-r-a2; rules-4's review: "make it PURE like handExitTerms"):
 * the location rules this overlay AUTHORS, by the location NAME the atlas gives each guarded ledger row — the
 * `LOCATION_GUARDS` term alone, resolved, never a rule the producer composed onto the location (`chargeSealedLocation`).
 * The same term deriveAtlas's guard step writes (`locationGuard` + `resolveCondition`); the maze compile gates its worlds on
 * these and no other location rule. Pure. Refuses a guard no ledger row names and a guard that does not resolve.
 * @param {Array<{id: string}>} ledger the location ledger rows (R7_GOAL_LEDGER)
 * @param {{resolveCondition: (c: object) => object|null, nameOf: (row: object) => string}} deps
 * @returns {Map<string, {rule: object, ledgerId: string, why: string, cite: string}>}
 */
export function handLocationTerms(ledger, { resolveCondition, nameOf }) {
    const out = new Map();
    for (const row of ledger) {
        const guard = locationGuard(row.id);
        if (!guard) continue;
        const rule = resolveCondition(guard.condition);
        if (!rule) throw new Error(`location guard for ${row.id} does not resolve to a rule`);
        out.set(nameOf(row), { rule, ledgerId: row.id, why: guard.why, cite: guard.cite });
    }
    const named = new Set(ledger.map((r) => r.id));
    const stray = Object.keys(LOCATION_GUARDS).filter((id) => !named.has(id));
    if (stray.length) throw new Error(`location guards no ledger row names: ${stray.join(', ')}`);
    return out;
}

/**
 * ⛔⛔⛔ THE IGNEOUS TILE IS FREE, AND SLICE 4's HAND RULING ON IT PUT THE DARK
 * SUIT BEHIND ITSELF (R7 slice 5 — the refutation log's first real customer).
 *
 * §13.5 ruled the Igneous-to-Lava tile (type 31) DARK SUIT, reasoning that "the
 * honest STATIC reading is the worst case — the tile has already converted".
 * Three source facts say otherwise, and one topological fact says it cannot be
 * right whatever the source says:
 *
 *   1. **It starts walkable and takes work to convert.** `Tile.as:390-424`:
 *      the countdown only runs while the player's centre is within
 *      `sqrt(w²+h²)/2` ≈ 11.3 px, it needs `igneousCounterMax` = 8 render
 *      frames to set `igneousBreakApart`, and then one whole `sprIgneousLava`
 *      animation (8 frames apiece) before `t = 17`. Walking across costs
 *      nothing.
 *   2. **The conversion never survives the room.** `t` is an instance field on
 *      a `Tile` ENTITY, and `loadlevel` rebuilds every Tile from the .oel at
 *      every level entry (`Game.as:1966-2010`, and the build is in `begin()` —
 *      trap 112). Nothing writes it to `levelPersistence`. So a return visit
 *      finds igneous, not lava.
 *   3. **The walk order is choreography**, which the ruled puzzle policy makes
 *      FREE in logic; it is the tape generator's burden.
 *
 * ⛓ AND THE TOPOLOGY IS THE WITNESS. The four igneous tiles of L77 are the
 * "dry corridor" R4 §8.4 measured; with them ruled DARK SUIT, the only route to
 * L79 crosses lava, the Dark Suit is the only item beyond L76, and AP's own
 * fill refuses seven locations. A rule that makes an item a prerequisite for
 * itself is refuted by that alone — the standing instruction is that our logic
 * is wrong before the game is unbeatable.
 */
export const IGNEOUS_IS_FREE = Object.freeze({
    tileType: 31,
    semantics: Object.freeze({ kind: 'open', label: 'igneous' }),
    cite: 'Scenery/Tile.as:83-85,390-424 + Game.as:1966-2010 (loadlevel rebuilds every Tile)',
    why: 'the tile is walkable until eight frames of standing next to it plus a whole '
        + 'animation convert it, and the conversion is per-Tile state a level entry rebuilds — '
        + 'so no reachability question ever meets the converted tile.',
});

/** Tile-type rulings this overlay makes on top of the transcription. */
export const PLAYTHROUGH_TILE_OVERLAY = Object.freeze({
    [IGNEOUS_IS_FREE.tileType]: IGNEOUS_IS_FREE,
});

/** `tileOverride` for `buildSeedlingRegionGrid`: our ruling, or null to keep the table's. */
export function overlayTileSemantics(tileType) {
    return PLAYTHROUGH_TILE_OVERLAY[tileType]?.semantics ?? null;
}

/**
 * ⛓⛓⛓ THE LAVATRAP IS A TRANSPORT, NOT A HAZARD — and it is the last structural
 * door in the map (R7 slice 5).
 *
 * `Enemies/LavaTrap.as` reads as a monster and behaves as a one-way lift:
 *
 *   :22   `chompRange = 32` — it launches when the player's centre is within
 *         32 px and nothing typed "Solid" stands on the line between them
 *         (`:82-90`).
 *   :56-60 while reeled in, `attached.x/y` are driven along the tongue and
 *         **`attached.onGround = false`** — and `Player.state`'s pit branch is
 *         `if (onGround)` (`Player.as:718`), so the ride crosses a pit that
 *         would otherwise kill.
 *   :61-72 at the end of the tongue: **`if (Player.hasDarkSuit)` you are
 *         released standing on the trap's own tile; otherwise `die()`.**
 *
 * ⇒ every LavaTrap is a **one-way edge onto its own tile from every tile within
 * 32 px, gated on the DARK SUIT**. L108 is built out of exactly that: a column
 * of platforms with a pit between each pair and a trap on every second one, and
 * the three hops (8,3)->(8,5), (8,6)->(8,8), (8,9)->(8,11) are each 32 px to the
 * pixel. Without this row the Fire Wand is unreachable and no tile-granular
 * flood can ever say why, because the crossing is not terrain.
 *
 * ⚠ THE BOUND, NAMED and NOT patched: the same disc is LETHAL without the suit,
 * so every tile within 32 px of a trap should also be gated on the Dark Suit.
 * Rules v1 does not gate the disc — R4 §8.4 already found the L77/L78 corridors
 * "covered end to end" by these discs, and turning that into a rule is a
 * strictness change big enough to seal a dungeon, which is the one direction a
 * rules row must not move without a driven segment behind it. Logged here and
 * in the artifact as a PERMISSIVENESS finding, the same treatment §13.6 gave
 * `Health` and `Shards`.
 */
export const LAVATRAP_PULL = Object.freeze({
    tag: 'lavatrap',
    chompRange: 32,
    condition: flag('hasDarkSuit'),
    cite: 'Enemies/LavaTrap.as:22,56-72,82-90 + Player.as:718 (the pit branch is `if (onGround)`)',
    why: 'the tongue reels the player onto the trap\'s own tile with onGround false, so it '
        + 'crosses a pit; the Dark Suit is what makes the arrival survivable rather than a death.',
});

/**
 * Every LavaTrap pull in one level: the trap's tile, and the tiles it can grab
 * the player from. Distances are CENTRE TO CENTRE in pixels, the game's own
 * measure (`LavaTrap.as:29` centres the entity in its tile, `:81` uses
 * `FP.distance` on the two centres, and `:83` compares with `<=`).
 *
 * ⛓⛓ rules-lavatrap-pull-line — THE LINE TEST (⚖ the maintainer 2026-11-20 "Fix pull disc, then K"). The tongue launches
 * only on a clear line (`:86-88` `!FP.world.collideLine("Solid", x, y, player.x, player.y)`), so a tile is in the disc
 * only where the centre-to-centre segment to the trap crosses no tile `solid(x, y)` names (`pullLineClear`, sampled per
 * px; the two end tiles never count). `solid` is REQUIRED, the caller's stand-in for `"Solid"`: the rules producer passes
 * its analyzer grid's `wall` cells (`playthroughLavaTrapPulls`), and rule T and the maze read THAT disc, never re-cut
 * it. A pit, lava or water tile is `"Tile"`, not `"Solid"` (`Scenery/Tile.as:24-27`), so it never cuts: the tongue
 * crosses it, which is L108's whole ferry. `solid: null` is the UNCUT disc, by name (a measurement of the cut itself);
 * an omitted `solid` is refused, so no caller silently reads a disc the game does not pull from.
 * An ARMED trap whose line is blocked still launches later, from the first tile with a clear line (`:81-90`: `d <=
 * chompRange && !wait` re-tests the line every frame): a cut tile is "not pulled THERE", not "not pulled at all", which
 * the tile walk models as it is (a step onto a kept tile is reeled).
 *
 * ⛓ `yields` (session tile-primitives-sphere-order-10, ⚖ 2026-10-30 "First
 * range entered"): the one-tile steps into this trap's disc from outside it
 * that it does NOT take, because the walk enters another trap's disc first.
 * A tile step is a walk from centre to centre; each trap arms as soon as the
 * player is inside its range (`:81-82`), and its tongue reaches 32 px a few
 * ticks later, so the disc entered FIRST wins the race — L78's step
 * (8,4) -> (8,5) enters (9,6)'s at y 75.1 and (6,5)'s at y 79.9, and the game
 * reels the player onto (9,6) (`probe-seedling-l78-pull-order.mjs`). A step whose
 * discs are entered at the same point is yielded by none of them: the maze
 * refuses it by name.
 */
export function lavaTrapPulls(level, tileSize = 16, options = {}) {
    if (!('solid' in options) || (options.solid !== null && typeof options.solid !== 'function')) {
        throw new Error('lavaTrapPulls: pass `solid` ((x, y) => the tile stands for "Solid"), or `solid: null` for the uncut disc '
            + '(LavaTrap.as:86-88 launches only on a clear collideLine("Solid"))');
    }
    const { solid } = options;
    const out = [];
    for (const e of level?.entities ?? []) {
        if (e.type !== LAVATRAP_PULL.tag) continue;
        const tx = Math.floor(e.x / tileSize);
        const ty = Math.floor(e.y / tileSize);
        const cx = tx * tileSize + tileSize / 2;
        const cy = ty * tileSize + tileSize / 2;
        const from = [];
        const always = [];
        const partial = [];
        const range = [];
        // ⛓⛓ THE PIXEL DISC (slice tile-pixel-pull-disc, ⚖ the maintainer 2026-11-21 "Hybrid + direction check"): per tile, over
        // the player ORIGINS that stand in it (`pullStandBox`), is it pulled everywhere, somewhere, or nowhere
        // (`pullClass`)? `from` = somewhere (always + partial). `range` = the tiles with SOME standable origin within
        // range, line or no line (where an armed trap stays armed, `LavaTrap.as:99-102`; the maze's disarm).
        const reach = Math.ceil((LAVATRAP_PULL.chompRange + 1) / tileSize + 0.5);
        for (let y = ty - reach; y <= ty + reach; y += 1) {
            for (let x = tx - reach; x <= tx + reach; x += 1) {
                if (x < 0 || y < 0 || x >= level.width || y >= level.height) continue;
                if (x === tx && y === ty) continue;
                if (pullInRange([x, y], [cx, cy], tileSize, solid)) range.push([x, y]);
                const cls = pullClass([x, y], [tx, ty], [cx, cy], tileSize, solid);
                if (cls === 'never') continue;
                from.push([x, y]);
                (cls === 'always' ? always : partial).push([x, y]);
            }
        }
        // Every step into a PARTIAL tile across an edge the player can cross UNPULLED (`pullCrossing`): the maze's PASS (the
        // move stands there ARMED, a WAIT reels). `width` = the unpulled px of the crossing, `of` = its length.
        const passes = [];
        for (const t of partial) {
            if (solid?.(t[0], t[1])) continue;
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                const n = [t[0] + dx, t[1] + dy];
                if (n[0] < 0 || n[1] < 0 || n[0] >= level.width || n[1] >= level.height || solid?.(n[0], n[1])) continue;
                const c = pullCrossing(n, t, [tx, ty], [cx, cy], tileSize, solid);
                if (c.width > 0) passes.push({ from: n, to: [...t], width: c.width, of: c.of });
            }
        }
        out.push({ tile: [tx, ty], from, always, partial, range, yields: [], passes });
    }
    out.sort((a, b) => (a.tile[1] - b.tile[1]) || (a.tile[0] - b.tile[0]));
    lavaTrapStepYields(out, level, tileSize);
    return out;
}

/**
 * Is the line from the trap on tile `b` to the player on tile `a` clear of every tile `solid(x, y)` names? THE one line
 * test the pull disc, rule T and the maze share (`LavaTrap.as:88`: `!FP.world.collideLine("Solid", x, y, player.x,
 * player.y)`), transcribed from the game's own ray (`net/flashpunk/World.as:411` `collideLine(type, fromX:int, fromY:int,
 * toX:int, toY:int, precision = 1)`):
 *   - it runs FROM THE TRAP (its centre, `LavaTrap.as:30`) TO THE PLAYER's origin, both truncated to int (the parameters
 *     are `int`): `aPx`, or `a`'s centre for the centre-to-centre reading;
 *   - one px per step on the major axis, the minor axis advanced by `delta / majorDelta` as a `Number` (so it accumulates
 *     rounding exactly as the game's does — L77's ray from (104,200) to (77,191) reads y = 191.999… at x = 80, inside a
 *     wall, where an exact segment reads 192.0, outside it), the end point itself never tested (`while (x < toX)`);
 *   - each step a `collidePoint` against half-open 16x16 tile hitboxes, i.e. the tile `floor(x / tileSize)`;
 *   - a ray shorter than one px tests the single point (fromX, toY).
 * The two end tiles never count (the trap's own and the player's: neither is ever "Solid" where the game has a player, and
 * a wall tile's own membership is the consumers' to filter, `trapTongueCells`).
 */
export function pullLineClear(a, b, tileSize, solid, aPx = null) {
    const [tx, ty] = (aPx ?? tileCentre(a, tileSize)).map(Math.trunc);
    const [fx, fy] = tileCentre(b, tileSize).map(Math.trunc);
    const hit = (x, y) => {
        const u = Math.floor(x / tileSize);
        const v = Math.floor(y / tileSize);
        if ((u === a[0] && v === a[1]) || (u === b[0] && v === b[1])) return false;
        return !!solid(u, v);
    };
    if (Math.hypot(tx - fx, ty - fy) < 1) return !hit(fx, ty);
    const xDelta = Math.abs(tx - fx);
    const yDelta = Math.abs(ty - fy);
    let xSign = tx > fx ? 1 : -1;
    let ySign = ty > fy ? 1 : -1;
    let x = fx;
    let y = fy;
    if (xDelta > yDelta) {
        ySign *= yDelta / xDelta;
        while (xSign > 0 ? x < tx : x > tx) {
            if (hit(x, y)) return false;
            x += xSign;
            y += ySign;
        }
    } else {
        xSign *= xDelta / yDelta;
        while (ySign > 0 ? y < ty : y > ty) {
            if (hit(x, y)) return false;
            x += xSign;
            y += ySign;
        }
    }
    return true;
}

/**
 * The player ORIGINS that stand in tile `[x, y]`: the tile's square, less the hitbox's reach into a `solid`
 * neighbour (`Player.as:295,432` setHitbox(w, h, originX, originY): the box spans [x - originX, x - originX + w) x
 * [y - originY, y - originY + h)). `[x0, y0, x1, y1]`, half-open.
 */
export function pullStandBox([x, y], tileSize, solid) {
    const wall = (u, v) => !!solid && solid(u, v);
    return [
        x * tileSize + (wall(x - 1, y) ? PROFILE.hitboxOriginX : 0),
        y * tileSize + (wall(x, y - 1) ? PROFILE.hitboxOriginY : 0),
        (x + 1) * tileSize - (wall(x + 1, y) ? PROFILE.hitboxWidth - PROFILE.hitboxOriginX : 0),
        (y + 1) * tileSize - (wall(x, y + 1) ? PROFILE.hitboxHeight - PROFILE.hitboxOriginY : 0),
    ];
}

/**
 * Is tile `t` pulled by the trap on tile `trap` (centre `c`) wherever the player stands in it ('always'), only
 * from part of it ('partial'), or nowhere ('never')? Per integer pixel cell of `pullStandBox`: `FP.distance` on the REAL
 * origin, int-coerced, `<= chompRange` (`LavaTrap.as:81-82`: hypot < chompRange + 1), and `collideLine("Solid")` from the
 * trap to the int origin (`:88`, `World.as:411` takes ints) by `pullLineClear`.
 */
export function pullClass(t, trap, c, tileSize, solid) {
    const R = LAVATRAP_PULL.chompRange + 1;
    const [x0, y0, x1, y1] = pullStandBox(t, tileSize, solid);
    let some = false;
    let all = true;
    for (let j = Math.floor(y0); j < y1; j += 1) {
        for (let i = Math.floor(x0); i < x1; i += 1) {
            const u0 = Math.max(i, x0); const u1 = Math.min(i + 1, x1);
            const v0 = Math.max(j, y0); const v1 = Math.min(j + 1, y1);
            const nx = Math.max(u0, Math.min(c[0], u1)) - c[0];
            const ny = Math.max(v0, Math.min(c[1], v1)) - c[1];
            const fx = Math.max(Math.abs(u0 - c[0]), Math.abs(u1 - c[0]));
            const fy = Math.max(Math.abs(v0 - c[1]), Math.abs(v1 - c[1]));
            const clear = !solid || pullLineClear(t, trap, tileSize, solid, [i, j]);
            if (clear && Math.hypot(nx, ny) < R) some = true;
            if (!clear || Math.hypot(fx, fy) >= R) all = false;
        }
    }
    return all ? 'always' : some ? 'partial' : 'never';
}

/**
 * The crossing from tile `n` into its neighbour `t` (a pull tile of the trap on `trap`, centre `c`): the origins
 * on the shared edge both stand boxes allow, and how many px of it are UNPULLED (out of range, or a blocked line — the
 * trap is armed there but does not launch, `LavaTrap.as:88-97`). Integer px cells, as `pullClass`.
 */
export function pullCrossing(n, t, trap, c, tileSize, solid) {
    const R = LAVATRAP_PULL.chompRange + 1;
    const a = pullStandBox(t, tileSize, solid);
    const b = pullStandBox(n, tileSize, solid);
    const vertical = n[0] !== t[0];
    const edge = vertical ? Math.max(n[0], t[0]) * tileSize : Math.max(n[1], t[1]) * tileSize;
    const lo = vertical ? Math.max(a[1], b[1]) : Math.max(a[0], b[0]);
    const hi = vertical ? Math.min(a[3], b[3]) : Math.min(a[2], b[2]);
    // the origin just inside `t` at the edge
    const inT = vertical ? (t[0] > n[0] ? edge : edge - 1) : (t[1] > n[1] ? edge : edge - 1);
    let width = 0;
    for (let v = Math.floor(lo); v < hi; v += 1) {
        const v0 = Math.max(v, lo); const v1 = Math.min(v + 1, hi);
        const [px0, px1, py0, py1] = vertical ? [inT, inT + 1, v0, v1] : [v0, v1, inT, inT + 1];
        const fx = Math.max(Math.abs(px0 - c[0]), Math.abs(px1 - c[0]));
        const fy = Math.max(Math.abs(py0 - c[1]), Math.abs(py1 - c[1]));
        const clear = !solid || pullLineClear(t, trap, tileSize, solid, vertical ? [inT, v] : [v, inT]);
        // unpulled somewhere in this px cell: the line is blocked, or its far point is out of range
        if (!clear || Math.hypot(fx, fy) >= R) width += v1 - v0;
    }
    return { width: +width.toFixed(2), of: +(hi - lo).toFixed(2) };
}

/**
 * The game's per-frame launch test for ONE player origin `[px, py]` (real, in tile `t`) against the trap on tile `trap`:
 * `int(FP.distance(trap, player)) <= chompRange` on the REAL origin (`LavaTrap.as:81`, `FP.as:264` takes `Number`s and
 * the `int` coerces the result), and `pullLineClear` from the trap to the origin truncated to int (`:88`, `World.as:411`).
 * `pullClass` and `pullCrossing` are this predicate taken over a tile's standable origins.
 */
export function pullsOrigin([px, py], t, trap, tileSize, solid) {
    const [cx, cy] = tileCentre(trap, tileSize);
    return Math.trunc(Math.hypot(px - cx, py - cy)) <= LAVATRAP_PULL.chompRange
        && (!solid || pullLineClear(t, trap, tileSize, solid, [px, py]));
}

/**
 * Does SOME standable origin of tile `t` (`pullStandBox`) lie within the trap's range (centre `c`): `FP.distance` on the
 * real origin, int-coerced, `<= chompRange` (`LavaTrap.as:81`), i.e. the box's nearest point closer than chompRange + 1?
 */
export function pullInRange(t, c, tileSize, solid) {
    const [x0, y0, x1, y1] = pullStandBox(t, tileSize, solid);
    const nx = Math.max(x0, Math.min(c[0], x1)) - c[0];
    const ny = Math.max(y0, Math.min(c[1], y1)) - c[1];
    return Math.hypot(nx, ny) < LAVATRAP_PULL.chompRange + 1;
}

/** The pixel centre of tile `[x, y]`. */
const tileCentre = ([x, y], tileSize) => [x * tileSize + tileSize / 2, y * tileSize + tileSize / 2];

/**
 * How far along the walk from `a` to `b` (pixel centres, 0..1) the player first stands within the trap's range: the
 * least `s` with `|a + s(b - a) - c| < chompRange + 1`, the int-truncated `FP.distance` reading ≤ chompRange
 * (`LavaTrap.as:81-82`). `a` lies outside the range and `b` inside it.
 */
function rangeEntry(a, b, c) {
    const R = LAVATRAP_PULL.chompRange + 1;
    const d = [b[0] - a[0], b[1] - a[1]];
    const ac = [a[0] - c[0], a[1] - c[1]];
    const qa = d[0] * d[0] + d[1] * d[1];
    const qb = 2 * (d[0] * ac[0] + d[1] * ac[1]);
    const qc = ac[0] * ac[0] + ac[1] * ac[1] - R * R;
    return (-qb - Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
}

/** Fill each pull's `yields` (see `lavaTrapPulls`): every step into two or more discs from outside all of them. */
function lavaTrapStepYields(pulls, level, tileSize) {
    const inDisc = (p, [x, y]) => (x === p.tile[0] && y === p.tile[1]) || p.from.some((t) => t[0] === x && t[1] === y);
    const steps = new Set();
    for (const p of pulls) {
        for (const to of [p.tile, ...p.from]) {
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                const from = [to[0] - dx, to[1] - dy];
                if (from[0] < 0 || from[1] < 0 || from[0] >= level.width || from[1] >= level.height) continue;
                const key = `${from}>${to}`;
                if (steps.has(key)) continue;
                steps.add(key);
                const takers = pulls.filter((q) => inDisc(q, to) && !inDisc(q, from));
                if (takers.length < 2) continue;
                const a = tileCentre(from, tileSize);
                const b = tileCentre(to, tileSize);
                // A centre line that never enters q's range (a partial tile whose centre is out of it) enters it last
                // ... and an entry past `to`'s far edge (s > 1.5 on a one-tile step) is no entry on this step
                const entries = takers.map((q) => rangeEntry(a, b, tileCentre(q.tile, tileSize))).map((e) => (Number.isNaN(e) || e > 1.5 ? Infinity : e));
                const first = Math.min(...entries);
                // a tie at the first entry settles nothing: no trap yields, and the maze refuses the step by name
                if (entries.filter((e) => e === first).length > 1) continue;
                takers.forEach((q, i) => {
                    if (entries[i] !== first) q.yields.push({ from: [...from], to: [...to] });
                });
            }
        }
    }
    for (const p of pulls) p.yields.sort((u, v) => (u.to[1] - v.to[1]) || (u.to[0] - v.to[0]) || (u.from[1] - v.from[1]) || (u.from[0] - v.from[0]));
}

/**
 * ⛔ THE REFUTATION LOG — the mechanism §4 slice 4 asks for, built NOW rather
 * than when the first refutation arrives.
 *
 * "A rules row a future segment refutes is a FINDING, not a quiet edit." A row
 * is refuted when a driven segment reaches its gate holding everything the row
 * asks for and cannot cross. The entry records the row, the segment that
 * refuted it, and what the game did instead — and the generator stamps the
 * whole list into the artifact, so a preset carrying refuted rows says so on
 * its face.
 *
 * EMPTY AT v1, deliberately: no segment has driven any of these gates yet. The
 * test asserts the SHAPE against a fixture rather than the emptiness, so the
 * mechanism cannot rot while it waits.
 */
export const REFUTATION_LOG = Object.freeze([
    Object.freeze({
        row: 'level_76/the Igneous-to-Lava crossing, ruled Has(Dark Suit) at R7 §13.5',
        refutedBy: 'Generate.py --seed 1 on rules v1 (R7 slice 5) + the offline fixpoint that agrees with it',
        observed: 'the row makes the DARK SUIT a prerequisite for itself: L76 is the only way into '
            + 'D7, its every crossing carried the row, and the suit is the only collectible beyond it. '
            + 'AP refused 7 locations, all of them downstream of Level 079 - Darksuit. At source the '
            + 'tile is walkable until eight frames of proximity convert it and a level entry rebuilds '
            + 'it (Tile.as:83-85,390-424) — see IGNEOUS_IS_FREE.',
        cite: 'Scenery/Tile.as:83-85,390-424 + Game.as:1966-2010 + R7 kickoff §14',
    }),
    // ⛓ ENTRY 2 — the same defect class with the SIGN REVERSED. Entry 1 was a
    // row too STRICT (an item behind itself, so AP refused seven locations);
    // this one is a rule too PERMISSIVE (a wall the analyzer could not see, so
    // AP walked through it). A permissive defect is quieter by construction:
    // nothing refuses, the generation is green, and the only symptom is a
    // sphere order that is wrong about the game.
    Object.freeze({
        row: 'lock@32,80 in L20, ruled OPEN by the general tSet >= 0 arm ("any body '
            + 'presses its button — pure choreography, FREE under the puzzle policy")',
        refutedBy: 'the map, read against R6 kickoff §13.8 (R7 slice 6)',
        observed: 'the lock\'s group has exactly ONE presser, `buttonroom@192,16`, and it '
            + 'stands behind `shieldlocknorm@176,16` — so the press is not free, it costs '
            + 'the SHIELD. And the lock is the only exit from the four cells L13\'s '
            + '`stairsdown@96,32` drops the player into ((0,3),(1,3),(2,3),(2,4)), so with '
            + 'the row ruled OPEN the analyzer folded that alcove into the room and AP took '
            + '**Level 020 - Shield at sphere 0.4**, before the Red Key it needs, THROUGH A '
            + 'WALL. Gated on hasShield the alcove becomes its own region, the Shield moves '
            + 'to sphere 2.1 behind `Level 019 - Boss Key 0` at 1.2, and the walkthrough '
            + 'cross-check over the intended vocabulary is unchanged.',
        // ⛓ R-A4: the row is gated on its own PRESS since (the Shield term was redundant); the alcove stays its own
        // region. Kept out of `observed`, which AP_1 serializes: the history text is not re-recorded for a comment.
        // ⛓ R-A5: this `cite` IS serialized (AP_1, seedling_er); it named the keyed row R-A5 retired and now names the general
        // rule that replaced it (a text-only move of AP_1, ⚖ design-4).
        cite: 'Dungeon2/7.oel + Puzzlements/ShieldLock.as:33 + Puzzlements/ButtonRoom.as '
            + '+ R6 kickoff §13.8 + R7 kickoff §15 — see IN_ROOM_PRESS_LOCK',
    }),
    // ⛓ ENTRY 3 (SWIM T4, plan R-j) — entry 2's sign again: a rule too PERMISSIVE.
    // This time the analyzer SAW the wall. It then paid it in both directions,
    // because `bosslock`'s semantics row is `kind: 'gated'` and a gated cell has
    // no direction. The first driven segment to reach one of these rows from
    // the far side is what refuted it.
    Object.freeze({
        row: 'bosslock@64,32 in L30, ruled two-way Has(Green Key) by the gated arm '
            + '(level_30__r0c4 <-> level_30__r2c10)',
        refutedBy: 'survey-seedling-route --through=2.2 --only=29 with the Green Key staged '
            + '(swim T3, D4): REFUSED, four keylock stances at bosslock@64,32 and no corridor',
        observed: 'the lock opens only from the SOUTH. BossLock.update probes the ONE-PIXEL ROW '
            + 'BELOW it (`y - originY + height + 1`; the model\'s keyLine is {x0 66, x1 75, y 49}), '
            + 'but the route arrives from the NORTH. L22\'s teleporter@96,192 lands at L30@64,16, '
            + 'the one-tile pocket r0c4 north of the lock, whose only other exit is the teleporter '
            + 'back. The rule crosses r0c4 -> r2c10 AND r2c10 -> r0c4 on the key. The game honours '
            + 'only r2c10 -> r0c4, and once the lock is open its persistence tag keeps it open, so '
            + 'the other direction is never needed. It is one row of a class: '
            + 'census-seedling-bosslocks reads 11 of the 14 bosslocks as two-way rules the game '
            + 'does not honour (10 with a far side AP can reach another way). RETIRED by swim T4 '
            + 'D4: `bosslock`\'s `probe: \'S\'` is read as `enter` gates, so all 11 are one-way '
            + '(r2c10 -> r0c4 here). The seed-1 sphere order and the 21-step route are '
            + 'byte-identical, and the through-2.2 route now reaches L30 from L31.',
        cite: 'Puzzlements/BossLock.as:58-90 (the probe at :62, the persistence at :43,81) '
            + '+ Dungeon3/9.oel:454 (the lock) + Dungeon3/1.oel:216 (L22\'s teleporter into the '
            + 'pocket) + CC/docs/cloud-reports/seedling-swim-t3.md § D4 '
            + '+ CC/docs/cloud-reports/seedling-swim-t4.md § D2',
    }),
    // ⛓ ENTRY 4 (RULES re-closing locks) — entry 2's sign once more: too
    // PERMISSIVE. Law 2 was read right (a grouped lock's persistence write is
    // inert) and then followed only halfway: the OPEN ruling it led to treated
    // the lock as open on EVERY visit, when the game rebuilds it closed on
    // every entry and only its button, worked this visit, opens it.
    Object.freeze({
        row: 'lock@128,48 in L15, ruled OPEN by the general tSet >= 0 arm, so the L16 arrival column '
            + 'was folded into level_15__r1c5 and level_16 -> level_15 -> level_14 crossed on the Sword alone',
        refutedBy: 'the fidelity RETURN slice\'s game recordings return-l15-walkin (by the door from L16) and '
            + 'return-l15-reentry / -unclear (with and without the forward trip\'s clears): all three held at '
            + 'x 146.5 by the lock, the cleared and uncleared streams byte-identical; return-l15-conch solves '
            + 'the same arrival by swimming',
        observed: 'the lock is tSet 0, so `Lock.check()` never removes it, whatever `{15,0}` says; it is rebuilt '
            + 'CLOSED on every entry, and its only opener (`button@112,32` and the block that holds it) is past '
            + 'it. The arrival column (x 144..159) is sealed by the lock to the west and by water to the south. '
            + 'RETIRED by `buildGroupOpeners` + the re-closing pass in `buildSeedlingRegionGrid`: a grouped lock '
            + 'only a plain Button opens is entered only from a side that reaches that button this visit, '
            + 'priced at what reaching it costs — here level_15__r1c9 -> level_15__r1c5 is Has(Swim). Its class '
            + 'is thirteen locks in nine levels; six levels split, no location moves sphere.',
        cite: 'Puzzlements/Lock.as:39-46 (check) + Lock.as:activationStep + Puzzlements/Button.as:28-47 '
            + '+ Puzzlements/PushableBlock.as (no persistence) + branch '
            + 'claude/seedling-fidelity-return-l15-l14-3rcmml @ c96dc77bad (D1) / f1aac13107 (D2, the Conch)',
    }),
]);

/** The shape every refutation entry must have. Exported for the test and the generator. */
export const REFUTATION_FIELDS = Object.freeze([
    'row',        // which rules row: `${level}/${exit_or_subregion}`
    'refutedBy',  // the segment/tape that drove it
    'observed',   // what the game did instead
    'cite',       // the evidence
]);

/** True when `entry` is a well-formed refutation row. */
export function isRefutation(entry) {
    return !!entry && typeof entry === 'object'
        && REFUTATION_FIELDS.every((f) => typeof entry[f] === 'string' && entry[f].length > 0);
}

/**
 * The condition vocabulary this overlay adds beyond the transcription's, and
 * the Rule Builder tree each resolves to. `hasTotemPartsAll` and the seal count
 * are not engine FLAGS — they are counts over progressive AP items — so
 * `resolveCondition` cannot reach them through `games/seedling.json`'s
 * flag table and the generator supplies them here.
 */
export const OVERLAY_CONDITIONS = Object.freeze({
    hasTotemPartsAll: { rule: 'Has', args: { item_name: 'Totem Shard', count: 5 } },
});

export const SEAL_ITEM_NAME = 'Seal';
/**
 * The Seals the FinalDoor needs by default — the game's own sixteen log slots. ⛓ R4b: no longer the number of
 * Seals in the pool (23 under the default `boss_location_items: seal`); the world's `seals_required` option moves it.
 */
export const SEAL_TOTAL = 16;

/** Resolve an overlay-only condition node, or null when it is not one of ours. */
export function resolveOverlayCondition(condition) {
    if (condition == null) return null;
    if (condition.seals !== undefined) {
        return { rule: 'Has', args: { item_name: SEAL_ITEM_NAME, count: condition.seals } };
    }
    // ⛓ RULES rope-events — a cross-visit event (`ropeEventCondition`): the
    // generator mints the event; a name it did not mint is refused there.
    if (condition.event !== undefined) return { rule: 'Has', args: { item_name: condition.event } };
    if (condition.flag !== undefined && OVERLAY_CONDITIONS[condition.flag]) {
        return OVERLAY_CONDITIONS[condition.flag];
    }
    return null;
}

export { flag, key, anyOf, allOf };

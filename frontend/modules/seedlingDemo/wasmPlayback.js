/**
 * seedlingDemo/wasmPlayback — **THE HOST TAPE A WASM PLAYBACK SHIPS, AND THE
 * RULES IT SHIPS UNDER** (solver-walk W2, with W0's hard rules and W1's
 * hand-off). DOM-free and clock-free: the
 * controller's engine (`flashPanel/seedlingWasmPlayback.js`) owns the game and
 * the timers; everything here is a pure function of reads it was handed.
 *
 * ── THE TAPE (`shippedTape`) ─────────────────────────────────────────────
 *
 * Built from the SAME staging the solve ran from (`wasmArrival.stagingFromWasmArrival`),
 * through `buildStagedTape` (W1 round-tripped it), then projected for the game
 * (`gameVisibleTape`). Three blocks are NOT shipped as the solve saw them:
 *
 *   `seam`  → null. W0 ii.4: a declared item write reads as a player pickup.
 *           ⛔ AND NO PARTIAL BLOCK IS POSSIBLE (W2, from the source): once a
 *           tape declares a seam at all, `botStart` writes `beam`, `rockSet`,
 *           `firstUse`, `extended`, `grassCut` and the music pair
 *           UNCONDITIONALLY (`Bot.as` R7 block — only `hitsMax`/`time` are
 *           gated on non-zero) — and those are exactly the rows no read-only
 *           verb carries (`wasmArrival.UNREAD_FIELDS`). Keeping `time`,
 *           `primary` or `cutscene` would therefore also overwrite seven live
 *           fields with guesses. The world is the live one (same-world start),
 *           so every seam value the solve declared IS already the game's.
 *   `rng`   → seed 0, fp 0 (= "do not touch": `Bot.as` writes them only when
 *           non-zero). The staging's seed is the BEGIN record's — the
 *           stream before the build drew from it (measured: begin
 *           `rng.gameplay` 811240737 vs the live `rng.state` 771911645 at the
 *           same arrival) — so re-declaring it would REWIND the live stream
 *           under an already-built world. The staging carries no `fp` at all
 *           (fp-request slice: FlashPunk's LCG — waterfall particles only —
 *           is not solver input); the tape's 0 leaves the live one running.
 *           `split` → TRUE, `cosmetic` 0 (post-p4f rng-split slice). `botStart`
 *           writes `Rng.split` UNCONDITIONALLY, and since p4f (3′b) tapeless
 *           play runs split — so a tape declaring false turns the game's own
 *           default OFF for its window and every cosmetic draw (a chest, a
 *           sword's sound pick, the shake's jiggle) lands on the gameplay
 *           stream the model's lifts assume clean (measured on p4f: during
 *           the house chest plan `rng.state` moved, `cosmetic_state` froze).
 *           ⛔ `botStatus.rng.split` is NOT the live flag: it echoes the LAST
 *           TAPE's declaration (`Bot.rngSplit`, false after `botReset` while
 *           `Rng.split` is true) — so W2's "ships the live value" shipped
 *           false on p4f, and its "a split stream is REFUSED" never fired.
 *           A split `botStart` re-seeds the COSMETIC stream (0 = the build's
 *           boot seed); the model reads no cosmetic draw (its one `rng`
 *           reader is the Owl's gameplay stream, `assertOwlStreamPremises`),
 *           so no live cosmetic state is owed and the rewind is invisible to
 *           every modelled row.
 *   `hold`  → the ZERO-TICK freeze tape holds (the W-Q2 worker solve
 *           needs the room still while it thinks; W0 (i): it latches on the
 *           first LIVE frame, before that frame's `super.update`, so the hold
 *           costs no stepped frame). ⛓ W7: a LOCATION plan ends HELD too
 *           (`endsHeld`), so the next goal in the room is a CONTINUATION from
 *           the shadow (`MID_ROOM_POLICY`). An EXIT plan still ends UN-held:
 *           a hold across its crossing would block the glue's redirect (W0 i.11).
 *
 * Kept exactly: `boot` = this level + the SPAWN (same world, `Bot.as:1801`),
 * `persistence` = `botStatus.persistence_cleared` EXACTLY, all THREE save
 * arrays (W0 ii.5: an omitted array is wiped), `pins` = the pins it was solved
 * under (W1).
 *
 * ── THE DECLARATION RULE (`exactDeclarationRefusal`) ─────────────────────
 *
 * W0 ii.6/ii.7: a declared clear the player never earned is a REAL check when
 * it sorts last, and a silently-cleared flag otherwise. A tape is shipped only
 * when its declarations equal the live `botStatus` field for field; the
 * binding's arming-window guard (`seedlingCheckBinding.ignoreHostStart`,
 * ⚖ W0-Q1) is the second, independent net.
 */

import { buildStagedTape } from './botDriverV1.js';
import { gameVisibleTape, holdingWindowTape, parseTape } from './tapeFormat.js';
import { SHIPPED_RNG, UNREAD_MODELLED_READERS } from './wasmArrival.js';
import { PUZZLEMENT_HAZARDS } from './combat.js';
import { LEGACY_FADE_PER_LOAD } from './deadFrameBand.js';
import { ENTITY_CLASSES, TILE_SIZE, apChestAsChest } from './levelWorld.js';
import { chestProbeLine } from './chest.js';
import { keyLineTouches } from './activators.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { TALK_RANGE } from './endingChain.js';
import { mergeSaveArray } from './saveArrayRules.js';
import { R7_GOAL_LEDGER } from './r7Acceptance.js';
import { CONTACT_FIDELITY } from './contactFidelity.js';
import { hitPlanRetryAsks } from './hitPlanRetry.js';
import { pitStarvedRetryAsks } from './pitLandingPick.js';

/** Thrown for a tape that must not ship — by name. */
export class WasmPlaybackError extends Error {
    constructor(message) { super(message); this.name = 'WasmPlaybackError'; }
}
const refuse = (why) => { throw new WasmPlaybackError(why); };

/**
 * ⛓ W7 (plan `seedling-wasm-solver-plan.md` §2.4; ⚖ the user 2026-10-03: the
 * solver must not need to exit and re-enter a room to solve it): a goal asked
 * for in a room the engine HOLDS — a held arrival, or a location plan's held
 * end — is a CONTINUATION: `solveFromTape({staging: the arrival's, perTick:
 * every key shipped since})` (S0's `prefix`), shipped as one more same-world
 * tape with the persistence/save re-declared live (`liveDeclarations`). The
 * held room IS the shadow (`replayTape(arrival, shipped)`, measured equal to
 * the bit, §1.3), and the engine checks that before it solves.
 *
 * W2's policy survives as the FALLBACK (`FALLBACK_POLICY`): a FORCED
 * RE-ARRIVAL (`new Game(level, spawn)`, the room resets like a death) for a
 * room the engine never saw arrive (the COLD START: the bot's first goal in a
 * room that ran unwatched), a continuation the solver declines / runs out of
 * budget on, the X-split rule (`primarySplitRefusal`), a latched continuation,
 * and a shadow that is not the game (`shadowMismatch` — a staging bug, named).
 * ⛓ W8: the cold start is ADOPTED instead when `adoptionRefusal` passes.
 */
export const MID_ROOM_POLICY = 'continuation';
export const FALLBACK_POLICY = 'forced-re-arrival';

/** ⛓ W7 — the plans that END HELD: a location (the room is still the bot's after it); never an exit (W0 i.11). */
export const endsHeld = (goal) => goal?.kind === 'location';

/**
 * ⛓ CROSS-LEVEL END — the level a LOCATION plan ends in when that is NOT the goal's room (the plan's own last
 * `expected` row; L32's Bob Boss ends in L30 after the pit), else null. Such a plan is a crossing in flight: the
 * engine holds its landing (the arrival watch), not its end. An exit plan, or a plan without expected rows, is null.
 */
export function crossLevelEnd(goal, plan) {
    if (!endsHeld(goal)) return null;
    const end = plan?.expected?.at?.(-1)?.level;
    return Number.isInteger(end) && end !== goal.level ? end : null;
}

/**
 * ⛓ ARRIVAL HOLD (§5.124) — what a begin record seen while a CROSSING plan plays (an exit plan, or a cross-level
 * location plan) IS: the crossing's `landing`, a `planned-respawn` (a death the plan's own rows bill, whose new Game
 * the tape plays through), or `unplanned` (named). A begin in the level the crossing is LEAVING, when the plan ends
 * elsewhere, is never the landing (L22: `wasm-exit-22` plans 2 deaths; its first respawn was held as the landing).
 *
 * The plan's rows ARE the shadow (`{level, x, y, deaths}` per tick, `deaths` = `playerDeaths.length`). Death n of
 * the plan is planned when its rows rise to `base + n` deaths, and its respawn when one of THOSE rows stands in
 * `landing.level` where the new Game builds its player: the spawn pair (`landing.x/y` =
 * `readState().playerPositionX/Y` at the begin) + half a tile (`Player(_x, _y)` → `super(_x + Tile.w / 2, _y + Tile.h /
 * 2)`, `Player.as:375`; measured on L22: spawn (96,176), the player (104,184)). Its timing is the divergence watch's
 * (row by row), as for every other tick of the tape.
 * `redirected` = the glue pushed a teleport since the plan shipped: its landing may be the level the crossing left
 * (a redirect to another entrance of it), and it IS the landing.
 *
 * @param {{fromLevel:number, expected:Array<{level:number,x:number,y:number,deaths?:number}>, respawns?:number,
 *          landing:{level:number,x:number,y:number}, redirected?:boolean}} a
 * @returns {{kind:'landing'}|{kind:'planned-respawn', death:number, row:number}|{kind:'unplanned', why:string}}
 */
export function crossingArrivalVerdict({ fromLevel, expected, respawns = 0, landing, redirected = false }) {
    const end = expected?.at?.(-1);
    if (redirected || !landing || landing.level !== fromLevel || !end || end.level === fromLevel) return { kind: 'landing' };
    const base = expected[0]?.deaths ?? 0;
    const planned = (end.deaths ?? base) - base;
    const n = respawns + 1;
    const at = `a new Game in level ${landing.level} at (${landing.x},${landing.y}), the level the crossing is leaving `
        + `(its plan ends in level ${end.level})`;
    if (n > planned) {
        return { kind: 'unplanned', why: `${at}: the plan bills ${planned} death(s) and ${respawns} respawned already — `
            + 'not the landing, and no planned respawn' };
    }
    const px = landing.x + TILE_SIZE / 2;
    const py = landing.y + TILE_SIZE / 2;
    const row = expected.findIndex((r) => (r.deaths ?? base) - base === n && r.level === landing.level && r.x === px && r.y === py);
    if (row < 0) {
        return { kind: 'unplanned', why: `${at}: death ${n} of the ${planned} the plan bills, but no row of it stands at `
            + `that spawn's player (${px},${py}) — the respawn is not the shadow's` };
    }
    return { kind: 'planned-respawn', death: n, row };
}

/**
 * ⛓ ARRIVAL HOLD (§5.124) — the pin on `done`: a leg whose plan ENDS in another level than `fromLevel` and whose
 * end is still IN `fromLevel` never left the room, so it is not done (the why), else null. Levels only: the end's
 * x/y are `botStatus`'s, rounded against the plan's float rows (and a glue redirect lands a crossing off the plan's
 * own level legitimately); the position is the divergence watch's, tick by tick. `redirected` (the glue pushed a
 * teleport since the plan shipped) exempts: a redirect may land in the level the crossing left.
 */
export function legEndRefusal({ fromLevel, end, expectedEnd, redirected = false }) {
    if (redirected || !Number.isInteger(expectedEnd?.level) || expectedEnd.level === fromLevel) return null;
    if (end?.level !== fromLevel) return null;
    return `the leg ends in level ${fromLevel}, the level it was leaving — its plan ends in level ${expectedEnd.level} `
        + `(${expectedEnd.x},${expectedEnd.y}): not done`;
}

/**
 * ⛓ W8 — ADOPT the cold start (plan `seedling-js-solver-walk-plan.md` §5.13;
 * ⚖ the user 2026-10-03: the solver must not need to exit and re-enter a room
 * to solve it). The bot's first goal finds a room that ran UNWATCHED: no
 * staging was taken at its arrival. It is adopted, with no re-arrival, exactly
 * when the live game provably IS "its arrival + N idle stepped ticks", and the
 * model's shadow of that is the same for every N ≥ 1. The engine then holds it
 * and serves the goal as a continuation from the shadow `arrival + 1 idle tick`.
 *
 * Measured live (p4e, the house cold start + host jumps into L7/L9/L13 left
 * unwatched): in a room with no `Mobile` but the player and no timed
 * puzzlement, N ∈ {1, 19, ~60–200, 2000} gives the SAME shadow digest (minus
 * the tick count) and the SAME plan, and each plan played on plan. ⛔ What
 * the readouts can NOT see, and what the clauses below therefore exclude:
 *   - a person's input. Not logged outside an armed tape (`Bot.as`
 *     `recordEdges` sits below `if (!armed) return`). A person who walked away
 *     and came back is caught by POSITION; one who pressed right then left for
 *     one tick each is back on the spawn to the bit with v = 0 and no rng draw,
 *     but FACING another way (measured: `down-stand` → `side-stand`). The
 *     model's `direction` would then be wrong, so FACING is a clause, read off
 *     `botMobiles`' player row (the stand animation names up/down/side).
 *   - hidden item state: slash/spear timers, a cut `Grass`, `slashDashed`. No
 *     readout carries them, so a player with ANYTHING to use
 *     (`inventory_slots`, the game's own scan) is not adopted.
 *   - the rng. "live `rng.state` == begin `rng.gameplay`" is FALSE at every
 *     arrival, because the build's draws land on the gameplay stream (`split`
 *     false; the house build is 91 steps, level 0 1200). It cannot be a clause
 *     without the build's draw count, which nothing reads at a cold start; the
 *     input and item clauses stand in for it.
 *   - ⛓ W8c — a FREEZE. `Game.freezeObjects` (a sticky static: a `Help`, a
 *     dialogue, an open inventory, the wind cutscene) is in no `botStatus` row,
 *     and while it is up every tape frame is DEAD — the adoption's own hold
 *     never latches (measured: `seedling_playthrough`'s `Help(2)`, dead frames
 *     7 → 201 in 15 s, every other clause passing). It is read off the bridge's
 *     declared `freezeObjects` state property (`games/seedling.json`); a bridge
 *     that does not report it cannot rule a freeze out, and refuses.
 * The clauses run in this order; the first that fails is the refusal.
 */
export const ADOPT_CLAUSES = Object.freeze([
    'begin', 'tape', 'fade', 'inventory', 'player-state', 'freeze',
    'mobiles', 'inert-velocity', 'inert-position', 'inert-idle', 'inert-talk',
    'inert-chest-position', 'inert-chest-open', 'inert-chest-line',
    'timed', 'velocity', 'position', 'facing',
]);

/**
 * ⛓ W8b — the Mobiles an adoption ADMITS besides the player: NPC classes that
 * are INERT while nobody talks to them (plan §5.14; level 0's `introchar` and
 * `statue2`, the cold start of `seedling_atlas` and `seedling_playthrough`).
 * Keyed by `botMobiles`' `cls` (`getQualifiedClassName`).
 *
 * Why they are inert, from the AS3:
 *   - `NPC extends Mobile`, and nothing in either class (or `NPC`) writes `v`,
 *     so `Mobile.mobileUpdate`'s friction/move block moves them by 0.
 *   - They draw no rng: `NPC.talk()` reads distance and `Input.released(X)`;
 *     the "Text" sounds pass an index (no `Rng.cos()`); `IntroCharacter`'s
 *     `render()` reads `Game.worldFrame`, not the rng.
 *   - Their only behaviour is the dialogue (`NPC.as:186-239`): an X release
 *     inside `talkRange` opens it and raises `Game.freezeObjects`; leaving the
 *     circle closes it and resets `talked`. Neither class overrides
 *     `doneTalking()`, so a dialogue writes no world state
 *     (`dialogue.PLACED_NPC_TALK`: `doneTalking: null`).
 * The model already plays both (solid rects + the placed-talk arm); nothing
 * here is a model change.
 *
 * The dialogue state is two fields no readout carries directly:
 *   - `talking` (a dialogue is OPEN). `IntroCharacter.render()` plays its
 *     "talk" animation exactly while talking, so `botMobiles`' `anim` shows
 *     it (measured: `anim` "talk" after an X release in range). A `Statue`
 *     has no such animation (`talkAnim: null`).
 *   - `talked` (a dialogue already ran since the player came in range). It
 *     changes only one thing: the NEXT X release inside the circle does not
 *     reopen. `NPC.talk()`'s out-of-range arm resets it.
 * Outside an NPC's circle, the out-of-range arm has run on the last update,
 * so neither field can differ from the shadow's. Inside it (the
 * `seedling_atlas` cold start stands 16 px from `introchar`, measured):
 *   - a class with a `talkAnim` is admitted when its `anim` is idle (no
 *     dialogue open), and the engine's `talkCircleGuard` keeps the first plans
 *     from releasing X until the shadow has left the circle (`talked` unread);
 *   - a class without one is refused (`inert-talk`): an open dialogue would
 *     be invisible.
 * ⚠ `talkRange` is the CLASS's own: `Statue.as:25` sets 32 (`NPC.as:27`'s
 * default is 24). The MODEL reads the class's own circle too
 * (`endingChain.talkRangeOf`, fidelity DASHSTEP's `statueTalkRange`, ON by
 * default since 2026-10-17); before it the talker arm tested 24 for a statue,
 * the defect measured live at 25.3 px (plan §5.14).
 *
 * `idleAnims`: the `anim` a row may read while idle. `IntroCharacter.render()`
 * otherwise sets `frame`, which clears the animation; `Statue.render()` only
 * sets `frame`.
 */
export const INERT_MOBILES = Object.freeze({
    'NPCs::IntroCharacter': Object.freeze({ types: Object.freeze(['introchar']), talkRange: TALK_RANGE, talkAnim: 'talk',
        idleAnims: Object.freeze(['', null]), src: 'NPCs/IntroCharacter.as + NPCs/NPC.as' }),
    'NPCs::Statue': Object.freeze({ types: Object.freeze(['statue1', 'statue2']), talkRange: 32, talkAnim: null,
        idleAnims: Object.freeze(['', null]), src: 'NPCs/Statue.as:18-26 (talkRange = 32) + NPCs/NPC.as' }),
});

/**
 * ⛓ wasm-adopt-apchest — the AP CHEST an adoption ADMITS: an unopened `Pickups::APChest` (an AP location that
 * stood in a vanilla chest, delivered `<apitem kind="chest">` by chest A's rewriter, `apPlacementRewriter.apItemAttrs`;
 * built by p4h-as3 169247c4c4 `Game.as:2333-2337`). A SIBLING of `INERT_MOBILES`, not a row of it: `APChest extends
 * Entity`, not `Mobile`, so its rows come from `botActivators().chests` (`Bot.as:2786`, joined by
 * `apChestRoster.withApChestRows`) shaped `{cls, x, y, type, frame, alpha, tag}` — no `v`, `destroy`, `collidable`
 * or `anim`, which the NPC clauses would read as undefined.
 *
 * Why an unopened chest is inert, from the AS3 (`Pickups/APChest.as`):
 *   - it never moves (no velocity: `v = 0` is vacuous) and draws no rng (`playSound("Chest", 0)` names its index);
 *   - its only behaviour is `update()` (`:72-80`): OPEN when no other Solid overlaps it and the player touches the
 *     one-pixel line under it, `collideLine("Player", x-originX+m, y-originY+height+1, x-originX+width-2*m, same y)`
 *     with `m = 2` (`:74-75`) — 2 px in on the left and FOUR on the right (the class's docblock says "2 px each
 *     side"; the code is what runs). `open()` (`:82-94`) writes `frame = 1`, `type = ""`, the 60-update fade.
 *   - `Entity.collidable` is never written in the class, and `botActivators` carries no field for it: not checked.
 * The model reads the chest the same way (W58: `levelWorld.apChestAsChest` → `chest.AP_CHEST`, a Solid 16x16 at the
 * half-tile, `chestProbeLine`), so admitting it rides on the model treating it as solid. The clauses (in order):
 *   inert-chest-position  it stands at an `apitem kind="chest"` record position (`apChestAsChest`, then
 *                         `ENTITY_CLASSES.chest`'s `dx`/`dy`), one row per entity, with that entity's `tag`;
 *   inert-chest-open      UNOPENED: `type` "Solid", `frame` 0, `alpha` 1 (an opened chest is "" / 1 / fading);
 *   inert-chest-line      the shadow's player box does NOT touch the opening line — the model's own predicate
 *                         (`keyLineTouches(playerBoxAt(shadow), chestProbeLine(px, py))`), so the gate cannot drift
 *                         from the model; on the line the game opens it on the next update, a tick nobody counted.
 * A CHECKED chest is no row at all: `check()` (`:63-70`) removes it on entry.
 */
export const INERT_CHESTS = Object.freeze({
    'Pickups::APChest': Object.freeze({ type: 'chest', src: 'p4h-as3 169247c4c4 Pickups/APChest.as:53-61 (ctor) + :72-94 (update, open)' }),
});

/** The record's AP chests as the model places them: `{px, py, tag}` (placement) per `<apitem kind="chest">`. */
const apChestsOf = (record) => (record?.entities ?? []).map((e) => apChestAsChest(e, true))
    .map((c) => (c?.type === 'chest' && c.apChest ? { px: c.x, py: c.y, tag: Number(c.attrs?.tag) } : null));

/** null when this APChest row is unopened at its record position with the player off its line, else `{clause, why}`. */
function inertChestRefusal(r, { record, shadow, used }) {
    const no = (clause, why) => ({ clause, why });
    const name = `${r.cls} at (${r.x}, ${r.y})`;
    const { dx, dy } = ENTITY_CLASSES[INERT_CHESTS[r.cls].type];
    const chests = apChestsOf(record);
    const at = chests.findIndex((c, i) => c && !used.has(i) && c.px + dx === r.x && c.py + dy === r.y && c.tag === Number(r.tag));
    if (at < 0) return no('inert-chest-position', `${name} (tag ${r.tag}) is not at any <apitem kind="chest"> record position of the room with that tag`);
    used.add(at);
    if (r.type !== 'Solid' || r.frame !== 0 || r.alpha !== 1) {
        return no('inert-chest-open', `${name} is not unopened: type ${JSON.stringify(r.type)}, frame ${r.frame}, alpha ${r.alpha} — `
            + 'an opened AP chest is passable and fading (APChest.as:82-107), state the model was not staged with');
    }
    const { px, py } = chests[at];
    if (keyLineTouches(playerBoxAt(shadow?.x, shadow?.y), chestProbeLine(px, py))) {
        return no('inert-chest-line', `the player at (${shadow?.x}, ${shadow?.y}) stands on ${name}'s opening line (APChest.as:74-75): `
            + 'the game opens it on its next update, a tick the adoption never counted');
    }
    return null;
}

/** The admitted NPCs whose talk circle holds the point `at` (`FP.distance <= talkRange`, `NPC.as:190`). */
export function talkCirclesAt(rows, at) {
    return (rows ?? []).filter((r) => INERT_MOBILES[r.cls] && Math.hypot(r.x - at?.x, r.y - at?.y) <= INERT_MOBILES[r.cls].talkRange)
        .map((r) => ({ cls: r.cls, x: r.x, y: r.y, talkRange: INERT_MOBILES[r.cls].talkRange }));
}

/**
 * ⛓ W8b — an ADOPTED room whose player starts inside a talk circle: the NPC's
 * `talked` is unread, so a plan may not release X (`primary`, which is also
 * the talk key, `Player.as:59` keys[6]) while the player can still be inside
 * it. Refused: any X in `solution[t]` for t up to one tick after the first
 * expected row outside every circle (a release lands on the tick after the
 * press, and `NPC.talk()` reads the distance in its own update). `left`: the
 * plan's rows leave every circle, after which the out-of-range arm has reset
 * `talked` and the guard is spent.
 *
 * @param {object} o
 * @param {Array<{x:number,y:number,talkRange:number}>} o.circles
 * @param {Array<Iterable<string>>} o.solution
 * @param {Array<{x:number,y:number}>} o.expected  the plan's rows (`expected[0]` = the start, `[t + 1]` after tick t)
 * @returns {{refusal: string|null, left: boolean}}
 */
export function talkCircleGuard({ circles, solution, expected }) {
    const inside = (row) => circles.some((c) => Math.hypot(c.x - row.x, c.y - row.y) <= c.talkRange);
    const out = (expected ?? []).findIndex((row) => !inside(row));
    const last = out === -1 ? (solution?.length ?? 0) - 1 : out + 1;
    for (let t = 0; t <= last && t < (solution?.length ?? 0); t++) {
        if (new Set(solution[t]).has('primary')) {
            return { refusal: `the plan presses X (primary) at tick ${t}, before the player has left the talk circle of `
                + `${circles.map((c) => `${c.cls} at (${c.x}, ${c.y})`).join(', ')} it was adopted in — that NPC's \`talked\` is unread, `
                + 'so the game may not open the dialogue the model would', left: false };
        }
    }
    return { refusal: null, left: out !== -1 };
}

/**
 * null when every non-player `botMobiles` row is an admitted inert NPC in its
 * idle state, else `{clause, why}`. Checks, per row:
 *   mobiles         the class is in `INERT_MOBILES`;
 *   inert-velocity  v = 0;
 *   inert-position  it stands where the record puts it (`ENTITY_CLASSES[type]`'s
 *                   `dx`/`dy`, the model's own placement), one row per entity;
 *   inert-idle      not destroyed, Solid and collidable, an idle `anim` (for
 *                   `IntroCharacter`: no dialogue open);
 *   inert-talk      the shadow's player is outside its talk circle, unless the
 *                   class shows an open dialogue (`talkAnim`; then the engine's
 *                   `talkCircleGuard` covers `talked`).
 * An `INERT_CHESTS` row (an AP chest, from `botActivators`) takes the chest
 * clauses instead (`inert-chest-position`, `-open`, `-line`; see the table).
 */
export function inertMobilesRefusal({ rows, record, shadow }) {
    const no = (clause, why) => ({ clause, why });
    const others = rows.filter((r) => !/Player/.test(r.cls ?? ''));
    const strange = [...new Set(others.filter((r) => !INERT_MOBILES[r.cls] && !INERT_CHESTS[r.cls]).map((r) => r.cls))];
    if (strange.length) return no('mobiles', `the room holds Mobile(s) besides the player that are not admitted inert: ${strange.join(', ')}`);
    const used = new Set();
    for (const r of others) {
        if (INERT_CHESTS[r.cls]) {
            const c = inertChestRefusal(r, { record, shadow, used });
            if (c) return c;
            continue;
        }
        const spec = INERT_MOBILES[r.cls];
        const name = `${r.cls} at (${r.x}, ${r.y})`;
        if (r.vx !== 0 || r.vy !== 0) return no('inert-velocity', `${name} is moving (v ${r.vx}, ${r.vy})`);
        const at = (record?.entities ?? []).findIndex((e, i) => !used.has(i) && spec.types.includes(e.type)
            && e.x + ENTITY_CLASSES[e.type].dx === r.x && e.y + ENTITY_CLASSES[e.type].dy === r.y);
        if (at < 0) return no('inert-position', `${name} is not at any ${spec.types.join('/')} record position of the room`);
        used.add(at);
        if (r.destroy || r.type !== 'Solid' || r.collidable === false || !spec.idleAnims.includes(r.anim ?? null)) {
            return no('inert-idle', `${name} is not idle: destroy ${r.destroy}, type ${r.type}, collidable ${r.collidable}, anim ${JSON.stringify(r.anim)}`);
        }
        const d = Math.hypot(r.x - shadow?.x, r.y - shadow?.y);
        if (!(d > spec.talkRange) && !spec.talkAnim) {
            return no('inert-talk', `the player stands ${d.toFixed(2)} px from ${name}, inside its talk range ${spec.talkRange}, `
                + 'and the class has no talk animation: an open dialogue would not be readable');
        }
    }
    return null;
}

/**
 * The fade must be OVER, with at least one stepped tick after it (the shadow's
 * N ≥ 1). `Game.time` counts the fade's frames too, and the fade is a render
 * band (`deadFrameBand.LEGACY_FADE_PER_LOAD`, 17–24 per load), so the margin
 * is two bands' worth past the begin record.
 */
export const ADOPT_MIN_ELAPSED = 2 * LEGACY_FADE_PER_LOAD.max;

/**
 * ⛓ WALK IDENTITY (a) — THE ADOPTION'S CLOCK, staged LIVE. An adoption stages the room from its BEGIN record,
 * so its `seam.time` is the arrival's; but the room ran N wall-clock frames before the bot drove (the cold
 * start), and the shadow models "arrival + 1 idle tick". Measured (§5.39): the first adopted plan shipped
 * 49–52 frames past its staged clock against a constant 21 at every held arrival. A clock-phase body (the
 * spinner's hammer reads `Game.time`) would be planned at the wrong phase.
 *
 * The cure is a READ, never a write: once the adoption's freeze holds the room (the clock stops), the live
 * `game_time` is the clock the plan's first tick will see. The staging is shifted so the shadow's own clock
 * after the shipped prefix (`modelTime` = `replayTape(staging, shipped).gameTime`) EQUALS it. Nothing else in
 * the staging moves; the room is idle-invariant by the adoption's own clauses.
 *
 * @param {object} o
 * @param {object} o.staging    the adoption's staging (its `seam.time` = the begin record's convention)
 * @param {number|null} o.modelTime  the shadow's `Game.time` at the top of the plan's first frame
 * @param {number|null} o.liveTime   `botStatus().game_time`, read while the adoption's freeze HOLDS the room
 * @returns {{staging: object, shift: number}|{refusal: string}}
 */
export function adoptedClockStaging({ staging, modelTime, liveTime }) {
    const staged = staging?.seam?.time;
    if (!Number.isFinite(staged)) return { refusal: 'the adopted staging declares no seam.time (the shadow has no clock to set)' };
    if (!Number.isFinite(modelTime)) return { refusal: 'the adopted shadow answers no Game.time (a clock-less run cannot be put on the live clock)' };
    if (!Number.isFinite(liveTime)) return { refusal: 'botStatus answered no game_time for the held room' };
    const shift = liveTime - modelTime;
    if (shift < 0) {
        return { refusal: `the held room's clock ${liveTime} is BEHIND the adopted shadow's ${modelTime} — the room cannot be `
            + '"its arrival + N idle ticks" (N ≥ 1)' };
    }
    return { staging: { ...staging, seam: { ...staging.seam, time: staged + shift } }, shift };
}

/**
 * ⛓ SEAM OFFSET (§5.82) — A HELD ARRIVAL'S CLOCK, staged LIVE. The arrival's staging is read at its begin record
 * (`seam.time` = begin `save.time` − `BOOT_PRESWAP_FRAMES`), and the model then spends `LOAD_FADE_FRAMES` dead
 * frames before tick 0 — the fade as the PINNED game runs it. But a room entered after `botReset` (every forced
 * re-arrival: the sweep's legs, a recovery, a cold start) fades UNPINNED until our freeze tape loads the pin, and
 * an unpinned fade decays per RENDER (`Game.cover()`), not per update: each render that runs between the begin
 * record and the freeze load takes one dead frame off the fade (20 − r). So the plan's tick 0 can see a clock one
 * (or more) BEHIND the request's, and a phase-edge plan flips run to run (leg 768: the beam of
 * `beamtower@208,248`, clear at 5507, hit at 5506).
 *
 * The cure is the adoption's: a READ, never a write. Once the freeze holds the room (the clock stops at the first
 * live frame), `game_time` is the clock the plan's tick 0 will see, and the staging is shifted so the shadow's own
 * tick-0 clock (`modelTime` = `replayTape(staging, []).gameTime`) EQUALS it. Unlike an adoption, the shift may be
 * NEGATIVE (a shorter fade); nothing but `seam.time` moves. ⛔ A shift of 0 returns the SAME staging object, so a
 * request whose arrival faded at the pinned count is byte-identical to before.
 *
 * @param {object} o
 * @param {object} o.staging    the arrival's staging (its `seam.time` = the begin record's convention)
 * @param {number|null} o.modelTime  the shadow's `Game.time` at the top of the plan's first frame
 * @param {number|null} o.liveTime   `botStatus().game_time`, read while the arrival's freeze HOLDS the room
 * @returns {{staging: object, shift: number}|{refusal: string}}
 */
export function heldArrivalClockStaging({ staging, modelTime, liveTime }) {
    const staged = staging?.seam?.time;
    if (!Number.isFinite(staged)) return { refusal: 'the arrival staging declares no seam.time (the shadow has no clock to set)' };
    if (!Number.isFinite(modelTime)) return { refusal: 'the arrival shadow answers no Game.time (a clock-less run cannot be put on the live clock)' };
    if (!Number.isFinite(liveTime)) return { refusal: 'botStatus answered no game_time for the held room' };
    const shift = liveTime - modelTime;
    if (shift === 0) return { staging, shift };
    return { staging: { ...staging, seam: { ...staging.seam, time: staged + shift } }, shift };
}

/**
 * ⛓ W8c — THE NEW-GAME ARM'S BEGIN RECORD (plan §5.15). The host's level-set
 * reset (`seedlingRandomizerWiring.resetTargetFor`, mode `new-game-arm`: a set
 * whose start names a level and no position, WITH the intro asked for —
 * ⚖ 2026-10-03 the default `NEW_GAME_INTRO` is false, so the reset sends the
 * explicit start and this record no longer occurs on a default page; this
 * and the ceremony stay as that option's fallback) boots `new Game(-1, x, y)`, and
 * `Game.begin()` latches `level` as its FIRST line (`Game.as:741`) — before
 * `if (level < 0) LevelSet.active().applyStart(this)` (`Game.as:832-840`)
 * resolves it. So the record of that build reads `begin.level −1`, and every
 * other field of it is the build's own (taken at the same instant as any
 * arrival's: the arm's `Music.playSound("Wind", 0)` draws nothing, index 0).
 * `applyStart` writes exactly `level = startLevel`, which `botLevelSet()`'s
 * `start_level` reads through the same getter.
 *
 * Returns the record with its level RESOLVED, or null when this is not that
 * record (a non-negative level, no start level, or a game not standing in it).
 * ⚠ The arm also rewrites `Game.time` (`dayLength / 2`) AFTER the latch, and
 * its cutscene decays `timeRate`, so `save.time` is not this room's clock.
 * The model reads the clock only through time-coupled puzzlements, which the
 * `timed` clause already refuses — the same contract as every adoption's
 * unknown N.
 */
export function newGameBeginEntry(beginEntry, { status, startLevel }) {
    if (!beginEntry || !(beginEntry['begin.level'] < 0)) return null;
    if (!Number.isInteger(startLevel) || startLevel < 0 || startLevel !== status?.level) return null;
    return { ...beginEntry, 'begin.level': startLevel };
}

/**
 * ⛓ W8c — the new-game arm's CEREMONY, in the room it built (`Game.as:832-1006`):
 *   - `'cutscene'` — the wind scene (`cutscene[0]`): the player takes no input,
 *     the dust draws the gameplay rng, `timeRate` decays to 0 and the text pages
 *     itself. It ENDS ON ITS OWN (measured: `Game.time` 4800 → 5000.5, then
 *     ~13 s more of text). Wait. (A re-arrival does not end it: `cutscene` is a
 *     static, so the re-arrived world replays the scene — measured, the plan
 *     diverges at tick 1, twice, and the goal fails.)
 *   - `'tutorial'` — the scene ends with `add(new Help(2))` ("press an arrow
 *     key"), which sets `freezeObjects` every frame until an ARROW is pressed
 *     (`Help.as:23,92`). A tape cannot press it: the frames are dead, and the
 *     bot's `autoAdvance` presses X. Measured: ONE arrow keydown+keyup pair
 *     clears the freeze in a frame and leaves position, v, the stand animation
 *     and the rng unchanged (the frozen player's `mobileUpdate` skips `input()`).
 *   - null — neither: the room is adopted or refused by the clauses.
 */
export function newGameCeremony({ status, state }) {
    if (status?.cutscene?.[0]) return 'cutscene';
    if (state?.freezeObjects === true && status?.receive_input !== false && !status?.menu) return 'tutorial';
    return null;
}

/**
 * ⛓ W8c — game frames with NO ceremony before the new game's room is adopted. The scene's last frame
 * clears the freeze and QUEUES `add(new Help(2))` (`Game.as:1005`; `World.add` lands at the frame's end),
 * so the Help's freeze is raised one frame later: two frames of quiet rule a pending Help out.
 */
export const CEREMONY_QUIET_FRAMES = 2;
/** ⛓ W8c — how long the engine waits out the new-game ceremony before the named re-arrival. */
export const CEREMONY_WAIT_MS = 180000;
/** ⛓ W8c — the key that dismisses `Help(2)` (any arrow, `Help.as:23`). */
export const TUTORIAL_DISMISS_KEY = 'right';
/** ⛓ W8c — game frames after the dismissal before the adoption: the Help fades at 0.1 alpha a frame (`Help.as:28`). */
export const TUTORIAL_FADE_FRAMES = 12;

/**
 * ⛓ §5.19 — the adoption clauses that TIME cures, so a refusal by one of them WAITS (bounded, named on its
 * timeout) instead of spending the cold-start re-arrival:
 *   - `fade`  — the begin record is too fresh; the fade runs out on its own. Since skip-intro (§5.16) the
 *     explicit start lands the player with no ceremony, so the bot's first goal can come inside the fade
 *     (measured: 36 frames, needs > 48).
 *   - `begin` — no begin record for the player's level: a swap still pending lands one.
 * Every other clause (position, velocity, facing, inventory, mobiles, …) is a fact about the room that
 * waiting does not change, and refuses at once.
 */
export const ADOPT_TRANSIENT_CLAUSES = Object.freeze(['fade', 'begin']);

/**
 * ⛓ §5.19 — is this refusal one time cures? A `begin` refusal over the new-game arm's UNRESOLVED −1 record
 * (`newGameBeginEntry` declined it: the set starts elsewhere) is not a swap in flight — nothing will land — so it
 * refuses at once, as before.
 */
export function adoptRefusalIsTransient(clause, beginEntry) {
    if (!ADOPT_TRANSIENT_CLAUSES.includes(clause)) return false;
    return !(clause === 'begin' && Number(beginEntry?.['begin.level']) < 0);
}

/** `Player.sprites()`'s stand animation for a `direction` (0 right, 1 up, 2 left, 3 down; 0 and 2 share `side`). */
export const standAnimFor = (direction) => (direction === 1 ? 'up' : direction === 3 ? 'down' : 'side');

/**
 * null when the live room may be adopted, else `{clause, why}`.
 * ⛓ §5.19 — `waitingOutFade`: skip the `fade` clause, to ask whether any OTHER clause refuses already (a
 * permanent one is reported at once rather than after the fade was waited out).
 *
 * @param {object} o
 * @param {object|null} o.beginEntry  `botSeam().beginEntry` (read before any `botLoadTape`)
 * @param {object} o.status   one `botStatus()`
 * @param {object} o.mobiles  `botMobiles()` parsed (`{mobiles: [...]}`)
 * @param {object|null} o.record  the room's map record (its `entities`)
 * @param {{x:number, y:number, direction:number, hits?:number}} o.shadow  the shadow's player after ONE idle tick
 *   (⛓ STAGEDHITS CONSUMER — `hits`: the damage it was staged with; absent = none staged)
 * @param {object} o.state    the bridge's `readState()` (⛓ W8c: `freezeObjects`)
 */
export function adoptionRefusal({ beginEntry, status, mobiles, record, shadow, state, waitingOutFade = false }) {
    const no = (clause, why) => ({ clause, why });
    if (!beginEntry || beginEntry['begin.level'] !== status?.level) {
        return no('begin', `no begin record for level ${status?.level} (got ${beginEntry ? beginEntry['begin.level'] : 'none'}) — `
            + 'a swap may still be pending, or a tape load cleared it');
    }
    if (status.armed || status.held || status.arm?.pending) return no('tape', 'a tape is armed or holding — the room is not unwatched');
    const elapsed = status.game_time - beginEntry['save.time'];
    if (!waitingOutFade && !(elapsed > ADOPT_MIN_ELAPSED)) {
        return no('fade', `only ${elapsed} game frame(s) since the begin record (needs > ${ADOPT_MIN_ELAPSED}): the fade may not be over`);
    }
    if ((status.inventory_slots ?? []).length > 0) {
        return no('inventory', `the player can use ${JSON.stringify(status.inventory_slots)} — a slash/spear/wand leaves state no readout carries`);
    }
    // ⛓ STAGEDHITS CONSUMER — `hits` the shadow STAGED (`shadow.hits`, from the adoption's `player_damage`) are the
    // room's state, not a refusal; `hits_timer` still refuses: the i-frame runs with the frames, so the shadow
    // `arrival + 1 idle tick` would not be the room `arrival + N`.
    if ((status.hits && status.hits !== shadow?.hits) || status.hits_timer || status.drown_timer || status.frozen_timer || status.receive_input === false
        || status.menu || (status.cutscene ?? []).some(Boolean)) {
        return no('player-state', `hits ${status.hits}, hits_timer ${status.hits_timer}, drown ${status.drown_timer}, frozen ${status.frozen_timer}, `
            + `receive_input ${status.receive_input}, menu ${status.menu}`);
    }
    if (state?.freezeObjects !== false) {
        return no('freeze', state?.freezeObjects === true
            ? 'Game.freezeObjects is set (a Help, a dialogue or an open inventory holds the room) — every tape frame would be DEAD'
            : 'the bridge reports no Game.freezeObjects (games/seedling.json declares it) — a freeze cannot be ruled out');
    }
    const rows = mobiles?.mobiles ?? [];
    const player = rows.filter((r) => /Player/.test(r.cls ?? ''));
    if (player.length !== 1) return no('mobiles', `${player.length} player row(s) in botMobiles`);
    const inert = inertMobilesRefusal({ rows, record, shadow });
    if (inert) return inert;
    const timed = [...new Set((record?.entities ?? []).map((e) => e.type).filter((t) => Object.prototype.hasOwnProperty.call(PUZZLEMENT_HAZARDS, t)))];
    if (timed.length) return no('timed', `the room holds a timed puzzlement (${timed.join(', ')}) — its phase rides on ticks nobody counted`);
    const p = player[0];
    if (p.vx !== 0 || p.vy !== 0) return no('velocity', `the player is moving (v ${p.vx}, ${p.vy})`);
    if (status.x !== shadow?.x || status.y !== shadow?.y) {
        return no('position', `the player stands at (${status.x}, ${status.y}), the arrival's shadow at (${shadow?.x}, ${shadow?.y})`);
    }
    const want = `${standAnimFor(shadow.direction)}-stand`;
    if (!String(p.anim ?? '').endsWith(want)) {
        return no('facing', `the player's stand animation is ${JSON.stringify(p.anim)}, the arrival's facing is ${want} — someone turned the player`);
    }
    return null;
}

/** Booleans → their true indices (the tape's save-array spelling). */
const indicesOf = (arr) => (arr ?? []).flatMap((v, i) => (v ? [i] : []));
const sealValues = (seals) => {
    const s = seals ?? [];
    const firstEmpty = s.indexOf(-1);
    return firstEmpty === -1 ? [...s] : s.slice(0, firstEmpty);
};
const sortClears = (list) => [...(list ?? [])].map((c) => ({ level: c.level, tag: c.tag }))
    .sort((a, b) => a.level - b.level || a.tag - b.tag);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The `rng` block every shipped tape declares — defined in `wasmArrival.js`
 * (whose arrival staging STAGES its `split`/`cosmetic`) and re-exported here.
 */
export { SHIPPED_RNG };

/**
 * ⛓ WASM EQUIPS — a plan's slot selections (`plan.equipsAt`, plan index →
 * slot) as the tape v4 `equips` rows `[{t, slot}]`, `t` shifted by `offset`
 * (the ticks the tape ships before the plan's first: a frozen continuation's
 * LEAD tick; a room's shipped prefix when the rows index the room).
 */
export function tapeEquips(equipsAt, offset = 0) {
    return [...(equipsAt ?? [])].map(([t, slot]) => ({ t: t + offset, slot })).sort((a, b) => a.t - b.t);
}

/**
 * The game-visible tape for `staging` + `keys` (key sets, one per tick — the
 * solve's `plan.solution`; `[]` = the zero-tick freeze tape) + `equips`
 * (⛓ WASM EQUIPS: `[{t, slot}]` in THIS tape's ticks — `tapeEquips`; the
 * solver's slot selections ride on the tape as a field, never as keys).
 *
 * @returns {object} a parsed, game-visible tape (serialise with JSON.stringify)
 */
export function shippedTape({ staging, keys = [], hold = false, name = 'wasm-playback', equips = [] }) {
    if (!staging?.boot) refuse('wasmPlayback: no staging to ship a tape from');
    const late = equips.filter((e) => e.t >= keys.length);
    if (late.length) refuse(`wasmPlayback: an equip at tick ${late[0].t} of a ${keys.length}-tick tape never fires`);
    const stripped = {
        ...staging,
        seam: null,
        rng: { ...SHIPPED_RNG },
        equips: equips.map((e) => ({ t: e.t, slot: e.slot })),
    };
    const perTick = keys.map((k) => (k instanceof Set ? k : new Set(k)));
    const parsed = parseTape(buildStagedTape({ staging: stripped, perTick, name }));
    return gameVisibleTape(hold ? holdingWindowTape(parsed) : parsed);
}

/**
 * The game's array extended by the AP-granted one under its rule (⛓ KEY DELIVERY: keys ∪; ⛓ SEAL DELIVERY:
 * totems filled to a count, the seal log appended — `saveArrayRules.SAVE_ARRAY_RULES`). Nothing granted = the
 * game's own, untouched.
 */
const grantedMerge = (name, live, granted) => (granted?.length ? mergeSaveArray(name, live, granted) : live);

/**
 * null when `tape` declares EXACTLY the live state `status` reports, else the
 * refusal naming the first difference. The shape rules (`seam` null, the rng
 * left alone, the boot this level) are checked too, so a tape built by any
 * other path is caught here as well.
 */
export function exactDeclarationRefusal(tape, status, { granted = null } = {}) {
    if (!tape || !status) return 'no tape or no botStatus to check the declaration against';
    if (tape.boot?.level !== status.level) {
        return `the tape boots level ${tape.boot?.level}, the game is in level ${status.level} — a host tape `
            + 'boots the room the player is in (same world)';
    }
    const declared = sortClears(tape.persistence);
    const live = sortClears(status.persistence_cleared);
    if (!same(declared, live)) {
        const fake = declared.filter((c) => !live.some((l) => l.level === c.level && l.tag === c.tag));
        const lost = live.filter((c) => !declared.some((d) => d.level === c.level && d.tag === c.tag));
        return `the tape's persistence is not the game's cleared set — ${fake.length
            ? `declares ${JSON.stringify(fake)} the player never cleared (a FAKE check if it sorts last, W0 ii.6)` : ''}${
            fake.length && lost.length ? '; ' : ''}${lost.length
            ? `omits ${JSON.stringify(lost)} (botStart would RESTORE them)` : ''}`;
    }
    const save = tape.save ?? {};
    // ⛓ KEY DELIVERY — `granted` (`{keys: [...]}`, what AP holds; ⛓ SEAL DELIVERY: `totem_parts`, `seal_parts`)
    // is DECLARED on top of the game's own (`saveArrayRules`): the tape boot is the host channel that hands the
    // game an AP key, shard or seal. Never fewer than the game holds.
    const rows = [
        ['keys', grantedMerge('keys', indicesOf(status.save?.keys), granted?.keys)],
        ['totem_parts', grantedMerge('totem_parts', indicesOf(status.save?.totem_parts), granted?.totem_parts)],
        ['seal_parts', grantedMerge('seal_parts', sealValues(status.save?.seal_parts), granted?.seal_parts)],
    ];
    for (const [k, want] of rows) {
        if (!Array.isArray(save[k])) return `the tape omits save.${k} — botStart WIPES an omitted array (W0 ii.5)`;
        if (!same(save[k], want)) return `save.${k} ${JSON.stringify(save[k])} is not the game's ${JSON.stringify(want)}`;
    }
    if (tape.seam !== null && tape.seam !== undefined) {
        return 'the tape declares a seam block — an item write reads as a player pickup (W0 ii.4) and a declared '
            + 'block writes seven fields no verb reads';
    }
    if ((tape.rng?.seed ?? 0) !== 0 || (tape.rng?.fp ?? 0) !== 0) {
        return 'the tape re-seeds the rng — the staging\'s seed is the begin record\'s, before the build drew '
            + '(and fp is never staged: the live FlashPunk LCG runs on)';
    }
    // ⛔ NOT compared with `status.rng.split`: that echoes the last tape's declaration, not the live flag.
    if (tape.rng?.split !== true || (tape.rng?.cosmetic ?? 0) !== 0) {
        return `the tape declares rng.split ${tape.rng?.split} / cosmetic ${tape.rng?.cosmetic} — a shipped tape keeps `
            + 'the game\'s own split stream ON (botStart writes it unconditionally; false would put every cosmetic draw on '
            + 'the gameplay stream) and declares no cosmetic state (nothing modelled reads it)';
    }
    return null;
}

/**
 * A goal the wasm runtime refuses BY NAME before anything moves: a room with
 * an entity that reads a modelled field no verb carries
 * (`wasmArrival.UNREAD_MODELLED_READERS`). ⛓ W5 — that table is EMPTY: W1's
 * one case, the moonrock's `beam`/`rockSet` (level 0, the overworld hub), is
 * read off `readState` now, so only "no such level" refuses today.
 *
 * @param {{level:number}} goal
 * @param {object|null|undefined} record  the goal room's record; undefined = not loaded yet (no verdict)
 * @param {{source?: string}} [o]  ⛓ WG — what the records are, for the "no such level" text
 * @returns {string|null}
 */
export function wasmGoalRefusal(goal, record, { source = 'vanilla map' } = {}) {
    if (record === undefined) return null;
    if (record === null) return `the ${source} has no level ${goal?.level} to solve`;
    const types = new Set((record.entities ?? []).map((e) => e.type));
    for (const [field, readers] of Object.entries(UNREAD_MODELLED_READERS)) {
        const hit = readers.filter((t) => types.has(t));
        if (hit.length) {
            return `level ${goal.level} holds a ${hit.join('/')}, which reads \`${field}\` — a modelled save field `
                + 'no read-only verb carries, so the wasm runtime cannot stage the room';
        }
    }
    return null;
}

/**
 * What to do with a goal, given the live level and the engine's state.
 *
 *   'queue'            a plan tape is still playing — the goal waits for it to
 *                      finish (⚖ W0-Q2: a SealController freeze is waited out,
 *                      never cut by a teleport)
 *   'continue'         ⛓ W7 — the engine HOLDS the goal's room (`heldLevel`):
 *                      a continuation from the shadow (`MID_ROOM_POLICY`)
 *   'await-arrival'    the player is not in the goal's room — wait for the
 *                      crossing that brings them there (its arrival is held)
 *   'force-re-arrival' the player is in the room and the engine holds no
 *                      staging of it (`FALLBACK_POLICY`: the cold start)
 */
export function goalAction({ goal, liveLevel, playing = false, heldLevel = null }) {
    if (playing) return 'queue';
    if (heldLevel !== null && heldLevel === goal.level) return 'continue';
    if (liveLevel !== goal.level) return 'await-arrival';
    return 'force-re-arrival';
}

/**
 * ⛓ W7 — `staging` with its DECLARATIONS replaced by the live ones: the
 * persistence = `botStatus.persistence_cleared` exactly, the three save arrays
 * as the game holds them. A continuation's tape boots the same arrival staging
 * (the model's start) but declares what the game holds NOW (a chest the last
 * plan opened is cleared), so `exactDeclarationRefusal` holds by construction.
 */
export function liveDeclarations(staging, status, { granted = null } = {}) {
    if (!staging || !status) refuse('wasmPlayback: no staging or no botStatus to re-declare');
    return {
        ...staging,
        persistence: sortClears(status.persistence_cleared),
        // ⛓ KEY DELIVERY — the game's arrays ∪ what AP granted (`exactDeclarationRefusal`'s rule).
        save: { ...(staging.save ?? {}), keys: grantedMerge('keys', indicesOf(status.save?.keys), granted?.keys),
            totem_parts: grantedMerge('totem_parts', indicesOf(status.save?.totem_parts), granted?.totem_parts),
            seal_parts: grantedMerge('seal_parts', sealValues(status.save?.seal_parts), granted?.seal_parts) },
    };
}

/**
 * ⛓ W7 — the X-SPLIT RULE (§1.3: "not measured: `primary` held across a
 * seam"). A tape's span ending at its last tick RELEASES the key at the finish
 * (`Bot.as` span loop), and the next tape presses it again: for a movement key
 * that is harmless (measured, L6 `right`, L86 `up`), but for `primary` (X) the
 * re-press is a fresh `Input.pressed` — a SWING the model, which saw X held
 * straight through, never planned. A continuation whose first tick presses X
 * while the previous shipped tick held it is refused (→ the fallback).
 *
 * @param {Array<Iterable<string>>} shipped  every key set shipped since the arrival
 * @param {Array<Iterable<string>>} solution  the continuation's key sets
 * @returns {string|null}
 */
export function primarySplitRefusal(shipped, solution) {
    const last = shipped?.length ? new Set(shipped[shipped.length - 1]) : null;
    const first = solution?.length ? new Set(solution[0]) : null;
    if (last?.has('primary') && first?.has('primary')) {
        return 'the continuation\'s first tick presses X (primary) while the previous tape held it at its end — the '
            + 'finish released X, so the game would see a fresh press (a swing) the model never planned (the X-split rule)';
    }
    return null;
}

/**
 * ⛓ W7 — the HELD game against the shadow (`replayTape(arrival, shipped)`):
 * null when the player row is equal to the bit (level, x, y — §1.3 measured
 * 9/9 exact), else `{expected, got}`. ⛔ A mismatch is a STAGING BUG (the
 * plan's STOP), never noise: the engine names it and falls back.
 */
export function shadowMismatch(shadowRow, status) {
    if (!shadowRow || !status) return { expected: shadowRow ?? null, got: null };
    // ⛓ WASM EQUIPS — the selected slot too, when the shadow carries it (a slot the tapes selected moves no position).
    const slotKnown = Number.isInteger(shadowRow.primary) && Number.isInteger(status.primary);
    const slotEqual = !slotKnown || shadowRow.primary === status.primary;
    if (shadowRow.level === status.level && shadowRow.x === status.x && shadowRow.y === status.y && slotEqual) return null;
    return { expected: { level: shadowRow.level, x: shadowRow.x, y: shadowRow.y, ...(slotKnown ? { primary: shadowRow.primary } : {}) },
        got: { level: status.level, x: status.x, y: status.y, ...(slotKnown ? { primary: status.primary } : {}) } };
}

/**
 * ⛓ ARRIVAL ROW (slice seedling-js-l82-arrival-race) — how long an arrival plan waits for the game to stand on its
 * first row before it is refused by name (`arrivalRowRefusal`), polled at the ship's drain cadence.
 */
export const ARRIVAL_ROW_WAIT_MS = 1000;

/**
 * ⛓ ARRIVAL ROW — the ARRIVAL plan's first tape ships only when the held game stands where the request's live run
 * does (`request.live.row`: the fresh boot of the staging the plan was solved from). A continuation has its own check
 * (`shadowMismatch` against the shadow, before it is solved); an arrival had none, so a game standing elsewhere
 * played the tape off its plan from t=0 and the drain named it as an ordinary divergence. MEASURED (L82, keyed
 * sweeps on 7a6e0c5f0d): the host's `new Game(82,144,16)` landed with `LavaBoss`'s constructor rewriting the
 * checkpoint to (152,176) (`LavaBoss.as:53`) and the player left at the jump's (144,16); `botStart` CONTINUES a world
 * whose checkpoint is the tape's boot (`ctorMismatch`'s pair), so the staging's (160,184) and the game's (152,24)
 * disagreed before the first key.
 *
 * null when the game's `botStatus` row is the live run's (level, x, y), or when the request carries no live row (a
 * walker's tape); otherwise the refusal, naming both rows.
 */
export function arrivalRowRefusal(liveRow, status) {
    if (!liveRow) return null;
    const m = shadowMismatch(liveRow, status);
    return m ? `the game is not where the arrival plan starts (live run ${JSON.stringify(m.expected)}, game ${JSON.stringify(m.got)})` : null;
}

/**
 * ⛓ DELIVERY DEFERRAL — THE HOST'S CONTINUE-OR-REBUILD PAIR. `Bot.botStart` builds a NEW world unless
 * `bootLevel == Main.level && atBootPosition()`, and `atBootPosition` compares the tape's boot with
 * `Main.playerPositionX/Y` (`Bot.as:1950`): the SPAWN the current `Game` was built at, which the room itself may
 * rewrite mid-visit (L32's `FallRockLarge` writes `playerPosition = (72, 104)`, the Bob arena's respawn). A
 * continuation that boots the room's ARRIVAL after such a write is not continued: the host rebuilds the room at
 * the arrival, and the plan plays in a world the shadow is not. The model keeps that pair (`levelRun.worldCtor`,
 * rewritten where the game writes it), so the shadow's pair is the boot that continues the live world.
 *
 * null when the game's pair (`readState().playerPositionX/Y`) is the shadow's, else `{expected, got}` — a held
 * room whose respawn the model did not rewrite is not the shadow (named, never shipped past).
 */
export function ctorMismatch(shadowCtor, state) {
    if (!shadowCtor) return null;
    const got = { x: state?.playerPositionX ?? null, y: state?.playerPositionY ?? null };
    if (got.x === shadowCtor.x && got.y === shadowCtor.y) return null;
    return { expected: { x: shadowCtor.x, y: shadowCtor.y }, got };
}

/**
 * `staging` booting at `ctor` (`{x, y}`, the shadow's `worldCtor`) — the boot `atBootPosition` admits, so the
 * host CONTINUES the held world. The staging itself when its boot already is that pair (every room whose spawn
 * was not rewritten since its arrival: byte-identical).
 */
export function bootAtCtor(staging, ctor) {
    if (!ctor || !staging?.boot || (staging.boot.x === ctor.x && staging.boot.y === ctor.y)) return staging;
    return { ...staging, boot: { ...staging.boot, x: ctor.x, y: ctor.y } };
}

/**
 * ⛓ W7 — THE GLUE QUERY: may the engine hold the arrival it just saw? A hold
 * BLOCKS every world swap, the glue's own included (W0 i.11), so an arrival
 * the glue is about to REDIRECT must not be held — the redirect's own landing
 * (a later begin record) is the one to hold. Measured (`seedling_atlas`, hub →
 * house door): the glue's teleport is queued in the SAME frame as the game's
 * door report, but it waits in the adapter's invoke queue until the 100 ms
 * push, so the door's own begin lands first (~0.3 s) and the redirect's ~0.5 s
 * later. Three arms, each its own reason:
 *
 *   marks    the region binding is waiting on a swap (`pendingArrival` — a
 *            cross-level teleport not landed, `pendingBounce` — a refused
 *            door, `pendingDeparture` — an external door) or is PARKED
 *   queued   a teleport sits in the adapter's invoke queue, not yet pushed
 *   pushed   a teleport was pushed to the game WHILE THIS begin record was
 *            the live one (the adapter stamps each push with the begin record
 *            it saw, `WasmBridgeAdapter.lastInvocationPush`): its swap lands
 *            NEXT. A same-level teleport arms no mark and its landing is a
 *            begin record and nothing else, so only the stamp can see it. The
 *            measured hazard: the 100 ms push fired between the game's door
 *            frame and the sampler's read (here 0.3 s apart) — queue empty,
 *            no mark, the redirect in flight.
 *
 * @param {{marks?:string[], queued?:number, pushedOn?:object|null}|null} swap  `SeedlingRegionGlue.swapState()`
 * @param {object|null} beginEntry  the begin record just seen (`botSeam().beginEntry`)
 * @returns {string|null} why not, or null (hold)
 */
export function arrivalHoldBlocker(swap, beginEntry) {
    if (!swap) return null;
    if (swap.marks?.length) return `the region binding waits on a swap (${swap.marks.join(', ')})`;
    if ((swap.queued ?? 0) > 0) return `${swap.queued} teleport(s) queued for the game, not yet pushed`;
    if (swap.pushedOn && beginEntry && same(swap.pushedOn, beginEntry)) {
        return 'a teleport was pushed to the game after this arrival landed — its swap lands next';
    }
    return null;
}

/**
 * ⛓ ARRIVAL JITTER — may the engine PUSH the glue's queued teleport NOW, in the JS turn it saw the door's own
 * begin record (`swap` = `SeedlingRegionGlue.swapState()`, `sinceBegin` = `botSeam().sinceBegin`)?
 *
 * The door's room is not held (a hold blocks the swap, W0 i.11), and the adapter's 100 ms push timer used to
 * send the teleport a WALL-CLOCK number of frames later: the door's room ran unheld meanwhile, `Game.time`
 * ticking, and the teleport's arrival staged a different clock run to run (`seam.time`, which the spinner's
 * phase reads). Pushed in the same turn, the swap lands a fixed number of frames after the latch.
 *
 * A push whenever a teleport is QUEUED: the glue sends it within one 100 ms tick anyway, so pushing it now
 * changes only WHEN, never what. A binding mark beside it (a cross-level arrival's echo) is the swap the push
 * serves. Null when nothing is queued, when the substrate is `parked` (its game is not the AP region's), or when
 * a push is already stamped on this begin record (its swap lands next). `late: true` = the door's room had
 * already stepped (the 0 ms watch saw it after a frame): pushed anyway and named, since the clock it carries is
 * no longer the latch's. `sinceBegin` null = not provably unstepped (late).
 * @returns {{push: true, late: boolean}|null}
 */
export function queuedSwapPush(swap, sinceBegin, beginEntry = null) {
    if (!swap || !((swap.queued ?? 0) > 0) || (swap.marks ?? []).includes('parked')) return null;
    if (swap.pushedOn && beginEntry && same(swap.pushedOn, beginEntry)) return null;
    return { push: true, late: !(sinceBegin && sinceBegin.stepped === 0) };
}

/**
 * Fold one `botDrain()` answer into the running progress. `ticks` is the
 * count of stepped ticks drained so far; `rows` keeps them (the W3 compare).
 */
export function foldDrain(progress, drain) {
    const rows = [...(progress?.rows ?? []), ...((drain?.ticks ?? []).map((r) => ({ t: r.t, level: r.level, x: r.x, y: r.y })))];
    return { rows, ticks: rows.length };
}

/**
 * ⛓ W-Q1 (detection only — W3 acts on it): the first drained row that is not
 * where the plan said. `expected[i]` is the row BEFORE tick i (solveFromTape),
 * and so is the game's drained row `t` — MEASURED (W2 live run): a 102-tick
 * chest tape drains 103 rows, row 0 is the arrival (56, 56) = `expected[0]`
 * and the last is the end row (56, 34.55) = `expected[102]`. Hence `offset` 0.
 * A row in another level when the plan's row has also left
 * `roomLevel` counts as agreeing (W1: the glue redirects the house's door, so
 * a crossing is "left the room", never an exact (level, x, y)).
 *
 * @returns {{t:number, expected:object, got:object}|null}
 */
export function firstDivergence(expected, rows, { roomLevel, offset = 0 } = {}) {
    for (const r of rows ?? []) {
        const want = expected?.[r.t + offset];
        if (!want) continue;
        if (want.level !== roomLevel && r.level !== roomLevel) continue;
        if (want.level !== r.level || want.x !== r.x || want.y !== r.y) {
            return { t: r.t, expected: { level: want.level, x: want.x, y: want.y }, got: { level: r.level, x: r.x, y: r.y } };
        }
    }
    return null;
}

/**
 * ⛓ SERVED LOCATION — whether a LOCATION goal's own check has already fired: its `{level, tag}` is in the
 * game's cleared set (`botStatus.persistence_cleared`; a chest, a pickup and a collected apitem all clear
 * their slot). Such a goal is DONE whatever interrupts it afterwards: re-solving it meets only the solver's
 * "already open" / "resolves to NOTHING" refusal. Read from the GAME, never from AP's inventory: the item a
 * check grants may be anyone's, and the goal's own key arriving is just the most common case (its delivery
 * lands at contact). An exit goal, or one without a tag, is never served by this. ⛓ EVENT GOALS — an event goal
 * is served when its own flag (`goal.event.tag`) is in the cleared set.
 */
export function locationGoalServed(goal, status) {
    if (goal?.kind !== 'location') return false;
    // ⛓ EVENT GOALS — an event's check is ITS flag `{level, tag}` (cross-room: another level than the goal's room).
    const flag = goal.event ? goal.event.tag : { level: goal.level, tag: goal.tag };
    return Number.isInteger(flag?.level) && Number.isInteger(flag?.tag)
        && (status?.persistence_cleared ?? []).some((c) => c.level === flag.level && c.tag === flag.tag);
}

/**
 * ⛓ R7 (the p4g rebuild, R4 AS3) — the REPORT addresses an ENCOUNTER goal produces itself: every `R7_GOAL_LEDGER`
 * row in the goal's own level that carries a fixed report `address` (`kind: 'encounter'` or `'boss'`). L32's Bob Boss
 * encounter → {32,3} (`times@L32`, the kill: `BobBoss.KILLED_TAG`) and {32,4} (`fire@L32`, the drop:
 * `Fire.BOSS_DROP_TAG`); L12's Witch → {12,1} (`darksword@L12`). Empty for any other goal, and while
 * `CONTACT_FIDELITY.apReportBosses` is OFF (byte-identical: nothing below changes).
 */
export function encounterReportAddresses(goal) {
    if (CONTACT_FIDELITY.apReportBosses !== true || goal?.kind !== 'location' || !goal.encounter) return [];
    return R7_GOAL_LEDGER.filter((r) => r.address && r.level === goal.level
        && (r.kind === 'encounter' || r.kind === 'boss')).map((r) => ({ ...r.address }));
}

/**
 * ⛓ R7 — whether a running ENCOUNTER leg's OWN report has landed (one of `encounterReportAddresses(goal)` is in the
 * game's cleared set). The encounter exists to produce those checks, so an item their reports deliver mid-leg is the
 * leg SUCCEEDING, not news: it must not freeze the room and re-plan (logical-links B @c297b7ecd8: the Times report
 * {32,3} at the third form's death interrupted the leg at 818 t, and the re-plan staged on `BobBoss.death`'s hold
 * frame and diverged). The gate treats it as a SERVED location: the tape plays on, the delivery lands at its end.
 */
export function encounterReportServed(goal, status) {
    const own = encounterReportAddresses(goal);
    if (!own.length) return false;
    const cleared = status?.persistence_cleared ?? [];
    return own.some((a) => cleared.some((c) => c.level === a.level && c.tag === a.tag));
}

/**
 * ⚖ W-Q3 (W3): how many FORCED RE-ARRIVALS one goal may spend on divergences
 * before it fails by name. The divergence after the last one is the failure —
 * so a goal plays at most `MAX_RECOVERIES + 1` plan tapes.
 */
export const MAX_RECOVERIES = 3;

/**
 * W3 — what a divergence (`firstDivergence`'s answer) does to the goal.
 *
 *   'done'     the goal's effect already LANDED (a location goal whose clear
 *              is in the game's cleared set — the game reported the check
 *              itself): re-solving would only meet the solver's "already
 *              open" refusal, so the leg ends done, its divergence recorded.
 *              An exit cannot get here: `firstDivergence` already counts a
 *              row out of the room as agreeing.
 *   'repeat'   ⛓ W4 — this divergence EXACTLY repeats the goal's previous one
 *              (`isExactRepeat`: the same tick, the same game row). A
 *              re-arrival re-solves the same plan from the same staging, so a
 *              deterministic model/game residue recurs every time (§1.2 of the
 *              wasm-solver plan: L28/L30/L45/L88 diverged at the same tick and
 *              position on all 4 attempts) — fail by name now, not after the bound.
 *   'recover'  `botReset` + a forced re-arrival + a fresh solve from it.
 *   'fail'     `recoveries` already spent `MAX_RECOVERIES` — a named failure,
 *              never a silent stall and never a walk on blind.
 *
 * The tolerance is ZERO px, on purpose: every leg W2 measured (102 + 6 + 558
 * rows, chest / door / kill-lock) agreed with the plan EXACTLY — the drained
 * Numbers and the model's are the same doubles — so any non-zero gap is the
 * game and the model disagreeing, not noise. A death shows as a row at the
 * respawn (a position mismatch); a `SealController` freeze shows as NO new
 * rows (never a wrong row), so it can never reach this function (⚖ W0-Q2).
 *
 * @param {{goal:object, recoveries:number, status?:object|null, divergence?:object|null, previous?:object|null}} o
 *   `status` = one `botStatus` read at the divergence; `previous` = the goal's last divergence (null on the first)
 * @returns {'done'|'repeat'|'recover'|'fail'}
 */
export function divergenceAction({ goal, recoveries, status = null, divergence = null, previous = null }) {
    if (locationGoalServed(goal, status)) return 'done';
    if (isExactRepeat(previous, divergence)) return 'repeat';
    return recoveries >= MAX_RECOVERIES ? 'fail' : 'recover';
}

/**
 * ⛓ W4 — whether divergence `d` is EXACTLY `prev` again: the same tick and the
 * same game row (level, x, y — the doubles the drain carried, compared with
 * `===`). Anything less (another tick, a game row 1e-15 px off) is a new
 * divergence and the recovery is spent as before.
 */
export function isExactRepeat(prev, d) {
    if (!prev || !d) return false;
    return prev.t === d.t && prev.got?.level === d.got?.level && prev.got?.x === d.got?.x && prev.got?.y === d.got?.y;
}

/**
 * ⛓ ANYTIME / O2 — a wasm solve past its budget is a HELD RETRY, not the end
 * of the walk. While the worker thinks, the game is held by the freeze tape
 * (W2) — a longer solve costs wall clock only, never correctness — so the
 * expired goal is asked again ONCE, from the same staging, with the budget ×
 * `SOLVE_RETRY_BUDGET_FACTOR`. Why 4 (slice `seedling-js-l16-budget`,
 * measured on the captured live arrival): the full L16 search finishes in
 * 10.6–17.8 s at load 3–7 and its dashless pass in 4.6–5.9 s, so 4 × 5 s =
 * 20 s holds the full search at the measured loads and the dashless pass with
 * 3.4× headroom — and a retry RESUMES the passes (`passesAfter`), so a
 * pass that already answered (a dashless DECLINE) is not paid again. 2× (10 s) would lose the full
 * search on every measured run; 8× (40 s) would hold a slow REFUSAL (S4's
 * L16 pit, 14 s) twice as long and still lose L71 kit (68.7 s full — its
 * dashless pass is what plays there). Only the expired legs pay: L16 worst
 * case 5 + 20 s of a held room.
 * ⛓ DETERMINISTIC BUDGET (slice `seedling-js-deterministic-budget`): the budget
 * is now WORK units (`jsRuntimeSolver.SOLVER_BUDGET_WORK`) and the retry is
 * triggered by the worker's ANSWER (a refusal whose cut pass did not answer),
 * never by the clock; the factor is kept, in units.
 */
export const SOLVE_RETRY_BUDGET_FACTOR = 4;
/** ⛓ O2 — held retries per solve (each at `SOLVE_RETRY_BUDGET_FACTOR`× the units before); the next cut is the failure. */
export const MAX_SOLVE_RETRIES = 1;

/**
 * ⛓ ANYTIME / O2 → DETERMINISTIC BUDGET — what a wasm solve whose answer was CUT
 * at its work budget (`jsRuntimeSolver.budgetCut`) does. The cut is the worker's
 * answer, a pure function of the request — never the wall clock.
 *   'provisional'  the answer is a PLAN (an earlier pass's, a later one cut):
 *                  play it — the later pass's search is the only thing given up;
 *   'retry'        a refusal with a pass left unanswered by the cut, and a held
 *                  retry left: ask again, held, at `SOLVE_RETRY_BUDGET_FACTOR`×;
 *   'give-up'      the retries are spent (or every pass answered): the goal ends
 *                  by name (`expiryFailure`) — a continuation falls back (W7).
 * @param {{provisional?:object|null, retries:number, unanswered?:boolean}} o
 * @returns {'provisional'|'retry'|'give-up'}
 */
export function expiryAction({ provisional = null, retries = 0, unanswered = true }) {
    // ⛓ hammer-phase L39-ARRIVAL-HIT (`HIT_PLAN_RETRY`, ON by default; OFF ⇒ false): a plan that bills a hit asks the held retry first
    if (hitPlanRetryAsks(provisional) && unanswered && retries < MAX_SOLVE_RETRIES) return 'retry';
    // ⛓ PIT HITLESS COST (`PIT_LANDING_PICK` ON ⇒ read): a plan whose pit rung its budget share starved asks it too
    if (pitStarvedRetryAsks(provisional) && unanswered && retries < MAX_SOLVE_RETRIES) return 'retry';
    if (provisional?.ok) return 'provisional';
    return unanswered && retries < MAX_SOLVE_RETRIES ? 'retry' : 'give-up';
}

/**
 * ⛓ O2 → DETERMINISTIC BUDGET — the named failure of a solve that ran out of
 * every work budget. A pass that DECLINED (a refusal its deadline did not cut)
 * is the solver's word and leads: its reason, then the budgets spent.
 * ⛓ FULL REASONS (⚖ the maintainer 2026-11-20, "Show the full reasons") — the refusal's
 * WHOLE text is carried: its first line where it always stood (line 1 of the
 * failure is unchanged), and every further line (a ladder-EXHAUSTED refusal's
 * `  rung: why` lines) after it, so the bot's status and the walk instrument's
 * `[MEASURE end]` line show every rung's reason, not the first line alone.
 */
export function expiryFailure({ goal, budgets = [], refusal = null }) {
    const spent = budgets.join(', then ');
    const over = `the solver ran out of ${spent} work units${budgets.length > 1 ? ' on its held retry' : ''} on ${goal?.kind} in level ${goal?.level}`;
    if (!refusal || refusal.kind !== 'refusal') return over;
    const [head, ...rest] = String(refusal.message).split('\n');
    const tail = rest.length ? `\n${rest.join('\n')}` : '';
    if (!refusal.deadline) {
        return `the solver declined ${goal?.name ?? goal?.kind} in level ${goal?.level} (pass ${refusal.pass ?? '?'}): `
            + `${head} — and ${over}${tail}`;
    }
    return `${over}: ${head}${tail}`;
}

/** The named failure for a goal that diverged after spending every recovery. */
export function divergenceFailure({ goal, recoveries, divergence }) {
    const d = divergence;
    return `the game left the plan ${recoveries + 1} times on ${goal?.name ?? goal?.kind} in level ${goal?.level} `
        + `(gave up after ${recoveries} forced re-arrival${recoveries === 1 ? '' : 's'}, the bound is ${MAX_RECOVERIES}); `
        + `last at tick ${d?.t}: expected ${JSON.stringify(d?.expected)}, game ${JSON.stringify(d?.got)}`;
}

/** ⛓ W4 — the named failure for a divergence that exactly repeats the previous one. */
export function divergenceRepeatFailure({ goal, recoveries, divergence }) {
    const d = divergence;
    return `the game left the plan on ${goal?.name ?? goal?.kind} in level ${goal?.level} at the SAME tick with the SAME `
        + `game row ${recoveries + 1} times in a row (gave up after ${recoveries} forced re-arrival${recoveries === 1 ? '' : 's'}: `
        + 'an exact repeat is a deterministic model/game residue, which a re-solve from the same arrival replays); '
        + `at tick ${d?.t}: expected ${JSON.stringify(d?.expected)}, game ${JSON.stringify(d?.got)}`;
}

/**
 * ⛔ W3, MEASURED: `botReset` FORGETS THE TAPE BUT NOT ITS KEYS. A plan tape
 * presses its keys by dispatching stage `KeyboardEvent`s (`Bot.dispatchKey`);
 * a tape's own spans release them at their end, but `botReset` mid-span
 * releases nothing (`Bot.as` botReset — no `dispatchKey(…, false)`). The
 * key stays held across the forced re-arrival (and across a `new Game`), and
 * the NEXT plan's DOWN edge on it is a no-op: on the live recovery the
 * re-solved chest tape's echo read `held ["up","down"]` with
 * `press_totals.down 0`, and that attempt diverged at tick 1 with the player
 * not moving at all (up + a stale down cancel, `Player.input`).
 *
 * ⛔ AND A LONE `keyup` DOES NOT RELEASE IT (scratch measurement, p4e
 * headless, 0 of 4): the runtime drops a KeyUp for a key it never saw go down
 * (Ruffle's physical-key rule, SWFRecomp `avm2_display.c` IN_KEY_UP), and
 * the tape's keys never passed through it. A `keydown` + `keyup` PAIR does
 * release (every trial): both are queued in order and delivered on the next
 * tick, and the keydown is a no-op in FlashPunk's `Input` for a key already
 * held (no press edge). The same pair on a key NOBODY holds would be a fresh
 * PRESS edge (`primary` = a sword swing or an interaction), so the pair goes
 * ONLY to `keysHeldAtReset`.
 */
export const TAPE_KEY_RELEASES = Object.freeze([
    { name: 'right', key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    { name: 'up', key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
    { name: 'left', key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
    { name: 'down', key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
    { name: 'primary', key: 'x', code: 'KeyX', keyCode: 88 },
    { name: 'secondary', key: 'c', code: 'KeyC', keyCode: 67 },
    { name: 'inventory', key: 'v', code: 'KeyV', keyCode: 86 },
    { name: 'inventory2', key: 'i', code: 'KeyI', keyCode: 73 },
].map(Object.freeze));

/**
 * The tape keys a `botReset` read by `status` would leave HELD. Each armed
 * `Bot.update` dispatches tick `tick`'s span edges (DOWN at `from`, UP at
 * `to`, spans `[from, to)`), records the edge echo, then `tick++` — so at
 * `status.tick = T` the tape holds EXACTLY `solution[T-1]`, and the echo
 * (`status.input`, `t = T-1`) is the game's own `Input.check` of the same
 * frame. The answer is their intersection: a key only a person holds is not
 * the tape's to release, and a key the plan does not hold is never paired
 * (the pair would be a fresh press). A finished or un-armed tape holds
 * nothing (its own UP edges ran).
 *
 * ⛔ Measured wrong first: requiring the plan to hold the key at `T` as well
 * skipped `up` whenever the next tick changed keys (the chest plan's tick 10
 * `up` → tick 11 `down`), and that reset left `up` stale (trace, 1 run in 3).
 *
 * @param {{status:object|null, solution:Array<Iterable<string>>|null}} o
 * @returns {string[]} key names, in `TAPE_KEY_RELEASES` order
 */
export function keysHeldAtReset({ status, solution }) {
    if (!status?.armed || status.finished || !Array.isArray(solution)) return [];
    const t = status.tick;
    if (!Number.isInteger(t) || t < 1 || t > solution.length) return [];
    const plan = new Set(solution[t - 1] ?? []);
    const echo = new Set(status.input?.held ?? []);
    return TAPE_KEY_RELEASES.map((k) => k.name).filter((n) => echo.has(n) && plan.has(n));
}

/**
 * ⛓ FREEZE LATCH (§5.89) — a hold tape's LATCH WAIT, watched: the arrival's (`latching`) and the adoption's
 * (`adopting`). One row per wait, `{kind, level, waitedMs, polls, moves, stillMs, frames, first, last, outcome}`:
 * `first` / `last` are the game's readout at the first and the last poll (`game_time`, `dead_frames`, `tick`,
 * `level`), `moves` the polls on which the game's clock (`game_time` or `dead_frames`) had moved since the poll
 * before, `stillMs` the longest wall span the polls SAW the clock stand still, and `frames` the game frames run
 * since the first poll.
 */
const latchClock = (st) => ({ gt: st?.game_time ?? null, dead: st?.dead_frames ?? null, tick: st?.tick ?? null, level: st?.level ?? null });
const framesBetween = (a, b) => Math.max(0, ...[[a.gt, b.gt], [a.dead, b.dead]]
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).map(([x, y]) => y - x));

export function latchWatch({ kind, level, at, status }) {
    const c = latchClock(status);
    return { kind, level, since: at, movedAt: at, waitedMs: 0, polls: 1, moves: 0, stillMs: 0, frames: 0, first: c, last: c, outcome: null };
}

/**
 * One poll of a latch wait (mutates `w`): the game's clock moved iff `game_time` or `dead_frames` changed. A poll
 * that saw it move restarts the still span — however long the wall gap since the poll before (that gap is the page
 * running the game's frames, not the game standing still).
 */
export function observeLatch(w, { at, status }) {
    const c = latchClock(status);
    w.polls += 1;
    const moved = c.gt !== w.last.gt || c.dead !== w.last.dead;
    if (moved) { w.moves += 1; w.movedAt = at; }
    w.last = c;
    w.moved = moved;
    w.frames = framesBetween(w.first, c);
    w.waitedMs = Math.round(at - w.since);
    w.stillMs = Math.max(w.stillMs, Math.round(at - w.movedAt));
    return w;
}

/**
 * ⛓ FREEZE LATCH (§5.89) — the game frames a latch may take: the hold latches on the room's first live frame, so
 * a running game reaches it within the load fade (`LOAD_FADE_FRAMES` = 20 dead frames; an adoption's room is past
 * its fade and latches on the next frame). MEASURED on CI (sweep 39046158999, 845 waits): every arrival latched 19
 * frames after its first poll (2 of 792 at 21), every adoption at 0; the polls' longest still span was 302 ms. The
 * bound is ~3× the worst measured.
 */
export const LATCH_FRAME_BOUND = 60;

/**
 * The latch wait's bound: null while it may wait on, else the failure's reason. ⛓ PROGRESS-AWARE — the wall clock
 * fails a wait only when the polls SAW the game's clock stand still for `stillMs` (a stalled game); a game still
 * running its frames is waited for, however slowly the page runs them (CI run 38994029714: a ~5× slow runner, a
 * first frame in a big room longer than the 15 s the old wall bound gave the whole wait). A game that RUNS but
 * never latches is bounded in its own frames (`LATCH_FRAME_BOUND`): e.g. a freeze that keeps every frame dead.
 */
export function latchExpired(w, { at, stillMs, frameBound = LATCH_FRAME_BOUND }) {
    if (w.frames > frameBound) return `after ${w.frames} game frames (the bound is ${frameBound})`;
    if (!w.moved && at - w.movedAt > stillMs) return `— the game's clock stood still for ${stillMs / 1000} s`;
    return null;
}

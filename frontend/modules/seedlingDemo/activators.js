/**
 * seedlingDemo/activators — buttons, locks and covers, as the game runs them.
 *
 * R2 slice 3. Brief: `CC/docs/plans/seedling-bot-r2-opus-kickoff.md` §9.1.
 *
 * ── Why this is not a crutch ──────────────────────────────────────────
 * Every other relaxation on this ladder is something a later rung has to
 * retire. This one is the opposite: it is a piece of the GAME that the
 * model did not have yet. L71's exit to Dungeon 7 is behind a `Lock` whose
 * button sits directly below it, and opening it needs nothing but standing
 * still — no item, no attack key, no flag. Modelling it adds a mechanic
 * rather than removing one, so nothing later has to undo it.
 *
 * ── The whole state machine, in the game's own order ──────────────────
 * `Button.update` (`Puzzlements/Button.as:26-38`) collides
 * `["Player", "Enemy", "Solid"]` at its own position and sets
 * `activate = anything overlaps that is not a Cover`. Its SETTER
 * (`:40-46`) then calls `activateAll(this, t, activate)`, which walks every
 * `Activators` in the world and copies the flag onto each one sharing its
 * `t`. That runs EVERY TICK, unconditionally — the flag is not latched, it
 * is republished, so it goes false the moment the player steps off.
 *
 * `Lock.activationStep` (`Puzzlements/Lock.as:63-88`) then either fades or
 * restores:
 *
 *     activate  -> alpha > 0 ? alpha -= 0.01 : turnOff()
 *     otherwise -> if (type == normType) alpha = 1
 *                  if (!collideTypes(hitables, x, y)) returnToNormal()
 *
 * ⚠ `Image.alpha` CLAMPS to [0, 1] (`graphics/Image.as:155-158`), so the
 * fade cannot go negative and the count is exact: 100 decrements to reach
 * 0, and `turnOff()` on the tick AFTER that — tick **101** of holding the
 * button. `Cover`'s fade is 0.1 per tick and it tests after decrementing
 * rather than before, so a cover opens on tick **11**. Both are
 * transcribed as repeated subtraction, never as `1 / step`: the R1 pit
 * fall's 20-tick knife-edge came from exactly that difference.
 *
 * ⚠⚠ AND THE RESTORE IS GUARDED BY OCCUPANCY. `returnToNormal()` only
 * fires when NOTHING in `hitables` overlaps the lock — so a lock cannot
 * close on the player standing in it. That is what makes the crossing
 * possible at all, because the button volume and the lock volume are
 * DISJOINT: L71's button is `[116,124) x [181,187)` and its lock is
 * `[112,128) x [160,176)`, so there is no position that touches both. The
 * player has to leave the button and enter the lock in ONE tick, and the
 * lock then holds itself open because they are inside it.
 *
 * Whether the real game agrees is not something this module can settle —
 * see the `l71-button-lock` oracle fixture.
 */

import { presserRecursionGroups, presserRecursionHangsOn, presserRecursionMessage, rectsOverlap } from './levelWorld.js';
import { CONTACT_FIDELITY } from './contactFidelity.js';

export class ActivatorError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ActivatorError';
    }
}

const fail = (message) => { throw new ActivatorError(message); };

/**
 * ⛓ fidelity PRESSERLOOP D2 (`CONTACT_FIDELITY.presserRecursionHang`): the run asked for a frame after the game hung —
 * a publish landed in a group whose setters recurse (`levelWorld.presserRecursionGroups`), and the game runs no later
 * frame. Thrown by `levelRun.advance`; `hang` is the activator state's `presserHang`.
 */
export class PresserRecursionHang extends ActivatorError {
    constructor(message, hang) {
        super(message);
        this.name = 'PresserRecursionHang';
        this.hang = hang;
    }
}

/** The world's recursion groups by `t` (`presserRecursionGroups`), once per built world. */
const RECURSION_GROUPS = new WeakMap();
export function presserRecursionGroupOf(world, t) {
    if (!RECURSION_GROUPS.has(world)) {
        RECURSION_GROUPS.set(world, new Map(presserRecursionGroups(world).map((g) => [g.t, g])));
    }
    return RECURSION_GROUPS.get(world).get(t) ?? null;
}

/**
 * ⛓ fidelity PRESSERLOOP D2: a publish of `value` into group `t` by `by` — does the game hang on it? If so the state
 * is marked (`state.presserHang`, the first one kept) and the answer is true; the caller then does nothing the
 * throwing setter's frame would not have reached. ON only (the callers test the key).
 */
export function markPresserHang(state, world, t, value, by) {
    const g = presserRecursionGroupOf(world, t);
    if (!presserRecursionHangsOn(g, value)) return false;
    state.presserHang ??= {
        level: world.level, group: t, by, value,
        message: presserRecursionMessage(`level ${world.level}`, g, `${by} publishes ${value} into it`),
    };
    return true;
}

/**
 * ⛓ fidelity BUTTONROOMCLEAR D2 (`CONTACT_FIDELITY.publishedButtonRoomSetter`, ON only): the groups holding a
 * `room == -1`, flip-1 ButtonRoom — the ones whose setter answers a published TRUE with a FALSE to every other
 * `Activators` of `t` (`ButtonRoom.as:75-90`). Every responder class is added after every ButtonRoom
 * (`Game.as:2341-2419`, by type) and `World.addUpdate` prepends, so in `getClass` order each responder takes the true
 * and then the false: it ends the frame false, and reads false at its own update (it updates before the pressers). A
 * `FallRock`'s setter acts on the true itself (`fall()`), so it still falls. Once per built world.
 */
const FLIP_ANSWER_GROUPS = new WeakMap();
export function flipAnswerGroups(world) {
    let s = FLIP_ANSWER_GROUPS.get(world);
    if (s) return s;
    s = new Set();
    for (const p of world.pressers ?? []) if (p.tag === 'buttonroom' && !(p.room >= 0) && p.flip) s.add(p.t);
    FLIP_ANSWER_GROUPS.set(world, s);
    return s;
}

/** ⛓ BUTTONROOMCLEAR (ON only): does presser `p` publish TRUE into its group (a Button, a local flip-0 ButtonRoom)? */
const publishesTrue = (p) => p.tag === 'button' || (p.tag === 'buttonroom' && !(p.room >= 0) && !p.flip);

/**
 * ⛓ BUTTONROOMCLEAR (ON only): a TRUE published into `group` by a caller the step does not see (a rope pull, the
 * wand's sweep, a build's `check()`), queued for the level's next `stepActivators`, which runs the reached
 * ButtonRooms' setters (`publishedButtonRoomWrites`). `by` names the publisher (its id, or the sweep).
 */
export function queuePublishedTrue(state, group, by) {
    (state.publishedTrue ??= []).push({ group, by });
}

/**
 * ⛓ BUTTONROOMCLEAR (ON only): the ButtonRooms of `group` a TRUE published by `by` reaches, run as their own press
 * runs (`ButtonRoom.as:67-98`, the whole body inside `if (a)`): the cross-room write (`room >= 0`, `:91-94`) and the
 * own-tag clear (`:96`), as one `roomwrite` each, ONCE PER VISIT (`state.roomWritten`, the press's own ledger). The
 * order is `getClass`'s — the REVERSE of the XML order within the `buttonroom` loop — so two writes to one slot land
 * as the game's (measured, `btn-brx0-then-brx1`). A local flip-0 one is not run: its true answer recurses (the
 * `presserRecursionHang` family, refused there by name). A flip-1 one's false answer is the `flipAnswerGroups` half.
 */
export function publishedButtonRoomWrites(state, world, group, by, events) {
    const brs = (world.pressers ?? []).filter((p) => p.tag === 'buttonroom' && p.t === group);
    for (let i = brs.length - 1; i >= 0; i--) {
        const p = brs[i];
        const id = `${p.tag}@${p.x},${p.y}`;
        if (id === by || state.roomWritten.has(id)) continue;
        if (!(p.room >= 0) && !p.flip) continue;
        state.roomWritten.add(id);
        events.push({ kind: 'roomwrite', id, presser: p, writes: crossRoomWrites(p), publish: localPublish(p), publishedBy: by });
    }
}

/**
 * How each responder class answers `activate`.
 *
 * `step` is the per-tick alpha decrement and `opensOn` is the tick of
 * continuous activation at which it stops being solid — derived here from
 * the AS3 rather than hard-coded, so the two cannot drift apart.
 *
 * ⚠ `RockLock` is an Activator and is NOT here. Its `set activate` override
 * does nothing but play a sound and store the flag (`RockLock.as:40-47`) —
 * it opens on an ITEM, which is R5. `Pulser` is likewise absent: it is
 * `type = "Solid"` unconditionally and `activate` only drives its radius
 * animation. Listing them here would model an opening that does not exist.
 *
 * ⚠ `BossLock` used to be in that sentence and is not any more: R4 is the
 * first rung whose walk can hold a `BossKey`, so its opening stopped being
 * hypothetical. It is in `KEY_RESPONDERS` below rather than here, because
 * its fade is not a `Lock`'s.
 */
export const RESPONDERS = Object.freeze({
    lock: { as3: 'Lock', fade: 0.01, guard: 'occupancy', src: 'Puzzlements/Lock.as:63-104' },
    wandlock: { as3: 'WandLock', fade: 0.01, guard: 'occupancy', src: 'Puzzlements/Lock.as:63-104' },
    shieldlock: { as3: 'ShieldLock', fade: 0.01, guard: 'occupancy', src: 'Puzzlements/Lock.as:63-104' },
    shieldlocknorm: { as3: 'ShieldLock', fade: 0.01, guard: 'occupancy', src: 'Puzzlements/Lock.as:63-104' },
    grasslock: { as3: 'GrassLock', fade: 0.01, guard: 'occupancy', src: 'Puzzlements/Lock.as:63-104' },
    cover: { as3: 'Cover', fade: 0.1, guard: 'occupancy-unless-chest', src: 'Puzzlements/Cover.as:37-73' },
});

/** The two classes that PRESS. Both are `Activators` with a `t`. */
export const PRESSERS = Object.freeze({
    button: { as3: 'Button', src: 'Puzzlements/Button.as:26-46' },
    buttonroom: { as3: 'ButtonRoom', src: 'Puzzlements/ButtonRoom.as:60-99' },
});

/**
 * ── THE RESPONDERS THAT PRESS THEMSELVES (R3) ─────────────────────────
 *
 * A `ShieldLock` has no button. `ShieldLock.update`
 * (`Puzzlements/ShieldLock.as:30-41`) is the whole mechanic:
 *
 *     p = collide("Player", x - 1, y) as Player;
 *     if (p && !activate && ((hasDarkShield && shieldType == 1)
 *                         || (hasShield    && shieldType == 0))) {
 *         p.y = y - originY + 7;
 *         p.directionFace = 0;
 *         p.receiveInput = false;
 *         activate = true;
 *     }
 *     activationStep();
 *
 * Three things follow, and each of them is a way the button model above
 * would have been wrong here:
 *
 * 1. **`activate` LATCHES.** `ShieldLock` forces `tSet = -2`
 *    (`ShieldLock.as:26` — R2's FORCED_TSET finding), so no `Button`'s
 *    `activateAll` ever republishes the flag and nothing sets it false.
 *    The button arm's every-tick republication, and with it the occupancy
 *    restore, is dead code for this class: once touched, the fade runs to
 *    completion whatever the player does, and the lock never closes again.
 * 2. **It WRITES THE PLAYER'S POSITION and REFUSES INPUT.** The fade is
 *    ordinary — the same 0.01 per tick as any other `Lock`, so
 *    `opensOnTick` still answers 101 — but the player cannot act for the
 *    duration. That window is the caller's problem (`levelRun`), so this
 *    module REPORTS it rather than pretending the fade is the whole story.
 * 3. **⚠ `turnOff()` RESTORES INPUT ONLY `if (p)`** — and `p` is
 *    re-collided every tick, so a player who has drifted out of the check
 *    rect by the time the fade ends is refused input FOREVER. That is a
 *    real terminal state in the game, not a modelling gap, and it is why
 *    the turn-off event carries whether the player was still there.
 *
 * ⚠ `directionFace` is deliberately absent: it selects a sprite row and
 * nothing in the observation stream can see it.
 */
/**
 * ⛓⛓⛓ R9 SLICE 12d″ — **THE PROBE, WHICH IS THE ONLY THING THAT KNOWS WHICH
 * SIDE A TOUCH IS APPROACHED FROM.**
 *
 * `ShieldLock.update` does not test the player against its OWN rect. It
 * shifts its mask one pixel and tests THAT: `collide("Player", x - 1, y)`
 * (`Puzzlements/ShieldLock.as:32`). The offset is not decoration — the lock
 * body is SOLID, so the only air the shifted mask adds is the one-pixel
 * column on the side the shift points at, and that column is the entire
 * approach. `levelWorld.js` already builds the geometry from the same fact
 * (the `shieldlock*` class rows carry `hazard.dx = -1`, which is why
 * `touchRect` is `rect` shifted west); what was missing is the DIRECTION as
 * something a consumer can read, rather than a difference it would have to
 * re-derive from two rects.
 *
 * ⛔ AND THE CONSUMER THAT NEEDED IT WAS GETTING IT WRONG. R9 §31.7 measured
 * `execTouch` choosing its lean by the dominant axis to the lock's CENTRE —
 * `|dx| >= |dy|` — and at L20's derived stance `(168,24)` against target
 * `(176,16)` that comparison is `|+8.00| - |-8.00| = 0.00`: an EXACT TIE
 * decided by the `>=`, with a drive tolerance of 1.0 px scattering arrivals
 * across it. Three of six measured builds fell one way and two the other,
 * and the wrong way is FATAL rather than slow (a lean of `up` walks the
 * player north into the wall and `x` never closes, because a western probe
 * is a western approach). The cure is not a wider margin — it is to have no
 * comparison at all, which is what a transcribed probe gives.
 *
 * The offset is stored as the AS3 writes it, and `touchApproachKey` negates
 * it: the player stands on the side the probe reaches toward and walks back
 * INTO the body.
 */
const WEST_PROBE = Object.freeze({
    dx: -1,
    dy: 0,
    as3: 'collide("Player", x - 1, y)',
    src: 'Puzzlements/ShieldLock.as:32',
});

export const TOUCH_RESPONDERS = Object.freeze({
    shieldlock: { as3: 'ShieldLock', src: 'Puzzlements/ShieldLock.as:30-51', probe: WEST_PROBE },
    shieldlocknorm: { as3: 'ShieldLock', src: 'Puzzlements/ShieldLock.as:30-51', probe: WEST_PROBE },
});

/**
 * The key a touch approach LEANS ON, derived from the responder's own probe.
 *
 * ⛔ `null` IS AN ANSWER AND IT MEANS "REFUSE", never "guess". Three shapes
 * come back null, and the caller must name the class rather than fall back to
 * a dominant axis — the fallback IS the defect this function exists to
 * remove:
 *
 * 1. **NO TRANSCRIBED PROBE.** A tag that is not a touch responder, or one
 *    whose row was added without reading its AS3.
 * 2. **A CENTRED PROBE** (`dx == 0 && dy == 0`). `Whirlpool.as:61` is the
 *    game's one example — `collide("Player", x, y)`, its own rect. A centred
 *    probe adds NO air on any side and therefore names no side; a class like
 *    that is approached from wherever it is reachable and the question this
 *    function answers does not arise. (It is also not solid and not an
 *    activator, so it has no row here — the arm is transcribed for the reader,
 *    not for a caller.)
 * 3. **A DIAGONAL PROBE.** The game has none; a lean is one key by
 *    construction and inventing an order for two would be a policy nobody
 *    reviewed.
 *
 * ⚠ `PushableBlock.as:39-54` probes all FOUR faces and is deliberately not a
 * touch responder: which side is approached there is chosen by the PUSH
 * DIRECTION the planner picks, not by the class, and that is `execShove`'s
 * question.
 */
export function approachKeyFromProbe(probe) {
    if (!probe) return null;
    if (probe.dx !== 0 && probe.dy !== 0) return null;
    if (probe.dx !== 0) return probe.dx < 0 ? 'right' : 'left';
    if (probe.dy !== 0) return probe.dy < 0 ? 'down' : 'up';
    return null;
}

/**
 * ⛓ The same answer asked of a TAG. Split from the arithmetic above so the
 * derivation can be exercised on the directions the game does not currently
 * have — a table with two rows, both west, would otherwise let three of the
 * four arms and both null arms go unmeasured.
 */
export function touchApproachKey(tag) {
    return approachKeyFromProbe(TOUCH_RESPONDERS[tag]?.probe);
}

/**
 * ── THE RESPONDERS THAT OPEN ON A KEY (R4) ────────────────────────────
 *
 * `BossLock.update` (`Puzzlements/BossLock.as:59-88`) is the whole mechanic,
 * and it is a third shape rather than a variant of the two above:
 *
 *     var p = FP.world.collideLine("Player", <a one-pixel line beneath me>);
 *     if (p && Player.hasKey(keyType)) activate = true;
 *     if (activate) {
 *         if (keyTimer > 0) keyTimer--;
 *         else { scale += 0.05; alpha -= 0.05;
 *                if (alpha <= 0 && type != "") {
 *                    type = ""; alpha = 0; Game.setPersistence(tag, false); } }
 *     } else if (type != normType) {
 *         type = normType; alpha = 1; Game.setPersistence(tag, true); }
 *
 * Four things follow, and three of them are ways the other two families
 * would have been wrong here:
 *
 * 1. **THE GATE IS A SAVE-FILE BOOLEAN, not an item property.**
 *    `Player.hasKey(i)` reads `Main.SAVE_FILE.data.hasKey[i]`, which
 *    `BossKey.removed()` writes and which is not one of the fourteen
 *    properties `botStatus.items` reports. So the run carries it as its own
 *    set and this module is told, exactly as it is told the inventory.
 * 2. **`activate` LATCHES, by absence.** `tSet` is forced to -1 by the
 *    ctor, so no `Button.activateAll` republishes the flag, and nothing else
 *    in the extract writes it — which makes the `else if (type != normType)`
 *    re-close arm unreachable after the first touch. It is transcribed
 *    anyway (`reclose` below) so the claim is a reading of the code rather
 *    than a silence, and a rung that finds a writer re-opens it here.
 * 3. **THE FADE IS NOT A `Lock`'S.** Sixty ticks of `keyTimer` and then
 *    `alpha -= 0.05` — twenty more — so it opens on tick **80** of
 *    continuous activation against a Lock's 101. `opensOnKeyTick` runs the
 *    subtraction rather than dividing, for the reason `opensOnTick` does.
 * 4. **NO POSITION WRITE AND NO INPUT REFUSAL.** Unlike a ShieldLock, a
 *    BossLock does nothing to the player at all: the walk is free for the
 *    whole window, which is why this needs no event channel.
 *
 * ⚠ `Image.alpha` CLAMPS to [0,1] for a `Lock`, and `BossLock` does its own
 * arithmetic on a plain `Number` field instead — so the value really does go
 * NEGATIVE (-3.19e-16 on the twentieth decrement, which is what makes the
 * `<= 0` test fire on 20 rather than 21). Do not clamp it.
 */
export const KEY_RESPONDERS = Object.freeze({
    bosslock: {
        as3: 'BossLock',
        fade: 0.05,
        keyTimer: 60,
        src: 'Puzzlements/BossLock.as:59-88',
        // The arm that cannot run once `activate` is true — see note 2.
        reclose: 'unreachable: nothing in the extract sets BossLock.activate false',
    },
});

/** `Image.alpha`'s setter clamps — graphics/Image.as:155-158. */
const clampAlpha = (v) => (v < 0 ? 0 : (v > 1 ? 1 : v));

/**
 * How many ticks of continuous activation a responder needs before it
 * stops being solid. Computed by running the fade, because the answer is a
 * float question and reading it off `1 / fade` gives 100 for the lock and
 * 10 for the cover — one of which is wrong.
 */
/**
 * ⛓⛓ seedling-fidelity-p4hfix — `RockLock.update`'s fade (`Puzzlements/RockLock.as:56-67`), for the one publisher that
 * reaches a RockLock: the Owl's death arm, `Button.activateAll(null, 0, true)` (`Enemies/FinalBoss.as:224 (p4h; :218 at p4g)`).
 *
 *     if (activate) { if (alpha > 0) { alpha -= 0.01; if (alpha <= 0) { type = ""; alpha = 0; setPersistence(tag, false); } } }
 *
 * Decrement THEN test, in the same update (unlike `Lock`'s `activationStep`, whose zero is seen one update later), and
 * through `Image.alpha`'s clamp. `s` is the activator-state row (`{alpha, open, held}`); returns true on the update that
 * turns it off. There is no occupancy guard and no re-close while `activate` holds: the `else if` (`:69-74`) is the
 * inactive arm.
 */
export const ROCK_LOCK_FADE = 0.01;
export function rockLockFadeStep(s) {
    if (s.open || !(s.alpha > 0)) return false;
    s.alpha = clampAlpha(s.alpha - ROCK_LOCK_FADE);
    s.held += 1;
    if (s.alpha <= 0) {
        s.alpha = 0;
        s.open = true;
        return true;
    }
    return false;
}

export function opensOnTick(fade) {
    let alpha = 1;
    if (fade === 0.1) {
        // Cover: decrement THEN test, with no `alpha > 0` guard.
        for (let tick = 1; tick <= 1000; tick++) {
            alpha = clampAlpha(alpha - fade);
            if (alpha <= 0) return tick;
        }
    } else {
        // Lock: test `alpha > 0` FIRST, so `turnOff` lands one tick later.
        for (let tick = 1; tick <= 1000; tick++) {
            if (alpha > 0) alpha = clampAlpha(alpha - fade);
            else return tick;
        }
    }
    return fail(`a fade of ${fade} never opens`);
}

/**
 * The same question for a KEY responder, and the answer is not the same
 * number: `keyTimer` ticks run FIRST and the first of them shares the frame
 * that latched `activate`, so the count is `keyTimer + <fade ticks>`.
 *
 * ⚠ NO CLAMP, and the float is the whole reason this is computed rather
 * than written down. `BossLock` decrements a bare `Number`, so after twenty
 * subtractions of 0.05 the value is -3.19e-16 — `<= 0` and therefore OPEN.
 * A clamped or rounded version answers 21.
 */
export function opensOnKeyTick(keyTimer, fade) {
    let alpha = 1;
    let timer = keyTimer;
    for (let tick = 1; tick <= 1000; tick++) {
        if (timer > 0) timer--;
        else {
            alpha -= fade;
            if (alpha <= 0) return tick;
        }
    }
    return fail(`a key fade of ${fade} after ${keyTimer} ticks never opens`);
}

/**
 * `World.collideLine("Player", ...)` against the player's box, for the
 * horizontal one-pixel line a `BossLock` walks beneath itself.
 *
 * ⚠ AN INTEGER POINT TEST, not a rect overlap. `collideLine`'s raycast is
 * `while (x < toX)` at precision 1 with the end-point check skipped, and
 * `Entity.collidePoint` is `pX >= x - originX && pX < x - originX + width`.
 * So the question is "does the box CONTAIN one of the integer probes", and
 * a rect overlap would also answer yes for a box that straddles the last
 * probe without containing it — half a pixel of over-permission in the one
 * mechanic whose false positive is a persistence write.
 */
export function keyLineTouches(box, line) {
    if (!(box.y <= line.y && line.y < box.bottom)) return false;
    const first = Math.max(line.x0, Math.ceil(box.x));
    // `box.right` is exclusive, so the last legal integer is one below it —
    // and `Math.ceil(r) - 1` is that for a non-integer `r` too.
    const last = Math.min(line.x1, Math.ceil(box.right) - 1);
    return first <= last;
}

/**
 * Per-level activator state. One entry per responder, keyed by the id
 * `levelWorld` gave it.
 *
 * `open` is the modelled `type == ""`. It starts false because every
 * responder assigns `type = normType` in its constructor.
 */
/**
 * ⛓ R5 slice 5 step 2: THE CROSS-ROOM WRITES THIS VISIT HAS ALREADY MADE.
 *
 * A `ButtonRoom` with `room >= 0` writes persistence into ANOTHER level and
 * clears its own tag here. `set activate` is `if (a) { ... }` with no
 * already-pressed guard, so the game re-writes both flags on every tick the
 * button is held — and both writes are idempotent, so what the LEDGER sees
 * is one entry each. This set is that de-duplication, per level visit.
 *
 * ⚠ PER VISIT, like every other member of this family. `check()` recomputes
 * `_active = !checkPersistence(tag)` on the next `new Game`, so a button
 * whose own tag is now false boots ALREADY PRESSED and fires the setter
 * again at build time — the same two writes, the same values. The run banks
 * the clears, so the rebuild is a no-op it does not need to re-derive.
 */
export function crossRoomWrites(presser) {
    if (presser?.tag !== 'buttonroom') return [];
    // `persist = _active` (true on a press), flipped by `flip`.
    const persist = presser.flip ? false : true;
    const out = [];
    if (presser.room >= 0) {
        // The write is keyed on the TSET, in the named room —
        // `ButtonRoom.as:93`.
        out.push({ level: presser.room, tag: presser.t, value: persist, which: 'room' });
    }
    // ⛔⛔ R5 SLICE 7: `Game.setPersistence(tag, !activate)` IS OUTSIDE THE
    // `room` BRANCH — `ButtonRoom.as:95`, one line below the closing brace
    // of the `if (room == -1) … else …`. So a LOCAL-publish button writes
    // its own tag exactly as a cross-room one does, and this function used
    // to return an empty array for it: `if (!(presser.room >= 0)) return []`
    // dropped the write and the publish together.
    //
    // ⚠ IT MATTERS BEYOND TIDINESS. Seven `room = -1` buttonrooms exist and
    // THREE OF THEM ARE L40's — the room step 2 threads — where the publish
    // is the entire opening mechanic: `buttonroom@272,208` latches three
    // `WandLock`s AND a `BossLock` open by being walked over. The brief's
    // "the cross-room machinery from slice 5 covers them" was not true.
    if (presser.persistTag >= 0) {
        out.push({ level: null, tag: presser.persistTag, value: false, which: 'own' });
    }
    return out;
}

/**
 * ⛓ THE LOCAL PUBLISH — `ButtonRoom.as:79-91`, the `room == -1` arm.
 *
 * It walks every `Activators` sharing `t` and assigns `activate = persist`
 * DIRECTLY, outside the per-tick republication a `Button` does. And the
 * setter's whole body is behind `if (a)` with the author's own comment —
 * *"Can't be reset to false!!"* — so once pressed it never un-presses:
 * the group is LATCHED, and walking off it changes nothing.
 *
 * That is a third activation shape after the button's republication and
 * the touch/key latches, and it is the one that opens L40.
 *
 * @returns {?object} `{group, value}`, or null when the presser has no
 *   local arm.
 */
export function localPublish(presser) {
    if (presser?.tag !== 'buttonroom' || presser.room >= 0) return null;
    return { group: presser.t, value: presser.flip ? false : true };
}

/**
 * ⛓⛓ THE ROPE PUBLISH — `Puzzlements/RopeStart.as:79-91`, R5 slice 10.
 *
 * A FOURTH activation shape, and the one the shaft refutation turned on.
 *
 * ```
 *   override public function set activate(a:Boolean):void
 *   {
 *       _active = a;
 *       var v:Vector.<Activators> = new Vector.<Activators>();
 *       FP.world.getClass(Activators, v);
 *       for (var i:int = 0; i < v.length; i++)
 *           if (v[i] != this && v[i].t == t) v[i].activate = activate;
 *   }
 * ```
 *
 * ⚠⚠ **FIRST, THE SCOPE CHECK, BECAUSE IT COULD HAVE BEEN MUCH WIDER.**
 * `Activators.as:20-23`'s base setter is `_active = a` and nothing else, so
 * **the broadcast is ROPE-SPECIFIC and not base behaviour**. Thirteen
 * classes extend `Activators` and ten override the setter; only
 * `RopeStart`'s republishes. If it had been in the base, the model's
 * activation semantics would have been wrong in every level with a group,
 * not in this room — so the check ran before anything was transcribed.
 *
 * ⛓ **IT IS A LATCH BY CONSTRUCTION, NOT BY A GUARD.** `hit()` is the only
 * caller and its whole body is `if (!activate)`, so `a` is only ever TRUE
 * and nothing ever republishes the group as false. That makes it the same
 * SHAPE as a `room = -1` ButtonRoom's local publish — which is why the two
 * share `state.latched` rather than getting a second map that consumers
 * would have to remember to read.
 *
 * ⚠ **WHAT IT REACHES IS PER-CLASS, AND TWO OF THE THREE MEMBERS IN L39 DO
 * SOMETHING.** The setter it calls is the TARGET's own override:
 * `Pulser` starts cycling, `Cover`/`Lock` fade, and — the one four slices
 * of audit missed — **`FallRock.set activate` calls `fall()`**, which
 * writes its own persistence tag, freezes the game for ~197 frames and
 * drops a 16x16 solid. See `fallRock.js` and `r5Totem.GROUP_6`.
 *
 * @returns {?{group: number, value: true}} null for a rope with no group
 */
export function ropePublish(rope) {
    if (rope?.as3 !== 'RopeStart' && rope?.tag !== 'rope') return null;
    const group = rope.t;
    if (!(group >= 0)) return null;
    // `hit()` cannot publish false: `if (!activate) { … activate = true … }`.
    return { group, value: true };
}

/**
 * ⛓⛓⛓ SWIM T3 — **THE RESPONDER A BUTTON DROPS**, a fifth activation shape,
 * and the one L29's Green Key sits behind.
 *
 * `FallRock` is an `Activators` with a `t` (`Scenery/FallRock.as:14,33`), so
 * `Button.activateAll` reaches it exactly as it reaches a `Lock` — and its
 * `set activate` override (`:111-118`) is `if (a && !_active) { fall(); … }`.
 * So a Button standing on group `t` publishes TRUE to every rock sharing it,
 * and the rock FALLS. Two rooms pair a local button with a rock of its own
 * group (a census over all 116, `FALL_RESPONDER_ROOMS`), and in both the
 * button is the tile directly beside the rock's cell:
 *
 *   · L29 `button@112,128` below `fallrock@112,112` — the one-column way
 *     north to `bosskey@112,64`. Pressed from the south, the rock lands in
 *     the corridor the walk still needs: a TRAP, not an opener.
 *   · L74 `button@288,128` above `fallrock@288,144` — the mirror.
 *
 * ⚠ IT IS NOT A `RESPONDERS` ROW, and the reason is the sign. Every row there
 * is SOLID until published and passable after; a rock is passable (parked at
 * `y = -16`, `type = ""`) until published and SOLID after. Put in
 * `world.activators`, a shut rock would be a wall from tick 0 and `stepActivators`
 * would fade it open — the exact inverse. So it keeps `world.fallRocks` (R5
 * slice 10's roster) and is named here as a responder of its GROUP, which is
 * the question `groupResponders` answers for every lane at once.
 *
 * ⚠ `fallrocklarge` IS DELIBERATELY ABSENT. Its setter is the same shape, but
 * the run's rock state is `createFallRock`'s 16x16 box and a large rock is
 * 32x32; no local button shares a group with one (L82's button is t=1, its
 * rock t=0; L32 has no presser), so listing it would price a geometry the run
 * does not build.
 */
export const FALL_RESPONDERS = Object.freeze({
    fallrock: {
        as3: 'FallRock',
        effect: 'fall',
        // What the publication leaves behind: a Solid at the rock's own cell.
        landsAs: 'Solid',
        // `if (a && !_active)` — a false publication is not a write, and a
        // rock that fell stays fallen whatever the button does next.
        latch: 'fall() once; a false publication does nothing',
        src: 'Scenery/FallRock.as:103-118 (fall, set activate)',
    },
});

/** The rooms `FALL_RESPONDERS` answers in, measured over the map (T3 census). */
export const FALL_RESPONDER_ROOMS = Object.freeze({
    29: Object.freeze({ presser: 'button@112,128', rock: 'fallrock@112,112', group: 0, tag: 0 }),
    74: Object.freeze({ presser: 'button@288,128', rock: 'fallrock@288,144', group: 0, tag: 2 }),
});

/**
 * Every responder of group `t` in `world`, across the four lanes a group can
 * reach: the fade family (`activators`), the pulsers, the arrow traps and the
 * rocks. `[{id, lane}]`, in lane order then roster order.
 *
 * ⚠ A LANE IS A DIFFERENT OBSERVABLE, not a different spelling. A `lock` opens,
 * a `pulser` starts hitting, a trap starts (or stops) firing, a rock LANDS — so
 * a caller asking "does anything answer this press?" wants all four, and a
 * caller asking "what does the press DO?" must branch on `lane`.
 */
export function groupResponders(world, t) {
    const out = [];
    for (const a of world.activators ?? []) if (a.t === t) out.push({ id: a.id, lane: 'activator' });
    for (const p of world.pulsers ?? []) if (p.t === t) out.push({ id: p.id, lane: 'pulser' });
    for (const a of world.arrowTraps ?? []) if (a.t === t) out.push({ id: a.id, lane: 'arrowtrap' });
    for (const r of world.fallRocks ?? []) {
        if (r.t === t && FALL_RESPONDERS[r.tag]) out.push({ id: r.id, lane: 'fallrock' });
    }
    return out;
}

/**
 * The rocks a presser overlap PUBLISHES TRUE to this tick — `[rock]` from
 * `world.fallRocks`.
 *
 * Two presser shapes publish locally: a `Button` (`activateAll(this, t, v)`,
 * every tick, on any `["Player","Enemy","Solid"]` overlap) and a `room = -1`
 * `ButtonRoom` whose `localPublish` is TRUE. A cross-room `ButtonRoom`
 * publishes to NOTHING here (`crossRoomWrites`), and a `flip` one publishes
 * FALSE, which a rock ignores.
 *
 * ⚠ LIVENESS IS THE CALLER'S. A rock that already fell is still in the roster
 * — `_active` is true and a second publication is a no-op — so the run filters
 * by its own rock state; this answers only "which rocks did the press reach".
 */
export function fallRocksArmedBy(world, playerBox, movingSolids = []) {
    const groups = new Set();
    for (const p of world.pressers ?? []) {
        const hit = rectsOverlap(playerBox, p.rect)
            || movingSolids.some((s) => rectsOverlap(s.rect, p.rect));
        if (!hit) continue;
        if (p.tag === 'button') groups.add(p.t);
        else {
            const pub = localPublish(p);
            if (pub && pub.value) groups.add(pub.group);
        }
    }
    if (groups.size === 0) return [];
    return (world.fallRocks ?? []).filter((r) => groups.has(r.t) && FALL_RESPONDERS[r.tag]);
}

export function createActivatorState(world) {
    const byId = new Map();
    for (const a of world.activators) {
        // `touched` is the LATCHED `activate` of a touch responder — see
        // TOUCH_RESPONDERS. It is a separate field rather than a reuse of
        // `held` because `held` counts CONTINUOUS ticks and resets, which is
        // the opposite of a latch.
        byId.set(a.id, { alpha: 1, open: false, held: 0, touched: false });
    }
    // The cross-room presser ids whose write this visit has already made,
    // and the groups a `room = -1` press has LATCHED open (see
    // `localPublish` — the setter cannot be reset to false).
    const state = { byId, level: world.level, roomWritten: new Set(), latched: new Map() };
    for (const p of world.pressers ?? []) bootPress(state, p, world);
    return state;
}

/**
 * ⛓⛓⛓ SEEDLING FIDELITY F6 (I03) — A `ButtonRoom` THAT BOOTS PRESSED.
 *
 * `ButtonRoom.check()` (`Puzzlements/ButtonRoom.as:40-50`) is
 *
 *     _active = !Game.checkPersistence(tag);
 *     activate = _active;
 *
 * and `Game.update`'s first frame runs `check()` on every entity before any
 * `update()` (`Game.as:871-879`). So a button whose own tag is cleared calls
 * its setter with `true` at build — the same setter a press calls (`:67-98`):
 *
 *   - `room == -1`: every `Activators` sharing `t` gets `activate = persist`.
 *     With `flip = 0` that is TRUE, and nothing can set it false again (the
 *     setter's whole body is `if (a)`): the group is LATCHED from the build,
 *     so a `Lock` in it runs `activationStep`'s fade from its first update —
 *     101 updates to `turnOff()`, exactly as if the button had been pressed on
 *     the first live tick. `flip = 1` publishes FALSE, which latches nothing.
 *   - `room >= 0`: `Game.setPersistence(t, persist, room)`. Re-written, not
 *     newly written: the button's own tag is cleared only because the same
 *     setter already wrote that flag, and a `flip = 1` write is a CLEAR that
 *     nothing in the four vanilla targets writes back. A `flip = 0` one would
 *     write TRUE over whatever the target holds now — a state this model does
 *     not carry across levels — so it is REFUSED by name. None exists in the
 *     extract (`L38→39`, `L38→37`, `L61→63`, `L63→62` are all `flip = 1`).
 *   - `Game.setPersistence(tag, !activate)`: the button's own tag, cleared
 *     again — already cleared.
 *
 * ⚠ THE PRESSER IS MARKED WRITTEN, so the run's first press of it this visit
 * emits no second `roomwrite`: the game's setter fires again on that press,
 * but every write is a re-write of a value it already holds.
 *
 * ⛓⛓ AND THE GROUP IS ONE FADE STEP IN AT CREATION — MEASURED, `f6-l20-reentry`.
 * The game's first `update()` of a new world runs in the frame that records
 * the arrival observation (a boot's tick 0, a walk-in's transition tick), and
 * a `Lock` updates before the Player, so its first `alpha -= 0.01` is in that
 * frame. The model's first `stepActivators` for the new world is one tick
 * later: on a transition tick `levelRun` still steps the level being LEFT, and
 * a boot has no movement tick 0. A press by the player cannot tell — nothing
 * is pressed before the first live tick — but a group latched by `check()` is
 * active from the build, so the model starts it one update in. Uncredited, the
 * model opened `lock@32,80` on t109 and the game on t108. Applied to the fade
 * rows (`RESPONDERS`); a `Pulser` or `ArrowTrap` in a latched group reads
 * `state.latched` from the run's next tick and is one update behind the game
 * the same way — unwitnessed (no committed or witness tape boots one).
 */
function bootPress(state, p, world) {
    if (p.tag !== 'buttonroom' || p.bootPressed !== true) return;
    if (p.room >= 0 && !p.flip) {
        fail(`level ${state.level}: buttonroom@${p.x},${p.y} boots PRESSED (its tag ${p.persistTag} `
            + `is cleared) and is a cross-room button with flip = 0, so \`check()\` re-runs `
            + `\`Game.setPersistence(${p.t}, true, ${p.room})\` — a TRUE written over whatever level `
            + `${p.room} holds now, which this model does not carry across levels. Refused by name `
            + 'rather than assumed idempotent; no vanilla ButtonRoom has this shape.');
    }
    state.roomWritten.add(`${p.tag}@${p.x},${p.y}`);
    const publish = localPublish(p);
    if (!publish || !publish.value) return;
    latchAtBuild(state, publish.group, world);
}

/**
 * ⛓⛓ A GROUP LATCHED BY A `check()` — the ONE latch-at-build, shared by every
 * publisher that re-publishes on a new `Game`'s first frame: a pressed
 * `ButtonRoom` (`bootPress`, F6) and a pulled `RopeStart` (F7,
 * `levelRun.bootPulledRopes`). Both setters assign `activate = true` to every
 * `Activators` sharing `t` before any `update()` runs, so both latch the group
 * and both start its fade rows ONE UPDATE IN (the arrival-frame credit
 * `bootPress`'s docblock measured, `f6-l20-reentry`).
 *
 * ⚠ A group already latched is not credited twice: the game's second
 * `activate = true` is a re-assignment, and the fade itself lives in `update()`.
 *
 * @returns {boolean} true when this call latched the group
 */
export function latchAtBuild(state, group, world) {
    // ⛓ BUTTONROOMCLEAR (OFF never read): the build's true reaches the group's ButtonRooms (their setters run at the
    // first step); a flip-1 one answers false, so nothing latches and no fade starts.
    if (CONTACT_FIDELITY.publishedButtonRoomSetter) {
        queuePublishedTrue(state, group, 'check()');
        if (flipAnswerGroups(world).has(group)) return false;
    }
    if (state.latched.get(group) === true) return false;
    state.latched.set(group, true);
    for (const a of world.activators) {
        if (a.t !== group || !RESPONDERS[a.tag] || TOUCH_RESPONDERS[a.tag] || KEY_RESPONDERS[a.tag]) continue;
        const s = state.byId.get(a.id);
        s.alpha = clampAlpha(s.alpha - RESPONDERS[a.tag].fade);
        if (RESPONDERS[a.tag].fade === 0.1 && s.alpha <= 0) s.open = true;
        s.held += 1;
    }
    return true;
}

/**
 * Which groups are pressed, given where the player is and what SOLIDS are
 * standing on things.
 *
 * ⛓ R5 SLICE 6: THE SECOND PRESSER IS REAL AND IT IS A BLOCK. The game's
 * `hitables` is `["Player", "Enemy", "Solid"]` and this docblock has said
 * since R2 that "a pushed block holds a button down too — and that is the
 * intended solution to more than one room". L39 is that room three times
 * over, so `movingSolids` now carries the boxes of anything the RUN moves
 * (the `pushables` state's rects) and a block on a button presses it.
 *
 * ⛓⛓⛓ R5 SLICE 15: THE THIRD PRESSER IS A CRUSHER, AND IT IS WHAT SOLVES
 * L41. `Crusher` is `type = "Solid"` and it moves ON ITS OWN, so it reaches
 * this list through `movingSolids` exactly as a pushed block does — and the
 * game's own exclusion list is `Cover` only, so nothing stops it. In L41
 * three baits walk it onto `button@248,232`, where it holds `cover@112,128`
 * open FOREVER; the cover is the only push stance the room's one block has,
 * and that block is the only Solid that can reach the wandlock's button.
 * ⇒ a room whose two locks each need a Solid on a button, one block, and the
 * block behind the first lock — solved by making the obstacle the machine.
 *
 * ⚠ STILL NOT ENEMIES. `hitables[1]` is `"Enemy"` and no enemy is modelled
 * as a mover, so an enemy standing on a button is invisible here. That is
 * the same boundary R2 named, narrowed by one term rather than closed, and
 * it is unchanged in the safe direction: the model reports a group SHUT
 * that the game may hold open, which shows up as a walk that waits rather
 * than a walk that walks through a solid.
 *
 * ⚠ A STATIC solid resting on a button would hold it forever and this
 * model would miss it. `assertNoStaticPress` is the guard, and it runs
 * over every level rather than being asserted in prose. ⚠ A `movingSolids`
 * box is NOT covered by that guard — it is the caller's live state, and the
 * caller is the one that knows the block moved.
 *
 * @param {object[]=} movingSolids  `[{id, rect}]` — live boxes for solids
 *   the run moves. A `Cover` must never appear here: the game's own loop
 *   excludes it (`if (c && !(c is Cover))`), which is what stops a closed
 *   cover from pressing the button it is sitting on top of.
 */
export function pressedGroups(world, playerBox, movingSolids = []) {
    const groups = new Set();
    // ⛓ BUTTONROOMCLEAR (OFF never read): a Button's / flip-0 ButtonRoom's true into a group with a flip-1 ButtonRoom
    // is answered false before any responder reads it (`flipAnswerGroups`).
    const answered = CONTACT_FIDELITY.publishedButtonRoomSetter ? flipAnswerGroups(world) : null;
    for (const p of world.pressers) {
        if (!presserDown(p, playerBox, movingSolids)) continue;
        if (answered && answered.has(p.t) && publishesTrue(p)) continue;
        groups.add(p.t);
    }
    return groups;
}

/**
 * ONE presser's half of `pressedGroups`: is the player's box, or a moving
 * solid's, on it? (`Button.update` / `ButtonRoom.update`'s `collideTypesInto`;
 * a `Cover` is never in `movingSolids`.) Exported for `levelRun.activatorsNow`
 * (G8, ⚖ fidelity-13 2026-10-25) — the same test, so the drawn frame and the
 * press cannot disagree.
 */
export function presserDown(p, playerBox, movingSolids = []) {
    if (rectsOverlap(playerBox, p.rect)) return true;
    for (const s of movingSolids) if (rectsOverlap(s.rect, p.rect)) return true;
    return false;
}

/**
 * One tick of the activator machinery, run AFTER the player has moved.
 *
 * ⚠ THE ORDER, CORRECTED BY THE GAME AT R3. `Game.loadlevel` adds the
 * Player at `Game.as:2040` and every scenery and puzzle entity in the loop
 * BELOW it, and `World.add` -> `addUpdate` PREPENDS — so the update list is
 * reverse add order and **a Lock updates BEFORE the Player**, reading the
 * position the previous frame left. (R2's docblock here said the opposite,
 * and no recording could tell: the player is stationary for the whole of
 * `l71-button-lock`.)
 *
 * Calling this AFTER the movement is nonetheless right, because the two
 * labellings produce the SAME STATE — "derived from the position at the end
 * of tick N" is one object whether you compute it at the bottom of tick N or
 * the top of tick N+1, and the player's sweep in tick N+1 reads it either
 * way. A caller that stepped it BEFORE the movement would open a lock a tick
 * early, in every run, forever.
 *
 * What the two labellings do NOT share is a SIDE EFFECT on the player. The
 * `snap` event below is written by the lock at the top of the next tick,
 * ahead of the player's own update, so `levelRun` defers it by one tick —
 * see `pendingSnapY`, and the recording that found it.
 *
 * `opts.inventory` is the run's item mirror, and it is REQUIRED in any level
 * holding a touch responder — see TOUCH_RESPONDERS.
 *
 * Returns the EVENTS a touch responder produced this tick (see `events`
 * below), not the state: the state is mutated in place, and returning it as
 * well would offer a caller two ways to read one thing.
 *
 * ⚠ ONE BOX FOR THE WHOLE PASS, which is a bounded imprecision the game
 * does not share. A `snap` moves the player, and in the game an entity
 * updating after the ShieldLock would collide against the NEW position. The
 * pass here uses the pre-snap box throughout, so a SECOND responder whose
 * volume the snap moves the player into or out of would be one tick late.
 * L71's other two locks are 176 px away, and it is the only touch responder
 * on any route so far; recorded rather than assumed, because "no route does
 * that yet" is how the statue got its offset wrong for two slices.
 */
export function stepActivators(state, world, playerBox, opts = {}) {
    const { inventory = null, keys = null, movingSolids = [], enemies = [] } = opts;
    // ⛓ RESPONDERORDER (ON only; OFF `enemies` is empty, so this is `movingSolids`): a Button and a ButtonRoom press on
    // "Enemy" too (`Button.as:15`, `ButtonRoom.as:17`) — the presser half's solids carry the spinner / wallflyer boxes.
    const pressers = enemies.length ? [...movingSolids, ...enemies.map((rect, i) => ({ id: `enemy#${i}`, rect }))] : movingSolids;
    // ⛓ fidelity CHESTCOVER (`chestCoverFencepost`, OFF never written): the open set BEFORE this step, for a body that
    // updates before the responders (the vanilla `Chest`) — see `openActivatorIdsBeforeStep`.
    if (CONTACT_FIDELITY.chestCoverFencepost) state.openBefore = openActivatorIds(state);
    // ⛓ fidelity PRESSERLOOP D2 (`presserRecursionHang`, OFF never read): a press that publishes into a group whose
    // setters recurse throws in the game's frame and NO later frame runs — so this step does nothing (the run's next
    // `advance` refuses, `PresserRecursionHang`). A Button publishes its overlap (true here: a false loop is refused
    // at build); a `room == -1` ButtonRoom publishes `!flip`; a cross-room one publishes nothing in this level.
    if (CONTACT_FIDELITY.presserRecursionHang) {
        if (state.presserHang) return [];
        for (const p of world.pressers ?? []) {
            if (p.tag === 'buttonroom' && p.room >= 0) continue;
            if (!presserDown(p, playerBox, pressers)) continue;
            const value = p.tag === 'buttonroom' ? !p.flip : true;
            if (markPresserHang(state, world, p.t, value, `${p.tag}@${p.x},${p.y} (pressed)`)) return [];
        }
    }
    // ⛓ fidelity RESPONDERORDER D2 (`responderStepAfterReaders`, OFF never read): the game's frame runs the responders
    // BEFORE its ButtonRoom and Button (`Game.as:2341-2342` < `:2355-2367`, `World.addUpdate` prepends), so they read
    // the publish the PREVIOUS step made (`state.published`) and the presser half below runs after them. A world's
    // first step seeds the publish first, from this step's box (the boot press, OFF's reading).
    const afterReaders = CONTACT_FIDELITY.responderStepAfterReaders;
    let presserHalfDone = false;
    const events = [];
    let pressed;
    if (!afterReaders) pressed = pressedGroups(world, playerBox, movingSolids);
    else {
        if (state.published === undefined) {
            presserHalf(state, world, playerBox, pressers, events);
            presserHalfDone = true;
            state.published = pressedGroups(world, playerBox, pressers);
        }
        pressed = state.published;
        // What the responders read this step, for the one that is stepped outside this pass (`levelRun`'s Pulser).
        state.responderRead = { pressed, latched: new Map(state.latched) };
    }
    /**
     * ⛓ R5 SLICE 6: THE OCCUPANCY GUARD COUNTS BLOCKS TOO, and it is the
     * half that makes L39 solvable at all.
     *
     * `Cover.update`'s reset arm collides `["Solid", "Player"]` and
     * `Lock.activationStep`'s restore arm collides `["Player", "Enemy",
     * "Solid"]`. So a block parked on an OPEN cover keeps it open after the
     * button that opened it is released — which is why the room is not the
     * three-simultaneous-holds §18.5 read it as: a block latches its own
     * cover by standing on it.
     */
    const occupied = (r, lockFamily = false) => {
        if (rectsOverlap(playerBox, r)) return true;
        for (const s of movingSolids) if (rectsOverlap(s.rect, r)) return true;
        // ⛓ RESPONDERORDER (ON only; OFF `enemies` is empty): `Lock.hitables` holds "Enemy" (`Lock.as:23`), so a
        // spinner or wallflyer in the box holds a Lock-family responder open; `Cover.hitables` does not (`Cover.as:21`).
        if (lockFamily) for (const e of enemies) if (rectsOverlap(e, r)) return true;
        return false;
    };
    /**
     * What a touch responder DID this tick, for the caller that owns the
     * player: `{kind: 'snap'|'turnoff', id, y?, touching?}`.
     *
     * Returned rather than applied, because this module does not own the
     * player's position and a module that reached across to write it would
     * be the second copy of the world swap all over again.
     */
    if (!afterReaders) presserHalf(state, world, playerBox, movingSolids, events);
    for (const a of world.activators) {
        const s = state.byId.get(a.id);
        if (!s) fail(`activator ${a.id} has no state — was createActivatorState called `
            + `for level ${world.level}?`);
        // ⛓ fidelity DETERM (c) F2: the lag re-open's mark lives one step (only ever written with `lockRecloseLag` ON)
        if (s.lagReopen) delete s.lagReopen;
        const responder = RESPONDERS[a.tag];
        // `p` in the AS3: re-collided EVERY tick, which is what makes the
        // `turnOff` guard below a live question rather than a formality.
        let touching = false;
        // ── the KEY arm, which shares nothing with the two below ────────
        // Its fade is its own, it has no `alpha = 1` reset (the reset lives
        // in the re-close arm, which cannot run — see KEY_RESPONDERS note 2)
        // and its open is a PERSISTENCE WRITE the caller has to bank. So it
        // returns before the shared fade machinery rather than threading a
        // second set of constants through it.
        const keyResponder = KEY_RESPONDERS[a.tag];
        if (keyResponder) {
            if (keys === null) {
                fail(`level ${world.level} holds ${a.id}, a BossLock whose activation `
                    + 'gates on `Player.hasKey(' + a.keyType + ')` — but stepActivators '
                    + 'was called with no key set. Defaulting it to "no keys" would '
                    + 'model a lock that can never open, silently, in the one level '
                    + 'where opening it is the errand.');
            }
            if (!s.touched && keys.has(a.keyType) && keyLineTouches(playerBox, a.keyLine)) {
                s.touched = true;
            }
            if (s.touched) {
                // ⚠ THE DECREMENT SHARES THE LATCHING FRAME. `activate = true`
                // is assigned above `if (activate)` in the same `update()`,
                // so the first tick of contact is also the first `keyTimer--`.
                if (s.held < keyResponder.keyTimer) {
                    // `keyTimer--`
                } else if (!s.open) {
                    s.alpha -= keyResponder.fade;
                    if (s.alpha <= 0) {
                        s.open = true;
                        s.alpha = 0;
                        // `Game.setPersistence(tag, false)`, once — the AS3
                        // guard is `type != ""` and `s.open` is that type.
                        events.push({ kind: 'keyopen', id: a.id, persistTag: a.persistTag });
                    }
                }
                s.held += 1;
            }
            continue;
        }
        let active;
        if (TOUCH_RESPONDERS[a.tag]) {
            if (inventory === null) {
                fail(`level ${world.level} holds ${a.id}, a touch responder whose `
                    + `activation gates on \`${a.shield}\` — but stepActivators was `
                    + 'called with no inventory. Defaulting the item to false would '
                    + 'model a lock that can never open, silently, in the one level '
                    + 'where opening it is the errand.');
            }
            touching = rectsOverlap(playerBox, a.touchRect);
            if (touching && !s.touched && inventory[a.shield] === true) {
                s.touched = true;
                events.push({ kind: 'snap', id: a.id, y: a.snapY, persistTag: a.persistTag });
            }
            // ⚠ THE LATCH, not the press. Nothing republishes this flag, so
            // it stays true whatever the player does next — including
            // walking away, which for a button-lock would close it.
            active = s.touched;
        } else {
            // ⛓ ...OR LATCHED by a `room = -1` ButtonRoom's publish, which
            // no `Button` ever republishes and nothing sets false.
            active = a.t >= 0 && (pressed.has(a.t) || state.latched?.get(a.t) === true);
        }
        /**
         * ⛔⛔ R5 SLICE 7: `Lock.turnOff()`'s THIRD LINE, which every rung
         * before this one dropped.
         *
         * ```
         *   public function turnOff():void {
         *       if (type == normType) {
         *           type = ""; alpha = 0;
         *           Game.setPersistence(tag, false);      // <- HERE
         *       } }
         *   public function returnToNormal():void {
         *       if (type == "") {
         *           type = normType;
         *           Game.setPersistence(tag, true);       // <- AND HERE
         *       } }
         * ```
         *
         * A plain `Lock`/`WandLock`/`GrassLock` that fades open writes a
         * CLEAR, and one that restores writes it back TRUE. `Bot.as`'s
         * `persistenceClearedAll` is a live scan of `Main.levelPersistence`
         * rather than an echo of anything the tape said, so both directions
         * are visible in the game's own ledger — and until this slice the
         * model emitted neither.
         *
         * ⚠ IT WAS INVISIBLE, NOT ABSENT. No committed fixture opens a
         * plain Lock with a tag: `l71-button-lock` and its three siblings
         * hold `button@112,176`, which opens `lock@112,160 {t 0, tag 3}` —
         * but their expectations are `ticks` + `transitions` only, and the
         * verifier's ledger check is one-directional over `lockSnaps`
         * (touch locks). L39's three `WandLock`s are the first ones whose
         * flags an exact-set ledger has to name.
         *
         * ⚠ AND THE `tag = -1` CASE IS THE OUT-OF-BAND FAMILY AGAIN.
         * `Lock`'s `_tag` defaults to -1 and `turnOff` writes it
         * unconditionally, so such a lock clears `(level-1, 29)`. The event
         * carries the raw tag and the caller resolves it through
         * `outOfBandLedger`, exactly as a `BreakableRock`'s does.
         */
        const writesPersistence = !TOUCH_RESPONDERS[a.tag] && responder.fade !== 0.1;
        if (active) {
            if (s.alpha > 0) {
                s.alpha = clampAlpha(s.alpha - responder.fade);
                // Cover tests immediately after decrementing; Lock waits
                // for the next tick to see a zero. That one tick is the
                // whole difference between opening on 11 and on 101.
                if (responder.fade === 0.1 && s.alpha <= 0) s.open = true;
            } else if (responder.fade !== 0.1) {
                // `Lock.turnOff()`'s `if (type == normType)` guard is what
                // makes this a TRANSITION rather than a per-tick write: the
                // branch runs on every subsequent tick and the guard makes
                // all but the first a no-op.
                if (!s.open && writesPersistence) {
                    events.push({ kind: 'lockopen', id: a.id, persistTag: a.persistTag });
                }
                // ⛓ fidelity DETERM (c) F2: a turnOff on the step after a lag re-close (alpha still 0) — not the
                // 101st active step, so `openActivatorIdsBeforeLatestStep` is told by name.
                if (!s.open && s.held === 0 && CONTACT_FIDELITY.lockRecloseLag) s.lagReopen = true;
                s.open = true;   // Lock.turnOff()
                // ⚠ AND IT KEEPS BEING CALLED. `activate` is still true and
                // `alpha` is pinned at 0, so this branch runs on EVERY
                // subsequent tick — `Lock.turnOff`'s own `type == normType`
                // guard makes the second call a no-op, but `ShieldLock`'s
                // override does not have that guard, so its `if (p)` is
                // re-evaluated every tick. A player who missed the restore
                // and later drifts back into the rect gets input back.
                if (TOUCH_RESPONDERS[a.tag]) {
                    events.push({ kind: 'turnoff', id: a.id, touching, persistTag: a.persistTag });
                }
            }
            s.held += 1;
        } else {
            s.held = 0;
            // ⛓ fidelity DETERM (c) F1: `Cover.update` has no `alpha = 1` line of its own — an occupied cover keeps
            // type AND alpha (`Cover.as:49-67`); only its `reset()` below restores them.
            const coverHeld = responder.fade === 0.1 && CONTACT_FIDELITY.coverHeldFade;
            if (!s.open && !coverHeld) s.alpha = 1;   // `if (type == normType) alpha = 1`
            // returnToNormal / reset — BOTH are guarded by occupancy, and
            // the guard is why a crossing is possible at all.
            if (!occupied(a.rect, responder.guard === 'occupancy')) {
                // `returnToNormal`'s `if (type == "")` — the write happens
                // only for a lock that really was open, which is why this
                // reads `s.open` BEFORE clearing it.
                if (s.open && writesPersistence) {
                    events.push({ kind: 'lockclose', id: a.id, persistTag: a.persistTag });
                }
                // ⛓ fidelity DETERM (c) F2: `returnToNormal()` restores the TYPE only; the alpha line ran first,
                // under `type == ""`, so a re-closed lock's alpha is still 0 until the next step's `alpha = 1`.
                const lag = s.open && writesPersistence && responder.fade !== 0.1 && CONTACT_FIDELITY.lockRecloseLag;
                s.open = false;
                if (!lag) s.alpha = 1;
            }
        }
    }
    // ⛓ RESPONDERORDER (ON only): the ButtonRoom's and the Button's update, after every responder's — the presser
    // half on this step's box, then the publish the NEXT step's responders read.
    if (afterReaders && !presserHalfDone) {
        presserHalf(state, world, playerBox, pressers, events);
        state.published = pressedGroups(world, playerBox, pressers);
    }
    return events;
}

/**
 * The PRESSER half of `stepActivators`: the cross-room writes and the latch of a pressed `ButtonRoom`, and (wave 63's
 * `publishedButtonRoomSetter`) the setters a published true runs. OFF it runs before the responders, as it always did;
 * with `responderStepAfterReaders` ON it runs after them (the game's update order). Appends to `events`.
 */
function presserHalf(state, world, playerBox, movingSolids, events) {
    // ── R5 slice 5 step 2: the CROSS-ROOM arm of `ButtonRoom.set activate`
    // ⚠ IT IS NOT AN `activators` MEMBER, so it cannot live in the loop
    // below: a `ButtonRoom` is a PRESSER, its `room >= 0` arm publishes to
    // nothing in this level, and the thing it changes is what ANOTHER level
    // builds. Emitted once per visit — `set activate` re-writes on every
    // held tick and both writes are idempotent, so a second entry would be
    // a ledger the game does not have.
    if (!state.roomWritten || !state.latched) {
        fail('stepActivators: this activator state predates the cross-room writes '
            + '(no `roomWritten`). Rebuild it with `createActivatorState` — a state '
            + 'object that silently skipped the writes would drop a ledger entry and '
            + 'leave the next level built with a plug the game has removed.');
    }
    for (const p of world.pressers ?? []) {
        if (p.tag !== 'buttonroom') continue;
        const id = `${p.tag}@${p.x},${p.y}`;
        if (state.roomWritten.has(id)) continue;
        // ⚠ A `ButtonRoom` presses on the same `hitables` a `Button` does,
        // so a BLOCK standing on one presses it too. Not a hypothetical:
        // L40's `buttonroom@272,208` sits in a room with two fire blocks.
        const byPlayer = rectsOverlap(playerBox, p.rect);
        const byBlock = movingSolids.some((s) => rectsOverlap(s.rect, p.rect));
        if (!byPlayer && !byBlock) continue;
        state.roomWritten.add(id);
        const publish = localPublish(p);
        if (publish && publish.value && !(CONTACT_FIDELITY.publishedButtonRoomSetter
            && flipAnswerGroups(world).has(publish.group))) state.latched.set(publish.group, true);
        events.push({
            kind: 'roomwrite', id, presser: p, writes: crossRoomWrites(p), publish,
        });
    }
    // ⛓ fidelity BUTTONROOMCLEAR D2 (`publishedButtonRoomSetter`, OFF never read): a TRUE published into a group runs
    // every OTHER ButtonRoom of it through its whole setter (`ButtonRoom.as:67-98`) — this step's presses (a Button,
    // a local flip-0 ButtonRoom) and the queued publishes (a rope pull, the wand's sweep, a build's `check()`).
    if (CONTACT_FIDELITY.publishedButtonRoomSetter) {
        for (const p of world.pressers ?? []) {
            if (!publishesTrue(p) || !presserDown(p, playerBox, movingSolids)) continue;
            publishedButtonRoomWrites(state, world, p.t, `${p.tag}@${p.x},${p.y}`, events);
        }
        const queued = state.publishedTrue ?? [];
        // Written only when there is something to drain: an empty write would put a key in every visit's digest.
        if (queued.length) state.publishedTrue = [];
        for (const q of queued) publishedButtonRoomWrites(state, world, q.group, q.by, events);
    }
}

/** The ids that are currently NOT solid. */
export function openActivatorIds(state) {
    const open = new Set();
    for (const [id, s] of state.byId) if (s.open) open.add(id);
    return open;
}

/**
 * ⛓ fidelity L40RES — THE IDS A BODY THAT UPDATES **BEFORE** THE RESPONDERS SEES OPEN: `openActivatorIds` minus a
 * fade responder that turned off on the LATEST `stepActivators` (`CONTACT_FIDELITY.spinnerLockLag`).
 *
 * `Game.loadlevel` adds `lock`/`rocklock`/`cover`/`grasslock`/`wandlock` (`Game.as:2355-2364`) before `spinner`
 * (`:2416`), and `World.addUpdate` PREPENDS, so a Spinner moves BEFORE them in a frame: on a responder's `turnOff`
 * frame the spinner has already swept against it Solid. The model steps spinners at the top of a tick and the
 * responders at its end, so without this a spinner reads the turn-off one tick early. MEASURED on the game (p4g,
 * `l40res-368-s5290`): `spinner@192,160` reflects off `wandlock@208,160` at t1172; the model's passed it.
 *
 * "Turned off on the latest step" is read off the state the step left, with no field of its own: a fade responder's
 * `held` counts its active steps, and the step that opens it is step `opensOnTick(fade)`. Touch and key responders are
 * not fade responders here (their opens are their own events) and are returned as `openActivatorIds` does.
 */
export function openActivatorIdsBeforeLatestStep(state, world) {
    const open = openActivatorIds(state);
    for (const a of (world.activators ?? [])) {
        const s = state.byId.get(a.id);
        const responder = RESPONDERS[a.tag];
        if (!s?.open || !responder || TOUCH_RESPONDERS[a.tag] || KEY_RESPONDERS[a.tag]) continue;
        if (s.held === opensOnTickOnce(responder.fade) || s.lagReopen) open.delete(a.id);
    }
    return open;
}

/**
 * ⛓ fidelity CHESTCOVER — THE IDS A VANILLA `Chest` SEES OPEN: the open set as it stood BEFORE the latest
 * `stepActivators` (`state.openBefore`, written only with `CONTACT_FIDELITY.chestCoverFencepost` ON).
 *
 * `Game.loadlevel` adds `chest` (`Game.as:2377`) after every responder (`:2355-2367`), and `World.addUpdate` PREPENDS,
 * so the chest updates BEFORE them in a frame and its `collide("Solid")` reads the type the PREVIOUS frame's responder
 * update left. The latest `stepActivators` IS this frame's responder update (its docblock's labelling), so the chest
 * reads the step before it — both directions: a cover that turned off on the latest step is still Solid to it, and
 * one that reset on the latest step is still open. Unlike `openActivatorIdsBeforeLatestStep` (the spinner's, opens
 * only, read off `held`), this is the snapshot itself. A state no step has run on yet answers its current set.
 */
export function openActivatorIdsBeforeStep(state) {
    return state.openBefore ?? openActivatorIds(state);
}

const OPENS_ON_TICK = new Map();
/** `opensOnTick`, memoised per fade (it runs the fade; this is asked every spinner tick). */
const opensOnTickOnce = (fade) => {
    if (!OPENS_ON_TICK.has(fade)) OPENS_ON_TICK.set(fade, opensOnTick(fade));
    return OPENS_ON_TICK.get(fade);
};

/**
 * ⚠ THE GUARD THIS MODEL NEEDS AND CANNOT DERIVE.
 *
 * `Button.update` presses on any `["Player", "Enemy", "Solid"]` overlap
 * that is not a `Cover`. This model presses only on the player, which is
 * exact only while no STATIC solid rests on a button — a wall tile, a
 * pole, a rock. If one did, that button would be held from the first frame
 * and its group would be permanently open, and the model would report the
 * lock shut for the whole run.
 *
 * Checked rather than assumed, over every level, in the test suite.
 */
export function staticPressesIn(world) {
    const hits = [];
    for (const p of world.pressers) {
        for (const s of world.solids) {
            // A Cover is explicitly excluded by the game's own loop.
            if (s.tag === 'cover') continue;
            if (rectsOverlap(s.rect, p.rect)) {
                hits.push({ presser: p, solid: s.tag, at: { x: s.x, y: s.y } });
            }
        }
    }
    return hits;
}

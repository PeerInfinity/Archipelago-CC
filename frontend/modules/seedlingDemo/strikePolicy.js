/**
 * seedlingDemo/strikePolicy — **THE OPPORTUNISTIC STRIKE: ONE PER-TICK POLICY
 * CONSULTED BY EVERY WALK.**
 *
 * R9 slice 12b. ⚖ Ruling 30(b), the user's own words: *"add opportunistic
 * sword attacks to all of the paths, AVOID, TIME, and BAIT, not just KILL.
 * Attacking with the sword when an enemy happens to be in range. There are a
 * few options for how to prioritize which target to attack if more than one
 * are in range, but for a first version we can ignore prioritization, or maybe
 * target the enemy that's closest to the player."*
 *
 * ── WHY IT IS A MODULE AND NOT A BRANCH IN `drive` ────────────────────
 *
 * ⛔⛔ **WHAT THE PROBE CERTIFIES MUST BE WHAT THE WALK DOES** (⚖ ruling
 * 30(c)). `previewWalk` prices a candidate corridor by stepping the chasers
 * against it; `drive` then walks it. If the preview walked a corridor with no
 * strikes and the drive struck, the certified corridor would not be the walked
 * one — the bodies would be somewhere else, having been knocked back, and
 * every ETA in the danger map would be a fact about a walk nobody took. So
 * there is ONE policy object, constructed the same way on both sides, and a
 * unit row asserts the two produce the same held-set sequence over a bob room.
 *
 * ⛓ AND IT NEVER REFUSES A WALK. Every other combat verb on this ladder can
 * say "no". This one only ever ADDS presses to a walk that was already going
 * to happen: if nothing is in reach, or the sword is not held, or the target's
 * class has no modelled press arm, it hands back the walk's own keys unchanged.
 * A rung that refuses is a rung; this is a policy.
 *
 * ── THE TWO-TICK SHAPE, AND WHY IT COSTS THE WALK TWO TICKS ───────────
 *
 * `set slashing` latches `slashDirection = direction`, and `direction` is
 * written by `sprites()` at the END of the update from the tick's VELOCITY. So
 * a press aimed at a body to the north must be preceded by a tick that moves
 * the player north — you cannot aim and press on the same tick. That is the
 * spinner arm's shape (`solverBot.execKillByPress`), lifted: AIM this tick
 * (`FACING_KEYS[facingToward(...)]`), PRESS the next, then resume the walk.
 *
 * ⚠ **THE AIM TICK IS A REAL COST AND THE FORECAST CARRIES IT.** Two ticks of
 * the walk's own input are spent per strike, so the player arrives later and
 * the chasers get two more steps. A policy that priced the press and not the
 * aim would certify corridors the drive cannot keep.
 *
 * ── THE PER-TARGET RULE, WHICH IS NOT A CADENCE ───────────────────────
 *
 * ⚖ Ruling 31(b) retired the 31-tick floor: a press is refused only by what it
 * would DO. What it would do is decided by TWO things, and both are per body:
 *
 *  1. `hitsTimer === 0` — `Enemy.hit`'s first gate. A press into a live i-frame
 *     lands no damage.
 *  2. **NO PRESS OF MINE IS STILL OWED AGAINST THIS BODY.** This is the one a
 *     timer-only rule gets wrong, and `execKillByPress`'s own docblock named it
 *     before anything acted on it: a press's hit tests run over
 *     `T+1 … T+SLASH_HIT_TICKS`, so on the tick AFTER a press the target's
 *     timer is still 0 and a rule reading only the timer presses again into a
 *     hit that has not landed yet. The model would then count a hit the game
 *     never gives it.
 *
 * ⛔ Neither is a rule about how fast the PLAYER may swing. Two bodies in one
 * rect take a hit each from one press, and a second body coming into reach may
 * be struck on the very next tick — see `combatVerbs.ORDINARY_SWING_PERIOD`
 * and `DASH_CHAIN` for what actually bounds the player.
 *
 * ── `allowDash` IS ENFORCED, AND IT IS THE POLICY THAT ENFORCES IT ────
 *
 * ⛔⛔ R9 SLICE 12b′. The flag arrived in 12b CARRIED and never read, which
 * made its own docblock false: *"a corridor certified without the
 * displacement is not the corridor the drive walks"* is a reason to REFUSE
 * the press, and nothing refused it. The policy had no model of `slashTimer`
 * at all, so it could not tell a swing from a dash — and `Player.as:779`'s
 * dash branch has NO `!slashing` term, so a second press inside 20 ticks
 * dashes whether or not anybody meant it.
 *
 * ⛓ VACUOUS ON EVERY COMMITTED CORRIDOR AND LIVE THE MOMENT L14 IS WALKED.
 * §23.8 measured zero presses anywhere on the roster; L14's own stance dwell
 * emits presses two ticks apart against different bodies (its `owed` rule is
 * per TARGET, and two bodies are two targets).
 *
 * ⇒ with `allowDash` false a press is refused when it would land inside
 * `ORDINARY_SWING_PERIOD` of my previous one — ⚖ ruling 36's own constant,
 * `SLASH_TIMER_MAX` under the name that says what it bounds. THE REFUSAL IS
 * TAKEN AT THE AIM, not at the press: an aim spends a direction key, and a
 * tick spent aiming at a press that will be refused is a tick of drift for
 * nothing.
 *
 * ⚠ IT COSTS NO DAMAGE. One body's damage is bounded by its own 30-tick
 * i-frame (`ENEMY_IFRAMES`), which is above 20 — so the floor this puts under
 * the swing rate is below the floor the receiver already imposes. What it
 * costs is INTERLEAVING: two bodies can no longer be struck two ticks apart.
 *
 * ⛓ AND IT CLOSES §23.15's `slashRepeats` DOUBLE-COUNT FROM THIS SIDE. That
 * defect needs two presses inside `SLASH_HIT_TICKS` (5); a rule that refuses
 * two inside 20 refuses those a fortiori.
 *
 * ── ⛔⛔⛔ WHAT `allowDash: true` MEANS AS OF R9 SLICE 12c′ ────────────
 *
 * **IT PERMITS THE DASHES `planSwordDash` SCHEDULED, AND NOTHING ELSE.**
 *
 * 12c built the arm that TOOK a body-gated dash wherever `certifyDash`
 * certified it, and §27.7 measured what that buys on the only room in the
 * campaign that can reach the branch: `r9-solve-14` **145 t -> 400 t**, a
 * valid, zero-hit, 2.76× WORSE walk. The dash model was right; the CHOOSER
 * was wrong. A press taken because a body is in reach displaces the player
 * 9 px along whatever travel they happened to have, the AVOID corridor must
 * then be certified WITH that displacement, and the corridor that certifies
 * is a longer one (trap 589).
 *
 * ⇒ **THE OPPORTUNISTIC DASH IS RETIRED.** A body-gated press that would dash
 * is refused under `true` exactly as under `false`; only the REASON differs,
 * and both are `dashRefused` rows so a reader auditing a walk never has to
 * know which flag produced the silence. What `true` adds is the PLANNED press:
 * scheduled by tick, needing no body, costing no aim tick and no direction
 * key, and taken for the displacement it buys along the route.
 *
 * ⛓ ⚖ RULING 41 IS KEPT AS WRITTEN. There is ONE flag state, roster-wide, and
 * no per-room literal. What varies per WALK is the PLAN — which is the thing
 * that ruling leaves to the planner, and the thing the preview and the drive
 * are handed the same copy of (⚖ ruling 30(c)).
 *
 * ⚠ **WHAT THIS DOES NOT DECIDE, NAMED RATHER THAN QUIETLY DROPPED.** §23b.3
 * recorded a stance where the DASHING policy took 0 hits over 400 ticks where
 * the enforced one was hit — i.e. a possible SAFETY benefit for a dash taken
 * while STANDING, not travelling. §27.8b then failed to reproduce the hit at
 * all, so that benefit is unfalsified in either direction. A stance-dwell dash
 * would need its own chooser (a dwell has no route to dash along, so
 * `planSwordDash`'s question does not even apply to it) and its own witness.
 * NOT BUILT: named here so the next slice does not read the retirement above
 * as an answer to it.
 *
 * ── PRIORITISATION ────────────────────────────────────────────────────
 *
 * NEAREST, by `distanceRectPoint` from the player's centre point to the
 * target's box — which is `Player.slash`'s own second filter, so "nearest" is
 * measured in the metric that decides whether the swing lands at all rather
 * than in centre-to-centre distance. The user offered "none, or nearest" for a
 * first version; nearest is chosen and SAID, because a first-viable pick out of
 * an unordered list is the shape kickoff §22.9 warned about in `deriveStrike`.
 */

import {
    DASH_DISPLACEMENT, ORDINARY_SWING_PERIOD, SLASH_DASH_FORCE, SLASH_SCALE_NORMAL,
    slashPressForecast,
    DEFAULT_FRICTION, MOVE_SPEEDS, WALK_SPEED, applyFriction, applyInput,
    knockbackImpulse,
    plannerContactFree,
    KILL_ARM_POLICY, killArmModelled,
    SLASH_HIT_TICKS, distanceRectPoint, slashReachFor, slashRect,
    rectsOverlap,
    // ⛓ R9 slice 12e‴ (⚖ ruling 53): the talk radius, from the module that
    // transcribed it. Two spellings of 24 would be two rules
    // ([[feedback_two_cost_models_must_agree]]).
    TALK_RANGE,
    // ⛓ fidelity L74LEG624 D3: the contact switches, through the door (`STRIKE_IFRAME_LAPSE`).
    CONTACT_FIDELITY,
} from './solverView.js';
// ⛓ hammer-phase STRIKE-SLOT: the stood-down count (`slotIsBlade`; a family file).
import { STRIKE_SLOT_COUNTS } from './strikeSlot.js';
// ⛓ hammer-phase SPEAR-ARM: the swallowed-aim count (a geometry policy's; a family file).
import { SPEAR_ARM_COUNTS } from './spearArm.js';
import { chaseEnvelope } from './encounters.js';

export class StrikePolicyError extends Error {
    constructor(message) { super(message); this.name = 'StrikePolicyError'; }
}
const fail = (m) => { throw new StrikePolicyError(m); };

/** What a tick's decision can be. */
/**
 * ⛓ fidelity FROZENPRESS D1 — the freeze guard's counts (`decide`'s `freeze`): `stoodDown` every tick the policy was
 * asked on a refused tick; `dropped` the ones that withheld an owed press or a scheduled one. Reset by the reader.
 */
export const FROZEN_PRESS_COUNTS = { stoodDown: 0, dropped: 0 };
/** ⛓ fidelity CEREMONY126 D1 — the aims, presses and scheduled presses `ceremonyGuard` withheld. Reset by the reader. */
export const CEREMONY_PRESS_COUNTS = { aim: 0, press: 0, planned: 0 };
/** ⛓ fidelity CEREMONYEXACT D1 — the exact guard's asks: `stepped` (a pickup within reach), `cleared` (no ceremony). */
export const CEREMONY_EXACT_COUNTS = { stepped: 0, cleared: 0 };

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE OPP-DASH-DEFERS — **A BODY-GATED PRESS THAT WOULD DASH IS REFUSED BY THE RUN'S OWN SLASH
 * STATE, WHOEVER PRESSED LAST** (`OPP_DASH_DEFERS`, OFF; `SEEDLING_OPP_DASH_DEFERS=1`, `withOppDashDefers`).
 *
 * ⛔ MEASURED (`CC/docs/cloud-reports/seedling-hammer-opp-dash-defers.md` § 3): with `allowDash` false (every dashless
 * pass) `decide`'s dash refusal asks `lastPressAt` — THIS policy's own previous press — and nothing else, because
 * `forecast` is built only under `allowDash`. A press of another verb (the press kill's own `PRESS`) is invisible to
 * it, so the opportunistic aim after a kill's press is offered, and its press lands inside `set slashing`'s
 * double-tap window and DASHES (`Player.as:779` has no `!slashing` term). Leg `level_40__r48c54 <- in_L39_144_0 ~>
 * level_40__r26c13 -> … flag 12`: the kill pressed at t719, OPP aimed at t722 and pressed at t723 → vy 0.8 → 2.55.
 * The policy's own docblock promises the opposite (*"at `allowDash: false` … the refusal below already forbids every
 * press that could dash"*).
 *
 * ⇒ ON, when the caller supplied the slash state (the drive's `run.progress('slashInfo')`, the preview's own threaded
 * state — ⚖ 30(c) holds because both already pass it), a candidate press is also asked of `slashPressForecast` at
 * `tick + 1`, the same question the `allowDash: true` arm asks: an outcome of `dash` is refused, the walk keeps its
 * keys. Only the REFUSAL reads it; the scan's rect stays the plain swing's (a refused press swings no rect).
 */
export const OPP_DASH_DEFERS = { enabled: globalThis.process?.env?.SEEDLING_OPP_DASH_DEFERS === '1' };
/**
 * The switch's instrument, counted OFF and ON: `asked` aims with a body chosen that the own-press rule let through
 * with a slash state to ask, `inWindow` of them whose press would dash, `deferred` the ones refused (ON only).
 */
export const OPP_DASH_DEFERS_COUNTS = { asked: 0, inWindow: 0, deferred: 0 };
/** `{tick, targets, enabled, why}` per in-window aim, for a census (inert while `null`). */
export const OPP_DASH_DEFERS_TRACE = { sink: null };

/** Run `fn` with `OPP_DASH_DEFERS` set to `enabled`, restoring the previous value. */
export function withOppDashDefers(enabled, fn) {
    const was = OPP_DASH_DEFERS.enabled;
    OPP_DASH_DEFERS.enabled = enabled === true;
    const restore = () => { OPP_DASH_DEFERS.enabled = was; };
    try {
        const out = fn();
        if (out && typeof out.then === 'function') return out.finally(restore);
        restore();
        return out;
    } catch (e) {
        restore();
        throw e;
    }
}

/**
 * OPP-DASH-DEFERS — would the press an aim at `tick` earns DASH, by the caller's slash state? `null` when it would
 * not, when no slash state was supplied, or with the switch OFF (counted all the same); else `{why}`.
 */
function pressDashesByRunSlash(slash, state, tick, chosen) {
    if (chosen.length === 0 || !slash?.state || !slash?.gate) return null;
    OPP_DASH_DEFERS_COUNTS.asked += 1;
    const f = slashPressForecast(slash, { tick, ticksAhead: 1, direction: state.direction ?? 0 });
    if (f.outcome !== 'dash') return null;
    OPP_DASH_DEFERS_COUNTS.inWindow += 1;
    OPP_DASH_DEFERS_TRACE.sink?.({ tick, targets: chosen.map((c) => c.id), enabled: OPP_DASH_DEFERS.enabled,
        why: f.why });
    if (!OPP_DASH_DEFERS.enabled) return null;
    OPP_DASH_DEFERS_COUNTS.deferred += 1;
    return { why: `a press at tick ${f.at} WOULD DASH by the run's slash state (${f.why}) — a press of another `
        + 'verb is inside the double-tap window, which this policy\'s own `lastPressAt` cannot see. `allowDash` is '
        + 'false, so no press may dash at all and this one is refused (OPP_DASH_DEFERS).' };
}

/**
 * ⛓ fidelity FROZENPRESS D1 — **THE OPTIONS A RUN-SIDE `decide` IS ASKED WITH**: the run's slash state, and with
 * `CONTACT_FIDELITY.frozenPressForecast` ON the run's `freezeForecast` (`levelRun.freezeForecastNow`: will the next
 * tick's input be refused). OFF: `{ slash }`, the object every caller built before — byte-identical. The preview
 * (`solverBot.previewWalk`) steps no blast and passes its own threaded slash state, so it is not a caller.
 */
export function strikeDecideOpts(run) {
    const slash = run.progress('slashInfo');
    return CONTACT_FIDELITY.frozenPressForecast ? { slash, freeze: run.progress('freezeForecast') } : { slash };
}

export const STRIKE_NONE = 'none';
export const STRIKE_AIM = 'aim';
export const STRIKE_PRESS = 'press';

/**
 * ⛔⛔ IS THIS BODY'S PRESS ARM MODELLED — AND THE ANSWER IS KEYED ON THE
 * **CLASS**, NOT ON THE ARM.
 *
 * ⚠ THIS FUNCTION'S FIRST CUT READ `KILL_ARM_POLICY[body.as3]`, WHICH IS
 * ALWAYS `refused` FOR A CHASER. `as3` is the `genericHit` ARM — `"Enemy"` for
 * every bob, jellyfish and flyer alike — and `PRESS_ARM_POLICY.Enemy` is
 * `refused` ON PURPOSE and stays that way: its reason ("a death moves
 * `totalEnemies()`, which opens `tSet == -1` locks") is true OF THE FAMILY and
 * is exactly what a lift has to answer for, one class at a time. The row that
 * decides is the per-CLASS one, `KILL_ARM_POLICY.Bob`, which R9 slice 12
 * lifted to `modelled`.
 *
 * ⛓ Kickoff §22.4 says this in as many words, and it was quoted in this
 * module's own header before the code below was written wrong anyway. The
 * measurement is what caught it: on L6 the policy sat 5.9 px from a live bob
 * and rejected it with `KILL_ARM_POLICY.Enemy is \`refused\``, which is a
 * TRUE sentence about the wrong subject.
 *
 * ⇒ it is `levelRun`'s own `enemyClassModelled` predicate, not a second
 * spelling of it: the family must be `"Enemy"` AND the class must be in
 * `MODELLED_KILL_ARMS`. Classes whose arm is their OWN (`IceTurret`,
 * `ShieldBoss`) are admitted by the same table under their own `as3`.
 */
export function armIsModelled(body) {
    if (body.as3 === 'Enemy') {
        return killArmModelled(body.enemyClass);
    }
    return KILL_ARM_POLICY[body.as3]?.policy === 'modelled';
}

/** The reason `armIsModelled` said no, for the trace. */
function armRefusalWhy(body) {
    if (body.as3 === 'Enemy') {
        return `KILL_ARM_POLICY.${body.enemyClass ?? '(no class)'} is `
            + `\`${KILL_ARM_POLICY[body.enemyClass]?.policy ?? 'absent'}\` — the `
            + '`Enemy` ARM is refused for the whole family and the CLASS row decides';
    }
    return `KILL_ARM_POLICY.${body.as3} is `
        + `\`${KILL_ARM_POLICY[body.as3]?.policy ?? 'absent'}\``;
}

/**
 * The bodies a strike may consider, in NEAREST-first order, with the reason
 * every rejected one was rejected.
 *
 * @param {object} player `{x, y}` — the CENTRE, which is what both the rect
 *   and `distanceRectPoint` are built from.
 * @param {object[]} bodies `[{id, as3, rect, hitsTimer}]`
 * @param {function} facingToward `(from, targetRect) => direction`
 * @param {Map<string, number>} owed  body id -> the tick a press of mine was
 *   issued, for as long as its hit tests are still to run.
 * @param {number} tick
 * @param {?number} direction  ⛓ R9 slice 12c′ — a FIXED swing direction, for
 *   a press whose `slashDirection` is not a choice. A PLANNED dash press is
 *   taken for the displacement it buys along the route, and `set slashing`
 *   latches `slashDirection = direction` — the player's own travel — so the
 *   rect it swings is not the one an aim would have chosen. `null` keeps the
 *   aiming behaviour every committed corridor was scanned with: one direction
 *   per body, from `facingToward`.
 */
export function strikeCandidates(player, bodies, {
    facingToward, owed, tick, scale = SLASH_SCALE_NORMAL, direction = null,
    /**
     * ⛓⛓⛓ seedling-fidelity-bulb D3 — `(body, player) => null | {why}`: a body this press must NOT kill (a Bulb whose
     * lava would cut the segment's corridor, `bulbPlacement.dropKillVetoFor`). A candidate whose swing rect would
     * cover a vetoed body is rejected with the veto's reason — the slash hits EVERY body in its rect. `null` (every
     * caller before this slice) asks nothing.
     */
    vetoBody = null,
    /**
     * ⛓ fidelity L74LEG624 D3 — the ticks from the READING's tick to the PRESS: 1 for an aim (the press is the next
     * tick), 0 for a press taken on this tick (the planned press). Read only by `CONTACT_FIDELITY.strikeIframeLapse`.
     */
    pressAhead = 1,
    /**
     * ⛓ seedling-fidelity LAPSECOST D1 — the WALK's permission to admit a body inside its i-frame (`true`: the
     * switch decides, as before). `false` asks the pre-lapse question even with `CONTACT_FIDELITY.strikeIframeLapse`
     * ON: the narrow policy `solverBot`'s walk falls back to when its lapse-admitting corridor probes dangerous
     * (`LAPSE_NARROW_RETRY`). OFF the switch, inert.
     */
    iframeLapse: lapseAllowed = true,
    /**
     * ⛓ hammer-phase SPEAR-ARM — the press's own geometry when it is not the sword's (`spearArm.spearStrikeGeometry`:
     * `{rect(x, y, facing), touches(rect, box), reach}`). `null` (every sword caller): `slashRect` / `slashReachFor`.
     */
    geometry = null,
}) {
    const lapseOn = CONTACT_FIDELITY.strikeIframeLapse && lapseAllowed !== false;
    /**
     * ⛓⛓⛓ R9 SLICE 12c — **THE SCAN ASKS WITH THE RECT THE PRESS WILL SWING.**
     *
     * `Player.slash` collects with `collideRectInto` against
     * `getSlashRect()` and then filters on `slashingSprite.width * scaleX` —
     * BOTH read the scale, and a dash's is 1.5 x 0.65. So a dash swings 24 x
     * 20.8 at reach 24 where an ordinary swing swings 16 x 32 at 16: WIDER
     * along the swing and SHORTER across it, and **neither rect contains the
     * other**. A scan that used one shape for both is wrong in both
     * directions — it misses bodies a dash would reach and offers bodies a
     * dash would miss.
     *
     * ⛓ THE DEFAULT IS THE PLAIN SWING, so `allowDash: false` — the
     * roster-wide default (⚖ ruling 42) — asks exactly the question it asked
     * before this parameter existed.
     */
    const reachLimit = geometry ? geometry.reach : slashReachFor(scale);
    const chosen = [];
    const rejected = [];
    for (const b of bodies) {
        if (!armIsModelled(b)) {
            rejected.push({ id: b.id, why: armRefusalWhy(b) });
            continue;
        }
        const reach = distanceRectPoint(player.x, player.y, b.rect);
        if (reach > reachLimit) {
            rejected.push({ id: b.id, why: `distanceRectPoint ${reach.toFixed(3)} > `
                + `${reachLimit}` });
            continue;
        }
        // ⛓ THE RECT AS WELL AS THE REACH. `Player.slash` collects with
        // `collideRectInto` FIRST and applies the distance gate second, so a
        // body inside 16 px that the rect does not cover is not a candidate —
        // and at the corners the two disagree by up to the box's half-diagonal.
        const facing = direction ?? facingToward(player, b.rect);
        if (geometry ? !geometry.touches(geometry.rect(player.x, player.y, facing), b.rect)
            : !rectsOverlap(slashRect(player.x, player.y, facing, scale), b.rect)) {
            rejected.push({ id: b.id, why: `in reach (${reach.toFixed(3)}) but the `
                + `${geometry ? `${geometry.weapon} thrust` : 'slash'} rect facing ${facing} does not cover it` });
            continue;
        }
        // ⛓ fidelity L74LEG624 D3 (`STRIKE_IFRAME_LAPSE`): the gate is each TEST tick's, so a press whose window
        // reaches the lapse is admitted; OFF, the press tick's reading refuses it, as before. ON, a body in its death
        // (`spent`, `Enemy.hit`'s `hits < hitsMax`) is refused first: no test of any window lands on it, and the
        // forecast drains its frozen i-frame where the drive's body has left `strikeBodies` (leg 624, t114).
        if (b.spent && lapseOn) {
            rejected.push({ id: b.id, why: '`hits` has reached `hitsMax` (the body is in its death) — `Enemy.hit` '
                + 'refuses every test' });
            continue;
        }
        const lapse = (b.hitsTimer > 0 && lapseOn)
            ? iframeLapse(b.hitsTimer, tick, pressAhead) : null;
        if (b.hitsTimer > 0 && !lapse) {
            rejected.push({ id: b.id, why: `hitsTimer ${b.hitsTimer} — \`Enemy.hit\` `
                + 'refuses while it is up' });
            continue;
        }
        const mine = owed.get(b.id);
        if (mine !== undefined && tick - mine <= SLASH_HIT_TICKS) {
            /**
             * ⛔ THE ONE A TIMER-ONLY RULE GETS WRONG. The press at `mine` has
             * hit tests still to run (`T+1 … T+SLASH_HIT_TICKS`) and the body's
             * `hitsTimer` will not move until one of them lands — so the timer
             * reads 0 and the hit is already on its way.
             */
            rejected.push({ id: b.id, why: `my own press at tick ${mine} still has hit `
                + `tests to run (through ${mine + SLASH_HIT_TICKS}); its hit has not `
                + 'landed yet, so `hitsTimer` reading 0 is not an invitation' });
            continue;
        }
        if (vetoBody) {
            const v = vetoedInRect(player, bodies, facing, scale, vetoBody,
                { pressAhead, iframeLapse: lapseAllowed, ...(geometry ? { geometry } : {}) });
            if (v) {
                rejected.push({ id: b.id, why: `the swing facing ${facing} would kill ${v.id}: ${v.why}`, veto: v });
                continue;
            }
        }
        chosen.push({ id: b.id, as3: b.as3, enemyClass: b.enemyClass, reach,
            direction: facing, rect: b.rect, ...(lapse ? { iframeLapse: lapse } : {}) });
    }
    // NEAREST first, ties broken by id so the order is total and reproducible
    // on both sides of the preview/drive equality.
    chosen.sort((a, b) => (a.reach - b.reach) || (a.id < b.id ? -1 : 1));
    return { chosen, rejected };
}

/**
 * ⛓ seedling-fidelity-bulb D3 — the first body a press facing `direction` would reach AND the veto refuses, with the
 * veto's reason; null when none. `Player.slash`'s own two gates (the rect, then the reach), and `Enemy.hit`'s
 * i-frame gate (a body inside its i-frame takes nothing, so its death is not this press's).
 */
export function vetoedInRect(player, bodies, direction, scale, vetoBody, { pressAhead = 1, iframeLapse: lapseAllowed = true,
    geometry = null } = {}) {
    if (!vetoBody) return null;
    const r = geometry ? geometry.rect(player.x, player.y, direction) : slashRect(player.x, player.y, direction, scale);
    const reachLimit = geometry ? geometry.reach : slashReachFor(scale);
    for (const o of bodies) {
        if (geometry ? !geometry.touches(r, o.rect) : !rectsOverlap(r, o.rect)) continue;
        if (distanceRectPoint(player.x, player.y, o.rect) > reachLimit) continue;
        // ⛓ fidelity L74LEG624 D3: ON, a body whose i-frame lapses anywhere inside the window may take the hit, so it
        // is asked — with no spare test: the veto is the conservative reading, the opposite end of the admission's.
        if ((o.hitsTimer ?? 0) > 0
            && !(CONTACT_FIDELITY.strikeIframeLapse && lapseAllowed !== false
                && iframeLapse(o.hitsTimer, 0, pressAhead, 0))) continue;
        const v = vetoBody(o, player);
        if (v) return { id: o.id, ...v };
    }
    return null;
}

/**
 * ⛓⛓⛓ R9 SLICE 12c″, ⚖ RULING 44 — **HOW OLD THE POLICY'S READING IS, AND
 * WHY THE NUMBER IS ONE AND NOT ZERO.**
 *
 * ⛔ A DRIVER COMMITS ITS KEYS FOR TICK k BEFORE TICK k RUNS (trap 567). So
 * the bodies `decide` is handed are what tick k-1 left: `drive` reads
 * `run.strikeBodies`, and `previewWalk` deliberately LAGS its own forecast by
 * one step for the policy's question (its `bodiesForPolicy` note). The i-frame
 * a body carries in that reading has therefore already been decremented for
 * tick k-1 and has NOT yet been decremented for tick k.
 */
export const CONTACT_READING_LAG = 1;

/**
 * ⛓⛓⛓ R9 SLICE 12c″ — **THE BODY'S i-FRAME AT ONE OFFSET OF THE DASH PATH**,
 * derived from the two lags rather than measured off a fixture.
 *
 * `DASH_DISPLACEMENT.perTick[j]` is the CUMULATIVE offset after `j + 1` ticks,
 * so path offset `j` is where the player stands at the START of game tick
 * `k + 1 + j` — which is the box `Enemy.hitPlayer`'s `collide("Player", x, y)`
 * is tested against there, because `stepChasersNow` runs ABOVE `stepV2` and
 * reads the pre-move player. `Enemy.update` runs `hitUpdate()` and then
 * `hitPlayer()`, so by that tick the timer has been decremented
 * `CONTACT_READING_LAG + 1 + j` times since the reading.
 *
 * ⛓ CONSERVATIVE BY CONSTRUCTION, and in the direction that matters: the live
 * timer FREEZES off screen (`enemyHitUpdate`'s `activeOffScreen || onScreen`
 * gate), so draining it every tick is the FASTEST possible expiry. A window
 * this says is over may still be running in the game; one it says is running
 * cannot be over.
 */
export function projectedHitsTimer(hitsTimer, offset) {
    return (hitsTimer ?? 0) - (CONTACT_READING_LAG + 1 + offset);
}

/**
 * ⛓ fidelity L74LEG624 D3 — **ONE SPARE TEST.** A press admitted on the window's LAST test at the fastest drain is a
 * press with nothing in hand: measured on L6 (R9 slice 12b's equality room, `bob@112,48`), an aim at reading 7 pressed
 * at t37, the body's timer still read 1 at the last test, the press landed nothing, the bob's contact billed at t43 and
 * the preview/drive key equality parted. One spare test (an aim admits a reading ≤ 6) restores both rows; the L74
 * witnesses (readings 5 and 4) are inside it.
 */
export const IFRAME_LAPSE_SPARE_TESTS = 1;

/**
 * ⛓⛓⛓ fidelity L74LEG624 D3 (`CONTACT_FIDELITY.strikeIframeLapse`) — **DOES THIS PRESS'S WINDOW REACH THE LAPSE?**
 *
 * `Enemy.hit`'s `hitsTimer > 0` gate is asked on every TEST tick, `T+1 … T+SLASH_HIT_TICKS` after the press at `T`,
 * not on the press tick. The reading is `CONTACT_READING_LAG` old and the press is `pressAhead` ticks after the
 * decision, so the test at `T+i` reads `projectedHitsTimer(hitsTimer, pressAhead + i - 1)` — derived from the same
 * two lags as the dash's projection, not measured off a fixture. The press can damage iff a test reads ≤ 0; it is
 * ADMITTED iff one does with `IFRAME_LAPSE_SPARE_TESTS` tests still to run after it.
 *
 * ⛓ Measured: L74 leg 624 (`tape-l74-624-press84`/`-press85`, hammer C4): the body's i-frame from its t57 hit lapses at
 * t87 (the reading 4 at t84's decision); an aim at t83 (reading 5) or t84 (reading 4) presses at t84/t85, and its
 * test lands at t87 — `firstTick` below — killing `lavarunner@208,96` before its contact, game and model at 0 px.
 *
 * ⚠ THE FASTEST DRAIN, as `projectedHitsTimer` says: a timer frozen off screen lapses later, so an admitted press
 * may land nothing. That costs the swing (and the `ORDINARY_SWING_PERIOD` after it), never a hit the model bills
 * wrongly — the run's own `Enemy.hit` arm still gates each test.
 *
 * @param {number} spare  tests that must remain after the first landing one (`IFRAME_LAPSE_SPARE_TESTS`; the veto
 *   passes 0 — a body that MIGHT die is vetoed).
 * @returns {?{hitsTimer: number, firstTest: number, firstTick: number}} null when no test of the window reaches it.
 *   `firstTest` is `i` (1-based) of the first test reading ≤ 0; `firstTick` is that test's tick, from `tick`.
 */
export function iframeLapse(hitsTimer, tick, pressAhead = 1, spare = IFRAME_LAPSE_SPARE_TESTS) {
    for (let i = 1; i <= SLASH_HIT_TICKS - spare; i += 1) {
        if (projectedHitsTimer(hitsTimer, pressAhead + i - 1) <= 0) {
            return { hitsTimer, firstTest: i, firstTick: tick + pressAhead + i };
        }
    }
    return null;
}

/**
 * ⛓ THE READING THAT COVERS THE WHOLE DECAY WINDOW, derived from the above:
 * `projectedHitsTimer(t, DASH_DISPLACEMENT.ticks - 1) > 0`. Exported so the
 * number is one derivation with a name rather than a 10 typed in a row.
 */
export const DASH_HARMLESS_TIMER = DASH_DISPLACEMENT.ticks + CONTACT_READING_LAG + 1;

/**
 * ⛓⛓⛓ R9 SLICE 12c″, ⚖ RULING 44 — **IS THIS BODY HARMLESS FOR THE WHOLE
 * DASH, ASKED OF THE RUN'S OWN PREDICATE, OFFSET BY OFFSET.**
 *
 * ⛔ IT CALLS `plannerContactFree` (and through it `enemyHitPlayerFires`)
 * rather than re-spelling `hitsTimer > 0` (⚖ ruling 17, trap 566). That is
 * not decoration: the predicate's OTHER two terms — `destroy` and the death
 * animation — are contact refusals a timer test cannot see, and a body dying
 * in front of a dash is exactly the case a re-spelling would price as danger.
 *
 * ⛓ THE VERDICT IS `'on'` AT EVERY OFFSET, and that is the conservative
 * reading rather than a shrug: neither side of ⚖ ruling 30(c)'s equality
 * holds a camera (`certifyDash` is asked from `{state, bodies}` and nothing
 * else), so the only honest answer to "is it drawn" is the one that assumes
 * it IS and lets the body's own state do all the refusing.
 *
 * @returns {{coversWindow: boolean, firesAt: ?number, refusedAt: ?string}}
 *   `firesAt` is the FIRST path offset at which the body can damage again.
 */
export function harmlessThroughDash(body) {
    let refusedAt = null;
    for (let j = 0; j < DASH_DISPLACEMENT.ticks; j += 1) {
        const verdict = plannerContactFree(
            { ...body, hitsTimer: projectedHitsTimer(body.hitsTimer, j) }, 'on');
        if (!verdict.contactFree) return { coversWindow: false, firesAt: j, refusedAt };
        refusedAt = verdict.refusedAt;
    }
    return { coversWindow: true, firesAt: null, refusedAt };
}

/**
 * ⛓⛓⛓ R9 SLICE 12c — **IS THIS DASH SAFE TO TAKE, ASKED WITH NOTHING BUT
 * WHAT THE WALK ITSELF HAS?** (⚖ ruling 35 safety-first; trap 567.)
 *
 * ⛔⛔ **WHY IT LIVES IN THE POLICY AND NOT IN THE PREVIEW.** The obvious
 * design hands the certification down from `previewWalk`, which owns a chaser
 * FORECAST and could step the bodies over the dash. That is trap 567 exactly:
 * a driver commits its keys for tick k before tick k runs, so `drive` has
 * `run.strikeBodies` — what tick k-1 left — and NOTHING else. A probe better
 * informed than the walk certifies corridors the walk cannot keep, and the
 * preview/drive equality would diverge on the first dash. So the question is
 * asked from `{state, bodies}`, which is what BOTH sides hold.
 *
 * ── WHAT IS PRICED, AND WHAT IS NOT ──────────────────────────────────
 *
 * ⛓ **THE MARGINAL 9 PX, NOT THE CORRIDOR.** The corridor is
 * `probeCorridor`'s and is certified WITH the strikes and now WITH the dash,
 * because the preview steps the impulse. What a dash ADDS is
 * `DASH_DISPLACEMENT` — 8 ticks of surplus velocity carrying the player
 * `DASH_DISPLACEMENT.total` px further along their own travel than the walk
 * would have gone. That extra ground is what nothing has priced, and it is
 * what this prices.
 *
 * ⛓ **THROUGH `encounters.chaseEnvelope`, WHICH IS NOT A SECOND DANGER
 * MODEL.** It is the arc's own sound over-approximation: it grows the body's
 * transcribed hitbox by its class step bound per tick plus its `threatPad`
 * and reports the AABB clearance. Re-used rather than re-spelled, exactly as
 * §23b.4's stance conditions re-used `dangerDuringTransit`.
 *
 * ⛔ **THREE ANSWERS, AND ONLY TWO OF THEM ARE REFUSALS** (⛓ R9 slice 12c″
 * rewrote this list; 12c had two, and the second one was wrong about the
 * game):
 *  1. **No step bound** — a boss or an unpriced tag. `chaseEnvelope` fails by
 *     name here already ("0 would read as static and prove the arena safe");
 *     this converts that into a `dashRefused` row instead of a throw, because
 *     a policy may decline but may not abort a walk.
 *  2. **A body harmless for the WHOLE window** — i.e. one I have just knocked.
 *     ⛓⛓⛓ **IT IS SKIPPED, NOT REFUSED**, and the authority is the game's:
 *     `Enemy.hitPlayer` gates the player-damaging contact on the ENEMY's own
 *     `hitsTimer`, so a struck body cannot damage for its whole 30-tick
 *     i-frame however the `pushed` branch carries it — and `"Enemy"` is not in
 *     `Mobile.solids`, so it cannot block either. `harmlessThroughDash` asks
 *     `plannerContactFree` at every offset of the path. ⚠ 12c refused exactly
 *     this case as UNPRICEABLE and §28.6 measured what that cost: L14's own
 *     parry-walk strikes made its own dashes unpriceable, so the room ⚖ ruling
 *     35(c) was written about was the one room that could not dash. The
 *     coupling was this model's, never the game's (⚖ ruling 44).
 *  3. **A body whose i-frame EXPIRES MID-WINDOW** — harmless up to `firesAt`
 *     and dangerous after it. STILL REFUSED, and now for the narrow reason
 *     rather than the wide one: pricing the remainder needs the body's
 *     position at those offsets, a knocked chase's step bound is not
 *     `moveSpeed` (`priceCrossing`'s own refusal), and reaching for a reading
 *     the walk will not have is trap 567 from the other side. ⚖ Ruling 35
 *     puts safety over speed, so an unpriceable remainder is a refused dash.
 *
 * ⚠ **THE OFFSETS ARE THE IMPULSE'S OWN SHAPE.** `knockbackImpulse` is
 * axis-quantised (a component under half the unit length is dropped), so the
 * direction of travel is taken from the impulse vector itself and scaled by
 * `DASH_DISPLACEMENT.perTick[k] / SLASH_DASH_FORCE`. For a cardinal dash —
 * the only kind any committed corridor takes — that is exact against
 * `DASH_DISPLACEMENT`.
 *
 * ⛓⛓⛓ R9 SLICE 12e″ — **AND THE IMPULSE ARRIVES DEFERRED, SO THIS FUNCTION
 * RESOLVES IT ITSELF.** `combatVerbs.slashSet` names a `force` and no
 * direction, because the direction is the velocity `useItem` reads and
 * `useItem` runs BELOW this tick's movement arms. `dashImpulseAtPress`
 * forecasts that velocity from the walk's own keys with the run's own
 * primitives; the press this arm is asked about is `ticksAhead: 0`, so those
 * keys are `decide`'s own `walkHeld` and nothing is guessed. ⛔ There is no
 * `dvx` on the incoming object to read by accident: the stale direction is
 * not merely unused here, it does not exist.
 *
 * @param {?Set<string>} opts.held  the walk's keys on the press tick.
 * @returns {{certified: boolean, why: ?string, worst: ?object}}
 */
export function dashImpulseAtPress(state, impulse, held) {
    if (!impulse) return { impulse: null, refusal: null };
    // A SETTLED delta — a contact knockback, whose centre is the other body's
    // position and owes nothing to this tick's keys. Spent as it stands.
    if (impulse.force === undefined) return { impulse, refusal: null };
    const v = { x: state.vx ?? 0, y: state.vy ?? 0 };
    const keys = held ?? new Set();
    const atRest = v.x === 0 && v.y === 0;
    /**
     * ⛔⛔ THE PAIR IS ONLY READ WHEN IT IS NEEDED, AND WHEN IT IS NEEDED IT IS
     * REFUSED OFF DRY FLAT GROUND rather than guessed. `speedFrictionFor`
     * picks `SLIDING_*` on ice, `WATER_FRICTION` + a swim burst in water and
     * lava, and the table's own `STAIR_SPEED` on the two stair states — and
     * the swim burst comes off a channel this side cannot read. ⛓ The same
     * bound already sits under `DASH_DISPLACEMENT`, whose 8 ticks and 9 px are
     * `SLASH_DASH_FORCE / DEFAULT_FRICTION` — so a dash certified on any of
     * those terrains was already being priced with the wrong decay, and this
     * refusal closes that hole rather than opening a new one.
     *
     * ⚠ THE TERRAIN TERM READS THE **RAW** STATE, so a `noHazards` run walking
     * over a hazard tile refuses a dash the tick would in fact run at
     * `WALK_SPEED`. That is the SAFE direction (a refused dash, never an
     * unpriced one) and it is stated rather than tidied: the coercion needs
     * the run's `noHazards` list, which the policy is not given.
     */
    if (!atRest) {
        const flags = state.hazard ?? null;
        const wet = flags
            && (flags.inWater || flags.inLava || flags.onIce || flags.onWaterfall);
        const terrain = state.terrain;
        const stair = terrain !== undefined && MOVE_SPEEDS[terrain] !== WALK_SPEED;
        if (wet || stair) {
            return { impulse: null, refusal: 'the dash\'s direction is the velocity '
                + '`useItem` reads — AFTER this tick\'s movement keys — and resolving it '
                + 'needs the tick\'s own `moveSpeed`/friction pair. This player is not on '
                + `dry flat ground (terrain ${terrain}, hazard `
                + `${JSON.stringify(flags)}), where \`speedFrictionFor\` picks a different `
                + 'pair and, in water, one this side cannot read at all (the swim burst is '
                + 'a stepped channel). ⚖ Ruling 35 puts safety over speed, so an '
                + 'unresolvable direction is a refused dash — and `DASH_DISPLACEMENT`\'s '
                + 'own decay is wrong on that ground too' };
        }
    }
    /**
     * ⛓⛓⛓ R9 SLICE 12e″ — **THE VELOCITY `useItem` READS, FORECAST WITH THE
     * RUN'S OWN PRIMITIVES.** `mobileUpdate` is friction -> `input()` -> the
     * sweeps, and `useItem(Main.primary)` is `input()`'s LAST act, so the
     * velocity the dash points along is this tick's post-key one.
     *
     * ⛓ AT REST THE PAIR IS NOT READ AT ALL, AND THAT IS THE CASE THAT
     * DISCRIMINATES. `applyFriction` of the zero vector is the zero vector,
     * and `applyInput` then writes `±moveSpeed` on each held axis — so the
     * normalisation inside `knockbackImpulse` divides the scale straight back
     * out and the direction is the KEYS', exactly, whatever `moveSpeed` is.
     * That is the press R9 kickoff §33 measured the game paying
     * `SLASH_DASH_FORCE` for and this model paying nothing.
     */
    const vAtPress = applyInput(applyFriction(v, DEFAULT_FRICTION), keys, WALK_SPEED);
    return {
        impulse: knockbackImpulse(vAtPress.x, vAtPress.y, impulse.force),
        refusal: null,
    };
}

export function certifyDash(state, bodies, deferred, { held = null } = {}) {
    const { impulse, refusal } = dashImpulseAtPress(state, deferred, held);
    if (refusal) return { certified: false, why: refusal, worst: null, contactFree: [] };
    if (!impulse || (impulse.dvx === 0 && impulse.dvy === 0)) {
        /**
         * ⛓ THE ZERO-LENGTH NO-OP, AND R9 SLICE 12e″ NARROWED WHAT IT COVERS.
         * It is a dash pressed at rest with NO direction key down: `v` is
         * still (0,0) when `useItem` reads it, `point_normalize` no-ops and
         * both guards reject — the game does nothing there either. A dash at
         * rest with a key STARTING that tick is NOT this case; it pays
         * `SLASH_DASH_FORCE` along the key and is priced above.
         */
        return { certified: true, why: 'the impulse is (0,0) — a dash pressed at rest '
            + 'with no direction key down carries the player nowhere, so it adds no '
            + 'ground to price', worst: null,
        contactFree: [] };
    }
    const path = DASH_DISPLACEMENT.perTick.map((carried, k) => ({
        t: k,
        x: state.x + (impulse.dvx / SLASH_DASH_FORCE) * carried,
        y: state.y + (impulse.dvy / SLASH_DASH_FORCE) * carried,
    }));
    let worst = null;
    const contactFree = [];
    for (const b of bodies) {
        /**
         * ⛓⛓⛓ R9 SLICE 12c″, ⚖ RULING 44 — **THE HARMLESS WINDOW, AND IT IS
         * THE GAME'S OWN GATE RATHER THAN THIS FUNCTION'S OPINION.**
         *
         * 12c refused every i-framed body here as UNPRICEABLE, with a true
         * reason: a knocked chase takes the `pushed` branch and the step bound
         * `chaseEnvelope` rests on does not hold. ⛔ But the envelope exists to
         * answer ONE question — can this body reach me — and for a body inside
         * its own i-frame the game answers it first and answers NO:
         * `Enemy.hitPlayer` (`Enemies/Enemy.as:211`) gates the player-damaging
         * contact on the ENEMY's `hitsTimer <= 0`. It may steer wherever the
         * `pushed` branch carries it; it cannot damage from there, and
         * `"Enemy"` is not in `Mobile.solids` so it cannot even block. ⇒ where
         * it MOVES stops mattering, which is why not knowing is no longer a
         * refusal. §28.6's coupling — L14's own strikes making its dashes
         * unpriceable — was a fact about this model, never about the game.
         */
        const window = harmlessThroughDash(b);
        if (window.coversWindow) {
            contactFree.push({ id: b.id, hitsTimer: b.hitsTimer ?? 0,
                refusedAt: window.refusedAt });
            continue;
        }
        if ((b.hitsTimer ?? 0) > 0) {
            /**
             * ⛔ THE MID-WINDOW EXPIRY IS STILL REFUSED, AND THE REASON IS NOT
             * THE OLD ONE. The body is harmless up to `firesAt` and dangerous
             * after it, and pricing that remainder needs its POSITION at those
             * offsets — which nothing on this side has. The envelope's bound
             * does not hold through a knockback, and trap 567 forbids reaching
             * for a better-informed reading than the walk itself will have. So
             * it refuses, and it says WHICH offset it refuses from rather than
             * refusing the whole class.
             */
            return { certified: false, worst: { id: b.id }, contactFree,
                why: `${b.id} is inside its own i-frame (hitsTimer ${b.hitsTimer}) but it `
                    + `EXPIRES MID-DASH: \`Enemy.hitPlayer\` can fire again from path `
                    + `offset ${window.firesAt} of ${DASH_DISPLACEMENT.ticks}. Up to there `
                    + 'it cannot damage; from there it can, and pricing that remainder '
                    + 'needs the body\'s position at those offsets — a knocked chase takes '
                    + 'the `pushed` branch, which does not re-normalize to `moveSpeed`, so '
                    + 'the step bound `chaseEnvelope` rests on does not hold, and a walk '
                    + 'may not certify against a reading it will not have (trap 567). '
                    + 'Under ⚖ ruling 35 an unpriceable remainder is a refused dash' };
        }
        let env;
        try {
            env = chaseEnvelope({ tag: b.tag, cx: b.x, cy: b.y }, path);
        } catch (e) {
            return { certified: false, worst: { id: b.id }, contactFree,
                why: `${b.id} cannot be priced by an envelope at all — ${e.message}` };
        }
        for (const row of env.rows) {
            if (worst === null || row.clearance < worst.clearance) {
                worst = { id: b.id, t: row.t, clearance: Number(row.clearance.toFixed(3)) };
            }
            if (row.clearance <= 0) {
                return { certified: false,
                    contactFree,
                    worst: { id: b.id, t: row.t,
                        clearance: Number(row.clearance.toFixed(3)) },
                    why: `${b.id}'s envelope MEETS the dashed path at offset tick `
                        + `${row.t} (clearance ${row.clearance.toFixed(3)}). The dash `
                        + `carries the player ${DASH_DISPLACEMENT.total} px further `
                        + 'along their own travel than the walk the corridor was '
                        + 'certified on, and that ground is not clear' };
            }
        }
    }
    return { certified: true, why: null, worst, contactFree };
}

/**
 * ONE walk's strike state. Constructed per walk, consulted per tick, and used
 * IDENTICALLY by `previewWalk` and by `drive` — that identity is the point.
 *
 * @param {object} opts.facingToward  `solverBot.facingToward`, injected rather
 *   than imported to keep this module out of `solverBot`'s import cycle.
 * @param {object} opts.facingKeys    `solverBot.FACING_KEYS`.
 * @param {boolean} opts.allowDash    ⚖ ruling 31(c) created it; ⚖ ruling 41
 *   made it roster-wide. See `dashPlan` for what it permits as of 12c′: DASHES
 *   THE PLANNER SCHEDULED, and nothing else.
 * @param {?object} opts.dashPlan  ⚖ ruling 35, R9 slice 12c′ — see below.
 */
/**
 * ⛓⛓⛓ R9 SLICE 12e‴ (⚖ RULING 53) — **THE TALK GUARD: THE SWORD KEY IS ALSO
 * THE TALK KEY, SO A PRESS NEXT TO A SIGN IS A 28-TICK STOP.**
 *
 * `NPCs/NPC.as:191` is `Input.released(p.keys[6])` and `Player.as:59` puts
 * `Key.X` at index 6 as well as index 4 — the SWORD key opens a placed NPC's
 * dialogue, which raises `Game.freezeObjects` until its pages run out. On
 * `r8-d2-19` that was 28 ticks of a walk that thought it was swinging at the
 * Shieldspire (kickoff §36).
 *
 * ⚖ Ruling 53 (user): *"Wouldn't it be better to just not trigger the sign
 * reading? … don't press the button that triggers it in range."* ⇒ the
 * dialogue is NOT priced. It is FORBIDDEN: no press this policy schedules may
 * have its RELEASE inside a circle. `levelRun` still steps a dialogue
 * faithfully if one is somehow opened — that is the model's knowledge, and
 * the recorded-stream pin rests on it — but the planner never plans into one.
 *
 * ── ⛔ THE TRIGGER IS THE RELEASE, WHICH IS THE TICK *AFTER* THE PRESS ──
 *
 * Every press arm here holds `primary` for exactly one tick, so the release
 * lands at `tick + 1` and the position that matters is the one the player
 * will have THEN — which this side cannot know. So the guard is a SAFE
 * OVER-APPROXIMATION: it tests THIS tick's distance against `TALK_RANGE` plus
 * a bound on one tick's travel. It can refuse a press that would in fact have
 * been released just outside a circle; it cannot let one through that would
 * have been released inside. For a constraint whose violation costs 28 ticks
 * and whose false positive costs one re-timed press, that is the correct
 * direction to be wrong in — and the refusals are traced by name so the
 * choice is visible rather than silent.
 *
 * ── The bound, DERIVED ────────────────────────────────────────────────
 *
 * `Mobile.mobileUpdate` is friction -> `input()` -> `moveX(v.x)`/`moveY(v.y)`.
 * Friction only SHRINKS `v`; `applyInput` adds at most `moveSpeed` on each
 * axis; `set slashing`'s dash arm adds at most `SLASH_DASH_FORCE`. So one
 * tick moves the player at most `|v| + moveSpeed*sqrt(2) + SLASH_DASH_FORCE`,
 * and `moveSpeed` is bounded by the largest entry in `MOVE_SPEEDS`. Nothing
 * here is typed.
 */
export const MAX_MOVE_SPEED = Math.max(...MOVE_SPEEDS);

/** One tick's greatest possible displacement, from a velocity. */
export function oneTickTravelBound(vx = 0, vy = 0) {
    return Math.hypot(vx, vy) + MAX_MOVE_SPEED * Math.SQRT2 + SLASH_DASH_FORCE;
}

/**
 * Would a `primary` press decided at THIS tick be released inside a talk
 * circle? Returns the offending circle (with its distance and the guard
 * radius) or `null`.
 *
 * @param {object} state       the player, `{x, y, vx, vy}`
 * @param {object[]} circles   `[{id, tag, ex, ey, talkRange?}]` — `run.talkCircles`
 * @param {number} aheadTicks  how many ticks until the RELEASE (1 for a press
 *   decided now, 2 for an aim whose press lands next tick)
 */
export function talkGuard(state, circles, aheadTicks = 1) {
    if (!circles || circles.length === 0) return null;
    const travel = aheadTicks * oneTickTravelBound(state.vx ?? 0, state.vy ?? 0);
    let worst = null;
    for (const c of circles) {
        // ⛓ fidelity DASHSTEP: a circle's own radius (`run.talkCircles`' `talkRange`, set only under
        // `CONTACT_FIDELITY.statueTalkRange`), else the NPC default.
        const reach = (c.talkRange ?? TALK_RANGE) + travel;
        const d = Math.hypot(c.ex - state.x, c.ey - state.y);
        if (d <= reach && (worst === null || d < worst.distance)) {
            worst = { id: c.id, tag: c.tag, distance: d, guardRadius: reach, aheadTicks,
                ...(c.talkRange !== undefined ? { talkRange: c.talkRange } : {}) };
        }
    }
    return worst;
}

/** The refusal sentence, one spelling, so every arm names the same rule. */
function talkWhy(g, pressTick) {
    return `a \`primary\` press at tick ${pressTick} would be RELEASED inside `
        + `\`${g.id}\`'s talk range — ${g.distance.toFixed(2)} px from it, guard radius `
        + `${g.guardRadius.toFixed(2)} (talkRange ${g.talkRange ?? TALK_RANGE} + ${g.aheadTicks} tick(s) of `
        + 'travel). `NPCs/NPC.as:191` reads the SWORD key as the talk key, so the release '
        + 'would open the dialogue and freeze the player until its pages run out (⚖ ruling '
        + '53). The press is refused, not priced — re-time it or route around the circle.';
}

/**
 * ⛓ fidelity CEREMONY126 D1 (`CONTACT_FIDELITY.ceremonyPressForecast`) — **WOULD A PICKUP'S CEREMONY START ON THE TICK
 * THIS PRESS'S THRUST FIRES?** The thrust a press schedules fires on the next tick; a placed pickup is touched at a
 * tick's top from where the previous tick left the player, and that tick is the ceremony's first `Game.freezeObjects`
 * frame — `genericHit` returns (`Player.as:1075-1078`), the thrust is lost (`levelRun.runFrozenTick`'s
 * `FROZEN_TICK_PRESS`). `aheadTicks` of travel (1 for a press decided now, 2 for an aim whose press lands next tick)
 * against `freeze.pickupGap` (`levelRun.freezeForecastNow`; absent with the key OFF → null, byte-identical). `null`
 * when clear.
 */
export function ceremonyGuard(state, freeze, aheadTicks, { held = null } = {}) {
    if (freeze === null || freeze.pickupGap === null || freeze.pickupGap === undefined) return null;
    if (held === null || !ceremonyExact(freeze)) {
        const bound = aheadTicks * oneTickTravelBound(state.vx ?? 0, state.vy ?? 0);
        return freeze.pickupGap <= bound ? { pickupGap: freeze.pickupGap, bound, aheadTicks } : null;
    }
    /**
     * ⛓ fidelity CEREMONYEXACT D1 — **THE EXACT ANSWER, WHEN THE CALLER SAYS WHAT IT WILL HOLD.** `held` is one held
     * set per tick (`aheadTicks` of them); `freeze.ceremonyStep` (`levelRun.ceremonyStepNow`) steps them with the run's
     * own stepper and names the tick a ceremony would start on. The press is refused only when its thrust's tick (or the
     * press's own, or an aim's press tick) is that ceremony's — the presses the game would actually lose. A pickup
     * farther than `aheadTicks` ticks of the greatest possible travel (`ceremonyReach`, SOUND for n ticks — the 1-tick
     * reach is `oneTickTravelBound`) is not stepped. Without `held` (a 3-argument caller) or without `ceremonyStep`:
     * CEREMONY126's bound, unchanged.
     */
    const reach = ceremonyReach(state.vx ?? 0, state.vy ?? 0, aheadTicks);
    if (freeze.pickupGap > reach) return null;
    CEREMONY_EXACT_COUNTS.stepped += 1;
    const starts = freeze.ceremonyStep(held);
    if (starts === null) {
        CEREMONY_EXACT_COUNTS.cleared += 1;
        return null;
    }
    return { pickupGap: freeze.pickupGap, bound: reach, aheadTicks, exact: true, startsAt: starts.at,
        pickup: `${starts.tag}@${starts.x},${starts.y}` };
}

/** ⛓ fidelity CEREMONYEXACT D1 — does this forecast carry the exact one-tick question (`levelRun.ceremonyStepNow`)? */
export function ceremonyExact(freeze) {
    return freeze !== null && freeze !== undefined && typeof freeze.ceremonyStep === 'function';
}

/**
 * ⛓ fidelity CEREMONYEXACT D1 — the greatest displacement `n` ticks can make from velocity (vx, vy), by the talk
 * guard's own derivation applied tick by tick: each tick adds at most `MAX_MOVE_SPEED * sqrt(2) + SLASH_DASH_FORCE` to
 * the speed (friction only shrinks it), so tick k moves at most `|v| + k * (that)`. n = 1 is `oneTickTravelBound`.
 */
export function ceremonyReach(vx, vy, n) {
    const add = MAX_MOVE_SPEED * Math.SQRT2 + SLASH_DASH_FORCE;
    return n * Math.hypot(vx, vy) + (n * (n + 1) / 2) * add;
}

function ceremonyWhy(c, what) {
    // ⛓ fidelity CEREMONYEXACT D1: an exact refusal names the pickup and the tick its ceremony starts on.
    if (c.exact) {
        return `${c.pickup}'s ceremony starts ${c.startsAt === 0 ? 'on the next tick' : `${c.startsAt} tick(s) after the next`} `
            + `with the keys ${what} sends (stepped: CEREMONYEXACT), and \`genericHit\` returns under `
            + '`Game.freezeObjects` — the thrust would be lost, so the policy stands down';
    }
    return `a pickup is ${c.pickupGap} px away (bound ${c.bound.toFixed(2)} over ${c.aheadTicks} tick(s)): its ceremony `
        + `could start on the tick ${what}'s thrust fires, and \`genericHit\` returns under \`Game.freezeObjects\` — `
        + 'the thrust would be lost, so the policy stands down (CEREMONY126)';
}

export function createStrikePolicy({
    facingToward, facingKeys, allowDash = false, hasSword = true, dashPlan = null,
    talkCircles = [],
    /** ⛓ seedling-fidelity-bulb D3 — see `strikeCandidates`' `vetoBody`. `null`: nothing is asked. */
    vetoBody = null,
    /** ⛓ seedling-fidelity LAPSECOST D1 — see `strikeCandidates`' `iframeLapse`. `true`: the switch decides. */
    iframeLapse: lapseAllowed = true,
    /**
     * ⛓ hammer-phase STRIKE-SLOT (`strikeSlot.STRIKE_SLOT`, ON only) — `() => boolean`: is a `primary` press, with the
     * slot selected NOW, a blade swing? Asked on every `decide`; `false` stands the policy down for that tick (the walk
     * keeps its own keys, an owed aim is dropped). `null` (the default, and OFF): nothing is asked.
     */
    slotIsBlade = null,
    /** ⛓ hammer-phase L12-DASH-2 — another policy's `snapshot()`: this one goes on from there. `null`: a fresh policy. */
    resume = null,
    /**
     * ⛓ hammer-phase SPEAR-ARM (`spearArm.SPEAR_ARM`, ON only) — a non-sword press's geometry
     * (`spearArm.spearStrikeGeometry`), handed to every scan and veto; its `period` replaces the swing period's
     * would-dash guard with the thrust's swallow guard. A geometry policy never dashes. `null`: the sword's, unchanged.
     */
    geometry = null,
} = {}) {
    if (typeof facingToward !== 'function') fail('createStrikePolicy: facingToward is required');
    if (geometry && (allowDash || dashPlan)) fail('createStrikePolicy: a non-sword press geometry has no dash arm');
    if (!facingKeys) fail('createStrikePolicy: facingKeys is required');
    /**
     * ⛓⛓⛓ R9 SLICE 12c′ — **THE PLANNER'S SCHEDULE, AND IT IS WHAT
     * `allowDash: true` NOW PERMITS.**
     *
     * ⛔⛔ **MEASURED: THE FLAG ALONE IS A 2.76× REGRESSION** (§27.7). With
     * `allowDash: true` and nothing else, this policy dashes at whatever body
     * happens to be in reach; the displacement is one the AVOID corridor must
     * then be certified WITH, and the corridor that certifies is a LONGER one.
     * `r9-solve-14` went 145 t → 400 t, valid and zero-hit and 255 ticks
     * worse. Trap 589: an arithmetic that prices a MOVE prices it under a
     * POLICY that chooses it for that reason, and enabling the move without
     * the chooser is a different experiment.
     *
     * ⇒ **THE OPPORTUNISTIC DASH IS RETIRED.** A body-gated press that would
     * dash is refused under `true` exactly as it is under `false`; what
     * changes is only the REASON. What `true` permits is a press this plan
     * SCHEDULED — chosen for the displacement it buys along the route, not
     * for the body it happens to reach (⚖ ruling 35's *"dashing towards the
     * exit"*).
     *
     * ⛓ **AND A PLANNED PRESS COSTS NO AIM TICK AND NO DIRECTION KEY.** `set
     * slashing`'s dash arm knocks the player back along their own VELOCITY
     * (`knockbackImpulse(vx, vy, SLASH_DASH_FORCE)`), not along
     * `slashDirection` — so a press taken for displacement needs no facing,
     * and the walk keeps holding its own keys with `primary` ADDED. That is
     * the whole reason this is a movement primitive and not a strike.
     *
     * ⛔ ONE POLICY OBJECT STILL (⚖ ruling 30(c)): the plan is a constructor
     * argument, so `previewWalk` and `drive` are handed the same schedule and
     * the same refusals. ⚖ Ruling 41 is kept — there is ONE flag state,
     * roster-wide, and no per-room switch; what varies per WALK is the plan,
     * which is what the ruling explicitly leaves to the planner.
     *
     * `{ ticks: number[]|Set<number>, why: string }` — ABSOLUTE tick indices,
     * in the same counter `decide` is called with.
     */
    const plannedTicks = dashPlan
        ? new Set(dashPlan.ticks instanceof Set ? [...dashPlan.ticks] : (dashPlan.ticks ?? []))
        : new Set();
    if (dashPlan && !allowDash) {
        fail('createStrikePolicy: a dashPlan was given with `allowDash: false`. The plan IS '
            + 'the permission the flag grants (⚖ ruling 41), so a scheduled walk on a '
            + 'refusing policy is a corridor certified for presses that will never be '
            + 'taken — the exact preview/drive gap ⚖ ruling 30(c) exists to close.');
    }
    /** body id -> the tick I last pressed at it. */
    const owed = new Map(resume?.owed);
    /**
     * ⛓ MY LAST PRESS AT ANY BODY — the swing-window question, which is about
     * the PLAYER and therefore is not per target the way `owed` is.
     * `slashTimer` is written by the ordinary arm alone and a dash does not
     * refresh it (§23.2 point 2), so the tick of the last press is the whole
     * state this needs.
     */
    let lastPressAt = resume?.lastPressAt ?? null;
    /** The aim taken last tick, awaiting its press. */
    let aimed = resume?.aimed ?? null;
    const trace = [...(resume?.trace ?? [])];

    return {
        /** ⛓ Read-only, for the equality row and for the as-built's counts. */
        get trace() { return trace.map((t) => ({ ...t })); },
        get strikes() { return trace.filter((t) => t.decision === STRIKE_PRESS).length; },
        /**
         * ⛓ R9 slice 12c — the presses that DASHED, derived from the same
         * rows `strikes` counts so the two cannot disagree. Zero on every
         * committed corridor, because the roster-wide default is
         * `allowDash: false` (⚖ ruling 42).
         */
        get dashes() {
            return trace.filter((t) => t.decision === STRIKE_PRESS && t.dash).length;
        },
        /** ⛓ R9 slice 12c — the rows where a dash was refused, either arm. */
        get dashRefusals() { return trace.filter((t) => t.dashRefused).map((t) => ({ ...t })); },
        /**
         * ⛓ R9 slice 12e‴ (⚖ ruling 53) — the presses this policy refused
         * because their RELEASE would have landed inside a talk circle. A
         * positive witness for a constraint that must never be violated: a
         * refusal with no row is a rule nobody can see working (trap 101).
         */
        get talkRefusals() { return trace.filter((t) => t.talkRefused).map((t) => ({ ...t })); },
        /** ⛓ R9 slice 12c′ — the presses `planSwordDash` SCHEDULED and this walk took. */
        get plannedPresses() {
            return trace.filter((t) => t.decision === STRIKE_PRESS && t.planned)
                .map((t) => ({ ...t }));
        },
        /** ⛓ R9 slice 12c′ — the scheduled presses the policy YIELDED, with the reason. */
        get plannedSkipped() {
            return trace.filter((t) => t.plannedSkipped).map((t) => ({ ...t }));
        },
        get aimed() { return aimed; },
        /** ⛓ hammer-phase L12-DASH-2: everything `decide` remembers, for a policy built with `resume` to go on from. */
        snapshot() {
            return { owed: new Map(owed), lastPressAt, aimed: aimed === null ? null : { ...aimed }, trace: [...trace] };
        },

        /**
         * One tick. `walkHeld` is what the walk WOULD hold; the return is what
         * it should hold instead, plus the decision for the trace.
         *
         * @param {object} state    the player, `{x, y}`.
         * @param {object[]} bodies `[{id, as3, rect, hitsTimer}]` — live, at
         *   THIS tick, from whichever side is asking.
         * @param {number} tick
         */
        decide(state, bodies, tick, walkHeld, { slash = null, freeze = null } = {}) {
            if (!hasSword) return { held: walkHeld, decision: STRIKE_NONE };
            if (slotIsBlade !== null && !slotIsBlade()) {
                aimed = null;
                STRIKE_SLOT_COUNTS.stoodDown += 1;
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            /**
             * ⛓ fidelity FROZENPRESS D1 (`CONTACT_FIDELITY.frozenPressForecast`) — **A TICK WHOSE INPUT THE GAME
             * REFUSES IS NOT A TICK THIS POLICY SPENDS.** `freeze` is the run's `freezeForecast` (`strikeDecideOpts`;
             * `null` OFF and on the preview, byte-identical). On a refused tick `Player.input()` returns at its first
             * line (`Player.as:1521`), so an aim key steers nothing and a press is LOST (`levelRun`'s
             * `FROZEN_TICK_PRESS`): the policy stands down (an owed aim is dropped, `owed` untouched, so the body is
             * aimable again once the freeze drains). ⚠ No aim-time half: past this guard the timer is 0, so the
             * press tick can only be refused by a blast contact ON that tick, which depends on where the aim key
             * puts the player — it is caught exactly when that tick is asked (the aim is then dropped here).
             */
            if (freeze !== null && freeze.refusedNext) {
                const dropped = aimed;
                aimed = null;
                FROZEN_PRESS_COUNTS.stoodDown += 1;
                if (dropped !== null || plannedTicks.has(tick)) {
                    FROZEN_PRESS_COUNTS.dropped += 1;
                    trace.push({ tick, decision: STRIKE_NONE, target: dropped?.id ?? null,
                        frozenRefused: { timerNext: freeze.timerNext, contact: freeze.contact ?? null },
                        why: `input is refused at tick ${tick} (frozenTimer ${freeze.timerNext} after its `
                            + '`freezeStep`): a press there is lost, so the policy stands down' });
                }
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            // ── the PRESS half of a two-tick strike ──────────────────
            if (aimed !== null) {
                const target = aimed.id;
                const dash = aimed.dash ?? false;
                /**
                 * ⚖ RULING 53 — LAST CHANCE, AND IT IS NOT REDUNDANT WITH THE
                 * ONE AT THE AIM. The aim was taken a tick ago against a
                 * bound on TWO ticks of travel; this tick's real position is
                 * measured, so a press that drifted into a circle is caught
                 * here with one tick's bound instead of an estimate of two.
                 * The aim is dropped, not deferred: `owed` is untouched, so
                 * the same body is aimable again once the walk is clear.
                 */
                // ⛓ fidelity CEREMONY126 D1: a ceremony starting on the thrust's tick — dropped like the talk refusal.
                // ⛓ fidelity CEREMONYEXACT D1: asked with the one key this arm sends.
                const lateCeremony = ceremonyGuard(state, freeze, 1, { held: [new Set(['primary'])] });
                if (lateCeremony !== null) {
                    aimed = null;
                    CEREMONY_PRESS_COUNTS.press += 1;
                    trace.push({ tick, decision: STRIKE_NONE, target, ceremonyRefused: lateCeremony,
                        why: ceremonyWhy(lateCeremony, 'this press') });
                    return { held: walkHeld, decision: STRIKE_NONE };
                }
                const late = talkGuard(state, talkCircles, 1);
                if (late !== null) {
                    aimed = null;
                    trace.push({
                        tick,
                        decision: STRIKE_NONE,
                        target,
                        talkRefused: late,
                        why: talkWhy(late, tick),
                    });
                    return { held: walkHeld, decision: STRIKE_NONE };
                }
                /**
                 * ⛓ seedling-fidelity-bulb D3 — AND THE VETO, RE-ASKED WITH THIS TICK'S BODIES: the aim was taken
                 * against last tick's, and a Bulb that walked into the rect since would die where it stands.
                 * Dropped like the talk refusal (`owed` untouched).
                 */
                const vetoed = vetoBody
                    ? vetoedInRect(state, bodies, aimed.direction, SLASH_SCALE_NORMAL, vetoBody,
                        { pressAhead: 0, iframeLapse: lapseAllowed, ...(geometry ? { geometry } : {}) })
                    : null;
                if (vetoed) {
                    aimed = null;
                    trace.push({ tick, decision: STRIKE_NONE, target, vetoRefused: vetoed,
                        why: `the press would kill ${vetoed.id}: ${vetoed.why}` });
                    return { held: walkHeld, decision: STRIKE_NONE };
                }
                aimed = null;
                owed.set(target, tick);
                lastPressAt = tick;
                const row = { tick, decision: STRIKE_PRESS, target, held: 'primary', dash,
                    targets: [target] };
                trace.push(row);
                return { held: new Set(['primary']), decision: STRIKE_PRESS, target, dash,
                    targets: [target] };
            }
            /**
             * ⛓⛓⛓ R9 SLICE 12c′ — **THE PLANNED PRESS: A MOVE, NOT A STRIKE.**
             *
             * It lands on THIS tick (`ticksAhead: 0`), because the walk's keys
             * for this tick are what `decide` is returning — where an aim/press
             * pair looks one tick ahead. The forecast is asked with the run's
             * own primitives, so what the press WILL do is known before a key
             * is spent on it.
             *
             * ⛔ A PRESS THAT OPENS NO WINDOW IS SKIPPED, not taken: `gated`
             * and `swallowed` do nothing at all, so pressing would spend the
             * key and buy neither the swing nor the impulse. A `slash` IS
             * taken — it opens the 20-tick window the chain's dashes need, and
             * costs only the key.
             *
             * ⛔ AND A SCHEDULED DASH IS STILL CERTIFIED. ⚖ Ruling 35 puts
             * safety over speed, and `certifyDash` prices the marginal ground
             * the impulse adds against the bodies BOTH SIDES can see — so a
             * refusal here is taken identically by the preview and the drive,
             * and the corridor `planSwordDash` measured is the corridor the
             * walk keeps.
             */
            if (allowDash && plannedTicks.has(tick) && slash && !state.fall) {
                // ⚖ RULING 53 — a SCHEDULED press is still a press, and its
                // release opens the same dialogue. The plan yields rather
                // than triggers; `planSwordDash` is free to schedule the
                // displacement elsewhere on the route.
                // ⛓ fidelity CEREMONY126 D1: a scheduled press yields to a ceremony starting on its thrust's tick.
                // ⛓ fidelity CEREMONYEXACT D1: asked with the walk's keys and the press, as this arm sends them.
                const nearCeremony = ceremonyGuard(state, freeze, 1, { held: [new Set([...walkHeld, 'primary'])] });
                if (nearCeremony !== null) {
                    CEREMONY_PRESS_COUNTS.planned += 1;
                    trace.push({ tick, decision: STRIKE_NONE, planned: true, ceremonyRefused: nearCeremony,
                        why: ceremonyWhy(nearCeremony, 'the scheduled press') });
                    return { held: walkHeld, decision: STRIKE_NONE };
                }
                const near = talkGuard(state, talkCircles, 1);
                if (near !== null) {
                    trace.push({
                        tick,
                        decision: STRIKE_NONE,
                        planned: true,
                        talkRefused: near,
                        why: talkWhy(near, tick),
                    });
                    return { held: walkHeld, decision: STRIKE_NONE };
                }
                const now = slashPressForecast(slash, {
                    tick, ticksAhead: 0, direction: state.direction ?? 0,
                    vx: state.vx ?? 0, vy: state.vy ?? 0,
                });
                const opens = now.outcome === 'dash' || now.outcome === 'slash';
                /**
                 * ⛓ R9 SLICE 12e″ — **THE WALK'S OWN KEYS GO WITH THE
                 * IMPULSE**, because the impulse is DEFERRED: the dash points
                 * along the velocity `useItem` reads, which is this tick's
                 * post-key one. At rest with a direction key starting here
                 * that is the KEY's direction and 9 px of real ground; the
                 * model used to price it as (0,0) and certify nothing.
                 * `walkHeld` and not the returned set — `primary` is not a
                 * direction key and `applyInput` never reads it.
                 */
                const certified = now.outcome === 'dash'
                    ? certifyDash(state, bodies, now.impulse, { held: walkHeld })
                    : { certified: true, why: null, worst: null };
                // ⛓ seedling-fidelity-bulb D3: a scheduled press swings too, and kills what its rect covers.
                const plannedVeto = (opens && vetoBody)
                    ? vetoedInRect(state, bodies, state.direction ?? 0, now.scale, vetoBody,
                        { pressAhead: 0, iframeLapse: lapseAllowed }) : null;
                const verdict = plannedVeto
                    ? { certified: false, why: `the press would kill ${plannedVeto.id}: ${plannedVeto.why}`, worst: null }
                    : certified;
                if (opens && verdict.certified) {
                    /**
                     * ⛓ WHICH BODIES THE RECT COVERS — ALL OF THEM. `slashDirection`
                     * is the player's own travel, so the scan is asked with that
                     * FIXED direction rather than one facing per body, and every
                     * body the rect covers takes the hit the game would give it.
                     * ⚠ The STRIKE arm still names ONE target; §23.8's AVOID
                     * routing is why no committed corridor can tell them apart,
                     * and a row measures exactly that.
                     */
                    const { chosen } = strikeCandidates(state, bodies, {
                        facingToward, owed, tick, scale: now.scale,
                        direction: state.direction ?? 0, pressAhead: 0, iframeLapse: lapseAllowed,
                    });
                    const targets = chosen.map((c) => c.id);
                    for (const id of targets) owed.set(id, tick);
                    lastPressAt = tick;
                    const held = new Set([...walkHeld, 'primary']);
                    trace.push({
                        tick,
                        decision: STRIKE_PRESS,
                        planned: true,
                        dash: now.outcome === 'dash',
                        outcome: now.outcome,
                        direction: state.direction ?? 0,
                        targets,
                        held: [...held].sort().join('+'),
                        why: dashPlan.why ?? null,
                    });
                    return { held, decision: STRIKE_PRESS, planned: true,
                        dash: now.outcome === 'dash', targets, target: targets[0] ?? null };
                }
                trace.push({
                    tick,
                    decision: STRIKE_NONE,
                    planned: true,
                    plannedSkipped: {
                        outcome: now.outcome,
                        why: opens
                            ? `the scheduled dash is NOT CERTIFIED: ${verdict.why}. ⚖ Ruling 35 `
                                + 'puts safety over speed, so the plan yields the press rather '
                                + 'than taking ground nothing has priced.'
                            : `a press here would be \`${now.outcome}\` — ${now.why} No window `
                                + 'opens and no impulse is spent, so the key buys nothing.',
                        worst: verdict.worst ?? null,
                    },
                });
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            /**
             * ⛓⛓⛓ R9 SLICE 12c — **WHAT THIS AIM'S PRESS WILL ACTUALLY DO,
             * BEFORE A DIRECTION KEY IS SPENT ON IT** (⚖ ruling 35).
             *
             * The aim is this tick and the press it earns lands on `tick + 1`,
             * so the forecast ages the run's slash state by exactly that —
             * with the run's own primitives, in the run's own order (see
             * `combatVerbs.slashPressForecast`). Its outcome decides the RECT
             * the scan asks with, because a dash swings a different one.
             *
             * ⛔ `null` WHEN THE CALLER DID NOT SUPPLY IT, and then the scan
             * asks with the plain swing's rect exactly as it did before this
             * parameter existed. That is not a silent default: at
             * `allowDash: false` — the roster-wide default (⚖ ruling 42) — the
             * refusal below already forbids every press that could dash, so
             * the plain rect is the only rect a press can swing and the two
             * arms agree by construction. A row asserts it.
             */
            /**
             * ⚖ RULING 53, AND IT IS TAKEN AT THE AIM FOR THE SAME REASON THE
             * DASH REFUSAL IS: an aim spends a direction key on a press that
             * will not be taken. The press this aim earns lands at `tick + 1`
             * and is RELEASED at `tick + 2`, so the bound is two ticks of
             * travel — and the press arm re-checks with one tick's when the
             * real position is known.
             */
            // ⛓ fidelity CEREMONY126 D1: the press this aim earns would fire its thrust two ticks of travel from here.
            // ⛓ fidelity CEREMONYEXACT D1: with the exact forecast the aim is asked BELOW, once its key is known.
            const aimCeremony = ceremonyExact(freeze) ? null : ceremonyGuard(state, freeze, 2);
            if (aimCeremony !== null) {
                if (bodies.length > 0) {
                    CEREMONY_PRESS_COUNTS.aim += 1;
                    trace.push({ tick, decision: STRIKE_NONE, saw: bodies.length, ceremonyRefused: aimCeremony,
                        why: ceremonyWhy(aimCeremony, 'the press this aim earns') });
                }
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            const aimTalk = talkGuard(state, talkCircles, 2);
            if (aimTalk !== null) {
                trace.push({
                    tick,
                    decision: STRIKE_NONE,
                    saw: bodies.length,
                    talkRefused: aimTalk,
                    why: talkWhy(aimTalk, tick + 1),
                });
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            const forecast = (slash && allowDash)
                ? slashPressForecast(slash, {
                    tick, ticksAhead: 1, direction: state.direction ?? 0,
                    vx: state.vx ?? 0, vy: state.vy ?? 0,
                })
                : null;
            /**
             * ⛔⛔ A PRESS THAT OPENS NO WINDOW CANNOT HIT ANYTHING, so it is
             * not worth an aim tick. `set slashing` has FOUR arms and two of
             * them do nothing at all: `gated` (wanding, firing, spearing, or
             * no sword) and `swallowed` (`slashDashed` up with the swing still
             * open — both arms refused and there is no else). 12b's model
             * scheduled a rect for every one of them; this reads the OUTCOME
             * rather than the flag, which is what makes it a model instead of
             * a guess.
             */
            if (forecast && (forecast.outcome === 'gated' || forecast.outcome === 'swallowed')) {
                trace.push({
                    tick,
                    decision: STRIKE_NONE,
                    saw: bodies.length,
                    pressWouldBe: forecast.outcome,
                    why: `a press at tick ${forecast.at} would be \`${forecast.outcome}\` — `
                        + `${forecast.why} No window opens, so no rect is swung and an aim `
                        + 'tick spent on it would be a direction key of drift for nothing.',
                });
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            const { chosen, rejected } = strikeCandidates(state, bodies,
                { facingToward, owed, tick, scale: forecast?.scale ?? SLASH_SCALE_NORMAL, vetoBody,
                    iframeLapse: lapseAllowed, ...(geometry ? { geometry } : {}) });
            /**
             * ⛔⛔⛔ R9 SLICE 12c′ — **THE OPPORTUNISTIC DASH IS RETIRED, AND
             * THE REFUSAL IS NOW THE SAME UNDER BOTH FLAG STATES.**
             *
             * 12c built the `allowDash: true` arm that TOOK a body-gated dash
             * wherever `certifyDash` certified it, and §27.7 then measured what
             * that buys: `r9-solve-14` 145 t → 400 t, valid, zero-hit, 2.76×
             * worse. The dash was real; the CHOOSER was wrong. A press taken
             * because a body is in reach displaces the player 9 px along
             * whatever travel they happened to have, and the AVOID corridor
             * must then be certified WITH that displacement — the corridor
             * that certifies is longer (trap 589).
             *
             * ⇒ a body-gated press that would DASH is refused under `true`
             * exactly as under `false`; only the REASON differs. What `true`
             * permits is the PLANNED press above, scheduled for the
             * displacement it buys along the route.
             *
             * ⚠ BELOW THE SCAN BECAUSE THE SCAN IS WHAT WRITES THE TRACE. The
             * dash window (20) strictly contains the own-press-owed window
             * (`SLASH_HIT_TICKS`, 5), so asking this first would swallow the
             * per-target rejections and leave the trace unable to say WHY a
             * body was passed over — the two rules answer different questions
             * and a reader needs both.
             *
             * ⛓ IT IS TAKEN AT THE AIM, not at the press: an aim spends a
             * direction key, and a tick spent aiming at a press that will not
             * be taken is a tick of drift for nothing.
             *
             * ⚠ AND UNDER `true` THE SCAN ABOVE ASKED WITH THE DASH RECT,
             * because `slashPressForecast` says this press would dash. The
             * bodies it names are therefore *the ones a dash would have
             * reached* — which is the right list for a refusal row to carry,
             * and is never a list anything acts on.
             */
            /**
             * ⛓ hammer-phase SPEAR-ARM — a thrust has no dash: a press while `spearing` is up is SWALLOWED (`set
             * spearing`'s `!spearing && _s`), so the aim is refused for that reason and the walk keeps its keys.
             */
            if (geometry && chosen.length > 0 && lastPressAt !== null && (tick + 1) - lastPressAt <= geometry.period) {
                SPEAR_ARM_COUNTS.swallowed += 1;
                trace.push({ tick, decision: STRIKE_NONE, saw: bodies.length, rejected,
                    swallowRefused: { lastPressAt, wouldPressAt: tick + 1, period: geometry.period } });
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            const ownWouldDash = forecast
                ? forecast.outcome === 'dash'
                : (lastPressAt !== null && (tick + 1) - lastPressAt < ORDINARY_SWING_PERIOD);
            // ⛓ OPP-DASH-DEFERS: the run's slash state, asked only where the rule above had none to ask (OFF ⇒ `null`)
            // (harvest merge: a geometry policy — SPEAR_ARM's thrust — has no dash arm, so it never asks)
            const anyVerb = forecast || ownWouldDash || geometry ? null : pressDashesByRunSlash(slash, state, tick, chosen);
            const wouldDash = ownWouldDash || anyVerb !== null;
            if (chosen.length > 0 && wouldDash) {
                trace.push({
                    tick,
                    decision: STRIKE_NONE,
                    saw: bodies.length,
                    rejected,
                    dashRefused: {
                        lastPressAt,
                        wouldPressAt: forecast?.at ?? tick + 1,
                        inReach: chosen.map((c) => c.id),
                        opportunistic: true,
                        ...(anyVerb !== null ? { anyVerb: true } : {}),
                        why: anyVerb !== null ? anyVerb.why : forecast
                            ? `a press at tick ${forecast.at} WOULD DASH (${forecast.why}) and `
                                + 'it is an OPPORTUNISTIC one — chosen because a body is in '
                                + 'reach, not for the displacement it buys along the route. '
                                + '⚖ Ruling 35 asks for dashes TOWARD THE EXIT, and §27.7 '
                                + 'measured what the other kind costs: `r9-solve-14` 145 t -> '
                                + '400 t. Only a press `planSwordDash` SCHEDULED may dash; '
                                + 'this one is refused and the walk keeps its keys.'
                            : `a press at tick ${tick + 1} is ${(tick + 1) - lastPressAt} `
                                + `tick(s) after mine at ${lastPressAt} and \`slashTimer\` runs `
                                + `for ${ORDINARY_SWING_PERIOD} — \`set slashing\`'s dash branch `
                                + 'has no `!slashing` term, so it would DASH: a +2 impulse '
                                + 'along travel. `allowDash` is false, so no press may dash at '
                                + 'all and this one is refused rather than certified.',
                    },
                });
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            if (chosen.length === 0) {
                if (rejected.length > 0) {
                    trace.push({ tick, decision: STRIKE_NONE, saw: bodies.length, rejected });
                }
                return { held: walkHeld, decision: STRIKE_NONE };
            }
            const pick = chosen[0];
            /**
             * ⛓ fidelity CEREMONYEXACT D1 — the aim's ceremony question, EXACT: its two ticks stepped with the keys
             * they send (the aim key, then the press alone). Only with the exact forecast (above: the bound otherwise).
             */
            if (ceremonyExact(freeze)) {
                const aimExact = ceremonyGuard(state, freeze, 2,
                    { held: [new Set([facingKeys[pick.direction]]), new Set(['primary'])] });
                if (aimExact !== null) {
                    CEREMONY_PRESS_COUNTS.aim += 1;
                    trace.push({ tick, decision: STRIKE_NONE, saw: bodies.length, target: pick.id,
                        ceremonyRefused: aimExact, why: ceremonyWhy(aimExact, 'the aim and its press') });
                    return { held: walkHeld, decision: STRIKE_NONE };
                }
            }
            aimed = {
                id: pick.id, direction: pick.direction, tick,
                dash: forecast?.outcome === 'dash',
            };
            trace.push({
                tick,
                decision: STRIKE_AIM,
                target: pick.id,
                reach: pick.reach,
                direction: pick.direction,
                saw: bodies.length,
                // ⛓ R9 slice 12c — WHAT THE PRESS THIS AIM EARNS WILL BE, so
                // a trace can answer "which rect did that scan ask with".
                // `null` when the caller supplied no slash state (the
                // `allowDash: false` arm, where the plain rect is the only one
                // a press can swing).
                pressWouldBe: forecast?.outcome ?? null,
                // ⛓ The runners-up, so a trace can answer "why that one" and
                // not only "which one".
                alsoInReach: chosen.slice(1).map((c) => ({ id: c.id, reach: c.reach })),
                rejected,
                // ⛓ fidelity L74LEG624 D3: present only when the pick was admitted INSIDE its i-frame (the switch ON).
                ...(pick.iframeLapse ? { iframeLapse: pick.iframeLapse } : {}),
            });
            return {
                held: new Set([facingKeys[pick.direction]]),
                decision: STRIKE_AIM,
                target: pick.id,
            };
        },

        /**
         * ⛓ R9 slice 12b′: CARRIED **AND ENFORCED** — see the header. False
         * means a press that would land inside `slashTimer` is refused by
         * name; true means the caller has taken responsibility for a corridor
         * certified WITH the +2 displacement, which nothing does yet (the
         * planner-level dash primitive is slice 12c's).
         */
        get allowDash() { return allowDash; },
        /** ⛓ Read-only, for the rows that assert the refusal is not vacuous. */
        get lastPressAt() { return lastPressAt; },
    };
}

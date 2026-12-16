/**
 * wandChaserWindow — ⛓⛓⛓ SEEDLING HAMMER-PHASE WAND-VS-CHASER TIMING: SHOOT A CHASER INTO ITS HARMLESS WINDOW, THEN
 * WALK PAST IT (`WAND_CHASER_WINDOW`, ON by default since the wand-shot group, ⚖ the maintainer 2026-12-16).
 *
 * ⚖ The user approved the slice on 2026-12-05 (*"Wand-vs-chaser pair"*): fidelity built the MODEL half (W74,
 * `CONTACT_FIDELITY.wandShotChaserHit`: a WandShot that stops on a chaser lands `Enemy.hit`, `hitsTimer = 30`), and this
 * is the TIMING half. Report: `CC/docs/cloud-reports/seedling-hammer-wand-chaser.md`.
 *
 * THE GAME FACT (`Enemy.as:141-181`, `:211-221`): a landed hit sets the enemy's `hitsTimer` to 30, and `hitPlayer`
 * acts only while `hitsTimer <= 0` — for 30 ticks the body is harmless and the player walks through it (`"Enemy"` is
 * not in the player's solids). The press is `WAND_WINDOW.fireTick` ticks before the shot leaves, and the shot carries
 * the facing of the tick before it leaves (`wandVerb.WAND_FACING_RULE`). rules-15's L74 r2c2 → L75 pass is this
 * mechanism on the game, five lines on two pages each.
 *
 * MEASURED at this slice's base: that request refuses ON and OFF the model key alike ("the combat ladder is EXHAUSTED"
 * on the Bulb), because no rung presses the wand at a chaser: the walk's own column never lines a shot up with it.
 *
 * ON: a ladder rung, asked before BAIT, for the chasers the corridor's danger names (`hit.sources`), when the selected
 * weapon is the wand and the model stages a wand hit on a chaser (`CONTACT_FIDELITY.wandShotChaserHit`; OFF the shot
 * throws in the model, so the rung refuses by name rather than ask). It is a SEARCH ON FORKS, nothing predicted:
 *   1. one fork walks the corridor with the walk's own per-tick choice (`step`, `driveStepHeld`) until it is hit, dies,
 *      crosses or `branchTicks` pass, recording the player and every target body each tick;
 *   2. a CANDIDATE is (branch tick k, body, one of the four `WAND_DIRECTIONS`) with the body AHEAD of the player along
 *      the direction, within the shot's reach plus the stance's slack, times a STANCE (`centre`: the shot's line within
 *      1 px of the body's centre; `lane`: within `laneHalf - alignMargin`) times a TRACK length from `tracks` (track 0
 *      only with `centre`); ranked track ascending, then k DESCENDING (the latest branch first), then the direction
 *      index, the stance, the body id — a fixed order, no iteration-order ties;
 *   3. each candidate, on its own fork, up to `forks` of them: the walk's first k ticks, then TRACK (the track's ticks,
 *      each holding the one cross-axis key toward the body's line, nothing while within the stance's tolerance), PRESS
 *      (`primary`), the wind-up with the direction's key held on the tick before the shot leaves (its facing), and
 *      then the caller's `finish(fork, keys)`: the corridor's own walk to the aim, re-planned from where the fork
 *      stands (its drive, its checks);
 *   4. a candidate is KEPT only when the fork took no hit and no death, a shot of THIS press landed on a target body
 *      (`run.wandChaserHits`: `landed`, the window opened), and `finish` reached the aim (crossed, for a crossing).
 *      The first kept candidate is the plan; the caller drives its keys on the live run and checks the replay.
 * A `levelRun:` refusal thrown on a fork (a wand KILL of a class whose kill the model does not place, …) refuses that
 * candidate by its first line; any other error is the solver's and propagates.
 *
 * No-hit logic: a plan that takes a hit is never kept. Nothing here reads a level, a coordinate or a class name: the
 * run's bodies, the shot's own constants (`wandVerb`, `wandShot`), the classes' census hitboxes.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_WAND_CHASER_WINDOW=1`) is the
 * whole page wiring. `withWandChaserWindow(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

import { INVENTORY_ITEM_IDS, WAND_DIRECTIONS, WAND_SHOT, WAND_WINDOW, wandShotLifeMax } from './solverView.js';
import { driveStepHeld, waypointReached } from './botDriverV2.js';

export const WAND_CHASER_WINDOW = {
    enabled: globalThis.process?.env?.SEEDLING_WAND_CHASER_WINDOW !== '0',
    /** the corridor walk's ticks a press may branch from */
    branchTicks: 64,
    /**
     * the lane stance's margin (px): the shot's line within the boxes' overlap half-width (`laneHalf`: half the body's
     * census hitbox plus half the shot's box) less this margin of the body's centre
     */
    alignMargin: 2,
    /**
     * the TIMING: the ticks a candidate TRACKS the body's line before its press (each tick holds the one cross-axis key
     * toward it, nothing once in line), so the press waits for the body to come to the shot while staying in its lane
     */
    tracks: Object.freeze([0, 4, 8, 12, 16, 20, 24, 28, 32]),
    /** the forks asked at most (the ranked candidates' head) */
    forks: 48,
};
export const WAND_CHASER_WINDOW_DEFAULT = true;

/**
 * ⛓⛓⛓ SEEDLING HAMMER-PHASE WAND EQUIP ARM (`WAND_WINDOW_EQUIP`, ON by default since the wand-shot group, ⚖ the maintainer 2026-12-16; built ⚖ the user 2026-12-06, *"Wand equip arm"*).
 * Report: `CC/docs/cloud-reports/seedling-hammer-wand-equip.md`.
 *
 * OFF the rung refuses at its weapon gate when the selected weapon is not the wand ("this rung plans no equip"), which
 * on the route is every Wand-holding leg (the sword is selected). ON, a run that HOLDS the plain wand in a slot but has
 * another one selected plays each candidate as: select the wand's slot on the press tick, press, the wind-up, select
 * the slot the run arrived with again once the shot has left, then the caller's `finish`. Every fork check is the
 * rung's own (no hit, no death, the shot landed, the aim reached).
 *
 * THE GAME FACT: the select is a write to `Main.primary` (the tape's `equips` field, `Bot.as` R4 — the game's own
 * inventory screen freezes the world, `Inventory.as:199-217`, so it spends no world tick); X is
 * `useItem(Main.primary)` on the press (`Player.as:1561-1563`, `:1575-1602`: slot item 2 → `wanding = true`); the shot
 * reads the `wanding` flag and the facing when it leaves (`Player.as:994-1002`), never `Main.primary`, so selecting the
 * old slot after it left changes nothing about it. The Fire Wand (item 5) is not this arm's: its press is `wanding`
 * AND `firing`, which `levelRun.weaponForPress` refuses.
 *
 * ⛓ THE THREAD: the solve worker and node, like the rung (`?seedlingSolverEnv=…;SEEDLING_WAND_WINDOW_EQUIP=1`).
 */
export const WAND_WINDOW_EQUIP = {
    enabled: globalThis.process?.env?.SEEDLING_WAND_WINDOW_EQUIP !== '0',
};
export const WAND_WINDOW_EQUIP_DEFAULT = true;

/** Run `fn` with `WAND_WINDOW_EQUIP` set to `enabled`, restoring the previous value. */
export function withWandWindowEquip(enabled, fn) {
    const was = WAND_WINDOW_EQUIP.enabled;
    WAND_WINDOW_EQUIP.enabled = enabled === true;
    const restore = () => { WAND_WINDOW_EQUIP.enabled = was; };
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

/** The instrument (ON only): asks the arm took (`armed`), its forks, kept plans, and the slots it found. */
export const WAND_WINDOW_EQUIP_COUNTS = { armed: 0, noSlot: 0, forks: 0, kept: 0, driven: 0, rows: [] };

export function resetWandWindowEquipCounts() {
    WAND_WINDOW_EQUIP_COUNTS.armed = 0;
    WAND_WINDOW_EQUIP_COUNTS.noSlot = 0;
    WAND_WINDOW_EQUIP_COUNTS.forks = 0;
    WAND_WINDOW_EQUIP_COUNTS.kept = 0;
    WAND_WINDOW_EQUIP_COUNTS.driven = 0;
    WAND_WINDOW_EQUIP_COUNTS.rows.length = 0;
}

/**
 * The slot the equip arm selects: the plain wand's slot in `inventorySlots` (`INVENTORY_ITEM_IDS.wand`), or -1 when
 * the run holds none. A run whose wand is fused (the Fire Wand) holds no plain wand slot.
 */
export function wandWindowEquipSlot(inventorySlots) {
    return (inventorySlots ?? []).indexOf(INVENTORY_ITEM_IDS.wand);
}

/**
 * How the rung would hold the wand for its press: `{slot: null}` with the wand selected, `{slot, prior, from}` when the
 * equip arm can select it, `null` when no plain wand is available (another weapon selected, and the arm OFF, without a
 * plain wand slot or without a selected slot). The LADDER asks this first: on `null` the rung does not apply, so it is
 * not asked, writes no row and leaves the refusal before it standing. `deriveWandWindowPass` gates on the same answer.
 */
export function wandWindowArm({ weapon, inventorySlots = null, primary = null }) {
    if (weapon === 'wand') return { slot: null };
    if (!WAND_WINDOW_EQUIP.enabled || !Number.isInteger(primary)) return null;
    const slot = wandWindowEquipSlot(inventorySlots);
    return slot < 0 ? null : { slot, prior: primary, from: weapon ?? null };
}

/** The instrument (ON only): `asked`, `candidates`, `forks`, `kept`, `driven`, and the last 32 decisions. */
export const WAND_CHASER_WINDOW_COUNTS = { asked: 0, candidates: 0, forks: 0, kept: 0, driven: 0, rows: [] };

export function resetWandChaserWindowCounts() {
    WAND_CHASER_WINDOW_COUNTS.asked = 0;
    WAND_CHASER_WINDOW_COUNTS.candidates = 0;
    WAND_CHASER_WINDOW_COUNTS.forks = 0;
    WAND_CHASER_WINDOW_COUNTS.kept = 0;
    WAND_CHASER_WINDOW_COUNTS.driven = 0;
    WAND_CHASER_WINDOW_COUNTS.rows.length = 0;
}

function note(row) {
    WAND_CHASER_WINDOW_COUNTS.rows.push(row);
    if (WAND_CHASER_WINDOW_COUNTS.rows.length > 32) WAND_CHASER_WINDOW_COUNTS.rows.shift();
}

/** Run `fn` with `WAND_CHASER_WINDOW` set to `enabled`, restoring the previous value (`withBulbShove`'s shape). */
export function withWandChaserWindow(enabled, fn) {
    const was = WAND_CHASER_WINDOW.enabled;
    WAND_CHASER_WINDOW.enabled = enabled === true;
    const restore = () => { WAND_CHASER_WINDOW.enabled = was; };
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

const NO_KEYS = new Set();
const isVertical = (d) => Math.abs(WAND_DIRECTIONS[d].vx) < 1e-9;
/** How far (px) the shot's line may pass from a body's centre on the cross axis and still meet its box. */
const laneHalf = (box, d) => (isVertical(d) ? (box?.w ?? 0) + WAND_SHOT.wand.hitbox.w : (box?.h ?? 0) + WAND_SHOT.wand.hitbox.h) / 2;
const alignTol = (box, d) => Math.max(1, laneHalf(box, d) - WAND_CHASER_WINDOW.alignMargin);
/** The two stances a candidate may line up to: the shot through the body's centre, or anywhere in its lane. */
const ALIGNS = Object.freeze([
    Object.freeze({ name: 'centre', tol: () => 1 }),
    Object.freeze({ name: 'lane', tol: alignTol }),
]);
/** The shot's reach along its direction: its spawn offset plus its whole life of travel (`WandShot.as`). */
const shotReach = (d) => {
    const { vx, vy, offsetX, offsetY } = WAND_DIRECTIONS[d];
    return Math.hypot(offsetX, offsetY) + wandShotLifeMax(vx, vy) * Math.hypot(vx, vy);
};

/** The fixed candidate order (an emitted tape is an artifact: no tie is broken by iteration order). */
function rankCandidates(a, b) {
    return a.track - b.track || b.k - a.k || a.d - b.d
        || (a.align < b.align ? -1 : a.align > b.align ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** A fork-side refusal of the MODEL (`levelRun: …`) refuses the candidate; anything else is the solver's. */
function modelRefusal(e) {
    const m = String(e?.message ?? '');
    return m.startsWith('levelRun:') ? m.split('\n')[0].slice(0, 200) : null;
}

/**
 * Derive the pass (ON only; the caller has checked the switch). Returns `{keys, transition, target, branch, direction,
 * align, pressAt, landedAt, ticks}` for the first kept candidate, else `{keys: null, why}`.
 *
 * @param {object} run the live run (read only)
 * @param {object} o
 * @param {string[]} o.targets the corridor danger's chaser ids
 * @param {() => ?object} o.fork a fresh fork at the live run's state (null: the deadline tripped)
 * @param {{x:number, y:number}[]} o.corridor the walk's waypoints from the live run's position to the aim
 * @param {number} o.tolerance the walk's arrival tolerance
 * @param {(f: object, keys: Set<string>[]) => {ok: boolean, transition?: ?object, why?: string}} o.finish the walk
 *     from the fork's position to the aim, its keys pushed onto `keys`
 * @param {boolean} o.modelStagesHit `CONTACT_FIDELITY.wandShotChaserHit`
 * @param {?string} o.weapon the selected primary weapon (`run.progress('primaryWeapon')`)
 * @param {object} o.classes `ENEMY_CLASSES` (the census hitboxes)
 * @param {?number[]} [o.inventorySlots] the run's slot array (`run.progress('inventorySlots')`; the equip arm only)
 * @param {?number} [o.primary] the selected slot (`run.progress('primary')`; the equip arm only)
 */
export function deriveWandWindowPass(run, { targets, fork, corridor, tolerance, finish, modelStagesHit, weapon, classes,
    inventorySlots = null, primary = null }) {
    WAND_CHASER_WINDOW_COUNTS.asked += 1;
    const no = (why) => {
        note({ t: run.ticksCompleted, level: run.level, targets, refused: why });
        return { keys: null, why };
    };
    if (!modelStagesHit) {
        return no('the model does not stage a wand hit on a chaser (`CONTACT_FIDELITY.wandShotChaserHit` is off): a shot '
            + 'that meets one throws, so no window can be planned');
    }
    // ⛓ WAND_WINDOW_EQUIP (OFF: the gate below is the rung's own, unchanged): select the wand for the press, then back
    const held = wandWindowArm({ weapon, inventorySlots, primary });
    if (held === null) {
        if (!WAND_WINDOW_EQUIP.enabled) {
            return no(`the selected weapon is ${weapon ?? 'none'}, not the wand (this rung plans no equip)`);
        }
        WAND_WINDOW_EQUIP_COUNTS.noSlot += 1;
        return no(`the selected weapon is ${weapon ?? 'none'}, and the equip arm finds no plain wand slot to select `
            + `(slots [${(inventorySlots ?? []).join(', ')}])`);
    }
    const arm = held.slot === null ? null : held;
    if (arm !== null) WAND_WINDOW_EQUIP_COUNTS.armed += 1;
    if (targets.length === 0) return no('the corridor\'s danger names no chaser');
    if (typeof fork !== 'function') return no('the segment has no fork to try a shot on');
    if (!Array.isArray(corridor) || corridor.length === 0) return no('the walk has no corridor to branch a press from');
    // the walk's own per-tick choice along the corridor (`drive`'s `driveStepHeld`, no strike): null once arrived
    let wi = 0;
    const step = (f) => {
        while (wi < corridor.length - 1 && waypointReached(f.state, corridor[wi], tolerance, true)) wi += 1;
        if (wi === corridor.length - 1 && waypointReached(f.state, corridor[wi], tolerance, false)) return null;
        return new Set(driveStepHeld(f, corridor[wi], tolerance));
    };
    const hits0 = run.ledger('playerHits').length;
    const deaths0 = run.ledger('playerDeaths').length;
    const bodiesOf = (run) => (run.entities('chasers') ?? []).filter((c) => targets.includes(c.id)); // a fork's, or the live run's
    // 1. the corridor walk on one fork, tick by tick
    const base = fork();
    if (base === null) return no('the caller\'s deadline tripped inside the rung\'s fork');
    const baseKeys = [];
    const frames = [];
    try {
        for (let t = 0; t < WAND_CHASER_WINDOW.branchTicks; t += 1) {
            frames.push({ x: base.state.x, y: base.state.y, bodies: bodiesOf(base).map((c) => ({ ...c })) });
            const h = step(base);
            if (h === null) break;
            const { transition } = base.advance(h);
            baseKeys.push(h);
            if (transition || base.ledger('playerHits').length > hits0
                || base.ledger('playerDeaths').length > deaths0) break;
        }
    } catch (e) {
        const why = modelRefusal(e);
        if (why === null && e?.name !== 'BotDriverV2Error') throw e;
        // the walk's frames so far still rank candidates
    }
    // 2. the candidates, ranked
    const candidates = [];
    for (let k = 0; k < frames.length; k += 1) {
        const p = frames[k];
        for (const c of p.bodies) {
            if (c.destroy || c.dying || c.hitsTimer > 0) continue;
            const slack = (classes[c.tag]?.hitbox?.w ?? 0) / 2 + 1;
            for (let d = 0; d < WAND_DIRECTIONS.length; d += 1) {
                const { vx, vy } = WAND_DIRECTIONS[d];
                const along = isVertical(d) ? (c.y - p.y) * Math.sign(vy) : (c.x - p.x) * Math.sign(vx);
                const across = isVertical(d) ? c.x - p.x : c.y - p.y;
                if (!(along > 0) || along > shotReach(d) + slack) continue;
                for (const al of ALIGNS) {
                    const tol = al.tol(classes[c.tag]?.hitbox, d);
                    for (const track of WAND_CHASER_WINDOW.tracks) {
                        if (track === 0 && al.name !== ALIGNS[0].name) continue; // no tracking: the stance is the walk's
                        candidates.push({ k, id: c.id, d, track, align: al.name, tol, across: Math.abs(across) });
                    }
                }
            }
        }
    }
    candidates.sort(rankCandidates);
    WAND_CHASER_WINDOW_COUNTS.candidates += candidates.length;
    if (candidates.length === 0) {
        return no(`no branch tick of the corridor's first ${frames.length} has a target body ahead of the player within `
            + 'a shot\'s reach on any of the four facings');
    }
    // 3–4. each candidate on its own fork
    const whys = new Map();
    const tally = (why) => whys.set(why, (whys.get(why) ?? 0) + 1);
    const asked = candidates.slice(0, WAND_CHASER_WINDOW.forks);
    for (const cand of asked) {
        const f = fork();
        if (f === null) return no('the caller\'s deadline tripped inside the rung\'s fork');
        WAND_CHASER_WINDOW_COUNTS.forks += 1;
        if (arm) WAND_WINDOW_EQUIP_COUNTS.forks += 1;
        const keys = [];
        /** the arm's slot selections, `{i, slot}` at the key index they precede (`playWallFlyerKill`'s shape) */
        const equips = [];
        const select = (slot) => {
            f.equipNow(slot);
            equips.push({ i: keys.length, slot });
        };
        const wch0 = (f.wandChaserHits ?? []).length;
        const hurt = () => f.ledger('playerHits').length > hits0 || f.ledger('playerDeaths').length > deaths0;
        const adv = (h) => {
            keys.push(h);
            return f.advance(h).transition ?? null;
        };
        let out;
        try {
            out = (() => {
                for (let i = 0; i < cand.k; i += 1) if (adv(baseKeys[i]) || hurt()) return 'the walk before the branch';
                const dir = WAND_DIRECTIONS[cand.d];
                // TRACK: `track` ticks holding the cross-axis key toward the body's line (nothing once in line), the timing
                for (let i = 0; i < cand.track; i += 1) {
                    const c = bodiesOf(f).find((b) => b.id === cand.id);
                    if (!c || c.destroy || c.dying) return 'the body left before the press';
                    const err = isVertical(cand.d) ? c.x - f.state.x : c.y - f.state.y;
                    const key = Math.abs(err) <= cand.tol ? null
                        : isVertical(cand.d) ? (err > 0 ? 'right' : 'left') : (err > 0 ? 'down' : 'up');
                    if (adv(key ? new Set([key]) : NO_KEYS) || hurt()) return 'hit or crossed while tracking';
                }
                const pressAt = keys.length;
                if (arm) select(arm.slot);
                if (adv(new Set(['primary'])) || hurt()) return 'hit or crossed on the press';
                for (let w = 1; w < WAND_WINDOW.fireTick; w += 1) {
                    if (adv(w === WAND_WINDOW.fireTick - 1 ? new Set([dir.name]) : NO_KEYS) || hurt()) {
                        return 'hit or crossed in the wind-up';
                    }
                }
                if (arm) select(arm.prior); // the shot has left: it reads `wanding`, not the slot
                const fin = finish(f, keys);
                if (hurt()) {
                    const h = f.ledger('playerHits')[hits0];
                    return h ? `hit after the press (t${h.t} by ${h.source}:${h.id})` : 'died after the press';
                }
                if (!fin.ok) return `the walk after the press: ${fin.why}`;
                const landed = (f.wandChaserHits ?? []).slice(wch0).find((w) => w.landed && targets.includes(w.id));
                if (!landed) {
                    return (f.wandShots ?? []).length > 0 ? 'the shot opened no target\'s window (the walk was not a window pass)'
                        : 'the press fired no shot';
                }
                return { pressAt, landedAt: landed.t, landedOn: landed.id, transition: fin.transition ?? null };
            })();
        } catch (e) {
            const why = modelRefusal(e) ?? (e?.name === 'BotDriverV2Error' ? String(e.message).split('\n')[0].slice(0, 160)
                : null);
            if (why === null) throw e;
            out = `refused on the fork: ${why}`;
        }
        if (typeof out === 'string') {
            tally(out);
            continue;
        }
        WAND_CHASER_WINDOW_COUNTS.kept += 1;
        const kept = { keys, transition: out.transition, target: out.landedOn, branch: cand.k, track: cand.track,
            stance: cand.align,
            direction: WAND_DIRECTIONS[cand.d].name, pressAt: out.pressAt, landedAt: out.landedAt,
            ticks: keys.length, ...(arm ? { equips, equippedFrom: arm.from } : {}) };
        if (arm) WAND_WINDOW_EQUIP_COUNTS.kept += 1;
        note({ t: run.ticksCompleted, level: run.level, targets, kept: { ...kept, keys: undefined } });
        return kept;
    }
    const summary = [...whys].map(([w, n]) => `${n}× ${w}`).join('; ');
    return no(`${asked.length} of ${candidates.length} candidate press(es) tried on forks, none kept [${summary}]`);
}

/**
 * Drive a kept pass on the live run (the caller's perTick), checked against its fork: the same crossing, no hit, no
 * death, a landed wand hit on the target. `fail(message)` refuses. A pass the equip arm kept carries `equips`
 * (`{i, slot}`); `equip(slot)` is the segment's own selection (`run.equipNow` + `solverEquips`), applied before key `i`.
 */
export function driveWandWindowPass(run, perTick, derived, fail, equip = null) {
    const hits0 = run.ledger('playerHits').length;
    const deaths0 = run.ledger('playerDeaths').length;
    const wch0 = (run.wandChaserHits ?? []).length;
    const equips = derived.equips ?? [];
    if (equips.length > 0 && typeof equip !== 'function') {
        fail(`the wand window past ${derived.target} selects slots, and the caller passed no equip`);
    }
    let transition = null;
    let e = 0;
    for (let i = 0; i < derived.keys.length; i += 1) {
        while (e < equips.length && equips[e].i === i) { equip(equips[e].slot); e += 1; }
        const h = derived.keys[i];
        perTick.push(h);
        const o = run.advance(h);
        if (o.transition) transition = o.transition;
    }
    while (e < equips.length) { equip(equips[e].slot); e += 1; }
    if (equips.length > 0) WAND_WINDOW_EQUIP_COUNTS.driven += 1;
    if (run.ledger('playerHits').length !== hits0 || run.ledger('playerDeaths').length !== deaths0) {
        fail(`the wand window past ${derived.target} was hit on the live run, which its fork was not`);
    }
    if ((transition === null) !== (derived.transition === null)) {
        fail(`the wand window past ${derived.target} ${transition ? 'crossed' : 'did not cross'} where its fork did not`);
    }
    if (!(run.wandChaserHits ?? []).slice(wch0).some((w) => w.landed && w.id === derived.target)) {
        fail(`the wand window's shot did not land on ${derived.target} on the live run, as it did on its fork`);
    }
    WAND_CHASER_WINDOW_COUNTS.driven += 1;
    return { kind: 'wand-window', target: derived.target, ticks: derived.ticks, direction: derived.direction,
        branch: derived.branch, pressAt: derived.pressAt, landedAt: derived.landedAt, transition };
}

/** The shot's damage for a plain wand — a row's reading, not a decision (the model applies it). */
export const WAND_WINDOW_SHOT_DAMAGE = WAND_SHOT.wand.damage;

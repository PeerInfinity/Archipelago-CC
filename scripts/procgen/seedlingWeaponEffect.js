/**
 * tile-weapon-effect: THE WEAPON-EFFECT TABLE. Can kill arm A CLEAR a chaser of class C without the player taking a hit?
 * (history repo, `CC/docs/cloud-reports/cloud-report-rules-l72-weapon-witness.md` §4, §6.2 (a); the formula corrected by
 * rules-weapon-table from `cloud-report-rules-enemy-weapon-witness.md` §3 "General correction".)
 *
 * ⛔ APPLIED ONLY WHERE A GAME WITNESS AGREES (⚖ the maintainer 2026-12-12 "Keep 4 rules; fix table later"): `WITNESSED`
 * below, today the LavaRunner alone. Widening it is a question for the maintainer, not for this file.
 *
 * Per class C (a transcribed chaser, `chasers.CHASERS`) and arm flag A (`KILL_ARM_ITEMS`), A clears C iff
 *   (1) ONE DELIVERY: ⌈C.kill.hits / A.damage⌉ = 1 (`Enemy.hitsMax`, `Enemy.as:22`; `LavaRunner.as:41`); OR
 *   (2) ON-BODY: A's own hit rect reaches a body whose box overlaps the player's (`Enemy.hitPlayer` contact,
 *       `Enemy.as:211-221`), for EVERY such overlap position (some facing). The sword's slash rect (`combatVerbs.slashRect`,
 *       `Player.as:929-950`), the spear's thrust (`presses.spearHitRect`, `Player.as:971-980`), the dark shield's bump
 *       (`bobBossFight.playerShieldRect`, `Player.as:1691-1709`), the wand shot's box at its spawn (`wandVerb.WAND_DIRECTIONS`
 *       offset = `WAND_SPAWN_REACH`, `Player.as:994-1001`; `WAND_SHOT.wand.hitbox`, `WandShot.as:62`); OR
 *   (3) THE CADENCE: a standing player facing a body that walks in on the production chaser port (`chasers.chaserStep`)
 *       lands EVERY delivery before the body threatens, at EVERY speed the class chases at (`chaseSpeedsOf`):
 *       - a landing is possible whenever the body is inside the arm's LANDING BAND `[near, far]` (`landingBand`) and its
 *         i-frames are over (`Enemy.hit` returns while `hitsTimer > 0`; one landing re-arms `ENEMY_IFRAMES`, `Enemy.as:24`).
 *         `far` is the arm's FARTHEST reach, for the Wand its spawn box carried over the shot's travel
 *         (`WAND_SHOT_CULL.travel` = `tilesMove · Tile.w`, `WandShot.as:23,66`), so the first landing is there;
 *       - the landing knocks the body back by A's force (`bobBossFight.enemyKnockbackV`, `Enemy.knockback`, `Enemy.as:247-255`)
 *         ONLY for a class that takes knockback (`chasers.chaserKnocksBack`: the Puncher overrides `knockback()` empty);
 *       - the body is stepped by `chaserStep` between deliveries;
 *       - the THREAT is the class's own: a class with a timed attack (`chasers.chaserHasAttack`, the Puncher) by its attack
 *         decision (`chaserAttackDecision`, its `range`) plus its wind-up (`stepSpriteAnim` to `endAnim`), landing only while
 *         `hitsTimer <= 0` and its punch box (`puncherPunchRect`) holds the player — NOT body overlap (its mover stops against
 *         the player, `Puncher.as:48`, which the free move here does not); every other class by
 *         body overlap while `hitsTimer <= 0` (`chaserContactHits`), by its drop point (`dropPointCovered`, a class with a
 *         `drop`), and by a numeric census reach (`ENEMY_CLASSES[C].reach.px`, the BobSoldier's sword) — the earliest.
 *
 * ROOM TERMS ARE OUT on purpose: no space to retreat behind the stance, no wall to pin a knocked-back body against. Without
 * them the table may say NO where the game says YES (the Puncher with the Wand, `STRICTER_THAN_GAME`): the stricter side,
 * which the standing rule allows. Also NOT modelled (each named in the rules-weapon-table report): the shot's flight time
 * (the band assumes the player times the press to meet the body there), a kill's explosion (`Enemy.as:204-205`), and the
 * class's leash (the body always chases).
 *
 * No number is typed here: every damage, force, box, hits, i-frame, speed, range and wind-up figure is read from the JS
 * model. The only class names are `WITNESSED`'s and `STRICTER_THAN_GAME`'s, and the only levels `WITNESS_COUNTEREXAMPLES`'s
 * (records for the pins, never read by a rule).
 */
import {
    CHASERS, chaserStep, chaserBoxAt, chaserKnocksBack, chaserHasAttack, chaserAttackDecision, chaserContactHits,
    chaserDropOf, dropPointCovered, puncherPunchRect, stepSpriteAnim,
} from '../../frontend/modules/seedlingDemo/chasers.js';
import { ENEMY_CLASSES, ENEMY_IFRAMES } from '../../frontend/modules/seedlingDemo/combat.js';
import { SWORD_DAMAGE, SWORD_FORCE, slashRect } from '../../frontend/modules/seedlingDemo/combatVerbs.js';
import { SPEAR_DAMAGE, spearHitRect, pressRectTouches } from '../../frontend/modules/seedlingDemo/presses.js';
import { SPEAR_FORCE } from '../../frontend/modules/seedlingDemo/lightBoss.js';
import { SHIELD_FORCE, DARK_SHIELD_DAMAGE, enemyKnockbackV, playerShieldRect } from '../../frontend/modules/seedlingDemo/bobBossFight.js';
import { WAND_SHOT, WAND_SHOT_CULL } from '../../frontend/modules/seedlingDemo/wandShot.js';
import { WAND_DIRECTIONS } from '../../frontend/modules/seedlingDemo/wandVerb.js';
import { rect, rectsOverlap } from '../../frontend/modules/seedlingDemo/levelWorld.js';
import * as PP from '../../frontend/modules/seedlingDemo/playerPhysicsV1.js';

const DIRS = [0, 1, 2, 3];
/** The player's box at (x, y) (`Player.as:295` normalHitbox, `playerPhysicsV1.HITBOX`). */
export const playerBox = (x, y, hb = PP.HITBOX) => rect(x - hb.originX, y - hb.originY, hb.width, hb.height);

/** The wand shot's box at its spawn for facing d (`WandShot.as` setHitbox; `wandVerb.WAND_DIRECTIONS` offsets). */
function wandSpawnBox(x, y, d) {
    const { offsetX, offsetY } = WAND_DIRECTIONS[d];
    const hb = WAND_SHOT.wand.hitbox;
    return rect(Math.trunc(x + offsetX) - hb.originX, Math.trunc(y + offsetY) - hb.originY, hb.w, hb.h);
}

/**
 * The arm table. `damage` = the LEAST the flag admits (the strict side: `hasSword` holds for the plain sword,
 * `SWORD_DAMAGE.sword`). `touches(px, py, d, box)` = does the arm's own rect, from a player at (px, py) facing d, hit box.
 * `travel` = how far past its own rect the arm carries a hit (0 for a melee rect; the wand shot's travel).
 */
export const ARM_EFFECT = Object.freeze({
    hasSword: Object.freeze({
        damage: Math.min(...Object.values(SWORD_DAMAGE)), force: SWORD_FORCE, travel: 0,
        touches: (px, py, d, box) => rectsOverlap(slashRect(px, py, d), box),
        cite: 'combatVerbs SWORD_DAMAGE/SWORD_FORCE/slashRect (Player.as:115-116,924,929-950)',
    }),
    hasSpear: Object.freeze({
        damage: SPEAR_DAMAGE, force: SPEAR_FORCE, travel: 0,
        touches: (px, py, d, box) => pressRectTouches(spearHitRect(px, py, d), box),
        cite: 'presses SPEAR_DAMAGE/spearHitRect, lightBoss SPEAR_FORCE (Player.as:144-145,971-989)',
    }),
    hasDarkShield: Object.freeze({
        damage: DARK_SHIELD_DAMAGE, force: SHIELD_FORCE, travel: 0,
        // the bump runs only while the player moves (`v.length > 0`); the rect follows the moving facing
        touches: (px, py, d, box) => {
            const vx = d === 0 ? 1 : d === 2 ? -1 : 0;
            const r = playerShieldRect({ x: px, y: py, direction: d, vx }, false);
            return !!r && rectsOverlap(r, box);
        },
        cite: 'bobBossFight DARK_SHIELD_DAMAGE/SHIELD_FORCE/playerShieldRect (Player.as:211,242,1691-1709)',
    }),
    hasWand: Object.freeze({
        damage: WAND_SHOT.wand.damage, force: WAND_SHOT.force, travel: WAND_SHOT_CULL.travel,
        touches: (px, py, d, box) => rectsOverlap(wandSpawnBox(px, py, d), box),
        cite: 'wandShot WAND_SHOT/WAND_SHOT_CULL.travel (WandShot.as:23-29,62,66), wandVerb WAND_DIRECTIONS/WAND_SPAWN_REACH (Player.as:994-1001)',
    }),
});

/** Every integer centre offset at which the class's box overlaps the player's box (player at the origin). */
function overlapOffsets(tag) {
    const pb = playerBox(0, 0);
    const out = [];
    const { w, h } = ENEMY_CLASSES[tag].hitbox;
    for (let dx = -(w + pb.w); dx <= w + pb.w; dx += 1) {
        for (let dy = -(h + pb.h); dy <= h + pb.h; dy += 1) {
            if (rectsOverlap(chaserBoxAt(tag, dx, dy), pb)) out.push([dx, dy]);
        }
    }
    return out;
}

/** ON-BODY: for every overlapping body position, some facing of the arm hits it. Returns `{onBody, miss}`. */
export function strikesOnBody(flag, tag) {
    const arm = ARM_EFFECT[flag];
    const miss = overlapOffsets(tag).filter(([dx, dy]) => !DIRS.some((d) => arm.touches(0, 0, d, chaserBoxAt(tag, dx, dy))));
    return { onBody: miss.length === 0, miss: miss.length, of: overlapOffsets(tag).length };
}

/**
 * THE LANDING BAND: the integer centre distances (body on −x, on the line it homes along, `CHASERS[tag].targetOffset`; the
 * player facing left, 2) at which the body's box is clear of the player's and the arm lands on it, the arm's rect carried up to `travel` px along the facing. `{near, far}` (null when
 * it never lands off-body). The first landing on a body walking in is at `far`, the arm's farthest reach.
 */
export function landingBand(flag, tag) {
    const arm = ARM_EFFECT[flag];
    const pb = playerBox(0, 0);
    const { w } = ENEMY_CLASSES[tag].hitbox;
    const off = CHASERS[tag].targetOffset;
    let near = null;
    let far = null;
    for (let dx = 0; dx <= w + pb.w + arm.travel + 128; dx += 1) {
        const b = chaserBoxAt(tag, off.x - dx, off.y);
        if (rectsOverlap(b, pb)) continue;
        let hit = false;
        for (let s = 0; s <= arm.travel && !hit; s += 1) hit = arm.touches(-s, 0, 2, b);
        if (hit) { near ??= dx; far = dx; }
    }
    return { near, far };
}

/** The speeds a class chases at: its per-terrain speeds (`CHASERS[tag].speedByTerrain`) or its census speed. */
export function chaseSpeedsOf(tag) {
    const byT = CHASERS[tag]?.speedByTerrain;
    return byT ? { walk: byT.walk, swim: byT.swim } : { walk: ENEMY_CLASSES[tag].speed };
}

/** A numeric census reach (`ENEMY_CLASSES[tag].reach.px`) for a class with no timed attack row; else null. */
function censusReachPx(tag) {
    const px = ENEMY_CLASSES[tag]?.reach?.px;
    return !chaserHasAttack(tag) && typeof px === 'number' ? px : null;
}

/**
 * THE CADENCE, standing player. The body enters at the band's far edge + 1 on its homing line, walking in at `moveSpeed`; each tick it is
 * stepped by `chaserStep`, its i-frames count down, its threat is tested, and the arm lands when the band and the i-frames
 * allow. Returns `{clears, at, landings}` (`at` = the threat that ended it; `landings` = `t<tick>@<px>`).
 *
 * MUTANT switches (the tests' only callers): `knocksBack` (who takes knockback), `band` (where a landing can happen), and
 * `deliveries` = 1 cuts the cadence to one closing time (after the first landing: does the threat wait out the i-frames?).
 */
export function cadence(flag, tag, moveSpeed, {
    iframes = ENEMY_IFRAMES, knocksBack = chaserKnocksBack(tag), band = landingBand(flag, tag), deliveries = null, cap = 900,
} = {}) {
    const arm = ARM_EFFECT[flag];
    const hits = ENEMY_CLASSES[tag].kill.hits;
    if (band.near === null) return { clears: false, at: 'no landing off-body', landings: [] };
    const reachPx = censusReachPx(tag);
    const attack = chaserHasAttack(tag);
    // a class with a timed attack is judged by it, not by body overlap: the Puncher's own mover stops AGAINST the player
    // (`Puncher.as:48` `solids.push("Enemy", "Player")`), which this free move does not model
    const contact = !attack && chaserContactHits(tag);
    const drop = chaserDropOf(tag) !== null;
    const p = { x: 5e4, y: 5e4 };
    const pb = playerBox(p.x, p.y);
    const off = CHASERS[tag].targetOffset;
    let e = { x: p.x + off.x - (band.far + 1), y: p.y + off.y, v: { x: moveSpeed, y: 0 }, moveSpeed, runRange: 1e9, attack: null };
    let ht = 0;
    let dealt = 0;
    let firstAt = null;
    const landings = [];
    for (let t = 1; t <= cap; t += 1) {
        const r = chaserStep(tag, e, p, { onScreen: true });
        e = { ...e, x: r.x, y: r.y, v: r.v };
        if (ht > 0) ht -= 1;
        // the class's threat (the earliest of its ways)
        let threat = null;
        if (contact && ht <= 0 && rectsOverlap(chaserBoxAt(tag, e.x, e.y), pb)) threat = 'contact';
        if (!threat && drop && dropPointCovered(tag, e, pb)) threat = 'drop';
        if (!threat && reachPx !== null && Math.hypot(e.x - p.x, e.y - p.y) <= reachPx) threat = `reach ${reachPx}`;
        if (!threat && attack) {
            if (e.attack) {
                if (stepSpriteAnim(e.attack)) {
                    if (ht <= 0 && rectsOverlap(puncherPunchRect(tag, e, p).rect, pb)) threat = 'punch';
                    e = { ...e, attack: null };
                }
            } else {
                e = { ...e, attack: chaserAttackDecision(tag, e, p) };
            }
        }
        if (threat) {
            if (firstAt !== null && deliveries === 1) return { clears: t - firstAt > iframes, at: `${threat} t${t}`, landings };
            return { clears: false, at: `${threat} t${t}`, landings };
        }
        if (deliveries === 1 && firstAt !== null) continue;
        // the arm: lands inside the band once the i-frames are over
        const d = p.x + off.x - e.x;
        if (ht <= 0 && d >= band.near && d <= band.far) {
            dealt += arm.damage;
            ht = iframes;
            firstAt ??= t;
            landings.push(`t${t}@${Math.round(d)}`);
            if (deliveries !== 1 && dealt >= hits) return { clears: true, at: null, landings };
            if (knocksBack) e = { ...e, v: enemyKnockbackV(e, e.v, arm.force, p) };
        }
    }
    if (deliveries === 1 && firstAt !== null) return { clears: true, at: 'never within cap', landings };
    return { clears: false, at: 'timeout', landings };
}

/**
 * One (flag, class) verdict. `terms` passes the cadence's mutant switches through (`knocksBack` as a function of the tag,
 * `band` as a function of (flag, tag), `deliveries`).
 */
export function weaponEffect(flag, tag, { iframes = ENEMY_IFRAMES, terms = {} } = {}) {
    const arm = ARM_EFFECT[flag];
    if (!arm) throw new Error(`weapon effect: arm flag ${flag} has no ARM_EFFECT row`);
    const hits = ENEMY_CLASSES[tag]?.kill?.hits;
    if (!(hits > 0)) throw new Error(`weapon effect: ${tag} has no ENEMY_CLASSES kill.hits`);
    if (!CHASERS[tag]) throw new Error(`weapon effect: ${tag} is not a transcribed chaser`);
    const deliveries = Math.ceil(hits / arm.damage);
    const on = strikesOnBody(flag, tag);
    const band = terms.band ? terms.band(flag, tag) : landingBand(flag, tag);
    const knocksBack = terms.knocksBack ? terms.knocksBack(tag) : chaserKnocksBack(tag);
    const byTerrain = {};
    for (const [terrain, s] of Object.entries(chaseSpeedsOf(tag))) {
        byTerrain[terrain] = cadence(flag, tag, s, { iframes, knocksBack, band, deliveries: terms.deliveries ?? null });
    }
    const byDeliveries = deliveries === 1;
    // the strict side: the cadence must clear at every speed the class chases at
    const byCadence = Object.values(byTerrain).every((c) => c.clears);
    const clears = byDeliveries || byCadence || on.onBody;
    return { flag, tag, damage: arm.damage, force: arm.force, hits, deliveries, onBody: on.onBody, onBodyMiss: `${on.miss}/${on.of}`,
        knocksBack, band, cadence: byTerrain, iframes, clears,
        why: clears ? [byDeliveries && 'one delivery', byCadence && 'cadence', on.onBody && 'on-body'].filter(Boolean).join(', ') : 'none' };
}

const memo = new Map();
/** Does arm flag `flag` clear class `tag`? (memoized) */
export function clearsClass(flag, tag) {
    const k = `${flag}|${tag}`;
    if (!memo.has(k)) memo.set(k, weaponEffect(flag, tag).clears);
    return memo.get(k);
}

/**
 * The classes whose verdicts a GAME WITNESS holds, with the witnessed verdict per arm flag (true = kills it hitless). A class
 * missing here keeps its base arm, whatever the formula says.
 */
export const WITNESSED = Object.freeze({
    lavarunner: Object.freeze({
        verdicts: Object.freeze({ hasSword: true, hasSpear: true, hasDarkShield: true, hasWand: false }),
        cite: 'cloud-report-rules-l72-weapon-witness.md: L72 r0c11 -> r6c17, Sword / Ghost Spear / Shield x2 GAME YES, Wand GAME NO',
    }),
});

/**
 * The rows the game passes (GAME YES, hitless, 2 fresh pages each: cloud-report-rules-enemy-weapon-witness.md) on classes
 * no witness lets the table narrow. `body` = `tag@x,y` as the K-b′ records name it. `table` = the corrected formula's own
 * verdict: true where it now agrees with the game; false where it is still STRICTER than the game (`STRICTER_THAN_GAME`).
 * L98's r2c4 left the region list on 2026-12-20 (train 478); its row stays as a record.
 */
export const WITNESS_COUNTEREXAMPLES = Object.freeze([
    { level: 40, pair: 'r31c8->r35c20', body: 'puncher@128,624', flag: 'hasSpear', table: true },
    { level: 40, pair: 'r31c8->r35c20', body: 'puncher@128,624', flag: 'hasWand', table: false },
    { level: 54, pair: 'r20c6->r18c15', body: 'jellyfish@136,360', flag: 'hasWand', table: true },
    { level: 54, pair: 'r20c6->r27c8', body: 'jellyfish@136,360', flag: 'hasWand', table: true },
    { level: 98, pair: 'r2c4->r3c3', body: 'jellyfish@56,48', flag: 'hasWand', table: true },
].map(Object.freeze));

/**
 * Where the corrected table is still STRICTER than the game, and why: a ROOM term the class-only table leaves out.
 */
export const STRICTER_THAN_GAME = Object.freeze([
    Object.freeze({ tag: 'puncher', flag: 'hasWand',
        why: 'GAME YES only with retreat room behind the stance (enemy-weapon-witness §3): a standing player is punched after 3 of 6 landings' }),
]);

/**
 * The arm for a class: `arm` (`{any: [{flag}…]}` or one `{flag}`) minus the disjuncts that cannot clear `tag`. A class with
 * no `witnessed` row keeps `arm` itself. Throws when a witnessed class has no verdict for a flag, when the formula and the
 * witness disagree (the table applies only where they agree), and when no disjunct is left (never a silent False_).
 */
export function effectiveArmOf(arm, tag, { witnessed = WITNESSED, clears = clearsClass } = {}) {
    const row = witnessed[tag];
    if (!row) return { arm };
    const flags = arm.any ?? [arm];
    const kept = flags.filter(({ flag }) => {
        const game = row.verdicts[flag];
        if (game === undefined) throw new Error(`weapon effect: no game witness for ${tag} x ${flag}`);
        if (clears(flag, tag) !== game) throw new Error(`weapon effect: the table and the game witness disagree on ${tag} x ${flag}`);
        return game;
    });
    if (kept.length === 0) throw new Error(`weapon effect: no arm clears ${tag}`);
    if (kept.length === flags.length) return { arm };
    return { arm: kept.length === 1 ? kept[0] : { any: kept }, dropped: flags.filter((f) => !kept.includes(f)).map((f) => f.flag) };
}

/** `armOf` (`killArmOf`'s shape: `{arm, src}`, `{free}` or `{refuse}`) narrowed by `effectiveArmOf`. */
export function weaponArmOf(armOf, opts = {}) {
    return (tag) => {
        const a = armOf(tag);
        if (!a.arm) return a;
        const { arm, dropped } = effectiveArmOf(a.arm, tag, opts);
        return dropped ? { ...a, arm, src: `${a.src} - ${dropped.join(', ')} (seedlingWeaponEffect)` } : a;
    };
}

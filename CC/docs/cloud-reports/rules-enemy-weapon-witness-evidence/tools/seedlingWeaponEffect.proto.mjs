// rules-enemy-weapon-witness: a BYTE copy of origin/tile-weapon-effect:scripts/procgen/seedlingWeaponEffect.js (blob 2c4bdb49f9b05e1d1e25ede45945d4d39707a16c) with its imports re-rooted from '../../' to '../../../../../' (evidence tools sit five levels down). Nothing else changed.
/**
 * ⚠ PROTOTYPE (tile-weapon-effect Phase 0, report only; not for landing).
 *
 * THE WEAPON-EFFECT TABLE: can kill arm A CLEAR a chaser of class C without the player taking a hit?
 * (history repo, `CC/docs/cloud-reports/cloud-report-rules-l72-weapon-witness.md` §4, §6.2 (a).)
 *
 * Per class C and arm flag A (`KILL_ARM_ITEMS`):
 *   - deliveries = ⌈C.kill.hits / A.damage⌉ (`Enemy.hitsMax`, `Enemy.as:22`; `LavaRunner.as:41`);
 *   - the CLOSING TIME after a landing: the body is knocked back by A's force from the nearest point A can land at
 *     (`Enemy.knockback`, `Enemy.as:247-255` = `bobBossFight.enemyKnockbackV`), then homes on the player on the production
 *     chaser port (`chasers.chaserStep`: friction `Mobile.as:73-84`, `Bob.as:57-75`) until the boxes overlap again. STANDING
 *     (the strict side: a press is made from a stand) and RETREATING (information: the player holds the key away,
 *     `playerPhysicsV1.step`). Against `ENEMY_IFRAMES` (`Enemy.hitsTimerMax` 30, `Enemy.as:24`);
 *   - ON-BODY: does A's own hit rect reach a body whose box overlaps the player's (`Enemy.hitPlayer` contact,
 *     `Enemy.as:211-221`), for EVERY such overlap position (some facing)? The sword's slash rect (`combatVerbs.slashRect`,
 *     `Player.as:929-950`), the spear's thrust (`presses.spearHitRect`, `Player.as:971-980`), the dark shield's bump
 *     (`bobBossFight.playerShieldRect`, `Player.as:1691-1709`), the wand shot's box at its spawn (`wandVerb.WAND_DIRECTIONS`
 *     offset = `WAND_SPAWN_REACH`, `Player.as:994-1001`; `WAND_SHOT.wand.hitbox`, `WandShot.as:62`).
 * A clears C iff deliveries = 1, OR the standing closing time > ENEMY_IFRAMES, OR it strikes on-body.
 *
 * No number is typed here: every damage, force, box, hits, i-frame and speed figure is read from the JS model.
 * No level literal, no class-name list.
 */
import { CHASERS, chaserStep, chaserBoxAt } from '../../../../../frontend/modules/seedlingDemo/chasers.js';
import { ENEMY_CLASSES, ENEMY_IFRAMES } from '../../../../../frontend/modules/seedlingDemo/combat.js';
import { SWORD_DAMAGE, SWORD_FORCE, slashRect } from '../../../../../frontend/modules/seedlingDemo/combatVerbs.js';
import { SPEAR_DAMAGE, spearHitRect, pressRectTouches } from '../../../../../frontend/modules/seedlingDemo/presses.js';
import { SPEAR_FORCE } from '../../../../../frontend/modules/seedlingDemo/lightBoss.js';
import { SHIELD_FORCE, DARK_SHIELD_DAMAGE, enemyKnockbackV, playerShieldRect } from '../../../../../frontend/modules/seedlingDemo/bobBossFight.js';
import { WAND_SHOT } from '../../../../../frontend/modules/seedlingDemo/wandShot.js';
import { WAND_DIRECTIONS } from '../../../../../frontend/modules/seedlingDemo/wandVerb.js';
import { rect, rectsOverlap } from '../../../../../frontend/modules/seedlingDemo/levelWorld.js';
import * as PP from '../../../../../frontend/modules/seedlingDemo/playerPhysicsV1.js';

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
 */
export const ARM_EFFECT = Object.freeze({
    hasSword: Object.freeze({
        damage: Math.min(...Object.values(SWORD_DAMAGE)), force: SWORD_FORCE,
        touches: (px, py, d, box) => rectsOverlap(slashRect(px, py, d), box),
        cite: 'combatVerbs SWORD_DAMAGE/SWORD_FORCE/slashRect (Player.as:115-116,924,929-950)',
    }),
    hasSpear: Object.freeze({
        damage: SPEAR_DAMAGE, force: SPEAR_FORCE,
        touches: (px, py, d, box) => pressRectTouches(spearHitRect(px, py, d), box),
        cite: 'presses SPEAR_DAMAGE/spearHitRect, lightBoss SPEAR_FORCE (Player.as:144-145,971-989)',
    }),
    hasDarkShield: Object.freeze({
        damage: DARK_SHIELD_DAMAGE, force: SHIELD_FORCE,
        // the bump runs only while the player moves (`v.length > 0`); the rect follows the moving facing
        touches: (px, py, d, box) => {
            const vx = d === 0 ? 1 : d === 2 ? -1 : 0;
            const r = playerShieldRect({ x: px, y: py, direction: d, vx }, false);
            return !!r && rectsOverlap(r, box);
        },
        cite: 'bobBossFight DARK_SHIELD_DAMAGE/SHIELD_FORCE/playerShieldRect (Player.as:211,242,1691-1709)',
    }),
    hasWand: Object.freeze({
        damage: WAND_SHOT.wand.damage, force: WAND_SHOT.force,
        touches: (px, py, d, box) => rectsOverlap(wandSpawnBox(px, py, d), box),
        cite: 'wandShot WAND_SHOT (WandShot.as:23-29,62), wandVerb WAND_DIRECTIONS/WAND_SPAWN_REACH (Player.as:994-1001)',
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
 * The nearest centre distance (along +x, the player facing right) at which the arm lands on the body: the smallest
 * integer dx with the body box clear of the player's box and the arm's rect touching it (0 → on-body only). The body is on
 * −x and the player faces left (2), so a retreat runs along +x, the axis term (b)'s `measureChaser` measures.
 */
function nearestLanding(flag, tag) {
    const arm = ARM_EFFECT[flag];
    const pb = playerBox(0, 0);
    for (let dx = 0; dx <= 128; dx += 1) {
        const b = chaserBoxAt(tag, -dx, 0);
        if (rectsOverlap(b, pb)) continue;
        if (arm.touches(0, 0, 2, b)) return dx;
    }
    return null;
}

/**
 * Closing time (ticks) after a landing at the nearest landing distance: knockback by the arm's force, then the body homes
 * on the player (chaserStep, free move, `moveSpeed`) until the boxes overlap. `retreat`: the player holds `right`
 * (away), stepped by `playerPhysicsV1.step` from rest at walk speed. Capped at `cap` ticks (null = never within cap).
 */
export function closingTime(flag, tag, moveSpeed, { retreat = false, cap = 600 } = {}) {
    const dx0 = nearestLanding(flag, tag);
    if (dx0 === null) return { ticks: null, landAt: null };
    // the player at the origin, the body at +dx0 moving toward the player at its speed; the arm lands on this tick
    let p = { x: 5e4, y: 5e4, vx: 0, vy: 0 };
    let e = { x: p.x - dx0, y: p.y, v: { x: moveSpeed, y: 0 }, moveSpeed, runRange: 1e9 };
    e.v = enemyKnockbackV(e, e.v, ARM_EFFECT[flag].force, p);
    const keys = new Set(retreat ? ['right'] : []);
    for (let t = 1; t <= cap; t += 1) {
        if (retreat) p = { ...p, ...PP.step(p, keys, { world: { width: 1e5, height: 1e5 }, moveSpeed: PP.WALK_SPEED, friction: PP.DEFAULT_FRICTION }) };
        const r = chaserStep(tag, e, { x: p.x, y: p.y }, { onScreen: true });
        e = { ...e, x: r.x, y: r.y, v: r.v };
        if (rectsOverlap(chaserBoxAt(tag, e.x, e.y), playerBox(p.x, p.y))) return { ticks: t, landAt: dx0 };
    }
    return { ticks: null, landAt: dx0 };
}

/** The speeds a class chases at: its per-terrain speeds (`CHASERS[tag].speedByTerrain`) or its census speed. */
export function chaseSpeedsOf(tag) {
    const byT = CHASERS[tag]?.speedByTerrain;
    return byT ? { walk: byT.walk, swim: byT.swim } : { walk: ENEMY_CLASSES[tag].speed };
}

/** One (flag, class) verdict. */
export function weaponEffect(flag, tag, { iframes = ENEMY_IFRAMES } = {}) {
    const arm = ARM_EFFECT[flag];
    if (!arm) throw new Error(`weapon effect: arm flag ${flag} has no ARM_EFFECT row`);
    const hits = ENEMY_CLASSES[tag]?.kill?.hits;
    if (!(hits > 0)) throw new Error(`weapon effect: ${tag} has no ENEMY_CLASSES kill.hits`);
    const deliveries = Math.ceil(hits / arm.damage);
    const on = strikesOnBody(flag, tag);
    const speeds = chaseSpeedsOf(tag);
    const closing = {};
    for (const [terrain, s] of Object.entries(speeds)) {
        closing[terrain] = { standing: closingTime(flag, tag, s).ticks, retreating: closingTime(flag, tag, s, { retreat: true }).ticks,
            landAt: closingTime(flag, tag, s).landAt };
    }
    // the strict closing time: the least standing time over the class's terrains (null = never closes within the cap)
    const standing = Object.values(closing).map((c) => c.standing).filter((t) => t !== null);
    const strictClose = standing.length ? Math.min(...standing) : null;
    const byDeliveries = deliveries === 1;
    // the closing term needs a landing: an arm that cannot land off-body at all (no `landAt`) gains nothing from it
    const lands = Object.values(closing).some((c) => c.landAt !== null);
    const byClosing = lands && (strictClose === null || strictClose > iframes);
    const clears = byDeliveries || byClosing || on.onBody;
    return { flag, tag, damage: arm.damage, force: arm.force, hits, deliveries, onBody: on.onBody, onBodyMiss: `${on.miss}/${on.of}`,
        closing, strictClose, iframes, clears, why: clears ? [byDeliveries && 'one delivery', byClosing && 'closing > iframes', on.onBody && 'on-body'].filter(Boolean).join(', ') : 'none' };
}

const memo = new Map();
/** Does arm flag `flag` clear class `tag`? (memoized) */
export function clearsClass(flag, tag) {
    const k = `${flag}|${tag}`;
    if (!memo.has(k)) memo.set(k, weaponEffect(flag, tag).clears);
    return memo.get(k);
}

/**
 * The arm for a class: `arm` (`{any: [{flag}…]}` or one `{flag}`) minus the disjuncts that cannot clear `tag`.
 * Returns `{arm}` (unchanged object when nothing drops), or `{empty: true, dropped}` (no disjunct clears: a STOP, never False_).
 */
export function effectiveArmOf(arm, tag, { clears = clearsClass } = {}) {
    const flags = arm.any ? arm.any : [arm];
    const kept = flags.filter((f) => clears(f.flag, tag));
    if (kept.length === 0) return { empty: true, dropped: flags.map((f) => f.flag) };
    if (kept.length === flags.length) return { arm };
    return { arm: kept.length === 1 ? kept[0] : { any: kept }, dropped: flags.filter((f) => !kept.includes(f)).map((f) => f.flag) };
}

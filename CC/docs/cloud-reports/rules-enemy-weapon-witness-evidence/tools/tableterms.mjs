#!/usr/bin/env node
// rules-enemy-weapon-witness: the weapon-effect table's terms for (puncher, jellyfish) x (Sword, Spear, Wand, Dark Shield), as
// the prototype computes them and with the two CLASS-DATA corrections this witness points at. Every number is read from the JS
// model; nothing names a level.
//   (1) knockback only where the class takes it (`chasers.chaserKnocksBack`: `Puncher.knockback` is an empty override,
//       Puncher.as `override public function knockback(...) {}`);
//   (2) the FARTHEST landing (a body walking in enters the arm's rect at its far edge, and a player standing facing it
//       strikes then), not the nearest; the wand's far edge is its spawn box carried `tilesMove` tiles (WandShot.as:23,66);
//   (3) a PUNCH class (`ENEMY_CLASSES[tag].reach.kind === 'punch'`) threatens at its attack range plus its wind-up
//       (`PUNCHER_ATTACK_ANIM`, 11 updates; `attackPlayer` returns while `hitsTimer > 0`, Puncher.as), not at box overlap.
//   node tools/tableterms.mjs
import * as W from './seedlingWeaponEffect.proto.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const C = await import(R + 'frontend/modules/seedlingDemo/chasers.js');
const { ENEMY_CLASSES, ENEMY_IFRAMES } = await import(R + 'frontend/modules/seedlingDemo/combat.js');
const { WAND_SHOT } = await import(R + 'frontend/modules/seedlingDemo/wandShot.js');
const { rectsOverlap, rect } = await import(R + 'frontend/modules/seedlingDemo/levelWorld.js');
const PP = await import(R + 'frontend/modules/seedlingDemo/playerPhysicsV1.js');
const animTicks = (a) => Math.ceil(a.frames * 30 / a.rate) + 1;   // FlashPunk Spritemap at 30 fps: frames * (30 / rate) updates, +1 for endAnim
function landings(flag, tag) {
    const arm = W.ARM_EFFECT[flag]; const pb = W.playerBox(0, 0); const out = [];
    const far = flag === 'hasWand' ? WAND_SHOT.tilesMove * 16 : 0;
    for (let dx = 0; dx <= 160; dx += 1) {
        const b = C.chaserBoxAt(tag, -dx, 0);
        if (rectsOverlap(b, pb)) continue;
        // the wand's shot travels: a body within `far` px beyond the spawn box is met on the way
        const touches = arm.touches(0, 0, 2, b) || (far && [...Array(far + 1).keys()].some((s) => arm.touches(-s, 0, 2, b)));
        if (touches) out.push(dx);
    }
    return { near: out[0] ?? null, far: out.at(-1) ?? null };
}
function threatTime(flag, tag, dx0, { knock, punch }) {
    const speed = W.chaseSpeedsOf(tag).walk;
    const p = { x: 5e4, y: 5e4 };
    let e = { x: p.x - dx0, y: p.y + 0.3, v: { x: speed, y: 0 }, moveSpeed: speed, runRange: 1e9 };   // a 0.3 px offset, as on L40
    if (knock) e.v = { x: e.v.x - W.ARM_EFFECT[flag].force, y: e.v.y };
    const pr = ENEMY_CLASSES[tag].reach?.kind === 'punch' ? ENEMY_CLASSES[tag].reach.px : null;
    for (let t = 1; t <= 600; t += 1) {
        const r = C.chaserStep(tag, e, p, { onScreen: true });
        e = { ...e, x: r.x, y: r.y, v: r.v };
        if (rectsOverlap(C.chaserBoxAt(tag, e.x, e.y), W.playerBox(p.x, p.y))) return { t, by: 'contact' };
        if (punch && pr !== null && Math.hypot(e.x - p.x, e.y - p.y) <= pr) return { t: t + animTicks(C.PUNCHER_ATTACK_ANIM), by: `punch (attack range ${pr} at t${t} + wind-up ${animTicks(C.PUNCHER_ATTACK_ANIM)})` };
    }
    return { t: null, by: 'never' };
}
// SUSTAINED, standing player: the body walks in from beyond the far landing; the arm lands whenever the body is inside
// [near, far] and its i-frames are over (a landing resets them to ENEMY_IFRAMES and knocks back where the class takes it);
// a PUNCH class stops at its attack range for the wind-up and the punch lands only if hitsTimer <= 0 when it ends
// (Puncher.as attackPlayer); a contact counts only while hitsTimer <= 0 (Enemy.hitPlayer, Enemy.as:211-221).
function sustained(flag, tag, L) {
    const speed = W.chaseSpeedsOf(tag).walk; const knock = C.chaserKnocksBack(tag); const hits = ENEMY_CLASSES[tag].kill.hits;
    const dmg = W.ARM_EFFECT[flag].damage; const force = W.ARM_EFFECT[flag].force;
    const pr = ENEMY_CLASSES[tag].reach?.kind === 'punch' ? ENEMY_CLASSES[tag].reach.px : null; const wind = animTicks(C.PUNCHER_ATTACK_ANIM);
    const p = { x: 5e4, y: 5e4 };
    let e = { x: p.x - (L.far + 1), y: p.y + 0.3, v: { x: 0, y: 0 }, moveSpeed: speed, runRange: 1e9 };
    let ht = 0; let h = 0; let windT = -1; const land = [];
    for (let t = 1; t <= 900; t += 1) {
        if (ht > 0) ht -= 1;
        if (windT < 0) { const r = C.chaserStep(tag, e, p, { onScreen: true }); e = { ...e, x: r.x, y: r.y, v: r.v }; }
        const d = p.x - e.x; const dist = Math.hypot(e.x - p.x, e.y - p.y);
        if (ht === 0 && d >= L.near && d <= L.far) {
            h += dmg; ht = ENEMY_IFRAMES; land.push(`t${t}@${dist.toFixed(0)}`);
            if (h >= hits) return { clears: true, landings: land };
            if (knock) e.v = { x: e.v.x - force, y: e.v.y };
        }
        if (rectsOverlap(C.chaserBoxAt(tag, e.x, e.y), W.playerBox(p.x, p.y)) && ht === 0) return { clears: false, at: `contact t${t}`, landings: land };
        if (pr !== null) {
            if (windT < 0 && dist <= pr) windT = wind;
            if (windT >= 0) { windT -= 1; if (windT === 0) { windT = -1; if (ht === 0) return { clears: false, at: `punch t${t}`, landings: land }; } }
        }
    }
    return { clears: false, at: 'timeout', landings: land };
}
const rows = [];
for (const tag of ['puncher', 'jellyfish']) for (const flag of ['hasSword', 'hasSpear', 'hasWand', 'hasDarkShield']) {
    const T = W.weaponEffect(flag, tag);
    const L = landings(flag, tag); const knock = C.chaserKnocksBack(tag);
    const fixed = threatTime(flag, tag, L.far, { knock, punch: true });
    const S = sustained(flag, tag, L);
    const clears2 = T.deliveries === 1 || T.onBody || S.clears;
    rows.push({ class: tag, arm: flag, deliveries: T.deliveries, onBody: T.onBody, table: { landAt: T.closing.walk.landAt, standing: T.strictClose, retreating: T.closing.walk.retreating, clears: T.clears },
        knocksBack: knock, landNear: L.near, landFar: L.far, corrected: { firstThreat: fixed.t, by: fixed.by, sustainedStanding: S, clears: clears2 } });
}
for (const r of rows) console.log(JSON.stringify(r));
console.log(`walk ${PP.WALK_SPEED} px/t; i-frames ${ENEMY_IFRAMES}; puncher wind-up ${animTicks(C.PUNCHER_ATTACK_ANIM)} updates`);

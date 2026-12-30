/**
 * seedlingDemo/armedButtonPress — ⛓ hammer-phase SECOND-TRY part 2: **DID AN ENEMY STAND ON THE ARROW TRAPS' BUTTON WHILE ITS
 * ARROWS COULD STILL MATTER?** Asked by `solverBot` of a finished segment that went over such a button
 * (`ARMED_BUTTON_ROUTE`), and of nothing else.
 *
 * WHY. `Button.update` collides `["Player", "Enemy", "Solid"]`, so an enemy presses it too. The run's traps hear the player
 * and the pushed blocks only (`levelRun.stepArrowTrapsNow`), so the arrows an enemy looses are in the game and not in the
 * plan. Seen in the original game: a Bob on L4's button from t183 of `fixtures/arrowlag-witness/l4-west.json`.
 *
 * THE RULE, in one sentence: **an enemy's press can still matter if the player is still in that room `PRESS_TO_ARROW_TICKS`
 * ticks after a tick on which its box overlapped the button.** Every such tick counts, so the first one decides, and what
 * the trap answers when the enemy steps off again (a trap that shoots by default) comes later still and is covered. Neither
 * the arrows' lanes nor a player or block that held the button anyway is looked at: stricter, and simpler.
 *
 * WHICH BODIES. Everything of `type = "Enemy"`; a dying or fading one too, because nothing changes its type or its box until
 * `FP.world.remove` (`Bob.startDeath` only plays "die"; `Mobile.death` fades, then removes). The bodies that move are read
 * where the run has them; every other enemy of the room's census stands where the level put it.
 * NOT READ: a thrown Grenade, and the bosses that move (they are read at their census place).
 */
import { bridgedChaserTags, chaserBoxAt, contactRect, localPublish, rectsOverlap, wallFlyerRect } from './solverView.js';

/**
 * From a body that stands on the button at the end of tick t to the arrow in the room: the button reads the body on t+1, the
 * trap reads the button and adds the arrow on t+2 (`World.addUpdate` prepends, so trap before button before player), and the
 * arrow first moves, and can first hit, on t+3. A player who is out of the room by the end of t+2 is never reached. The
 * recording shows the same: the Bob on the button at t183, the arrows added at t185, moving at t186.
 */
export const PRESS_TO_ARROW_TICKS = 2;

/** The momentary pressers whose group arms an arrow trap. */
export function armedButtonsOf(world) {
    const armed = new Set((world.arrowTraps ?? []).map((t) => t.t));
    return (world.pressers ?? []).filter((p) => localPublish(p) === null && armed.has(p.t));
}

/** Census classes `Button` does not collide as an enemy: two with a type of their own, one that is no body. */
const NO_PRESSER = new Set(['ShieldBoss', 'LavaBoss', 'LightBossController']);
/** Census classes whose live boxes `movingBodies` reads (the chasers, by tag, besides). */
const MOVING = new Set(['Spinner', 'Drill', 'WallFlyer', 'IceTurret']);

function movingBodies(run) {
    const out = (run.entities('chasers') ?? []).map((c) => ({ id: c.id, rect: chaserBoxAt(c.tag, c.x, c.y) }));
    for (const s of run.entities('spinnerBodies') ?? []) out.push({ id: s.id, rect: s.rect });
    for (const d of run.entities('drillBodies') ?? []) if (!d.removed) out.push({ id: d.id, rect: d.rect });
    for (const w of run.entities('wallFlyerBodies') ?? []) out.push({ id: w.id, rect: wallFlyerRect(w) });
    for (const t of (run.entities('turrets') ?? new Map()).values()) if (!t.removed) out.push({ id: t.id, rect: t.rect });
    return out;
}

function standingBodies(run) {
    const chasers = new Set(bridgedChaserTags());
    const gone = new Set([...(run.entities('staticBodies') ?? []), ...(run.entities('darkTraps') ?? [])]
        .filter((b) => b.removed).map((b) => b.id));
    return (run.world.combat?.enemies ?? [])
        .filter((e) => !e.removed && !chasers.has(e.tag) && !MOVING.has(e.as3) && !NO_PRESSER.has(e.as3))
        .map((e) => ({ id: `${e.tag}@${e.x},${e.y}`, rect: contactRect(e) }))
        .filter((b) => b.rect !== null && !gone.has(b.id));
}

/** The first enemy whose box overlaps an arrow traps' button now, `{enemy, button}`, or null. */
export function enemyOnArmedButton(run) {
    const buttons = armedButtonsOf(run.world);
    if (buttons.length === 0) return null;
    for (const b of [...movingBodies(run), ...standingBodies(run)]) {
        const p = buttons.find((o) => rectsOverlap(b.rect, o.rect));
        if (p) return { enemy: b.id, button: `${p.tag}@${p.x},${p.y}` };
    }
    return null;
}

/**
 * The first press in `seen` that can still matter, or null. `seen[i]` is the run after `i` ticks, `{visit, press}`, `visit`
 * naming one stay in one room. `handover`: the index the segment started from; a press before it counts only in the stay
 * the segment started in (its arrows are in the air), never in a room the player had already left. A segment that ends in
 * the room leaves the player there.
 */
export function enemyPressThatMatters(seen, handover) {
    return seen.find((s, i) => s.press !== null
        && (i >= handover || s.visit === seen[handover].visit)
        && seen[Math.min(i + PRESS_TO_ARROW_TICKS, seen.length - 1)].visit === s.visit) ?? null;
}

/**
 * A finished play watched tick by tick: `fresh` a run at the play's boot, `play(view)` advances it through every tick.
 * `levels`: the rooms asked about. → `enemyPressThatMatters`' row, `{visit, press, level, t}` (`t` the run clock), or null.
 */
export function enemyPressOnPlay(fresh, play, { handover, levels }) {
    const seen = [];
    const look = () => seen.push({ visit: `${fresh.transitions.length}/${fresh.ledger('playerDeaths').length}`, level: fresh.level,
        t: fresh.ticksCompleted, press: levels.has(fresh.level) ? enemyOnArmedButton(fresh) : null });
    look();
    const view = Object.create(fresh, { advance: { value: (held) => {
        const r = fresh.advance(held);
        look();
        return r;
    } } });
    play(view);
    return enemyPressThatMatters(seen, handover);
}

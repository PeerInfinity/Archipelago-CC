// Loader hook (EVIDENCE TOOLING ONLY; nothing on disk changes). levelRun refuses a wand shot that meets a stepped chaser
// (`applyWandShotToBoss`: "it is not a BossTotem"). Under WAND_CHASER_HIT=1 this serves levelRun.js with that refusal
// replaced by the source's `Enemy.hit(force 3, shot point, damage 0.5 (Fire Wand 1), "Wand")` (`WandShot.as:24,29,57,116`,
// `Enemy.as:141-181`), using levelRun's OWN `enemyHit` gates and `stageChaserKill` staging (the press path's, line for
// line). Not modelled: the wand kill's Explosion (`Enemy.as:204-205`, radius int(12*0.65)=7, `Explosion.as:40,56-60`);
// the tool checks the player's distance at a kill instead. The GAME judges every line.
export async function load(url, context, next) {
    const out = await next(url, context);
    // rules-enemy-weapon-witness (EVIDENCE TOOLING ONLY): under WAND_ICETURRET_ORDER=1 the run's refusal of a WandShot in a
    // level that also holds an IceTurret ("relative update order is the ADD order") is lifted, so the SEARCH can run a wand
    // line there. Only a tick on which an ice shot and a wand shot meet could differ; the GAME judges every line.
    if (url.endsWith('/frontend/modules/seedlingDemo/levelRun.js') && process.env.WAND_ICETURRET_ORDER === '1') {
        const a2 = '        if ((w.iceTurrets ?? []).length > 0) {';
        let src2 = String(out.source);
        if (!src2.includes(a2)) throw new Error('iceturret-order hook: anchor not found');
        src2 = src2.replace(a2, '        if (false && (w.iceTurrets ?? []).length > 0) {');
        out.source = src2;
    }
    // rules-enemy-weapon-witness (EVIDENCE TOOLING ONLY): under WAND_KILL_EXPLOSION=1 a wand KILL of a bridged chaser is not
    // refused; it is recorded in globalThis.__wandKills ({t, id, x, y}) and staged like any other kill. The search (fight.mjs)
    // then places the kill's Explosion itself: `Enemy.dieEffects("Wand")` adds `Explosion(x, y, ["Player","Enemy"],
    // max(width, height), 1)` (Enemy.as:204-205), whose int radius is int(r * 0.65) and which hits the player iff
    // FP.distance(x, y, player.x, player.y) <= radius (Explosion.as:20-64). The GAME judges every line.
    if (url.endsWith('/frontend/modules/seedlingDemo/levelRun.js') && process.env.WAND_KILL_EXPLOSION === '1') {
        const a3 = "        if (killStaging !== 'drop' && enemyHit({ ...c }, opts).killed) {";
        let src3 = String(out.source);
        if (!src3.includes(a3)) throw new Error('wand-kill hook: anchor not found');
        src3 = src3.replace(a3, "        if (killStaging !== 'drop' && enemyHit({ ...c }, opts).killed && !((globalThis.__wandKills ??= []).push({ t: ticksCompleted, id: c.id, x: c.x, y: c.y }) > 0)) {");
        out.source = src3;
    }
    if (url.endsWith('/frontend/modules/seedlingDemo/levelRun.js') && process.env.WAND_CHASER_HIT === '1') {
        const anchor = "        const boss = bossStateFor(level).get(event.id);\n        if (!boss) {";
        const src = String(out.source);
        if (!src.includes(anchor)) throw new Error('wand-hit hook: anchor not found');
        const add = `        const boss = bossStateFor(level).get(event.id);
        const __c = boss ? null : chaserStateFor(level).get(event.id);
        if (!boss && __c) {
            const __before = { hits: __c.hits, hitsTimer: __c.hitsTimer };
            const __v = enemyHit(__c, { d: s.shotType === 1 ? 1 : 0.5, f: 3, t: 'Wand', frozen: ceremony !== null });
            if (__v.knockedBack && chaserKnocksBack(__c.tag)) {
                const __a = Math.atan2(__c.y - s.y, __c.x - s.x);
                __c.v.x += __v.force * Math.cos(__a); __c.v.y += __v.force * Math.sin(__a);
            }
            if (__v.killed) stageChaserKill(__c, 'press', 'a wand kill (witness hook)', { weapon: 'wand' });
            event.landed = __v.landed; event.killed = __v.killed;
            (globalThis.__wandChaserHits ??= []).push({ t: ticksCompleted, id: event.id, landed: __v.landed, killed: __v.killed,
                before: __before, hits: __c.hits, at: [__c.x, __c.y], shot: [s.x, s.y] });
            return;
        }
        if (!boss) {`;
        return { ...out, source: src.replace(anchor, add) };
    }
    return out;
}

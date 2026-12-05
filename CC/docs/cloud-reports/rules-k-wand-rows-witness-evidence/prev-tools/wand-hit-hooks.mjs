// Loader hook (EVIDENCE TOOLING ONLY; nothing on disk changes). levelRun refuses a wand shot that meets a stepped chaser
// (`applyWandShotToBoss`: "it is not a BossTotem"). Under WAND_CHASER_HIT=1 this serves levelRun.js with that refusal
// replaced by the source's `Enemy.hit(force 3, shot point, damage 0.5 (Fire Wand 1), "Wand")` (`WandShot.as:24,29,57,116`,
// `Enemy.as:141-181`), using levelRun's OWN `enemyHit` gates and `stageChaserKill` staging (the press path's, line for
// line). Not modelled: the wand kill's Explosion (`Enemy.as:204-205`, radius int(12*0.65)=7, `Explosion.as:40,56-60`);
// the tool checks the player's distance at a kill instead. The GAME judges every line.
export async function load(url, context, next) {
    const out = await next(url, context);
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

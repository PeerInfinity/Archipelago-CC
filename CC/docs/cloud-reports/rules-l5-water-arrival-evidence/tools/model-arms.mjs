/** rules-l5-water-arrival — every arm of `l5arms.ARMS` on the MODEL, one line each (the game probe's prediction). */
import * as A from './l5arms.mjs';
const only = process.argv[2];
for (const a of A.ARMS) for (const c of a.cands) {
    if (only && !`${a.id}@${c}`.includes(only)) continue;
    const tape = A.tapeAt(`${a.id}@${c}`, a.boot, a.inv, a.ticks, a.inputs);
    let m;
    try { m = A.runTape(tape, { levelSource: A.sourceFor(c) }); } catch (e) {
        if (!e.undeclaredKillLock) throw e;
        console.log(`${a.id}@${c} [${a.inv}] MODEL STOPS: ${JSON.stringify(e.undeclaredKillLock)}`);
        continue;
    }
    const last = m.ticks.at(-1);
    console.log(`${a.id}@${c} [${a.inv}] tr=${JSON.stringify(m.transitions.map((t) => [t.t, t.from_level, t.to_level]))} `
        + `deaths=${JSON.stringify(m.playerDeaths.map((d) => [d.t, d.source, d.respawn && [d.respawn.x, d.respawn.y]]))} `
        + `hits=${JSON.stringify(m.playerHits.map((h) => [h.t, h.source ?? h.id]))} final=${JSON.stringify(last)}`);
}

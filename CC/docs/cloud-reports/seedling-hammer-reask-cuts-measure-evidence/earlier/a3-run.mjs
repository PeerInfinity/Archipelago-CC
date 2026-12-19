// A3 — one arrival clock, both idle counts. usage: TREE=<root> node a3-run.mjs <clock> <out.jsonl>
// Writes one line for the arrival ask, then one per (clock, idle) case as it finishes; a case already in <out> is skipped.
//   1. the arrival ask (clear-tag {40,7}) at tick 0 at this clock, page sequence, re-ask ON (the page with the switch),
//      its plan played by the page's solver until flag 7;
//   2. the continuation `idle` ticks after the flag, re-ask ON  → solved here = "first stay";
//   3. otherwise ONE forced re-arrival (`lib.reArrivalStaging` from the room as it really ran, re-ask idles included),
//      re-ask ON → solved here = "after one re-arrival"; otherwise "not within one re-arrival".
//   OFF: the continuation's first ask is OFF's continuation; OFF's re-arrival is booted from the room after only
//   its own ticks (no re-ask idles: a different clock), so it is run too, re-ask OFF.
import * as L from './lib.mjs';

const [clockArg, file] = process.argv.slice(2);
const clock = Number(clockArg);
const C = L.ASKS.continuation;
const cap = C.capabilities;
const staging = { ...structuredClone(C.staging), seam: { ...C.staging.seam, time: clock } };
const have = new Set(L.done(file).map((r) => `${r.clock}:${r.idle ?? 'arrival'}`));
const pick = (s) => ({ end: s.end, shipped: s.shipped, work: s.work, ms: s.ms, roomTicks: s.roomTicks, gameTime: s.gameTime,
    asks: s.asks.map((a) => ({ offset: a.offset, budget: a.budget, work: a.work, ok: a.ok, ticks: a.ticks, hits: a.hits, why: a.why, ms: a.ms, passRows: a.passRows })),
    reask: s.reask, failedText: s.failedText, declinedText: s.declinedText });

const t0 = Date.now();
const arr = L.withSwitches({ reask: true }, () => L.arrival(staging, cap));
if (!have.has(`${clock}:arrival`)) {
    L.out(file, { clock, phase: clock % 45, idle: null, stage: 'arrival', arrival: pick(arr.stage), flagAt: arr.flagAt ?? null,
        planTicks: arr.planTicks ?? null, row: arr.row ?? null, equips: arr.equips ? [...arr.equips] : null, ms: Date.now() - t0 });
}
for (const idle of [5, 6]) {
    if (have.has(`${clock}:${idle}`)) continue;
    const t1 = Date.now();
    const row = { clock, phase: clock % 45, idle, flagAt: arr.flagAt ?? null };
    try {
        if (arr.flagAt === null || arr.flagAt === undefined) {
            row.outcome = 'arrival-not-solved';
        } else {
            const on = L.withSwitches({ reask: true }, () => L.continuation(staging, arr.keys, arr.equips, idle, cap));
            row.cont = pick(on.stage);
            row.contOff = { first: row.cont.asks[0] ?? null, end: row.cont.asks[0]?.ok ? 'solved' : 're-arrival' };
            if (on.stage.end === 'solved') row.outcome = 'first stay';
            else if (on.stage.end === 're-arrival') {
                const st = L.reArrivalStaging(staging, on.rig.run);
                row.reArrivalStaging = { time: st.seam.time, phase: st.seam.time % 45, seed: st.rng.seed, banked: st.persistence.slice(staging.persistence.length) };
                const re = L.withSwitches({ reask: true }, () => L.freshTotem(st, cap));
                row.rearr = pick(re.stage);
                row.outcome = re.stage.end === 'solved' ? 'after one re-arrival' : 'not within one re-arrival';
            } else row.outcome = `continuation ended ${on.stage.end}`;
            // OFF: the same continuation's first ask decides; its re-arrival boots after the room's own ticks only
            if (!row.cont.asks[0]?.ok) {
                const off = L.withSwitches({ reask: false }, () => L.continuation(staging, arr.keys, arr.equips, idle, cap));
                const st = L.reArrivalStaging(staging, off.rig.run);
                const re = L.withSwitches({ reask: false }, () => L.freshTotem(st, cap));
                row.off = { contEnd: off.stage.end, contFirstEqualsOn: JSON.stringify(off.stage.asks[0]?.work) === JSON.stringify(row.cont.asks[0]?.work),
                    reArrivalClock: st.seam.time, rearr: pick(re.stage) };
                row.offOutcome = re.stage.end === 'solved' ? 'after one re-arrival' : 'not within one re-arrival';
            } else row.offOutcome = 'first stay';
        }
    } catch (e) { row.error = String(e?.stack ?? e).slice(0, 600); }
    row.ms = Date.now() - t1;
    L.out(file, row);
    console.log(JSON.stringify({ clock, idle, outcome: row.outcome, off: row.offOutcome, ms: row.ms, error: row.error?.slice(0, 200) }));
}

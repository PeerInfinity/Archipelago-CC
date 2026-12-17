// node sumarr.mjs <arrdir> : L74 arrivals per set and arm (page order), losses of mine against the base's shove.
import fs from 'node:fs';
const D = process.argv[2];
const load = (f) => (fs.existsSync(`${D}/${f}.jsonl`) ? fs.readFileSync(`${D}/${f}.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []);
const fin = (r) => { const t = r.tries.at(-1); return { ok: t.ok && t.level === 75, B: t.B, ticks: t.ticks, hits: t.hits, plan: t.plan, start: r.tries[0].start, msg: t.msg }; };
for (const set of ['Ads', 'An', 'Bds', 'Bnods', 'asks']) {
    const arms = Object.fromEntries(['off', 'base', 'mine'].map((a) => [a, new Map(load(`${a}_${set}`).map((r) => [r.name, fin(r)]))]));
    const names = [...arms.off.keys()];
    const valid = names.filter((n) => set === 'asks' || (arms.off.get(n).start?.level === 74 && arms.off.get(n).start?.hits === 0));
    const row = { set, valid: valid.length };
    for (const a of ['off', 'base', 'mine']) {
        const s = valid.filter((n) => arms[a].get(n)?.ok);
        row[a] = `${s.length} (${s.filter((n) => arms[a].get(n).B === 640).length} at 640, hits>0: ${s.filter((n) => arms[a].get(n).hits > 0).length})`;
    }
    const lost = valid.filter((n) => arms.base.get(n)?.ok && !arms.mine.get(n)?.ok);
    const gained = valid.filter((n) => !arms.base.get(n)?.ok && arms.mine.get(n)?.ok);
    const lostOff = valid.filter((n) => arms.off.get(n)?.ok && !arms.mine.get(n)?.ok);
    const newHit = valid.filter((n) => arms.mine.get(n)?.ok && arms.mine.get(n).hits > 0 && !(arms.base.get(n)?.ok && arms.base.get(n).hits > 0));
    const samePlan = valid.filter((n) => arms.mine.get(n)?.ok && arms.base.get(n)?.ok && arms.mine.get(n).plan === arms.base.get(n).plan).length;
    const both = valid.filter((n) => arms.mine.get(n)?.ok && arms.base.get(n)?.ok);
    const dt = both.map((n) => arms.mine.get(n).ticks - arms.base.get(n).ticks);
    console.log(JSON.stringify({ ...row, lostVsBase: lost, gainedVsBase: gained, lostVsOff: lostOff, newHits: newHit, samePlanAsBase: `${samePlan}/${both.length}`,
        ticksVsBase: { longer: dt.filter((d) => d > 0).length, shorter: dt.filter((d) => d < 0).length, maxLonger: Math.max(0, ...dt), maxShorter: Math.min(0, ...dt) } }));
    if (process.argv[3] === 'rows') for (const n of valid) { const c = (a) => { const x = arms[a].get(n); return !x ? '…' : x.ok ? `${x.ticks}${x.hits ? `/${x.hits}h` : ''}@${x.B}` : 'ref'; }; console.log(`  ${n} off ${c('off')} base ${c('base')} mine ${c('mine')}`); }
}

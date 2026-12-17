// node sumw.mjs <dir> : the L40 grid, per request and clock, OFF / base / mine.
import fs from 'node:fs';
const D = process.argv[2];
const by = new Map();
for (const f of fs.readdirSync(D).filter((f) => f.endsWith('.jsonl'))) {
    const arm = f.split('_')[0];
    const tag = f.slice(arm.length + 1, -6);
    const l = fs.readFileSync(`${D}/${f}`, 'utf8').trim();
    if (!l) continue;
    const r = JSON.parse(l);
    const t = r.tries.at(-1);
    if (!by.has(tag)) by.set(tag, {});
    by.get(tag)[arm] = { ok: t.ok, B: t.B, ticks: t.ticks ?? null, hits: t.hits ?? null, work: t.work, previews: r.tries.reduce((s, x) => s + (x.previews ?? 0), 0),
        plan: t.plan ?? null, msg: t.ok ? null : String(t.msg).slice(0, 90), crash: !t.ok && /no level|Cannot read|THROW/.test(t.msg ?? '') };
}
const cell = (a) => (a === undefined ? '…' : a.ok ? `${a.ticks} t${a.hits ? ` ${a.hits}h` : ''} @${a.B}` : (a.crash ? 'CRASH' : 'refused'));
const groups = new Map();
for (const [tag, arms] of [...by].sort()) {
    const g = tag.split('_')[0];
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([tag, arms]);
}
const tot = { req: 0, offSolved: 0, mineSolved: 0, baseSolved: 0, lostMine: 0, lostBase: 0, newHitMine: 0, longer: 0, shorter: 0, same: 0, samePlan: 0 };
const lost = [];
for (const [g, list] of groups) {
    let o = 0; let m = 0; let b = 0; let lm = 0; let lb = 0; let n = 0;
    for (const [tag, a] of list) {
        if (!a.off || !a.mine) continue;
        n += 1; tot.req += 1;
        if (a.off.ok) { o += 1; tot.offSolved += 1; }
        if (a.mine.ok) { m += 1; tot.mineSolved += 1; }
        if (a.base?.ok) { b += 1; tot.baseSolved += 1; }
        if (a.off.ok && !a.mine.ok) { lm += 1; tot.lostMine += 1; lost.push(`${tag}: OFF ${cell(a.off)}, mine ${a.mine.msg}`); }
        if (a.off.ok && a.base && !a.base.ok) { lb += 1; tot.lostBase += 1; }
        if (a.mine.ok && a.mine.hits > (a.off.ok ? a.off.hits : 0)) tot.newHitMine += 1;
        if (a.off.ok && a.mine.ok) {
            if (a.mine.plan === a.off.plan) tot.samePlan += 1;
            if (a.mine.ticks > a.off.ticks) tot.longer += 1; else if (a.mine.ticks < a.off.ticks) tot.shorter += 1; else tot.same += 1;
        }
    }
    console.log(`| ${g} | ${n} | ${o} | ${b} | ${m} | ${lb} | ${lm} |`);
}
console.log(JSON.stringify(tot));
for (const l of lost) console.log('LOST', l);
if (process.argv[3] === 'rows') for (const [tag, a] of [...by].sort()) console.log(`| ${tag} | ${cell(a.off)} | ${cell(a.base)} | ${cell(a.mine)} | ${a.mine?.previews ?? ''} |`);

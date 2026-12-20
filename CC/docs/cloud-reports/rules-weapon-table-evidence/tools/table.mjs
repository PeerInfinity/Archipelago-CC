#!/usr/bin/env node
// rules-weapon-table: the weapon-effect table BEFORE (origin/main's formula, byte copy with re-rooted imports:
// seedlingWeaponEffect.before.mjs) and AFTER (scripts/procgen/seedlingWeaponEffect.js) for every transcribed chaser class
// x every kill arm, with the terms that decide each verdict, plus the mutant verdicts the tests pin.
//   node CC/docs/cloud-reports/rules-weapon-table-evidence/tools/table.mjs [--json]
import * as B from './seedlingWeaponEffect.before.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const A = await import(R + 'scripts/procgen/seedlingWeaponEffect.js');
const { CHASERS, chaserKnocksBack } = await import(R + 'frontend/modules/seedlingDemo/chasers.js');
const { ENEMY_IFRAMES } = await import(R + 'frontend/modules/seedlingDemo/combat.js');

const json = process.argv.includes('--json');
const yn = (b) => (b ? 'YES' : 'no');
const rows = [];
for (const tag of Object.keys(CHASERS)) {
    for (const flag of Object.keys(A.ARM_EFFECT)) {
        const b = B.weaponEffect(flag, tag);
        const a = A.weaponEffect(flag, tag);
        const mut = {
            knockAll: A.weaponEffect(flag, tag, { terms: { knocksBack: () => true } }).clears,
            nearest: A.weaponEffect(flag, tag, { terms: { band: (f, t) => { const n = A.landingBand(f, t).near; return { near: n, far: n === null ? null : n + 1 }; } } }).clears,
            oneClosing: A.weaponEffect(flag, tag, { terms: { deliveries: 1 } }).clears,
        };
        rows.push({ tag, flag, before: { clears: b.clears, why: b.why, landAt: b.closing.walk.landAt, strictClose: b.strictClose },
            after: { clears: a.clears, why: a.why, deliveries: a.deliveries, onBody: a.onBody, knocksBack: a.knocksBack, band: a.band,
                cadence: Object.fromEntries(Object.entries(a.cadence).map(([k, c]) => [k, `${c.clears ? 'clears' : `NO (${c.at})`} [${c.landings.join(' ')}]`])) },
            moved: b.clears !== a.clears, mutants: mut });
    }
}
if (json) { console.log(JSON.stringify(rows, null, 1)); process.exit(0); }
console.log(`i-frames ${ENEMY_IFRAMES}; knockback: ${Object.keys(CHASERS).map((t) => `${t} ${chaserKnocksBack(t)}`).join(', ')}`);
console.log('class       arm            before after  moved | before terms                 | after: deliveries onBody band  cadence per terrain');
for (const r of rows) {
    const bt = `${r.before.why}; landAt ${r.before.landAt}, close ${r.before.strictClose}`;
    const at = `${r.after.deliveries} ${r.after.onBody ? 'on' : '--'} [${r.after.band.near},${r.after.band.far}] ${Object.entries(r.after.cadence).map(([k, c]) => `${k}: ${c}`).join(' | ')}`;
    console.log(`${r.tag.padEnd(11)} ${r.flag.padEnd(14)} ${yn(r.before.clears).padEnd(6)} ${yn(r.after.clears).padEnd(6)} ${(r.moved ? '<--' : '').padEnd(5)} | ${bt.padEnd(28)} | ${r.after.why}; ${at}`);
}
console.log('\nmutants (after-formula verdict with one term reverted): knockAll = knockback for every class; nearest = the band cut to the nearest landing; oneClosing = one closing time instead of the cadence');
for (const r of rows) {
    const diff = Object.entries(r.mutants).filter(([, v]) => v !== r.after.clears).map(([k, v]) => `${k} -> ${yn(v)}`);
    if (diff.length) console.log(`${r.tag.padEnd(11)} ${r.flag.padEnd(14)} after ${yn(r.after.clears).padEnd(4)} ${diff.join(', ')}`);
}

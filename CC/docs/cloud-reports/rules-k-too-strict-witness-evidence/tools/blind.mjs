#!/usr/bin/env node
// rules-k-wand-rows-witness: GAME-SIDE Wand search for a row whose level the model cannot shoot in (levelRun refuses a
// WandShot on a level holding Enemy-typed bodies it cannot place: LavaTrap, Grenade — "a WandShot in level N would collide
// with … this run cannot place"). The model still walks the lane with no Wand (rowline.mjs family g, naked): those runs
// give the per-tick keys and the chasers' positions. Each Wand line = a naked base line with 1 or 2 shot bursts inserted
// at tick k (primary, stand 4, face D 2: the shot leaves at +7, `Player.as:994-1001,1056-1059`), D = the axis toward the
// nearest live chaser at k in the naked run. Nothing here is model-validated: the GAME judges every line.
//
//   node tools/blind.mjs --level=78 --pair=r8c10-r8c8 --out=<dir> [--bases=6] [--step=3] [--two=1]
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, heldKeysAt, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const { HOLD } = await import('./armline.mjs');
const levelNo = +arg('level'); const pair = arg('pair'); const out = arg('out'); mkdirSync(out, { recursive: true });
const baseDir = arg('base') ?? join(HERE, `rows/L${levelNo}.${pair}/naked-all`);
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const stagingOf = (hold, boot) => { const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[hold]); if (arg('suit') === '1') items.hasDarkSuit = true; return   /* rules-k-arms-witness: --suit=1 */ { ...BASE, boot, seam: { ...BASE.seam, items } }; };
const { readdirSync } = await import('node:fs');
const names = readdirSync(baseDir).filter((f) => f.endsWith('.tape.json')).map((f) => f.slice(0, -10));
// diverse bases: one per (boot, wait), the longest-surviving first
const bases = [];
for (const n of names) {
    const t = parseTape(readFileSync(join(baseDir, `${n}.tape.json`), 'utf8'));
    const meta = JSON.parse(readFileSync(join(baseDir, `${n}.meta.json`), 'utf8'));
    const keys = []; for (let i = 0; i < t.tick_count; i++) keys.push([...heldKeysAt(t, i)]);
    const run = createRunForStaging(stagingOf('naked', t.boot), SOURCE);
    const aim = [];
    for (let i = 0; i < keys.length; i++) {
        const cs = (run.entities('chasers') ?? []).filter((c) => !c.destroy && !c.dying);
        let best = null;
        for (const c of cs) { const dx = c.x - run.state.x; const dy = c.y - run.state.y; const d = Math.hypot(dx, dy); if (d < 90 && (!best || d < best.d)) best = { d, dir: Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up') }; }
        aim.push(arg('aim') ?? best?.dir ?? null);   // --aim=<dir>: a fixed aim (e.g. at a trap the model cannot place)
        run.advance(new Set(keys[i]));
    }
    const fc = meta.model?.firstContact?.t ?? keys.length;
    bases.push({ n, t, meta, keys, aim, fc, k: `${t.boot.x},${t.boot.y}|${n.match(/\.W(\d+)/)?.[1]}` });
}
const seen = new Set(); const picked = [];
for (const b of bases.sort((p, q) => q.fc - p.fc)) { if (seen.has(b.k)) continue; seen.add(b.k); picked.push(b); if (picked.length >= +(arg('bases') ?? 6)) break; }
const step = +(arg('step') ?? 3);
const burst = (d) => [['primary'], [], [], [], [], [d], [d]];
let count = 0;
for (const b of picked) {
    const ks = []; for (let k = 0; k <= Math.min(b.fc + 6, b.keys.length - 1); k += step) if (b.aim[k]) ks.push(k);
    const variants = ks.map((k) => [k]);
    if (arg('two') === '1') for (const k1 of ks) for (const k2 of ks) if (k2 - k1 >= 9 && k2 - k1 <= 30) variants.push([k1, k2]);
    for (const v of variants) {
        const keys = []; let vi = 0;
        for (let i = 0; i < b.keys.length; i++) { if (v[vi] === i) { keys.push(...burst(b.aim[i])); vi++; } keys.push(b.keys[i]); }
        for (let i = 0; i < 7 * v.length; i++) keys.push(b.keys.at(-1));   // the bursts cost 7 ticks each: keep the last keys that long
        const st = stagingOf('wandonly', b.t.boot);
        const slots = inventorySlotsFor(st.seam.items);
        const name = `blind.${b.n.replace(/^L\d+\.[^.]+\.naked\./, '')}.k${v.join('-')}`;
        writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(buildStagedTape({ staging: { ...st, equips: [{ t: 0, slot: slots.indexOf(INVENTORY_ITEM_IDS.wand) }] }, perTick: keys.map((k) => new Set(k)), name })));
        writeFileSync(join(out, `${name}.meta.json`), JSON.stringify({ ...b.meta, hold: 'wandonly', blindOf: b.n, shotsAt: v, aims: v.map((k) => b.aim[k]) }));
        count++;
    }
}
console.log('BLIND', JSON.stringify({ level: levelNo, pair, bases: picked.map((b) => `${b.n} fc${b.fc}`), lines: count }));

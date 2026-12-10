#!/usr/bin/env node
// rules-k-followup-witness Q3: the EXPOSURE OF THE NO-ARM WALK, per Rule-K row, per direction, per arrival. Generic (no level
// literal): the rows are the classifier's (`classify.mjs`: every internal exit whose rule carries K's ARM), the lane and the
// arrivals are armline.mjs's (`rowGeometry`: the producer's atlas + `analyzeRegion`; the arrivals are the source's door
// landings, item-location tiles and tiles beside another crossing, minus arrival from the row's own destination; the lane is
// a BFS over the cells the holder may enter), and the walk runs on the production model (`createRunForStaging`: the chaser
// port `chasers.chaserStep`, `Bob.as:55-76`, LavaRunner swim `LavaRunner.as:17-18,84-93`) with NO arm and `noDamage` (so the
// walk goes on through a contact, and every contact is a `contactsSuppressed` row: `levelRun.js` `applyPlayerHit`).
// The holder may enter the cells a WAND holder may (the row admits the Wand), plus the Dark Suit where the row's shape needs
// it for a Wand holder (every shape with `Dark Suit` in it: `And(DS, ARM)`, `And(ARM, Or(DS, GS))`, their Or).
//
// Per walk: tEnd (the tick the player's centre enters a destination tile), tFirst (the first chaser contact), the bodies that
// touch, the contact ticks, and EXPOSURE E = tEnd - tFirst (0 with no contact; null when the walk never ends).
//
//   node tools/exposure.mjs <classify.json> <out.json>
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rowGeometry, walkable, bfs } from './armline.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { parseTape } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const T = 16; const MAXT = 900;

function boots(geo, levelNo, pair, ok) {
    const key = ([x, y]) => `${x},${y}`;
    const srcOk = geo.src.map(key).filter((c) => ok.has(c));
    const byWhy = new Map(); for (const e of geo.entries) { const k = e.why.replace(/^(from \S+).*/, '$1'); if (!byWhy.has(k)) byWhy.set(k, e); }
    for (const k of [...byWhy.keys()]) if (k === `from ${pair.split('-')[1]}`) byWhy.delete(k);
    const stand = (c) => (srcOk.includes(c) ? c : [...srcOk].sort((p, q) => { const [x, y] = c.split(',').map(Number); const d = (z) => { const [u, v] = z.split(',').map(Number); return Math.abs(u - x) + Math.abs(v - y); }; return d(p) - d(q); })[0]);
    let out = [...new Map([...byWhy.entries()].map(([k, e]) => [stand(e.c), k])).entries()].filter(([c]) => c);
    if (!out.length) out = srcOk.slice(0, 3).map((c) => [c, 'source tile']);
    return out;   // [[cell, why], …]
}

export function walk(levelNo, pair, { suit }) {
    const geo = rowGeometry(levelNo, pair);
    const flags = { hasWand: true, ...(suit ? { hasDarkSuit: true } : {}) };
    const ok = walkable(geo, { ...flags, hasSword: true, hasSpear: true, hasShield: true });   // K's own cut cells are the crossing under test
    const dst = geo.dst.map(([x, y]) => `${x},${y}`);
    const res = [];
    for (const [b, why] of boots(geo, levelNo, pair, ok)) {
        const path = bfs(ok, b, dst);
        if (!path) { res.push({ boot: b, why, error: 'no lane' }); continue; }
        const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, flags, process.env.NAKED ? { hasWand: false } : {});   // rules-k-too-strict-witness: NAKED=1 walks with no Wand
        const [bx, by] = b.split(',').map(Number);
        const dstSet = new Set(dst);
        // run A: damage on (the chasers live) -> tFirst = the first chaser hit (the game's contact: `Enemy.hitPlayer`'s
        // collide), and t24 = the first tick a live chaser's centre is within 24 px; run B: `noDamage` (the model places no
        // chaser then) -> tEnd = the unobstructed walk's arrival. Same inputs: the two runs agree up to the first contact.
        const one = (noDamage) => {
            const run = createRunForStaging({ ...BASE, noDamage, boot: { level: levelNo, x: bx * T, y: by * T }, seam: { ...BASE.seam, items } }, SOURCE);
            let t = 0; let tEnd = null; let refused = null; let tFirst = null; let firstId = null; let t24 = null; let minD = 1e9; const allHits = []; let nHit = 0; const ids = new Set(); const firstBy = {}; const t24By = {};
            const step = (k) => {
                run.advance(new Set(k)); t++;
                const hits = run.playerHits ?? [];
                for (const h of hits.slice(nHit)) if (tEnd === null) allHits.push(`${h.source}:${h.id ?? ''}@t${t - 1}`);
                for (const h of hits.slice(nHit)) if (h.source === 'chaser') { ids.add(String(h.id)); const tag = String(h.id).split('@')[0]; firstBy[tag] ??= t - 1; if (tFirst === null) { tFirst = t - 1; firstId = String(h.id); } }
                nHit = hits.length;
                for (const c of run.entities('chasers') ?? []) { if (!c.destroy && !c.dying && tEnd === null) minD = Math.min(minD, Math.hypot(c.x - run.state.x, c.y - run.state.y)); if (!c.destroy && !c.dying && Math.hypot(c.x - run.state.x, c.y - run.state.y) <= 24) { t24By[c.tag] ??= t - 1; t24 ??= t - 1; } }
                if (run.level === levelNo && dstSet.has(`${Math.floor(run.state.x / T)},${Math.floor(run.state.y / T)}`)) tEnd ??= t;
            };
            try {
                for (const c of path.slice(1)) {
                    const [tx, ty] = c.split(',').map((v) => +v * T + T / 2);
                    for (let i = 0; i < 120 && tEnd === null && t < MAXT; i++) {
                        const dx = tx - run.state.x; const dy = ty - run.state.y;
                        if (Math.abs(dx) <= 0.75 && Math.abs(dy) <= 0.75) break;
                        const k = []; if (Math.abs(dx) > 0.75) k.push(dx > 0 ? 'right' : 'left'); if (Math.abs(dy) > 0.75) k.push(dy > 0 ? 'down' : 'up');
                        step(k);
                        if (run.level !== levelNo || (!noDamage && tFirst !== null && t > tFirst + 240)) break;
                    }
                    if (tEnd !== null || run.level !== levelNo) break;
                }
            } catch (e) { refused = String(e.message).slice(0, 120); }
            return { tEnd, tFirst, firstId, t24, refused, ids: [...ids], firstBy, t24By, minD: +minD.toFixed(1), allHits };
        };
        const A = one(false); const B = one(true);
        const tEnd = B.tEnd;
        const E = (tf) => (tEnd === null ? null : tf === null || tf >= tEnd ? 0 : tEnd - tf);
        res.push({ boot: b, why, laneCells: path.length, tEnd, tEndArmed: A.tEnd, tFirst: A.tFirst, firstId: A.firstId, t24: A.t24, bodies: A.ids, refused: A.refused ?? B.refused,
            minD: A.minD, allHits: A.allHits, E: E(A.tFirst), E24: E(A.t24), firstBy: A.firstBy, ELR: E(A.firstBy.lavarunner ?? null), E24LR: E(A.t24By.lavarunner ?? null) });
    }
    return res;
}

if (process.argv[1]?.endsWith('exposure.mjs')) {
    const cls = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    const out = []; const seen = new Set();
    for (const r of cls.rows) {
        const [a, b] = r.pair.split('->');
        const k = r.bidir === false ? `${r.level}:${a}>${b}` : `${r.level}:${[a, b].sort().join('|')}`; if (seen.has(k)) continue; seen.add(k);   // a split (directional) row walks only its own direction
        const suit = /Dark Suit/.test(r.shape);
        for (const [from, to] of (r.bidir === false ? [[a, b]] : [[a, b], [b, a]])) {
            let walks; try { walks = walk(r.level, `${from}-${to}`, { suit }); } catch (e) { walks = [{ error: String(e.message).slice(0, 160) }]; }
            const row = { level: r.level, pair: `${from}-${to}`, atlasPair: r.pair, bidir: r.bidir !== false, shape: r.shape, suit, c2: Object.values(r.reachAll ?? {}).filter((v) => v.tMin <= 30).length >= 2, reachAll: r.reachAll, walks };
            out.push(row);
            console.log('EXP', JSON.stringify({ level: r.level, pair: row.pair, suit, c2: row.c2, walks: walks.map((w) => w.error ? w.error : `${w.boot}:E${w.E}/E24:${w.E24}/t${w.tEnd}/f${w.tFirst}/${w.bodies.length}b${w.refused ? '/REF' : ''}`) }));
        }
    }
    writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
}

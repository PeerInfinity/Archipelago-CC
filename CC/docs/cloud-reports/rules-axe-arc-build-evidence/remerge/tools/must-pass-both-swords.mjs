#!/usr/bin/env node
// rules-remerge-axe step 6 — THE MUST-PASS: the producer's axe certificate family, asked with the Sword AND the Ghost Sword held.
//
// An EVIDENCE TOOL, not a producer change. It (1) builds the producer's own in-process census on this tree
// (`playthroughAxeArcCensus`, the corridors and lead-ins the producer certified), then (2) re-asks every gated direction
// (blocked walking, reverse passable) and every passable reverse of L61/L71/L75 EXHAUSTIVELY (every doorstep stall), under two
// stagings side by side:
//   - PRODUCER: `procgenOracle.bootStaging` with every engine item but `CERTIFICATE_WITHOUT` (Dark Suit, Ghost Sword);
//   - BOTH:     every engine item but the Dark Suit — `hasSword` AND `hasGhostSword` held. `tapeFormat.appendInventorySlots`
//               puts the Ghost Sword in slot 0 (`add(ids.ghostsword, 0)`, the game's `Inventory.addItemsFromSave`), and
//               `levelRun`'s slot-0 press swings `'ghostsword'` while the flag is up (`getSword()`, `Player.as:479/616`).
// `walkOnce` below is `seedlingAxeArcGates.walkCertificate`'s, line for line (same staging pins, rng {seed 1, split}, lead-in,
// stall, greedy cell-centre walk, dash chain `(t - s) % every` in {0, 2}, stop at the first hit), and additionally RECORDS the
// first hit (tick, source, position) and every press's weapon / rect. A cross-check asserts the PRODUCER staging's counts equal
// `walkCertificate({exhaustive: true})`'s own.
//
//   node must-pass-both-swords.mjs --out=<dir>
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const OUT = (process.argv.find((a) => a.startsWith('--out=')) ?? `--out=${dirname(fileURLToPath(import.meta.url))}/..`).slice(6);
mkdirSync(OUT, { recursive: true });
const M = (p) => join(REPO, 'frontend/modules/seedlingDemo', p);
const P = await import(join(REPO, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const G = await import(join(REPO, 'scripts/procgen/seedlingAxeArcGates.js'));
const { createRunForStaging } = await import(M('tapeRunner.js'));
const { bootStaging } = await import(M('procgenOracle.js'));
const { levelSourceFromAtlas } = await import(M('atlasSource.js'));
// the producer's own pins: `seedlingAxeArcGates.js` passes `tapeFormat.PIN_NAMES`
const { PIN_NAMES } = await import(M('tapeFormat.js'));
const { SLASH_SPRITES } = await import(M('combatVerbs.js'));
const { ghostSlashRect } = await import(M('ghostSword.js'));

const T = 16;
const LEVELS = [61, 71, 75];
const levelSource = levelSourceFromAtlas(P.PLAYTHROUGH_MAP);

// (1) the producer's census on this tree
const t0 = Date.now();
for (const level of P.PLAYTHROUGH_MAP.levels) P.playthroughGridFor(level);
const census = [...P.playthroughAxeArcCensus.entries()].sort((a, b) => a[0] - b[0]).map(([level, v]) => ({ level, ...v }));
writeFileSync(join(OUT, 'producer-census.json'), JSON.stringify(census, null, 1));
console.log(`census built in ${Date.now() - t0} ms; levels ${census.map((c) => `L${c.level}:${c.gates.length}`).join(' ')}`);

const PINS = PIN_NAMES;

const STAGINGS = {
    producer: Object.fromEntries(G.ITEM_FLAGS.map((f) => [f, !G.CERTIFICATE_WITHOUT.includes(f)])),
    both: Object.fromEntries(G.ITEM_FLAGS.map((f) => [f, f !== G.LAVA_FLAG])),
};

function walkOnce({ items, level, cells, s, dash, maxWalk = 600 }) {
    const staging = bootStaging({ boot: { level, x: cells[0][0] * T, y: cells[0][1] * T }, items, pins: [...PINS] });
    staging.rng = { ...staging.rng, seed: 1, split: true };
    const run = createRunForStaging(staging, levelSource);
    let t = 0, wp = 0, wait = s, reached = false, refused = null;
    let firstHit = null;
    while (t < s + maxWalk) {
        if (run.level !== level) break;
        const st = run.state;
        const held = new Set();
        if (wait > 0) wait--;
        else {
            const [tx, ty] = cells[wp];
            const dx = tx * T + 8 - st.x, dy = ty * T + 8 - st.y;
            if (Math.abs(dx) <= 1.2 && Math.abs(dy) <= 1.2) {
                if (wp === cells.length - 1) { reached = true; break; }
                wp++; continue;
            }
            if (dx > 1) held.add('right'); else if (dx < -1) held.add('left');
            if (dy > 1) held.add('down'); else if (dy < -1) held.add('up');
            if (dash && held.size) { const k = (t - s) % dash.every; if (k === 0 || k === 2) held.add('primary'); }
        }
        const before = { x: run.state.x, y: run.state.y };
        try { run.advance(held); } catch (e) { refused = String(e.message).slice(0, 200); break; }
        t++;
        if (run.playerHits.length > 0) {
            const h = run.playerHits[0];
            firstHit = { tick: t, stall: s, walkTick: t - s, source: h.source, id: h.id, at: [Math.round(before.x * 10) / 10, Math.round(before.y * 10) / 10], waypoint: wp, cell: cells[wp] };
            break;
        }
    }
    const presses = (run.presses ?? []).filter((p) => p.weapon !== 'fire').map((p) => ({ t: p.t, weapon: p.weapon, direction: p.direction, rect: p.rect }));
    let inv = null;
    try { inv = run.progress?.('inventory') ?? null; } catch { inv = null; }
    return { s, ticks: t, reached, refused, hits: run.playerHits.length, firstHit, presses,
        flags: inv ? { hasSword: !!inv.hasSword, hasGhostSword: !!inv.hasGhostSword } : null,
        slots: inv?.slots ?? inv?.inventory_slots ?? null };
}

function certifyAll({ items, level, axe, cells, dash }) {
    const period = Math.round(360 / Math.abs(axe.rate));
    const rows = [];
    for (let s = 0; s < period; s++) rows.push(walkOnce({ items, level, cells, s, dash }));
    const clean = rows.filter((r) => r.reached && r.hits === 0);
    return { members: rows.length, crossed: rows.filter((r) => r.reached).length, clean: clean.length,
        cleanStalls: clean.map((r) => r.s), refused: rows.filter((r) => r.refused).length,
        refusals: [...new Set(rows.filter((r) => r.refused).map((r) => r.refused))],
        firstHits: rows.filter((r) => r.firstHit).slice(0, 6).map((r) => r.firstHit),
        witness: clean[0] ?? null, rows };
}

const producerCert = G.walkCertificate({ createRunForStaging, bootStaging, levelSource, exhaustive: true });

const report = [];
const lines = [];
const say = (s) => { lines.push(s); console.log(s); };
let pass = true;
const geometry = [];
for (const L of LEVELS) {
    const entry = census.find((c) => c.level === L);
    if (!entry) { say(`L${L}: NO CENSUS ROW`); pass = false; continue; }
    for (const row of entry.rows) for (const t of row.transits) {
        for (const [name, other] of [['A->B', 'B->A'], ['B->A', 'A->B']]) {
            const v = t.dirs[name];
            const gated = (v.verdict === 'blocked' || v.verdict === 'blocked-open') && t.dirs[other].verdict === 'passable';
            if (!gated) continue;
            const cost = v.dash?.clean ? 'SWORD_DASH' : 'null';
            const rev = t.dirs[other];
            const rec = { level: L, axe: row.axe.id, rate: row.axe.rate, transit: `${t.A.tile}<->${t.B.tile}`, dir: name, cost,
                gated: [], reverse: [] };
            for (const c of v.corridors) {
                const cells = [...c.lead, ...c.cells];
                const cr = { corridor: c.cells[0], len: c.cells.length, lead: c.lead.length };
                for (const [sn, items] of Object.entries(STAGINGS)) {
                    const walk = certifyAll({ items, level: L, axe: row.axe, cells, dash: null });
                    cr[sn] = { walk: strip(walk), dash: {} };
                    for (const every of G.DASH_CHAIN_PERIODS) {
                        const d = certifyAll({ items, level: L, axe: row.axe, cells, dash: { every } });
                        cr[sn].dash[every] = strip(d);
                        if (d.witness) geometry.push(geom(L, name, c.cells[0], sn, every, d.witness));
                    }
                }
                // cross-check: the PRODUCER staging equals walkCertificate's own exhaustive answer
                const xw = producerCert({ level: L, axe: row.axe, cells, dash: null });
                if (xw.clean !== cr.producer.walk.clean || xw.members !== cr.producer.walk.members) throw new Error(`cross-check walk L${L} ${name} ${c.cells[0]}: ${xw.clean}/${xw.members} vs ${cr.producer.walk.clean}/${cr.producer.walk.members}`);
                for (const every of G.DASH_CHAIN_PERIODS) {
                    const xd = producerCert({ level: L, axe: row.axe, cells, dash: { every } });
                    if (xd.clean !== cr.producer.dash[every].clean) throw new Error(`cross-check dash L${L} ${name} ${c.cells[0]} e${every}: ${xd.clean} vs ${cr.producer.dash[every].clean}`);
                }
                rec.gated.push(cr);
            }
            for (const c of rev.corridors.filter((c) => c.walk.clean > 0)) {
                const cells = [...c.lead, ...c.cells];
                const cr = { corridor: c.cells[0], len: c.cells.length, lead: c.lead.length };
                for (const [sn, items] of Object.entries(STAGINGS)) cr[sn] = { walk: strip(certifyAll({ items, level: L, axe: row.axe, cells, dash: null })) };
                rec.reverse.push(cr);
            }
            report.push(rec);
            // verdicts
            const dashBoth = rec.gated.some((g) => G.DASH_CHAIN_PERIODS.some((e) => g.both.dash[e].clean > 0));
            const revBoth = rec.reverse.length > 0 && rec.reverse.some((r) => r.both.walk.clean > 0);
            const revProd = rec.reverse.some((r) => r.producer.walk.clean > 0);
            rec.verdict = cost === 'SWORD_DASH'
                ? (dashBoth && (!revProd || revBoth) ? 'PASS' : 'FAIL')
                : `info: both-swords dash ${dashBoth ? 'HITLESS member found' : 'no hitless member'}; reverse ${revBoth ? 'passes' : 'FAILS'}`;
            if (cost === 'SWORD_DASH' && rec.verdict !== 'PASS') pass = false;
            if (cost !== 'SWORD_DASH' && revProd && !revBoth) pass = false;
            say(`L${L} ${row.axe.id} (rate ${row.axe.rate}) ${rec.transit} ${name} gate=${cost} -> ${rec.verdict}`);
            for (const g of rec.gated) {
                say(`  gated corridor ${g.corridor} (len ${g.len}, lead ${g.lead}): walk producer ${g.producer.walk.clean}/${g.producer.walk.members} | both ${g.both.walk.clean}/${g.both.walk.members}`);
                for (const e of G.DASH_CHAIN_PERIODS) {
                    say(`    dash e${e}: producer ${g.producer.dash[e].clean}/${g.producer.dash[e].members} | both ${g.both.dash[e].clean}/${g.both.dash[e].members}`
                        + `   [both first hits: ${g.both.dash[e].firstHits.map((h) => `s${h.stall}+t${h.walkTick}@${h.at} ${h.source}`).join('; ') || '—'}]`
                        + `${g.both.dash[e].refused ? ` REFUSED ${g.both.dash[e].refused}: ${g.both.dash[e].refusals.join(' / ')}` : ''}`);
                }
                say(`    walk first hits (both): ${g.both.walk.firstHits.map((h) => `s${h.stall}+t${h.walkTick}@${h.at} ${h.source}`).join('; ') || '—'}`);
            }
            for (const r of rec.reverse) say(`  reverse ${other} corridor ${r.corridor}: walk producer ${r.producer.walk.clean}/${r.producer.walk.members} | both ${r.both.walk.clean}/${r.both.walk.members}`);
        }
    }
}
// geometry witnesses: the press weapon and rect, checked against the two transcriptions
say('');
say('SLASH GEOMETRY (one hitless dash witness per staging / direction / chain period; first press shown)');
for (const g of geometry) say(`  ${g.line}`);
const geoOk = geometry.filter((g) => g.staging === 'both').every((g) => g.ok) && geometry.filter((g) => g.staging === 'producer').every((g) => g.ok);
say(`geometry check: ${geoOk ? 'OK' : 'MISMATCH'} (both: every press is weapon 'ghostsword' with ghostSlashRect's 24 x 48; producer: 'sword' with slashRect)`);
if (!geoOk) pass = false;
say('');
say(`MUST-PASS: ${pass ? 'PASS' : 'FAIL'}`);
writeFileSync(join(OUT, 'must-pass.json'), JSON.stringify(report, (k, v) => (k === 'rows' ? undefined : v), 1));
writeFileSync(join(OUT, 'must-pass.log'), lines.join('\n') + '\n');
process.exit(pass ? 0 : 1);

function strip(r) { const { rows, witness, ...rest } = r; return { ...rest, witnessStall: witness?.s ?? null }; }
function geom(L, dir, corridor, staging, every, w) {
    const ps = w.presses;
    const want = staging === 'both' ? 'ghostsword' : 'sword';
    const checks = ps.map((p) => {
        const exp = p.weapon === 'ghostsword' ? ghostSlashRect(0, 0, p.direction) : null;
        const along = p.direction === 0 || p.direction === 2 ? p.rect.w : p.rect.h;
        const across = p.direction === 0 || p.direction === 2 ? p.rect.h : p.rect.w;
        return { weapon: p.weapon, along, across, exp: exp ? [exp.w, exp.h] : null };
    });
    const gw = SLASH_SPRITES.ghostsword.w;
    const ok = ps.length > 0 && checks.every((c) => c.weapon === want
        && (want === 'ghostsword' ? (Math.abs(c.along - gw) < 1e-9 && Math.abs(c.across - gw * 2) < 1e-9) : true));
    const p0 = ps[0];
    const r = p0?.rect;
    return { staging, ok, line: `L${L} ${dir} c${corridor} e${every} ${staging}: flags ${JSON.stringify(w.flags)} slots ${JSON.stringify(w.slots)}; `
        + `${ps.length} presses, weapons {${[...new Set(ps.map((p) => p.weapon))].join(',')}}; first t${p0?.t} dir ${p0?.direction} rect `
        + `x${r?.x?.toFixed?.(1)} y${r?.y?.toFixed?.(1)} w${r?.w} h${r?.h} (along ${checks[0]?.along}, across ${checks[0]?.across}; `
        + `ghost rect = ${gw} along x ${gw * 2} across; plain = ${SLASH_SPRITES.sword.w} x ${SLASH_SPRITES.sword.h} at scale) ${ok ? 'OK' : 'MISMATCH'}` };
}

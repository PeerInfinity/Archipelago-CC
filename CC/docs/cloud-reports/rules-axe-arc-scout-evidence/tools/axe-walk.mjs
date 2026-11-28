/**
 * axe-walk — the walker `axe-sweep.mjs` drives, as a function (slice rules-axe-arc-scout). Boots at the first cell of
 * `cells` (boot = cell × 16, the tape's boot convention), holds still `s` ticks, then follows the cell centres with
 * a greedy two-axis controller at the engine's walk speed, for every s in 0 … period−1, on `levelRun` with the axe
 * billed (`CONTACT_FIDELITY.spinningAxePlayerHit`, ON by default). Staging: the committed L75 axe witness's tape
 * (`fixtures/chaser-witness/spinningaxe-l75-163-plan.json`: sword, shield, wand, spear, swim, feather, torch; no Dark
 * Suit), re-booted, with `rng.split` true so a hit's shake band is indexed rather than refused.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../../../..');
const MOD = join(REPO, 'frontend/modules/seedlingDemo');
const { parseTape } = await import(join(MOD, 'tapeFormat.js'));
const { createRunForStaging, stagingFromTape } = await import(join(MOD, 'tapeRunner.js'));
const { atlasLevelSource } = await import(join(MOD, 'levelSource.js'));

const SRC = atlasLevelSource();
const BASE = JSON.parse(readFileSync(join(MOD, 'fixtures/chaser-witness/spinningaxe-l75-163-plan.json'), 'utf8')).tape;
const BASE_T = parseTape(JSON.stringify(BASE));
const T = 16;

export function walkOnce({ level, axe, cells, s = 0, mid = null, s2 = 0, maxWalk = 600, dash = null }) {
    const boot = { level, x: cells[0][0] * T, y: cells[0][1] * T };
    const rng = { ...BASE_T.rng, split: true };
    const run = createRunForStaging(stagingFromTape({ ...BASE_T, boot, rng }), SRC);
    const inputs = [];
    let t = 0, wp = 0, wait = s, reached = false, refused = null;
    while (t < s + s2 + maxWalk) {
        if (run.level !== level) break;
        const st = run.state;
        const held = new Set();
        if (wait > 0) wait--;
        else {
            const [tx, ty] = cells[wp];
            const dx = tx * T + 8 - st.x, dy = ty * T + 8 - st.y;
            const last = wp === cells.length - 1;
            if (Math.abs(dx) <= 1.2 && Math.abs(dy) <= 1.2) {
                if (last) { reached = true; break; }
                wp++; if (mid !== null && wp === mid) wait = s2; continue;
            }
            if (dx > 1) held.add('right'); else if (dx < -1) held.add('left');
            if (dy > 1) held.add('down'); else if (dy < -1) held.add('up');
            // DASH CHAIN (`Player.as:784-789`): a press, a release, a second press inside `slashTimerMax` 20 ticks =
            // `knockback(2)` along the walk; `dash.every` ticks apart, from the first walking tick.
            if (dash && held.size) { const k = (t - s - (dash.offset ?? 0)) % dash.every; if (k === 0 || k === 2) held.add('primary'); }
        }
        for (const k of held) inputs.push({ key: k, from: t, to: t + 1 });
        try { run.advance(held); } catch (e) { refused = String(e.message).slice(0, 200); break; }
        t++;
    }
    const hits = run.playerHits.map((h) => ({ t: h.t, source: h.source, id: h.id }));
    const merged = [];
    for (const sp of inputs) { const p = merged.findLast((m) => m.key === sp.key && m.to === sp.from); if (p) p.to = sp.to; else merged.push({ ...sp }); }
    merged.sort((a, b) => a.from - b.from || a.key.localeCompare(b.key));
    return { s, s2, ticks: t, reached, refused, hits, axeHits: hits.filter((h) => /spinningaxe/i.test(`${h.source} ${h.id}`)).length,
        tape: { ...BASE, rng, boot, tick_count: t, inputs: merged, name: `axe-l${level}-${cells[0].join('_')}-to-${cells.at(-1).join('_')}-s${s}` } };
}

export function walkCorridor({ level, axe, cells, dash = null }) {
    const period = Math.round(360 / Math.abs(axe.rate));
    const rows = [];
    for (let s = 0; s < period; s++) rows.push(walkOnce({ level, axe, cells, s, dash }));
    const clean = rows.filter((r) => r.reached && r.hits.length === 0);
    const axeClean = rows.filter((r) => r.reached && r.axeHits === 0);
    return {
        members: rows.length, crossed: rows.filter((r) => r.reached).length, clean: clean.length, axeClean: axeClean.length,
        refused: rows.filter((r) => r.refused).length,
        cleanStalls: clean.map((r) => r.s), axeCleanStalls: axeClean.map((r) => r.s),
        firstClean: clean[0] ? { s: clean[0].s, ticks: clean[0].ticks, tape: clean[0].tape } : null,
        firstHit: rows.find((r) => r.axeHits > 0)?.hits.find((h) => /spinningaxe/i.test(`${h.source} ${h.id}`)) ?? null,
        sample: rows.slice(0, 3).map(({ tape, ...r }) => r),
    };
}

/**
 * seedlingDemo/pitLandingTargetPin.test — ⛓⛓ SEEDLING HAMMER-PHASE PIT PIN: **every committed world's pit exits out of
 * one level go to ONE AP region.**
 *
 * ⚖ The user, 2026-12-08: *"CI pin now, channel later (Recommended)"* — a test fails if any committed world's pit exits
 * in one level lead to different regions. Report: `CC/docs/cloud-reports/seedling-hammer-pit-pin.md`.
 *
 * WHY: `PIT_LANDING_PICK` (`pitLandingPick.js`, ON by default since the speed-pit flip) swaps the goal's pit tile for a sibling tile of the same level
 * whose landing is clear. The game decides the landing (one `control` block per level); the solver never reads the AP
 * exit's TARGET region. That is safe only while the AP data sends every pit exit of a level to the same region, which
 * this pin holds over the committed worlds. A per-seed pit shuffle (pits entering ER scope, the APWorld's GER
 * included) is NOT a committed world, so this pin cannot see it: that is the trigger to build the target channel
 * (`CC/docs/cloud-reports/seedling-hammer-pit-guard.md` § 4) before `PIT_LANDING_PICK` may stay ON.
 *
 * The rules files are found by DATA: every `frontend/presets/<preset>/<seed>/*_rules.json` whose sidecars carry an
 * `out_pit_*` exit row (`pitExitRows`). Nothing names a preset, a level or a region.
 *
 * Mutants (rows below): one pit exit's `connected_region` edited in a copy → red, naming the level; a sidecar
 * `targetRegion` that disagrees with the region exit → red.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { pitExitRows } from './pitLandingPick.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PRESETS = path.resolve(here, '../../presets');

/** Every committed rules file with at least one pit exit row: `{file, rules, player, rows}`, one per slot. */
function committedPitWorlds() {
    const out = [];
    for (const preset of fs.readdirSync(PRESETS).sort()) {
        const pdir = path.join(PRESETS, preset);
        if (!fs.statSync(pdir).isDirectory()) continue;
        for (const seed of fs.readdirSync(pdir).sort()) {
            const sdir = path.join(pdir, seed);
            if (!fs.statSync(sdir).isDirectory()) continue;
            for (const f of fs.readdirSync(sdir).filter((n) => n.endsWith('_rules.json')).sort()) {
                const text = fs.readFileSync(path.join(sdir, f), 'utf8');
                if (!text.includes('out_pit_')) continue;
                const rules = JSON.parse(text);
                for (const player of Object.keys(rules.preset_sidecars ?? {})) {
                    const rows = pitExitRows(rules, player);
                    if (rows.length) out.push({ file: `${preset}/${seed}/${f}`, rules, player, rows });
                }
            }
        }
    }
    return out;
}

/**
 * The pin's verdict over one slot's pit rows: one line per source level whose pit exits do not all resolve to one AP
 * target (an unresolved source or target counts as a split: stricter). `[]` = the pin holds.
 */
function pitTargetSplits(rows) {
    const byLevel = new Map();
    for (const r of rows) {
        if (!byLevel.has(r.level)) byLevel.set(r.level, []);
        byLevel.get(r.level).push(r);
    }
    const splits = [];
    for (const [level, rs] of [...byLevel].sort((a, b) => a[0] - b[0])) {
        const targets = [...new Set(rs.map((r) => r.target))];
        const unresolved = rs.filter((r) => r.source === null || r.target === null);
        if (targets.length === 1 && unresolved.length === 0) continue;
        splits.push(`level ${level}: ${rs.length} pit exit(s) → ${targets.length} target(s): `
            + rs.map((r) => `'${r.name}' (${r.pit}) → ${r.target ?? 'UNRESOLVED'}`).join('; '));
    }
    return splits;
}

const FAILURE_TEXT = 'PIT_LANDING_PICK (pitLandingPick.js) swaps a pit tile for a sibling of the same level and never '
    + 'reads the AP target, so a level whose pit exits lead to DIFFERENT regions breaks it. Build the target channel '
    + '(CC/docs/cloud-reports/seedling-hammer-pit-guard.md § 4: goal.pitExits from both producers, the rung refusing a '
    + 'sibling with another target) before PIT_LANDING_PICK may stay ON. Pits entering ER scope (the APWorld GER '
    + 'included) is that trigger.';

const WORLDS = committedPitWorlds();

describe('hammer-phase PIT PIN — every committed world\'s pit exits of one level share one AP target', () => {
    it('finds the committed pit worlds by data (not vacuous)', () => {
        expect(WORLDS.length).toBeGreaterThan(0);
        for (const w of WORLDS) expect(w.rows.length, w.file).toBeGreaterThan(0);
    });

    it.each(WORLDS.map((w) => [`${w.file} slot ${w.player}`, w]))('%s: one target per source level', (_label, w) => {
        const splits = pitTargetSplits(w.rows);
        expect(splits, `${w.file} slot ${w.player}:\n  ${splits.join('\n  ')}\n${FAILURE_TEXT}`).toEqual([]);
    });

    it('mutant: one pit exit\'s connected_region edited in a copy → the pin names the level, the exits, the targets', () => {
        const w = WORLDS.find((x) => pitTargetSplits(x.rows).length === 0
            && x.rows.some((r) => x.rows.some((q) => q !== r && q.level === r.level)));
        expect(w, 'a committed world with a level of two or more pit exits').toBeTruthy();
        const victim = w.rows.find((r) => w.rows.some((q) => q !== r && q.level === r.level));
        const copy = structuredClone(w.rules);
        const exit = copy.regions[w.player][victim.source].exits.find((x) => x.name === victim.name);
        exit.connected_region = `${victim.target}__MUTANT`;
        for (const sc of Object.values(copy.preset_sidecars[w.player])) {
            for (const e of sc?.playable_payload?.exits ?? []) if (e.exitName === victim.name) delete e.targetRegion;
        }
        const splits = pitTargetSplits(pitExitRows(copy, w.player));
        expect(splits).toHaveLength(1);
        expect(splits[0]).toContain(`level ${victim.level}:`);
        expect(splits[0]).toContain(`'${victim.name}'`);
        expect(splits[0]).toContain(`${victim.target}__MUTANT`);
        expect(splits[0]).toContain('2 target(s)');
    });

    it('mutant: a sidecar targetRegion that disagrees with the region exit → UNRESOLVED, the pin red (stricter)', () => {
        const w = WORLDS[0];
        const victim = w.rows[0];
        const copy = structuredClone(w.rules);
        for (const sc of Object.values(copy.preset_sidecars[w.player])) {
            for (const e of sc?.playable_payload?.exits ?? []) if (e.exitName === victim.name) e.targetRegion = 'elsewhere';
        }
        const splits = pitTargetSplits(pitExitRows(copy, w.player));
        expect(splits).toHaveLength(1);
        expect(splits[0]).toContain(`'${victim.name}' (${victim.pit}) → UNRESOLVED`);
    });
});

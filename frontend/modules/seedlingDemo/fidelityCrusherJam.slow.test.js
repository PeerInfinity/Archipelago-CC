/**
 * seedlingDemo/fidelityCrusherJam.slow.test — ⛓⛓ fidelity CRUSHERJAM (wave 76, `crusherJamAware`): the hammer's
 * L107 leg (`level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`) over every arrival phase the hammer's re-probe
 * census swept (the seam's `time` + d, d 0–179), with `CONTACT_FIDELITY.partialDodgeReprobe` ON: with the key OFF the
 * ladder refuses at the crusher's trigger lane every time; with it ON every phase solves, hitless, the crusher never
 * touched, and with the defaults' own answer. The fast rows (`fidelityCrusherJam.test.js`) hold phase 0.
 * The ladder's refusal is asked with `CRUSHER_PASS` OFF: ON (the default) the solver runs past this very crusher, which
 * every 20th phase asserts.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { withContactFidelity } from './contactFidelity.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { withCrusherPass } from './solverBot.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const LEG = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'crusherjam-witness', 'l107-leg-request.json.gz')))
    .toString('utf8'));
const PAGE_FIRST_BUDGET = 640;
const PHASES = 180;

function solveAt(d, switches) {
    const req = JSON.parse(JSON.stringify(LEG.request));
    req.budgetWork = PAGE_FIRST_BUDGET;
    req.staging.seam.time += d;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    const a = withContactFidelity(switches, () => solveAnytime({ ...tape, source, levelSource }, { passes }));
    if (!a.ok) return { a };
    const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
        scratchPersistence: tape.scratchPersistence === true });
    const h0 = run.playerHits.length;
    const d0 = run.playerDeaths.length;
    for (const [k, held] of a.plan.solution.entries()) {
        const s = a.plan.equipsAt?.get(k);
        if (s !== undefined) run.equipNow(s);
        run.advance(held);
    }
    return { a, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0,
        contacts: run.crusherContacts.length, left: run.level !== LEG.request.staging.boot.level };
}

describe('CRUSHERJAM — the L107 leg over every arrival phase, re-probe ON', () => {
    it('the key OFF refuses at the crusher at every phase; the key ON solves each hitless, with the defaults\' answer', () => {
        const refusedOff = [];
        const bad = [];
        const passed = [];
        for (let d = 0; d < PHASES; d++) {
            const alone = () => solveAt(d, { partialDodgeReprobe: true, crusherJamAware: false });
            const off = withCrusherPass(false, alone);
            if (!off.a.ok && /crusher:crusher@32,0 \(trigger lane S/.test(String(off.a.message))) refusedOff.push(d);
            if (d % 20 === 0) {
                const { a, hits, deaths, left } = alone();
                passed.push([d, a.ok, hits, deaths, left]);
            }
            const on = solveAt(d, { partialDodgeReprobe: true, crusherJamAware: true });
            const base = solveAt(d, { partialDodgeReprobe: false, crusherJamAware: false });
            const same = on.a.ok && base.a.ok
                && JSON.stringify(on.a.plan.solution.map((k) => [...k]))
                    === JSON.stringify(base.a.plan.solution.map((k) => [...k]));
            if (!(on.a.ok && on.hits === 0 && on.deaths === 0 && on.contacts === 0 && on.left && same)) {
                bad.push({ d, ok: on.a.ok, hits: on.hits, deaths: on.deaths, contacts: on.contacts, same });
            }
        }
        expect(refusedOff).toHaveLength(PHASES);
        expect(bad).toEqual([]);
        expect(passed).toEqual(passed.map(([d]) => [d, true, 0, 0, true]));
        expect(passed).toHaveLength(PHASES / 20);
    }, 1_800_000);
});

/**
 * ⛓ SEEDLING FIDELITY WANDCHASERKILL (wave 75), the slow half: EVERY committed tape (`fixtures/tapes/*.json` and
 * `fixtures/**\/*.tape.json`) plays byte-identically with `wandShotChaserKill` ON —
 *   · alone (it requires `wandShotChaserHit` and `wandShotKill`: alone it reaches nothing);
 *   · beside the arms it needs (`wandShotChaserHit`, `wandShotKill`) and `wandKillBlastBodies`;
 *   · beside every OFF-by-default (queued) fidelity key.
 * A mover here is a committed tape whose wand shot kills a non-Bulb chaser: explain it or STOP on it.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { runTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures');
const VANILLA = atlasLevelSource();
const KEY = 'wandShotChaserKill';
const ARM = { wandShotChaserHit: true, wandShotKill: true, wandKillBlastBodies: true };
const QUEUED = Object.fromEntries(CONTACT_FIDELITY_KEYS.filter((k) => !CONTACT_FIDELITY_DEFAULTS[k]).map((k) => [k, true]));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const FILES = [...readdirSync(join(FIX, 'tapes')).filter((f) => f.endsWith('.json')).map((f) => join(FIX, 'tapes', f)),
    ...walk(FIX).filter((p) => p.endsWith('.tape.json'))].sort();
const play = (tape, over) => withContactFidelity(over, () => {
    try { return JSON.stringify(runTape(tape, { levelSource: VANILLA })); } catch (e) { return `THROW ${e?.name}: ${e?.message}`; }
});

describe('WANDCHASERKILL — every committed tape, ON vs OFF', () => {
    for (const [arm, base] of [['alone', {}], ['beside the wand chaser hit, the wand kill and the blast bodies', ARM],
        ['beside every queued fidelity key', QUEUED]]) {
        it(`no tape moves (${arm})`, () => {
            const movers = [];
            let n = 0;
            for (const p of FILES) {
                let tape;
                try { tape = JSON.parse(readFileSync(p, 'utf8')); } catch { continue; }
                if (!tape?.inputs || !tape?.boot) continue;
                n += 1;
                if (play(tape, { ...base, [KEY]: false }) !== play(tape, { ...base, [KEY]: true })) movers.push(relative(FIX, p));
            }
            expect(n).toBeGreaterThan(300);
            expect(movers).toEqual([]);
        }, 1800000);
    }
});

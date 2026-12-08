/**
 * ⛓ SEEDLING FIDELITY WANDCHASERHIT (wave 74), the slow half: EVERY committed tape (`fixtures/tapes/*.json` and
 * `fixtures/**\/*.tape.json`) plays byte-identically with `wandShotChaserHit` ON — alone, and beside the base's last
 * four OFF keys. A mover here is a shot that met a bridged chaser: OFF that shot throws, so no committed tape can carry
 * one unless it records the throw (explain it or STOP on it).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { runTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures');
const VANILLA = atlasLevelSource();
const KEY = 'wandShotChaserHit';
const LAST_FOUR = { wandShotTrapBodies: true, freezeFramesStepResponders: true, pulserDeadFrameUpdate: true,
    blockPressesFallRockButtonSameFrame: true };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const FILES = [...readdirSync(join(FIX, 'tapes')).filter((f) => f.endsWith('.json')).map((f) => join(FIX, 'tapes', f)),
    ...walk(FIX).filter((p) => p.endsWith('.tape.json'))].sort();
const play = (tape, over) => withContactFidelity(over, () => {
    try { return JSON.stringify(runTape(tape, { levelSource: VANILLA })); } catch (e) { return `THROW ${e?.name}: ${e?.message}`; }
});

describe('WANDCHASERHIT — every committed tape, ON vs OFF', () => {
    for (const [arm, base] of [['alone', {}], ['beside the last four', LAST_FOUR]]) {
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
        }, 900000);
    }
});

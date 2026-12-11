/**
 * ⛓ SEEDLING FIDELITY WANDCHASERHIT (wave 74), the slow half: EVERY committed tape (`fixtures/tapes/*.json` and
 * `fixtures/**\/*.tape.json`) plays byte-identically with `wandShotChaserHit` ON — alone, and beside the base's last
 * four OFF keys. A mover here is a shot that met a bridged chaser: OFF that shot throws, so no committed tape can carry
 * one unless it is recorded under the key (`RECORDED_UNDER_KEY`; explain any other mover or STOP on it).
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
// ⛓ Tapes RECORDED UNDER THE KEY (hammer-stack-off7, ⚖ fidelity-33 2026-12-08 option (a)): the hammer slices
//   seedling-hammer-wand-chaser (`wandwindow-witness/`) and seedling-hammer-wand-equip (`wandequip-witness/`) recorded
//   these with `wandShotChaserHit` ON: their point is a WandShot landing on the L74 Bulb. ON they play; OFF the shot
//   throws by name. They are PINNED as the exact mover set (a new mover reds, and so does one that stops moving).
const RECORDED_UNDER_KEY = [
    'wandequip-witness/l74-wand-noshield-x66-equip.tape.json',
    'wandequip-witness/l74-wand-noshield-x72-equip.tape.json',
    'wandwindow-witness/l74-wand-noshield-x72.tape.json',
    'wandwindow-witness/l74-wandonly-x66.tape.json',
];
const OFF_THROW = /^THROW Error: levelRun: a wand shot \(wand@74#30\) reached the enemy "bulb@48,112" at tick 38 in level 74, and it is not a BossTotem\./;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const FILES = [...readdirSync(join(FIX, 'tapes')).filter((f) => f.endsWith('.json')).map((f) => join(FIX, 'tapes', f)),
    ...walk(FIX).filter((p) => p.endsWith('.tape.json'))].sort();
const play = (tape, over) => withContactFidelity(over, () => {
    try { return JSON.stringify(runTape(tape, { levelSource: VANILLA })); } catch (e) { return `THROW ${e?.name}: ${e?.message}`; }
});

describe('WANDCHASERHIT — every committed tape, ON vs OFF', () => {
    for (const [arm, base] of [['alone', {}], ['beside the last four', LAST_FOUR]]) {
        it(`no tape moves but the ones recorded under the key (${arm})`, () => {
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
            expect(movers).toEqual(RECORDED_UNDER_KEY);
        }, 900000);

        it(`the tapes recorded under the key play ON and throw the named wand-shot refusal OFF (${arm})`, () => {
            for (const rel of RECORDED_UNDER_KEY) {
                const tape = JSON.parse(readFileSync(join(FIX, rel), 'utf8'));
                expect(play(tape, { ...base, [KEY]: true }), rel).not.toMatch(/^THROW /);
                expect(play(tape, { ...base, [KEY]: false }), rel).toMatch(OFF_THROW);
            }
        }, 900000);
    }
});

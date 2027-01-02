/**
 * ⛓ SEEDLING FIDELITY PULSERSEAL — a Pulser runs through a SEAL PIECE's 331 dead frames in the game, and
 * `pulserDeadFrameUpdate` ON is that game at every tick (⚖ the maintainer 2026-12-22: "Record it").
 *
 * The recording is `fixtures/pulserseal-witness/pulserseal-p4g.json` (`scripts/procgen/probe-seedling-pulserseal.mjs`;
 * a fresh page per run, two identical runs per shape), on the same level set the model replays here. The room and its
 * control are `fidelityPulserSeal.js`. The key ships OFF; both arms are pinned by name.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { df2ShapeTape } from './fidelityDeadFrame2.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { PULSER_SEAL_SHAPES, comparePulserSeal, knockTicks, pulserSealShape, replayPulserSeal } from './fidelityPulserSeal.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const REC = JSON.parse(readFileSync(join(HERE, 'fixtures/pulserseal-witness/pulserseal-p4g.json'), 'utf8'));
const GAME = new Map(REC.shapes.map((s) => [s.shape, s]));
const SETS = l25Sets(ROOT);
const expectedId = recordedL25Ids(ROOT);
const model = (name, on) => withContactFidelity({ pulserDeadFrameUpdate: on },
    () => replayPulserSeal(ROOT, pulserSealShape(name), SETS.vanillaSource));
const against = (name, on) => comparePulserSeal(GAME.get(name).whole.stream, model(name, on).rows);

describe('PULSERSEAL — a Pulser through a seal piece\'s dead frames, the game against both arms', () => {
    it('the recording is these shapes\' tapes on this level set, whole, and its runs agree', () => {
        for (const s of PULSER_SEAL_SHAPES) {
            const g = GAME.get(s.name);
            expect([s.name, JSON.stringify(g.tape)]).toEqual([s.name, JSON.stringify(df2ShapeTape(ROOT, s))]);
            expect(g.set.startsWith(expectedId('vanilla', g.set.slice(0, SETS.vanilla.set_id.length), g.whole.stream))).toBe(true);
            expect([g.runs, g.runsAgree, g.whole.stream.length > g.tape.tick_count]).toEqual([2, true, true]);
        }
    });
    it('the seal room, ON: the game at every tick', () => {
        const m = model('p-seal', true);
        const c = comparePulserSeal(GAME.get('p-seal').whole.stream, m.rows);
        expect([m.error, c.compared, c.bad]).toEqual([null, GAME.get('p-seal').tape.tick_count + 1, []]);
        expect(knockTicks(m.rows)).toEqual(knockTicks(GAME.get('p-seal').whole.stream));
        // the frames the Pulser was run through are the ones the game's counter spent on the seal piece
        const spent = GAME.get('p-seal').whole.status;
        const seal = m.sealCollections[0];
        const at = spent.findIndex(([t]) => t === seal.t);
        expect(m.deadPulserFrames.map((q) => q.frames)).toEqual([spent[at][1] - spent[at - 1][1]]);
    });
    it('the seal room, OFF: wrong from the game\'s first pulse hit on (the Pulser stood still through the span)', () => {
        const hits = knockTicks(GAME.get('p-seal').whole.stream);
        const off = against('p-seal', false);
        expect(off.bad[0]).toBe(hits[0]);
        expect(off.worstPx).toBeGreaterThan(10);
        // OFF's hits are the control's: with no span stepped, the seal piece might as well not be there
        expect(knockTicks(model('p-seal', false).rows)).toEqual(knockTicks(GAME.get('p-seal-ctl').whole.stream));
    });
    it('the control, no seal piece: both arms are the game at every tick, and its hits fall elsewhere', () => {
        for (const on of [false, true]) expect([on, against('p-seal-ctl', on).bad]).toEqual([on, []]);
        expect(knockTicks(GAME.get('p-seal-ctl').whole.stream)).not.toEqual(knockTicks(GAME.get('p-seal').whole.stream));
    });
});

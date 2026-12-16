import { describe, expect, it } from 'vitest';
import { TUTORIALS } from '../tutorials/content/index.js';
import { DEFAULT_DONE_TIMEOUT_MS, panelSteps } from '../tutorials/tutorialShape.js';
import { RECORDED_STEP_WAIT_MS, SHORT_RECORDED_WAITS, recordedStepWaitMs, staleRecordedWaits } from './tutorialRecordedWaits.js';

const tutorials = TUTORIALS.map((e) => e.tutorial);

describe('tutorialRecordedWaits (test audit a3)', () => {
    it('every entry names its tutorial\'s CURRENT firstFailingStep (move the record → move or drop the entry)', () => {
        expect(staleRecordedWaits(tutorials)).toEqual([]);
    });

    it('lists exactly the four walks the maintainer approved (2026-12-03, Q2)', () => {
        expect(Object.keys(SHORT_RECORDED_WAITS).sort()).toEqual(
            ['apcalc-demo', 'dev-region-marking-tool', 'start-saving-your-setup', 'start-workbench']);
    });

    it('cuts the recorded step only, and never lengthens a wait', () => {
        for (const [id, stepId] of Object.entries(SHORT_RECORDED_WAITS)) {
            const t = tutorials.find((x) => x.id === id);
            for (const { step } of panelSteps(t)) {
                const full = step.doneTimeoutMs ?? DEFAULT_DONE_TIMEOUT_MS;
                const got = recordedStepWaitMs(t, step, full);
                expect(got).toBe(step.id === stepId ? Math.min(RECORDED_STEP_WAIT_MS, full) : full);
            }
        }
    });

    it('a moved record gives the step its full wait back, and reads stale', () => {
        const t = tutorials.find((x) => x.id === 'apcalc-demo');
        const moved = { ...t, firstFailingStep: null };
        const step = panelSteps(t).find(({ step: s }) => s.id === 'reach-target').step;
        expect(recordedStepWaitMs(moved, step, 60000)).toBe(60000);
        expect(staleRecordedWaits([moved, ...tutorials.filter((x) => x.id !== 'apcalc-demo')]))
            .toEqual([{ id: 'apcalc-demo', step: 'reach-target', why: 'the record is in-progress / null' }]);
    });

    it('leaves a tutorial with no entry alone (the whole-game walk was not approved)', () => {
        for (const t of tutorials.filter((x) => !(x.id in SHORT_RECORDED_WAITS))) {
            for (const { step } of panelSteps(t)) {
                const full = step.doneTimeoutMs ?? DEFAULT_DONE_TIMEOUT_MS;
                expect(recordedStepWaitMs(t, step, full)).toBe(full);
            }
        }
    });
});

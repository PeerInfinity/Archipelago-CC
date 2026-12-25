/**
 * ▶ Play and the steps that are the person's to do (⚖ the maintainer 2026-12-24): Play stops at each of them, every
 * time, and says so; on a by-hand last step it says nothing. The panel is not drawn here: a bare TutorialUI with a stub
 * `render`. The in-app row tutorial-by-hand-step reads the drawn panel.
 */
import { describe, expect, it } from 'vitest';
import { TEXT, TutorialUI } from './tutorialUI.js';

const step = (id, over = {}) => ({ step: { id, text: id, ...over } });
const byHand = (id, over) => step(id, { byHand: true, standIn: async () => {}, ...over });

/** A panel on `steps[index]`, with no page: what it draws and performs is recorded. */
function panel(steps, index) {
    const ui = Object.create(TutorialUI.prototype);
    const performed = [];
    Object.assign(ui, {
        tutorial: { id: 't' }, steps, index, doneSteps: new Set(), playing: false, busy: false, status: '', settings: {},
        render() {},
        doIt() { performed.push(this.current().step.id); },
    });
    return { ui, performed };
}

describe('Play at a by-hand step', () => {
    it('stops there each time and asks the person to do it', () => {
        const { ui, performed } = panel([byHand('look'), step('after')], 0);
        for (const time of ['first', 'second']) {
            ui.togglePlay();
            expect([ui.playing, ui.status, ui.index], time).toEqual([false, TEXT.byHandStopped, 0]);
        }
        expect(performed).toEqual([]);
    });

    it('stops there also when the step is done already', () => {
        const { ui } = panel([byHand('look', { done: () => true }), step('after')], 0);
        ui.doneSteps.add('look');
        ui.togglePlay();
        expect([ui.playing, ui.status, ui.index]).toEqual([false, TEXT.byHandStopped, 0]);
    });

    it('stops at a by-hand last step without asking for Next', () => {
        const { ui } = panel([step('before'), byHand('look')], 1);
        ui.togglePlay();
        expect([ui.playing, ui.status]).toEqual([false, '']);
    });

    it('performs any other step (the control)', () => {
        const { ui, performed } = panel([step('a'), step('b')], 0);
        ui.togglePlay();
        expect([ui.playing, performed]).toEqual([true, ['a']]);
    });
});

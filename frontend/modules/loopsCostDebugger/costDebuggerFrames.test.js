/** The Cost Debugger draws planned steps once a frame at most, and not at all while hidden (⚖ the maintainer 2026-12-25). */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./index.js', () => ({
    getCostPlanner: () => null, getModuleEventBus: () => null, getSphereLog: () => null,
    consumePendingWorkingCopy: () => null, LOOPS_COST_DEBUGGER_LOAD_RULES: 'loopsCostDebugger:loadRules',
}));
const { CostDebuggerUI } = await import('./costDebuggerUI.js');

let frames;
const frame = () => { const now = frames; frames = new Map(); for (const f of now.values()) f(); };
beforeEach(() => {
    let id = 0;
    frames = new Map();
    vi.stubGlobal('requestAnimationFrame', (f) => { id += 1; frames.set(id, f); return id; });
    vi.stubGlobal('cancelAnimationFrame', (n) => frames.delete(n));
});
afterEach(() => vi.unstubAllGlobals());

/** The real constructor, on a stubbed DOM half; `drawn` records the step each draw showed. */
function panel(visible) {
    const on = {};
    const ui = { visible, drawn: [], on };
    class Panel extends CostDebuggerUI {
        _createRootElement() { return { getClientRects: () => (ui.visible ? [{}] : []) }; }
        _subscribeToEvents() {}
        _scrollToStep(i) { ui.drawn.push(i); }
    }
    for (const m of ['_refreshStepList', '_updateSummary', '_updateStatus', '_updateButtons', '_refreshDetailView']) Panel.prototype[m] = () => {};
    ui.panel = new Panel({ on: (event, f) => { on[event] = f; }, element: { appendChild() {} } }, {});
    return ui;
}
const plan = (ui, from, to) => { for (let i = from; i <= to; i += 1) ui.panel._handleStepPlannedEvent({ stepIndex: i }); };

describe('planned steps', () => {
    it('many in one frame are one draw, of the last; the selected step is right before it', () => {
        const ui = panel(true);
        plan(ui, 0, 19);
        expect([ui.drawn, ui.panel.selectedStepIndex]).toEqual([[], 19]);
        frame();
        expect(ui.drawn).toEqual([19]);
        plan(ui, 20, 39);
        frame();
        frame();
        expect(ui.drawn).toEqual([19, 39]);
    });
    it('hidden: no draw; one on the show, and none on the next show', () => {
        const ui = panel(false);
        for (let i = 0; i < 5; i += 1) { plan(ui, i, i); frame(); }
        expect([ui.drawn, ui.panel.selectedStepIndex]).toEqual([[], 4]);
        ui.visible = true;
        ui.on.show();
        frame();
        ui.on.show();
        frame();
        expect(ui.drawn).toEqual([4]);
    });
    it('a closed panel draws nothing', () => {
        const ui = panel(true);
        plan(ui, 0, 0);
        ui.on.destroy();
        frame();
        expect(ui.drawn).toEqual([]);
    });
});

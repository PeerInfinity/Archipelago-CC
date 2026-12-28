/**
 * An Instant walk of the maze panel draws once, at its end (⚖ the maintainer 2026-12-28, 732b8dde), and the NES view shows nothing else
 * than before: the same walk, room by room and inside one, with the panel's `drawOnce` and without it, ends with the same screen, the
 * same page and the same news, and builds the page as often. The JS view's rows: `mazeRoom/mazeStepsPaid.test.js`.
 *
 * And a walk on Instant that waits for a console which then can't be built goes on in the JS view: one drawing, of the JS map.
 */
import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { MazeRoomUI } from '../mazeRoom/mazeRoomUI.js';
import { closeRigs, cross, makeRig, onExit, plain } from './loopModeRig.testkit.js';
import { NesMazeView } from './nesMazeView.js';
import { NesRomRefusal } from './nesMazeRom.js';

afterEach(() => { delete globalThis.document; closeRigs(); });

/** An element as far as the panel's page in the NES view needs one. */
function element(tag) {
    const el = { tag, className: '', textContent: '', style: {}, dataset: {}, children: [], parentNode: null,
        appendChild(c) { this.children.push(c); c.parentNode = this; return c; }, addEventListener() {}, focus() {}, querySelector: () => null,
        classList: { add() {}, remove() {}, toggle() {} } };
    Object.defineProperty(el, 'innerHTML', { set() { for (const c of this.children) c.parentNode = null; this.children = []; this.built = (this.built ?? 0) + 1; } });
    return el;
}
const page = (el) => [el.tag, el.className, el.textContent, (el.children ?? []).map(page)];

const WALKS = {
    'out by an exit': [plain, [{ kind: 'exit', name: 'A -> B' }]],
    'a check, then out': [plain, [{ kind: 'location', name: 'Spot in A' }, { kind: 'exit', name: 'A -> B' }]],
    'an exit with a check on it': [onExit, [{ kind: 'exit', name: 'A -> B' }]],
    'over a line inside a level': [cross, [{ kind: 'location', name: 'Spot in B' }]],
    'no way there': [plain, [{ kind: 'tile', x: 0, y: 0 }]],
};
it.each(Object.entries(WALKS))('NES view, %s: the player sees the same with one drawing as with one for each step', async (_what, [rules, targets]) => {
    const out = [];
    for (const once of [true, false]) {
        const r = await makeRig(rules, { view: 'nes' });
        await r.enter('A');
        if (!once) r.p._visualizer._drawOnce = (run) => run();
        globalThis.document = { createElement: element, activeElement: null };
        r.p.rootElement = element('root');
        r.p.render = MazeRoomUI.prototype.render;
        r.p.render();
        const draw = vi.spyOn(r.p, '_renderNow'), c = r.p.getPlaybackController(), after = [];
        let most = 0;
        for (const t of targets) {
            c.walkTo(t);
            const n = draw.mock.calls.length;
            c.instant();
            most = Math.max(most, draw.mock.calls.length - n);
            const { session, fb } = r.views.at(-1);
            expect(new Set(fb).size).toBeGreaterThan(1);
            after.push([r.where(), session.frames, createHash('sha256').update(JSON.stringify([...fb])).digest('hex'), JSON.stringify(page(r.p.rootElement)), r.p.rootElement.built, r.views.length]);
        }
        await r.run(1000);
        out.push({ after, outcome: r.outcome(), page: JSON.stringify(page(r.p.rootElement)), built: r.p.rootElement.built, frames: r.session().frames, most });
        r.p.render = () => {}; // closing it closes the view, and there is no canvas here
        delete globalThis.document;
        r.close();
    }
    const [one, each] = out.map(({ most, ...o }) => o);
    expect(one).toEqual(each);
    expect(one.outcome.errors).toEqual([]);
    expect(out[0].most).toBeLessThanOrEqual(1);
    if (targets[0].kind !== 'tile') expect(out[1].most).toBeGreaterThan(1);
});

it('a walk on Instant waits for a console that then can\'t be built: it goes on in the JS view, and the end is drawn', async () => {
    const r = await makeRig(plain, { view: 'nes' });
    let fail = null;
    vi.spyOn(NesMazeView.prototype, '_buildLoaded').mockImplementation(() => new Promise((_done, no) => { fail = () => no(new NesRomRefusal('test', 'no room for it')); }));
    await r.enter('A');
    expect([!!r.p._nesView, !!r.p._viewSync, r.session()]).toEqual([true, true, null]);
    const drawn = [], v = r.p._visualizer, c = r.p.getPlaybackController(), { instant } = v, during = [];
    r.p.render = MazeRoomUI.prototype.render;
    r.p._renderNow = () => drawn.push([!!r.p._nesView, `${r.p.currentRegionId} ${r.p.state.player_pos.x},${r.p.state.player_pos.y}`]);
    v.instant = function (...a) { const n = drawn.length; instant.apply(this, a); during.push(drawn.length - n); };
    c.walkTo({ kind: 'tile', x: 7, y: 3 });
    c.instant();
    expect(r.p.state.player_pos).toEqual({ x: 1, y: 2 });
    during.length = drawn.length = 0;
    fail();
    await r.run(1000);
    expect([!!r.p._nesView, during, drawn.at(-1)]).toEqual([false, [1], [false, 'A 7,3']]);
    expect(r.errors).toEqual([]);
});

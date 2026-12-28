/**
 * The game page (game/main.js) keeps a bot's walk that comes while its patterns still load: the region has no run yet, and
 * the host sends the walk once. The page runs here on a fake engine and a bare DOM; the patterns load when a test says so.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({ load: null, steps: 0, frame: null, on: {} }));
vi.mock('../bulletml-dodge/src/game/patterns-web.js', () => ({ loadNoiz2saPatternsWeb: () => new Promise((done) => { held.load = () => done({ zako: [], middle: [], boss: [] }); }) }));
vi.mock('../bulletml-dodge/src/game/noiz2sa-game.js', () => ({
    newGame: (_p, stage, opts) => ({ stage, scene: opts.startScene, score: 0, status: 1, ship: { x: 0, y: 0 }, events: [] }),
    stepGame: () => { held.steps += 1; return []; }, input: () => 0,
}));
vi.mock('../bulletml-dodge/web/draw.js', () => ({ draw: () => {}, FIELD_X: 160, invalidatePanels: () => {} }));
vi.mock('../bulletml-dodge/src/bulletml.js', () => ({ packBulletML: (b) => b }));
vi.mock('../bulletml-dodge/src/game/human.js', () => ({ botOptions: () => ({}) }));
vi.mock('../bulletml-dodge/src/game/segment-run.js', () => ({ attemptBotSeed: (seed) => seed }));

const REGION = { move: { start: { stage: 0, scene: 0 }, end: { stage: 0, scene: 0 } }, seed: 1, locations: [], exits: [{ exitName: 'east' }, { exitName: 'west' }] };
const config = (regionId = 'A', checkedLocations = []) => ({ regionId, params: REGION, checkedLocations });
const east = { kind: 'portal', id: 'east' }, west = { kind: 'portal', id: 'west' };
const opts = (over) => ({ speed: 4, botSeed: 7, retryCap: 0, ...over });

let posted, page;
const starts = () => posted.filter((m) => m.type === 'start');
const debug = () => globalThis.window.__noiz2saDebug();
const patternsArrive = async () => { held.load(); await vi.waitFor(() => expect(debug().patternsLoaded).toBe(true)); await Promise.resolve(); };

beforeEach(async () => {
    posted = [];
    const anything = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k in t ? t[k] : anything()), set: (t, k, v) => { t[k] = v; return true; }, apply: () => anything() });
    const win = { addEventListener: () => {}, parent: {} };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { getElementById: anything, createElement: anything, addEventListener: () => {}, hasFocus: () => true });
    vi.stubGlobal('location', { search: '' });
    vi.stubGlobal('addEventListener', (name, fn) => { held.on[name] = fn; });
    vi.stubGlobal('requestAnimationFrame', (f) => { held.frame = f; return 0; });
    vi.stubGlobal('Worker', class { constructor() { held.worker = this; } postMessage(m) { posted.push(m); } });
    vi.resetModules();
    await import('./game/main.js');
    page = win.__swfBridge;
});
afterEach(() => vi.unstubAllGlobals());

it('a walk that comes before the patterns starts with its region, once, on the settings it came with', async () => {
    page.configure(config());
    page.botWalkTo(east, opts());
    expect(starts()).toHaveLength(0);
    await patternsArrive();
    expect(starts()).toHaveLength(1);
    expect(starts()[0].botSeed).toBe(7);
    expect(debug()).toMatchObject({ regionId: 'A', state: 'playing', speed: 4, runExit: 'east', bot: { goal: east }, pendingWalk: null });
});

it('two walks before the patterns: the last one starts, and only it', async () => {
    page.configure(config());
    page.botWalkTo(east, opts());
    page.botWalkTo(west, opts());
    await patternsArrive();
    expect(starts()).toHaveLength(1);
    expect(debug().bot.goal).toEqual(west);
});

it('the same walk again once the bot plays does not start it again', async () => {
    page.configure(config());
    page.botWalkTo(east, opts());
    await patternsArrive();
    page.botWalkTo(east, opts({ speed: 2 }));
    expect(starts()).toHaveLength(1);
    expect(debug().speed).toBe(2);
});

it('the same region configured again keeps the walk', async () => {
    page.configure(config('A', ['old']));
    page.botWalkTo(east, opts());
    page.configure(config('A'));
    await patternsArrive();
    expect(starts()).toHaveLength(1);
});

for (const [what, act] of [
    ['Stop', () => page.botStop()],
    ['a reset', () => page.reset()],
    ['another region', () => page.configure(config('B'))],
]) it(`${what} before the patterns forgets the walk`, async () => {
    page.configure(config());
    page.botWalkTo(east, opts());
    act();
    await patternsArrive();
    expect(debug().regionId).toBe(what === 'another region' ? 'B' : 'A');
    expect(debug().bot).toBe(null);
    expect(starts()).toHaveLength(0);
});

it('a walk with no region to play it in is not kept', async () => {
    expect(page.botWalkTo(east, opts())).toBe(false);
    page.configure(config());
    await patternsArrive();
    expect(starts()).toHaveLength(0);
});

const press = (code) => { held.on.keydown({ code, preventDefault() {} }); held.on.keyup({ code }); };
it('covered, it takes no step, whatever comes; then it goes on with no time to catch up; the player\'s own pause is kept', async () => {
    let now = 0;
    /** The game's steps in `ms`. */
    const frames = (ms) => { held.steps = 0; for (const end = now + ms; now < end;) { now += 16; held.frame(now); } return held.steps; };
    await patternsArrive();
    page.configure(config());
    press('Digit1'); press('KeyZ'); // by hand: a way out, and it begins
    const second = frames(1000);
    expect(second).toBeGreaterThan(30);
    page.setStandStill(true);
    expect([frames(5000), debug().state]).toEqual([0, 'playing']);
    page.setStandStill(false);
    expect(frames(32)).toBeLessThan(3);
    expect(Math.abs(frames(1000) - second)).toBeLessThan(4);
    page.setStandStill(true);
    press('KeyP'); press('KeyP');
    expect(frames(1000)).toBe(0);
    page.setStandStill(false);
    press('KeyP');
    page.setStandStill(true);
    page.setStandStill(false);
    expect([frames(1000), debug().state]).toEqual([0, 'paused']);
});

it('covered while the bot waits for its next input: the input comes, and is played once the cover goes', async () => {
    let now = 0;
    const frames = (ms) => { held.steps = 0; for (const end = now + ms; now < end;) { now += 16; held.frame(now); } return held.steps; };
    await patternsArrive();
    page.configure(config());
    page.botWalkTo(east, opts({ speed: 1 }));
    expect(frames(500)).toBe(0); // no input yet
    now += 40; held.frame(now); // a slow frame: a step is owed
    page.setStandStill(true);
    held.worker.onmessage({ data: { type: 'inputs', id: starts()[0].id, from: 0, inputs: [0, 0, 0] } });
    expect(frames(500)).toBe(0);
    page.setStandStill(false);
    expect(frames(500)).toBe(3);
});

it('the bot\'s Stop comes after the player has left: the region is ready, and nothing starts when the cover goes', async () => {
    let now = 0;
    await patternsArrive();
    page.configure(config());
    page.botWalkTo(east, opts({ speed: 1 }));
    held.worker.onmessage({ data: { type: 'inputs', id: starts()[0].id, from: 0, inputs: Array(90).fill(0) } });
    page.setStandStill(true);
    page.botStop();
    page.setStandStill(false);
    held.steps = 0;
    while (now < 1000) { now += 16; held.frame(now); }
    expect([held.steps, debug().state, debug().bot]).toEqual([0, 'ready', null]);
});

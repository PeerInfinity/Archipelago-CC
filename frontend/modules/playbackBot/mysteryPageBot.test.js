/**
 * The Playback Bot and the mystery page (MYSTERY-BOT-PAGE-2): a world whose case is its slot's (its questions in a
 * plain region) is played by the PAGE. Whole runs with the real bot and the real mystery controller over a fake page
 * that keeps to the page's own contract (mystery-clue-game docs/case-format.md): one reader at a time, a request while
 * it works is refused when it names a question and passed over when it does not, a stopped reader ends a little later,
 * the solved question goes out before the request's `done`, and a `waiting` stays until a paper comes.
 * What the page was asked and what the host was sent are counted on the bus, not read back from the bot.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMysteryPlaybackController, MYSTERY_WALK_FAILURES, MYSTERY_WALK_REFUSALS } from '../mysteryArchipelago/mysteryPlaybackController.js';

class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.classList = { add() {}, remove() {}, contains: () => false, toggle() {} }; this.style = {}; this.textContent = ''; this.disabled = false; this.value = ''; }
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
    insertBefore(c) { return this.appendChild(c); }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
    addEventListener() {}
    removeEventListener() {}
    setAttribute() {}
    querySelector() { return null; }
    queryAll(pred, out = []) { for (const c of this.children) { if (pred(c)) out.push(c); c.queryAll?.(pred, out); } return out; }
}
beforeEach(() => { globalThis.document = { createElement: (t) => new El(t) }; });
afterEach(() => { delete globalThis.document; });

const { PlaybackBotUI } = await import('./playbackBotUI.js');

const CASE = 'The case';
const ASK = 'mystery:autoSolve';
const STATUS = 'mystery:autoSolveStatus';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Questions 1–3 lead to the goal (the run); Question 4 is the one the goal does not need. `region: 'mystery'` makes the
 * same case a `mystery` region, walked by the controller's `walkTo`. `paper` false: Question 4 lacks one.
 */
function makeWorld({ region = null, paper = true, solveMs = 10, closeMs = 5, stopMs = 25, waitingMs = 40, loaded = true, loopMode = false } = {}) {
    const numbers = [1, 2, 3, 4];
    const block = { story: 's', questionOfLocation: Object.fromEntries(numbers.map((n) => [`Question ${n}`, `q.${n}`])) };
    const w = { checked: [], sent: [], asked: [], direct: [], paper, storyRead: false, page: null, statuses: [] };
    const handlers = new Map();
    const bus = {
        subscribe: (name, fn) => handlers.set(name, [...(handlers.get(name) ?? []), fn]),
        publish: (name, data) => {
            if (name === ASK && !data.stop) w.asked.push(data);
            if (name === ASK) queueMicrotask(() => pageAsked(data));
            for (const fn of handlers.get(name) ?? []) fn(data);
        },
    };
    const say = (question, state, extra = {}) => bus.publish(STATUS, { story: 's', ...(question ? { question } : {}), state, ...extra });
    const check = (name) => {
        if (w.checked.includes(name)) return;   // the bridge passes over a question that is checked already
        w.sent.push(name);
        w.checked.push(name);
        bot.onLocationCheck({ locationName: name });
    };
    const solveOnPage = (q) => { w.solved.add(q); check(`Question ${q.slice(2)}`); };
    w.solved = new Set();
    async function pageAsked({ question, stop }) {
        if (w.gone) return;
        if (stop) {
            const reader = w.page;
            if (!reader || reader.stopped) return;
            reader.stopped = true;
            await sleep(stopMs);
            w.page = null;
            say(reader.question, 'stopped');
            return;
        }
        if (w.page) {
            if (question) say(question, 'failed', { failed: { move: null, why: 'the careful reader is at work on another request' } });
            return;
        }
        const reader = w.page = { question, stopped: false };
        say(question, 'running');
        for (const q of question ? [question] : numbers.map((n) => `q.${n}`)) {
            await sleep(solveMs);
            if (reader.stopped) return;
            if (w.solved.has(q)) continue;
            if (q === 'q.4' && !w.paper) {
                say(question, 'waiting', { waiting: [{ question: 'q.4', ways: [{ papers: ['ledger'], requires: [] }] }] });
                while (!w.paper && !reader.stopped) await sleep(2);
                if (reader.stopped) return;
                say(question, 'running');
            }
            solveOnPage(q);
        }
        await sleep(closeMs);
        if (reader.stopped) return;
        if (!question) w.storyRead = true;
        w.page = null;
        say(question, 'done');
    }
    const caseRegion = { regionId: CASE, payload: { story: 's', ap_locations: Object.fromEntries(numbers.map((n) => [`q.${n}`, `Question ${n}`])), exits: new Map() } };
    const controller = createMysteryPlaybackController({
        dispatcher: { publish() {} }, eventBus: bus, getCaseRegions: () => (region ? [caseRegion] : []), getActiveRegionId: () => CASE,
        pageHasStarted: () => true, openPanel() {}, substrateId: 'mystery', sourceModule: 'mysteryArchipelago',
        timings: { answerMs: 60, pageMs: 60, waitingMs, closingMs: 200 },
    });
    handlers.set('playback:walkFailed', [(d) => bot.onWalkFailed(d)]);
    const request = (fn) => (r) => (loaded ? controller[fn](r) || controller.lastRefusal : MYSTERY_WALK_REFUSALS.NO_MODULE);
    const bot = new PlaybackBotUI({
        getSphereData: () => [1, 2, 3].map((n) => ({ sphereIndex: 0, fractionalIndex: n, locations: [`Question ${n}`] })),
        getStaticData: () => ({ regions: new Map([[CASE, { locations: numbers.map((n) => ({ name: `Question ${n}`, id: n })), exits: [] }]]) }),
        getRulesJson: () => (region ? { preset_sidecars: { 1: { [CASE]: { substrate: 'mystery' } } } } : {}),
        getActiveController: () => (region ? controller : null),
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => ({ checkedLocations: w.checked.slice() }) },
        publish: (event, payload) => { w.direct.push(payload.locationName); check(payload.locationName); },
        getCurrentRegion: () => CASE,
        isLoopModeActive: () => loopMode,
        mysteryPage: region ? null : {
            caseOf: () => block, solveQuestion: request('solveQuestion'), finishCase: request('finishCase'), stopSolving: () => controller.stop(),
        },
    });
    const setStatus = bot._setStatus.bind(bot);
    bot._setStatus = (s) => { w.statuses.push(s); setStatus(s); };
    Object.assign(w, { bot, controller, bus, until: (re) => vi.waitFor(() => expect(bot.getStatus()).toMatch(re), { timeout: 3000, interval: 5 }) });
    w.askedFor = () => w.asked.map((a) => a.question ?? 'the rest');
    return w;
}

describe('the Playback Bot plays the mystery page (a case in a plain region)', () => {
    it('has the page solve each question, once, and never checks one itself', async () => {
        const w = makeWorld();
        await w.bot.play();
        await w.until(/^finished/);
        expect(w.direct).toEqual([]);
        expect(w.askedFor()).toEqual(['q.1', 'q.2', 'q.3', 'the rest']);
        expect(w.sent).toEqual(['Question 1', 'Question 2', 'Question 3', 'Question 4']);
    });

    it('the Instant box is the pace of every request, the finishing read included', async () => {
        const slow = makeWorld();
        await slow.bot.play();
        await slow.until(/^finished/);
        expect(slow.asked.map((a) => a.instant === true)).toEqual([false, false, false, false]);
        const fast = makeWorld();
        await fast.bot.instant();
        await fast.until(/^finished/);
        expect(fast.asked.map((a) => a.instant === true)).toEqual([true, true, true, true]);
    });

    it('a page that cannot be asked is a named stop: nothing is checked instead', async () => {
        const off = makeWorld({ loaded: false });
        await off.bot.play();
        expect(off.bot.getStatus()).toBe(`error: ${CASE}: the bot cannot walk to location "Question 1" — ${MYSTERY_WALK_REFUSALS.NO_MODULE}`);
        const gone = makeWorld();
        gone.gone = true;
        await gone.bot.play();
        await gone.until(/^error/);
        expect(gone.bot.getStatus()).toContain(MYSTERY_WALK_FAILURES.NO_ANSWER);
        expect([off.sent, gone.sent, off.direct, gone.direct]).toEqual([[], [], [], []]);
    });

    it('in loop mode it asks nothing by name and checks nothing', async () => {
        const w = makeWorld({ loopMode: true });
        await w.bot.play();
        await sleep(30);
        expect([w.asked, w.direct]).toEqual([[], []]);
    });
});

describe('the finishing read', () => {
    it('starts only when the last check of the run is in, and reads the story to its end', async () => {
        const w = makeWorld();
        const checkedAtFinish = [];
        w.bus.subscribe(ASK, (d) => { if (!d.question && !d.stop) checkedAtFinish.push(...w.checked); });
        await w.bot.play();
        await w.until(/^finished/);
        expect(checkedAtFinish).toEqual(['Question 1', 'Question 2', 'Question 3']);
        expect(w.storyRead).toBe(true);
        expect(w.statuses.filter((s) => !/walking/.test(s)).filter((s, i, all) => s !== all[i - 1]))
            .toEqual(['finishing the case on the mystery page', 'finished — 3 locations visited']);
        // Done is done: Play asks for nothing more.
        await w.bot.play();
        expect(w.bot.getStatus()).toBe('finished — 3 locations visited');
        expect(w.asked).toHaveLength(4);
    });

    it('Stop ends it and says so; Play goes on with it, and no check is sent twice', async () => {
        const w = makeWorld({ solveMs: 20 });
        await w.bot.play();
        await vi.waitFor(() => expect(w.asked).toHaveLength(4));
        w.bot.stop();
        expect(w.bot.getStatus()).toBe('stopped — the case is not finished. Press Play to go on.');
        await w.bot.play();
        await w.until(/^finished/);
        expect(w.storyRead).toBe(true);
        expect(w.askedFor()).toEqual(['q.1', 'q.2', 'q.3', 'the rest', 'the rest']);
        expect(w.sent).toEqual(['Question 1', 'Question 2', 'Question 3', 'Question 4']);
    });

    it('never waits for a paper that has not arrived: it ends, says so, and Play later finishes it', async () => {
        const w = makeWorld({ paper: false });
        await w.bot.play();
        await w.until(/^finished/);
        expect(w.bot.getStatus()).toBe('finished — 3 locations visited. The case still needs papers that have not arrived.');
        expect([w.bot.isActive(), w.storyRead]).toEqual([false, false]);
        w.paper = true;
        await w.bot.play();
        await w.until(/visited$/);
        expect(w.storyRead).toBe(true);
        expect(w.sent.filter((n) => n === 'Question 4')).toHaveLength(1);
    });

    it('a read the page ends is an error with the page\'s reason, and names no question', async () => {
        const w = makeWorld({ solveMs: 20 });
        await w.bot.play();
        await w.until(/^finishing/);
        await sleep(10);
        // The player clicked on the page: its reader stops by itself.
        w.page.stopped = true; w.page = null;
        w.bus.publish(STATUS, { story: 's', state: 'stopped' });
        expect(w.bot.getStatus()).toBe(`error: the mystery page could not finish the case — ${MYSTERY_WALK_FAILURES.PAGE_STOPPED}`);
        expect(w.bot.isActive()).toBe(false);
    });

    it('a new world (`reset()`) ends it and forgets it', async () => {
        const w = makeWorld({ solveMs: 20 });
        await w.bot.play();
        await w.until(/^finishing/);
        w.bot.reset();
        await sleep(60);
        expect([w.page, w.storyRead, w.bot.getStatus()]).toEqual([null, false, 'idle']);
    });

    it('a case in a `mystery` region has none', async () => {
        const w = makeWorld({ region: 'mystery' });
        await w.bot.play();
        await w.until(/^finished/);
        expect(w.askedFor()).toEqual(['q.1', 'q.2', 'q.3']);
        expect(w.sent).toEqual(['Question 1', 'Question 2', 'Question 3']);
    });
});

describe.each([['a case asked by name', null], ['a `mystery` region', 'mystery']])('the stalls: %s', (_label, region) => {
    it('S1/S2: Stop, then Play at once: the page is asked again when its old reader has ended, and goes on', async () => {
        const w = makeWorld({ region, solveMs: 20 });
        await w.bot.play();
        await vi.waitFor(() => expect(w.page).not.toBeNull());
        w.bot.stop();
        await w.bot.play();
        expect(w.asked).toHaveLength(1);        // the old reader is still ending: the new request waits
        await w.until(/^finished/);
        expect(w.statuses.filter((s) => /^error/.test(s))).toEqual([]);
        expect(w.askedFor().slice(0, 4)).toEqual(['q.1', 'q.1', 'q.2', 'q.3']);
        expect(new Set(w.sent).size).toBe(w.sent.length);
    });

    it('S1: Stop, and Play after the old reader has ended, asks the same question again', async () => {
        const w = makeWorld({ region, solveMs: 20 });
        await w.bot.play();
        await vi.waitFor(() => expect(w.page).not.toBeNull());
        w.bot.stop();
        await sleep(60);
        expect(w.page).toBeNull();
        await w.bot.play();
        await w.until(/^finished/);
        expect(new Set(w.sent).size).toBe(w.sent.length);
    });

    it('S4: a question somebody else checked has arrived: the bot goes on and does not ask for it', async () => {
        const w = makeWorld({ region, solveMs: 25 });
        await w.bot.play();
        await vi.waitFor(() => expect(w.page).not.toBeNull());
        // The server released Questions 1 and 2 (no user:locationCheck: only the snapshot holds them).
        w.checked.push('Question 1', 'Question 2');
        w.bot.onSnapshotUpdated();
        await w.until(/^finished/);
        expect(w.askedFor().filter((q) => q !== 'the rest')).toEqual(['q.1', 'q.3']);
        expect(w.sent.filter((n) => n === 'Question 1' || n === 'Question 2')).toEqual([]);
    });
});

it('a Stop during the snapshot round trip stands: the page is not asked after it', async () => {
    const w = makeWorld();
    const playing = w.bot.play();
    w.bot.stop();
    await playing;
    await sleep(20);
    expect(w.asked).toEqual([]);
});

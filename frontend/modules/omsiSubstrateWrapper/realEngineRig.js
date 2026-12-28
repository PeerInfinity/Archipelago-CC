/**
 * Test rig: the real bridge.js on the real Idle Loops engine, in Node, without a page. The host is a few lines: a pool, two
 * rooms A and B with a door into each other, and a new loop. Used by `bridge.keepsTheLoop.test.js`.
 * `OMSI_BRIDGE_FILE` names another bridge file, for a check that a row turns red without its rule.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeContext } from '../omsi-loops/test/harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.join(HERE, '../omsi-loops');
const plain = (file) => fs.readFileSync(path.resolve(HERE, file), 'utf8').replace(/^import[\s\S]*?;$/gm, '').replace(/^export /gm, '');
const steps = (list) => list.map(([name, loops]) => ({ name, loops, loopsType: 'actions', disabled: false }));
const OTHER = { A: 'B', B: 'A' };
export const POOL = 20000;

/** The names of the engine's own top-level variables. */
export const engineVariables = () => [...new Set(fs.readdirSync(ENGINE).filter((f) => f.endsWith('.js'))
    .flatMap((f) => [...fs.readFileSync(path.join(ENGINE, f), 'utf8').matchAll(/^let (\w+)/gm)].map((m) => m[1])))];

/** `ownRooms: false` is a world without `omsiRegion`: its regions share the game's one town. */
export async function realEngineRig({ pool = POOL, ownRooms = true, secondDoor = null } = {}) {
    const { ev, sandbox } = makeContext(7, ['managed.js']);
    const h = { ev, pool, loops: 0, region: null, sent: [], moves: [], late: false };
    const handlers = new Map();
    const later = [];
    let now = 1e6;
    let tick = null;
    const say = (name, data) => handlers.get(name)?.(data);
    const flush = () => { while (!h.late && later.length) later.shift()(); };
    const tellPool = () => say('gameState:manaChanged', { current: h.pool, max: POOL });

    class Client {
        async connect() { return true; }
        subscribeEventBus(name, f) { handlers.set(name, f); }
        publishEventBus(name, data) {
            h.sent.push([name, data]);
            if (name === 'substrate:resourceDelta') {
                h.pool = Math.max(0, h.pool + data.amount);
                later.push(tellPool);
            }
            if (name === 'substrate:resourceReset') later.push(() => h.newLoop());
        }
        publishEventDispatcher(name, data) {
            h.sent.push([name, data]);
            if (name === 'user:regionMove') later.push(() => { h.moves.push(`${data.sourceRegion}>${data.targetRegion}`); h.enter(data.targetRegion); });
        }
        notifyAppReady() {}
        getStateSnapshot() { return null; }
        requestStateSnapshot() {}
        getStaticData() { return {}; }
    }
    const quiet = () => {};
    Object.assign(sandbox, {
        console: { log: quiet, debug: quiet, info: quiet, warn: quiet, error: (...a) => { throw new Error(a.map(String).join(' ')); } },
        IframeClient: Client, Worker: undefined, window: sandbox, AdvancedAutomation: undefined,
        setInterval: (f) => { tick = f; return 1; }, clearInterval: () => { tick = null; }, setTimeout: (f) => { f(); },
        Date: class extends Date { static now() { return now; } },
    });
    sandbox.document.getElementById = (id) => (id === 'pausePlay' ? {} : null);
    sandbox.document.documentElement.classList.contains = () => true;
    ev('IdleLoopsManaged.active = true; gameIsStopped = true; 1'); // as the page boots
    const filler = plain('unlockPool.js').match(/const OMSI_FILLER_ITEM_NAME[^;]*;/)[0];
    const parts = ['../resourceChannels/changesInOrder.js', 'clockGate.js', 'viewRequests.js', 'exitActions.js', 'bagWatch.js'].map(plain);
    new vm.Script(`(async () => { ${filler} const qBatchesForCount = (c) => c;\n${parts.join('\n')}\n${plain(process.env.OMSI_BRIDGE_FILE ?? 'bridge.js')}\n})()`,
        { filename: 'bridge.js' }).runInContext(sandbox);
    await new Promise((done) => { setTimeout(done, 30); });
    say('omsiSubstrateWrapper:initialState', { currentMana: h.pool, maxMana: POOL, loopResetCount: 0 });

    const control = (method, ...args) => { say('omsi:playbackControl', { method, args }); flush(); };
    /** The player arrives in `region`; Loops names the entry later (`manual`, `off`, `play`). */
    h.enter = (region) => {
        const oldRegion = h.region;
        h.region = region;
        say('gameState:regionChanged', { oldRegion, newRegion: region });
        if (!OTHER[region]) return;
        say('omsi:loadRegion', { region_id: region, world: {
            omsiTown: 0, manaEnabled: true,
            ...(ownRooms ? { omsiRegion: { townIndex: 0, regionId: region, exploreVar: 'Wander', exploreThreshold: 1, exploreMaxLevel: 10 } } : {}),
            exits: [{ exit_id: 'exit_1', exitName: 'exit_1', side: 'E', targetRegion: OTHER[region] },
                ...(secondDoor ? [{ exit_id: 'exit_2', exitName: 'exit_2', side: 'N', targetRegion: secondDoor }] : [])],
        } });
    };
    h.say = say; // a message of the host
    /** What the host says reaches the game only when this is called. */
    h.hear = () => { h.late = false; flush(); };
    h.newWorld = () => say('stateManager:rulesLoaded', {});
    /** Loops begins a loop: the queue starts again in A. */
    h.newLoop = () => {
        h.loops += 1;
        h.pool = POOL;
        say('gameState:loopReset', { resetCount: h.loops, mana: { current: POOL, max: POOL } });
        tellPool();
        h.enter('A');
    };
    h.clock = (times = 1) => { for (let i = 0; i < times; i += 1) { now += 100; tick?.(); flush(); } };
    h.manual = (entry) => control('setStepGate', { enforced: true, livePlayRegion: h.region, botSolverRegion: null, entry });
    h.bot = (entry) => control('setStepGate', { enforced: true, livePlayRegion: null, botSolverRegion: h.region, entry });
    h.closed = () => control('setStepGate', { enforced: true, livePlayRegion: null, botSolverRegion: null, entry: null });
    h.off = () => control('setStepGate', { enforced: false, livePlayRegion: null, botSolverRegion: null, entry: null });
    h.walkToExit = () => control('walkTo', { kind: 'exit', name: 'exit_1' });
    h.instant = (on) => control('instant', on);
    h.play = (entry, list, instant = true) => control('replayActions', steps(list), { departureExitId: 'exit_1', instant, entry });
    h.write = (...list) => ev(`actions.clearActions(); for (const s of ${JSON.stringify(steps(list))}) actions.addActionRecord(s, -1, false); 1`);
    h.add = (name, loops) => ev(`actions.addActionRecord(${JSON.stringify(steps([[name, loops]])[0])}, -1, false); 1`);
    h.doors = () => JSON.parse(ev('JSON.stringify(__omsiBridge.getDebugState().syntheticExits.map((e) => e.name))'));
    h.door = () => ev('__omsiBridge.getDebugState().syntheticExits[0].name');
    h.pressPlay = () => ev('if (gameIsStopped) pauseGame(); 1');
    h.gameRestart = () => ev('manualRestart(); 1');
    /** A room explored to its end, with its five good pots and one good lock found. */
    h.explore = () => ev(`{ const t = towns[0]; t.expWander = 5500; adjustAll();
        Object.assign(t, { checkedPots: t.totalPots, goodPots: 5, goodTempPots: 5, checkedLocks: t.totalLocks, goodLocks: 1, goodTempLocks: 1 }); } 1`);
    h.look = () => JSON.parse(ev(`JSON.stringify({ pots: towns[0].goodTempPots, locks: towns[0].goodTempLocks, gold: resources.gold,
        dex: stats.Dex.statLevelExp.level, supplies: towns[0].suppliesCost, list: actions.next.map((e) => e.name + ' x' + e.loops),
        running: actions.current.map((e) => e.name), at: actions.currentPos, stopped: gameIsStopped, left: Math.round(timeNeeded - timer),
        gameLoops: totals.loops })`));
    /** Do `work`; the mana it cost. */
    h.cost = (work) => { const had = h.pool; work(); return Math.round(had - h.pool); };

    h.enter('A'); h.explore(); h.enter('B'); h.explore(); h.enter('A');
    h.kept = h.sent.filter(([name, data]) => name === 'substrate:itemsChanged' && data.kept).map(([, data]) => data);
    h.sent.length = 0;
    return h;
}

/**
 * In-app: the Loops panel says why the queue stopped or waits, and the two repairs behind it (⚖ the maintainer 2026-12-26,
 * 65a1d37d). A committed generated maze world in Loop mode; Start is a real click on the Loops panel's button, the panel is
 * closed by a real click on its tab's ×.
 *
 *   loops-bot-stop-says-why — two Bot blocks, the second room's exit still locked. While the Bot walks, the status line names the
 *     entry; at the lock the line says the queue stopped, and Start goes on in that room: the walk is tried again at once, with no
 *     new loop and no mana filled up.
 *   loops-opens-block-panel — the Maze Room panel closed by the player: a block played by hand waits, and the line says to open
 *     it in Quick Launch; the panel stays closed. A player who never closed it: Loops opens it when a Bot block's turn comes,
 *     and the Bot walks on.
 *   loops-mana-out-says-why — the last mana goes in the middle of the first room, on real steps: a room played by hand, then a Bot
 *     block. The line says that a new loop started; Start takes it away and the queue runs.
 *   loops-mana-out-goes-on — the same in a Bot block with Auto-restart ticked by a real click: the queue goes on by itself and the
 *     Bot reaches the next room; a Step stops at the new loop all the same.
 *   loops-load-game-nothing-saved — Load Game with nothing saved: the 5-second line says so, also while another world has a save.
 *   loops-save-per-world — each world its own save (⚖ the maintainer 2026-12-29, 8e43eb30): real steps in a maze, the save of the
 *     minute; another world has none; back in the first, nothing played, the minute leaves the save alone and Load Game brings
 *     XP and mana back. The minute is called, not waited for.
 *   loops-event-block-finishes — a Bot block whose location is an event only the game reports (⚖ the maintainer 2026-12-26,
 *     ee95c25d): once it has happened the entry is done, and the queue goes on.
 *   loops-second-visit-paid-once — a Seedling room visited twice, a maze between (same ruling): the second visit pays its own
 *     seconds, counted here on the game's own clock.
 *
 * `inLoopWorld` loads the world and puts everything back (`withRuntimeRestored` for the Seedling rows); each row puts back
 * what it changed itself.
 */
import { registerTest } from '../testRegistry.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';
import { loopWorld, PRESET_PATH, ROOM, WANTED, QUEUE_END } from './mazeLeaveEndsWalkTests.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { stepPrice } from '../../mazeRoom/mazeStepCharge.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { gameFramesOf, SEEDLING_FRAMES_PER_GAME_SECOND } from '../../flashPanel/seedlingPlayClock.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { SAVE_PREFIX } from '../../loops/loopSaves.js';
import {
    withRuntimeRestored, botOnLargeSeedlingPreset, seedlingLoopBotQueue, assertLoopEndedOnItsOwn, assertSeedlingCharged, PLAYTHROUGH_PATH, ROCK,
} from './seedlingJsRuntimeTests.js';

const CATEGORY = 'Loops says why';
const MAZE_PANEL = 'mazeRoomPanel';
const banner = () => { const el = document.querySelector('#loop-state-banner'); return el && el.style.display !== 'none' ? el.textContent : ''; };
const said = () => { const el = document.querySelector('#loop-feedback-banner'); return el && el.style.display !== 'none' ? el.textContent : ''; };
const statusLine = () => document.querySelector('#current-action-container')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const startButton = () => document.querySelector('#loop-ui-toggle-pause');
/** The Golden Layout item of a panel, or null when it has no tab. */
const tabItem = (type) => (window.goldenLayoutInstance?.getAllContentItems?.() ?? []).find((it) => it.isComponent && it.componentType === type) ?? null;
const panelTitle = (type) => centralRegistry.panelComponents.get(type)?.moduleInfo?.title ?? type; // as Quick Launch names it

/** The world of `loopWorld`, with the second room's exit to the queue's end locked again, as the committed world has it. */
async function lockedWorld() {
    const rules = await loopWorld();
    const raw = await (await fetch(PRESET_PATH)).json();
    rules.preset_sidecars['1'][WANTED.to].playable_payload.obstacles = raw.preset_sidecars['1'][WANTED.to].playable_payload.obstacles;
    const exit = (r) => r.regions['1'][WANTED.to].exits.find((e) => e.name === QUEUE_END.name);
    exit(rules).access_rule = exit(raw).access_rule;
    return rules;
}

async function botStopSaysWhy(tc) {
    return inLoopWorld(tc, 'loops-bot-stop-says-why', async ({ gs, loops }) => {
        const L = loops();
        L.clearQueue();
        tc.reportCondition('the player is at the start', !!await tc.pollForCondition(() => gs.getCurrentRegion() === ROOM, 'the player is at the start', 15000, 25));
        gs.updatePath(WANTED.to, WANTED.name, ROOM);
        gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
        for (const region of [ROOM, WANTED.to]) L.setBlockMode(region, 1, 'bot');
        tc.assertEqual('the button says Start', 'Start', startButton()?.textContent);
        startButton()?.click();
        const named = await tc.pollForCondition(() => L.isBotPlaying() && statusLine().startsWith(`Action 1 of 2: Move to ${WANTED.to}`),
            'while the Bot walks, the status line names the entry', 8000, 20);
        tc.reportCondition(`while the Bot walks, the status line names the entry ("${statusLine()}")`, !!named);
        tc.assertEqual('the status line shows no mana cost for the Bot', false, !!document.querySelector('#current-action-container .mana-cost'));

        const words = `The queue stopped: the Bot could not finish "Move to ${QUEUE_END.to}" in ${WANTED.to}. Perhaps something there is still closed. Press Start to try again.`;
        const stopped = await tc.pollForCondition(() => L.getProcessingState() === 'idle' && L.currentActionIndex === 1 && banner() === words,
            'the walk stops at the lock, and the line says why', 20000, 25);
        tc.reportCondition('the walk stops at the lock, and the line says why', !!stopped);
        tc.assertEqual('the line', words, banner());
        if (!stopped) return;

        const [mana, loopsBegun] = [gs.currentMana, gs.loopResetCount];
        tc.reportCondition('the walk spent mana (so a refill would show)', mana < gs.maxMana);
        let ran = 0;
        const off = tc.eventBus.subscribe('loopState:pauseStateChanged', (d) => { if (d?.processingState === 'running') ran += 1; }, 'tests');
        try {
            startButton()?.click();
            const again = await tc.pollForCondition(() => ran > 0 && L.getProcessingState() === 'idle' && banner() === words,
                'Start: the walk is tried again in that room, and stops at the lock again', 20000, 25);
            tc.reportCondition('Start: the walk is tried again in that room, and stops at the lock again', !!again);
        } finally { off?.(); }
        tc.assertEqual('no new loop began, the player is still there, at the same entry', `0, ${WANTED.to}, 1`,
            `${gs.loopResetCount - loopsBegun}, ${gs.getCurrentRegion()}, ${L.currentActionIndex}`);
        tc.assertEqual('the mana was not filled up', true, gs.currentMana <= mana);
    }, { world: lockedWorld });
}

async function opensBlockPanel(tc) {
    return inLoopWorld(tc, 'loops-opens-block-panel', async ({ gs, loops }) => {
        const L = loops();
        const home = () => tc.pollForCondition(() => gs.getCurrentRegion() === ROOM, 'the player is at the start', 15000, 25);
        try {
            // The player closes it: a block played by hand waits, and says how to open it.
            const item = await tc.pollForValue(() => tabItem(MAZE_PANEL), 'the Maze Room panel has a tab', 8000, 50);
            item?.tab?.element?.querySelector('.lm_close_tab')?.click();
            tc.reportCondition('the × closes the Maze Room panel', !!await tc.pollForCondition(() => tabItem(MAZE_PANEL) === null, 'the Maze Room panel is closed', 5000, 25));
            L.clearQueue();
            tc.reportCondition('the player is at the start', !!await home());
            gs.updatePath(WANTED.to, WANTED.name, ROOM);
            L.setBlockMode(ROOM, 1, 'manual');
            startButton()?.click();
            const waits = await tc.pollForCondition(() => L.livePlayRegion() === ROOM && banner().includes('by hand'), 'the block waits for the player', 8000, 25);
            tc.reportCondition('the block waits for the player', !!waits);
            const tail = ` Open the ${panelTitle(MAZE_PANEL)} panel in Quick Launch to play it.`;
            tc.assertEqual('the line ends: open the panel in Quick Launch', true, banner().endsWith(tail));
            await new Promise((r) => setTimeout(r, 500));
            tc.assertEqual('the panel the player closed stays closed', null, tabItem(MAZE_PANEL));

            // A player who never closed it (this row's own state): Loops opens it when the Bot block's turn comes.
            L.clearQueue();
            L._closedPanels.clear();
            tc.reportCondition('the player is at the start again', !!await home());
            gs.updatePath(WANTED.to, WANTED.name, ROOM);
            L.setBlockMode(ROOM, 1, 'bot');
            startButton()?.click();
            tc.reportCondition('Loops opens the Maze Room panel', !!await tc.pollForCondition(() => tabItem(MAZE_PANEL) !== null, 'the Maze Room panel opens', 10000, 25));
            const walked = await tc.pollForCondition(() => gs.getCurrentRegion() === WANTED.to, `the Bot walks on to ${WANTED.to}`, 20000, 25);
            tc.reportCondition(`the Bot walks on to ${WANTED.to}`, !!walked);
            tc.assertEqual('no line about a closed panel', false, banner().includes('Quick Launch'));
        } finally {
            if (tabItem(MAZE_PANEL) === null) tc.eventBus.publish('ui:activatePanel', { panelId: MAZE_PANEL }, 'tests');
        }
    });
}

async function manaOutSaysWhy(tc) {
    return inLoopWorld(tc, 'loops-mana-out-says-why', async ({ gs, p, loops, press, start }) => {
        const L = loops();
        const words = 'The mana ran out, so a new loop started. Press Start to go on.';
        /** One step's price and a half is left, `spend` takes it on the second step: the new loop has begun, the player is at the start, the queue stands. */
        const runsOut = async (what, spend) => {
            const loopsBegun = gs.loopResetCount;
            gs.currentMana = 1.5 * stepPrice({ world: p().world, region: ROOM });
            spend();
            const told = await tc.pollForCondition(() => gs.loopResetCount > loopsBegun && banner() === words, `${what}: the line`, 10000, 25);
            tc.reportCondition(`${what}: the line comes`, !!told);
            tc.assertEqual(`${what}: the line, the button, the room, the mana, the queue`, `${words} | Start | ${ROOM} | ${gs.maxMana} | idle`,
                `${banner()} | ${startButton()?.textContent} | ${gs.getCurrentRegion()} | ${gs.currentMana} | ${L.getProcessingState()}`);
            startButton()?.click();
            const gone = await tc.pollForCondition(() => banner() !== words, `${what}: Start takes the line away`, 5000, 25);
            tc.reportCondition(`${what}: Start takes the line away`, !!gone);
        };
        if (!await start('by hand', ['manual', 'manual'], ROOM)) return;
        await runsOut('by hand', () => press(WAY[ROOM].slice(0, 3)));

        L.clearQueue();
        gs.updatePath(WANTED.to, WANTED.name, ROOM);
        L.setBlockMode(ROOM, 1, 'bot');
        await runsOut('a Bot block', () => startButton()?.click());
        const walked = await tc.pollForCondition(() => gs.getCurrentRegion() === WANTED.to, `with its mana back the Bot walks on to ${WANTED.to}`, 20000, 25);
        tc.reportCondition(`with its mana back the Bot walks on to ${WANTED.to}`, !!walked);
    });
}

async function manaOutGoesOn(tc) {
    return inLoopWorld(tc, 'loops-mana-out-goes-on', async ({ gs, p, loops }) => {
        const L = loops();
        const box = document.querySelector('#loop-ui-toggle-auto-restart');
        const resumed = L.autoResumeOnNewAction; // the tick takes this one away
        const events = [];
        const offs = [
            tc.eventBus.subscribe('gameState:loopReset', () => events.push('new loop'), 'tests'),
            tc.eventBus.subscribe('gameState:regionChanged', (d) => { if (d?.newRegion === WANTED.to) events.push('arrived'); }, 'tests'),
        ];
        /** The Bot block of the first room queued, with one step's price and a half left; `button` starts it. */
        const runsOut = async (what, button) => {
            L.clearQueue();
            tc.reportCondition(`${what}: the player is at the start`, !!await tc.pollForCondition(() => gs.getCurrentRegion() === ROOM && p()?.currentRegionId === ROOM, `${what}: the player is at the start`, 15000, 25));
            gs.updatePath(WANTED.to, WANTED.name, ROOM);
            L.setBlockMode(ROOM, 1, 'bot');
            gs.currentMana = 1.5 * stepPrice({ world: p().world, region: ROOM });
            events.length = 0;
            await tc.pollForCondition(() => document.querySelector(button)?.disabled === false, `${what}: the button is there to press`, 5000, 20); // grey until the panel has the new queue
            document.querySelector(button)?.click();
            const out = await tc.pollForCondition(() => events[0] === 'new loop', `${what}: the mana runs out on the way, a new loop starts`, 10000, 20);
            tc.reportCondition(`${what}: the mana runs out on the way, a new loop starts`, !!out);
            return !!out;
        };
        try {
            if (!box.checked) box.click();
            tc.assertEqual('Auto-restart is on', true, L.autoRestartQueue);
            if (!await runsOut('Start', '#loop-ui-toggle-pause')) return;
            const arrived = await tc.pollForCondition(() => events[1] === 'arrived', `the queue goes on by itself: the Bot reaches ${WANTED.to}`, 20000, 20);
            tc.reportCondition(`the queue goes on by itself: the Bot reaches ${WANTED.to}`, !!arrived);
            tc.assertEqual('no line about mana', false, banner().includes('mana'));

            if (!await runsOut('Step', '#loop-ui-step')) return;
            await new Promise((r) => setTimeout(r, 1000));
            tc.assertEqual('Step: it stops there, and the line says how to go on', `new loop | paused | ${ROOM} | The mana ran out, so a new loop started. Press Resume to go on.`,
                `${events.join(', ')} | ${L.getProcessingState()} | ${gs.getCurrentRegion()} | ${banner()}`);
        } finally {
            for (const off of offs) off?.();
            if (box.checked) box.click();
            if (resumed) document.querySelector('#loop-ui-toggle-auto-resume')?.click();
        }
    });
}

const saves = () => Object.keys(localStorage).filter((key) => key.startsWith(SAVE_PREFIX));
const clearSaves = () => saves().forEach((key) => localStorage.removeItem(key));
/** `test` with no Loops save in the storage; afterwards the player's own are back, and no others. */
const withoutSaves = (test) => async (tc) => {
    const kept = saves().map((key) => [key, localStorage.getItem(key)]);
    clearSaves();
    try { return await test(tc); } finally {
        clearSaves();
        for (const [key, value] of kept) localStorage.setItem(key, value);
    }
};
/** `beforeClick` runs in the same turn as the click: no tick of the save timer comes between the two. */
const loadGame = async (tc, beforeClick = null) => {
    tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
    const button = await tc.pollForValue(() => document.querySelector('#loop-ui-load-state'), 'the Load Game button is there', 8000, 50);
    tc.reportCondition('the Load Game button is there', !!button);
    beforeClick?.();
    button?.click();
};

async function loadGameNothingSaved(tc) {
    await loadGame(tc, () => {
        clearSaves(); // the timer may have saved the world of the row before, still loaded and played
        localStorage.setItem(`${SAVE_PREFIX}another-world:1`, JSON.stringify({ savedAt: Date.now(), state: { ownMana: 7 } }));
    });
    tc.assertEqual('the 5-second line', 'No saved game found.', said());
    return tc.getOverallResult();
}

const savePerWorld = (tc) => inLoopWorld(tc, 'loops-save-per-world', async ({ gs, loops, loopMode, press, start }) => {
    const L = loops();
    const numbers = () => `${gs.getRegionXP(ROOM)?.xp ?? 0} XP, ${gs.getCurrentMana()} mana`;
    const load = async (name) => {
        await loopMode(false); // so that Loop mode on says the load is through
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: { ...await loopWorld(), seed_name: name }, selectedPlayerId: '1', sourceName: name }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.reportCondition(`${name}: the load is through`, !!await tc.pollForCondition(() => gs.isLoopModeActive, `${name}: the load is through`, 15000, 25));
    };
    await load('the first world');
    clearSaves(); // until that load the timer may have saved the world of the row before; from here on it can't
    L._autoSaveTick();
    tc.assertEqual('nothing played: the minute saves nothing', 0, saves().length);

    if (!await start('played by hand', ['manual', 'manual'], ROOM)) return;
    press(WAY[ROOM].slice(0, 2));
    L.addRegionXP(ROOM, 30);
    const played = numbers();
    tc.reportCondition(`steps cost mana (${played})`, gs.getCurrentMana() < gs.maxMana);
    L._autoSaveTick();
    tc.assertEqual('played: the minute saves', 1, saves().length);

    await load('the second world');
    const fresh = numbers();
    tc.reportCondition(`the second world begins anew (${fresh})`, fresh !== played);
    await loadGame(tc);
    tc.assertEqual('the second world has no save', `No saved game found. | ${fresh}`, `${said()} | ${numbers()}`);

    await load('the first world');
    L._autoSaveTick();
    await loadGame(tc);
    tc.assertEqual('back in the first world, after a minute with nothing played: Load Game brings back what was played', played, numbers());
    L._autoSaveTick();
    tc.assertEqual('one save', 1, saves().length);
});

/** The JS game page of the panel, once its room runs. */
const pageUp = async (tc, panel) => {
    const rt = await tc.pollForValue(() => {
        const page = document.getElementById(panel.flashObjectId)?.contentWindow?.__seedlingJsRuntime;
        return panel._apLoadResult && page?.run ? page : null;
    }, 'the game runs', 30000, 50);
    tc.reportCondition('the game runs', !!rt);
    return rt;
};

const eventBlockFinishes = (tc) => withRuntimeRestored(tc, async () => {
    const ready = await botOnLargeSeedlingPreset(tc, PLAYTHROUGH_PATH);
    if (!ready || !await pageUp(tc, ready.panel)) return;
    await tc.stateManager.addItemToInventory('Progressive Sword', 1); // the rock breaks at a sword's hit
    const checked = () => (tc.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []).includes(ROCK.check);
    const held = await tc.pollForCondition(() => tc.stateManager.getLatestStateSnapshot()?.inventory?.['Progressive Sword'] > 0
        && getGameStateSingleton().getCurrentRegion() === ROCK.region, 'the sword is held, the player is beside the rock', 10000, 25);
    tc.reportCondition('the sword is held, the player is beside the rock', !!held);
    tc.assertEqual('the rock still stands', false, checked());
    if (!held) return;
    const out = tc.stateManager.getStaticData().regions.get(ROCK.region).exits.find((e) => e.connected_region === 'level_2');
    const r = await seedlingLoopBotQueue(tc, 'js', [{ check: ROCK.check, region: ROCK.region }, { exit: out.name, from: ROCK.region, to: out.connected_region }], { maxMs: 30000 });
    if (!r) return;
    tc.assertEqual('the rock is broken', true, checked());
    tc.assertEqual('the Bot took the rock, then the way out', JSON.stringify([`location:${ROCK.check}`, `exit:${out.name}`]), JSON.stringify(r.goals));
    tc.assertEqual('the player is in the next region', out.connected_region, getGameStateSingleton().getCurrentRegion());
    assertLoopEndedOnItsOwn(tc, 'js', r);
    assertSeedlingCharged(tc, 'js', r, [ROCK.region]);
});

const HOST = Object.freeze({ path: './presets/seedling_generated_host/AP_1/AP_1_rules.json', seedling: 'region_2_2', maze: 'region_2_3', out: 'exit', back: 'region_2_2', keys: ['key_blue', 'key_red'] });

/** The world, with a price for every region: it names none itself. */
function priced(rules) {
    for (const room of Object.values(rules.preset_sidecars['1'])) if (room.playable_payload) room.playable_payload.manaEnabled = true;
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'loops-second-visit-paid-once', locations: {}, defaultRegionCost: 1, defaultLocationCost: 1,
        regions: Object.fromEntries(Object.keys(rules.regions['1']).map((name) => [name, { moveCost: 1, xpEffect: 'cost' }])) } };
}

const secondVisitPaidOnce = (tc) => withRuntimeRestored(tc, async () => {
    const gs = getGameStateSingleton();
    const view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'auto');
    const spent = [];
    const off = tc.eventBus.subscribe('loops:manaSpent', (d) => { if (d?.region === HOST.seedling) spent.push(d.mana); }, 'tests');
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        const ready = await botOnLargeSeedlingPreset(tc, HOST.path, { editRules: priced });
        const rt = ready && await pageUp(tc, ready.panel);
        if (!rt) return;
        for (const id of ['mazeRoomPanel', 'loopsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId: id }, 'tests');
        for (const key of HOST.keys) await tc.stateManager.addItemToInventory(key, 1);
        const L = centralRegistry.getPublicFunction('loops', 'getLoopState')();
        const seconds = () => gameFramesOf(rt.game.botStatus()) / SEEDLING_FRAMES_PER_GAME_SECOND;
        const on = await tc.pollForCondition(() => gs.isLoopModeActive && gs.getCurrentRegion() === HOST.seedling && !!getPanelInstance(), 'Loop mode is on, the player is in the Seedling room', 15000, 25);
        tc.reportCondition('Loop mode is on, the player is in the Seedling room', !!on);
        if (!on) return;
        L.setAutoRestartQueue(false);
        L.clearQueue();
        gs.maxMana = gs.currentMana = 5000;
        const begun = seconds();
        await tc.pollForCondition(() => seconds() >= begun + 3, 'the player waits in the room before Start', 10000, 25);
        gs.updatePath(HOST.maze, HOST.out, HOST.seedling);
        gs.updatePath(HOST.seedling, HOST.back, HOST.maze);
        gs.updatePath(HOST.maze, HOST.out, HOST.seedling);
        for (const { name, instance } of L.queueBlocks().visits) L.setBlockMode(name, instance, 'bot');
        const move = L._calculateActionCost(L.getActionQueue()[2]);
        const second = L._calculateActionCost({ type: 'timeDrain', sourceRegion: HOST.seedling });
        const moves = []; // the game's clock and the spends at each move between the two rooms
        const offMove = tc.eventBus.subscribe('gameState:regionChanged', (d) => {
            if ([HOST.maze, HOST.seedling].includes(d?.newRegion)) moves.push({ to: d.newRegion, at: seconds(), spends: spent.length });
        }, 'tests');
        // The second visit has whole seconds to pay: its walk begins later, and the game runs on meanwhile.
        const bot = substrateRegistry.get('flash_seedling_gen').getPlaybackController();
        const walkTo = bot.walkTo;
        let later = null;
        bot.walkTo = (target) => {
            if (moves.length !== 2 || later !== null) return walkTo.call(bot, target);
            later = setTimeout(() => walkTo.call(bot, target), 2200);
            return true;
        };
        try {
            const start = await tc.pollForValue(() => { const b = startButton(); return b && !b.disabled && b.textContent === 'Start' ? b : null; }, 'Start can be pressed', 8000, 25);
            tc.reportCondition('Start can be pressed', !!start);
            const startedAt = seconds();
            start?.click();
            const done = await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the Bot goes to the maze, back, and to the maze again', 20000, 20);
            tc.reportCondition('the Bot goes to the maze, back, and to the maze again', !!done);
            tc.assertEqual('the moves', [HOST.maze, HOST.seedling, HOST.maze].join(', '), moves.map((m) => m.to).join(', '));
            if (!done || moves.length !== 3) return;
            const paid = (from, to) => spent.slice(from, to).reduce((x, y) => x + y, 0);
            const [first, visit, own] = [paid(0, moves[0].spends), paid(moves[1].spends), moves[2].at - moves[1].at];
            const played = moves[0].at - startedAt;
            tc.assertEqual(`the player waited three seconds before Start (${(startedAt - begun).toFixed(2)})`, true, startedAt - begun >= 3);
            tc.assertEqual(`the first visit paid ${first}: the move (${move}) and its ${played.toFixed(2)} s after Start, nothing of the wait`, true,
                first >= move && first <= move + Math.floor(played + 1e-9) * second + 1e-6);
            tc.assertEqual(`the second visit lasted two seconds of the game (${own.toFixed(2)})`, true, own >= 2);
            // Every whole second, or one less: the part of a second unread when the player leaves for the maze.
            tc.assertEqual(`the second visit paid ${visit}: the move (${move}) and its own ${own.toFixed(2)} s, nothing of the time before it`, true,
                visit >= move + (Math.floor(own + 1e-9) - 1) * second - 1e-6 && visit <= move + Math.floor(own + 1e-9) * second + 1e-6);
        } finally { offMove?.(); clearTimeout(later); delete bot.walkTo; }
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        off?.();
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false });
    }
});

for (const [id, name, description, testFunction] of [
    ['loops-bot-stop-says-why', 'Loops: a Bot walk stopped at a lock says why, and Start goes on there',
        'A generated maze world in Loop mode, two Bot blocks, the second room\'s exit locked. The status line names the entry while the Bot walks; at the lock the line says the queue stopped; Start tries the walk again in that room, with no new loop and no mana filled up.', botStopSaysWhy],
    ['loops-opens-block-panel', 'Loops: the game panel of a block is opened, unless the player closed it',
        'A generated maze world in Loop mode. The Maze Room panel closed by the player: a hand-played block waits and the line says to open it in Quick Launch. Never closed: Loops opens it when a Bot block\'s turn comes, and the Bot walks on.', opensBlockPanel],
    ['loops-mana-out-says-why', 'Loops: the mana ran out, and the line says so',
        'A generated maze world in Loop mode, Auto-restart off. The mana runs out on real steps, in a room played by hand and in a Bot block: a new loop starts, the queue stands at the start, the line says why, and Start takes it away.', manaOutSaysWhy],
    ['loops-mana-out-goes-on', 'Loops: the mana ran out in a Bot block, and Auto-restart goes on',
        'A generated maze world in Loop mode, Auto-restart ticked by a real click. The mana runs out in the middle of a maze Bot block: a new loop starts, the queue goes on by itself and the Bot reaches the next room. Started with Step, it stops there and the line says so.', manaOutGoesOn],
    ['loops-load-game-nothing-saved', 'Loops: Load Game with nothing saved says so',
        'Load Game in the Loops panel with a save of another world only: the 5-second line says "No saved game found."', withoutSaves(loadGameNothingSaved)],
    ['loops-save-per-world', 'Loops: each world has its own save, and an empty game does not replace it',
        'A generated maze world in Loop mode, real steps, the save of the minute. Another world has no save. Back in the first with nothing played, the minute leaves the save alone, and Load Game brings XP and mana back.', withoutSaves(savePerWorld)],
    ['loops-event-block-finishes', 'Loops: a Bot block for an event is done once it has happened',
        'A Seedling world (JS), a Bot block with the breakable rock of the start room, then the way out. The game reports the broken rock itself; the entry is done, and the Bot goes on to the next region.', restoresSavedQueues(eventBlockFinishes)],
    ['loops-second-visit-paid-once', 'Loops: the second visit to a Seedling room pays its own time',
        'A generated world with a Seedling room (JS) beside a maze. The Bot goes to the maze, back, and to the maze again; the wait before Start is free; the second visit costs its move and its own seconds on the game\'s clock, not the first visit\'s again.', restoresSavedQueues(secondVisitPaidOnce)],
]) registerTest({ id, name, description, category: CATEGORY, enabled: false, testFunction });

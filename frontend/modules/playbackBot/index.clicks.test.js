/**
 * PANEL-CLICKS-1 (⚖ the maintainer 488d067e): the bot only listens. Every check and every exit click goes on to the next
 * module unchanged, whoever sent it, and never moves the bot; a panel that sends the bot ASKS it (`BOT_SENDER`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./playbackBotPanel.js', () => ({ PlaybackBotPanel: class { static setModuleApis() {} } }));

import { BOT_SENDER, initialize, register, setActivePanel, tellStatus } from './index.js';
import { getBotSender, runClickActions, resetClickActionsForTests } from '../regionView/clickActions.js';
import { setPanelOpener } from '../../app/core/panelOpener.js';

/** One payload per sender of `user:locationCheck` (the marks each one puts on it). */
const CHECKS = {
    'the Locations card': { originator: 'LocationCardClick', originalDOMEvent: true },
    'the Region Graph': { originator: 'RegionGraphCheck', originalDOMEvent: true },
    'the Region Graph, all of a region': { originator: 'RegionGraphBulkCheck', originalDOMEvent: true },
    'the Region Map': { originator: 'regionMapCheck', originalDOMEvent: true },
    'the Region Map, all of a region': { originator: 'regionMapBulkCheck', originalDOMEvent: true },
    'the Regions panel': { originator: 'RegionPanelCheck', originalDOMEvent: true },
    'the Spoiler Checklist': { originator: 'SpoilerChecklist', originalDOMEvent: true },
    'the proof panels': { originator: 'ProofPanel', originalDOMEvent: true },
    'a text adventure, player and bot alike': { sourceModule: 'textAdventure' },
    'the maze\'s own queue': { originator: 'mazeRoom', reportedByGame: true },
    'a Flash game': { originator: 'FlashPanel', reportedByGame: true },
    'an iframe game (JtA, omsi, Flash substrate, …)': { sourceModule: 'iframe', reportedByGame: true },
    'the mystery page, solved by hand': { sourceModule: 'mysteryArchipelago', reportedByGame: true },
    'the mystery page, solved for the bot': { sourceModule: 'mysteryArchipelago', reportedByGame: true, fromBot: true },
    'the timer': { fromBot: true },
    'an Action Nodes visit': { fromLoop: false },
    'the Loops queue': { fromLoop: true },
};

let seen;
let receivers;
let subs;
let cleanup;
const bot = (extra = {}) => ({
    sendByClick: (target) => { seen.push(['asked', target]); return { ok: true }; },
    walkToLocation: (name) => seen.push(['walk', name]),
    walkToExit: (name) => seen.push(['walk', name]),
    onLocationCheck: (d) => seen.push(['heard', d.locationName]),
    onLoopModeChanged: (on) => seen.push(['loop', on]),
    getStatusText: () => 'walking to "Loc A"',
    ...extra,
});

beforeEach(async () => {
    resetClickActionsForTests();
    seen = [];
    receivers = new Map();
    subs = new Map();
    register({
        registerPanelComponent() {}, registerEventBusSubscriberIntent() {}, registerPublicFunction() {}, registerSettingsSchema() {},
        registerDispatcherSender() {}, registerEventBusPublisher() {},
        registerDispatcherReceiver: (_module, event, handler) => receivers.set(event, handler),
    });
    cleanup = await initialize('playbackBot', 0, {
        getEventBus: () => ({ subscribe: (e, fn) => subs.set(e, fn), unsubscribe() {}, publish: (event) => seen.push(['published', event]) }),
        getDispatcher: () => ({ publishToNextModule: (_module, event, data) => seen.push(['on', event, data]) }),
    });
});
afterEach(() => { cleanup?.(); setActivePanel(null); setPanelOpener(null); });

describe('the bot takes nobody\'s check and nobody\'s exit', () => {
    for (const [who, marks] of Object.entries(CHECKS)) {
        it(`a check from ${who} goes on, the same payload; the bot hears it and does not move`, () => {
            setActivePanel({ getBot: () => bot() });
            const data = { locationName: 'Loc A', regionName: 'R', ...marks };
            receivers.get('user:locationCheck')(data);
            expect(seen).toEqual([['on', 'user:locationCheck', data], ['heard', 'Loc A']]);
            expect(seen[0][2]).toBe(data);
        });
    }
    it('an exit click goes on; the bot does not move', () => {
        setActivePanel({ getBot: () => bot() });
        const data = { exitName: 'x', sourceRegion: 'A', destinationRegion: 'B' };
        receivers.get('user:exitClicked')(data);
        expect(seen).toEqual([['on', 'user:exitClicked', data]]);
    });
});

describe('what "Send the bot" asks', () => {
    const toBot = { enabled: true, location: { 'path.check': 'bot' }, exit: { 'path.takeExit': 'bot' } };

    it('a click in a panel set to it asks the bot and sends no event, for a location and for an exit', () => {
        setActivePanel({ getBot: () => bot() });
        const dispatcher = { publish: (...a) => seen.push(['checked', ...a]) };
        runClickActions('regionMap', 'location', { regionName: 'R', locationName: 'Loc A' }, toBot, { dispatcher });
        runClickActions('exits', 'exit', { regionName: 'R', exitName: 'x' }, toBot, { takeExitNow: () => seen.push(['taken']) });
        expect(seen).toEqual([['asked', { kind: 'location', name: 'Loc A', regionName: 'R' }], ['asked', { kind: 'exit', name: 'x', regionName: 'R' }]]);
    });

    it('its panel closed: the panel is opened without taking the front, then the bot is asked', async () => {
        const opened = [];
        setPanelOpener({
            hasPanel: () => false,
            ensurePanel: async (id, opts) => { opened.push([id, opts]); setActivePanel({ getBot: () => bot() }); },
        });
        BOT_SENDER.send({ kind: 'location', name: 'Loc A' });
        expect(seen).toEqual([]);
        await vi.waitFor(() => expect(seen).toEqual([['asked', { kind: 'location', name: 'Loc A' }]]));
        expect(opened).toEqual([['playbackBotPanel', { focus: false }]]);
    });

    it('is offered while the module is on: switched off in the Modules panel it is gone, switched on it is back', () => {
        expect(getBotSender()).toBe(BOT_SENDER);
        subs.get('module:stateChanged')({ moduleId: 'locations', enabled: false });
        expect(getBotSender()).toBe(BOT_SENDER);
        subs.get('module:stateChanged')({ moduleId: 'playbackBot', enabled: false });
        expect(getBotSender()).toBeNull();
        subs.get('module:stateChanged')({ moduleId: 'playbackBot', enabled: true });
        expect(getBotSender()).toBe(BOT_SENDER);
        cleanup();
        expect(getBotSender()).toBeNull();
    });

    it('its status is the bot\'s line; a listener is told of a change and of the panel coming and going', () => {
        let told = 0;
        const off = BOT_SENDER.onStatusChanged(() => { told += 1; });
        expect(BOT_SENDER.status()).toBeNull();
        setActivePanel({ getBot: () => bot() });
        expect(BOT_SENDER.status()).toBe('walking to "Loc A"');
        tellStatus();
        setActivePanel(null);
        expect(told).toBe(3);
        off();
        tellStatus();
        expect(told).toBe(3);
    });

    it('Loop mode\'s switch reaches the bot', () => {
        setActivePanel({ getBot: () => bot() });
        subs.get('gameState:loopModeChanged')({ active: true });
        expect(seen).toEqual([['loop', true]]);
    });
});

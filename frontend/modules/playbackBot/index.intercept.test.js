/**
 * "Route clicks to bot": a check that is not the bot's is taken, and its sender is told so BEFORE the bot walks (the
 * mystery bridge would otherwise count it as sent: MYSTERY-BOT-PAGE-2). The bot's own check passes, untold.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./playbackBotPanel.js', () => ({ PlaybackBotPanel: class { static setModuleApis() {} } }));

import { initialize, register, setActivePanel } from './index.js';

let seen;
let check;
let published;
const bot = (ticked) => ({
    isInterceptEnabled: () => ticked,
    walkToLocation: (name) => seen.push(`walk ${name}`),
    onLocationCheck: () => {},
});

beforeEach(async () => {
    seen = [];
    published = [];
    const receivers = new Map();
    register({
        registerPanelComponent() {}, registerEventBusSubscriberIntent() {}, registerPublicFunction() {}, registerSettingsSchema() {},
        registerStorageKey() {}, registerStorageKeys() {}, registerDispatcherSender() {},
        registerEventBusPublisher: (event) => published.push(event),
        registerDispatcherReceiver: (_module, event, handler) => receivers.set(event, handler),
    });
    await initialize('playbackBot', 0, {
        getEventBus: () => ({ subscribe() {}, unsubscribe() {}, publish: (event, data) => seen.push(`${event} ${data.locationName}`) }),
        getDispatcher: () => ({ publishToNextModule: (_module, event, data) => seen.push(`on ${data.locationName}`) }),
    });
    check = receivers.get('user:locationCheck');
});

describe('playbackBot: "Route clicks to bot" and a check', () => {
    it('takes the player\'s check, tells its sender, then walks', () => {
        setActivePanel({ getBot: () => bot(true) });
        check({ locationName: 'Loc A' });
        expect(seen).toEqual(['playback:checkIntercepted Loc A', 'walk Loc A']);
        expect(published).toContain('playback:checkIntercepted');   // an undeclared publish is dropped by the app's bus
    });

    it('lets the bot\'s own check through, and every check when it is not ticked', () => {
        setActivePanel({ getBot: () => bot(true) });
        check({ locationName: 'Loc A', fromBot: true });
        setActivePanel({ getBot: () => bot(false) });
        check({ locationName: 'Loc B' });
        expect(seen).toEqual(['on Loc A', 'on Loc B']);
    });

    it('lets the check of a finished visit through, whoever made the visit (LOOPBOT-INTERCEPT-1)', () => {
        setActivePanel({ getBot: () => bot(true) });
        check({ locationName: 'Loc A', fromLoop: true, fromVisit: true });
        check({ locationName: 'Loc B', fromLoop: false, fromVisit: true });
        expect(seen).toEqual(['on Loc A', 'on Loc B']);
    });

    it('takes a check that only says it came from the queue: `fromLoop` is not `fromVisit`', () => {
        setActivePanel({ getBot: () => bot(true) });
        check({ locationName: 'Loc A', fromLoop: true });
        expect(seen).toEqual(['playback:checkIntercepted Loc A', 'walk Loc A']);
    });
});

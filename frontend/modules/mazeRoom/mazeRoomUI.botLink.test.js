/**
 * The Maze Room's "Whole world: Playback Bot ▸" link REOPENS a closed Playback Bot tab, then focuses it
 * (slice maze-panel-bot-link-reopen; ⚖ the maintainer 2026-12-04, "Reopen it").
 *
 * Driven through the REAL `_activatePlaybackBotPanel` on a bare panel, with a fake Golden Layout instance
 * (`getAllContentItems`, as enableModule's own open-tab check reads it) and a fake `window.moduleManagerApi`.
 * The call order is recorded in one log, so "enable THEN activate" is pinned, not just "both happened".
 *
 * Mutants run on mazeRoomUI.js (each red, file restored and `cmp`-checked after):
 *  R1 the enableModule call removed                  → 3 red: closed-tab, disabled-module, failed-enable.
 *  R2 the open-tab check dropped (always enable)     → 1 red: open-tab.
 *  R3 the publish moved before the await             → 3 red: closed-tab, disabled-module, failed-enable (order).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const log = vi.hoisted(() => []);
const bus = vi.hoisted(() => ({
    subscribe() { return () => {}; },
    unsubscribe() {},
    publish(ev, data, from) { log.push(['publish', ev, data, from]); },
}));
vi.mock('../../app/core/eventBus.js', () => ({ default: bus, eventBus: bus }));

const { MazeRoomUI, PLAYBACK_BOT_MODULE, PLAYBACK_BOT_COMPONENT } = await import('./mazeRoomUI.js');

const ACTIVATE = ['publish', 'ui:activatePanel', { panelId: 'playbackBotPanel' }, 'mazeRoom'];

function layoutWith(...componentTypes) {
    return {
        getAllContentItems: () => [
            { isComponent: false },
            ...componentTypes.map((componentType) => ({ isComponent: true, container: { componentType } })),
        ],
    };
}
function manager({ fail = false } = {}) {
    return {
        enableModule: vi.fn(async (id) => {
            await Promise.resolve();
            log.push(['enableModule', id]);
            if (fail) throw new Error('boom');
        }),
    };
}
const bare = () => Object.create(MazeRoomUI.prototype);

beforeEach(() => { log.length = 0; globalThis.window = {}; });
afterEach(() => { delete globalThis.window; vi.restoreAllMocks(); });

describe('the bot link reopens a closed Playback Bot (maze-panel-bot-link-reopen)', () => {
    it('names the Playback Bot module and component', () => {
        expect(PLAYBACK_BOT_MODULE).toBe('playbackBot');
        expect(PLAYBACK_BOT_COMPONENT).toBe('playbackBotPanel');
    });

    it('closed tab (desktop): enableModule("playbackBot") THEN ui:activatePanel', async () => {
        window.goldenLayoutInstance = layoutWith('mazeRoomPanel', 'loopsPanel');
        window.moduleManagerApi = manager();
        await bare()._activatePlaybackBotPanel();
        expect(log).toEqual([['enableModule', 'playbackBot'], ACTIVATE]);
    });

    it('open tab (desktop): ui:activatePanel only, no enableModule', async () => {
        window.goldenLayoutInstance = layoutWith('mazeRoomPanel', 'playbackBotPanel');
        window.moduleManagerApi = manager();
        await bare()._activatePlaybackBotPanel();
        expect(window.moduleManagerApi.enableModule).not.toHaveBeenCalled();
        expect(log).toEqual([ACTIVATE]);
    });

    it('disabled module (no tab, desktop) is the closed case: enableModule loads it, then activate', async () => {
        window.goldenLayoutInstance = layoutWith();
        window.moduleManagerApi = manager();
        await bare()._activatePlaybackBotPanel();
        expect(log).toEqual([['enableModule', 'playbackBot'], ACTIVATE]);
    });

    it('mobile (no Golden Layout): ui:activatePanel only, as Quick Launch does there', async () => {
        window.moduleManagerApi = manager();
        await bare()._activatePlaybackBotPanel();
        expect(window.moduleManagerApi.enableModule).not.toHaveBeenCalled();
        expect(log).toEqual([ACTIVATE]);
    });

    it('a failed enableModule warns and still publishes the activate (no unhandled rejection)', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        window.goldenLayoutInstance = layoutWith();
        window.moduleManagerApi = manager({ fail: true });
        await bare()._activatePlaybackBotPanel();
        expect(log).toEqual([['enableModule', 'playbackBot'], ACTIVATE]);
        expect(warn).toHaveBeenCalled();
    });
});

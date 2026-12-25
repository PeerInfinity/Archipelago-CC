/** The Welcome button shows only where the welcome module is loaded (⚖ the maintainer 2026-12-24). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { installFakePage } from '../miniPanels/fakePage.js';
import { QuickLaunchUI, WELCOME_BUTTON_CLASS, hasWelcome } from './quickLaunchUI.js';

let restore; let saved; let ui;
const show = vi.fn(() => true);
const loadWelcome = () => centralRegistry.registerPublicFunction('welcome', 'show', show);
const button = () => ui.getRootElement().querySelector(`.${WELCOME_BUTTON_CLASS}`);

beforeEach(() => {
    restore = installFakePage();
    window.location = { pathname: '/' }; // the guide links read it
    saved = [centralRegistry.panelComponents, centralRegistry.publicFunctions];
    [centralRegistry.panelComponents, centralRegistry.publicFunctions] = [new Map(), new Map()];
    show.mockClear();
});
afterEach(() => {
    ui?.destroy();
    ui = null;
    [centralRegistry.panelComponents, centralRegistry.publicFunctions] = saved;
    vi.restoreAllMocks();
    restore();
});

it('shows with the module loaded, and opens the card', async () => {
    loadWelcome();
    ui = new QuickLaunchUI(null);
    await ui.render();
    expect(button().hidden).toBe(false);
    button().listeners.click[0]();
    expect(show).toHaveBeenCalledTimes(1);
});

it('is hidden without the module, and asking calls nothing that logs an error', async () => {
    const asked = vi.spyOn(centralRegistry, 'getPublicFunction');
    ui = new QuickLaunchUI(null);
    expect(button().hidden).toBe(true);
    await ui.render();
    expect(button().hidden).toBe(true);
    expect(hasWelcome()).toBe(false);
    expect(asked.mock.calls.filter(([moduleId]) => moduleId === 'welcome')).toEqual([]);
});

it('appears when the module is loaded after the panel was drawn: its `module:stateChanged` redraws', async () => {
    eventBus.registerPublisher('module:stateChanged', 'core');
    ui = new QuickLaunchUI(null);
    await ui.render();
    expect(button().hidden).toBe(true);
    loadWelcome();
    eventBus.publish('module:stateChanged', { moduleId: 'welcome', enabled: true }, 'core');
    await vi.waitFor(() => expect(button().hidden).toBe(false), { timeout: 2000 });
});

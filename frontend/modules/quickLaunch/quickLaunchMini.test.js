import { afterEach, beforeEach, expect, it } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { installFakePage } from '../miniPanels/fakePage.js';
import { MiniSection } from './quickLaunchMini.js';

let restore; let saved;
beforeEach(() => {
    restore = installFakePage();
    saved = [centralRegistry.panelComponents, centralRegistry.publicFunctions];
    [centralRegistry.panelComponents, centralRegistry.publicFunctions] = [new Map(), new Map()];
    centralRegistry.registerPublicFunction('miniPanels', 'getState', () => ({ desktop: false }));
});
afterEach(() => {
    [centralRegistry.panelComponents, centralRegistry.publicFunctions] = saved;
    restore();
});
const note = () => { const s = new MiniSection(); s.render(); return s.element.querySelector('.ql-mini-note').textContent; };

it('on the phone the note names the Mobile Layout panel only where the mode has it', () => {
    expect(note()).toBe('The mini row is part of the desktop layout.');
    centralRegistry.panelComponents.set('mobileLayoutPanel', {});
    expect(note()).toBe('The mini row is part of the desktop layout. On the phone, the Mobile Layout panel sets the mini panels.');
});

/**
 * The page's replay (the Spoiler Test panel's Step button) at a credit's step: its event's step checked it already.
 * The state manager answers a second check with an error, which is right for any other location.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const sm = vi.hoisted(() => ({ checked: [], getStaticData: null, getFullSnapshot: null, checkLocation: null }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: sm }));
vi.mock('../stateManager/stateManagerProxySingleton.js', () => ({ default: sm }));

import { EventProcessor } from './eventProcessor.js';

let processor;
beforeEach(() => {
  sm.checked = [];
  sm.getStaticData = () => ({ locations: new Map([['Lock', {}], ['Lock (near)', { credit_of: 'Lock' }], ['Chest', {}]]) });
  sm.getFullSnapshot = async () => ({ checkedLocations: [...sm.checked] });
  sm.checkLocation = vi.fn(async (name) => {
    if (sm.checked.includes(name)) throw new Error('Location check rejected: already_checked');
    sm.checked.push(name);
    return { success: true };
  });
  processor = new EventProcessor(null, null, null, () => {});
});

it.each(['Lock', 'Lock (near)'])('"%s", checked with its other place: the step passes and sends no check', async (name) => {
  sm.checked = ['Lock', 'Lock (near)'];
  await expect(processor.checkLocationViaEvent(name)).resolves.toBeNull();
  expect(sm.checkLocation).not.toHaveBeenCalled();
});

it('"Lock" not checked yet: it is checked', async () => {
  await expect(processor.checkLocationViaEvent('Lock')).resolves.toEqual({ success: true });
});

it('an ordinary location checked twice is still an error', async () => {
  await processor.checkLocationViaEvent('Chest');
  await expect(processor.checkLocationViaEvent('Chest')).rejects.toThrow('already_checked');
});

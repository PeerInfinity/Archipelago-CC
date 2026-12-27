import { afterEach, describe, expect, it } from 'vitest';
import { defaultClickActions, registerClickAction, resetClickActionsForTests, withInitialValues } from '../regionView/clickActions.js';
import { makeRegionGraphCentreAction } from '../regionGraph/regionGraphCentreAction.js';
import { makeFlashTeleportActions } from '../flashPanel/flashClickActions.js';
import { holdsClickActions } from './clickActionsHeld.js';

afterEach(() => resetClickActionsForTests());

describe('holdsClickActions', () => {
    it('knows the settings again when an action was registered after the panel took its first values', () => {
        const config = defaultClickActions();
        const seeded = (settings) => withInitialValues('regionMap', settings).settings;
        registerClickAction(makeRegionGraphCentreAction(() => null));
        const first = seeded(config);
        for (const action of makeFlashTeleportActions(() => null)) registerClickAction(action);
        const held = seeded(first);
        // As text it fits neither what was expected before nor what is expected now.
        expect(JSON.stringify(held)).not.toBe(JSON.stringify(first));
        expect(JSON.stringify(held)).not.toBe(JSON.stringify(seeded(config)));
        expect(holdsClickActions(held, 'regionMap', config)).toBe(true);
    });

    it('sees another value, a missing action and an empty panel', () => {
        registerClickAction(makeRegionGraphCentreAction(() => null));
        const config = defaultClickActions();
        const held = withInitialValues('regionMap', config).settings;
        expect(holdsClickActions({ ...held, enabled: !held.enabled }, 'regionMap', config)).toBe(false);
        expect(holdsClickActions(config, 'regionMap', config)).toBe(false);
        expect(holdsClickActions(undefined, 'regionMap', config)).toBe(false);
    });
});

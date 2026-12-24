import { describe, expect, it } from 'vitest';
import presets from '../../layout-configs/layout_presets.json' with { type: 'json' };
import { resolveLayoutPresetId } from '../../app/layout/layoutPresetChoice.js';
import { manaOnByDefault } from './index.js';

const boot = (over) => manaOnByDefault(resolveLayoutPresetId({ presets, ...over }));

describe('the Mana line before the player ever switched it', () => {
    it('is on for a player, whatever layout they chose, `full` too', () => {
        expect(boot({})).toBe(true);
        expect(boot({ activeMode: 'loops' })).toBe(true);
        expect(boot({ settingId: 'full' })).toBe(true);
        expect(boot({ search: '?layoutPreset=full' })).toBe(true);
    });
    it('is off where a test mode or automation gets `full` in place of the small layout', () => {
        expect(boot({ activeMode: 'test-substrates' })).toBe(false);
        expect(boot({ webdriver: true })).toBe(false);
    });
});

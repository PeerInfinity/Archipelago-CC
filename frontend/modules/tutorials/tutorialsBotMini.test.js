/**
 * The playback tutorials put the Playback Bot in its mini view (⚖ the maintainer 2026-12-14): exactly these 15
 * tutorials press the full panel's ⤡ Mini button and then bring the Region Graph forward in the middle column, before
 * the bot plays; the guided tour, "settings and the Playback Bot" and the tracker's timer tutorial keep the bot full.
 */
import { describe, expect, it } from 'vitest';
import { TUTORIALS } from './content/index.js';
import { FEATURE_CHECKS } from './content/checks/index.js';
import { MINI_BUTTON_CLASS } from '../playbackBot/miniButton.js';

const MINI_SET = [
    'procgen-sphere-growth', 'procgen-shuffled-spiral', 'procgen-grid-growth', 'procgen-top-down',
    'procgen-to-multiworld', 'procgen-bounce-region-editor', 'procgen-seedling', 'procgen-mixed-world',
    'procgen-loop-mode-jta', 'procgen-loop-mode-everything', 'procgen-cloudberry', 'procgen-loop-mode-cloudberry',
    'seedling-bot', 'seedling-whole-game', 'loops-adventure',
];

function steps(tutorial) {
    const out = [];
    const walk = (blocks) => {
        for (const b of blocks ?? []) {
            if (b.step) out.push(b.step);
            if (b.blocks) walk(b.blocks);
        }
    };
    for (const s of tutorial.sections ?? []) walk(s.blocks);
    return out;
}

const target = (action) => Object.values(action)[0];
const isMiniClick = (action) => action.click && action.click.panel === 'playbackBotPanel'
    && action.click.selector === `.${MINI_BUTTON_CLASS}`;
const isBotPlay = (step) => (step.actions ?? []).some((a) => a.click?.panel === 'playbackBotPanel'
    && /playback-control-bar-button-play$/.test(a.click.selector));

describe('the playback tutorials put the bot in its mini view', () => {
    const all = [...TUTORIALS, ...FEATURE_CHECKS].map((e) => e.tutorial);

    it('exactly the 15 tutorials of the ruling press ⤡ Mini', () => {
        const pressing = all.filter((t) => steps(t).some((s) => (s.actions ?? []).some(isMiniClick))).map((t) => t.id);
        expect(pressing.sort()).toEqual([...MINI_SET].sort());
    });

    it.each(MINI_SET)('%s: one mini step (optional click, then the Region Graph), before the bot first plays', (id) => {
        const list = steps(all.find((t) => t.id === id));
        const miniIdx = list.findIndex((s) => (s.actions ?? []).some(isMiniClick));
        const mini = list[miniIdx];
        expect(list.filter((s) => (s.actions ?? []).some(isMiniClick))).toHaveLength(1);
        expect(mini.actions.map((a) => Object.keys(a)[0])).toEqual(['click', 'activate']);
        expect(target(mini.actions[0]).optional).toBe(true);
        expect(target(mini.actions[1]).panel).toBe('regionGraphPanel');
        expect(mini.text).toContain('**⤡ Mini**');
        expect(mini.text).toContain('**Region Graph**');
        const playIdx = list.findIndex(isBotPlay);
        expect(playIdx).toBeGreaterThan(miniIdx);
        expect(list[playIdx].text).toContain('in the bot\'s mini row');
    });

    it.each(['guided-tour', 'procgen-settings-and-bot', 'tracker-timer'])('%s keeps the bot full (⚖ ruled out)', (id) => {
        const t = all.find((x) => x.id === id);
        expect(steps(t).some((s) => (s.actions ?? []).some(isMiniClick))).toBe(false);
    });
});

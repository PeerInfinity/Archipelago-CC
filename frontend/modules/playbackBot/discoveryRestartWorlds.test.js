/**
 * ⛓ DISCOVERY, FROM THE START (⚖ the maintainer 2026-12-29, 3a7db6e3) — whole games of the real bot in two committed worlds, from what
 * it has found only: rooms without walls, played directly, so every walk works. With the staircases shuffled it gets everything the
 * rules allow, by Restarts; without a Restart it stops early. In the unshuffled maze it plays the same goals with and without one.
 * The item placements are poisoned. The small rooms: `discoveryRestart.test.js`; the real walker: `mazeRoom/mazeBotDiscoveryRestart.test.js`.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { makePlainWorld } from './testkit/adventureWorld.js';
import { PlaybackBotUI, TARGET_SOURCES } from './playbackBotUI.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const preset = (game) => JSON.parse(readFileSync(new URL(`../../presets/${game}/AP_1/AP_1_rules.json`, import.meta.url), 'utf8'));

async function playThrough(game, { restart = true } = {}) {
    const rules = preset(game), world = makePlainWorld(rules, { poisonItems: true });
    const start = world.here, hop = world.staticData.regions.get(start).exits[0], found = new Set([start]);
    const where = new Map([...world.staticData.regions].flatMap(([r, d]) => d.locations.map((l) => [l.name, r])));
    const restarts = [];
    // a rule's answer stands until the next item
    let known = new Map(), at = -1;
    const ruleHolds = (rule) => {
        if (at !== world.checked.length) { known = new Map(); at = world.checked.length; }
        if (!known.has(rule)) known.set(rule, world.ruleHolds(rule));
        return known.get(rule);
    };
    let bot = null;
    const move = (d) => { found.add(d.targetRegion); bot.onRegionMove(d); };
    const go = () => { world.here = hop.connected_region; move({ sourceRegion: start, targetRegion: hop.connected_region, exitName: hop.name }); };
    bot = new PlaybackBotUI({
        getSphereData: () => [], getStaticData: () => world.staticData, getActiveController: () => null, pathFinder: null,
        // every room is played directly: no walker, and of the rules only what the Restart asks
        getRulesJson: () => ({ exporter: rules.exporter, start_regions: rules.start_regions, get regions() { throw new Error('the placements were read'); } }),
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => world.snapshot() },
        getCurrentRegion: () => world.here, isLoopModeActive: () => false,
        publish: (event, d) => {
            const landed = event === 'user:regionMove' ? world.move(d.sourceRegion, d.exitName, d.targetRegion) : world.check(d.locationName, d.regionName);
            if (!landed) throw new Error(`refused: ${JSON.stringify(d)}`);
            if (event === 'user:regionMove') move(d); else bot.onLocationCheck(d);
        },
        discovery: { isActive: () => true, contentSettings: () => ({}), ruleHolds,
            state: () => ({ isRegionDiscovered: (r) => found.has(r), isExitDiscovered: (r) => found.has(r), isLocationDiscovered: (n) => found.has(where.get(n)) }) },
        restart: restart ? () => { restarts.push(world.checked.length); world.here = start; move({ sourceRegion: null, targetRegion: start, exitName: null }); go(); return { mode: 'world', target: start }; } : null,
    });
    go(); // the load's own hop, before Discovery is chosen: the bot does not note it
    bot.setTargetSource(TARGET_SOURCES.discovery);
    void bot.instant();
    for (let i = 0; i < 5000 && !/^(finished|error|blocked)/.test(bot.getStatus()); i += 1) await vi.advanceTimersByTimeAsync(5);
    expect(bot.getStatus()).toMatch(/^finished — nothing reachable left in the discovered area: /);
    return { checked: world.checked, places: where.size, restarts, goals: bot.getDiscoveryGoals(), here: world.here };
}

it('shuffled staircases: everything by Restarts, each with something new after it, and none at the end', async () => {
    const R = await playThrough('seedling_er');
    expect([R.checked.length, R.restarts.length > 0, R.restarts.every((n) => n < R.places)]).toEqual([R.places, true, true]);
    expect(R.goals.filter((g) => g.kind === 'stop')).toHaveLength(1);
}, 60000);

it('shuffled staircases, no Restart: it stops early', async () => {
    const R = await playThrough('seedling_er', { restart: false });
    expect(R.checked.length).toBeLessThan(R.places / 2);
}, 60000);

it('the unshuffled maze: everything without a Restart, the same goals in the same order as with none to take', async () => {
    const R = await playThrough('seedling_playthrough_maze');
    expect([R.checked.length, R.restarts]).toEqual([R.places, []]);
    expect(R.goals).toEqual((await playThrough('seedling_playthrough_maze', { restart: false })).goals);
}, 60000);

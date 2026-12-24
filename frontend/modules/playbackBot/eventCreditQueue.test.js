/**
 * ⛓ NO PLACE OF A GAME-STATE EVENT IS A WALK GOAL — the property, over every committed preset that has such events:
 * no row of the Playback Bot's own queue, nor of its offline twin (`scripts/procgen/routeOrders.js` `rowsOfSphereLog`),
 * is a location with `event_kind: 'game_state'`. An event's credit (`credit_of`, a second place of the same event)
 * carries that kind too, and is checked with its event: as a row it is a walk that waits for a check that never comes.
 *
 * Two sphere logs per preset: the committed one where there is one, and one that lists EVERY location of the slot, so a
 * preset without a committed log is asked too. Each test asserts that its log names credits, or it would pass on nothing.
 *
 * Mutant (reds every row here): either side excludes `gameStateEventsOf`'s names, which skip credits.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { rowsOfSphereLog } from '../../../scripts/procgen/routeOrders.js';
import { PlaybackBotUI } from './playbackBotUI.js';

const PRESETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'presets');
const PLAYER = '1';

/** Every committed rules file that names a credit, with its sphere log's entries (null: none committed). */
const WORLDS = readdirSync(PRESETS, { recursive: true }).map(String).filter((f) => f.endsWith('_rules.json')).sort()
    .flatMap((file) => {
        const text = readFileSync(join(PRESETS, file), 'utf8');
        if (!text.includes('"credit_of"')) return [];
        const log = join(PRESETS, file.replace(/_rules\.json$/, '_sphere_log.jsonl'));
        return [{ file, rules: JSON.parse(text), log: existsSync(log)
            ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : null }];
    });

const listEverything = (regions) => [{ type: 'state_update', sphere_index: '0.1',
    player_data: { [PLAYER]: { sphere_locations: Object.values(regions).flatMap((r) => (r.locations ?? []).map((l) => l.name)) } } }];

const CASES = WORLDS.flatMap(({ file, rules, log }) => {
    const regions = rules.regions[PLAYER];
    return [...(log ? [{ name: `${file}, its committed sphere log`, rules, regions, entries: log }] : []),
        { name: `${file}, a log of every location`, rules, regions, entries: listEverything(regions) }];
});

/** The rows of a sphere log as the page's sphere state hands them to the bot. */
const sphereDataOf = (entries) => entries.filter((e) => e.type === 'state_update').map((e, i) => ({
    sphereIndex: i, fractionalIndex: 0, locations: e.player_data?.[PLAYER]?.sphere_locations ?? [] }));

function botQueue({ rules, regions, entries }) {
    const bot = new PlaybackBotUI({
        getSphereData: () => sphereDataOf(entries),
        getStaticData: () => ({ regions: new Map(Object.entries(regions)) }),
        getRulesJson: () => rules,
        getPlayerId: () => PLAYER,
        getActiveController: () => null,
        pathFinder: { findPathWithExits: () => null },
        stateManagerProxy: null,
    });
    bot._ensureQueueBuilt();
    return { queue: bot._queue.map((q) => q.locationName), leftToGame: bot.getEventState().leftToGame };
}

describe('no place of a game-state event is a walk goal', () => {
    it('a committed sphere log that names credits is among the cases', () => {
        expect(WORLDS.some((w) => w.log?.some((e) => (e.player_data?.[PLAYER]?.sphere_locations ?? [])
            .some((n) => Object.values(w.rules.regions[PLAYER]).some((r) => (r.locations ?? [])
                .some((l) => l.name === n && l.credit_of !== undefined)))))).toBe(true);
    });

    it.each(CASES)('$name', (world) => {
        const byName = new Map(Object.values(world.regions).flatMap((r) => (r.locations ?? []).map((l) => [l.name, l])));
        const listed = [...new Set(sphereDataOf(world.entries).flatMap((e) => e.locations))].filter((n) => byName.has(n));
        const isPlace = (n) => byName.get(n).event_kind === 'game_state';
        expect(listed.filter((n) => byName.get(n).credit_of !== undefined).length).toBeGreaterThan(0);

        const { queue, leftToGame } = botQueue(world);
        const rows = rowsOfSphereLog(world.entries, world.regions, PLAYER).map((r) => r.location);
        expect(queue.filter(isPlace)).toEqual([]);
        expect(rows.filter(isPlace)).toEqual([]);
        // every other listed location is still a row, on both sides
        const others = listed.filter((n) => !isPlace(n)).sort();
        expect(others.length).toBeGreaterThan(0);
        expect([...queue].sort()).toEqual(others);
        expect([...rows].sort()).toEqual(others);
        // the readout names each event once, never a credit
        expect(leftToGame.filter((n) => byName.get(n).credit_of !== undefined)).toEqual([]);
        expect(new Set(leftToGame).size).toBe(leftToGame.length);
    });
});

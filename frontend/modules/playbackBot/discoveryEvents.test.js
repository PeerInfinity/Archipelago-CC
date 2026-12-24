/**
 * ⛓ DISCOVERY AND THE GAME'S EVENTS — the discovery source walks to a found event's place like to any location, but the
 * game's flag collects the event as a LOCAL check: no `user:locationCheck` and no region move, the two things the bot
 * goes on by. The snapshot that holds the place checked is the signal (`onSnapshotUpdated`), for the event's own place
 * and for its credit (`credit_of`), which is checked with it.
 *
 * Mutants: `_publishNextDiscoveryGoal` never records `_pendingBreak` → the "goes on" rows; it records every location →
 * "an ordinary location"; `gameStatePlaceNames` skips credits → the credit row.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

import { PlaceLogic } from '../mazeRoom/mazeLockPlace.testkit.js';
import { gameStatePlaceNames } from '../procgenCore/eventRoute.js';
import { PlaybackBotUI, TARGET_SOURCES } from './playbackBotUI.js';

const ROCK = 'Rock broken';
const CREDIT = 'Rock broken (from the far side)';
const EVENT = { name: ROCK, id: null, event_kind: 'game_state', item: { name: ROCK } };
const PLACES = { [ROCK]: EVENT, [CREDIT]: { ...EVENT, name: CREDIT, credit_of: ROCK }, Chest: { name: 'Chest', id: 1 },
    Urn: { name: 'Urn', id: 2 } };

/** One region whose locations are found, in the order given: the bot's goals come in that order. */
function makeBot(...names) {
    const region = { locations: names.map((n) => PLACES[n]), exits: [] };
    const snapshot = { inventory: {}, checkedLocations: [] };
    const walks = [];
    const quiet = () => {};
    const bot = new PlaybackBotUI({
        getSphereData: () => [],
        getStaticData: () => ({ regions: new Map([['Room', region]]) }),
        // the rules JSON holds the item placements: this source may ask it for a region's substrate only
        getRulesJson: () => ({ get regions() { throw new Error('the discovery source read the rules JSON'); } }),
        getActiveController: () => ({ walkTo: (t) => { walks.push(t.name); return true; }, step: quiet, run: quiet, stop: quiet,
            setRate: quiet, reset: quiet, instant: quiet, getStatus: () => ({}) }),
        getCurrentRegion: () => 'Room',
        pathFinder: { findPathWithExits: () => null },
        stateManagerProxy: { getLatestStateSnapshot: () => snapshot },
        discovery: { isActive: () => true, ruleHolds: () => true, state: () => ({ isRegionDiscovered: () => true,
            isLocationDiscovered: () => true, isExitDiscovered: () => true }) },
    });
    bot.setTargetSource(TARGET_SOURCES.discovery);
    /** A snapshot arrives that holds `checked` too. */
    const snapshotWith = (...checked) => { snapshot.checkedLocations = [...new Set([...snapshot.checkedLocations, ...checked])]; bot.onSnapshotUpdated(); };
    return { bot, walks, snapshotWith };
}
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };

describe('the discovery source and an event the game records', () => {
    it.each([['an event', [ROCK, CREDIT, 'Chest']], ['its credit', [CREDIT, ROCK, 'Chest']]])('%s: recorded → the bot goes on to its next goal, once', async (_n, order) => {
        const { bot, walks, snapshotWith } = makeBot(...order);
        await bot.play();
        expect(walks).toEqual([order[0]]);          // the event is a goal, as before
        snapshotWith(ROCK, CREDIT);                 // one event: both its places are checked together
        await settle();
        expect(walks).toEqual([order[0], 'Chest']);
        snapshotWith();
        snapshotWith();
        await settle();
        expect(walks).toEqual([order[0], 'Chest']);
        expect(bot.isActive()).toBe(true);
    });

    it('the last goal is an event: once it is recorded, the run finishes', async () => {
        const { bot, walks, snapshotWith } = makeBot(ROCK);
        await bot.play();
        snapshotWith(ROCK);
        await settle();
        expect(walks).toEqual([ROCK]);
        expect(bot.isActive()).toBe(false);
        expect(bot.getStatus()).toMatch(/^finished/);
    });

    it('a snapshot without the event changes nothing', async () => {
        const { bot, walks, snapshotWith } = makeBot(ROCK, 'Chest', 'Urn');
        await bot.play();
        snapshotWith('Chest');
        await settle();
        expect(walks).toEqual([ROCK]);
    });

    it('the check and the snapshot both arrive: one next walk, whichever is first', async () => {
        for (const checkFirst of [true, false]) {
            const { bot, walks, snapshotWith } = makeBot(ROCK, 'Chest', 'Urn');
            await bot.play();
            if (checkFirst) bot.onLocationCheck({ locationName: ROCK });
            snapshotWith(ROCK);
            if (!checkFirst) bot.onLocationCheck({ locationName: ROCK });
            await settle();
            expect(walks, `check first: ${checkFirst}`).toEqual([ROCK, 'Chest']);
        }
    });

    it('stopped while it waits: the recorded event starts nothing, and Play goes on from there', async () => {
        const { bot, walks, snapshotWith } = makeBot(ROCK, 'Chest');
        await bot.play();
        bot.stop();
        snapshotWith(ROCK);
        await settle();
        expect(walks).toEqual([ROCK]);
        expect(bot.isActive()).toBe(false);
        await bot.play();
        expect(walks).toEqual([ROCK, 'Chest']);
    });

    // As before this slice: an ordinary location's own check (`user:locationCheck`) moves the bot on. One that only shows
    // up in a snapshot (another client, a server's release) does not.
    it('an ordinary location goes on by its check, not by the snapshot', async () => {
        const { bot, walks, snapshotWith } = makeBot('Chest', 'Urn');
        await bot.play();
        snapshotWith('Chest');
        await settle();
        expect(walks).toEqual(['Chest']);
        bot.onLocationCheck({ locationName: 'Chest' });
        await settle();
        expect(walks).toEqual(['Chest', 'Urn']);
    });
});

describe('the loaded world tells the bot which places are events', () => {
    afterEach(() => vi.restoreAllMocks());

    it('the state manager\'s static data keeps every event place of the Seedling playthrough, credits included', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const doc = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
        const wanted = gameStatePlaceNames(doc.regions['1']);
        const { regions } = new PlaceLogic(doc).staticData;
        expect([...wanted].some((n) => Object.values(doc.regions['1']).some((r) => (r.locations ?? [])
            .some((l) => l.name === n && l.credit_of !== undefined)))).toBe(true);
        expect(gameStatePlaceNames(Object.fromEntries(regions))).toEqual(wanted);
    });
});

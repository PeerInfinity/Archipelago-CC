/**
 * Energetic Memory under a host (⚖ the maintainer 2026-12-21, 6dbfdb3c-4fa6-406f-ba27-bb8f0ee6b9e4): the gain of a
 * reset follows the highest zone COMPLETED in the run, so a new loop in which nothing was played gives nothing.
 * Drives the committed build of the game, without a page.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';

const buildUrl = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;

describe('Energetic Memory: max energy per reset', () => {
    let env;
    let PER_ZONE;
    let ZONE_TRAVEL;
    let travelled;
    const state = () => env.game.GAMESTATE;

    beforeAll(async () => {
        env = await loadJtaEnv(buildUrl);
        PER_ZONE = (await import(/* @vite-ignore */ buildUrl('simulation_constants.js'))).ENERGETIC_MEMORY_MULT;
        ZONE_TRAVEL = (await import(/* @vite-ignore */ buildUrl('zones.js'))).TaskType.Travel;
    });
    beforeEach(() => {
        travelled = 0;
        env.win.pauseGameLoop();
        env.win.setManagedMode(true);
        env.win.initializeHeadless();
        env.win.setInstantMode(true);
        env.win.setTravelTaskCallback(() => { travelled += 1; });
        env.win.grantPerk('Energetic Memory');
    });
    afterAll(() => env.win.pauseGameLoop());

    /** Play the loaded zone until its travel task is done. */
    function crossZone() {
        const before = travelled;
        for (let i = 0; i < 500 && travelled === before; i++) {
            env.win.setEnergy(1e12);
            if (!state().active_task) {
                const open = state().tasks.filter((t) => t.enabled && t.reps < t.task_definition.max_reps);
                env.sim.clickTask(open.find((t) => t.task_definition.type === ZONE_TRAVEL) ?? open[0]);
            }
            env.win.stepTick();
        }
        expect(travelled).toBe(before + 1);
    }
    /** The gain of `n` resets, in zones. */
    function zonesGained(n = 1) {
        const before = state().max_energy;
        for (let i = 0; i < n; i++) env.win.doEnergyReset();
        return Math.round((state().max_energy - before) / PER_ZONE * 1e6) / 1e6;
    }

    it('gives nothing for new loops in which nothing was played', () => {
        expect(zonesGained(3)).toBe(0);
    });
    it('counts a zone left through its travel task', () => {
        env.win.loadZone(0);
        crossZone();
        expect(zonesGained()).toBe(1);
    });
    it('does not count a zone that was only entered', () => {
        env.win.loadZone(8);
        expect(zonesGained()).toBe(0);
    });
    it('does not count a zone the host loads as completed', () => {
        env.win.loadZone(8, { completed: true });
        env.win.loadZone(9);
        expect(zonesGained()).toBe(0);
    });
    it('keeps the highest zone when the player goes back', () => {
        env.win.loadZone(2);
        crossZone();
        env.win.loadZone(0);
        crossZone();
        expect(zonesGained()).toBe(3);
    });
    it('pays a run once when several resets are caught up', () => {
        env.win.loadZone(2);
        crossZone();
        expect(zonesGained(3)).toBe(3);
    });
    it('does not count zones skipped for free at a reset', () => {
        env.win.grantPerk('Minor Time Compression');
        for (const s of state().skills) s.level = 5000;
        zonesGained();
        expect(travelled).toBeGreaterThan(0); // the first zone really is free now
        expect(zonesGained(3)).toBe(0);
    });
    it('keeps the completed zone over a reload in the middle of a run', () => {
        const slots = new Map();
        const stub = globalThis.localStorage;
        globalThis.localStorage = { ...stub, getItem: (k) => slots.get(k) ?? null, setItem: (k, v) => slots.set(k, v) };
        try {
            env.win.loadZone(2);
            crossZone();
            env.win.loadZone(0);
            env.win.saveGame();
            env.win.initializeHeadless();
            expect(state().current_zone + state().perks.size).toBe(0); // a fresh page
            state().start();
            expect(zonesGained()).toBe(3);
        } finally {
            globalThis.localStorage = stub;
        }
    });
    it('clears the completed zone at a prestige', () => {
        env.win.loadZone(2);
        crossZone();
        env.sim.doPrestige();
        env.win.grantPerk('Energetic Memory');
        expect(zonesGained()).toBe(0);
    });
    it('shows the same gain in the summary of the ended run', () => {
        env.win.loadZone(2);
        crossZone();
        env.win.setEnergy(0);
        env.win.stepTick();
        expect(state().is_in_energy_reset).toBe(true);
        expect(state().energy_reset_info.energetic_memory_gain).toBeCloseTo(3 * PER_ZONE, 10);
        expect(zonesGained()).toBe(3);
    });
    it('says in the perk text which zone counts', () => {
        const text = () => env.perks.PERKS[env.perks.PerkType.EnergeticMemory].get_custom_tooltip();
        expect(text()).toContain('highest Zone completed in this run');
        env.win.setManagedMode(false);
        expect(text()).toContain('by the current Zone / 10');
    });
    it('leaves the stand-alone game as it is: the zone the run ended in', () => {
        env.win.setManagedMode(false);
        env.win.loadZone(8);
        expect(zonesGained()).toBe(9);
        expect(zonesGained()).toBe(1);
    });
});

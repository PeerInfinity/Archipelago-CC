/**
 * The path to a checkpoint from what its run has saved (`seedlingCheckpointPath.js`), over the committed playthrough: walks through
 * its real exits, recorded as the recorder does (each arrival in another level, some of them missing).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { wayToCheckpoint } from './seedlingCheckpointPath.js';

const RULES = JSON.parse(readFileSync(fileURLToPath(new URL('../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
const REGIONS = RULES.regions['1'], ROOMS = RULES.preset_sidecars['1'];
const START = 'Menu', HOME = REGIONS.Menu.exits[0].connected_region;
const exitsOf = (r) => REGIONS[r]?.exits ?? [];
const levelOf = (r) => ROOMS[r]?.playable_payload?.level ?? r;
const landsAt = (r, name) => (ROOMS[r]?.playable_payload?.exits ?? []).find((e) => e.exitName === name || e.exit_id === name)?.targetExitId ?? null;
/** The shortest way over all exits: the app's search without its rules. */
function wayBetween(from, to) {
    const by = new Map([[from, null]]);
    for (const at of by.keys()) {
        if (at === to) break;
        for (const e of exitsOf(at)) if (!by.has(e.connected_region)) by.set(e.connected_region, { sourceRegion: at, targetRegion: e.connected_region, exitName: e.name });
    }
    if (!by.has(to)) return null;
    const steps = [];
    for (let s = by.get(to); s; s = by.get(s.sourceRegion)) steps.unshift(s);
    return steps;
}
const world = { start: START, home: HOME, exitsOf, landsAt, levelOf, wayBetween };
const random = (seed) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

/** `length` steps from the start, by any exit; `restartAt`: there the player is put back to the start. */
function walk(rnd, length, restartAt = -1) {
    let steps = [], at = START;
    const all = [];
    for (let i = 0; i < length; i++) {
        if (i === restartAt) { at = START; steps = []; }
        const exits = exitsOf(at).filter((e) => exitsOf(e.connected_region).length);
        const e = exits[Math.floor(rnd() * exits.length)];
        const step = { sourceRegion: at, targetRegion: e.connected_region, exitName: e.name };
        at = e.connected_region;
        steps = [...steps, step];
        all.push({ step, way: steps });
    }
    return all;
}
/** The record of an arrival, as the recorder writes it: `exit_id` the exit on the other side, where there is one. */
const recordOf = ({ sourceRegion, targetRegion, exitName }, named = true) => ({ ap: { regionId: targetRegion,
    arrivedFrom: { exit_id: landsAt(sourceRegion, exitName) ?? exitName, source_region: sourceRegion, ...(named ? { source_exit: exitName } : {}) } } });
function valid(path, end) {
    let at = START;
    for (const s of path) {
        expect(s.sourceRegion).toBe(at);
        expect(exitsOf(at).some((e) => e.name === s.exitName && e.connected_region === s.targetRegion)).toBe(true);
        at = s.targetRegion;
    }
    expect(at).toBe(end);
}
const levelChange = ({ step }) => levelOf(step.sourceRegion) !== levelOf(step.targetRegion) && step.sourceRegion !== START;

describe('the way to a checkpoint', () => {
    it('every arrival saved: the very way that was walked', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const all = walk(random(seed), 40);
            expect(wayToCheckpoint(all.map((x) => recordOf(x.step)), world)).toEqual(all.at(-1).way);
        }
    });

    it('two exits there, and the record tells neither: the app\'s search chooses, by what is open; the first is not guessed', () => {
        const open = { sourceRegion: 'A', targetRegion: 'C', exitName: 'open' };
        const small = { start: 'A', levelOf: (r) => r, landsAt: () => null, exitsOf: (r) => (r === 'A' ? [{ name: 'shut', connected_region: 'C' }, { name: 'open', connected_region: 'C' }] : []),
            wayBetween: () => [open] };
        expect(wayToCheckpoint([{ ap: { regionId: 'C', arrivedFrom: { source_region: 'A', exit_id: 'x' } } }], small)).toEqual([open]);
    });

    it('without the exit\'s own name: the same regions, and the exit that lands where the record says', () => {
        let several = 0;
        for (let seed = 1; seed <= 20; seed++) {
            const all = walk(random(seed), 40);
            const path = wayToCheckpoint(all.map((x) => recordOf(x.step, false)), world);
            expect(path.map((s) => s.targetRegion)).toEqual(all.at(-1).way.map((s) => s.targetRegion));
            path.forEach((s, i) => expect(landsAt(s.sourceRegion, s.exitName)).toBe(landsAt(s.sourceRegion, all[i].step.exitName)));
            several += all.filter(({ step }) => exitsOf(step.sourceRegion).filter((e) => e.connected_region === step.targetRegion).length > 1).length;
        }
        expect(several).toBeGreaterThan(0);
    });

    it('moves inside a level aren\'t saved, and arrivals are missing: each checkpoint still has a valid way that ends in it', () => {
        let filled = 0;
        for (let seed = 1; seed <= 20; seed++) {
            const rnd = random(seed), all = walk(rnd, 60).filter((x) => levelChange(x) && rnd() < 0.7);
            for (let k = 1; k <= all.length; k++) {
                const path = wayToCheckpoint(all.slice(0, k).map((x) => recordOf(x.step)), world);
                valid(path, all[k - 1].step.targetRegion);
                // what was saved is in it, in order
                let i = -1;
                for (const { step } of all.slice(0, k)) if (path.length >= k) { const at = path.findIndex((s, j) => j > i && s.exitName === step.exitName && s.sourceRegion === step.sourceRegion); if (at >= 0) i = at; }
                expect(path.at(-1)).toEqual(all[k - 1].step);
                filled += path.length > k ? 1 : 0;
            }
        }
        expect(filled).toBeGreaterThan(0);
    });

    it('a pit that is taken on arrival: Level 84 has no checkpoint of its own, and the way names the pit that was fallen through', () => {
        const above = 'level_83', below = 'level_85', landing = exitsOf(above).find((e) => levelOf(e.connected_region) === 84).connected_region;
        const pits = exitsOf(landing).filter((e) => e.connected_region === below).map((e) => ({ sourceRegion: landing, targetRegion: below, exitName: e.name }));
        expect(pits.length).toBeGreaterThan(1);
        const door = Object.keys(REGIONS).flatMap((r) => exitsOf(r).filter((e) => e.connected_region === above && r !== above).map((e) => ({ sourceRegion: r, targetRegion: above, exitName: e.name })))[0];
        for (const pit of pits) for (const named of [true, false]) {
            const path = wayToCheckpoint([recordOf(door, named), recordOf(pit, named)], world);
            valid(path, below);
            expect(path.at(-1)).toEqual(pit);
        }
    });

    it('a Restart in between: the way begins anew at the start of the game', () => {
        let seen = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const all = walk(random(seed), 30, 15), before = all[14].step.targetRegion, first = all.findIndex((x, i) => i > 15 && levelChange(x));
            if (first < 0 || levelOf(before) === levelOf(HOME) || all[first].step.sourceRegion !== HOME) continue;
            seen++;
            const saved = all.filter((x, i) => (i < 15 || i >= first) && levelChange(x));
            const path = wayToCheckpoint(saved.filter((x) => all.indexOf(x) <= first).map((x) => recordOf(x.step)), world);
            expect(path).toEqual([{ sourceRegion: START, targetRegion: HOME, exitName: exitsOf(START)[0].name }, all[first].step]);
        }
        expect(seen).toBeGreaterThan(0);
    });

    it('a gap without a way: the shortest way from the start; none there either: no path, until an arrival that can be reached', () => {
        const all = walk(random(3), 12).filter(levelChange), last = all.at(-1).step, records = all.map((x) => recordOf(x.step));
        const cut = { ...world, wayBetween: (a, b) => (a === START ? wayBetween(a, b) : null) };
        const path = wayToCheckpoint([recordOf({ sourceRegion: 'nowhere', targetRegion: all[0].step.targetRegion, exitName: 'x' }), ...records], cut);
        valid(path, last.targetRegion);
        expect(wayToCheckpoint(records, { ...world, wayBetween: () => null })).toBeNull();
        const missing = { ap: { regionId: 'an island', arrivedFrom: null } };
        expect(wayToCheckpoint([...records, missing], world)).toBeNull();
        valid(wayToCheckpoint([missing, ...records], world), last.targetRegion);
    });
});

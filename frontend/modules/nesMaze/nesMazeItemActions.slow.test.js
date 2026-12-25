/**
 * Recordings of the Seedling levels with item actions, made in the NES view (nes-recordings; ⚖ the maintainer 2026-12-25, d9a18e04).
 *
 * The pad's Select goes by an action's number in the whole world, the ROM's report of an input by its place in the ROOM's list. In a small
 * world the two are the same; here one room is taken for every list where they differ, and each of its actions is used by hand.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { useEntry } from '../mazeRoom/mazeKeys.js';
import { step } from '../mazeRoom/mazeRoomEngine.js';
import { playthroughRules } from '../nesRom/sharedWorld.harness.testkit.js';
import { closeRigs, makeRig, withMana } from './loopModeRig.testkit.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const rules = withMana(playthroughRules()), side = rules.preset_sidecars['1'], regions = rules.regions['1'];
const held = Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal' && n !== 'Victory').map((n) => [n, 2]));
const actionsOf = (region) => Object.keys(side[region].playable_payload?.action_lib ?? {}).sort();
const ALL = [...new Set(Object.keys(side).flatMap(actionsOf))].sort();
/** One region for each list of actions whose places differ from the actions' numbers in the world. */
const ROOMS = [...new Map(Object.keys(side).map((r) => [actionsOf(r), r]).filter(([list]) => list.some((a, i) => ALL[i] !== a)).map(([list, r]) => [list.join(', '), r]).reverse())];

/** One input by hand: `use:<action>` marks the action with Select and presses A; `.` marks the wait. */
async function press(r, what) {
    const { p } = r, id = what.startsWith('use:') ? what.slice(4) : null;
    if (!p._nesView) {
        if (id) { p._pressEntry(useEntry(id)); await r.run(20); } else await r.key(what);
        return;
    }
    if (id || what === '.') {
        const m = p._nesView.release.layout.debug_mirror, want = (id ? ALL.indexOf(id) : ALL.length) + 1, shift = { key: 'Shift', preventDefault() {}, stopPropagation() {} };
        const marked = () => r.session().emu.readMem(m.space, Number(m.offset) + Number(m.fields.sel_action));
        for (let i = 0; i < 9 && marked() !== want; i++) { p._handleKeydown(shift); await r.run(60); p._nesView.handleKey(shift, false); await r.run(150); }
        expect(marked()).toBe(want);
        await r.key('.');
        return;
    }
    await r.key(what);
}
/** The shortest way of moves to `cell` by the maze's own engine, or null. */
function wayTo(p, cell) {
    const ev = p._currentRuleEvaluator(), opts = ev ? { evaluateRule: ev } : undefined, inv = p.externalInventory ?? undefined;
    const key = (s) => JSON.stringify([s.player_pos, s.facing, s.blocks, s.broken, s.latched, s.pullArmed]);
    const seen = new Set([key(p.state)]), todo = [[p.state, '']];
    for (let i = 0; i < todo.length && i < 20000; i++) {
        for (const d of 'NESW') {
            const next = step(p.world, todo[i][0], d, inv, opts);
            if (!next) continue;
            const path = `${todo[i][1]}${d}`, here = `${next.player_pos.x},${next.player_pos.y}`;
            if (here === cell) return [...path];
            if (!seen.has(key(next))) { seen.add(key(next)); todo.push([next, path]); }
        }
    }
    return null;
}
/** `region` entered in `view` with a Record block that leaves by `exit`. */
async function enter(view, region, exit) {
    const r = await makeRig(rules, { view, start: region, held });
    r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'nes-actions' };
    await r.enter(region);
    if (exit) r.queue([[exit.from, exit.to, exit.name]], 'record');
    await r.run(400);
    r.recording = () => {
        const { recordedAt: _when, ...rec } = structuredClone(r.ls._lookupBoundRecording(r.ls.blockNameOf(region), 1) ?? {});
        return rec;
    };
    return r;
}
/** The ways out of the level `world` is, `{ from, to, name, cell }`. */
const waysOut = (world, region) => [...world.exits.values()].filter((e) => side[e.targetRegion] && !(world.sharedWorld?.regions ?? [region]).includes(e.targetRegion)).map((e) => {
    const name = e.exitName ?? e.exit_id;
    return { from: Object.keys(regions).find((r) => (regions[r].exits ?? []).some((x) => x.name === name && x.connected_region === e.targetRegion)), to: e.targetRegion, name, cell: `${e.x},${e.y}` };
}).filter((e) => e.from);

describe('every item action of a room, by hand: the same recording as in the JS view, and it plays', () => {
    it('there are such rooms', () => {
        expect(ROOMS.length).toBeGreaterThan(1);
    });
    it.each(ROOMS)('%s (%s)', async (names, region) => {
        const keys = names.split(', ').flatMap((id) => [`use:${id}`, 'tE', `use:${id}`, 'tS', '.', `use:${id}`]);
        const level = region.split('__')[0], starts = [region, ...Object.keys(side).filter((r) => r !== region && r.split('__')[0] === level)];
        let js = null, from = null, exit = null, all = null;
        for (const start of starts) {
            const look = await enter('js', start, null), outs = waysOut(look.p.world, start);
            for (const k of keys) await press(look, k);
            const found = outs.map((e) => [e, wayTo(look.p, e.cell)]).find(([, way]) => way);
            look.close();
            if (!found) continue;
            [exit, all] = [found[0], [...keys, ...found[1]]];
            const r = await enter('js', start, exit);
            for (const k of all) await press(r, k);
            await r.run(400);
            const rec = r.recording();
            r.close();
            _testOnly_clearAll();
            if (rec.actions) { js = rec; from = start; break; }
        }
        expect(js).not.toBeNull();
        expect([...new Set(js.actions.filter((a) => a.actionType === 'use').map((a) => a.actionId))].sort()).toEqual(names.split(', '));
        const r = await enter('nes', from, exit);
        for (const k of all) await press(r, k);
        await r.run(600);
        expect(r.errors).toEqual([]);
        expect(r.recording()).toEqual(js);

        // the JS view's recording and this one are the same: it plays in both views, and ends the same
        const ends = []; // the steps paid, by region: XP makes them cheaper from loop to loop
        for (const view of ['js', 'nes']) {
            r.view = view;
            r.ls.restartFromStart({ autoStart: true });
            r.log.length = 0;
            await r.run(400 * all.length + 6000);
            ends.push([r.log.filter((l) => l.startsWith('PAY')).map((l) => l.split(' xp ')[1]), r.gs.getCurrentRegion(), r.p.message.startsWith('Replay'), !!r.p._nesView, r.errors]);
        }
        expect(ends[0][0].length).toBeGreaterThan(0);
        expect(ends[1]).toEqual([...ends[0].slice(0, 3), true, []]);
        expect([ends[0][1], ends[0][2], ends[0][3]]).toEqual([exit.to, false, false]);
    });
});

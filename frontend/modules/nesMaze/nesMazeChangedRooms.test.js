/**
 * lab-nes-changed-rooms (⚖ the maintainer 2026-12-24, 70f7bc50): the NES view plays the rooms changed in the maze lab, and what a
 * player reads and where they stand when the NES can't play one. The real lab door, maze panel, NES view, build, ROM and Loops queue
 * (`loopModeRig.testkit.js`); the lab's page is `labVisit.testkit.js`.
 *
 * Mutant: a ROM built from the loaded rules turns the walks, the two sentences and every refusal here red.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { packsBaseUrl } from '../contentPacks/contentPacks.js';

const lab = vi.hoisted(() => ({ ops: [], close: null }));
vi.mock('../mazeRoom/mazeLoadedRoomDoor.js', async (original) => ({
    ...await original(),
    pressEditInLab: async (panel, { onDone }) => {
        const { openInLab } = await import('../mazeRoom/labVisit.testkit.js');
        lab.close = openInLab(panel, lab.ops, onDone);
        return { ok: true, text: '' };
    },
}));
/** `at.build(n)`: the n-th build has its rules now and is under way; `at.release`: the build waits for the engine, before it takes them. */
const at = vi.hoisted(() => ({ release: null, build: null, builds: 0, rel: null, artIo: null }));
vi.mock('./nesMazeRom.js', async (original) => {
    const real = await original();
    return {
        ...real,
        fetchEngineRelease: async () => { await at.release?.(); return at.rel; },
        buildNesRom: async (o) => { at.builds += 1; await at.build?.(at.builds); return real.buildNesRom({ ...o, artIo: at.artIo }); },
    };
});
const { closeRigs, makeRig, paid, rooms: rigRooms, seq, withMana } = await import('./loopModeRig.testkit.js');
const { changedText, labRoundTrip, rulesWithChangedRooms } = await import('../mazeRoom/mazeLoadedRoomDoor.js');
const { laneFrom } = await import('../mazeRoom/mazeMechanisms.js');
const { deserializeMazeWorldWithKinds } = await import('../mazeRoom/mazeTileKinds.js');
const { crossGateRules } = await import('../mazeRoom/crossGateWorld.testkit.js');
const { FROM_LAB_TEXT } = await import('../mazeRoom/mazeRoomUI.js');

at.rel = loadEngineRelease();
at.artIo = {
    base: packsBaseUrl(),
    readJson: async (url) => JSON.parse(readFileSync(new URL(url), 'utf8')),
    decode: async (url) => { const { width, height, rgba } = decodePng(readFileSync(new URL(url)), url); return { width, height, rgba }; },
};
afterEach(() => { closeRigs(); Object.assign(at, { release: null, build: null, builds: 0 }); });

const HAS = ' It has your changes from the maze lab.';
const AFTER = (room) => `You changed "${room}" after this ROM was built. Press Build ROM to play it.`;
const tile = (x, y, t) => ({ op: 'setTile', x, y, tile: t });
const erase = (x, y) => ({ op: 'clearEntity', x, y, thingsFirst: true });

/** The rig's rooms as the lab takes them: in the form a generated world has. */
function rooms(o) {
    const rules = rigRooms(o);
    for (const [name, s] of Object.entries(rules.preset_sidecars['1'])) {
        for (const e of s.playable_payload.exits) e.side = e.x === 8 ? 'E' : 'S';
        s.playable_payload = labRoundTrip(name, s.playable_payload);
    }
    return rules;
}
/** `rooms()` with a wall across `room`: what is behind it is out of reach until the lab opens it. */
function walled(rules = rooms(), room = 'A') {
    const { tiles, width } = rules.preset_sidecars['1'][room].playable_payload;
    for (const y of [1, 2, 3]) tiles[y * width + 5] = 1;
    return rules;
}
const OPEN = tile(5, 2, 'floor');
async function rig(rules = walled(), o = {}) {
    const R = await makeRig(rules, { view: 'js', ownBuild: true, ...o });
    await R.enter('A');
    R.change = async (...ops) => { lab.ops = ops; await R.p._editInLab(); const r = lab.close(); expect(r.ok, r.why).toBe(true); return r; };
    /** The next region: the room is loaded in the view the setting says. */
    R.next = async (view, region = R.p.currentRegionId) => { R.view = view; await R.enter(region); };
    R.changedLine = () => R.p._nesView.changedEl.textContent;
    return R;
}
/** The Playback Bot's walk, or ▶. */
const walkTo = (R, target) => { const c = R.p.getPlaybackController(); c.walkTo(target); c.play(); };
const keys = async (R, s) => { const out = []; for (const k of seq(s)) { await R.key(k); out.push(R.where()); } return out; };
const bytes = (o) => JSON.stringify(o);
const romBytes = (R) => Buffer.from(R.p._nesView.rom.bytes).toString('base64');

describe('a changed room plays the same in both views', () => {
    const rnd = (n) => { let a = 9; return Array.from({ length: n }, () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return 'EEENSW.'[(a >> 16) % 7]; }).join(' '); };
    const BUTTON = { op: 'setMechButton', x: 2, y: 1, latch: false, signal: 'sig' };
    it.each([
        ['a way opened', [OPEN], 'E E E E E E E E'],
        ['a wall in the way', [OPEN, tile(3, 2, 'wall')], 'E E E S E N E E E'],
        ['a one-way step', [OPEN, { op: 'setEntryGate', x: 3, y: 2, dir: 'W', gate: null }], 'E E W E E E W W'],
        ['a block to push', [OPEN, { op: 'setBlock', x: 3, y: 2 }], 'E E E E E E W'],
        ['a door and its button, a lock and an entrance', [OPEN, BUTTON, { op: 'setSignalDoor', x: 3, y: 2, signal: 'sig' },
            { op: 'setRuleLock', x: 4, y: 2, rule: { rule: 'Has', args: { item_name: 'Gem' } } }, { op: 'setEntrance', x: 1, y: 3 }], 'N N E W S E E E E E E'],
    ])('%s: by hand, then at random', async (_n, ops, walk) => {
        const ways = [];
        for (const view of ['js', 'nes']) {
            const R = await rig();
            await R.change(...ops);
            await R.next(view);
            expect(!!R.session()).toBe(view === 'nes');
            ways.push(await keys(R, `${walk} ${rnd(40)}`));
            expect(R.errors).toEqual([]);
            R.close();
        }
        expect(ways[1]).toEqual(ways[0]);
        expect(new Set(ways[0]).size).toBeGreaterThan(5);
    }, 60000);
});

describe('which rooms a ROM has, and what is said', () => {
    it('two rooms, one of them changed twice: the last state of both; the loaded rules stay byte for byte', async () => {
        const rules = walled(), before = bytes(rules);
        const R = await rig(rules);
        await R.change(tile(2, 2, 'wall'));
        await R.change(tile(2, 2, 'floor'), OPEN);
        await R.next('js', 'B');
        await R.change(tile(4, 2, 'wall'));
        await R.next('nes', 'A');
        const { input } = R.p._nesView.rom.built.packed;
        const wallAt = (room, x, y) => input.rooms.get(room).tiles[y * 9 + x];
        expect([wallAt('A', 2, 2), wallAt('A', 5, 2), wallAt('B', 4, 2)]).toEqual([0, 0, 1]);
        expect(R.p._nesView.message).toMatch(/^Built \S+\.nes \(.*, rom_id 0x[0-9a-f]{8}\)\. It has your changes from the maze lab\.$/);
        expect(bytes(rules)).toBe(before);
    });

    it('nothing changed, or put back as it was loaded: the loaded world\'s ROM byte for byte, and not a word', async () => {
        const R = await rig();
        await R.next('nes');
        const loaded = romBytes(R), said = R.p._nesView.message;
        expect(said).not.toContain('maze lab');
        await R.next('js');
        await R.change(OPEN);
        await R.next('nes');
        expect(romBytes(R)).not.toBe(loaded);
        await R.next('js');
        await R.change(tile(5, 2, 'wall'));
        await R.next('nes');
        expect([romBytes(R), R.p._nesView.message]).toEqual([loaded, said]);
        R.close();
        const again = await rig(); // the world loaded again: its room objects are new ones
        await again.next('nes');
        expect(romBytes(again)).toBe(loaded);
    });

    it('CLOSE while a ROM runs: nothing is built, the line names the room changed last, and Build ROM plays it', async () => {
        const R = await rig();
        lab.ops = [OPEN];
        await R.p._editInLab();
        const closeA = lab.close;
        await R.next('nes');
        const { _nesView: view } = R.p, { session } = view;
        expect(R.changedLine()).toBe('');
        closeA();
        expect([view.session, R.changedLine(), R.p._labText]).toEqual([session, AFTER('A'), changedText('A')]);
        lab.ops = [tile(2, 2, 'wall')];
        R.p.currentRegionId = 'B'; // the same room object, as another region of it would name it
        R.p.world = R.p._worldsInPlay()[1];
        await R.p._editInLab();
        lab.close();
        expect(R.changedLine()).toBe(AFTER('B'));
        R.p.currentRegionId = 'A';
        R.p.world = R.p._worldsInPlay()[0];
        const built = view.buildRom();
        expect(R.changedLine()).toBe('');
        await built;
        await R.run(1500);
        expect([R.changedLine(), view.message.endsWith(HAS)]).toEqual(['', true]);
        expect((await keys(R, 'E E E E E')).at(-1)).toBe('A 6,2');
    });

    it.each([['release', 'before the build takes the rooms: they are in this ROM, no line', false], ['build', 'after it: the line, once the ROM is there', true]])(
        'CLOSE during a build, %s', async (step, _what, late) => {
            const R = await rig();
            lab.ops = [OPEN];
            await R.p._editInLab();
            at[step] = () => { at[step] = null; lab.close(); expect(R.changedLine()).toBe(''); };
            await R.next('nes');
            expect(at[step]).toBeNull();
            expect([R.changedLine(), R.p._nesView.message.endsWith(HAS)]).toEqual([late ? AFTER('A') : '', !late]);
            expect((await keys(R, 'E E E E E')).at(-1)).toBe(late ? 'A 4,2' : 'A 6,2');
        });

    it('only rooms in play, opened from these very rules and for this player', async () => {
        const rules = walled(), R = await rig(rules);
        await R.change(OPEN);
        const worlds = R.p._worldsInPlay();
        expect(rulesWithChangedRooms(rules, '1', worlds)).not.toBe(rules);
        const other = structuredClone(rules);
        expect(rulesWithChangedRooms(other, '1', worlds)).toBe(other);
        expect(rulesWithChangedRooms(rules, '2', worlds)).toBe(rules);
        expect(rulesWithChangedRooms(rules, '1', [{}])).toBe(rules);
    });

    it('a room another region carries: the change goes to the carrier\'s entry, which keeps its shared world', async () => {
        const rules = walled(), side = rules.preset_sidecars['1'];
        side.A.shared_world = 'level';
        side.A2 = { substrate: 'maze', shared_world: 'level' };
        const R = await rig(rules);
        R.p.currentRegionId = 'A2';
        await R.change(OPEN);
        const own = rulesWithChangedRooms(rules, '1', R.p._worldsInPlay()).preset_sidecars['1'];
        expect([own.A.shared_world, own.A.playable_payload.tiles[2 * 9 + 5], own.A2]).toEqual(['level', 0, side.A2]);
    });

    it('a level that several regions share is only shown by the lab: nothing can be changed there', async () => {
        const R = await rig(crossGateRules());
        await expect(R.change(tile(2, 2, 'wall'))).rejects.toThrow(/the lab (refused|did not open)/);
    });
});

/** Every kind of edit the NES can't play and the lab can take out again: what puts it in, what takes it out, the reason. */
const world = deserializeMazeWorldWithKinds(walled().preset_sidecars['1'].A.playable_payload);
const BUTTON = { op: 'setMechButton', x: 1, y: 3, latch: false, signal: 'sig' };
const REFUSED = {
    'a pulser': [[BUTTON, { op: 'setPulser', x: 2, y: 4, signal: 'sig', reach: ['2,3'] }], [erase(2, 4), erase(1, 3)], ': room A uses pulsers'],
    'a one-sided lock': [[{ op: 'setSidedLock', x: 2, y: 3, side: 'N', item: 'Gem' }], [erase(2, 3)], ': room A uses obstacle:event_local'],
    'an arrow trap in a wall': [[BUTTON, { op: 'setArrowTrap', x: 2, y: 4, signal: 'sig', fires: 'while_active', lane: laneFrom(world, 2, 4, 'N') }],
        [erase(2, 4), erase(1, 3)], ': room A uses arrow_traps:cell'],
    'an exit': [[{ op: 'setExit', x: 2, y: 3 }], [{ op: 'clearExit', x: 2, y: 3 }], ' (exit A/exit_0 leads nowhere)'],
    'a moving hazard': [[{ op: 'setMovingHazard', x: 2, y: 3, shape: 'linear', length: 2, dir: 'E' }], [erase(2, 3)], ': room A uses hazards'],
    'a trap that pulls you off an item': [[{ op: 'setPull', x: 4, y: 1, item: 'Gem' }], [erase(4, 1)], ': room A uses pulls:cell'],
    'a trap that pulls beside a block': [[{ op: 'setPull', x: 1, y: 3, item: 'Gem' }, { op: 'setBlock', x: 6, y: 2 }], [erase(6, 2)], ': room A uses pulls:room'],
    'two traps that pull for different items': [[{ op: 'setPull', x: 1, y: 3, item: 'Gem' }, { op: 'setPull', x: 7, y: 1, item: 'Other' }], [erase(7, 1)], ': room A uses pulls:two_gates'],
    'a wall on a check': [[erase(3, 1), tile(3, 1, 'wall')], [tile(3, 1, 'floor')], ' (AP location Spot in A (region A) has no cell in any room)'],
};
const notice = (why, from = FROM_LAB_TEXT) => `NES view unavailable${why}; showing the JS view.${from ? ` ${from}` : ''}`;

describe('a room the NES can\'t play', () => {
    it('the added sentence is the approved one', () => expect(FROM_LAB_TEXT).toBe('This comes from your changes in the maze lab.'));

    it.each(Object.entries(REFUSED))('%s: the JS view and the reason, at a region load and after Build ROM; taken out again, the NES view is back', async (_n, [ops, back, why]) => {
        const R = await rig();
        await R.next('nes');
        const view = R.p._nesView;
        await R.change(...ops);
        await view.buildRom();
        expect([R.p._nesView, R.p._nesNotice, R.where()]).toEqual([null, notice(why), 'A 1,2']);
        await R.next('nes');
        expect([R.p._nesView, R.p._nesNotice]).toEqual([null, notice(why)]);
        await R.change(...back);
        expect(R.p._nesView).toBeNull();
        await R.next('nes');
        expect([!!R.session(), R.p._nesNotice]).toEqual([true, null]);
        expect(R.errors).toEqual([]);
    });

    it('a trap that pulls beside an exit doesn\'t reach it, and the lab lets nobody add the exit: the NES view plays the room', async () => {
        const R = await rig(), pull = { op: 'setPull', x: 7, y: 2, item: 'Gem' };
        await expect(R.change(pull, { op: 'togglePull', x: 8, y: 2, of: '7,2' })).rejects.toThrow(/A trap can't pull you in from an exit/);
        lab.close();
        await R.change(pull);
        await R.next('nes');
        expect([!!R.session(), R.p._nesNotice]).toEqual([true, null]);
    });

    it('rocks for the same action, with different items in two rooms: the reason, and the NES view is back once one is erased', async () => {
        const rock = (item) => ({ op: 'setStruck', x: 2, y: 3, feature: 'rock', action: 'strike_1', item, key: null });
        const R = await rig();
        await R.change(rock('Gem'));
        await R.next('js', 'B');
        await R.change(rock('Other'));
        await R.next('nes');
        expect([R.p._nesView, R.p._nesNotice]).toEqual([null, notice(' (action strike_1 needs different items in different rooms (B))')]);
        await R.change(erase(2, 3));
        await R.next('nes');
        expect([!!R.session(), R.p._nesNotice]).toEqual([true, null]);
    });

    it('a world the NES can\'t play as it was loaded: today\'s line, whatever was changed', async () => {
        for (const ops of [[OPEN], REFUSED['a pulser'][0]]) {
            const rules = walled();
            rules.regions['1'].B.locations.push({ name: 'Nowhere', id: 2, item: { name: 'Gem', player: 1 } });
            const R = await rig(rules);
            await R.change(...ops);
            await R.next('nes');
            expect(R.p._nesNotice).toMatch(/^NES view unavailable.*; showing the JS view\.$/);
            R.close();
        }
    });

    it('while it is tried without the changes, the view is still building; a world loaded meanwhile is the one built', async () => {
        const R = await rig();
        await R.change(...REFUSED['a pulser'][0]);
        const seen = [], fresh = rooms();
        at.build = (n) => {
            seen.push([n, R.p._nesView.building, R.p._nesNotice]);
            if (n === 2) R.p._nesView.rulesPayload = { rawJsonData: fresh };
        };
        await R.next('nes');
        expect(seen).toEqual([[1, true, null], [2, true, null], [3, true, null]]);
        expect([!!R.session(), R.p._nesNotice, R.p._nesView.lastRefusal]).toEqual([true, null, null]);
    });

    it('the panel closes while it is tried without them: nothing is said or started', async () => {
        const R = await rig();
        await R.change(...REFUSED['a pulser'][0]);
        at.build = (n) => { if (n === 2) R.p._closeNesView(); };
        await R.next('nes');
        const view = R.views.at(-1);
        expect([view.session, view.lastRefusal, R.p._nesNotice]).toEqual([null, null, null]);
    });

    it('nothing runs on the closed view, and a walk that waited for the build is told once and goes on in the JS view', async () => {
        const R = await rig();
        await R.change(OPEN);
        await R.next('nes');
        await R.change(...REFUSED['a pulser'][0]);
        const view = R.p._nesView, told = vi.spyOn(R.p._visualizer._romWalk, 'consoleBuilt'), after = [];
        let gone = false;
        for (const f of ['_renderStatus', '_say', 'start', 'follow']) {
            const real = view[f];
            view[f] = function spied(...a) { if (gone) after.push(f); return real.apply(this, a); };
        }
        const { destroy } = view;
        view.destroy = function closed() { destroy.call(this); gone = true; };
        at.build = () => { at.build = null; walkTo(R, { kind: 'exit', name: 'A -> B' }); };
        await view.buildRom();
        expect([R.p._nesView, told.mock.calls.length]).toEqual([null, 1]);
        await R.run(6000);
        expect([R.p.currentRegionId, after]).toEqual(['B', []]);
    });
});

describe('where the player stands', () => {
    /** A Bot walk on the ROM pushes a block out of its room's start: the panel's own room has it moved too. */
    const pushed = async (loop) => {
        const rules = loop ? withMana(rooms()) : rooms();
        const R = await rig(rules);
        await R.change({ op: 'setBlock', x: 2, y: 2 }, tile(1, 1, 'wall'), tile(1, 3, 'wall'), tile(5, 1, 'wall'), tile(5, 3, 'wall'));
        await R.next('nes');
        if (loop) { R.queue([['A', 'B'], ['B', 'D']], 'manual', { mana: 1e6 }); await R.run(400); }
        walkTo(R, { kind: 'location', name: 'Spot in A' });
        await R.run(6000);
        return R;
    };
    it.each([[false, 'by itself'], [true, 'in Loop mode']])('a walk pushed a block, then a refused Build ROM: the room as at any entry, the player where they came in (%s, %s)', async (loop) => {
        const R = await pushed(loop);
        const fresh = bytes(R.p._freshState(R.p.world, 'A').blocks);
        expect(bytes(R.p.state.blocks)).not.toBe(fresh);
        expect(R.where()).not.toBe('A 1,2');
        await R.change(...REFUSED['a pulser'][0].map((o) => ({ ...o, ...(o.op === 'setMechButton' ? { x: 6, y: 1 } : { x: 7, y: 4, reach: ['7,3'] }) })));
        const kept = () => bytes([R.gs.currentMana, R.gs.loopResetCount, R.gs.getCurrentRegion(), R.gs.getPath(), R.ls.getProcessingState(), R.snap]);
        const was = kept(), said = R.log.length;
        await R.p._nesView.buildRom();
        expect([R.p._nesView, R.where(), bytes(R.p.state.blocks)]).toEqual([null, 'A 1,2', fresh]);
        expect([kept(), R.log.length]).toEqual([was, said]);
        const blocked = await keys(R, 'E');
        expect(blocked).toEqual(['A 2,2']); // the JS view's keys work, and the block goes on as at the first time
        walkTo(R, { kind: 'exit', name: 'A -> C' });
        await R.run(8000);
        expect(R.errors).toEqual([]);
        expect(R.p.currentRegionId).toBe('C');
    });

    it.each([
        ['a wall', [tile(1, 2, 'wall')]],
        ['a block', [{ op: 'setBlock', x: 1, y: 2 }]],
        ['a lock', [{ op: 'setRuleLock', x: 1, y: 2, rule: { rule: 'Has', args: { item_name: 'Gem' } } }]],
        ['a one-way step', [{ op: 'setEntryGate', x: 1, y: 2, dir: 'N', gate: null }]],
        ['a trap that pulls', [{ op: 'setPull', x: 1, y: 3, item: 'Gem' }]],
    ])('%s where the player came in: the ROM has them where the JS view has', async (_n, ops) => {
        const ways = [];
        for (const view of ['js', 'nes']) {
            const R = await rig(rooms());
            let done = null;
            try { done = await R.change(...ops); } catch (e) { ways.push([e.message]); R.close(); continue; }
            await R.next(view);
            expect(!!R.session()).toBe(view === 'nes');
            ways.push([done.changed, R.where(), ...await keys(R, 'E W S N N E')]);
            R.close();
        }
        expect(ways[1]).toEqual(ways[0]);
    });

    it.each([
        ['a block', { op: 'setBlock', x: 1, y: 2 }],
        ['a one-way step', { op: 'setEntryGate', x: 1, y: 2, dir: 'N', gate: null }],
        ['a trap that pulls', { op: 'setPull', x: 1, y: 3, item: 'Gem' }],
    ])('%s where the player came in, then a refused Build ROM: they stand and go on as after entering that room in the JS view', async (_n, op) => {
        const [refused] = REFUSED['a one-sided lock'], ways = [];
        for (const view of ['js', 'nes']) {
            const R = await rig(rooms());
            await R.change(op);
            await R.next(view);
            expect(!!R.session()).toBe(view === 'nes');
            if (view === 'nes') await keys(R, 'E E');
            await R.change(...refused);
            if (view === 'nes') await R.p._nesView.buildRom();
            else await R.next('js');
            expect(R.p._nesView).toBeNull();
            ways.push([R.where(), bytes(R.p.state.blocks), ...await keys(R, 'E W S N N E')]);
            R.close();
        }
        expect(ways[1]).toEqual(ways[0]);
    });

    describe('back in a room by its exit: the player comes in on the exit\'s tile (C, at 8,2)', () => {
        const IN = 'E E E S S', AT = { x: 8, y: 2 };
        const RULE = { rule: 'Has', args: { item_name: 'Gem' } }, STRIKE = { action: 'strike_1', item: 'Gem', key: null };
        it.each([
            ['a block', { op: 'setBlock', ...AT }], ['a block moved by an item', { op: 'setBlockKind', ...AT, ...STRIKE }],
            ['a key door', { op: 'setObstacle', ...AT, id: 'door_blue' }], ['a one-way step', { op: 'setEntryGate', ...AT, dir: 'E', gate: null }],
        ])('%s there: the next entry, Build ROM at once and a refused Build ROM have the player where the JS view has, and they go on', async (_n, op) => {
            const ways = [];
            for (const mode of ['js', 'nes', 'Build ROM', 'refused']) {
                const R = await rig(rooms()), entry = mode === 'js' || mode === 'nes';
                await R.next(entry ? 'js' : 'nes');
                await keys(R, IN);
                expect(R.where()).toBe('C 8,2');
                await R.change(op);
                if (mode === 'refused') await R.change(...REFUSED['a one-sided lock'][0]);
                if (entry) { await R.next(mode, 'A'); await keys(R, IN); } else await R.p._nesView.buildRom();
                await R.run(700);
                expect(!!R.session()).toBe(mode === 'nes' || mode === 'Build ROM');
                ways.push([R.where(), ...await keys(R, 'W W S E N E')]);
                R.close();
            }
            expect(ways[0][1]).toBe('C 7,2');
            expect(ways.slice(1)).toEqual([ways[0], ways[0], ways[0]]);
        });
        it.each([
            ['a wall', tile(8, 2, 'wall')], ['a wall after Erase', erase(8, 2), tile(8, 2, 'wall')], ['a lock', { op: 'setRuleLock', ...AT, rule: RULE }],
            ['a one-sided lock', { op: 'setSidedLock', ...AT, side: 'E', item: 'Gem' }], ['a rock', { op: 'setStruck', ...AT, feature: 'rock', ...STRIKE }],
            ['a moving hazard', { op: 'setMovingHazard', ...AT, shape: 'linear', length: 2, dir: 'W' }], ['no exit', { op: 'clearExit', ...AT }],
        ])('%s: the lab refuses it', async (_n, ...ops) => {
            const R = await rig(rooms());
            await R.next('js', 'C');
            await expect(R.change(...ops)).rejects.toThrow(/the lab refused/);
        });
    });
});

describe('Loop mode in a changed room', () => {
    const both = async (ops, play) => {
        const out = [];
        for (const view of ['js', 'nes']) {
            const R = await rig(withMana(walled()));
            await R.change(...ops);
            await R.next(view);
            await play(R);
            out.push(R.outcome());
            R.close();
        }
        expect(paid(out[0]).length).toBeGreaterThan(0);
        expect(out[0].errors).toEqual([]);
        return out;
    };
    const hand = (mana, s) => async (R) => { R.queue([['A', 'B'], ['B', 'D']], 'manual', { mana }); await R.run(400); for (const k of seq(s)) await R.key(k); await R.run(1500); };

    it('the same mana for the way opened in the lab, by hand and by a Bot block', async () => {
        for (const play of [hand(1e6, 'E E E E E E E'), async (R) => { R.queue([['A', 'B'], ['B', 'D']], 'bot'); await R.run(14000); }]) {
            const [js, nes] = await both([OPEN], play);
            expect(nes).toEqual(js);
            expect(js.end[0]).not.toBe('A');
        }
    }, 60000);

    it('the last mana: a new loop, and the same changed room again; no ROM is built for it', async () => {
        const [js, nes] = await both([OPEN], async (R) => {
            const had = at.builds;
            await hand(40, 'E E E E E E E')(R);
            expect(R.gs.loopResetCount).toBeGreaterThan(0);
            expect(at.builds).toBe(had);
            R.setMana(1e6);
            R.ls.startProcessing();
            await R.run(400);
            for (const k of seq('E E E E E')) await R.key(k);
        });
        expect(nes).toEqual(js);
        expect(js.end[2]).toMatch(/^A [67],2$/);
    });

    it('a check lost with the last mana restarts the console: the changed room comes back', async () => {
        const seen = [];
        for (const view of ['js', 'nes']) {
            const R = await rig(withMana(walled(rooms({ at: 'D' }), 'D')));
            await R.next('js', 'D');
            await R.change(OPEN);
            await R.next(view, 'D');
            R.setMana(17 * 2 + 5); // two steps, and less than the check's price
            await keys(R, 'N E E');
            await R.run(2500);
            const lost = [R.gs.loopResetCount, [...R.snap.checkedLocations], R.where()];
            const { session } = R.p._nesView ?? {}, built = at.builds;
            if (view === 'nes') expect(R.session().resets).toBe(1);
            await R.next(view, 'D');
            R.setMana(1e6);
            seen.push([lost, await keys(R, 'E E E E E')]);
            expect([R.p._nesView?.session, at.builds, R.errors]).toEqual([session, built, []]);
            R.close();
        }
        expect(seen[1]).toEqual(seen[0]);
        expect(seen[0]).toEqual([[1, [], 'A 1,2'], ['D 2,2', 'D 3,2', 'D 4,2', 'D 5,2', 'D 6,2']]);
    }, 60000);

    describe('a Record block, some steps on the ROM, then a refused Build ROM', () => {
        /** A split level (A and B), and `Out`, a room the lab can change. */
        const split = () => {
            const rules = crossGateRules(), { Out } = rules.preset_sidecars['1'], W = 6, H = 5;
            const at = (i) => [i % W, Math.floor(i / W)], [exit] = Out.playable_payload.exits;
            Out.playable_payload = labRoundTrip('Out', { ...Out.playable_payload, width: W, height: H, entrance: { x: 2, y: 1 }, exits: [{ ...exit, x: 0, y: 1, side: 'W' }],
                tiles: Array.from({ length: W * H }, (_, i) => { const [x, y] = at(i); return i !== W && (x === 0 || y === 0 || x === W - 1 || y === H - 1) ? 1 : 0; }) });
            return rules;
        };
        const LOCK = (x, y, item) => ({ op: 'setSidedLock', x, y, side: 'N', item });
        const ROOM = [() => rooms(), 'A', LOCK(2, 3, 'Gem'), [['A', 'B'], ['B', 'D']], 'B'], LEVEL = [split, 'Out', LOCK(3, 2, 'Key'), [['A', 'B'], ['B', 'Out'], ['Out', 'B']], 'Out'];
        const FROM_OUT = [...LEVEL.slice(0, 3), [['Out', 'B'], ['B', 'Out']], 'Out', 'Out', 'W W'];
        const start = async ([make, changed, lock, path, out, first = 'A', way = null], onRom, onJs) => {
            const disk = new Map();
            vi.stubGlobal('localStorage', { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, String(v)), removeItem: (k) => disk.delete(k), key: (i) => [...disk.keys()][i] ?? null, get length() { return disk.size; } });
            const rules = withMana(make()), R = await rig(rules, { start: first }), saved = [], real = R.ls._persistRecordingForBlock.bind(R.ls);
            vi.spyOn(R.ls, '_persistRecordingForBlock').mockImplementation((region, n) => {
                const rec = real(region, n);
                if (region !== first || !way) saved.push(rec && rec.actions.map((a) => `${a.actionType} ${a.actionId} ${a.loops ?? 1}`).join(', '));
                return rec;
            });
            R.ls._cachedRulesData = rules;
            R.mode = () => R.ls.getBlockMode(R.ls.blockNameOf(way ? 'B' : 'A'), 1);
            await R.next('js', changed);
            lab.ops = [lock];
            await R.p._editInLab();
            await R.next('nes', first);
            R.queue(path, 'record');
            await R.run(400);
            if (way) await keys(R, way);
            await R.run(400);
            const cameIn = R.where();
            await keys(R, onRom);
            const region = R.gs.getCurrentRegion();
            expect(lab.close().changed).toBe(true);
            await R.p._nesView.buildRom();
            await R.run(400);
            expect([R.p._nesView, R.p._nesNotice, R.p.getPlaybackController().canRecord()]).toEqual([null, notice(`: room ${changed} uses obstacle:event_local`), true]);
            R.view = 'js';
            const back = R.where();
            await keys(R, onJs);
            await R.run(400);
            expect(R.gs.getCurrentRegion()).toBe(out);
            /** A new loop, by itself. */
            R.loop = async (ms) => { R.ls.restartFromStart({ autoStart: true }); await R.run(ms); };
            return { R, saved, cameIn, region, back };
        };
        it.each([
            ['a room of its own', ROOM, 'S E E', 'N E S E E E E E E', 'move N 1, move E 1, move S 1, move E 6', 'A'],
            ['a level, before the line', LEVEL, 'S S', 'S S S E E E E', 'move S 3, move E 3, cross E 1', 'A'],
            ['a level, over the line and back', LEVEL, 'S E E E E W W', 'S S S E E E E', 'move S 3, move E 3, cross E 1', 'A'],
            ['a level, in by another exit', FROM_OUT, 'E N', 'E W', 'move E 1, move W 1', 'B'],
            ['a level, in by another exit, over the line and back', FROM_OUT, 'N W E', 'E W', 'move E 1, move W 1', 'B'],
        ])('%s: the steps made in the JS view are kept, no others, and the next loop plays them', async (_n, world, onRom, onJs, kept, region) => {
            const r = await start(world, onRom, onJs), { R } = r;
            expect([r.region, r.back, r.saved, R.mode()]).toEqual([region, r.cameIn, [kept], 'playback']);
            await R.loop(1000);
            if (world[6]) await keys(R, world[6]); // `Out`, before the level, is played by hand
            await R.run(8000);
            const last = R.log.filter((l) => l.startsWith('MOVE')).at(-1);
            expect([R.gs.getCurrentRegion(), last, R.p.message.includes('stopped'), R.errors]).toEqual([world[4], world === ROOM ? 'MOVE A>B' : 'MOVE B>Out', false, []]);
            expect(R.log.findLastIndex((l) => l.startsWith('NEW LOOP'))).toBeLessThan(R.log.lastIndexOf(last));
        }, 60000);
        it('a level, over the line: the player goes on in another region than the visit began in, so nothing is kept; the next loop is recorded, and the one after plays it', async () => {
            const r = await start(LEVEL, 'S E E E E', 'S S S W W'), { R } = r;
            expect([r.region, r.cameIn, r.back, r.saved, R.mode()]).toEqual(['B', 'A 1,1', 'B 7,1', [null], 'record']);
            await R.loop(1000);
            expect(R.where()).toBe('A 1,1');
            await keys(R, 'S S S E E E E');
            await R.run(400);
            expect([r.saved[1], R.mode()]).toEqual(['move S 3, move E 3, cross E 1', 'playback']);
            await R.loop(9000);
            expect([R.gs.getCurrentRegion(), R.errors]).toEqual(['Out', []]);
        }, 60000);
    });
});

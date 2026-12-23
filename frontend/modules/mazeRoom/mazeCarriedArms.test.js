/**
 * tile-carried-arms (⚖ the maintainer 2026-12-16) — **A TRAP OR PULSER WHOSE SIGNAL THE PLAYER BRINGS IN.**
 *
 * The rules cannot say "and not holding X", so a room where a carried name fires an arrow trap or starts a pulser is refused,
 * and the hand-rule check must find it. ⛔ Every item list here is written out and the truth is the engine's own `step`:
 * an expectation taken from `carriedSignalNames` would prove nothing about it.
 */
import { describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { deriveExportAtlasOf, engineRulesOf, exportVerdictsOf, rulesJsonOf } from './mazeAtlasDerivation.js';
import { carriedClosingNames } from './mazeDerivationStatus.js';
import { CLOSING, FREE_LOCK_PULSER, room, truthCells } from './mazeDerivationStatus.fixture.js';
import { checkHandRuleRoom, handRuleAxis, projectHandRules, stampHandRules, substituteTokens } from './mazeHandRule.js';
import { emptyMazeOverlay } from './mazeSetAdapter.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';

const SWORD = 'Progressive Sword';
const TRAP_LINE = 'something the player brings into the room could set it off, and the exported rules cannot describe that';
const PULSER_LINE = 'something the player brings into the room could start it, and the exported rules cannot describe that';
const subsets = (names) => Array.from({ length: 2 ** names.length }, (_, m) => names.filter((__, i) => m & (1 << i)));

const struck = (record) => ({
    s: { obstacle: 'o' }, action_lib: { sword: { item: SWORD, primitive: 'strike', condition: 'strikes' } },
    obstacleLib: { o: { id: 'o', clear_set: [], struck_by: ['sword'], at: '1,3', ...record } },
});
const button = (record) => ({ s: { button: 'b' }, buttonLib: { b: { kind: 'button', ...record } } });
const lockRoom = (clear, extra = {}) => ({
    s: { obstacle: 'o' },
    obstacleLib: {
        o: { id: 'o', clear_set: [[clear]], events: [{ name: 'lk', probe: 'N' }] },
        g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk' } } },
    },
    entry_gates: [{ x: 1, y: 3, dir: 'W', gate: 'g' }], ...extra,
});

/** What fires it, the room, the carried name that does, and the items of the rest of the set. */
const CARRIED = {
    'a latching button\'s event': { room: { active: 'T', ...button({ holds: 'T', latch: { event: 'ev' } }) }, name: 'ev' },
    'the trap waits for a latch\'s event name': { room: { active: 'ev', ...button({ holds: 'U', latch: { event: 'ev' } }) }, name: 'ev' },
    'a one-sided lock\'s event': { room: { active: 'lk', ...lockRoom('key_blue') }, name: 'lk' },
    'a strike item': { room: { active: SWORD, ...struck({ kind: 'rock' }) }, name: SWORD },
    'a key item': { room: { active: 'key_blue', s: { obstacle: 'door_blue' } }, name: 'key_blue' },
    'a rock\'s `events` name': { room: { active: 'rk', ...struck({ kind: 'rock', events: [{ name: 'rk' }] }) }, name: 'rk' },
    'a rock that sends a signal, with an event': { room: { active: 'T', ...struck({ kind: 'rock', activates: 'T', event: 'ev' }) }, name: 'ev' },
    'a rock that sends a signal, with opened_by': { room: { active: 'T', ...struck({ kind: 'rock', activates: 'T', opened_by: 'ob' }) }, name: 'ob' },
    'a door that sends a signal, with an event': { room: { active: 'T', ...struck({ kind: 'door', activates: 'T', event: 'ev' }) }, name: 'ev' },
    'a door that sends a signal, with opened_by': { room: { active: 'T', ...struck({ kind: 'door', activates: 'T', opened_by: 'ob' }) }, name: 'ob' },
    'an item of another room': { room: { active: 'Coin' }, name: 'Coin', gameItems: ['Coin'] },
    'an item of another room named like a button\'s signal': { room: { active: 'T', ...button({ holds: 'T' }) }, name: 'T', gameItems: ['T'] },
    'a pulser: a key item': { room: { active: 'key_blue', pulser: true, s: { obstacle: 'door_blue' } }, name: 'key_blue' },
    'a pulser: a rock\'s `events` name': { room: { active: 'rk', pulser: true, ...struck({ kind: 'rock', events: [{ name: 'rk' }] }) }, name: 'rk' },
    'a pulser: a one-sided lock\'s event': { room: { active: 'lk', pulser: true, ...lockRoom('key_blue') }, name: 'lk' },
    'a pulser in an unpriced room: a key item': { room: { active: 'key_blue', pulser: true, priced: false, s: { obstacle: 'door_blue' } }, name: 'key_blue' },
    'a pulser: an item of another room': { room: { active: 'Coin', pulser: true }, name: 'Coin', gameItems: ['Coin'] },
};
/** Nothing here can be carried in: these export as they always did. */
const NOT_CARRIED = {
    'a hold button': { active: 'T', ...button({ holds: 'T' }) },
    'a latching button without an event': { active: 'T', ...button({ holds: 'T', latch: {} }) },
    'a rope without a name': { active: 'T', ...struck({ kind: 'rope', activates: 'T' }) },
    'no source at all': { active: 'T' },
    'a pulser on a hold button': { active: 'T', pulser: true, ...button({ holds: 'T' }) },
};

const exitTruth = (payload, list) => {
    const { cells, capped } = truthCells(deserializeMazeWorld(payload), new Set(list));
    expect(capped).toBeFalsy();
    return cells.has('6,1');
};
const looserLists = (payload, names) => {
    const rule = engineRulesOf(payload).exits.get('exit_0');
    return subsets(names).filter((l) => evaluateRuleAgainstInventory(rule, new Set(l)) && !exitTruth(payload, l));
};
const refusalsOf = (payload, gameItems = []) => exportVerdictsOf(payload, { gameItems }).refusals;

describe('a carried name that closes the way is refused, and the rule it would have had is looser', () => {
    it.each(Object.keys(CARRIED))('%s', (what) => {
        const { room: spec, name, gameItems } = CARRIED[what];
        const pp = CLOSING(spec);
        expect(looserLists(pp, [...new Set([SWORD, 'key_red', name])])).toContainEqual([name]);
        const refusals = refusalsOf(pp, gameItems);
        expect(refusals.map((r) => r.feature)).toEqual([spec.pulser ? 'pulser' : 'arrow_trap']);
        expect(refusals[0].detail).toBe(`${spec.priced === false ? 'unpriced' : 'priced'} room: refuse — ${spec.pulser ? PULSER_LINE : TRAP_LINE}`);
        // a trap that the signal SILENCES only gets safer: nothing to refuse, and never looser
        if (!spec.pulser) {
            const silenced = CLOSING({ ...spec, fires: 'unless_active' });
            expect(refusalsOf(silenced, gameItems)).toEqual([]);
            expect(looserLists(silenced, [...new Set([SWORD, 'key_red', name])])).toEqual([]);
        }
    });

    it('two steps: a carried latch event clears a one-sided lock, whose event fires the trap', () => {
        const pp = CLOSING({ active: 'lk', ...lockRoom('U') });
        pp.buttons.push({ x: 6, y: 3, id: 'b' });
        pp.buttonLib.b = { kind: 'button', holds: 'U', latch: { event: 'ev' } };
        pp.entrance = { x: 1, y: 2 };
        expect(looserLists(pp, [SWORD, 'key_red', 'ev'])).toContainEqual(['ev']);
        expect(refusalsOf(pp).map((r) => r.feature)).toEqual(['arrow_trap']);
    });

    it.each(Object.keys(NOT_CARRIED))('%s: exports as before, never looser', (what) => {
        const pp = CLOSING(NOT_CARRIED[what]);
        expect(refusalsOf(pp, ['Gem', SWORD])).toEqual([]);
        expect(looserLists(pp, [SWORD, 'key_red', 'key_blue', 'Gem'])).toEqual([]);
        expect(engineRulesOf(pp).exits.get('exit_0')).toEqual({ rule: 'True_' });
    });

    it('one cause, one reason: a rope\'s own name shows the rope\'s line only; a second cause shows both', () => {
        const pp = CLOSING({ active: 'T', ...struck({ kind: 'rope', activates: 'T', event: 'ev' }) });
        expect(refusalsOf(pp).map((r) => r.feature)).toEqual(['rope']);
        expect(refusalsOf(pp, ['T']).map((r) => r.feature).sort()).toEqual(['arrow_trap', 'rope']);
    });
});

/** `p` with a saved Verified, checked from its entrance: the tile `twoRooms`' link lands on too. */
const stampedAlone = (p) => stampHandRules(p, { verdict: 'verified', detail: 'the room alone', starts: [`${p.entrance.x},${p.entrance.y}`] });

/** Two linked rooms; room 0 places `item`. */
const twoRooms = (trapRoom, item) => {
    const payloads = [room(['P.L.X', '#####']), { ...trapRoom, exits: [...trapRoom.exits, { exit_id: 'back', ...trapRoom.entrance }] }];
    const library = { library_id: 'ca', name: 'ca', entries: payloads.map((payload, i) => ({ entry_id: `r${i}`, substrate: 'maze', payload })) };
    const overlay = {
        ...emptyMazeOverlay(), start: 0, links: [{ from: [0, 'exit_0'], to: [1, 'back'], one_way: false }],
        rooms: { 0: { locations: [{ item: 0, name: 'the only check', vanilla_item: item }] } },
    };
    return { library, overlay };
};

describe('the whole export knows every room\'s items', () => {
    const compile = (record) => rulesJsonOf({ record: () => record, ops: () => [] }, {}, { compileRegionAtlas });
    it.each([
        ['arrow trap', { active: 'Coin' }, TRAP_LINE],
        ['arrow trap on a hold button', { active: 'Coin', ...button({ holds: 'Coin' }) }, TRAP_LINE],
        ['pulser', { active: 'Coin', pulser: true }, PULSER_LINE],
        ['pulser, unpriced', { active: 'Coin', pulser: true, priced: false }, PULSER_LINE],
    ])('%s: refused when another room places an item of that name, exported when none does', (_, spec, line) => {
        expect(() => compile(twoRooms(CLOSING(spec), 'Coin'))).toThrow(line);
        const { rules } = compile(twoRooms(CLOSING(spec), 'Gem'));
        // what the export could see IS what the game has
        expect(Object.keys(rules.items['1'])).toEqual(['Gem']);
    });
});

describe('the hand-rule check tries the carried names', () => {
    const withHandRule = (spec) => {
        const pp = CLOSING(spec);
        const covers = spec.pulser ? [{ field: 'pulsers', x: 3, y: 0 }] : [{ field: 'traps', id: 't' }, { lib: 'trapLib', id: 't' }];
        return { ...pp, hand_rules: [{ id: 'h', at: { x: 3, y: 1 }, opens_from: null, rule: { rule: 'True_' }, covers }] };
    };
    const check = (payload, gameItems) => {
        const { payload: projected, tokens } = projectHandRules(payload);
        const rule = substituteTokens(engineRulesOf(projected).exits.get('exit_0'), tokens);
        return checkHandRuleRoom(payload, [['6,1', rule, 'exit "exit_0"']], { starts: [payload.entrance], gameItems });
    };
    /** Pressing the button, or cutting the rope, sets the trap off for good: the way to the exit is shut behind the player. */
    const SHUTS_ITSELF = { 'a latching button\'s event': '{}', 'a latching button without an event': '{}', 'a rope without a name': `{${SWORD}}` };
    it.each(Object.keys(CARRIED))('%s: looser, with the name as the witness', (what) => {
        const { room: spec, name, gameItems } = CARRIED[what];
        if (what in SHUTS_ITSELF) { // charged before the name is tried: the name is on the list, and alone it shuts the way
            const pp = withHandRule(spec);
            expect(check(pp, gameItems)).toMatchObject({ verdict: 'looser', reason: 'stranding', items: SHUTS_ITSELF[what] });
            expect([...handRuleAxis(deserializeMazeWorld(pp), pp.hand_rules, [], { payload: pp }).items.keys()]).toContain(name);
            expect(exitTruth(pp, [name])).toBe(false);
            return;
        }
        expect(check(withHandRule(spec), gameItems)).toMatchObject({ verdict: 'looser', reason: 'reach', items: `{${name}}` });
    });
    it('F5: a pulser that waits for a lock anybody can open, no name to try: looser with nothing held, found by the walk', () => {
        const hand = (rule) => ({ ...structuredClone(FREE_LOCK_PULSER), hand_rules: [{ id: 'h', at: { x: 3, y: 1 }, opens_from: null, rule, covers: [{ field: 'pulsers', x: 3, y: 0 }] }] });
        expect(carriedClosingNames(deserializeMazeWorld(FREE_LOCK_PULSER))).toEqual([]);
        expect(check(hand({ rule: 'True_' }), [])).toMatchObject({ verdict: 'looser', reason: 'reach', items: '{}' });
        expect(check(hand({ rule: 'False_' }), []).verdict).toBe('verified');
    });
    it.each(Object.keys(NOT_CARRIED).filter((n) => n in SHUTS_ITSELF))('%s: no name to carry, yet it shuts the way behind the player', (what) => {
        expect(check(withHandRule(NOT_CARRIED[what]), ['Gem'])).toMatchObject({ verdict: 'looser', reason: 'stranding', items: SHUTS_ITSELF[what] });
    });
    it.each(Object.keys(NOT_CARRIED).filter((n) => !(n in SHUTS_ITSELF)))('%s: still verified', (what) => {
        expect(check(withHandRule(NOT_CARRIED[what]), ['Gem']).verdict).toBe('verified');
    });

    /**
     * ⛓ F5 lab-maze-mechanisms: the trap or pulser waits for a one-sided lock with a name of the room's own, and what opens the lock is
     * a SIGNAL the room makes. The lock stands beside the entrance (1,2), so whoever carries what keeps that signal on opens it at once.
     */
    const signalLock = ({ holds = 'T', latch, rule = { rule: 'Has', args: { item_name: 'T' } }, second = false, event = false, giver = null, ...more }) => {
        const pp = withHandRule({
            active: second ? 'lk2' : 'lk', s: { obstacle: 'o' },
            buttonLib: { b: { kind: 'button', holds, ...(latch ? { latch } : {}) } },
            obstacleLib: {
                o: { id: 'o', clear_set_type: 'rule', clear_rule: rule, events: [{ name: 'lk', probe: 'N', ...(event ? {} : { local: true }) }] },
                g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk' } } },
                ...(giver ? { giver: { id: 'giver', clear_set: [['key_blue']], ...giver } } : {}),
                ...(second ? {
                    o2: { id: 'o2', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk' } }, events: [{ name: 'lk2', probe: 'N', local: true }] },
                    g2: { id: 'g2', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk2' } } },
                } : {}),
            },
            entry_gates: [{ x: 1, y: 3, dir: 'W', gate: 'g' }, ...(second ? [{ x: 2, y: 2, dir: 'W', gate: 'g2' }] : [])], ...more,
        });
        pp.entrance = { x: 1, y: 2 };
        pp.buttons = [...(pp.buttons ?? []), { x: 5, y: 3, id: 'b' }];
        if (giver) { pp.tiles[2 * pp.width + 4] = 0; pp.obstacles.push({ x: 4, y: 2, id: 'giver' }); }
        if (second) { pp.tiles[2 * pp.width + 2] = 0; pp.obstacles.push({ x: 2, y: 2, id: 'o2' }); }
        return pp;
    };
    const OR = { rule: 'Or', children: [{ rule: 'Has', args: { item_name: 'T' } }, { rule: 'Has', args: { item_name: 'Shield' } }] };
    const SHIELD = { rule: 'Has', args: { item_name: 'Shield' } };
    const KEPT = {
        'the signal is also an item of another room': [signalLock({}), 'T', ['T']],
        'the same, a pulser': [signalLock({ pulser: true }), 'T', ['T']],
        'a latching button\'s event keeps the signal on': [signalLock({ latch: { event: 'ev' } }), 'ev', []],
        'signal OR item, the signal carried': [signalLock({ rule: OR }), 'T', ['T']],
        'through a second lock': [signalLock({ second: true }), 'T', ['T']],
        // `event`: the first lock's name is an AP event, so a player can bring it in from an earlier visit
        'another thing in the room gives an event called like the signal': [signalLock({ giver: { events: [{ name: 'T' }] } }), 'T', []],
        'a rope or pole gives one': [signalLock({ giver: { kind: 'pole', activates: 'U', event: 'T' } }), 'T', []],
        'the first lock\'s event opens the second, a signal opens the first': [signalLock({ second: true, event: true }), 'lk', []],
        'the first lock\'s event opens the second, Shield opens the first': [signalLock({ second: true, event: true, rule: SHIELD }), 'lk', []],
    };
    it.each(Object.keys(KEPT))('⛓ a lock opened by a signal: %s: shut for who carries it, so looser, and the name is tried', (what) => {
        const [pp, name, gameItems] = KEPT[what];
        expect(exitTruth(pp, [])).toBe(true);
        expect(exitTruth(pp, [name])).toBe(false);
        const { payload: projected, tokens } = projectHandRules(pp);
        const rule = substituteTokens(engineRulesOf(projected).exits.get('exit_0'), tokens);
        const r = checkHandRuleRoom(pp, [['6,1', rule, 'exit "exit_0"']], { starts: [pp.entrance], gameItems });
        expect(r).toMatchObject({ verdict: 'looser', reason: 'reach' });
        if (!['signal OR item, the signal carried', 'through a second lock', 'the first lock\'s event opens the second, Shield opens the first'].includes(what)) expect(r.items).toBe(`{${name}}`);
        expect(carriedClosingNames(deserializeMazeWorld(pp), { gameItems })).toContain(name);
    });
    it('⛓ the same locks with nothing carried: still verified', () => {
        for (const pp of [signalLock({}), signalLock({ pulser: true }), signalLock({ latch: {} }), signalLock({ giver: { events: [{ name: 'other' }] } })]) {
            expect(check(pp, ['Gem']).verdict).toBe('verified');
        }
    });
    it('⛓ two locks in a row: the export refuses when the first one\'s name is an event, and not when it is the room\'s own', () => {
        const refused = (more) => exportVerdictsOf({ ...signalLock({ second: true, ...more }), hand_rules: [] }).refusals.some((r) => r.feature === 'arrow_trap');
        expect(refused({ event: true })).toBe(true);
        expect(refused({ event: true, rule: SHIELD })).toBe(true);
        expect(refused({})).toBe(false);
        expect(carriedClosingNames(deserializeMazeWorld(signalLock({ second: true })))).toEqual([]);
        expect(carriedClosingNames(deserializeMazeWorld(signalLock({ second: true, event: true, rule: SHIELD })))).toEqual(['Shield', 'lk']);
    });
    it('⛓ a stamp for the room alone is not trusted when another room\'s item is the signal that opens the lock', () => {
        // refused in both sets (Shield opens it too), so the hand rule is used in both
        const handRulesWith = (item) => {
            const record = twoRooms(signalLock({ rule: OR }), item);
            record.library.entries[1].payload = stampedAlone(record.library.entries[1].payload);
            const { derivation } = deriveExportAtlasOf(record);
            expect(derivation.refused).toBe(null);
            return derivation.handRules.map(({ verdict, source }) => ({ verdict, source }));
        };
        expect(handRulesWith('Gem')).toEqual([{ verdict: 'verified', source: 'stamp' }]);
        expect(handRulesWith('T')).toEqual([{ verdict: 'looser', source: 'export' }]);
    });

    it('a stamp made for the room alone is not trusted when another room\'s item fires the trap', () => {
        // unpriced: an arrow trap is refused there whatever fires it, so the hand rule is used in both sets
        const handRulesWith = (item) => {
            const record = twoRooms(withHandRule({ active: 'Coin', priced: false }), item);
            // ⛔ stamped LAST: a stamp is keyed on the room as it is exported, or it is never trusted at all
            record.library.entries[1].payload = stampedAlone(record.library.entries[1].payload);
            const { derivation } = deriveExportAtlasOf(record);
            expect(derivation.refused).toBe(null);
            return derivation.handRules.map(({ verdict, source }) => ({ verdict, source }));
        };
        expect(handRulesWith('Gem')).toEqual([{ verdict: 'verified', source: 'stamp' }]);
        expect(handRulesWith('Coin')).toEqual([{ verdict: 'looser', source: 'export' }]);
    });
});

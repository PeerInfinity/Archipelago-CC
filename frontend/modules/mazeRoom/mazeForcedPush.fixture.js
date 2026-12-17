/**
 * The rooms of `mazeForcedPush.test.js`: each is small, and each is there for ONE clause of `mazeForcedPush.js`.
 * In most, a strike that must be made also hits a block; with the blue key the block goes through the key door, and the exit is lost.
 *
 * `[name, payload, {items, looser, knocked}]`:
 *   items    what the maze set places besides the sword and the red key (the red key opens a way round, so that the rule is never `False_`)
 *   looser   is the exported rule looser than the game? Measured with the engine's own `step`, never taken from the module
 *   knocked  the blocks `knockedBlocks` must name
 */
import { room } from './mazeDerivationStatus.fixture.js';

export const S = 'sword', KEY = 'key_blue', RED = 'key_red';
const FP = { E: [[1, 0], [1, 1]], N: [[0, -1]], S: [[0, 1]], W: [[-1, 0]] };
/** North and south strikes turned aside, where one would be a way out of the case. */
const SIDE = { ...FP, N: [[-1, 0]], S: [[-1, 0]] };
const act = (footprint = FP) => ({ [S]: { item: S, primitive: 'strike', condition: 'strikes', footprint } });
const has = (n) => ({ rule: 'Has', args: { item_name: n } });
const rope = (id, at, token, extra = {}) => ({ [id]: { id, kind: 'rope', clear_set: [[token]], struck_by: [S], activates: token, at, ...extra } });
const rock = (id, clear = [], extra = {}) => ({ [id]: { id, kind: 'rock', clear_set: clear, struck_by: [S], ...extra } });
const door = (id, ...names) => ({ [id]: { id, kind: 'door', clear_set: names.map((n) => [n]) } });
const button = (id, holds, latch) => ({ [id]: { kind: 'button', holds, ...(latch ? { latch } : {}) } });
const SP = { sp: { walk: false, struck_by: [S] } };
const o = (id) => ({ obstacle: id });
const LEG = { R: o('door_red'), k: o('door_blue'), r: o('r'), A: o('dA'), H: { button: 'bA', block: 'sp' }, _: { button: 'bA' }, b: { block: 'sp' } };
const mk = (rows, { leg = {}, lib = {}, ...extra } = {}) => room(rows, { ...LEG, ...leg }, {
    action_lib: act(), block_lib: SP, buttonLib: button('bA', 'swA'), ...extra, obstacleLib: { ...rope('r', '2,1', 'T'), ...door('dA', 'swA'), ...lib },
});

/** The block holds door A open from its button; the strike that cuts the rope at (2,1) hits it too. `q`: the door it goes through. */
const ROWS = ['#######', '#PrA.X#', '#.Hk#.#', '#.###.#', '#..R..#', '#######'];
const strikeRoom = ({ q, rows = ROWS, leg = {}, lib = {}, ...extra } = {}) => mk(rows, {
    ...extra, leg: { ...(q ? { k: o('q') } : {}), ...leg }, lib: { ...(q ? { q: { id: 'q', ...q } } : {}), ...lib },
});
const LATCHED_ROWS = ['#######', '#PrA.X#', '#.Hk#.#', '#.###.#', '#u.R..#', '#######'];
/** A pulser over the button the player walks across. */
const pulseRoom = mk(['#######', '#PQ.AX#', '#.###.#', '#..R..#', '#######', '###H###', '###k###', '#######'], {
    leg: { Q: { button: 'bQ' } }, action_lib: undefined, block_lib: { sp: { walk: true, pulsed: true } },
    buttonLib: { ...button('bA', 'swA'), ...button('bQ', 'P') }, pulsers: [{ x: 3, y: 4, token: 'P', reach: [{ x: 3, y: 5 }] }],
});
delete pulseRoom.action_lib;
delete pulseRoom.obstacleLib.r;
/** A gate the player always passes and a block never does. */
const OPEN = { g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'True_' } } };
/** No button, one block: the rock q beside it is the way on without the key. */
const beside = (rows, clear, lib, extra = {}) => mk(rows, { leg: { q: o('q'), z: o('z') }, buttonLib: undefined, lib: { q: { id: 'q', clear_set: clear, ...extra.q }, ...OPEN, ...lib }, entry_gates: extra.gates });

const opensOn = (names) => ({ clear_set: [names] });
const LOST = (items = [KEY], knocked = ['2,2']) => ({ items, looser: true, knocked });
const FINE = (items = [KEY]) => ({ items, looser: false, knocked: [] });

export const FORCED_PUSH_ROOMS = [
    // the licensed case, and the kinds of door an item opens
    ['a key door', strikeRoom(), LOST()],
    ['a rule door', strikeRoom({ q: { clear_set_type: 'rule', clear_rule: has('Prog') } }), LOST(['Prog'])],
    ['a door that needs two items', strikeRoom({ q: opensOn(['i1', 'i2']) }), LOST(['i1', 'i2'])],
    ['a rock an item also opens', strikeRoom({ q: rock('q', [['i1']]).q }), LOST(['i1'])],
    ['a pulse, key door', pulseRoom, LOST([KEY], ['3,5'])],
    ['a pulse puts the block where the strike hits it', mk(['#######', '#PrA.X#', '#._k#R#', '#.b##.#', '#.###.#', '#.....#', '#######'], {
        leg: { P: { button: 'bQ' } }, block_lib: { sp: { walk: false, struck_by: [S], pulsed: true } },
        buttonLib: { ...button('bA', 'swA'), ...button('bQ', 'P') }, pulsers: [{ x: 2, y: 4, token: 'P', reach: [{ x: 2, y: 3 }] }],
    }), LOST([KEY], ['2,3'])],
    ['a walk puts the block where the pulse hits it', room(['#######', '##_k###', '#.b####', '#.P####', '#..QAX#', '#..R..#', '#######'], { ...LEG, Q: { button: 'bQ' } }, {
        block_lib: { sp: { walk: true, pulsed: true } }, buttonLib: { ...button('bA', 'swA'), ...button('bQ', 'P') }, obstacleLib: door('dA', 'swA'),
        pulsers: [{ x: 1, y: 1, token: 'P', reach: [{ x: 2, y: 1 }] }],
    }), LOST([KEY], ['2,2'])],
    ['a strike puts the block where the next one hits it', mk(['#######', '#PrA.X#', '#.bk#.#', '#._##.#', '#.###.#', '#..R..#', '#######']), LOST()],
    ['the first strike wakes it, the second knocks it', mk(['#######', '#.rA.X#', '#cHk#.#', '#P###.#', '#..R..#', '#######'], {
        leg: { c: o('c'), H: { button: 'bA', block: 'sl' } }, lib: { c: { id: 'c', kind: 'rock', clear_set: [], struck_by: ['spear'] } },
        action_lib: { ...act(), spear: { item: 'spear', primitive: 'strike', condition: 'strikes', footprint: { ...FP, N: [[0, -1], [1, -1]] } } },
        block_lib: { ...SP, sl: { walk: false, wake: { struck_by: ['spear'], becomes: 'sp' } } },
    }), LOST([KEY, 'spear'])],
    // the strike is needed for something else than breaking what is in front
    ['the strike lights a pole from its stance', strikeRoom({ lib: { r: { id: 'r', kind: 'pole', clear_set: [['T']], struck_by: [S], activates: 'T', at: '2,1', struck_from: { [S]: ['1,1,E'] } } } }), LOST()],
    ['the strike moves another block', mk(['########', '##A...X#', '#Ps.##R#', '#.Hk##.#', '#.####.#', '#......#', '########'], { leg: { s: { block: 'sp' } }, action_lib: act(SIDE) }), LOST([KEY], ['2,3', '2,2'])],
    ['the strike wakes another block', mk(['########', '#PsA...#', '#.Hk#X##', '#.###R##', '#.....##', '########'], {
        leg: { s: { block: 'sl' } }, block_lib: { ...SP, sl: { walk: false, wake: { struck_by: [S], becomes: 'wk' } }, wk: { walk: true } },
    }), LOST()],
    ['the block in front goes through, the one behind follows', mk(['########', '#PrA.X.#', '#.Hbk#.#', '#.####.#', '#..R...#', '########'], { action_lib: act({ ...FP, E: [[1, 0], [1, 1], [2, 1]] }) }), LOST([KEY], ['3,2', '2,2'])],
    // nothing for the strike to do: the player leaves it out
    ['a strike that hits the block alone', strikeRoom({ action_lib: { [S]: { item: S, primitive: 'strike', condition: 'strikes' } } }), FINE()],
    // what no item decides
    ['a one-way gate on the door cell', strikeRoom({ entry_gates: [{ x: 3, y: 2, dir: 'E', gate: null }] }), FINE()],
    ['water sinks it whatever is carried', strikeRoom({ q: opensOn(['swim']), block_sinks: [{ x: 3, y: 2 }] }), FINE(['swim'])],
    ['a door a button of the room opens', strikeRoom({ q: opensOn(['swB']), rows: LATCHED_ROWS, leg: { u: { button: 'bB' } }, buttonLib: { ...button('bA', 'swA'), ...button('bB', 'swB') } }), FINE([])],
    ['a rock only the strike opens', strikeRoom({ q: rock('q').q }), FINE([])],
    // a signal or an event an item makes
    ['a one-sided lock the key opens', strikeRoom({
        q: opensOn(['lk']), rows: ['#######', '#PrA.X#', '#oHk#.#', '#.###.#', '#..R..#', '#######'], leg: { o: o('o') },
        lib: { o: { id: 'o', clear_set: [[KEY]], events: [{ name: 'lk', probe: 'N' }] }, g: { id: 'g', clear_set_type: 'rule', clear_rule: has('lk') } }, entry_gates: [{ x: 1, y: 2, dir: 'N', gate: 'g' }],
    }), LOST()],
    // ⛓ the lone block: each of these is one condition of `endsInTheDoor`; without it the room would export, looser
    ['alone, but knocked on from the door cell', mk(['#######', '#Prc.##', '##bk.##', '####XR#', '#######'], { leg: { c: o('c') }, buttonLib: undefined, lib: { ...rock('r'), ...rock('c') } }), LOST()],
    ['alone, but an arrow trap refuses the strike', mk(['#######', '#.Pr.X#', '#.#bkR#', '#.###.#', '#.....#', '#######'], {
        buttonLib: undefined, lib: rope('r', '3,1', 'T'), trapLib: { t: { kind: 'arrow_trap', active: 'T', fires: 'while_active' } }, traps: [{ x: 2, y: 0, id: 't', lane: [{ x: 2, y: 1 }] }],
    }), LOST([KEY], ['3,2'])],
    ['alone, but a strike also opens the door', beside(['#######', '#Pr.###', '#.bq.X#', '#.###R#', '#.....#', '#######'], [[KEY]], rock('r'), { q: { kind: 'rock', struck_by: [S] }, gates: [{ x: 4, y: 2, dir: 'E', gate: 'g' }, { x: 2, y: 2, dir: 'W', gate: 'g' }] }), LOST()],
    ['alone, but a signal of the room also opens the door', beside(['#######', '###z###', '#Pr.###', '#.bq.X#', '#.###R#', '#.....#', '#######'], [[KEY], ['Z']], { ...rock('r'), ...rope('z', '3,1', 'Z') }, { gates: [{ x: 4, y: 3, dir: 'E', gate: 'g' }] }), LOST([KEY], ['2,3'])],
    ['alone, but a pulser moves it on', mk(['#######', '#Pr..X#', '#.bk#R#', '#.###.#', '#.....#', '#######'], {
        leg: { P: { button: 'bQ' } }, block_lib: { sp: { walk: false, struck_by: [S], pulsed: true } }, buttonLib: button('bQ', 'P'), action_lib: act(SIDE),
        pulsers: [{ x: 3, y: 3, token: 'P', reach: [{ x: 3, y: 2 }] }], entry_gates: [{ x: 1, y: 1, dir: 'W', gate: 'g' }, { x: 1, y: 1, dir: 'N', gate: 'g' }], lib: OPEN,
    }), LOST()],
    ['two blocks: the second takes the place of the first', mk(['########', '#Pr.C.X#', '#.bck#.#', '#.#.z#.#', '#.D.##.#', '#.####.#', '#..R...#', '########'], {
        leg: { c: { block: 'one' }, C: o('C'), D: o('D'), z: o('z') }, buttonLib: undefined, lib: { ...rope('z', '4,3', 'Z'), z: { id: 'z', kind: 'rope', clear_set: [['Z']], struck_by: ['spear'], activates: 'Z', at: '4,3' }, ...door('C', 'Z'), ...door('D', 'T') },
        action_lib: { ...act({ ...SIDE, E: [[1, 0], [1, 1], [2, 1]] }), spear: { item: 'spear', primitive: 'strike', condition: 'strikes', footprint: { N: [[0, -1], [1, 0]], E: [[0, 1]], S: [[-1, 0]], W: [[-1, 0]] } } },
        block_lib: { sp: { walk: false, struck_by: [S, 'spear'] }, one: { walk: false, struck_by: [S] } },
    }), LOST([KEY, 'spear'], ['3,2', '2,2'])],
    // in the way only, of a cell nobody enters without the key
    ['alone, it stays in the door', beside(['#######', '#Pr..X#', '#.bk#R#', '#.###.#', '#.....#', '#######'], [], rock('r')), FINE()],
    // safe, and refused all the same: the test does not tell a button that stays down from one that does not
    ['a button that stays down', strikeRoom({ buttonLib: button('bA', 'swA', {}) }), { items: [KEY], looser: false, knocked: ['2,2'] }],
];

/** Names the room makes itself that can open the passed door: only an ITEM of that name, placed by the set, can be carried in. */
export const NAMED_ROOMS = [
    ['a cut rope\'s event', strikeRoom({ q: opensOn(['T2']), rows: LATCHED_ROWS, leg: { u: o('r2') }, lib: rope('r2', '1,4', 'T2', { event: 'ev' }) }), 'ev'],
    ['a latching button\'s event', strikeRoom({ q: opensOn(['U']), rows: LATCHED_ROWS, leg: { u: { button: 'bU' } }, buttonLib: { ...button('bA', 'swA'), ...button('bU', 'U', { event: 'ev' }) } }), 'ev'],
    ['a broken rock\'s event', strikeRoom({ q: rock('q', [['rk']], { events: [{ name: 'rk' }] }).q }), 'rk'],
    ['a button\'s signal', strikeRoom({ q: opensOn(['swB']), rows: LATCHED_ROWS, leg: { u: { button: 'bB' } }, buttonLib: { ...button('bA', 'swA'), ...button('bB', 'swB') } }), 'swB'],
];

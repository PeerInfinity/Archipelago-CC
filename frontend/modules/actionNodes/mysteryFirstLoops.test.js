/**
 * AN-REC-6: `fixtures/mysteryFirstLoops.js`, the first loops the typed rows (`an-mystery-noon-bell-record`,
 * `an-mystery-closing-film-record`) hold the mystery page to. The game's rule (ui/world.js at the pinned game, l.295
 * and 380–440) as a pure function: here it is pinned against The Closing Film's own data and AN-REC-5's record, where
 * the page used to put `o.empty` in loop 1 or 5 and the right loop is 4 (game finding 188), and against small cases for
 * each source kind and the null case.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { caseDataForHost, expectedFirstLoops, firstLoopMismatches, firstLoopsFromBus, foreignStates, pageForHost, paperLoopsOf } from './fixtures/mysteryFirstLoops.js';
import { presentEntries } from '../mystery-clue-game/engine/present.js';
import { bridgeIds, hostPresent, makeExport } from '../mystery-clue-game/engine/export-ids.js';

/**
 * AN-ROLES-1: a case's data as the host holds it, in its export ids. Its own files are read here, at test time, from
 * the game (the rule is the game's and needs them), and every id is taken out through the case's export forms
 * (`caseDataForHost`); nothing below writes a case's own id that carries a name.
 */
const caseForHost = (name) => {
    const dir = path.resolve(__dirname, `../mystery-clue-game/cases/miniatures/${name}`);
    const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const header = read('world/case.json');
    const facts = read('world/facts.json').facts;
    const X = makeExport(read('world/entities.json').entities, read('world/export-ids.json'));
    const data = caseDataForHost({ caseFiles: header.files, facts, presentFacts: presentEntries(header, facts).facts, observations: read('world/observations.json').observations }, X, hostPresent);
    return { data, X, exported: read('visits.json') };
};
const CLOSING = caseForHost('closing-film');
const closingFilm = CLOSING.data;
// AN-REC-5's record (actionnodes-rec5.md § 10), in the host's ids since AN-ROLES-1: the same in every run.
const REC5_RECORD = [
    { loop: 1, actions: [{ visit: 'booth', at: 0 }, { visit: 'roof', at: 1 }] },
    { loop: 2, actions: [{ visit: 'pitches', at: 0 }, { visit: 'office', at: 1 }, { visit: 'taproom', at: 2 }, { visit: 'gridlock', at: 3 }, { visit: 'usher_desk', at: 4 }] },
    { loop: 3, actions: [{ visit: 'watch', at: 0 }, { visit: 'flatmate_door', at: 2 }] },
    { loop: 4, actions: [{ visit: 'foyer', at: 0 }] },
    { loop: 5, actions: [{ visit: 'office', at: 0 }, { visit: 'pitches', at: 1 }, { visit: 'basement', at: 2 }] },
];
const loopsOf = (m) => Object.fromEntries([...m].map(([id, v]) => [id, v.loop]));

describe('AN-REC-6: the first loops, The Closing Film', () => {
    const want = expectedFirstLoops({ ...closingFilm, record: REC5_RECORD, solvedLoops: new Map([['q.how', 3], ['q.who', 5]]) });

    it('o.empty is loop 4: f.box_empty is in the foyer paper, first made in L4 (the page said 1, then 5)', () => {
        expect(want.observations.get('o.empty')).toEqual({ loop: 4, why: 'f.box_empty in foyer, first made L4' });
    });

    it('the case\'s data is in the host\'s ids: its visits are the export\'s, and so are its observations', () => {
        const visits = closingFilm.caseFiles.filter((f) => f.visit).map((f) => f.id).sort();
        expect(visits).toEqual(CLOSING.exported.visits.map((v) => v.id).sort());
        expect(closingFilm.observations.map((o) => o.id).sort()).toEqual(CLOSING.exported.observations.map((o) => o.id).sort());
    });

    it('the page\'s answers, in the case\'s own ids, are taken into the host\'s (pageForHost)', () => {
        const own = (id) => CLOSING.X.back('papers', id);
        const loops = { visit: (id) => (id === own('usher_desk') ? 2 : null), observations: () => ({ [CLOSING.X.back('observations', 'o.cafe_manager')]: 3 }),
            record: () => [{ loop: 1, actions: [{ visit: own('flatmate_door'), at: 2 }] }] };
        const page = pageForHost(loops, CLOSING.X, bridgeIds);
        expect(page.visit('usher_desk')).toBe(2);
        expect(page.observations).toEqual({ 'o.cafe_manager': 3 });
        expect(page.record()).toEqual([{ loop: 1, actions: [{ visit: 'flatmate_door', at: 2 }] }]);
    });

    it('pageForHost translates where a case\'s own ids differ from its export ids (a synthetic map)', () => {
        // Finding 209 made The Closing Film's own ids its export ids, so the real case above passes its answers through
        // unchanged; the translation itself is proven here, on a map where the two differ (role words only, no names).
        const entities = [{ id: 'clerk', kind: 'person', role: 'the clerk', name: 'the clerk' }, { id: 'porter', kind: 'person', role: 'the porter', name: 'the porter' }];
        const X = makeExport(entities, { ids: { papers: { own_desk: 'desk' }, observations: { 'o.own_seen': 'o.seen' } } });
        expect(X.problems()).toEqual([]);
        const loops = { visit: (id) => (id === 'own_desk' ? 2 : null), observations: () => ({ 'o.own_seen': 3 }),
            record: () => [{ loop: 1, actions: [{ visit: 'own_desk', at: 2 }] }] };
        const page = pageForHost(loops, X, bridgeIds);
        expect(X.back('papers', 'desk')).toBe('own_desk');
        expect(page.visit('desk')).toBe(2);
        expect(page.observations).toEqual({ 'o.seen': 3 });
        expect(page.record()).toEqual([{ loop: 1, actions: [{ visit: 'desk', at: 2 }] }]);
    });

    it('every visit of the case has the record\'s first loop', () => {
        const visits = closingFilm.caseFiles.filter((f) => f.visit).map((f) => f.id);
        expect([...want.visits.keys()].sort()).toEqual([...visits].sort());
        for (const id of visits) {
            const first = REC5_RECORD.find((r) => r.actions.some((a) => a.visit === id))?.loop;
            expect(want.visits.get(id).loop, id).toBe(first);
        }
    });

    it('every observation the case declares is placed, and each source kind follows the rule', () => {
        expect(want.observations.size).toBe(closingFilm.observations.length);
        expect([...want.observations.values()].every((v) => Number.isInteger(v.loop))).toBe(true);
        // A main-story fact is loop 1; {solved} the loop given; {doubted} the loop the statement was heard in (finding
        // 185); a present entry the first loop its visit began at that unit.
        expect(want.observations.get('o.two_ways')).toEqual({ loop: 1, why: 'f.two_ways in the story, loop 1' });
        expect(want.observations.get('o.who_how')).toEqual({ loop: 3, why: 'q.how solved L3' });
        const claimed = closingFilm.observations.find((o) => o.id === 'o.claim').from[0].doubted;
        expect(want.observations.get('o.claim')).toEqual({ loop: 2, why: `doubted ${claimed} in usher_desk, first made L2` });
        expect(want.observations.get('o.found')).toEqual({ loop: 3, why: 'met:watch:usher@0: watch begun at 0 first in L3' });
    });

    it('the null case: after loop 1 alone, a visit not made, its paper not held, and what rests on it read null', () => {
        const one = expectedFirstLoops({ ...closingFilm, record: REC5_RECORD.slice(0, 1) });
        expect(one.visits.get('booth').loop).toBe(1);
        expect(one.visits.get('foyer')).toEqual({ loop: null, why: 'foyer never made, its paper not held' });
        expect(one.observations.get('o.empty')).toEqual({ loop: null, why: 'o.empty: f.box_empty in foyer, never made, its paper not held' });
        expect(one.observations.get('o.who_how').loop).toBeNull();   // q.how not solved
        expect(one.observations.get('o.hatch').loop).toBe(1);
        expect(one.observations.get('o.two_ways').loop).toBe(1);
    });

    it('a paper held without its visit gives the visit the loop the paper came in, pinned only as ≤ it', () => {
        const states = [{ loop: 1, papers: [] }, { loop: 1, papers: ['booth', 'foyer'] }, { loop: 2, papers: ['booth', 'foyer', 'office'] }];
        const paperLoops = paperLoopsOf(states, new Set(['booth', 'foyer', 'office']));
        expect(Object.fromEntries(paperLoops)).toEqual({ booth: 1, foyer: 1, office: 2 });
        const one = expectedFirstLoops({ ...closingFilm, record: REC5_RECORD.slice(0, 1), paperLoops });
        expect(one.visits.get('booth')).toEqual({ loop: 1, why: 'booth first made L1' });   // the record wins
        expect(one.visits.get('foyer')).toEqual({ loop: 1, why: 'foyer not made; its paper first held L1', byPaper: true });
        expect(one.observations.get('o.empty')).toMatchObject({ loop: 1, byPaper: true });
        expect(one.visits.get('office')).toEqual({ loop: 2, min: 1, why: 'office not made; its paper first held L2', byPaper: true });
    });

    // AN-NOONBELL-1: the row listens from before it frames its page, so the previous case's last state (Before the Poll,
    // loop 3, its papers holding `yard`, an id The Noon Bell shares) can be among the states. The page drops a state of
    // another story (mystery-clue-game ui/bridge.js); so does the pin. Train 323 went red on exactly this.
    it('a state of another story does not move a paper loop (the page drops it too)', () => {
        const ids = new Set(['yard', 'booth']);
        const foreign = { story: 'x', loop: 3, papers: ['yard'] };
        const states = [foreign, { story: 'noon', loop: 1, papers: [] }, { story: 'noon', loop: 1, papers: ['booth'] }];
        expect(Object.fromEntries(paperLoopsOf(states, ids, { story: 'noon' }))).toEqual({ booth: 1 });
        expect(foreignStates(states, 'noon')).toEqual([foreign]);
        // A state with no story is kept, as the page keeps it; no `story` given reads every state (the old call).
        expect(Object.fromEntries(paperLoopsOf([{ loop: 2, papers: ['yard'] }], ids, { story: 'noon' }))).toEqual({ yard: 2 });
        expect(Object.fromEntries(paperLoopsOf(states, ids))).toEqual({ yard: 3, booth: 1 });
        // Through the expectation: a foreign state holding a visit's paper leaves that visit null (train 323's `yard`).
        const one = expectedFirstLoops({ ...closingFilm, record: [], paperLoops: paperLoopsOf([{ story: 'x', loop: 3, papers: ['foyer'] }], new Set(['foyer']), { story: 'noon' }) });
        expect(one.visits.get('foyer')).toEqual({ loop: null, why: 'foyer never made, its paper not held' });
    });

    // AN-REC-7 (game 9541b50): o.card's first entry is `{any: [f.card_there, f.spare_card]}`, either card entry, so the
    // card on its hook comes from the office (the night cleaner, at ten) or from the booth (the manager: the spare hangs
    // in the office).
    it('o.card follows its {any} entry: the earlier of f.card_there (office) and f.spare_card (booth)', () => {
        const first = closingFilm.observations.find((o) => o.id === 'o.card').from[0];
        expect(first).toEqual({ any: ['f.card_there', 'f.spare_card'] });
        // In AN-REC-5's record the booth (L1) comes before the office (L2): the {any} is L1, and o.card is the latest
        // of its parts, the hook empty and back again, both in the office.
        expect(want.observations.get('o.card')).toEqual({ loop: 2, why: 'f.card_gone in office, first made L2' });
        // After loop 1 the {any} is met (the booth) but the rest is not: null.
        const one = expectedFirstLoops({ ...closingFilm, record: REC5_RECORD.slice(0, 1) });
        expect(one.observations.get('o.card').loop).toBeNull();
        // The other card entry alone (the office made, the booth never): the {any} takes f.card_there.
        const officeOnly = expectedFirstLoops({ ...closingFilm, record: [{ loop: 1, actions: [{ visit: 'office', at: 0 }] }] });
        expect(officeOnly.observations.get('o.card')).toEqual({ loop: 1, why: 'any of f.card_there, f.spare_card: f.card_there in office, first made L1' });
    });
});

describe('AN-SKIPOBS-1: the visits each observation rests on (observationVisits)', () => {
    const want = expectedFirstLoops({ ...closingFilm, record: REC5_RECORD });
    it('per `from` entry, by the same resolution as its loop: a present entry, a fact in a visit file, {any}, {doubted}; the story and {solved} none', () => {
        const on = (id) => want.observationVisits.get(id);
        expect(on('o.found')).toEqual([['watch']]);
        expect(on('o.empty')).toEqual([['foyer']]);
        expect(on('o.card')).toEqual([['office', 'booth'], ['office'], ['office']]);
        expect(on('o.two_ways')).toEqual([null]);
        expect(on('o.who_how')).toEqual([null]);
        const doubted = closingFilm.observations.find((o) => list1(o.from).some((e) => e?.doubted));
        expect(on(doubted.id)).toHaveLength(1);
        expect(on(doubted.id)[0]).toHaveLength(1);
        expect([...want.observationVisits.keys()].sort()).toEqual(closingFilm.observations.map((o) => o.id).sort());
    });
    it('{reasoned}: every premise and `of` part; null when any part rests on no visit', () => {
        const caseFiles = [{ id: 'a', visit: {} }, { id: 'b', visit: {} }];
        const facts = [{ id: 'f.a', para: 'a:1' }, { id: 'f.b', para: 'b:1' }, { id: 'f.main', para: 2 }];
        const got = expectedFirstLoops({ caseFiles, facts, observations: [
            { id: 'o.r', from: [{ reasoned: true, premises: ['f.a'], of: ['f.b'] }] },
            { id: 'o.rs', from: [{ reasoned: true, premises: ['f.a', { solved: 'q.x' }], of: ['f.b'] }] },
            { id: 'o.rm', from: [{ reasoned: true, premises: ['f.main'], of: ['f.b'] }] },
        ] }).observationVisits;
        expect(got.get('o.r')).toEqual([['a', 'b']]);
        expect(got.get('o.rs')).toEqual([null]);
        expect(got.get('o.rm')).toEqual([null]);
    });
});
const list1 = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

describe('AN-REC-6: the source kinds and the mismatch text', () => {
    const caseFiles = [{ id: 'a', visit: {} }, { id: 'b', visit: {} }, { id: 'plain' }];
    const facts = [
        { id: 'f.main', para: 3 },
        { id: 'f.a', para: 'a:1' },
        { id: 'f.b', para: 'b:2' },
        { id: 'f.given', para: 1, given_at: 'b:1' },
        { id: 'f.inferable', para: 'a:1', basis: 'inferable' },
        { id: 'f.plain', para: 'plain:1' },
    ];
    const record = [{ loop: 1, actions: [{ visit: 'a', at: 0 }] }, { loop: 2, actions: [{ visit: 'a', at: 0 }] }, { loop: 3, actions: [{ visit: 'b', at: 1 }] }];
    const o = (id, from) => ({ id, from });
    const want = expectedFirstLoops({
        record,
        caseFiles,
        facts,
        solvedLoops: new Map([['q.x', 2]]),
        observations: [
            o('o.main', ['f.main']), o('o.given', ['f.given']), o('o.inferable', ['f.inferable']), o('o.plain', ['f.plain']),
            o('o.latest', ['f.a', 'f.b']), o('o.any', [{ any: ['f.b', 'f.a'] }]), o('o.anynull', [{ any: ['f.nope'] }]),
            o('o.solved', [{ solved: 'q.x' }]), o('o.unsolved', [{ solved: 'q.y' }]), o('o.doubted', [{ doubted: 'f.b' }]),
            o('o.reasoned', [{ reasoned: true, premises: ['f.a', { solved: 'q.x' }], of: ['f.b'] }]),
            o('o.reasonedEmpty', [{ reasoned: true }]), o('o.empty', []), o('o.unknown', ['f.nope']), o('o.shape', [{ odd: 1 }]),
        ],
    });

    it('each kind takes the game\'s loop', () => {
        expect(loopsOf(want.observations)).toEqual({
            'o.main': 1, 'o.given': 3, 'o.inferable': 1, 'o.plain': 1, 'o.latest': 3, 'o.any': 1, 'o.anynull': null,
            'o.solved': 2, 'o.unsolved': null, 'o.doubted': 3, 'o.reasoned': 3, 'o.reasonedEmpty': null, 'o.empty': null,
            'o.unknown': null, 'o.shape': null,
        });
        expect(loopsOf(want.visits)).toEqual({ a: 1, b: 3 });
    });

    it('a mismatch names the id, the loop wanted, the page\'s and where the wanted one came from', () => {
        const page = { visit: (id) => ({ a: 1, b: null })[id], observations: { ...loopsOf(want.observations), 'o.given': 1, 'o.solved': 2 } };
        expect(firstLoopMismatches(want, page)).toEqual([
            'visit b: want 3 (b first made L3), page null',
            'observation o.given: want 3 (f.given in b, first made L3), page 1',
        ]);
        const right = { visit: (id) => want.visits.get(id).loop, observations: loopsOf(want.observations) };
        expect(firstLoopMismatches(want, right)).toEqual([]);
    });

    it('a by-paper loop accepts any loop from 1 to it, and never null', () => {
        const byPaper = expectedFirstLoops({ caseFiles, facts, paperLoops: new Map([['a', 2]]), observations: [o('o.a', ['f.a'])] });
        const at = (l) => firstLoopMismatches(byPaper, { visit: (id) => (id === 'a' ? l : null), observations: { 'o.a': l } });
        expect(at(1)).toEqual([]);
        expect(at(2)).toEqual([]);
        expect(at(3)).toHaveLength(2);
        expect(at(0)).toHaveLength(2);
        expect(at(null)).toEqual([
            'visit a: want 1..2 (a not made; its paper first held L2), page null',
            'observation o.a: want 1..2 (f.a in a, not made; its paper first held L2), page null',
        ]);
    });

    it('a {solved} bracket: any loop from the first to the last it could be, and the latest of a bracket and an exact loop', () => {
        const br = expectedFirstLoops({
            caseFiles, facts, record,
            solvedLoops: new Map([['q.x', { from: 1, to: 3, how: 'asked L1, questionSolved L3' }], ['q.y', { from: 2, to: 2 }]]),
            observations: [o('o.x', [{ solved: 'q.x' }]), o('o.y', [{ solved: 'q.y' }]), o('o.xa', [{ solved: 'q.x' }, 'f.b']), o('o.xm', [{ solved: 'q.x' }, 'f.a'])],
        });
        expect(br.observations.get('o.x')).toEqual({ loop: 3, min: 1, why: 'q.x solved in L1..L3 (asked L1, questionSolved L3)' });
        expect(br.observations.get('o.y')).toEqual({ loop: 2, why: 'q.y solved in L2..L2' });
        // f.b is L3 exactly: the latest is max(1, 3)..max(3, 3), one loop, so no bracket.
        expect(br.observations.get('o.xa')).toEqual({ loop: 3, why: 'f.b in b, first made L3' });
        expect(br.observations.get('o.xm')).toMatchObject({ loop: 3, min: 1 });
        const page = (l) => firstLoopMismatches({ visits: new Map(), observations: new Map([['o.x', br.observations.get('o.x')]]) }, { visit: () => null, observations: { 'o.x': l } });
        expect(page(1)).toEqual([]);
        expect(page(3)).toEqual([]);
        expect(page(4)).toEqual(['observation o.x: want 1..3 (q.x solved in L1..L3 (asked L1, questionSolved L3)), page 4']);
    });

    it('a {solved} asked but not yet answered: null, or any loop from the ask to now (AN-REC-6 CI: the page judged q.how in L1, its questionSolved came in L2)', () => {
        const pend = expectedFirstLoops({
            caseFiles, facts, record,
            solvedLoops: new Map([['q.x', { from: 1, to: 1, pending: true }], ['q.y', { from: 1, to: 2, pending: true }]]),
            observations: [o('o.x', [{ solved: 'q.x' }]), o('o.y', [{ solved: 'q.y' }]), o('o.xb', [{ solved: 'q.x' }, 'f.b'])],
        });
        expect(pend.observations.get('o.x')).toEqual({ loop: 1, maybeNull: true, why: 'q.x asked L1, no questionSolved yet by L1' });
        expect(pend.observations.get('o.y')).toMatchObject({ loop: 2, min: 1, maybeNull: true });
        expect(pend.observations.get('o.xb')).toMatchObject({ loop: 3, maybeNull: true });
        const at = (id, l) => firstLoopMismatches({ visits: new Map(), observations: new Map([[id, pend.observations.get(id)]]) }, { visit: () => null, observations: { [id]: l } });
        expect(at('o.x', null)).toEqual([]);
        expect(at('o.x', 1)).toEqual([]);
        expect(at('o.x', 2)).toEqual(['observation o.x: want null or 1 (q.x asked L1, no questionSolved yet by L1), page 2']);
        expect(at('o.y', 2)).toEqual([]);
        expect(at('o.y', undefined)).toHaveLength(1);
        // An exact value never accepts null.
        expect(firstLoopMismatches({ visits: new Map(), observations: new Map([['o', { loop: 2, why: 'w' }]]) }, { visit: () => null, observations: { o: null } }))
            .toEqual(['observation o: want 2 (w), page null']);
    });
});

/**
 * AN-FIRSTLOOPS-RACE-1: `firstLoopsFromBus`, the expected the typed rows rebuild on every poll from what the host holds.
 * Count at Ten's own data, and the loop-1 record of the red run 48557156191: there `found`'s paper and q.who's
 * questionSolved reached the host 14 ms after a one-shot expected was taken, and the page (rightly) moved on.
 */
describe('AN-FIRSTLOOPS-RACE-1: the expected follows the host\'s stream, and only it', () => {
    const countAtTen = caseForHost('count-at-ten').data;
    const story = 'count-at-ten';
    const L1 = [{ loop: 1, actions: [{ visit: 'ask_lighting_operator', at: 0 }, { visit: 'count_seven', at: 2 }, { visit: 'watch_warned', at: 5 }, { visit: 'treasurer_no', at: 6 }] }];
    const early = { story, loop: 1, papers: ['ask_lighting_operator', 'count_seven'] };
    const paper = { story, loop: 1, papers: ['ask_lighting_operator', 'count_seven', 'found'] };
    const asked = new Map([['q.who', { from: 1, to: 1, pending: true }]]);
    const solved = new Map([['q.who', { from: 1, to: 1 }]]);
    // What the page showed in the red run, once both had reached it.
    const page = (exp) => ({ visit: (id) => (id === 'found' ? 1 : exp.visits.get(id)?.loop ?? null),
        observations: { ...Object.fromEntries([...exp.observations].map(([id, v]) => [id, v.min ?? v.loop])), 'o.notes_box': 1, 'o.where_who': 1 } });
    const at = (states, solvedLoops = new Map()) => firstLoopsFromBus({ caseData: countAtTen, record: L1, states, story, solvedLoops });

    it('is expectedFirstLoops over paperLoopsOf: the one rule, not a second copy of it', () => {
        const visitIds = new Set(countAtTen.caseFiles.filter((f) => f.visit).map((f) => f.id));
        const direct = expectedFirstLoops({ ...countAtTen, record: L1, paperLoops: paperLoopsOf([early, paper], visitIds, { story }), solvedLoops: solved });
        const viaBus = at([early, paper], solved);
        expect(loopsOf(viaBus.visits)).toEqual(loopsOf(direct.visits));
        expect(loopsOf(viaBus.observations)).toEqual(loopsOf(direct.observations));
    });

    it('step by step: found and what rests on it read null until the state with its paper lands, then loop 1', () => {
        const steps = [[early], [early, paper]].map((states) => at(states));
        expect(steps.map((e) => e.visits.get('found').loop)).toEqual([null, 1]);
        expect(steps.map((e) => e.observations.get('o.notes_box').loop)).toEqual([null, 1]);
        expect(steps[1].visits.get('found').byPaper).toBe(true);
    });

    it('o.where_who reads null until q.who is asked; then null or 1 (pending); then exactly 1 once its questionSolved came', () => {
        const steps = [new Map(), asked, solved].map((m) => at([early, paper], m).observations.get('o.where_who'));
        expect(steps.map((v) => [v.loop, !!v.maybeNull])).toEqual([[null, false], [1, true], [1, false]]);
    });

    it('the red run, as a stream: the one-shot expected mismatches on exactly its three ids; the expected rebuilt after both landed does not', () => {
        const oneShot = at([early]);
        const live = at([early, paper], solved);
        const bad = firstLoopMismatches(oneShot, page(live)).map((m) => m.split(':')[0]);
        expect(bad).toEqual(['visit found', 'observation o.where_who', 'observation o.notes_box']);
        expect(firstLoopMismatches(live, page(live))).toEqual([]);
    });

    it('⛔ js-38\'s guard: a state the host never sent (dropped from the stream) keeps found null, so the page that shows it still fails', () => {
        const dropped = at([early], solved);
        expect(dropped.visits.get('found').loop).toBe(null);
        expect(firstLoopMismatches(dropped, page(at([early, paper], solved)))).toEqual([
            'visit found: want null (found never made, its paper not held), page 1',
            'observation o.notes_box: want null (o.notes_box: f.notes_box in found, never made, its paper not held), page 1',
        ]);
    });

    it('a state of another story carrying the paper does not move it (the page drops it too)', () => {
        const foreign = { story: 'closing-film', loop: 1, papers: ['found'] };
        expect(at([early, foreign]).visits.get('found').loop).toBe(null);
        expect(at([foreign, early, paper]).visits.get('found').loop).toBe(1);
    });
});

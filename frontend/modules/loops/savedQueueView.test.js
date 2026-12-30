/**
 * What a block shows of its saved queues (⚖ the maintainer 2026-12-25, 619abbdd, 70998c7d, 03f47983), over a small stand-in for
 * the document: the real LoopState singleton is asked through spies, the browser rows look at the real thing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { moveEntry, waitEntry } from '../mazeRoom/mazeKeys.js';
import loopState from './loopStateSingleton.js';
import { blockStateWord, queueChanges, SavedQueueView } from './savedQueueView.js';

class El {
  constructor(tag) { Object.assign(this, { tag, kids: [], dataset: {}, on: {}, className: '', own: '' }); }
  append(...kids) { this.kids.push(...kids); }
  appendChild(kid) { this.kids.push(kid); return kid; }
  get ownerDocument() { return document; }
  addEventListener(name, fn) { this.on[name] = fn; }
  get children() { return this.kids.filter((k) => k instanceof El); }
  contains(el) { return el === this || this.children.some((k) => k.contains(el)); }
  remove() { this.removed = true; }
  get textContent() { return this.own + this.kids.map((k) => k?.textContent ?? k).join(''); }
  set textContent(text) { this.kids = []; this.own = text; }
  all(test) { return this.kids.filter((k) => k instanceof El).flatMap((k) => [...(test(k) ? [k] : []), ...k.all(test)]); }
  byClass(name) { return this.all((k) => k.className.split(' ').includes(name)); }
  button(text, n = 0) { return this.all((k) => k.tag === 'button' && k.textContent === text)[n]; }
}

const EXITS = { A: [['A__b', 'B'], ['A__c', 'C'], ['A__c2', 'C']], M: [['go', 'A']] };
const exit = (name) => ({ sourceRegion: 'A', name: `A__${name}`, to: name[0].toUpperCase() });
const queue = (id, way, more = {}) => ({ recordedAt: id, substrate: 'game', actions: [{ actionType: 'x', actionId: 'dig', loops: 3 }], exit: way && exit(way), ...more });
let view, settings, mode, builder;

beforeEach(() => {
  vi.stubGlobal('document', { createElement: (tag) => new El(tag) });
  settings = { askBeforeDeletingQueue: true };
  mode = 'playback';
  builder = {
    blockName: (name) => ({ displayName: name === 'C' ? '???' : name }), exitName: (_r, name) => name.replace('A__', ''), exitBy: ({ name }) => ` by ${name.replace('A__', '')}`, isExitShown: (_r, name) => name !== 'A__c2',
    removeActionAtIndex: vi.fn(),
    loopUI: { renderLoopPanel: vi.fn(), displaySettings: { getSetting: (k) => settings[k], setSetting: (k, v) => { settings[k] = v; } } },
  };
  view = new SavedQueueView(builder);
  vi.spyOn(loopState, 'exitsOfBlock').mockImplementation((r) => (EXITS[r] ?? []).map(([name, to]) => ({ sourceRegion: r, name, to })));
  vi.spyOn(loopState, 'getBlockMode').mockImplementation(() => mode);
  vi.spyOn(loopState, 'useSavedQueue').mockImplementation(() => {});
  vi.spyOn(loopState, 'editBlock').mockImplementation((region, instance, edit, done) => { loopState.useSavedQueue(region, instance, edit.queue); done(true); });
  vi.spyOn(loopState, 'deleteSavedQueue').mockImplementation(() => {});
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x', describeAction: (a) => `do ${a.actionId}` });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); substrateRegistry.clear(); });

const plan = (name) => ({ index: 7, pathEntry: { type: 'regionMove', sourceRegion: 'A', exitUsed: `A__${name}`, destinationRegion: name[0].toUpperCase() } });
const entrance = { sourceRegion: 'M', exitUsed: 'go' };
const saved = (queues, more = {}) => ({ queues, played: queues[0] ?? null, planned: plan('b'), entrance, ...more });
const list = (s) => { if (!view.open) view.buttons('A', 1, s, true).button('Change queue…').on.click(); return view.selector('A', 1, s); };
const rows = (el) => el.byClass('saved-queue-row');

describe('the changes', () => {
  it('the pool: "needs" only when the change does not say it; not measured is not 0', () => {
    const mana = (manaAtEntry, manaAtExit, manaMin) => queueChanges({ manaAtEntry, manaAtExit, manaMin })[0].values?.[0] ?? null;
    expect([mana(100, 79, 79), mana(100, 79, 60), mana(100, 108, 94), mana(100, 100, 100)].map((v) => [v.net, v.needs]))
      .toEqual([[-21, null], [-21, 40], [8, 6], [0, null]]);
    expect(mana(undefined, undefined, undefined)).toBeNull();
  });

  it('the items under the name of their owner', () => {
    const groups = queueChanges({ annotations: { items: { 'game/gold': { net: 2, min: 0 }, 'game/herb': { net: -1, min: -3 }, 'game/none': { net: 0, min: 0 } } } }, { labelOf: () => 'Game' });
    expect(groups.slice(1)).toEqual([{ owner: 'Game', values: [{ name: 'gold', net: 2, needs: null }, { name: 'herb', net: -1, needs: 3 }] }]);
  });

  it('the mana of the newest visit goes before what the maze wrote into the recording', () => {
    const [pool] = queueChanges({ manaAtEntry: 100, manaAtExit: 79, manaMin: 79, annotations: { mana: { net: 5, min: -10 }, items: {} } });
    expect(pool.values).toEqual([{ name: 'Mana', net: 5, needs: 10 }]);
    expect(queueChanges({ annotations: { mana: { net: 0, min: 0 }, items: {} } })[0].values).toEqual([{ name: 'Mana', net: 0, needs: null }]);
  });

  it('the words of the game for its items, and no "needs" for one that may go below zero', () => {
    substrateRegistry.clear();
    substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x', savedQueue: { itemNames: { teamMembers: 'team members' }, canOwe: ['standing'] } });
    const [, group] = queueChanges({ annotations: { items: { 'game/teamMembers': { net: 1, min: -2 }, 'game/standing': { net: 2, min: -1 } } } });
    expect(group.values).toEqual([{ name: 'team members', net: 1, needs: 2 }, { name: 'standing', net: 2, needs: null }]);
  });
});

it('the state word is the way out\'s; active while the queue is anywhere in the block', () => {
  const at = (index, completed = false) => ({ index, pathEntry: { completed } });
  const word = (actions, planned, more) => blockStateWord(actions, planned, { currentIndex: 3, isProcessing: true, unfitEntries: new Map([[5, 'skipped']]), ...more });
  expect([word([at(3), at(4)], at(4)), word([at(3), at(4)], at(4), { isProcessing: false }), word([at(2, true)], at(2, true)), word([at(5)], at(5)), word([], null)])
    .toEqual(['active', 'pending', 'completed', 'skipped', null]);
});

describe('a block that plays a queue', () => {
  const text = (s, open = true) => view.blockLines('A', 1, s, 'pending', open).textContent;
  it('collapsed: the way and the changes; expanded: the actions too', () => {
    expect(text(saved([queue(1, 'b')]), false)).toBe('from M → to BpendingMana: not measured');
    expect(text(saved([queue(1, 'b')]))).toContain('do dig ×3');
  });
  it('the exit by name where two lead to that room, and the queue\'s own door; the start; no exit; one that ends in the room', () => {
    expect(text(saved([queue(1, 'c2')], { planned: plan('c') }))).toContain('→ to ??? by c2 (planned: ??? by c)');
    expect(text(saved([queue(1, 'c')]))).toContain('→ to ??? by c (planned: B)');
    expect(text(saved([queue(1, 'b')]))).not.toContain('planned');
    expect(text(saved([queue(1, 'b')], { entrance: null }))).toContain('from the start →');
    expect(text(saved([queue(1, null)], { planned: null }))).toContain('→ no exit planned');
    expect(text(saved([queue(1, null)]))).toContain('→ ends in this room');
  });
  it('a substrate that draws its actions does', () => {
    substrateRegistry.clear();
    substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x', savedQueue: { draw: (el, { recording }) => el.append(`drawn ${recording.recordedAt}`) } });
    expect(text(saved([queue(4, 'b')]))).toContain('drawn 4');
  });
  it('the maze, by its own registry entry: signs, not words', () => {
    substrateRegistry.clear();
    substrateRegistry.register(mazeEntry);
    const lines = view.blockLines('A', 1, saved([queue(1, 'b', { substrate: mazeEntry.id, actions: [moveEntry('N', 3), moveEntry('E'), waitEntry(2)] })]), 'pending', true);
    expect(lines.byClass('loop-queue-action').map((k) => k.textContent)).toEqual(['↑ 3', '→', '◌ 2']);
  });
  it('"✕ Remove" takes the move out; not there without a move or while the rows stand', () => {
    view.buttons('A', 1, saved([queue(1, 'b')]), true).button('✕ Remove').on.click();
    expect(builder.removeActionAtIndex).toHaveBeenCalledWith(7);
    expect(view.buttons('A', 1, saved([queue(1, 'b')], { planned: null }), true).button('✕ Remove')).toBeUndefined();
    expect(view.buttons('A', 1, saved([queue(1, 'b')]), false).button('✕ Remove')).toBeUndefined();
  });
});

describe('a tap on a box', () => {
  const own = (id) => queue(id, 'b', { substrate: mazeEntry.id, actions: [moveEntry('N', 3), waitEntry(2)] });
  const told = (el) => el.byClass('saved-queue-told').filter((k) => !k.removed).map((k) => k.textContent);
  const tap = (el, at) => { const row = el.byClass('saved-queue-actions')[0]; row.on.click({ target: at === null ? row : row.byClass('loop-queue-action')[at] }); };
  const block = (s, instance = 1) => view.blockLines('A', instance, s, 'pending', true);
  beforeEach(() => { substrateRegistry.clear(); substrateRegistry.register(mazeEntry); });

  it('writes its hint under the row, in place of the one before; beside a box: it stays', () => {
    const el = block(saved([own(1)]));
    expect(told(el)).toEqual([]);
    tap(el, 0);
    expect(told(el)).toEqual(['move N ×3']);
    tap(el, null);
    expect(told(el)).toEqual(['move N ×3']);
    tap(el, 1);
    expect(told(el)).toEqual(['wait ×2']);
  });
  it('the same box again takes it away, also after a redraw; a redraw does not bring it back; a third tap does', () => {
    const s = saved([own(1)]);
    let el = block(s);
    tap(el, 0);
    tap(el, 0);
    expect([told(el), told(block(s))]).toEqual([[], []]);
    tap(el, 0);
    el = block(s);
    expect(told(el)).toEqual(['move N ×3']);
    tap(el, 0);
    expect([told(el), told(block(s))]).toEqual([[], []]);
  });
  it('the same place in another block or another recording is no second tap', () => {
    tap(block(saved([own(1)])), 0);
    const other = block(saved([own(1)]), 2);
    tap(other, 0);
    expect(told(other)).toEqual(['move N ×3']);
    const s = saved([own(1), own(2)]);
    rows(list(s))[1].button('▸').on.click();
    tap(rows(list(s))[0], 0);
    const second = rows(list(s))[1];
    tap(second, 0);
    expect(told(second)).toEqual(['move N ×3']);
  });
  it('a redraw keeps it; only in the block that was tapped, one in the whole panel', () => {
    const s = saved([own(1)]);
    tap(block(s), 1);
    const [first, second] = [block(s), block(s, 2)];
    expect([told(first), told(second)]).toEqual([['wait ×2'], []]);
    tap(second, 0);
    expect([told(first), told(second)]).toEqual([[], ['move N ×3']]);
  });
  it('it goes with its recording, and does not come back with it', () => {
    tap(block(saved([own(1)])), 0);
    expect(told(block(saved([own(2), own(1)])))).toEqual([]);
    expect(told(block(saved([own(1)])))).toEqual([]);
  });
  it('in the list too, in the row that was tapped', () => {
    const s = saved([own(1), own(2)]);
    rows(list(s))[1].button('▸').on.click();
    tap(rows(list(s))[1], 1);
    expect(rows(list(s)).map(told)).toEqual([[], ['wait ×2']]);
    tap(rows(list(s))[0], 0);
    expect(rows(list(s)).map(told)).toEqual([['move N ×3'], []]);
  });
  it('the list of one block and another block with the same recording: one hint, where the tap was', () => {
    const s = saved([own(1)]);
    const [other, inList] = [block(s, 2), list(s)];
    tap(other, 0);
    tap(inList, 1);
    expect([told(other), told(inList)]).toEqual([[], ['wait ×2']]);
    expect([told(block(s, 2)), told(list(s))]).toEqual([[], ['wait ×2']]); // drawn again
  });
  it('a box without a hint does nothing', () => {
    substrateRegistry.clear();
    const el = block(saved([queue(1, 'b')]));
    tap(el, 0);
    expect(told(el)).toEqual([]);
  });
});

describe('the list', () => {
  it('all of them; the one in the plan is marked, shows its actions and has no "Use"; on Record none is marked', () => {
    const s = saved([queue(1, 'b'), queue(2, 'c'), queue(3, null)]);
    let r = rows(list(s));
    expect(r.map((x) => [x.textContent.includes('in the plan'), x.textContent.includes('do dig'), !!x.button('Use')])).toEqual([[true, true, false], [false, false, true], [false, false, true]]);
    expect(r[2].textContent).toContain('ends in this room');
    mode = 'record';
    r = rows(view.selector('A', 1, s));
    expect(r.map((x) => !!x.button('Use'))).toEqual([true, true, true]);
  });

  it('by exit; an exit the player does not know is left out, unless a queue took it; nothing found is said', () => {
    const s = saved([queue(1, 'b'), queue(2, null)]);
    let el = list(s);
    const select = el.byClass('saved-queue-exit')[0];
    expect(select.kids.map((o) => o.textContent)).toEqual(['any exit', 'B', '??? by c', 'ends in this room']);
    select.value = select.kids[2].value;
    select.on.change();
    el = view.selector('A', 1, s);
    expect([rows(el).length, el.textContent.endsWith('No saved queue from here leaves to ??? by c.')]).toEqual([0, true]);
    expect(list(saved([queue(1, 'c2')])).byClass('saved-queue-exit')[0].kids.map((o) => o.textContent)).toContain('??? by c2');
  });

  it('"Use" says what it does to the plan only when the exit changes, and closes the list', () => {
    const r = rows(list(saved([queue(1, 'b'), queue(2, 'c'), queue(3, 'b')])));
    expect([r[1].button('Use').title, r[2].button('Use').title]).toEqual(['Use this queue. The plan then leaves to ???, and later entries that no longer fit turn grey.', undefined]);
    r[1].button('Use').on.click();
    expect([loopState.useSavedQueue.mock.calls, view.open]).toEqual([[['A', 1, 2]], null]);
  });

  it('the arrow shows and hides the actions of one', () => {
    const s = saved([queue(1, 'b'), queue(2, 'b')]);
    const r = rows(list(s));
    r[0].button('▾').on.click();
    r[1].button('▸').on.click();
    expect(rows(view.selector('A', 1, s)).map((x) => x.textContent.includes('do dig'))).toEqual([false, true]);
  });

  it('✕ asks; Cancel keeps it and the tick does not count; Delete deletes, and with the tick it never asks again', () => {
    const s = saved([queue(1, 'b'), queue(2, 'b')]);
    const asked = () => rows(view.selector('A', 1, s))[1];
    rows(list(s))[1].button('✕').on.click();
    expect(asked().textContent).toContain("Delete this saved queue?DeleteCancel Don't ask again");
    const tick = () => { const [box] = asked().all((k) => k.type === 'checkbox'); box.checked = true; box.on.change(); };
    tick();
    expect(asked().all((k) => k.type === 'checkbox')[0].checked).toBe(true); // drawn again: still ticked
    asked().button('Cancel').on.click();
    expect([settings.askBeforeDeletingQueue, loopState.deleteSavedQueue.mock.calls.length, !!asked().button('✕')]).toEqual([true, 0, true]);
    asked().button('✕').on.click();
    asked().button('Delete').on.click();
    expect([settings.askBeforeDeletingQueue, loopState.deleteSavedQueue.mock.calls]).toEqual([true, [['A', 2]]]);
    asked().button('✕').on.click();
    tick();
    asked().button('Delete').on.click();
    expect(settings.askBeforeDeletingQueue).toBe(false);
    asked().button('✕').on.click();
    expect(loopState.deleteSavedQueue.mock.calls.length).toBe(3);
  });
});

describe('May not finish', () => {
  const costs = (id, needs, more) => queue(id, 'b', { annotations: { mana: { net: -needs, min: -needs }, items: {} }, ...more });
  let expected, running, plan;
  beforeEach(() => {
    expected = { mana: 60, less: false, itemCount: () => null };
    running = false; plan = 'a';
    vi.spyOn(loopState, 'planText').mockImplementation(() => plan);
    vi.spyOn(loopState, 'isLoopRunning').mockImplementation(() => running);
  });
  const list = (s) => { if (!view.open) view.buttons('A', 1, s, true).button('Change queue…').on.click(); return view.selector('A', 1, s, expected && (() => expected)); };
  const ids = (el) => rows(el).map((r) => r.dataset.queueId).join(' ');
  const heading = (el) => el.byClass('saved-queue-short').map((h) => h.textContent);
  const reasons = (el) => el.byClass('saved-queue-reason').map((r) => r.textContent);

  it('stands below the others, each part newest first, with the reason; "Use" still works', () => {
    mode = 'manual'; // no queue is in the plan
    const el = list(saved([costs(4, 95), costs(3, 10), costs(2, 70), costs(1, 20)]));
    expect([ids(el), heading(el), reasons(el)]).toEqual(['3 1 4 2', ['May not finish (2)'], ['needs 95 mana, 60 expected', 'needs 70 mana, 60 expected']]);
    rows(el)[2].button('Use').on.click();
    expect(loopState.useSavedQueue).toHaveBeenCalledWith('A', 1, 4);
  });
  it('all are enough: no heading, today\'s order', () => {
    const el = list(saved([costs(2, 10), costs(1, 20)]));
    expect([ids(el), heading(el), reasons(el)]).toEqual(['2 1', [], []]);
  });
  it('the one in the plan keeps its place, has its reason, and is not in the number', () => {
    const el = list(saved([costs(3, 95), costs(2, 10), costs(1, 70)]));
    expect([ids(el), heading(el), reasons(el)]).toEqual(['3 2 1', ['May not finish (1)'], ['needs 95 mana, 60 expected', 'needs 70 mana, 60 expected']]);
  });
  it('after an Explore without a price', () => {
    expected.less = true;
    expect(reasons(list(saved([costs(2, 95), costs(1, 50)])))).toEqual(['needs 95 mana, less than 60 expected']);
  });
  it('two reasons are two lines', () => {
    expected.itemCount = () => 4;
    const both = costs(1, 95, { annotations: { mana: { net: -95, min: -95 }, items: { 'game/herbs': { net: -6, min: -6 } } } });
    expect(reasons(list(saved([both])))).toEqual(['needs 95 mana, 60 expected', 'needs 6 herbs, 4 expected']);
  });
  it('the filter: the number counts what is listed', () => {
    const s = saved([costs(3, 10), costs(2, 95), queue(1, 'c', { annotations: { mana: { net: -80, min: -80 }, items: {} } })]);
    list(s);
    view.open.exit = 'A/c';
    expect(heading(list(s))).toEqual(['May not finish (1)']);
  });
  it('while a loop runs nothing moves, also when the numbers of a queue change; until the plan changes or the list is opened again', () => {
    const at = (needs) => saved([costs(3, 10), costs(2, 20), costs(1, needs)]);
    list(at(95)); // opened before the loop runs
    running = true;
    expected = { ...expected, mana: 15 };
    expect([ids(list(at(10))), reasons(list(at(10)))]).toEqual(['3 2 1', ['needs 95 mana, 60 expected']]);
    plan = 'b';
    expect([ids(list(at(10))), heading(list(at(10)))]).toEqual(['3 1 2', ['May not finish (1)']]);
    expected.mana = 5;
    expect(heading(list(at(10)))).toEqual(['May not finish (1)']);
    view.open = null;
    expect(heading(list(at(10)))).toEqual(['May not finish (2)']); // 3 is in the plan
    running = false;
    expected.mana = 60;
    expect(heading(list(at(10)))).toEqual([]);
  });
  it('one saved while a loop runs has its reasons too, and the others keep theirs', () => {
    running = true;
    list(saved([costs(1, 10)]));
    expected = { ...expected, mana: 5 };
    expect(reasons(list(saved([costs(1, 10), costs(2, 95)])))).toEqual(['needs 95 mana, 5 expected']); // 1 has none, as before
  });
  it('nothing known: as before', () => {
    expected = null;
    const el = list(saved([costs(2, 95), costs(1, 10)]));
    expect([ids(el), heading(el), reasons(el)]).toEqual(['2 1', [], []]);
  });
});

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hasSomethingNew, pageGame } from './finishedGame.js';

const has = (item) => ({ type: 'item_check', item });
const loc = (name, id, item = 'Filler') => ({ name, id, item: { name: item, player: 1 } });

/** Two numbered checks and an event goal ('Beat It' holds Victory). */
function game(over = {}) {
  return {
    seed_name: 'S1',
    player_names: { 1: 'Ann' },
    world: { 1: { game: 'Quest' } },
    game_info: { 1: { completion_condition: has('Victory') } },
    regions: { 1: { Menu: { locations: [loc('A', 11), loc('B', 12), loc('Beat It', null, 'Victory')] } } },
    ...over,
  };
}
const page = (checkedLocations, inventory = {}) => ({ checkedLocations, inventory });

describe('pageGame', () => {
  it('a new game and an almost finished one are not finished', () => {
    expect(pageGame(game(), 1, page([]))).toEqual({ finished: false, goal: false, allChecks: false, playerName: 'Ann' });
    expect(pageGame(game(), 1, page(['A'])).finished).toBe(false);
  });

  it('every numbered check done is finished, without the goal event', () => {
    expect(pageGame(game(), '1', page(['B', 'A']))).toMatchObject({ finished: true, goal: false, allChecks: true });
  });

  it('the goal marked as reached is finished, with checks still open', () => {
    expect(pageGame(game(), 1, page(['Beat It']))).toMatchObject({ finished: true, goal: true, allChecks: false });
    expect(pageGame(game(), 1, page([], { Victory: 1 }))).toMatchObject({ finished: true, goal: true });
  });

  it('an item held zero times is not held', () => {
    expect(pageGame(game(), 1, page([], { Victory: 0 })).goal).toBe(false);
  });

  it('a goal at a numbered location is read from the items', () => {
    const doc = game({ regions: { 1: { Menu: { locations: [loc('A', 11), loc('End', 12, 'Victory')] } } } });
    expect(pageGame(doc, 1, page(['End'], { Victory: 1 }))).toMatchObject({ goal: true, allChecks: false });
  });

  it.each([
    ['always true', { type: 'constant', value: true }],
    ['missing', undefined],
    ['one that needs game code', { type: 'helper', name: 'no_such_helper', args: [] }],
  ])('a goal rule that is %s never counts; every check done still does', (_label, rule) => {
    const doc = game({ game_info: { 1: { completion_condition: rule } } });
    expect(pageGame(doc, 1, page(['A'], { Victory: 1 })).finished).toBe(false);
    expect(pageGame(doc, 1, page(['A', 'B']))).toMatchObject({ finished: true, goal: false });
  });

  it('a goal rule that the items answer only in part is not a yes', () => {
    const rule = { type: 'and', conditions: [has('Victory'), { type: 'helper', name: 'no_such_helper', args: [] }] };
    const doc = game({ game_info: { 1: { completion_condition: rule } } });
    expect(pageGame(doc, 1, page([], { Victory: 1 })).goal).toBe(false);
  });

  it('no numbered checks is not "every check done"; nor is another player\'s game', () => {
    const doc = game({ regions: { 1: { Menu: { locations: [loc('X', null), loc('Y', 0)] } } } });
    expect(pageGame(doc, 1, page(['X', 'Y'])).finished).toBe(false);
    expect(pageGame(game(), 2, page(['A', 'B'])).finished).toBe(false);
  });

  it('nothing loaded, no player or no state: not finished', () => {
    for (const args of [[null, 1, page([])], [game(), null, page(['A', 'B'])], [game(), 1, null]]) {
      expect(pageGame(...args).finished).toBe(false);
    }
  });
});

describe('hasSomethingNew', () => {
  const ADDRESS = 'ws://host:1';
  const known = (over = {}) => ({
    address: ADDRESS, seedName: 'S1', player: '1', names: new Set(['A', 'B']), goalOpen: false, ...over,
  });
  const ask = (checked, k, doc = game(), address = ADDRESS) => hasSomethingNew(doc, 1, page(checked), address, k);

  it('finished online: nothing new, the goal included', () => {
    expect(ask(['A', 'B', 'Beat It'], known())).toBe(false);
  });

  it('one check the server does not have is new', () => {
    expect(ask(['A', 'B'], known({ names: new Set(['A']) }))).toBe(true);
  });

  it('a goal the app can report and has not is new', () => {
    expect(ask(['A', 'B', 'Beat It'], known({ goalOpen: true }))).toBe(true);
    expect(ask(['A', 'B'], known({ goalOpen: true }))).toBe(false);
  });

  it('nothing remembered (a first connect, a reloaded page): every check and the goal are new', () => {
    expect(ask(['A'], null)).toBe(true);
    expect(ask(['Beat It'], null)).toBe(true);
    expect(ask([], null)).toBe(false);
  });

  it.each([
    ['address', { address: 'ws://host:2' }],
    ['seed', { seedName: 'S2' }],
    ['player', { player: '2' }],
  ])('what is remembered from another %s does not count', (_label, over) => {
    expect(ask(['A', 'B'], known(over))).toBe(true);
    expect(ask(['Beat It'], known(over))).toBe(true);
  });

  it('rules without a seed: their checks are never sent, so nothing is new', () => {
    expect(ask(['A', 'B', 'Beat It'], null, game({ seed_name: undefined }))).toBe(false);
  });
});

describe('the committed presets', () => {
  const PRESETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'presets');
  const load = (dir) => {
    const seed = readdirSync(join(PRESETS, dir)).find((n) => n.startsWith('AP_'));
    const file = readdirSync(join(PRESETS, dir, seed)).find((n) => n.endsWith('_rules.json'));
    return JSON.parse(readFileSync(join(PRESETS, dir, seed, file), 'utf8'));
  };

  // An event goal, a proof, a goal that needs game code, a goal rule that is always true.
  it.each(['adventure', 'metamath_vanilla', 'v6', 'seedling_atlas'])('%s: unfinished at the start, finished with every check', (dir) => {
    const doc = load(dir);
    const p = Object.keys(doc.regions)[0];
    const names = Object.values(doc.regions[p]).flatMap((r) => (r.locations || []).filter((l) => l.id).map((l) => l.name));
    expect(names.length).toBeGreaterThan(0);
    const start = Object.fromEntries((doc.starting_items?.[p] || []).map((n) => [n, 1]));
    expect(pageGame(doc, p, page([], start)).finished).toBe(false);
    expect(pageGame(doc, p, page(names.slice(1), start)).allChecks).toBe(false);
    expect(pageGame(doc, p, page(names, start))).toMatchObject({ finished: true, allChecks: true });
  });
});

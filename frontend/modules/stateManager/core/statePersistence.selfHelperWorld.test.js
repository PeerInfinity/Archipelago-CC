/**
 * The self-snapshot's `hasItem`/`countItem` hand a game's `has`/`count` helper the
 * loaded player's `world` (sdc-player1-tidy-3).
 *
 * The defect: `_createSelfSnapshotInterface` built a staticData for the helper with
 * no `world`, so a helper that reads options from `world[p].options` saw none and
 * answered false. It was found on SoE's `has` (P_ALLOW_OOB / P_ALLOW_SEQUENCE_BREAKS
 * read out_of_bounds / sequence_breaks, 2 = "logic"). SoE's JS module was removed
 * 2026-11-29 (js-helpers-removal), so `optionHas` below stands in for it with the
 * same option read.
 *
 * Mutant: drop `world` from `helperStaticData` and the ON rows go red.
 */
import { describe, it, expect } from 'vitest';
import { _createSelfSnapshotInterface } from './statePersistence.js';

// Answers true for an option name whose value on the loaded player is 2 ("logic"),
// reading world[playerId].options the way SoE's removed `has` did.
const optionHas = {
  has: (snapshot, staticData, name) =>
    staticData.world?.[staticData.playerId]?.options?.[name] === 2,
};

function slot2(helperFunctions, p2Options) {
  return {
    playerId: '2',
    inventory: {},
    itemData: {},
    gameInfo: {},
    settings: {},
    progressionMapping: {},
    helperFunctions,
    rules: {
      world: {
        1: { game: 'Secret of Evermore', options: { out_of_bounds: 0, sequence_breaks: 0 } },
        2: { game: 'Secret of Evermore', options: p2Options },
      },
    },
    _hasItem: () => false,
    _countItem: () => 0,
    _logDebug() {},
  };
}

describe('self-snapshot helper staticData carries world', () => {
  it("hasItem: an option-reading has sees player 2's out_of_bounds / sequence_breaks ON", () => {
    const sm = slot2(optionHas, { out_of_bounds: 2, sequence_breaks: 2 });
    const snap = _createSelfSnapshotInterface(sm);
    expect(snap.hasItem('out_of_bounds')).toBe(true);
    expect(snap.hasItem('sequence_breaks')).toBe(true);
  });

  it('hasItem: the same flags OFF on player 2 stay false (player 1 is not read)', () => {
    const sm = slot2(optionHas, { out_of_bounds: 0, sequence_breaks: 0 });
    sm.rules.world[1].options = { out_of_bounds: 2, sequence_breaks: 2 };
    const snap = _createSelfSnapshotInterface(sm);
    expect(snap.hasItem('out_of_bounds')).toBe(false);
    expect(snap.hasItem('sequence_breaks')).toBe(false);
  });

  it("countItem: a count helper sees the loaded player's option ON", () => {
    const helpers = {
      count: (snapshot, staticData, name) =>
        staticData.world?.[staticData.playerId]?.options?.[name] ?? -1,
    };
    const snap = _createSelfSnapshotInterface(slot2(helpers, { bonus_keys: 3 }));
    expect(snap.countItem('bonus_keys')).toBe(3);
  });
});

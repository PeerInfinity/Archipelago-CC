/** What the client tells the "Load another player's world?" question about its connection. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { connectedSlot } from './connectedSlot.js';
import { setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';

const handler = (over = {}) => ({
  getClientSlot: () => 2, slotInfo: { 2: { name: 'Ben', game: 'Maze' } }, clientSlotName: 'typed', clientGameName: 'other',
  roomInfo: { seed_name: '77' }, ...over,
});
afterEach(() => setSlotRulesPending(null));

describe('connectedSlot', () => {
  it('is null until the server has logged the slot in', () => {
    expect(connectedSlot(handler({ getClientSlot: () => null }), {}, () => null)).toBeNull();
  });

  it('names the slot as the server does, and the loaded world', () => {
    const connection = { disconnect: vi.fn() };
    const rules = {};
    const slot = connectedSlot(handler(), connection, () => ({ rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } }));
    expect(slot).toMatchObject({ name: 'Ben', game: 'Maze', seed: '77', waitingForRules: false, loaded: { playerId: '1' } });
    expect(slot.loaded.rulesData).toBe(rules);
    slot.disconnect();
    expect(connection.disconnect).toHaveBeenCalledOnce();
  });

  it('a seedless room has no seed, and pending rules are said', () => {
    setSlotRulesPending({ game: 'Maze', kind: 'wait' });
    expect(connectedSlot(handler({ roomInfo: { seed_name: '' } }), {}, () => null))
      .toMatchObject({ seed: null, waitingForRules: true, loaded: null });
  });
});

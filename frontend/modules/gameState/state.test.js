import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GameState, MANA_SLIVER_SPENDS } from './state.js';

function makeBus() {
  const events = [];
  return {
    events,
    publish: (name, data) => events.push({ name, data }),
    subscribe: () => () => {},
  };
}

describe('GameState — loop-mode resource API', () => {
  let bus, gs;
  beforeEach(() => {
    bus = makeBus();
    gs = new GameState(bus);
  });

  describe('default state', () => {
    it('starts at full mana', () => {
      expect(gs.getCurrentMana()).toBe(100);
      expect(gs.getMaxMana()).toBe(100);
      expect(gs.getManaPerItem()).toBe(10);
    });

    it('starts with no XP and no debt', () => {
      expect(gs.getManaDebt()).toBe(0);
      expect(gs.regionXP.size).toBe(0);
    });

    it('starts with loop mode inactive', () => {
      expect(gs.getLoopModeActive()).toBe(false);
      expect(gs.isLoopModeActive).toBe(false);
    });
  });

  describe('setLoopModeActive', () => {
    it('flips the flag and emits gameState:loopModeChanged on change', () => {
      gs.setLoopModeActive(true);
      expect(gs.getLoopModeActive()).toBe(true);
      const ev = bus.events.find((e) => e.name === 'gameState:loopModeChanged');
      expect(ev).toBeDefined();
      expect(ev.data).toEqual({ active: true });
    });

    it('does not re-emit when the value is unchanged', () => {
      gs.setLoopModeActive(true);
      bus.events.length = 0;
      gs.setLoopModeActive(true);
      expect(bus.events.find((e) => e.name === 'gameState:loopModeChanged')).toBeUndefined();
    });

    it('coerces truthiness and emits on a real toggle back to false', () => {
      gs.setLoopModeActive('yes'); // truthy → true
      expect(gs.getLoopModeActive()).toBe(true);
      bus.events.length = 0;
      gs.setLoopModeActive(0); // falsy → false
      expect(gs.getLoopModeActive()).toBe(false);
      const ev = bus.events.find((e) => e.name === 'gameState:loopModeChanged');
      expect(ev.data).toEqual({ active: false });
    });
  });

  describe('deductMana', () => {
    it('reduces currentMana and emits gameState:manaChanged', () => {
      gs.deductMana(25);
      expect(gs.getCurrentMana()).toBe(75);
      const ev = bus.events.find((e) => e.name === 'gameState:manaChanged');
      expect(ev).toBeDefined();
      expect(ev.data).toEqual({ current: 75, max: 100 });
    });

    it('clamps to 0 when mana would go negative (no-debt mode)', () => {
      gs.deductMana(150);
      expect(gs.getCurrentMana()).toBe(0);
    });

    it('allows negative mana and tracks debt when noManaDepletionReset is on', () => {
      gs.setNoManaDepletionReset(true);
      gs.deductMana(150);
      expect(gs.getCurrentMana()).toBe(-50);
      expect(gs.getManaDebt()).toBe(50);
    });

    it('handles fractional deductions (float mana)', () => {
      gs.deductMana(4.17);
      expect(gs.getCurrentMana()).toBeCloseTo(95.83, 5);
    });

    it('returns the new currentMana', () => {
      expect(gs.deductMana(30)).toBe(70);
    });

    // ⚖ LOOPS-I2: a pool spent down in n equal fractional spends keeps ~1e-14
    // for about 2 n in 5 (raw float), and a `<= 0` depletion test then fires
    // one spend late. deductMana snaps float noise to exactly 0.
    describe('the sliver snap (LOOPS-I2)', () => {
      const NS = Array.from({ length: 59 }, (_, i) => i + 2); // 2…60
      const rawPoolAfter = (n) => {
        let p = 100;
        for (let k = 0; k < n; k++) p = p - 100 / n;
        return p;
      };
      const slivered = NS.filter((n) => rawPoolAfter(n) > 0);

      it('the fixture slivers in raw float (the pin below has teeth)', () => {
        expect(slivered.length).toBeGreaterThan(0);
      });

      it.each(NS)('pool 100 spent in n = %i equal spends ends at EXACTLY 0, on spend n', (n) => {
        gs.currentMana = 100;
        for (let k = 1; k < n; k++) {
          gs.deductMana(100 / n);
          expect(gs.getCurrentMana()).toBeGreaterThan(0);
        }
        gs.deductMana(100 / n);
        expect(gs.getCurrentMana()).toBe(0);
      });

      it('a deliberate small remainder is kept (0.01, the in-app tests\' "one step from empty")', () => {
        gs.deductMana(gs.getCurrentMana() - 0.01);
        expect(gs.getCurrentMana()).toBeCloseTo(0.01, 12);
      });

      it('debt mode is unchanged: the raw float result, slivers and debt alike', () => {
        for (const n of slivered) {
          const g = new GameState(makeBus());
          g.setNoManaDepletionReset(true);
          for (let k = 0; k < n; k++) g.deductMana(100 / n);
          expect(g.getCurrentMana()).toBe(rawPoolAfter(n));
          expect(g.getManaDebt()).toBe(0);
        }
        const g = new GameState(makeBus());
        g.setNoManaDepletionReset(true);
        g.deductMana(100 + 1e-12);
        expect(g.getCurrentMana()).toBe(100 - (100 + 1e-12));
        expect(g.getManaDebt()).toBe(Math.abs(100 - (100 + 1e-12)));
      });
    });
  });

  describe('the pool worked out from the loop\'s own mana and the held items (a per-item table)', () => {
    const items = { A: 3, B: 1 };
    const table = { A: 7, B: 19 };
    const given = 3 * 7 + 19;
    const snap = (inventory) => ({ inventory });
    const withTable = (inventory = items) => {
      const g = new GameState(makeBus());
      g.setPerItemManaTable(table, 10);
      g.recalculateMaxMana(snap(inventory));
      return g;
    };

    it('items count at once, and an item that goes away and comes back gives the same pool', () => {
      const g = withTable({});
      g.deductMana(30.5);
      g.recalculateMaxMana(snap(items));
      expect([g.getCurrentMana(), g.getMaxMana()]).toEqual([100 - 30.5 + given, 100 + given]);
      g.recalculateMaxMana(snap({}));
      expect([g.getCurrentMana(), g.getMaxMana()]).toEqual([100 - 30.5, 100]);
      g.recalculateMaxMana(snap(items));
      expect([g.getCurrentMana(), g.getMaxMana()]).toEqual([100 - 30.5 + given, 100 + given]);
    });

    it('setting or clearing the table does not move the pool', () => {
      const g = withTable();
      const pool = g.getCurrentMana();
      g.setPerItemManaTable({ A: 1 }, 0);
      expect(g.getCurrentMana()).toBe(pool);
      g.setPerItemManaTable(null);
      expect(g.getCurrentMana()).toBe(pool);
    });

    // The pool is the same size without a table (a bonus instead of items): that one is the pool as it always was.
    const plain = () => {
      const g = new GameState(makeBus());
      g.setSubstrateMaxManaBonus('x', given);
      g.refillMana();
      return g;
    };

    it.each(Array.from({ length: 59 }, (_, i) => i + 2))(
      'a pool spent in n = %i equal fractional spends ends at EXACTLY 0 on spend n, as without a table, with an item away in the middle too', (n) => {
        const full = 100 + given;
        for (const away of [false, true]) {
          const g = withTable();
          const p = plain();
          expect([g.getCurrentMana(), p.getCurrentMana()]).toEqual([full, full]);
          const emptied = [0, 0];
          for (let k = 1; k <= n; k++) {
            if (away && k === Math.ceil(n / 2)) {
              g.recalculateMaxMana(snap({ B: 1 }));
              g.recalculateMaxMana(snap(items));
            }
            [g, p].forEach((x, i) => { if (x.deductMana(full / n) <= 0 && !emptied[i]) emptied[i] = k; });
          }
          expect(emptied).toEqual([n, n]);
          expect(g.getCurrentMana()).toBe(0);
        }
      });
  });

  describe('without a per-item table the pool is the plain number it always was', () => {
    it('every value and every manaChanged event equals plain arithmetic, fractions and debt mode included', () => {
      let seed = 1;
      const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
      const g = new GameState(makeBus());
      const own = { pool: 100, max: 100, debt: 0, debtMode: false, bonus: 0, count: 0, counted: true };
      const want = [];
      const said = () => want.push({ current: own.pool, max: own.max });
      const remax = () => { own.max = 100 + own.bonus + (own.counted ? own.count * g.getManaPerItem() : 0); said(); };
      let saved = null;
      const acts = [
        () => { const n = random() * 30; g.deductMana(n);
          const left = own.pool - n;
          const noise = 0.5 * Number.EPSILON * Math.max(Math.abs(own.max), Math.abs(own.pool), n) * MANA_SLIVER_SPENDS;
          if (own.debtMode) { if (left < 0) own.debt = Math.max(own.debt, -left); own.pool = left; } else own.pool = left <= noise ? 0 : left;
          said(); },
        () => { const n = random() * 20; g.gainMana(n); own.pool += n; said(); },
        () => { g.refillMana(); own.pool = own.max; said(); },
        () => { g.triggerLoopReset(); own.pool = own.max; own.debt = 0; said(); },
        () => { own.bonus = random() * 50; g.setSubstrateMaxManaBonus('x', own.bonus); remax(); },
        () => { own.counted = !own.counted; g.setIncludePerItemMaxMana(own.counted); remax(); },
        () => { own.count = Math.floor(random() * 5); g.recalculateMaxMana({ inventory: { A: own.count } }); remax(); },
        () => { own.debtMode = !own.debtMode; g.setNoManaDepletionReset(own.debtMode); },
        () => { saved = { text: JSON.stringify(g.getOwnMana()), pool: own.pool }; },
        () => { if (saved) { g.setOwnMana(JSON.parse(saved.text)); own.pool = saved.pool; } },
        () => { g.setPerItemManaTable(null); remax(); },
      ];
      for (let step = 0; step < 5000; step++) {
        // Spends are drawn most often, so the pool does reach 0.
        acts[Math.max(0, Math.floor(random() * (acts.length + 8)) - 8)]();
        if (!Object.is(g.currentMana, own.pool) || g.getMaxMana() !== own.max || g.getManaDebt() !== own.debt) {
          expect([step, g.currentMana, g.getMaxMana(), g.getManaDebt()]).toEqual([step, own.pool, own.max, own.debt]);
        }
      }
      expect(g.eventBus.events.filter((e) => e.name === 'gameState:manaChanged').map((e) => e.data)).toEqual(want);
      expect(want.filter((e) => e.current === 0).length, 'the pool was emptied').toBeGreaterThan(0);
      expect(want.filter((e) => e.current < 0).length, 'debt mode went below 0').toBeGreaterThan(0);
    });
  });

  describe('refillMana', () => {
    it('restores currentMana to maxMana and emits event', () => {
      gs.deductMana(40);
      bus.events.length = 0;
      gs.refillMana();
      expect(gs.getCurrentMana()).toBe(100);
      expect(bus.events.find((e) => e.name === 'gameState:manaChanged')).toBeDefined();
    });
  });

  describe('gainMana', () => {
    it('increases currentMana and emits gameState:manaChanged', () => {
      gs.deductMana(50);
      bus.events.length = 0;
      gs.gainMana(20);
      expect(gs.getCurrentMana()).toBe(70);
      const ev = bus.events.find((e) => e.name === 'gameState:manaChanged');
      expect(ev).toBeDefined();
      expect(ev.data).toEqual({ current: 70, max: 100 });
    });

    it('is NOT clamped — maxMana is starting mana, not a ceiling', () => {
      gs.deductMana(10);
      gs.gainMana(50);
      expect(gs.getCurrentMana()).toBe(140);
      gs.gainMana(60);
      expect(gs.getCurrentMana()).toBe(200);
    });

    it('ignores zero, negative, and non-numeric amounts', () => {
      gs.deductMana(50);
      bus.events.length = 0;
      expect(gs.gainMana(0)).toBe(50);
      expect(gs.gainMana(-10)).toBe(50);
      expect(gs.gainMana('nope')).toBe(50);
      expect(bus.events.length).toBe(0);
    });

    it('handles fractional gains and returns the new value', () => {
      gs.deductMana(50);
      expect(gs.gainMana(4.17)).toBeCloseTo(54.17, 5);
    });
  });

  describe('recalculateMaxMana', () => {
    it('recomputes maxMana from a snapshot inventory', () => {
      const snapshot = { inventory: { sword: 1, shield: 2, key: 0 } };
      gs.recalculateMaxMana(snapshot);
      // base 100 + (3 items * 10 manaPerItem) = 130
      expect(gs.getMaxMana()).toBe(130);
    });

    it('does NOT cap currentMana when new max is lower (max = starting mana, not ceiling)', () => {
      gs.currentMana = 100;
      gs.recalculateMaxMana({ inventory: {} }); // → max 100
      expect(gs.getCurrentMana()).toBe(100);

      gs.currentMana = 200;
      gs.recalculateMaxMana({ inventory: {} });
      expect(gs.getCurrentMana()).toBe(200);
    });

    it('emits gameState:manaChanged', () => {
      gs.recalculateMaxMana({ inventory: { a: 1 } });
      expect(bus.events.find((e) => e.name === 'gameState:manaChanged')).toBeDefined();
    });
  });

  describe('per-item starting mana (ActionNodes: each item\'s boost, default the flat term)', () => {
    const INV = { 'Strength Boost': 1, 'Pocket Money': 2, Other: 1 };
    const flatOf = (inv) => gs.defaultMaxMana
      + Object.values(inv).reduce((a, n) => a + n, 0) * gs.getManaPerItem();

    it('⛔ PIN: with no table (every non-ActionNodes world) maxMana is the flat count × manaPerItem, unchanged', () => {
      expect(gs.getPerItemManaTable()).toBeNull();
      gs.recalculateMaxMana({ inventory: INV });
      expect(gs.getMaxMana()).toBe(flatOf(INV));
    });

    it('a table gives each item its own mana; an item with no row takes the default', () => {
      gs.setPerItemManaTable({ 'Strength Boost': 0, 'Pocket Money': 3 }, 7);
      gs.recalculateMaxMana({ inventory: INV });
      expect(gs.getMaxMana()).toBe(gs.defaultMaxMana + 0 * 1 + 3 * 2 + 7 * 1);
    });

    it('every row at the default agrees with the flat term exactly', () => {
      const per = gs.getManaPerItem();
      gs.setPerItemManaTable(Object.fromEntries(Object.keys(INV).map((k) => [k, per])), per);
      gs.recalculateMaxMana({ inventory: INV });
      expect(gs.getMaxMana()).toBe(flatOf(INV));
    });

    it('setting and clearing the table recompute at once from the cached inventory', () => {
      gs.recalculateMaxMana({ inventory: INV });
      gs.setPerItemManaTable({ 'Strength Boost': 0, 'Pocket Money': 0, Other: 0 });
      expect(gs.getMaxMana()).toBe(gs.defaultMaxMana);
      gs.setPerItemManaTable(null);
      expect(gs.getMaxMana()).toBe(flatOf(INV));
    });

    it('the includePerItemMaxMana toggle still governs the whole item term', () => {
      gs.setPerItemManaTable({ 'Pocket Money': 5 });
      gs.recalculateMaxMana({ inventory: INV });
      gs.setIncludePerItemMaxMana(false);
      expect(gs.getMaxMana()).toBe(gs.defaultMaxMana);
    });
  });

  describe('region XP', () => {
    it('initializes XP data on first access', () => {
      const data = gs.getRegionXP('Forest');
      expect(data).toEqual({ level: 0, xp: 0, xpForNextLevel: 100 });
    });

    it('returns the same object on subsequent reads (live reference)', () => {
      const a = gs.getRegionXP('Cave');
      const b = gs.getRegionXP('Cave');
      expect(a).toBe(b);
    });

    it('addRegionXP accumulates without leveling below threshold', () => {
      gs.addRegionXP('Town', 50);
      const data = gs.getRegionXP('Town');
      expect(data.level).toBe(0);
      expect(data.xp).toBe(50);
      // No level-up event yet
      expect(bus.events.filter((e) => e.name === 'gameState:xpChanged')).toEqual([]);
    });

    it('addRegionXP triggers level-up at threshold and fires gameState:xpChanged', () => {
      gs.addRegionXP('Town', 120); // 100 needed for L1, 20 leftover
      const data = gs.getRegionXP('Town');
      expect(data.level).toBe(1);
      expect(data.xp).toBe(20);
      expect(data.xpForNextLevel).toBe(120); // 100 + 1*20
      const ev = bus.events.find((e) => e.name === 'gameState:xpChanged');
      expect(ev).toBeDefined();
      expect(ev.data.regionName).toBe('Town');
    });

    it('addRegionXP can chain multiple level-ups in one call', () => {
      gs.addRegionXP('Town', 1000);
      const data = gs.getRegionXP('Town');
      expect(data.level).toBeGreaterThan(1);
      // One xpChanged event per level-up
      expect(bus.events.filter((e) => e.name === 'gameState:xpChanged').length).toBe(data.level);
    });
  });

  describe('triggerLoopReset', () => {
    it('refills mana and resets manaDebt', () => {
      gs.setStartRegions(['Menu']);
      gs.deductMana(80);
      gs.manaDebt = 5;
      bus.events.length = 0;

      gs.triggerLoopReset();

      expect(gs.getCurrentMana()).toBe(100);
      expect(gs.getManaDebt()).toBe(0);
    });

    it('preserves the path and regionInstanceCounts (queue persists across loop resets)', () => {
      // Phase 6h followup: clearing the path on loop reset wiped the
      // loops queue every time the player ran out of mana mid-walk,
      // breaking the Cavernous-style "re-run the same queue" model.
      // Loops module subscribes to gameState:loopReset to reset its
      // per-action progress separately.
      gs.setStartRegions(['Menu']);
      gs.path = [
        { type: 'regionMove', destinationRegion: 'A', sourceRegion: 'Menu', instanceNumber: 1 },
        { type: 'customAction', actionName: 'explore', sourceRegion: 'A', instanceNumber: 1 },
      ];
      gs.regionInstanceCounts.set('A', 1);

      gs.triggerLoopReset();

      expect(gs.getPath().length).toBe(2);
      expect(gs.getRegionCounts().get('A')).toBe(1);
    });

    it('emits gameState:loopReset and gameState:manaChanged (path is untouched, no pathUpdated)', () => {
      gs.setStartRegions(['Menu']);
      bus.events.length = 0;
      gs.triggerLoopReset();
      const names = bus.events.map((e) => e.name);
      expect(names).toContain('gameState:loopReset');
      expect(names).toContain('gameState:manaChanged');
      expect(names).not.toContain('gameState:pathUpdated');
    });

    it('does NOT change currentRegion (caller dispatches user:regionMove)', () => {
      gs.setStartRegions(['Menu']);
      gs.setCurrentRegion('Far');
      gs.triggerLoopReset();
      expect(gs.getCurrentRegion()).toBe('Far');
    });

    it('increments loopResetCount and includes it in the event payload', () => {
      gs.setStartRegions(['Menu']);
      expect(gs.getLoopResetCount()).toBe(0);
      bus.events.length = 0;
      gs.triggerLoopReset();
      expect(gs.getLoopResetCount()).toBe(1);
      const ev = bus.events.find((e) => e.name === 'gameState:loopReset');
      expect(ev.data.resetCount).toBe(1);

      gs.triggerLoopReset();
      gs.triggerLoopReset();
      expect(gs.getLoopResetCount()).toBe(3);
    });
  });

  describe('substrate max-mana bonuses', () => {
    it('defaults to 0 for an unregistered substrate', () => {
      expect(gs.getSubstrateMaxManaBonus('jta')).toBe(0);
    });

    it('contributes additively to maxMana', () => {
      // base 100, no items, no bonuses → 100
      expect(gs.getMaxMana()).toBe(100);
      gs.setSubstrateMaxManaBonus('jta', 50);
      expect(gs.getMaxMana()).toBe(150);
      gs.setSubstrateMaxManaBonus('maze', 25);
      expect(gs.getMaxMana()).toBe(175);
    });

    it('updates the existing bonus rather than accumulating', () => {
      gs.setSubstrateMaxManaBonus('jta', 50);
      gs.setSubstrateMaxManaBonus('jta', 30);
      expect(gs.getSubstrateMaxManaBonus('jta')).toBe(30);
      expect(gs.getMaxMana()).toBe(130);
    });

    it('stacks with the AP-item term', () => {
      gs.recalculateMaxMana({ inventory: { sword: 2 } });
      // 100 + 2*10 = 120
      expect(gs.getMaxMana()).toBe(120);
      gs.setSubstrateMaxManaBonus('jta', 40);
      // 100 + 40 + 2*10 = 160
      expect(gs.getMaxMana()).toBe(160);
    });

    it('emits gameState:manaChanged on update', () => {
      bus.events.length = 0;
      gs.setSubstrateMaxManaBonus('jta', 30);
      expect(bus.events.find((e) => e.name === 'gameState:manaChanged')).toBeDefined();
    });

    it('does NOT cap currentMana when a bonus is removed (max = starting mana, not ceiling)', () => {
      gs.setSubstrateMaxManaBonus('jta', 100); // max 200
      gs.currentMana = 200;
      gs.setSubstrateMaxManaBonus('jta', 0);   // max back to 100
      expect(gs.getCurrentMana()).toBe(200);
    });

    it('getAllSubstrateMaxManaBonuses returns a copy', () => {
      gs.setSubstrateMaxManaBonus('jta', 10);
      const copy = gs.getAllSubstrateMaxManaBonuses();
      copy.set('jta', 999);
      expect(gs.getSubstrateMaxManaBonus('jta')).toBe(10);
    });
  });

  describe('includePerItemMaxMana toggle', () => {
    it('defaults to true (preserves prior behavior)', () => {
      expect(gs.getIncludePerItemMaxMana()).toBe(true);
    });

    it('disabling removes the AP-item contribution', () => {
      gs.recalculateMaxMana({ inventory: { a: 3 } }); // 100 + 30 = 130
      expect(gs.getMaxMana()).toBe(130);
      gs.setIncludePerItemMaxMana(false);
      expect(gs.getMaxMana()).toBe(100);
    });

    it('re-enabling re-adds the contribution using cached itemCount', () => {
      gs.recalculateMaxMana({ inventory: { a: 5 } }); // cached count = 5
      gs.setIncludePerItemMaxMana(false);
      expect(gs.getMaxMana()).toBe(100);
      gs.setIncludePerItemMaxMana(true);
      expect(gs.getMaxMana()).toBe(150);
    });

    it('still respects substrate bonuses when disabled', () => {
      gs.recalculateMaxMana({ inventory: { a: 3 } });
      gs.setSubstrateMaxManaBonus('jta', 50);
      gs.setIncludePerItemMaxMana(false);
      // 100 + 50 (no item term) = 150
      expect(gs.getMaxMana()).toBe(150);
    });

    it('emits gameState:manaChanged on toggle', () => {
      bus.events.length = 0;
      gs.setIncludePerItemMaxMana(false);
      expect(bus.events.find((e) => e.name === 'gameState:manaChanged')).toBeDefined();
    });
  });

  describe('reset() clears the new max-mana state', () => {
    it('clears substrate bonuses, itemCount, and loopResetCount; preserves the toggle', () => {
      gs.setStartRegions(['Menu']);
      gs.recalculateMaxMana({ inventory: { a: 2 } });
      gs.setSubstrateMaxManaBonus('jta', 50);
      gs.triggerLoopReset();
      gs.triggerLoopReset();
      gs.setIncludePerItemMaxMana(false);
      expect(gs.getMaxMana()).toBe(150); // 100 + 50, item term off

      gs.reset();

      expect(gs.getAllSubstrateMaxManaBonuses().size).toBe(0);
      expect(gs.getLoopResetCount()).toBe(0);
      // toggle is a setting, preserved across reset
      expect(gs.getIncludePerItemMaxMana()).toBe(false);
      // maxMana back to default; no item term applied (toggle off)
      expect(gs.getMaxMana()).toBe(100);
      expect(gs.getCurrentMana()).toBe(100);
    });
  });

  describe('serialize / deserialize round-trip of new max-mana state', () => {
    it('round-trips substrate bonuses, itemCount, toggle, and loopResetCount', () => {
      gs.setStartRegions(['Menu']);
      gs.recalculateMaxMana({ inventory: { a: 3 } });
      gs.setSubstrateMaxManaBonus('jta', 40);
      gs.setSubstrateMaxManaBonus('maze', 10);
      gs.setIncludePerItemMaxMana(false);
      gs.triggerLoopReset();
      gs.triggerLoopReset();

      const data = gs.serialize();
      const gs2 = new GameState(makeBus());
      gs2.deserialize(data);

      expect(gs2.getSubstrateMaxManaBonus('jta')).toBe(40);
      expect(gs2.getSubstrateMaxManaBonus('maze')).toBe(10);
      expect(gs2.getIncludePerItemMaxMana()).toBe(false);
      expect(gs2.getLoopResetCount()).toBe(2);
      // Recompute matches: 100 + 50 (bonuses) + 0 (toggle off) = 150
      gs2._recomputeMaxMana();
      expect(gs2.getMaxMana()).toBe(150);
    });
  });

  describe('setCurrentRegion extra fields', () => {
    it('passes extra fields through to the published event', () => {
      gs.setStartRegions(['Menu']);
      bus.events.length = 0;
      gs.setCurrentRegion('A', { fromReset: true });
      const ev = bus.events.find((e) => e.name === 'gameState:regionChanged');
      expect(ev.data).toMatchObject({
        oldRegion: 'Menu',
        newRegion: 'A',
        fromReset: true,
      });
    });

    it('omits extras when none are passed (backwards compat)', () => {
      gs.setStartRegions(['Menu']);
      bus.events.length = 0;
      gs.setCurrentRegion('A');
      const ev = bus.events.find((e) => e.name === 'gameState:regionChanged');
      expect(ev.data).toEqual({ oldRegion: 'Menu', newRegion: 'A' });
      expect(ev.data.fromReset).toBeUndefined();
    });
  });

  describe('legacy bestPaths field on deserialize is silently ignored', () => {
    it('does not throw and does not expose bestPaths on the instance', () => {
      gs.setStartRegions(['Menu']);
      const legacy = {
        startRegions: ['Menu'],
        bestPaths: [['Forest|in|out', {
          actions: [{ type: 'move', dir: 'E' }],
          totalCost: 5,
          itemsPickedUp: [],
          locationsChecked: [],
        }]],
      };
      expect(() => gs.deserialize(legacy)).not.toThrow();
      expect(gs.bestPaths).toBeUndefined();
    });
  });

  describe('reset / serialize / deserialize', () => {
    it('reset clears mana and XP back to defaults', () => {
      gs.setStartRegions(['Menu']);
      gs.deductMana(40);
      gs.addRegionXP('Forest', 200);
      bus.events.length = 0;

      gs.reset();
      expect(gs.getCurrentMana()).toBe(100);
      expect(gs.getMaxMana()).toBe(100);
      expect(gs.getManaDebt()).toBe(0);
      expect(gs.regionXP.size).toBe(0);
      expect(bus.events.find((e) => e.name === 'gameState:manaChanged')).toBeDefined();
    });

    it('addCustomAction honors params.regionName for sourceRegion (queue-building from a downstream block)', () => {
      // Phase 6g/6h: queue-build from a Loops panel block representing
      // region_2_1 while the player stays at region_1_1 (loop start).
      // Pre-fix, addCustomAction stamped sourceRegion=this.currentRegion
      // (region_1_1), causing the action to render under the wrong
      // region's block.
      gs.setStartRegions(['Menu']);
      gs.setCurrentRegion('region_1_1');
      gs.updatePath('region_1_1', 'GameStart', 'Menu');
      gs.updatePath('region_2_1', 'exit_0', 'region_1_1');

      gs.addCustomAction('explore', { regionName: 'region_2_1' });

      const last = gs.getPath().at(-1);
      expect(last).toMatchObject({
        type: 'customAction',
        actionName: 'explore',
        sourceRegion: 'region_2_1',
      });
      // Instance number tracks the regionMove that landed in region_2_1.
      expect(last.instanceNumber).toBe(1);
    });

    it('addCustomAction defaults to the last regionMove\'s destination when no regionName is supplied', () => {
      gs.setStartRegions(['Menu']);
      gs.setCurrentRegion('region_1_1');
      gs.updatePath('region_1_1', 'GameStart', 'Menu');
      gs.updatePath('region_2_1', 'exit_0', 'region_1_1');

      gs.addCustomAction('explore', { repeat: true });

      const last = gs.getPath().at(-1);
      expect(last.sourceRegion).toBe('region_2_1');
    });

    it('addCustomAction falls back to currentRegion when path has no regionMoves', () => {
      gs.setStartRegions(['Menu']);
      gs.setCurrentRegion('Menu');

      gs.addCustomAction('explore', {});

      const last = gs.getPath().at(-1);
      expect(last.sourceRegion).toBe('Menu');
    });

    it('updatePath into empty path uses explicit sourceRegion (not currentRegion) for the redundancy check', () => {
      // Phase 6g queue-building scenario: player is at the loop start
      // region (region_1_1) and the queue's first entry records a
      // synthetic hop from Menu to region_1_1. The first updatePath
      // call would falsely look redundant if it fell back to
      // currentRegion === targetRegion === region_1_1.
      gs.setStartRegions(['Menu']);
      gs.setCurrentRegion('region_1_1');

      gs.updatePath('region_1_1', 'GameStart', 'Menu');

      const path = gs.getPath();
      expect(path.length).toBe(1);
      expect(path[0]).toMatchObject({
        type: 'regionMove',
        sourceRegion: 'Menu',
        destinationRegion: 'region_1_1',
        exitUsed: 'GameStart',
      });
    });

    it('clearPath wipes path entries without disturbing player position or resources', () => {
      gs.setStartRegions(['Menu', 'region_0_0']);
      gs.setCurrentRegion('region_2_3');
      gs.updatePath('region_0_0', null, 'Menu');
      gs.updatePath('region_1_0', 'east', 'region_0_0');
      gs.deductMana(30);
      gs.addRegionXP('region_0_0', 50);
      bus.events.length = 0;

      gs.clearPath();

      expect(gs.getPath()).toEqual([]);
      expect(gs.getRegionCounts().size).toBe(0);
      // Player position and loop-mode resources untouched.
      expect(gs.getCurrentRegion()).toBe('region_2_3');
      expect(gs.getCurrentMana()).toBe(70);
      expect(gs.getRegionXP('region_0_0').xp).toBeGreaterThan(0);
      // pathUpdated emitted, regionChanged NOT emitted.
      const eventNames = bus.events.map((e) => e.name);
      expect(eventNames).toContain('gameState:pathUpdated');
      expect(eventNames).not.toContain('gameState:regionChanged');
    });

    it('round-trips mana and XP via serialize/deserialize', () => {
      gs.setStartRegions(['Menu']);
      gs.currentMana = 73;
      gs.maxMana = 150;
      gs.addRegionXP('Forest', 130);

      const data = gs.serialize();
      expect(data.ownMana).toBe(73);
      expect(data.maxMana).toBe(150);
      // 130 XP added to level 0 (needs 100): leveled up, leftover xp = 30
      expect(data.regionXP).toEqual([['Forest', { level: 1, xp: 30, xpForNextLevel: 120 }]]);

      const gs2 = new GameState(makeBus());
      gs2.deserialize(data);
      expect(gs2.getCurrentMana()).toBe(73);
      expect(gs2.getMaxMana()).toBe(150);
      expect(gs2.getRegionXP('Forest')).toEqual({ level: 1, xp: 30, xpForNextLevel: 120 });
    });
  });
});

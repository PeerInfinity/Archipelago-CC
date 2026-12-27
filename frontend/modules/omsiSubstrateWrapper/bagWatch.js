/**
 * What the game does to its bag and its budget, in order. The engine's own functions are global and everything in it calls
 * them by name, so they are wrapped here, in the page, and the game's code stays as it is. A few actions write a resource
 * themselves (the reputation of a fall from grace, the hearts handed in): those are found by comparing the bag, once per
 * `take`, and before the next change of the same resource.
 */
import { ChangesInOrder } from '../resourceChannels/changesInOrder.js';

/**
 * @param {object} engine
 * @param {object} engine.scope - where the functions `addResource`, `resetResource`, `resetResources`, `addMana` live
 * @param {function(): object} engine.bag - the resources of now (another object after each wipe)
 * @param {function(): number|null} engine.manaLeft
 */
export function watchBag({ scope, bag, manaLeft }) {
  const changes = new ChangesInOrder();
  let seen = { ...bag() };
  let wiped = false;
  let telling = true;
  let lowestMana = Infinity;
  const look = (names = Object.keys(bag())) => {
    for (const name of names) {
      const now = bag()[name];
      if (typeof now === 'number' && typeof seen[name] === 'number' && telling) changes.note(name, now - seen[name]);
      seen[name] = now;
    }
  };
  const lookAtMana = () => { lowestMana = Math.min(lowestMana, manaLeft() ?? Infinity); };
  const wrap = (name, around) => {
    const own = scope[name];
    if (typeof own === 'function') scope[name] = (...args) => around(() => own(...args), ...args);
  };
  for (const name of ['addResource', 'resetResource']) {
    wrap(name, (call, resource) => { look([resource]); const out = call(); look([resource]); return out; });
  }
  wrap('resetResources', (call) => {
    const out = call();
    changes.clear(); // nothing that was in the bag before helps now
    seen = { ...bag() };
    wiped = true;
    return out;
  });
  wrap('addMana', (call) => { lookAtMana(); const out = call(); lookAtMana(); return out; });

  return {
    /** Put into the bag from outside: no change the game made. */
    untold(put) {
      look();
      telling = false;
      try { put(); } finally { look(); telling = true; }
    },
    /** `{changes, wiped}` since the last take, or null. */
    take() {
      look();
      const taken = changes.take();
      const out = taken || wiped ? { ...(wiped ? { wiped } : {}), changes: taken ?? {} } : null;
      wiped = false;
      return out;
    },
    /** The least budget left since `forgetMana`. */
    lowestMana: () => Math.min(lowestMana, manaLeft() ?? Infinity),
    forgetMana() { lowestMana = Infinity; },
  };
}

/**
 * Entries of a running plan that were passed over for lack of something, as the engine passes over them
 * (`getNextValidAction`). One that can start and has nothing left to do is done for good: that is no lack.
 * @param {object[]} entries - the engine's compiled entries before the exit
 */
export function missedSteps(entries) {
  return entries.filter((e) => e.loopsLeft > 0 && !((e.canStart?.() ?? true) && e.canMakeProgress?.(0) === false));
}

/**
 * Would telling the pool what was spent since the last sample empty it, or is the game's own budget gone? The two may lie
 * up to `epsilon` apart (the bridge does not correct less), so the budget alone does not tell.
 */
export function emptiesPool({ pool, last, left, epsilon }) {
  if (left === null || last === null) return false;
  return left <= 0 || (left < last && pool - (last - left) <= epsilon);
}

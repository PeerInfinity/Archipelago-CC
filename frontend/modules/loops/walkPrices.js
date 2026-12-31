/**
 * walkPrices — what the entries of the Loops queue cost where a room is paid by the step (⚖ the maintainer 2026-12-26, "Price every walk
 * by its steps"): the steps of each entry's walk, planned beforehand by the room's substrate (`loopSupport.stepPrices`), and what they
 * cost now. For showing and for the Playback Bot's decision only: nothing here charges.
 *
 * Reading a price never plans. It takes what is planned and orders the rest, which is made in turns of a few milliseconds, visit by visit:
 * a level begins behind the exit that the walk before it takes. Until then an entry has its last price, or none (null), and the reader
 * shows the entry's plain one (`loopState._calculateActionCost`). A walk that can't be planned has none either, nor has any when planning
 * throws: that is said once, and who waits is told all the same.
 *
 * A location is paid once: by the first entry that steps on it, unless it is checked. An entry that is being played or done keeps the
 * locations it had, or the queue's total would fall with every check. XP counts when the price is read.
 */
import { originalOf } from '../gameState/pathEntry.js';
import { arrivalKeyOf } from './blockIdentity.js';

/** How long one turn plans before the page goes on: at least up to the plan's next stop. A page nobody sees gets few turns, so longer ones, and a search begun there is finished. */
const TURN_MS = 8;
const HIDDEN_TURN_MS = 200;
/** Plans are kept for this many ways into a level, the newest. */
const KEPT = 400;

const canBePlanned = ({ type }) => type === 'regionMove' || type === 'locationCheck';

export class WalkPrices {
  /**
   * @param {object} host
   * @param {(region: string) => string} host.blockOf   the block a region is played in
   * @param {(region: string) => object|null} host.hookOf   the substrate's `stepPrices`, where the region's room charges by the step now
   * @param {() => Map} host.warehouse
   * @param {() => Iterable<string>} host.checked   the checked locations
   * @param {(block: string) => object[]} host.savedQueuesOf
   * @param {() => string|null} host.loopStart
   * @param {() => number} host.loop   which loop this is
   * @param {() => WalkRow[]} host.queueRows   the queue's entries that will be played
   * @param {() => void} host.onPlanned   every walk of the queue is planned now
   *
   * @typedef {{entry: object, begun?: boolean, recorded?: boolean, door?: object}} WalkRow   `begun`: it is being played or done; `recorded`: its block
   *   plays a recording, which has numbers of its own; `door`: the way the player really came into the block, where the queue has another
   */
  constructor(host) {
    this._host = host;
    this.forget();
  }

  /** Other rules: nothing planned is true any more. Who waits for a path is told, and asks again. */
  forget() {
    const waited = [...this._waiting ?? []];
    this._plans = new Map(); // key → {world, made: [{entryKeys, rows, exit}]}
    this._last = new WeakMap(); // the entry as first queued → its walk
    this._job = null;
    this._within = false; // the plan under way stopped within a search
    this._waiting = new Map(); // who waits for plans → {rows, then}
    clearTimeout(this._timer);
    this._timer = null;
    this._said = null; // the last failure that was named
    for (const [who, { then }] of waited) if (who !== 'queue') then();
  }

  /** The prices of the queue's entries now: `(entry) => {base, cost} | null`, `base` without XP. Orders what isn't planned. */
  ofQueue() {
    const { walks, next } = this._look(this._host.queueRows, { keep: true });
    if (next) this._wait('queue', this._host.queueRows, this._host.onPlanned);
    return (entry) => this._priceOf(walks.get(originalOf(entry)));
  }

  /** Are walks of the queue still to be planned? `onPlanned` tells when none is. */
  get isPlanningQueue() { return this._waiting.has('queue'); }

  /** The same for another path, or null as long as one of its walks isn't planned (`whenPlanned`). */
  ofPath(path) {
    const { walks, next } = this._look(() => path.map((entry) => ({ entry })));
    return next ? null : (entry) => this._priceOf(walks.get(originalOf(entry)));
  }

  /** Resolves when `ofPath(path)` has an answer, or when other rules came (`forget`). */
  whenPlanned(path) {
    return new Promise((resolve) => { this._wait(resolve, () => path.map((entry) => ({ entry })), resolve); });
  }

  /** The walks of `rows()`, as far as they are planned, and the first visit that isn't. When it throws: none, and nothing to plan. */
  _look(rows, more) {
    try { return this._walksOf(rows(), more); } catch (e) { this._say(e); return { walks: new Map(), next: null }; }
  }

  /** `keep`: the rows are the queue's own. */
  _walksOf(rows, { keep = false } = {}) {
    const host = this._host, warehouse = host.warehouse(), loop = host.loop();
    const walks = new Map(), checked = new Set(host.checked()), taken = new Set(checked);
    let next = null, before = null; // the move that led here, and the exit its walk takes
    for (const visit of this._visitsOf(rows)) {
      const first = visit[0].entry, hook = visit[0].recorded ? null : host.hookOf(first.sourceRegion), real = visit[0].door ?? null;
      const kept = visit.map(({ entry, begun }) => { const w = this._last.get(originalOf(entry)); return begun && keep && w?.loop === loop && w.from === (real?.arrivalKey ?? null) ? w : null; });
      const door = hook && (real ?? this._doorOf(first, before));
      const plan = !hook || door === undefined ? null : kept.every(Boolean) ? { rows: [], exit: kept.at(-1).exit }
        : next ? null : this._planOf(visit, { hook, door, warehouse, checked }, (order) => { next = order; });
      visit.forEach(({ entry }, i) => {
        const id = originalOf(entry), known = kept[i] ?? (plan && { steps: plan.rows[i] ?? null, exit: plan.exit, world: plan.world, hook, loop, from: real?.arrivalKey ?? null })
          ?? (next && hook ? this._last.get(id) : null);
        const walk = !known ? null : kept[i] ?? { ...known, paid: known.steps && this._paidOf(known.steps, taken) };
        if (walk?.steps) for (const { location } of walk.steps) { if (location) taken.add(location); }
        else if (entry.type === 'locationCheck') taken.add(entry.locationName);
        walks.set(id, walk);
        if (keep && walk) this._last.set(id, walk);
      });
      const last = visit.at(-1).entry;
      before = last.type === 'regionMove' ? { move: last, exit: plan?.exit ?? null } : null;
    }
    return { walks, next };
  }

  /** The rows, all of which fit, visit by visit: one ends with the move out of its block. */
  _visitsOf(rows) {
    const { blockOf } = this._host, visits = [];
    let open = null;
    for (const row of rows) {
      const { type, sourceRegion, destinationRegion } = row.entry, block = blockOf(sourceRegion);
      if (!open || open.block !== block) visits.push(open = Object.assign([], { block }));
      open.push(row);
      if (type === 'regionMove' && blockOf(destinationRegion) !== block) open = null;
    }
    return visits;
  }

  /** The way into the visit that begins with `first`: `{sourceRegion, exitName}`; null at the start of a loop; undefined: not known. */
  _doorOf(first, before) {
    const { blockOf, loopStart } = this._host, here = blockOf(first.sourceRegion);
    if (before) return blockOf(before.move.destinationRegion) === here
      ? { sourceRegion: before.move.sourceRegion, exitName: before.exit?.exitName ?? before.move.exitUsed, into: before.move.destinationRegion } : undefined;
    if (blockOf(loopStart()) === here) return null;
    return first.enteredVia ? { sourceRegion: first.enteredVia.sourceRegion, exitName: first.enteredVia.exitUsed } : undefined;
  }

  /** The made plan of a visit, `{rows, exit, world}`; without one it is handed to `order`. Null: the substrate can't say. */
  _planOf(visit, { hook, door, warehouse, checked }, order) {
    const entries = visit.map((row) => row.entry), stop = entries.findIndex((e) => !canBePlanned(e));
    const own = stop < 0 ? entries : entries.slice(0, stop); // behind an Explore nobody knows where the player stands
    if (own.length === 0) return { rows: [], exit: null };
    const asked = hook.visitPlan({ warehouse, region: door?.into ?? own[0].sourceRegion, door, entries: own, checked,
      savedQueues: this._host.savedQueuesOf(visit.block),
      arrivalKey: arrivalKeyOf(door && { sourceRegion: door.sourceRegion, exitUsed: door.exitName }, warehouse) });
    if (!asked) return null;
    const kept = this._plans.get(asked.key);
    const made = kept?.world === asked.world ? kept.made.find((m) => asked.entryKeys.every((k, i) => k === m.entryKeys[i])) : null;
    // a longer plan answers for its beginning, and for that only: behind an Explore stand other entries
    if (made) return { rows: made.rows.slice(0, own.length), exit: own.length === entries.length ? made.exit : null, world: asked.world };
    order(asked);
    return null;
  }

  /** What a walk pays: its ordinary steps by region, and the locations nobody has taken before it. */
  _paidOf(steps, taken) {
    const tiles = new Map(), checks = [], own = new Set();
    for (const { region, location } of steps) {
      if (location && !taken.has(location) && !own.has(location)) { own.add(location); checks.push({ region, check: location }); }
      else tiles.set(region, (tiles.get(region) ?? 0) + 1);
    }
    return { tiles, checks };
  }

  _priceOf(walk) {
    if (!walk?.paid) return null;
    const { world, hook, paid: { tiles, checks } } = walk, sum = { base: 0, cost: 0 };
    const add = (step, times) => { const { base, cost } = hook.priceOf({ world, ...step }); sum.base += base * times; sum.cost += cost * times; };
    for (const [region, times] of tiles) add({ region }, times);
    for (const step of checks) add(step, 1);
    return sum;
  }

  // -------------------- Planning, in turns --------------------

  /** Names a failure, once as long as it is the same. */
  _say(e) {
    if (this._said !== String(e)) console.warn('[loops] a walk could not be priced', e);
    this._said = String(e);
  }

  _wait(who, rows, then) {
    this._waiting.set(who, { rows, then });
    this._timer ??= setTimeout(() => this._turn(), 0);
  }

  /** The next search of those that wait; who has all its plans is told. False: nothing is left to do. */
  _search() {
    while (!this._job) {
      const [who] = this._waiting.keys();
      if (who === undefined) return false;
      const { rows, then } = this._waiting.get(who), { next } = this._look(rows, { keep: who === 'queue' });
      if (next) this._job = next;
      else {
        this._waiting.delete(who);
        try { then(); } catch (e) { this._say(e); }
      }
    }
    const job = this._job, { key, world, entryKeys } = job;
    let turn;
    try { turn = (job.steps ??= job.plan()).next(); } catch (e) {
      this._say(e);
      turn = { done: true, value: { rows: [], exit: null } };
    }
    this._within = !turn.done && turn.value === true;
    if (!turn.done) return true;
    this._job = null;
    const made = this._plans.get(key)?.world === world ? this._plans.get(key).made : [];
    this._plans.delete(key); // the newest is last
    this._plans.set(key, { world, made: [...made, { entryKeys, rows: turn.value.rows, exit: turn.value.exit }] });
    if (this._plans.size > KEPT) this._plans.delete(this._plans.keys().next().value);
    return true;
  }

  _turn() {
    const hidden = !!globalThis.document?.hidden, until = performance.now() + (hidden ? HIDDEN_TURN_MS : TURN_MS);
    let more;
    do more = this._search(); while (more && (performance.now() < until || (hidden && this._within)));
    this._timer = more ? setTimeout(() => this._turn(), 0) : null;
  }
}

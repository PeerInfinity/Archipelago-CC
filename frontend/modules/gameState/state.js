import { asSteps, originalOf, patchedEntry, stepIdOf } from './pathEntry.js';
import { beginsIn } from '../loops/blockIdentity.js';
import { NO_LEVELS } from '../loops/levelBlocks.js';
import { QueueBlocks, entriesOf } from './queueBlocks.js';
/**
 * GameState - Tracks player-specific state information
 * Tracks the player's current region, path through regions, and resource economy
 * (mana / region XP) for loop mode.
 */

/**
 * How many fractional spends' worth of rounding noise `deductMana` forgives
 * when it decides a pool is empty (LOOPS-I2). 2^20 ≈ 1e6: the longest chain
 * that drains a pool is the loops timer at speed 1 (one frame spends
 * 16 ms / 5000 ≈ 0.0032 mana, so ~31 000 frames for a pool of 100) — 33×
 * inside it; a maze or a text adventure drains in tens to hundreds of steps.
 */
export const MANA_SLIVER_SPENDS = 2 ** 20;

export class GameState {
    constructor(eventBus) {
        this.eventBus = eventBus;

        // Current region — null until setStartRegions is called
        this.currentRegion = null;

        // Start regions - regions where the player begins
        // These are treated specially: they are fully explored from the start
        // and custom actions like 'explore' are not needed for them
        this.startRegions = [];

        // Path data - array of player actions/movements
        // Starts empty; the starting position is tracked by currentRegion, not a path entry.
        // Entry types:
        // - regionMove: { type: 'regionMove', sourceRegion: string|null, destinationRegion: string, exitUsed: string|null, instanceNumber: number }
        // - locationCheck: { type: 'locationCheck', locationName: string, sourceRegion: string, instanceNumber: number }
        // - customAction: { type: 'customAction', actionName: string, params: object, sourceRegion: string, instanceNumber: number }
        this.path = [];

        // The QUEUE-TIME GUARD for custom actions (ActionNodes AN-1b): a function
        // (actionName, sourceRegion) → {ok:false, code, reason} | anything else,
        // installed by the loops module (`loopState.customActionRefusal`). A
        // refusal appends nothing: the entry is recorded in `lastQueueRefusal`
        // and addCustomAction / insertCustomActionAt return false. Null (no
        // guard) appends everything, exactly as before.
        this.customActionGuard = null;
        this.lastQueueRefusal = null;

        // Where a queue begins, installed by the loops module (`setQueueStartRule`).
        this.queueStartRule = null;

        // In Loop mode the queue as a list of blocks, with the path that was made from it (`_blockList`); else null.
        this._queue = null;

        // Track instance counts for each region
        this.regionInstanceCounts = new Map();

        // Navigation behavior configuration
        // true: create loops when revisiting regions (default)
        // false: trim path on backward navigation
        this.allowLoops = true;

        // Loop-mode resource state — owned here so substrates can deduct mana
        // and gain XP without coupling to the loops module. Loops, maze, and
        // textAdventure all consume this through gameState's API.
        //
        // Max-mana formula:
        //   maxMana = defaultMaxMana + Σ(substrate bonuses) + (toggle ? items × manaPerItem : 0)
        // Per-substrate bonuses let substrate-local progression (e.g. JtA
        // prestige / item gains) raise the shared pool without other
        // substrates needing to know about it; the AP-item term is
        // gated by `includePerItemMaxMana` so it can be turned off.
        this.defaultMaxMana = 100;
        this.currentMana = 100;
        this.maxMana = 100;
        this.manaPerItem = 10;
        // Mana was spent since the world was loaded (`reset`); Loops asks before it saves by itself.
        this.manaSpent = false;
        // How often mana was spent, whoever took it. Only ever goes up: whoever wants to know compares it (Loops, per queue entry).
        this.manaSpends = 0;
        this.manaDebt = 0;
        this.noManaDepletionReset = false;
        // substrateId -> number. Updated via setSubstrateMaxManaBonus.
        this._substrateBonuses = new Map();
        // Most-recent AP-item count from recalculateMaxMana(snapshot),
        // cached so the per-item contribution can be re-applied when
        // bonuses or the toggle change without needing a fresh snapshot.
        this._itemCount = 0;
        // Whether the AP-item term contributes to maxMana. Default true
        // preserves prior behavior; toggleable via setIncludePerItemMaxMana.
        this.includePerItemMaxMana = true;
        // PER-ITEM starting mana (ActionNodes, design §2 / AN-1's contract):
        // while a world states a table (item name → mana), each received item
        // adds ITS row's mana instead of the flat `manaPerItem`; an item with
        // no row adds `_perItemManaDefault`. null = no table = the flat term,
        // exactly as before. Set by the world's runtime on load, cleared by
        // it for a world without one; not touched by reset() (it belongs to
        // the loaded world, like the substrate bonuses).
        this._perItemManaTable = null;
        this._perItemManaDefault = this.manaPerItem;
        // Per-item counts from the last snapshot (name → count > 0), cached
        // beside `_itemCount` so the table can be applied without a fresh one.
        this._inventoryCounts = new Map();
        // Copies (name → count) held when this loop's pool was filled while
        // the items did not count into it (`includePerItemMaxMana` off): they
        // give this loop no mana. null = none.
        this._unpaidCounts = null;
        // Monotonic count of loop resets, incremented by triggerLoopReset.
        // A substrate that was inactive across resets can compare its
        // last-seen count and apply its internal reset logic once per
        // intervening reset on reactivation (the JtA bridge sync pattern).
        this.loopResetCount = 0;
        // Whether loop mode is currently active. Owned here (like the
        // mana/XP/loopResetCount loop-mode state above) so substrates and
        // the timer can read it WITHOUT coupling to the loops module — they
        // subscribe to gameState:loopModeChanged and read getLoopModeActive().
        // The loops module is still the only WRITER (it's the loops feature):
        // loopUI.toggleLoopMode() calls setLoopModeActive(). Derived at init
        // from the loopModeEnabled setting / ?mode=loops / loop_costs
        // auto-enable; not serialized, not cleared by loop resets.
        this.isLoopModeActive = false;
        // Loop mode: the moves the player really made since the loop began, `{sourceRegion, targetRegion, exitName}` (`_cutToPlayer`),
        // and the region it began in. Before the first loop: the way walked before Loop mode went on.
        this._loopWalk = { from: null, moves: [], before: new Set() };
        this.regionXP = new Map(); // regionName -> {level, xp, xpForNextLevel}
        // Note: the per-region "best path" Map (previously here as
        // `this.bestPaths`) was migrated to the substrate-aware
        // savedQueueStore in loops/savedQueueStore.js. Saved queues
        // are now keyed by (rules-hash, region, substrate), capped
        // per region, and persist on every region exit (not just on
        // "better than the previous best").
    }

    // -------------------- Mana API --------------------

    /**
     * The pool. While a world states a per-item table it is WORKED OUT from
     * two parts (⚖ the maintainer 2026-12-16, 37e85a52-d8dd-4227-b668-e98dc8976401):
     * `_loopMana`, what this loop started with, gained and spent, and what
     * each held item gives. An item that goes away and comes back (a
     * reconnect) so gives the same pool as before. Without a table
     * `_loopMana` IS the pool. Writing the pool sets the loop's own part.
     */
    get currentMana() {
        return this._perItemManaTable ? this._loopMana + this._heldItemMana() : this._loopMana;
    }

    set currentMana(value) {
        this._loopMana = this._perItemManaTable ? value - this._heldItemMana() : value;
    }

    /**
     * What the held items give this loop's pool: copies × the item's row. An
     * item with NO row gives nothing mid-loop; it counts through `maxMana`
     * when the pool is filled, and is then part of the loop's own mana.
     */
    _heldItemMana() {
        let sum = 0;
        for (const [name, count] of this._inventoryCounts) {
            const unpaid = Math.min(count, this._unpaidCounts?.get(name) ?? 0);
            sum += (count - unpaid) * (this._perItemManaTable.get(name) ?? 0);
        }
        return sum;
    }

    /** Fill the pool for a new loop. Items that do not count into `maxMana` give this loop nothing. */
    _fillPool() {
        this._unpaidCounts = this.includePerItemMaxMana ? null : new Map(this._inventoryCounts);
        this.currentMana = this.maxMana;
    }

    /**
     * What a save keeps: the pool without the mana of any item with a row.
     * The items themselves come back from the server or the saved inventory,
     * before or after the load, and bring their mana with them.
     */
    getOwnMana() {
        if (!this._perItemManaTable) return this._loopMana;
        let own = this.currentMana;
        for (const [name, count] of this._inventoryCounts) own -= count * (this._perItemManaTable.get(name) ?? 0);
        return own;
    }

    /** Restore a saved `getOwnMana()`. */
    setOwnMana(value) {
        this._unpaidCounts = null;
        this._loopMana = value;
    }

    getCurrentMana() {
        return this.currentMana;
    }

    /** The loop's own part of the pool: an item that arrives or goes away does not move it (a visit counts by it). */
    getLoopMana() {
        return this._loopMana;
    }

    getMaxMana() {
        return this.maxMana;
    }

    getManaPerItem() {
        return this.manaPerItem;
    }

    getManaDebt() {
        return this.manaDebt;
    }

    resetManaDebt() {
        this.manaDebt = 0;
    }

    getNoManaDepletionReset() {
        return this.noManaDepletionReset;
    }

    setNoManaDepletionReset(enabled) {
        this.noManaDepletionReset = enabled;
    }

    // -------------------- Loop-mode flag --------------------

    getLoopModeActive() {
        return this.isLoopModeActive;
    }

    /**
     * Set whether loop mode is active. Called by the loops module (the
     * only writer). Emits `gameState:loopModeChanged` only on an actual
     * change so idle re-writes don't churn subscribers (mana gating,
     * timer pause, substrate overlays).
     * Off: the listeners stop what runs, then the path is cut to where the player is (⚖ the maintainer 2026-12-30, b870473e).
     */
    setLoopModeActive(active) {
        const next = !!active;
        if (next === this.isLoopModeActive) return;
        if (next) this._noteWayWalked();
        this.isLoopModeActive = next;
        this._queue = null;
        if (this.path.some((e) => this._isInner(e))) this.setPath(this.path); // the way walked before keeps its moves from level to level
        this.eventBus?.publish?.('gameState:loopModeChanged', { active: next });
        if (!next && !this.isLoopModeActive) this._cutToPlayer();
    }

    /**
     * The queue as a list of blocks (`queueBlocks.js`), which Loop mode plays and edits. `path` is made from it after every edit, so
     * that whoever wants the flat list has it as before. Built from the path when that was written another way: as Loop mode goes
     * on, or with another world, whose levels and loop start are others.
     */
    _blockList() {
        const levels = this.queueStartRule?.levels?.() ?? NO_LEVELS, start = this._loopStart(), had = this._queue;
        if (!had || had.path !== this.path || had.length !== this.path.length || had.list.levels !== levels || had.list.start !== start) {
            this._keepBlocks(QueueBlocks.of(asSteps(this.path.filter((e) => !this._isInner(e))), start, levels));
        }
        return this._queue.list;
    }

    _keepBlocks(list) {
        this.path = list.path();
        this._queue = { list, path: this.path, length: this.path.length };
        this._countVisits();
    }

    /** One edit of the queue in Loop mode, told when it changed something: `edit(list)` answers false when it did not. */
    _editBlocks(edit) {
        if (!this.isLoopModeActive) return false; // the path is the way walked
        const list = this._blockList();
        if (edit(list) === false) return false;
        this._keepBlocks(list);
        this.emitPathUpdated();
        return true;
    }

    /** The blocks of the queue in Loop mode, as `QueueBlocks.resolved` answers; `shown` as there. */
    queueBlocks(shown) {
        return this._blockList().resolved(shown);
    }

    /** Where the block of that name stands in the queue: `QueueBlocks.placeOf` and the region it was entered by; null without it. */
    placeOfBlock(region, number) {
        const list = this._blockList(), block = list.named(region, number);
        return block && { ...list.placeOf(block), region: block.region };
    }

    /** The number of the block that the way out of this one leads to; null without a way out. */
    blockBehind(region, number) {
        const list = this._blockList(), block = list.named(region, number);
        return (block?.wayOut && list.blocks[list.blocks.indexOf(block) + 1]?.number) ?? null;
    }

    /** The block a click names. The panels show the loop's start also when the queue begins elsewhere: it is put in front then. */
    _clickedBlock(list, region, number) {
        const isStart = number === 1 && list.levels.keyOf(region) === list.levels.keyOf(list.start);
        return list.named(region, number) ?? (isStart ? list.beginAtStart() : null);
    }

    /** The entries of a game's own paid moves, `{actionName, params}`, without those the guard refuses. */
    _paidEntries(moves) {
        return moves.filter(({ actionName, params }) => !this._customActionRefusal(actionName, params.regionName))
            .map(({ actionName, params }) => ({ type: 'customAction', actionName, params, sourceRegion: params.regionName }));
    }

    /** Loop mode goes on: the way walked so far, if it leads to the player. */
    _noteWayWalked() {
        const moves = this.path.filter((e) => e.type === 'regionMove')
            .map((e) => ({ sourceRegion: e.sourceRegion, targetRegion: e.destinationRegion, exitName: e.exitUsed ?? null }));
        const leadsHere = moves.at(-1)?.targetRegion === this.currentRegion;
        this._loopWalk = { from: leadsHere ? moves[0].sourceRegion : this.currentRegion, moves: leadsHere ? moves : [], before: new Set(this.path.map(originalOf)) };
    }

    /** The queue begins at its first entry, with the player in `region`: what was walked before is no part of it. */
    beginLoopWalk(region = this.currentRegion) {
        this._loopWalk = { from: region, moves: [], before: new Set() };
    }

    /**
     * Loop mode has gone off: the path becomes the way the player really came. Where the queue began with those very moves, its own
     * entries stay, with the done ones of the room the player is in. Otherwise (an entry was passed over, another exit was taken,
     * the player walked on by hand) the path is made from the moves.
     */
    _cutToPlayer() {
        const { from, moves, before } = this._loopWalk;
        const at = [...this.path.keys()].filter((i) => this.path[i].type === 'regionMove');
        const same = (i, move) => {
            const e = this.path[i];
            return e?.sourceRegion === move.sourceRegion && e.destinationRegion === move.targetRegion && (e.exitUsed ?? null) === (move.exitName ?? e.exitUsed ?? null);
        };
        // A loop can begin in the region that the queue's first move leads to: a menu that is skipped.
        const first = this.path[at[0]];
        const skipped = first && first.sourceRegion !== from && first.destinationRegion === from ? 1 : 0;
        if (!moves.every((move, i) => same(at[skipped + i], move))) {
            const start = skipped ? [{ sourceRegion: first.sourceRegion, targetRegion: from, exitName: first.exitUsed ?? null }] : [];
            this.setPath(this._withDone(this._pathOf([...start, ...moves]), from, (e, i) => before.has(originalOf(e)) || this.queueStartRule?.done?.(i) === true));
            return;
        }
        const count = skipped + moves.length;
        const last = count > 0 ? at[count - 1] : -1, next = at[count] ?? this.path.length;
        const kept = this.path.filter((e, i) => i <= last || (i < next && (before.has(originalOf(e)) || this.queueStartRule?.done?.(i) === true)));
        if (kept.length === this.path.length) return;
        this.path = kept;
        this._countVisits();
        this._tellShorterPath();
    }

    /**
     * Deduct mana. Honors `noManaDepletionReset` (test mode allows negative mana
     * with debt tracking). Always emits `gameState:manaChanged`.
     * @param {number} amount - Amount of mana to deduct (may be fractional)
     * @param {number} [lowest] - Several changes told as one: how far down the pool went meanwhile (0 or less, from before
     *   them). Only passed on.
     * @param {boolean} [uncounted] - No visit counts this one (Loops). Only passed on.
     * @returns {number} new currentMana value
     */
    deductMana(amount, lowest, uncounted) {
        if (amount > 0) {
            this.manaSpent = true;
            this.manaSpends += 1;
        }
        const newMana = this.currentMana - amount;
        if (this.noManaDepletionReset) {
            // Debt mode is untouched by the sliver snap below (LOOPS-I2):
            // nothing resets on 0 here, so a sliver changes no outcome.
            if (newMana < 0) {
                this.manaDebt = Math.max(this.manaDebt, Math.abs(newMana));
            }
            this.currentMana = newMana;
        } else if (newMana <= this._manaSliverTolerance(amount)) {
            // ⚖ LOOPS-I2: a pool spent down by fractional costs (the maze's
            // 100/n per tile, chargeMana, a frame's share of an action) can
            // keep ~1e-14 where it should hold 0, and every `<= 0` depletion
            // test then fires one spend late. Float noise is not mana: a
            // result within the tolerance of 0 IS 0 (and below 0 clamps, as
            // ever). ⛓ With a per-item table the pool can already be below 0:
            // an item whose mana is spent is away for a moment. There is
            // nothing to spend, and the shortfall is kept, so the pool is
            // right again when the item returns.
            this.currentMana = this._perItemManaTable ? Math.min(this.currentMana, 0) : 0;
        } else {
            this.currentMana = newMana;
        }
        this.emitManaChanged(lowest, uncounted);
        return this.currentMana;
    }

    /**
     * The largest pool `deductMana` treats as float noise (LOOPS-I2).
     *
     * Each subtraction from a pool of scale S rounds by at most half an ulp,
     * ≤ ½·Number.EPSILON·S, so a pool drained by k fractional spends carries
     * at most k·½·EPSILON·S of noise; the tolerance allows MANA_SLIVER_SPENDS
     * spends of it. S is the pool's scale: the largest of `maxMana` (the
     * starting pool), the pool before this spend (it can exceed maxMana after
     * gains) and this spend. At S = 100 the tolerance is ~1.2e-8 mana: six
     * orders of magnitude below the smallest remainder anything leaves on
     * purpose (0.01, the in-app tests' "one step from empty") and five above
     * the worst measured sliver (1.35e-13).
     * @param {number} amount - this spend
     * @returns {number}
     */
    _manaSliverTolerance(amount) {
        const scale = Math.max(
            Math.abs(this.maxMana) || 0,
            Math.abs(this.currentMana) || 0,
            Math.abs(amount) || 0,
        );
        return 0.5 * Number.EPSILON * scale * MANA_SLIVER_SPENDS;
    }

    /**
     * Gain mana. Counterpart of deductMana for substrates that mirror
     * in-game resource GAINS into the shared pool (e.g. JtA energy
     * items). NOT clamped: `maxMana` is the loop's STARTING mana (the
     * value a loop reset refills to), not a ceiling — current mana may
     * exceed it (user ruling 2026-07-05). Emits `gameState:manaChanged`.
     * @param {number} amount - Amount of mana to gain (may be fractional)
     * @param {number} [lowest] - as for `deductMana`
     * @param {boolean} [uncounted] - as for `deductMana`
     * @returns {number} new currentMana value
     */
    gainMana(amount, lowest, uncounted) {
        const gain = Number(amount) || 0;
        if (gain <= 0) return this.currentMana;
        this.currentMana += gain;
        this.emitManaChanged(lowest, uncounted);
        return this.currentMana;
    }

    /**
     * Refill mana to max. Used by loop reset.
     */
    refillMana() {
        this._fillPool();
        this.emitManaChanged();
    }

    emitManaChanged(lowest, uncounted) {
        if (this.eventBus) {
            this.eventBus.publish('gameState:manaChanged', {
                current: this.currentMana,
                max: this.maxMana,
                ...(Number.isFinite(lowest) ? { lowest } : {}),
                ...(uncounted ? { uncounted } : {}),
            });
            this._emitManaEmpty();
        }
    }

    /**
     * Said apart, once every listener has heard the empty pool: a new loop started from it fills the pool again. And not
     * in the middle of a region change (leaving a block by hand can cost the last mana): the new loop moves the player to
     * the start, and a game that hears of the old move after that would think it was left.
     */
    _emitManaEmpty() {
        if (this.currentMana > 0 || this._tellingRegionChange) return;
        this.eventBus.publish('gameState:manaEmpty', { current: this.currentMana, max: this.maxMana });
    }

    /**
     * Recalculate maxMana from a state snapshot. Caches the inventory
     * item count so the per-item contribution can be re-applied when
     * substrate bonuses or the includePerItemMaxMana toggle change.
     * Emits `gameState:manaChanged`.
     */
    recalculateMaxMana(snapshot) {
        let itemCount = 0;
        const counts = new Map();
        if (snapshot && snapshot.inventory) {
            for (const [name, count] of Object.entries(snapshot.inventory)) {
                if (count > 0) {
                    itemCount += count;
                    counts.set(name, count);
                }
            }
        }
        this._itemCount = itemCount;
        this._inventoryCounts = counts;
        this._recomputeMaxMana();
    }

    /**
     * Set (or clear, with null) the per-item starting-mana table: an object
     * or Map of item name → mana per copy. `defaultMana` is what an item
     * with no row adds (default: the flat `manaPerItem`). Recomputes maxMana.
     * With no table the item term is `items × manaPerItem`, unchanged.
     * The pool itself does not move.
     */
    setPerItemManaTable(table, defaultMana = this.manaPerItem) {
        const pool = this.currentMana;
        if (table == null) {
            this._perItemManaTable = null;
        } else {
            const entries = table instanceof Map ? [...table] : Object.entries(table);
            this._perItemManaTable = new Map(entries
                .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
                .map(([k, v]) => [k, v]));
        }
        this._perItemManaDefault = typeof defaultMana === 'number' && Number.isFinite(defaultMana)
            ? defaultMana : this.manaPerItem;
        this.currentMana = pool;
        this._recomputeMaxMana();
    }

    /** The per-item table in force (a copy), or null when the flat term applies. */
    getPerItemManaTable() {
        return this._perItemManaTable ? new Map(this._perItemManaTable) : null;
    }

    /** The AP-item term of maxMana: the per-item table's sum, or the flat count × manaPerItem. */
    _itemManaContribution() {
        if (!this._perItemManaTable) return this._itemCount * this.manaPerItem;
        let sum = 0;
        for (const [name, count] of this._inventoryCounts) {
            const per = this._perItemManaTable.has(name)
                ? this._perItemManaTable.get(name) : this._perItemManaDefault;
            sum += count * per;
        }
        return sum;
    }

    /**
     * Recompute maxMana from defaultMaxMana + Σ(substrate bonuses) +
     * (optional) item contribution. `maxMana` is the loop's STARTING
     * mana (what a loop reset refills to), not a ceiling, so current
     * mana is NOT capped here (user ruling 2026-07-05 — a rename to
     * "startingMana" is tracked in the cleanup backlog). Internal —
     * called by setters / recalculateMaxMana when any input changes.
     */
    _recomputeMaxMana() {
        let bonusSum = 0;
        for (const bonus of this._substrateBonuses.values()) {
            bonusSum += bonus;
        }
        const itemContribution = this.includePerItemMaxMana
            ? this._itemManaContribution()
            : 0;
        this.maxMana = this.defaultMaxMana + bonusSum + itemContribution;
        this.emitManaChanged();
    }

    /**
     * Get the max-mana bonus a substrate currently contributes. Returns
     * 0 if no bonus has been registered.
     */
    getSubstrateMaxManaBonus(substrateId) {
        return this._substrateBonuses.get(substrateId) ?? 0;
    }

    /**
     * Set a substrate's max-mana bonus contribution. The substrate-local
     * progression that drives this (e.g. JtA prestige / item gains) is
     * substrate-internal; this exposes only the resulting bonus to the
     * shared pool. Recomputes maxMana and emits `gameState:manaChanged`.
     */
    setSubstrateMaxManaBonus(substrateId, bonus) {
        const b = Number(bonus) || 0;
        this._substrateBonuses.set(substrateId, b);
        this._recomputeMaxMana();
    }

    /** Copy of all per-substrate max-mana bonuses. */
    getAllSubstrateMaxManaBonuses() {
        return new Map(this._substrateBonuses);
    }

    /** Whether the AP-item term contributes to maxMana. */
    getIncludePerItemMaxMana() {
        return this.includePerItemMaxMana;
    }

    /**
     * Toggle whether the AP-item count contributes to maxMana. Recomputes
     * immediately using the cached item count.
     */
    setIncludePerItemMaxMana(enabled) {
        this.includePerItemMaxMana = !!enabled;
        this._recomputeMaxMana();
    }

    // -------------------- Region XP API --------------------

    /** Which pool a region's XP is in, `(region) => key`; null: its own. Loops sets it, for the parts of one level. */
    setXpKeyOf(fn) { this._xpKeyOf = typeof fn === 'function' ? fn : null; }

    /**
     * Get XP data for a region, initializing if absent. The parts of one level share a pool (`setXpKeyOf`).
     * @returns {{level: number, xp: number, xpForNextLevel: number}}
     */
    getRegionXP(region) {
        const regionName = this._xpKeyOf?.(region) ?? region;
        if (!this.regionXP.has(regionName)) {
            this.regionXP.set(regionName, {
                level: 0,
                xp: 0,
                xpForNextLevel: 100,
            });
        }
        return this.regionXP.get(regionName);
    }

    /**
     * Add XP to a region. Levels up while xp ≥ xpForNextLevel.
     * Emits `gameState:xpChanged` on each level-up (matches prior behavior).
     */
    addRegionXP(region, amount) {
        const regionName = this._xpKeyOf?.(region) ?? region;
        const xpData = this.getRegionXP(regionName);
        xpData.xp += amount;
        while (xpData.xp >= xpData.xpForNextLevel) {
            xpData.xp -= xpData.xpForNextLevel;
            xpData.level += 1;
            xpData.xpForNextLevel = 100 + xpData.level * 20;
            if (this.eventBus) {
                this.eventBus.publish('gameState:xpChanged', { regionName, xpData });
            }
        }
    }

    clearRegionXP() {
        this.regionXP.clear();
    }

    /**
     * Loop reset — refills mana and resets manaDebt. Does NOT change
     * currentRegion (the caller dispatches a user:regionMove with
     * fromReset:true) and does NOT clear the path. The path IS the
     * loops queue; clearing it would wipe queued actions on every
     * out-of-mana reset, which breaks the Cavernous-style "run the
     * same queue again until it completes" model. The loops module
     * subscribes to gameState:loopReset and resets its per-action
     * progress tracking so the next Start runs from action 0 with
     * clean progress.
     *
     * Step 1 of every new loop (`loops/newLoop.js` holds the order): Loops' own
     * and a game's. Alone it moves nobody and sends no `loopState:loopReset`.
     */
    triggerLoopReset() {
        this._fillPool();
        this.manaDebt = 0;
        this.loopResetCount += 1;
        if (this.eventBus) {
            this.eventBus.publish('gameState:loopReset', {
                mana: { current: this.currentMana, max: this.maxMana },
                resetCount: this.loopResetCount,
            });
        }
        this.emitManaChanged();
    }

    /**
     * Monotonic count of loop resets. A substrate that was inactive
     * across resets compares this against its last-seen value and runs
     * its internal reset logic once per intervening reset on
     * reactivation (the JtA bridge synchronize pattern).
     */
    getLoopResetCount() {
        return this.loopResetCount;
    }

    /**
     * Set the start regions for this game
     * @param {string[]} regions - Array of starting region names
     */
    setStartRegions(regions) {
        // Handle object format: {"default": ["Overworld"], "available": []}
        if (regions && !Array.isArray(regions) && typeof regions === 'object' && Array.isArray(regions.default)) {
            regions = regions.default;
        }
        if (Array.isArray(regions) && regions.length > 0) {
            this.startRegions = regions;
            // Set current region to the first start region if not already set
            if (!this.currentRegion) {
                this.currentRegion = regions[0];
            }
        }
    }

    /**
     * Check if a region is a start region
     * @param {string} regionName - Name of the region to check
     * @returns {boolean} True if the region is a start region
     */
    isStartRegion(regionName) {
        return this.startRegions.includes(regionName);
    }

    /**
     * Set the current region.
     * @param {string} regionName - Name of the region
     * @param {Object} [extra] - Extra fields merged into the published
     *   gameState:regionChanged event (e.g. { fromReset: true } so
     *   substrate panels can skip mana deduction on the reset
     *   transition).
     */
    setCurrentRegion(regionName, extra = {}) {
        if (this.currentRegion !== regionName) {
            const oldRegion = this.currentRegion;
            this.currentRegion = regionName;
            if (this.isLoopModeActive) {
                if (extra.fromReset) this.beginLoopWalk();
                else this._loopWalk.moves.push({ sourceRegion: extra.sourceRegion ?? oldRegion, targetRegion: regionName, exitName: extra.exitName ?? null });
            }

            // Publish event about region change
            if (this.eventBus) {
                const mana = this.currentMana;
                const outer = this._tellingRegionChange;
                this._tellingRegionChange = true;
                try {
                    this.eventBus.publish('gameState:regionChanged', {
                        oldRegion,
                        newRegion: regionName,
                        ...extra,
                    });
                } finally {
                    this._tellingRegionChange = outer;
                }
                if (this.currentMana < mana) this._emitManaEmpty(); // a listener charged for the move
            }
        }
    }

    /**
     * Get the current region
     * @returns {string} Current region name
     */
    getCurrentRegion() {
        return this.currentRegion;
    }

    /**
     * Where the path ends: the destination of its last regionMove, without one the player's region. In Loop mode the region by which
     * the block was entered that the player's way ends in; grey blocks may stand behind it. An EMPTY queue ends at the loop start,
     * wherever the player stands (⚖ the maintainer 2026-12-21, 502494b0): a queue always begins there.
     * @returns {string|null}
     */
    getLastRegionInPath() {
        if (this.isLoopModeActive) return this._blockList().endBlock().region ?? this.currentRegion;
        // Search backwards for the last regionMove entry
        for (let i = this.path.length - 1; i >= 0; i--) {
            if (this.path[i].type === 'regionMove') {
                return this.path[i].destinationRegion;
            }
        }
        return this.currentRegion;
    }

    /**
     * The loops module's part of the rule above: `{ start(): string|null, refused({kind, regionName, expectedRegion,
     * payload}), allows?(kind, regionName): boolean, done?(index): boolean, drawn?(): {path, grey, rows}, before?(regionName, path): {actionName, params}[],
     * shortWay?(steps): steps, levels?(): object, inner?(entry): boolean }`. `start` answers the loop start (the resolved one of a procgen world);
     * `done` whether the entry at a path index is done; `allows` another region an entry may begin a queue in, with no move to it; `refused` tells the player; `before`
     * the actions that belong in front of a planned move to a region (a game's own paid way there); `shortWay` a planned way
     * as that game shortens it; `inner` whether an entry is a move between two parts of one level (`_isInner`).
     */
    setQueueStartRule(rule) {
        this.queueStartRule = rule ?? null;
    }

    /**
     * The path as a panel draws it, with the number of moves into each region: in Loop mode without the entries that do not fit
     * (`queueStartRule.drawn`); `loopState:wayDrawnChanged` tells when it is another one though the path is the same.
     * Those entries come beside it in Loop mode, for a panel that draws them grey: `grey`, and `rows`, the rooms of the whole queue
     * (`loops/drawnWay.js`). Whoever asks for the player's way reads `path` alone.
     * @returns {{path: Array, regionCounts: Map<string, number>, grey?: Array, rows?: Array}}
     */
    getDrawnPath() {
        const drawn = this.isLoopModeActive ? this.queueStartRule?.drawn?.() : null;
        if (!drawn) return { path: [...this.path], regionCounts: new Map(this.regionInstanceCounts) };
        const regionCounts = new Map();
        for (const e of drawn.path) if (e.type === 'regionMove') regionCounts.set(e.destinationRegion, (regionCounts.get(e.destinationRegion) ?? 0) + 1);
        return { ...drawn, regionCounts };
    }

    /**
     * THE one filter of the Loops queue (⚖ the maintainer 2026-12-30, 8c2c707a): a move between two parts of one level is no entry
     * of it, whoever plans it. The game walks from part to part by itself, and the queue knows the part a level is entered by.
     * Outside Loop mode the path keeps every step.
     */
    _isInner(entry) {
        return this.isLoopModeActive && entry?.type === 'regionMove' && this.queueStartRule?.inner?.(entry) === true;
    }

    /** Are the two one place of the Loops queue, so that no move between them stands in it? Outside Loop mode only a region and itself. */
    isSamePlace(a, b) {
        return a === b || this._isInner({ type: 'regionMove', sourceRegion: a, destinationRegion: b });
    }

    /** `regionName` as the queue counts places: a level is one, whatever part. */
    _roomOf(regionName) {
        return (this.isLoopModeActive && this.queueStartRule?.levels?.()?.keyOf?.(regionName)) || regionName;
    }

    /** The move the queue's end was reached by, as an add reads it; null without one. */
    _lastMove() {
        return this.path.findLast((e) => e.type === 'regionMove') ?? null;
    }

    /**
     * The index of the move into the `n`th visit of a region; -1 without one. By its number: a move before it may be gone.
     * The last one: `changeMoveAt` may lead an earlier move into the same visit, whose entries follow the later one.
     */
    _moveInto(regionName, n) {
        const moves = this.path.filter((e) => e.type === 'regionMove' && e.destinationRegion === regionName);
        return this.path.indexOf(moves.findLast((e) => e.instanceNumber === n) ?? (moves.some((e) => e.instanceNumber) ? null : moves[n - 1]));
    }

    /** How the move into the `n`th visit of a region went in, as `setCurrentRegion` tells it; `{}` when no move led there (`n` 0) or it names no exit. */
    wayInto(regionName, n) {
        const { exitUsed, sourceRegion } = (n === 0 ? null : this.path[this._moveInto(regionName, n)]) ?? {};
        return exitUsed ? { exitName: exitUsed, sourceRegion } : {};
    }

    /** Where an entry of the `n`th visit of a region goes: after the entries that follow the way in; -1 without the visit. */
    _insertionPoint(regionName, n) {
        // The move into it was taken out: from its first entry on (`removeMoveAt`), though an earlier one may lead there too.
        const kept = this.path.findIndex((e) => e.enteredVia && e.sourceRegion === regionName && (e.sourceInstance ?? e.instanceNumber) === n);
        const move = this._moveInto(regionName, n);
        let at = Math.max(kept, move >= 0 ? move + 1 : -1);
        if (at < 0) return -1;
        while (at < this.path.length && this.path[at].type !== 'regionMove') at += 1;
        return at;
    }

    /** Put `entry` in at `index`. In front of the first entry of its visit it takes over how that visit was entered. */
    _insertEntry(index, entry) {
        const next = this.path[index];
        const blockOf = this.queueStartRule?.levels?.()?.keyOf ?? ((name) => name);
        if (next?.enteredVia && blockOf(next.sourceRegion) === blockOf(entry.sourceRegion) && next.sourceInstance === entry.instanceNumber) {
            Object.assign(entry, { enteredVia: next.enteredVia, sourceInstance: next.sourceInstance });
            this.path[index] = patchedEntry(next, { enteredVia: undefined });
        }
        this.path.splice(index, 0, entry);
    }

    /** `kept`: how a visit was entered whose move was taken out. Its first entry holds it. */
    _keepEntrance(index, kept, belongs) {
        const first = this.path[index];
        if (!kept || !first || first.enteredVia || !belongs(first)) return;
        this.path[index] = patchedEntry(first, kept);
    }

    /** Take the entry at `index` out; what it held of its visit goes to the visit's next entry. */
    _dropEntry(index) {
        const [entry] = this.path.splice(index, 1);
        if (!entry.enteredVia) return;
        const instance = entry.sourceInstance ?? entry.instanceNumber;
        this._keepEntrance(index, { enteredVia: entry.enteredVia, sourceInstance: instance },
            (e) => (e.type === 'regionMove' ? e.sourceRegion === entry.sourceRegion : e.instanceNumber === instance));
    }

    /**
     * Take one move out of the queue and leave what comes after it. The visit it led to has no way in from there any more:
     * its first entry keeps how it was entered, so Loops still knows when it fits. The other visits keep their numbers.
     * @returns {boolean} whether there was a move
     */
    removeMoveAt(pathIndex) {
        const move = this.path[pathIndex];
        if (move?.type !== 'regionMove') return false;
        if (this.isLoopModeActive) return this._removeStep(move);
        this.path.splice(pathIndex, 1);
        this._keepWayIn(pathIndex, move);
        this.emitPathUpdated();
        return true;
    }

    /** In Loop mode: a block's other entries stay, but with any part of its way out the whole way out goes (`QueueBlocks.remove`). */
    _removeStep(...entries) {
        return this._editBlocks((list) => entries.map((entry) => list.remove(stepIdOf(entry))).includes(true));
    }

    /** The entry at `index` is the first of the visit `move` led to, if it has one: it keeps how that visit was entered. */
    _keepWayIn(index, move) {
        this._keepEntrance(index, {
            enteredVia: { sourceRegion: move.sourceRegion, exitUsed: move.exitUsed ?? null }, sourceInstance: move.instanceNumber,
        }, (e) => (e.type === 'regionMove' ? e.sourceRegion === move.destinationRegion && e.sourceInstance === undefined : e.instanceNumber === move.instanceNumber));
    }

    /**
     * Let one move go through another exit, and leave what comes after it, as `removeMoveAt` does. `to`:
     * `{destinationRegion, exitUsed, sourceRegion?, into?}`; `into` = the number of the later visit that starts at that very
     * door, so that the move leads there; without it the move begins a new visit.
     * @returns {boolean} whether there was a move
     */
    changeMoveAt(pathIndex, to) {
        if (this.path[pathIndex]?.type !== 'regionMove') return false;
        this._changeMove(pathIndex, to);
        this.emitPathUpdated();
        return true;
    }

    _changeMove(index, to) {
        const move = this.path[index];
        this._keepWayIn(index + 1, move);
        const patch = { sourceRegion: to.sourceRegion ?? move.sourceRegion, destinationRegion: to.destinationRegion, exitUsed: to.exitUsed ?? null };
        const first = index === 0 ? { ...move, ...patch } : this.path[0];
        this.path[index] = patchedEntry(move, { ...patch, instanceNumber: this._visitNumber(to, first) });
    }

    /** Put a move in at `pathIndex`, out of the visit `sourceInstance` of `sourceRegion`. `to`: as in `changeMoveAt`. */
    insertMoveAt(pathIndex, from, to) {
        this._insertMove(pathIndex, from, to);
        this.emitPathUpdated();
    }

    _insertMove(index, { sourceRegion, sourceInstance }, to) {
        const move = { type: 'regionMove', sourceRegion, destinationRegion: to.destinationRegion, exitUsed: to.exitUsed ?? null, sourceInstance };
        this.path.splice(index, 0, { ...move, instanceNumber: this._visitNumber(to, index === 0 ? move : this.path[0]) });
    }

    /**
     * A block's way out is the move `to` (`{sourceRegion, destinationRegion, exitUsed}`) from now on, told as one change, with `paid`,
     * the game's own moves in front of it, `{actionName, params}`. In Loop mode.
     * @returns {boolean} whether anything changed
     */
    setWayOut(region, number, to, paid = []) {
        return this._editBlocks((list) => {
            const block = this._clickedBlock(list, region, number);
            return !!block && list.setWayOut(block, { type: 'regionMove', ...to }, this._paidEntries(paid));
        });
    }

    /** `first`: the entry the path begins with once the move is in it. */
    _visitNumber({ destinationRegion, into = null }, first) {
        if (into !== null) return into;
        const number = (this.regionInstanceCounts.get(destinationRegion) ?? this._visitsAtBegin(destinationRegion, first)) + 1;
        this.regionInstanceCounts.set(destinationRegion, number);
        return number;
    }

    /**
     * A queue begins with a visit of the region it begins in, so the first return there is the second one (⚖ the maintainer
     * 2026-12-28). That is the loop start, or another start region: a menu that is skipped.
     */
    _visitsAtBegin(regionName, first) {
        return this.isLoopModeActive && regionName === beginsIn(first, this._loopStart(), this.queueStartRule?.levels?.()) ? 1 : 0;
    }

    _loopStart() {
        return this.queueStartRule?.start?.() ?? this.startRegions[0] ?? null;
    }

    /**
     * THE one refusal of a queue that would begin outside a start region: in Loop mode, an empty path, and `regionName`
     * (where the entry happens; for a move, the region it leaves) neither a declared start nor the loop start. Every
     * add below asks it; a sender that moves the player asks it before. Tells the player (`queueStartRule.refused`).
     * @param {string} kind - 'location' | 'exit' | 'move' | 'explore' | an action's name
     * @returns {boolean} true = refused
     */
    refuseQueueStart(kind, regionName, payload = {}) {
        if (!this.isLoopModeActive || this.path.length > 0 || !regionName) return false;
        const start = this._loopStart();
        if (!start || this._roomOf(regionName) === this._roomOf(start) || this.isStartRegion(regionName)) return false;
        if (this.queueStartRule?.allows?.(kind, regionName)) return false;
        console.warn(`[GameState] ${kind} in ${regionName} refused: the queue is empty, and a queue begins in ${start}`);
        this.queueStartRule?.refused?.({ kind, regionName, expectedRegion: start, payload });
        return true;
    }

    /**
     * Update path when moving to a new region
     * @param {string} targetRegion - Target region name
     * @param {string} exitUsed - Exit used to reach the target (optional)
     * @param {string} sourceRegion - Source region (optional, for validation)
     * @returns {false|undefined} false = `refuseQueueStart` refused it
     */
    updatePath(targetRegion, exitUsed = null, sourceRegion = null) {
        // Get the last region in the path (where the queue currently ends)
        const lastPathRegion = this.getLastRegionInPath();

        // For the redundancy check below, when the path is empty AND an
        // explicit sourceRegion is provided, treat it as the implicit
        // "where we are" — this is the queue-building case (Phase 6g),
        // where the path's first entry records a planned hop from a
        // known start (e.g. Menu) regardless of where the player
        // currently stands. Without this, getLastRegionInPath()'s
        // answer for an empty path would falsely flag the first hop
        // as redundant when it happens to equal targetRegion.
        const referenceSource = (this.path.length === 0 && sourceRegion)
            ? sourceRegion
            : lastPathRegion;

        // Check if we're already at the target region - ignore redundant moves
        if (targetRegion === referenceSource) {
            // Using console.log instead of console.warn since this is expected behavior
            // (prevents duplicate moves when events are processed multiple times)
            console.log(`[GameState] Ignoring redundant move to same region: ${targetRegion}. Reference source: ${referenceSource}`);
            return;
        }
        if (this._isInner({ type: 'regionMove', sourceRegion: sourceRegion || lastPathRegion, destinationRegion: targetRegion })) return;
        if (this.refuseQueueStart('move', referenceSource, { targetRegion, exitName: exitUsed })) return false;

        // If sourceRegion is provided, validate it matches the last region in path.
        // Only warn when the path is non-empty — when it's empty, the
        // explicit sourceRegion IS the start, not a mismatch.
        if (sourceRegion && this.path.length > 0 && this._roomOf(sourceRegion) !== this._roomOf(lastPathRegion)) {
            console.warn(`[GameState] Source region mismatch: path ends at ${lastPathRegion}, got sourceRegion ${sourceRegion}. Target: ${targetRegion}, Exit: ${exitUsed}. This may indicate multiple region move events or outdated event data.`);
        }
        
        // Check if we should handle backward navigation (only if loops are disabled)
        if (!this.allowLoops) {
            const currentPathIndex = this.path.length - 1;
            if (currentPathIndex > 0) {
                // Find the previous regionMove entry
                let previousRegionIndex = -1;
                for (let i = currentPathIndex - 1; i >= 0; i--) {
                    const entry = this.path[i];
                    if (entry.type === 'regionMove') {
                        previousRegionIndex = i;
                        break;
                    }
                }
                
                if (previousRegionIndex >= 0 && this.path[previousRegionIndex].destinationRegion === targetRegion) {
                    // Moving backward - remove all entries from current position back to (but not including) the previous region
                    const removedEntries = this.path.splice(previousRegionIndex + 1);
                    
                    // Update instance counts for removed regionMove entries
                    for (const entry of removedEntries) {
                        if (entry.type === 'regionMove') {
                            const currentCount = this.regionInstanceCounts.get(entry.destinationRegion) || 0;
                            if (currentCount > 1) {
                                this.regionInstanceCounts.set(entry.destinationRegion, currentCount - 1);
                            } else {
                                this.regionInstanceCounts.delete(entry.destinationRegion);
                            }
                        }
                    }
                    
                    // Emit path updated event
                    this.emitPathUpdated();
                    return;
                }
            }
        }
        
        // Moving forward - add to path
        const move = { type: 'regionMove', sourceRegion: sourceRegion || lastPathRegion, destinationRegion: targetRegion, exitUsed };
        if (this.isLoopModeActive) {
            const list = this._blockList(), way = list.way().flatMap(entriesOf);
            this._editBlocks(() => list.append([...this._paidEntries(this._actionsBefore(targetRegion, way)), move]));
            return;
        }
        this.path.push({ ...move, instanceNumber: this._visitNumber(move, this.path[0] ?? move) });

        // Emit path updated event
        this.emitPathUpdated();
    }

    /**
     * Add a location check entry to the path
     * @param {string} locationName - Name of the location checked
     * @param {string} regionName - Name of the region where the location exists (optional, will be looked up if not provided)
     * @param {Object} staticData - Optional staticData for region lookup
     */
    addLocationCheck(locationName, regionName = null, staticData = null) {
        // Use the provided region name, or look it up from staticData
        const locationRegion = regionName || staticData?.locations?.get(locationName)?.region || null;

        if (this.isLoopModeActive) {
            const sourceRegion = locationRegion ?? this.getLastRegionInPath();
            if (!sourceRegion) {
                console.warn(`[GameState] Cannot add location check: no region resolves (empty path, no current region)`);
                return;
            }
            if (this.refuseQueueStart('location', sourceRegion, { locationName })) return false;
            this._editBlocks((list) => list.append([{ type: 'locationCheck', locationName, sourceRegion }]));
            return;
        }

        // Outside Loop mode an empty path still refuses:
        // gameState's own user:locationCheck handler appends performed
        // checks there, and a check made before the first move has never
        // been recorded in the path.
        const lastRegionMove = this._lastMove();
        if (!lastRegionMove) {
            console.warn(`[GameState] Cannot add location check: no regionMove entries found in path`);
            return;
        }
        this.path.push({
            type: 'locationCheck',
            locationName: locationName,
            sourceRegion: locationRegion || lastRegionMove.destinationRegion,
            instanceNumber: lastRegionMove.instanceNumber,
        });

        // Emit path updated event
        this.emitPathUpdated();
    }

    /**
     * Add a custom action entry to the path
     * @param {string} actionName - Name of the action
     * @param {Object} params - Additional parameters for the action.
     *   `params.regionName`, when supplied, overrides the implicit
     *   sourceRegion lookup — caller is asserting "this action runs
     *   in regionName regardless of the player's current position."
     *   Used by queue-building flows where the player stays at the
     *   loop start while the queue references downstream regions
     *   (Phase 6g). When omitted, the entry's sourceRegion is where
     *   the queue ends (`getLastRegionInPath`).
     */
    /** Install (or clear, with null) the queue-time guard for custom actions. */
    setCustomActionGuard(fn) {
        this.customActionGuard = typeof fn === 'function' ? fn : null;
    }

    /**
     * The guard's refusal of `actionName` in `sourceRegion`, or null. A guard that
     * throws refuses, naming the throw (a broken guard must not wave an entry in).
     * A refusal is recorded in `lastQueueRefusal`.
     */
    _customActionRefusal(actionName, sourceRegion) {
        if (!this.customActionGuard) return null;
        let verdict;
        try {
            verdict = this.customActionGuard(actionName, sourceRegion);
        } catch (e) {
            verdict = { ok: false, code: 'guard-threw', reason: `the queue guard threw: ${e?.message ?? e}` };
        }
        if (!verdict || verdict.ok !== false) return null;
        const refusal = {
            actionName, region: sourceRegion,
            code: verdict.code ?? null, reason: String(verdict.reason ?? 'refused'),
        };
        this.lastQueueRefusal = refusal;
        console.warn(`[GameState] ${actionName} in ${sourceRegion} refused at queue time: ${refusal.reason}`);
        return refusal;
    }

    addCustomAction(actionName, params = {}) {
        // Resolve the source region: explicit param > where the queue ends.
        const sourceRegion = params.regionName ?? this.getLastRegionInPath();

        if (!sourceRegion) {
            console.warn(`[GameState] Cannot add custom action: no source region`);
            return;
        }
        if (this._customActionRefusal(actionName, sourceRegion)) return false;
        if (this.refuseQueueStart(actionName, sourceRegion, { actionName })) return false;

        this._append({ type: 'customAction', actionName, params, sourceRegion });
        return true;
    }

    /** An action at the path's end; in Loop mode behind the player's way, in front of grey blocks. */
    _append(entry) {
        if (this.isLoopModeActive) {
            this._editBlocks((list) => list.append([entry]));
            return;
        }
        const last = this._lastMove(); // the n-th visit of its region: that of the last move, if that led there
        this.path.push({ ...entry, instanceNumber: last?.destinationRegion === entry.sourceRegion ? last.instanceNumber : this.regionInstanceCounts.get(entry.sourceRegion) || 1 });
        this.emitPathUpdated();
    }

    /**
     * Append a "manual" entry to the path. When the loops queue reaches
     * this entry it pauses, auto-activates the substrate panel for the
     * region, and waits for the player to either run out of mana (loop
     * reset) or cross an exit. The substrate is implicit in the region
     * (procgenPlayer.getRegionInfo resolves it).
     *
     * @param {string} regionName - The region the manual entry is for.
     *   If omitted, where the queue ends (`getLastRegionInPath`).
     */
    addManualAction(regionName = null) {
        const sourceRegion = regionName ?? this.getLastRegionInPath();
        if (!sourceRegion) {
            console.warn('[GameState] Cannot add manual action: no source region');
            return;
        }
        if (this.refuseQueueStart('manual', sourceRegion)) return false;
        this._append({ type: 'manual', sourceRegion });
    }

    /** An entry into the block `region`, `number` names, in front of its way out. */
    _addToBlock(region, number, entry) {
        return this._editBlocks((list) => {
            const block = this._clickedBlock(list, region, number);
            if (!block) return false;
            list.add(block, entry);
        });
    }

    /** What the player did in a block takes the place of its steps; its way out stays. `entries` without numbers. In Loop mode. */
    setBlockSteps(region, number, entries) {
        return this._editBlocks((list) => {
            const block = list.named(region, number);
            if (!block) return false;
            list.setSteps(block, entries);
        });
    }

    /**
     * Insert a location check entry at a specific region instance
     * @param {string} locationName - Name of the location to check
     * @param {string} targetRegionName - Name of the region where the action should be inserted
     * @param {number} targetInstanceNumber - Which instance of the region to insert after
     * @param {string} locationRegionName - Name of the region where the location exists (optional)
     */
    insertLocationCheckAt(locationName, targetRegionName, targetInstanceNumber, locationRegionName = null) {
        if (this.isLoopModeActive) {
            return this._addToBlock(targetRegionName, targetInstanceNumber, { type: 'locationCheck', locationName, sourceRegion: locationRegionName || targetRegionName });
        }
        const insertAt = this._insertionPoint(targetRegionName, targetInstanceNumber);
        if (insertAt === -1) {
            console.warn(`[GameState] Target region ${targetRegionName} instance ${targetInstanceNumber} not found in path`);
            return false;
        }

        // Use the provided region name or the target region
        const finalRegionName = locationRegionName || targetRegionName;
        
        // Create the location check entry
        const locationCheckEntry = {
            type: 'locationCheck',
            locationName: locationName,
            sourceRegion: finalRegionName,
            instanceNumber: targetInstanceNumber
        };
        
        // Insert the entry
        this._insertEntry(insertAt, locationCheckEntry);
        
        // Emit path updated event
        this.emitPathUpdated();
        
        return true;
    }
    
    /**
     * Insert a custom action entry at a specific region instance
     * @param {string} actionName - Name of the action
     * @param {string} targetRegionName - Name of the region where the action should be inserted
     * @param {number} targetInstanceNumber - Which instance of the region to insert after
     * @param {Object} params - Additional parameters for the action
     */
    insertCustomActionAt(actionName, targetRegionName, targetInstanceNumber, params = {}) {
        if (this._customActionRefusal(actionName, targetRegionName)) return false;
        if (this.isLoopModeActive) return this._addToBlock(targetRegionName, targetInstanceNumber, { type: 'customAction', actionName, params, sourceRegion: targetRegionName });
        const insertAt = this._insertionPoint(targetRegionName, targetInstanceNumber);
        if (insertAt === -1) {
            console.warn(`[GameState] Target region ${targetRegionName} instance ${targetInstanceNumber} not found in path`);
            return false;
        }

        // Create the custom action entry
        const customActionEntry = {
            type: 'customAction',
            actionName: actionName,
            params: params,
            sourceRegion: targetRegionName,
            instanceNumber: targetInstanceNumber
        };
        
        // Insert the entry
        this._insertEntry(insertAt, customActionEntry);
        
        // Emit path updated event
        this.emitPathUpdated();
        
        return true;
    }
    
    /**
     * Remove the path entry at an exact index. Refuses to remove
     * regionMove entries (those are managed by navigation).
     * Preferred over removeLocationCheckAt / removeCustomActionAt
     * because (actionName, sourceRegion, instanceNumber) is not unique
     * — multiple identical actions can exist in the same region instance.
     */
    removePathEntry(pathIndex) {
        if (pathIndex < 0 || pathIndex >= this.path.length) {
            return false;
        }
        const entry = this.path[pathIndex];
        if (entry.type === 'regionMove') {
            console.warn(`[GameState] Cannot remove regionMove via removePathEntry`);
            return false;
        }
        if (this.isLoopModeActive) return this._removeStep(entry);
        this._dropEntry(pathIndex);
        this.emitPathUpdated();
        return true;
    }

    /**
     * Remove the FIRST location check entry matching (locationName, region,
     * instanceNumber). Multiple identical entries can exist; this removes
     * one. Prefer removePathEntry(pathIndex) when the index is known.
     */
    removeLocationCheckAt(locationName, targetRegionName, targetInstanceNumber) {
        for (let i = 0; i < this.path.length; i++) {
            const entry = this.path[i];
            if (entry.type === 'locationCheck' &&
                entry.locationName === locationName &&
                entry.sourceRegion === targetRegionName &&
                entry.instanceNumber === targetInstanceNumber) {
                return this.removePathEntry(i);
            }
        }
        console.warn(`[GameState] Location check ${locationName} not found in ${targetRegionName} instance ${targetInstanceNumber}`);
        return false;
    }

    /**
     * Remove the FIRST custom action entry matching (actionName, region,
     * instanceNumber). Multiple identical entries can exist; this removes
     * one. Prefer removePathEntry(pathIndex) when the index is known.
     */
    removeCustomActionAt(actionName, targetRegionName, targetInstanceNumber) {
        for (let i = 0; i < this.path.length; i++) {
            const entry = this.path[i];
            if (entry.type === 'customAction' &&
                entry.actionName === actionName &&
                entry.sourceRegion === targetRegionName &&
                entry.instanceNumber === targetInstanceNumber) {
                return this.removePathEntry(i);
            }
        }
        console.warn(`[GameState] Custom action ${actionName} not found in ${targetRegionName} instance ${targetInstanceNumber}`);
        return false;
    }
    
    /**
     * Remove all non-regionMove entries from a specific region instance
     * @param {string} targetRegionName - Name of the region to clear actions from
     * @param {number} targetInstanceNumber - Which instance of the region to clear
     */
    clearActionsAt(targetRegionName, targetInstanceNumber) {
        if (this.isLoopModeActive) {
            return this._editBlocks((list) => {
                const block = list.named(targetRegionName, targetInstanceNumber);
                return block?.steps.length > 0 && list.setSteps(block, []);
            });
        }
        let removedCount = 0;
        
        // Find and remove all non-regionMove entries for the specified region instance
        for (let i = this.path.length - 1; i >= 0; i--) {
            const entry = this.path[i];
            if (entry.type !== 'regionMove' &&
                entry.sourceRegion === targetRegionName &&
                entry.instanceNumber === targetInstanceNumber) {
                this._dropEntry(i);
                removedCount++;
            }
        }
        
        if (removedCount > 0) {
            // Emit path updated event
            this.emitPathUpdated();
            return true;
        }
        
        console.warn(`[GameState] No actions found to clear in ${targetRegionName} instance ${targetInstanceNumber}`);
        return false;
    }
    
    /**
     * Remove all actions of a specific type from the entire path
     * @param {string} actionType - Type of action to remove ('locationCheck' or 'customAction')
     * @param {string} specificName - Specific name to match (locationName for locationCheck, actionName for customAction) - optional
     */
    removeAllActionsOfType(actionType, specificName = null) {
        const named = { locationCheck: 'locationName', customAction: 'actionName' }[actionType];
        const removed = !named ? [] : this.path.filter((e) => e.type === actionType && (!specificName || e[named] === specificName));
        if (removed.length === 0) return 0;
        if (this.isLoopModeActive) this._removeStep(...removed);
        else {
            for (const entry of removed.reverse()) this._dropEntry(this.path.findIndex((e) => originalOf(e) === originalOf(entry)));
            this.emitPathUpdated();
        }
        return removed.length;
    }

    /**
     * Trim the path at a specific region instance
     * @param {string} regionName - Region to trim at (default: first start region)
     * @param {number} instanceNumber - Which instance of the region (default: 1); 0: the one the path begins with, before every move
     */
    trimPath(regionName = null, instanceNumber = 1) {
        // Default to first start region if not specified
        const targetRegion = regionName || this.startRegions[0];
        if (this.isLoopModeActive) {
            const cut = this._editBlocks((list) => {
                const block = this._trimmedBlock(list, targetRegion, instanceNumber);
                return !!block && list.trim(block);
            });
            if (!cut) console.warn(`[GameState] Nothing trimmed at ${targetRegion} instance ${instanceNumber}`);
            return;
        }
        // Find the nth instance of the specified region (only counting regionMove entries)
        const trimIndex = this._moveInto(targetRegion, instanceNumber);

        if (trimIndex === -1) {
            // If trimming to a start region and it's not in the path,
            // clear the entire path (return to start)
            if (instanceNumber === 0 || this.startRegions.includes(targetRegion)) {
                this.path = [];
                this.regionInstanceCounts.clear();
                this.currentRegion = targetRegion;
                if (this.eventBus) {
                    this.eventBus.publish('gameState:regionChanged', {
                        oldRegion: null,
                        newRegion: targetRegion
                    });
                }
                this.emitPathUpdated({ cutTo: targetRegion });
                return;
            }
            console.warn(`[GameState] Region ${targetRegion} instance ${instanceNumber} not found in path`);
            return;
        }
        
        // Trim everything after the found index
        const removedEntries = this.path.splice(trimIndex + 1);
        
        // Update instance counts for removed regions (only count regionMove entries)
        for (const entry of removedEntries) {
            // Only decrement counts for regionMove entries
            if (entry.type === 'regionMove') {
                const count = this.regionInstanceCounts.get(entry.destinationRegion) || 0;
                if (count > 1) {
                    this.regionInstanceCounts.set(entry.destinationRegion, count - 1);
                } else {
                    this.regionInstanceCounts.delete(entry.destinationRegion);
                }
            }
        }
        // Two of them may have led to one visit (`changeMoveAt`): no number that is still in the path is given again.
        for (const entry of this.path) {
            if (entry.type !== 'regionMove') continue;
            const count = this.regionInstanceCounts.get(entry.destinationRegion) || 0;
            this.regionInstanceCounts.set(entry.destinationRegion, Math.max(count, entry.instanceNumber || 0));
        }
        
        // Update current region to the last region in the path
        if (this.path.length > 0) {
            const lastEntry = this.path[this.path.length - 1];
            this.currentRegion = lastEntry.type === 'regionMove'
                ? lastEntry.destinationRegion : lastEntry.sourceRegion;

            // Emit region changed event
            if (this.eventBus && removedEntries.length > 0) {
                const lastRemoved = removedEntries[removedEntries.length - 1];
                const oldRegion = lastRemoved.type === 'regionMove'
                    ? lastRemoved.destinationRegion : lastRemoved.sourceRegion;
                this.eventBus.publish('gameState:regionChanged', {
                    oldRegion,
                    newRegion: this.currentRegion
                });
            }
        }
        
        // Emit path updated event
        this.emitPathUpdated();
    }
    
    /**
     * `way` (moves only, beginning in `from`) with the checks and actions of the present path that `isDone(entry, index)` names, each
     * in its own visit: the n-th of its region, or the last there is. One whose region the way never enters is left out. The queue has
     * no move between the parts of a level (`_isInner`), the way has: there the n-th visit of the level counts, and its
     * last of the part: nobody notes at which of them it was done.
     */
    _withDone(way, from, isDone) {
        const roomOf = (region) => this.queueStartRule?.levels?.()?.keyOf?.(region) ?? region;
        const isInside = (move) => move.sourceRegion !== move.destinationRegion && roomOf(move.sourceRegion) === roomOf(move.destinationRegion);
        const begins = way[0]?.sourceRegion ?? from;
        const nth = new Map([[roomOf(begins), 0]]);
        const perVisit = new Map(); // where the way enters a region (-1: it begins there) -> the entries done there
        /** The visits of `region`, each `{at, stay}`: where the way enters it, and in which visit of its level (or of itself). */
        const visitsOf = (region) => {
            const room = roomOf(region), visits = region === begins ? [{ at: -1, stay: 0 }] : [];
            let stay = roomOf(begins) === room ? 0 : -1;
            for (const [at, move] of way.entries()) {
                if (roomOf(move.destinationRegion) !== room) continue;
                if (!isInside(move)) stay++;
                if (move.destinationRegion === region) visits.push({ at, stay });
            }
            return visits;
        };
        for (const [i, e] of this.path.entries()) {
            if (e.type === 'regionMove') {
                const into = roomOf(e.destinationRegion);
                if (i === this.path.findIndex((x) => x.type === 'regionMove')) nth.set(roomOf(e.sourceRegion), 0);
                if (!isInside(e)) nth.set(into, (nth.get(into) ?? -1) + 1);
            } else if (isDone(e, i)) {
                const visits = visitsOf(e.sourceRegion);
                const at = (visits.findLast((v) => v.stay === (nth.get(roomOf(e.sourceRegion)) ?? 0)) ?? visits.at(-1))?.at;
                if (at !== undefined) perVisit.set(at, [...(perVisit.get(at) ?? []), { ...e, instanceNumber: way[at]?.instanceNumber ?? 1 }]);
            }
        }
        return [...(perVisit.get(-1) ?? []), ...way.flatMap((move, i) => [move, ...(perVisit.get(i) ?? [])])];
    }

    /**
     * The index of the move by which the player came from outside into the regions `isInside(name)` names (the parts of one
     * level) and has not left them since; -1 when the path has no such move.
     */
    moveIntoLevel(isInside) {
        const at = this.path.findLastIndex((e) => e.type === 'regionMove' && !(isInside(e.sourceRegion) && isInside(e.destinationRegion)));
        return at >= 0 && isInside(this.path[at].destinationRegion) ? at : -1;
    }

    /** The index of the last move into `region`; -1 when the path begins there and never came back, null when it isn't in the path. */
    lastMoveInto(region) {
        const at = this.path.findLastIndex((e) => e.type === 'regionMove' && e.destinationRegion === region);
        return at >= 0 || this.path.find((e) => e.type === 'regionMove')?.sourceRegion === region ? at : null;
    }

    /**
     * The path ends with the visit that the move at `index` begins (-1: the visit it begins with): the later moves go, and what was
     * done after them. Nobody is moved: the caller has put the player there. False when nothing had to go.
     */
    cutPathAfter(index) {
        const next = this.path.findIndex((e, i) => i > index && e.type === 'regionMove');
        if (next === -1) return false;
        this.path = this.path.slice(0, next);
        this._countVisits();
        this._tellShorterPath();
        return true;
    }

    /** Outside Loop mode a path without a move names no room to draw: the event then names the one the player is in, who has been moved by now. */
    _tellShorterPath() {
        const isDrawn = this.isLoopModeActive || this.path.some((e) => e.type === 'regionMove');
        this.emitPathUpdated(isDrawn ? {} : { cutTo: this.currentRegion });
    }

    /** The block `trimPath` cuts at in Loop mode, where the queue is cut, no more: Loops starts a new loop if the way here went with it. A start region without a block there stands for the first one. */
    _trimmedBlock(list, region, number) {
        if (number === 0) return list.blocks[0];
        return list.named(region, number) ?? (this.startRegions.includes(region) ? list.blocks[0] : null);
    }

    /** The indexes of the entries that `trimPath` with the same arguments would take out. */
    trimmedBy(regionName = null, instanceNumber = 1) {
        const region = regionName || this.startRegions[0];
        if (this.isLoopModeActive) {
            const list = this._blockList(), block = this._trimmedBlock(list, region, instanceNumber);
            return ((block && list.trimmedBy(block)) ?? []).map((entry) => this.path.indexOf(entry));
        }
        const at = this._moveInto(region, instanceNumber);
        return at === -1 && instanceNumber !== 0 && !this.startRegions.includes(region) ? [] : [...this.path.keys()].slice(at + 1);
    }

    /**
     * Emit path updated event
     * @param {{newWorld?: boolean, cutTo?: string}} [extra] - `newWorld`: the path went with its world, nobody edited it;
     *   `cutTo`: outside Loop mode, the region the player is in once every move of the path was cut; the Regions panel then draws it alone
     */
    emitPathUpdated(extra = {}) {
        if (this.isLoopModeActive) this._blockList(); // the path as it is made from the blocks
        if (this.eventBus) {
            this.eventBus.publish('gameState:pathUpdated', {
                path: [...this.path], // Send a copy
                currentRegion: this.currentRegion,
                regionCounts: new Map(this.regionInstanceCounts),
                drawn: this.getDrawnPath(),
                ...extra,
            });
        }
    }
    
    /**
     * Get the current path
     * @returns {Array} Copy of the path array
     */
    getPath() {
        return [...this.path];
    }
    
    /**
     * Get region instance counts
     * @returns {Map} Copy of the region instance counts
     */
    getRegionCounts() {
        return new Map(this.regionInstanceCounts);
    }
    
    /**
     * Set whether to allow loops in the path
     * @param {boolean} allowLoops - If true, create loops; if false, trim on backward navigation
     */
    setAllowLoops(allowLoops) {
        this.allowLoops = allowLoops;
    }
    
    /**
     * Get whether loops are allowed
     * @returns {boolean} True if loops are allowed
     */
    getAllowLoops() {
        return this.allowLoops;
    }
    
    /**
     * Clear the path without disturbing player position or loop-mode
     * resources. Used by loops's clearQueue when rebuilding the queue
     * from a fresh state — the player teleports to the loop start
     * separately via a fromReset:true regionMove dispatch, so this
     * method MUST NOT mutate currentRegion or fire regionChanged
     * (otherwise procgenPlayer would reload the substrate panel
     * mid-queue-build and the user would see a flicker).
     *
     * Mana / XP / saved queues are preserved — those represent player
     * progress across loop iterations, not per-queue state.
     *
     * @param {string|null} [cutTo] - outside Loop mode, the region the player is in after it (`emitPathUpdated`): the Menu's Restart
     */
    clearPath(cutTo = null) {
        this._queue = null;
        this.path = [];
        this.regionInstanceCounts.clear();
        this.emitPathUpdated(cutTo ? { cutTo } : {});
    }

    /**
     * Reset state to defaults. Also clears loop-mode resource state
     * (mana, XP, debt). Used when a new ruleset is loaded.
     */
    reset() {
        const firstStartRegion = this.startRegions[0];
        this.currentRegion = firstStartRegion;
        this.path = [];
        this.regionInstanceCounts.clear();
        this.beginLoopWalk();

        // Reset loop-mode resource state. Substrate bonuses are cleared
        // (no substrate has accumulated progression yet on rules-load),
        // _itemCount is cleared, and loopResetCount restarts at 0. The
        // includePerItemMaxMana flag is preserved — it's a setting, not
        // per-game state.
        this._substrateBonuses.clear();
        this._itemCount = 0;
        this._inventoryCounts = new Map();
        this._unpaidCounts = null;
        this.loopResetCount = 0;
        this.maxMana = this.defaultMaxMana;
        this.currentMana = this.maxMana;
        this.manaDebt = 0;
        this.manaSpent = false;
        this.regionXP.clear();
        // Note: per-region saved queues are owned by loops/savedQueueStore
        // and persist across rules reloads (keyed by rules-hash, they
        // naturally bucket per ruleset). No clear call here.

        // Emit events for the reset
        if (this.eventBus) {
            this.eventBus.publish('gameState:regionChanged', {
                oldRegion: null,
                newRegion: firstStartRegion
            });
        }
        this.emitPathUpdated({ newWorld: true });
        this.emitManaChanged();
    }

    /**
     * Set the entire path directly (for programmatic queue loading).
     * Rebuilds instance counts from the path data.
     * @param {Array} pathArray - Array of path entries
     * @param {string} startRegion - Starting region for this queue (sets currentRegion)
     */
    setPath(pathArray, startRegion = null) {
        this.path = asSteps(pathArray.filter((e) => !this._isInner(e)));
        this._countVisits();

        // Set current region to start region (where the player begins this queue)
        if (startRegion) {
            this.currentRegion = startRegion;
        }

        this.emitPathUpdated();
    }

    /** Rebuild regionInstanceCounts from the path. */
    _countVisits() {
        this.regionInstanceCounts = new Map();
        for (const entry of this.path) {
            if (entry.type === 'regionMove') {
                const count = (this.regionInstanceCounts.get(entry.destinationRegion) ?? this._visitsAtBegin(entry.destinationRegion, this.path[0])) + 1;
                this.regionInstanceCounts.set(entry.destinationRegion, Math.max(count, entry.instanceNumber || 0)); // a move may have been taken out
            }
        }
    }

    /**
     * Put a plan behind what is in the path, told as one change; what is there stays as it is, and nobody is moved. In Loop mode
     * it stands behind the player's way, in front of grey blocks, in blocks of its own. The plan was
     * made on its own, so its numbers start from 1: each of its moves gets the number that follows the moves before it, and every
     * other entry that of the last move into its region.
     * @param {Array} entries - path entries; the path gets copies of them
     */
    appendToPath(entries) {
        if (this.isLoopModeActive) {
            this._editBlocks((list) => list.append(entries.filter((e) => !this._isInner(e)).map((e) => ({ ...e })), { joins: false }));
            return;
        }
        const counts = new Map(this.path.slice(0, 1).map((e) => [e.sourceRegion, 1])); // the loop begins with a visit of its start
        const enter = (region) => counts.set(region, (counts.get(region) ?? 0) + 1).get(region);
        for (const e of this.path) if (e.type === 'regionMove') enter(e.destinationRegion);
        for (const e of entries) {
            if (this._isInner(e)) continue;
            this.path.push({ ...e, instanceNumber: e.type === 'regionMove' ? enter(e.destinationRegion) : counts.get(e.sourceRegion) ?? e.instanceNumber ?? 1 });
        }
        this._countVisits();
        this.emitPathUpdated();
    }

    /**
     * The path is `moves` from now on (`{sourceRegion, targetRegion, exitName}`), told as one change. Nobody is moved.
     */
    replacePath(moves) {
        this.path = asSteps(this._pathOf(moves));
        this._countVisits();
        this._tellShorterPath();
    }

    /** The entries for `moves`, with what belongs before each of them. */
    _pathOf(moves) {
        const visits = new Map();
        const path = [];
        for (const { sourceRegion, targetRegion, exitName } of moves) {
            if (this._isInner({ type: 'regionMove', sourceRegion, destinationRegion: targetRegion })) continue; // before it is counted as a visit
            for (const { actionName, params } of this._actionsBefore(targetRegion, path)) {
                path.push({ type: 'customAction', actionName, params, sourceRegion: params.regionName, instanceNumber: 1 });
            }
            const move = { type: 'regionMove', sourceRegion, destinationRegion: targetRegion, exitUsed: exitName };
            visits.set(targetRegion, (visits.get(targetRegion) ?? this._visitsAtBegin(targetRegion, path[0] ?? move)) + 1);
            path.push({ ...move, instanceNumber: visits.get(targetRegion) });
        }
        return path;
    }

    /** A planned way as it goes into the Loops queue (`queueStartRule.shortWay`); outside Loop mode as it is. */
    shortWay(steps) {
        return (this.isLoopModeActive && this.queueStartRule?.shortWay?.(steps)) || steps;
    }

    /** What the loops module puts in front of a move to `regionName` at the end of `path` (`queueStartRule.before`). */
    _actionsBefore(regionName, path) {
        return (this.isLoopModeActive && this.queueStartRule?.before?.(regionName, path)) || [];
    }

    /**
     * Serialize state for potential future persistence
     * @returns {Object} Serialized state
     */
    serialize() {
        return {
            currentRegion: this.currentRegion,
            path: [...this.path],
            regionInstanceCounts: Array.from(this.regionInstanceCounts.entries()),
            startRegions: [...this.startRegions],
            ownMana: this.getOwnMana(),
            maxMana: this.maxMana,
            substrateBonuses: Array.from(this._substrateBonuses.entries()),
            itemCount: this._itemCount,
            includePerItemMaxMana: this.includePerItemMaxMana,
            loopResetCount: this.loopResetCount,
            regionXP: Array.from(this.regionXP.entries()),
        };
    }

    /**
     * Load state from serialized data
     * @param {Object} data - Serialized state data
     */
    deserialize(data) {
        if (data) {
            if (data.startRegions && Array.isArray(data.startRegions)) {
                this.startRegions = [...data.startRegions];
            }
            if (data.currentRegion) {
                this.currentRegion = data.currentRegion;
            }
            if (data.path) {
                this.path = asSteps(data.path);
            }
            if (data.regionInstanceCounts) {
                this.regionInstanceCounts = new Map(data.regionInstanceCounts);
            }
            if (typeof data.ownMana === 'number') {
                this.setOwnMana(data.ownMana);
            }
            if (typeof data.maxMana === 'number') {
                this.maxMana = data.maxMana;
            }
            if (Array.isArray(data.substrateBonuses)) {
                this._substrateBonuses = new Map(data.substrateBonuses);
            }
            if (typeof data.itemCount === 'number') {
                this._itemCount = data.itemCount;
            }
            if (typeof data.includePerItemMaxMana === 'boolean') {
                this.includePerItemMaxMana = data.includePerItemMaxMana;
            }
            if (typeof data.loopResetCount === 'number') {
                this.loopResetCount = data.loopResetCount;
            }
            if (data.regionXP) {
                this.regionXP = new Map(data.regionXP);
            }
            // Legacy `bestPaths` field on serialized data is silently
            // ignored — saved queues moved to localStorage in
            // loops/savedQueueStore.js, keyed by rules-hash.

            // Emit events for the loaded state
            this.emitPathUpdated();
            this.emitManaChanged();
        }
    }
}
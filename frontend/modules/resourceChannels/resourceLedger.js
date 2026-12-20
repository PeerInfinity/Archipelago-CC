/**
 * resourceLedger — **THE HOST-SIDE LEDGER OF PER-LOOP STATS AND RESOURCES** (ActionNodes design §5).
 *
 * Until this file the host kept no shared values but the mana pool and region XP (`gameState`). A world whose
 * substrate declares the `stats` / `resources` sharing categories keeps its counters HERE, so a panel that is not
 * the substrate's own (the Resources panel) and a later cross-substrate grant can read and change them.
 *
 *   - One ledger, configured for the loaded world by its OWNER substrate (`configure`), cleared for a world with
 *     none. Ids are the owner's declared types; an unknown id is refused, never invented.
 *   - Values are whole numbers per LOOP, WORKED OUT from two parts (⚖ the maintainer 2026-12-16,
 *     37e85a52-d8dd-4227-b668-e98dc8976401): `values`, what this loop gained or spent, and `boosts`, which item gives
 *     what and how many are held. So an item that goes away and comes back gives the same total as before.
 *     `resetRun()` sets the loop's part to 0 and is called by the owner on both reset events and on load.
 *   - A total can be below 0 while an item whose gift is spent is away. Reads give 0 then; the true total is kept.
 *   - `apply(delta)` is all-or-nothing and refuses by name: a negative stat delta ("stats only go up"), a resource
 *     spent below 0, an unknown id, a non-integer amount.
 *   - Every change calls `onChange(snapshot)`; the module publishes it as `resourceChannels:ledgerChanged`.
 *   - `setBoosts` states the boosts, at load and on every change of what is held; the owner never applies them.
 *
 * Pure: no event bus, no DOM. The module (`index.js`) owns the one instance.
 */

export const LEDGER_CHANGED_EVENT = 'resourceChannels:ledgerChanged';

export const LEDGER_REFUSALS = Object.freeze({
    notConfigured: 'ledger-not-configured',
    unknownStat: 'unknown-stat',
    unknownResource: 'unknown-resource',
    notInteger: 'not-an-integer',
    statDown: 'stat-would-go-down',
    resourceBelowZero: 'resource-below-zero',
});

const KINDS = Object.freeze([
    { key: 'stats', unknown: LEDGER_REFUSALS.unknownStat },
    { key: 'resources', unknown: LEDGER_REFUSALS.unknownResource },
]);

export class ResourceLedger {
    /** @param {{onChange?: (snapshot: object) => void}} [opts] */
    constructor({ onChange = null } = {}) {
        this._onChange = onChange;
        this.clear({ silent: true });
    }

    /**
     * Configure for a world: the owner's id and its declared stats and resources (`{id: {name}}`). Every value
     * starts at 0; state the boosts with `setBoosts` after.
     */
    configure({ owner, stats = {}, resources = {}, label = null }) {
        if (typeof owner !== 'string' || !owner) throw new Error('resourceLedger.configure: owner required');
        this.owner = owner;
        this.label = label;
        this.names = {
            stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, v?.name ?? k])),
            resources: Object.fromEntries(Object.entries(resources).map(([k, v]) => [k, v?.name ?? k])),
        };
        this.values = {
            stats: Object.fromEntries(Object.keys(stats).map((k) => [k, 0])),
            resources: Object.fromEntries(Object.keys(resources).map((k) => [k, 0])),
        };
        this.boosts = [];
        this.lastSource = 'configure';
        this._changed();
    }

    /** No world: nothing is kept. */
    clear({ silent = false } = {}) {
        this.owner = null;
        this.label = null;
        this.names = { stats: {}, resources: {} };
        this.values = { stats: {}, resources: {} };
        this.boosts = [];
        this.lastSource = 'clear';
        if (!silent) this._changed();
    }

    isConfigured() {
        return this.owner !== null;
    }

    getStat(id) {
        return Math.max(0, this._total('stats', id));
    }

    getResource(id) {
        return Math.max(0, this._total('resources', id));
    }

    /** The true total: the loop's own part plus copies held × what each gives. 0 for an id the ledger does not keep. */
    _total(key, id) {
        if (!(id in this.values[key])) return 0;
        return this.boosts.reduce((sum, b) => sum + (b.held ?? 0) * (b.gives?.[key]?.[id] ?? 0), this.values[key][id]);
    }

    /** A plain copy: owner, label, values, names, boosts, and the source of the last change. */
    snapshot() {
        return {
            owner: this.owner,
            label: this.label,
            stats: Object.fromEntries(Object.keys(this.values.stats).map((id) => [id, this.getStat(id)])),
            resources: Object.fromEntries(Object.keys(this.values.resources).map((id) => [id, this.getResource(id)])),
            names: { stats: { ...this.names.stats }, resources: { ...this.names.resources } },
            boosts: this.boosts.map((b) => ({ ...b })),
            lastSource: this.lastSource,
        };
    }

    /**
     * Why `delta` cannot be applied, or null. `delta` is `{stats?: {id: n}, resources?: {id: n}}`.
     * @returns {null | {code: string, text: string}}
     */
    whyNot(delta = {}) {
        if (!this.isConfigured()) return { code: LEDGER_REFUSALS.notConfigured, text: 'no world keeps a ledger' };
        for (const { key, unknown } of KINDS) {
            for (const [id, n] of Object.entries(delta[key] ?? {})) {
                if (!(id in this.values[key])) return { code: unknown, text: `'${id}' is not one of ${this.owner}'s ${key}` };
                if (!Number.isInteger(n)) return { code: LEDGER_REFUSALS.notInteger, text: `${key}.${id}: ${n} is not a whole number` };
                if (key === 'stats' && n < 0) {
                    return { code: LEDGER_REFUSALS.statDown, text: `${this.names.stats[id]} would go down by ${-n} (stats only go up)` };
                }
                if (key === 'resources' && n < 0 && this._total(key, id) + n < 0) {
                    return {
                        code: LEDGER_REFUSALS.resourceBelowZero,
                        text: `${this.names.resources[id]} would go below 0 (has ${this.getResource(id)}, change ${n})`,
                    };
                }
            }
        }
        return null;
    }

    /**
     * Apply a change, all or nothing.
     * @returns {{ok: true} | {ok: false, code: string, text: string}}
     */
    apply(delta = {}, { source = 'apply' } = {}) {
        const why = this.whyNot(delta);
        if (why) return { ok: false, ...why };
        let any = false;
        for (const { key } of KINDS) {
            for (const [id, n] of Object.entries(delta[key] ?? {})) {
                if (n === 0) continue;
                this.values[key][id] += n;
                any = true;
            }
        }
        if (any) {
            this.lastSource = source;
            this._changed();
        }
        return { ok: true };
    }

    /** A new run (loop): the loop's own part to 0. What the held items give stays. */
    resetRun({ source = 'reset' } = {}) {
        if (!this.isConfigured()) return;
        for (const { key } of KINDS) {
            for (const id of Object.keys(this.values[key])) this.values[key][id] = 0;
        }
        this.lastSource = source;
        this._changed();
    }

    /** The boosts in effect, part of every total: `[{item, held, gives: {stats, resources, mana}}]`. */
    setBoosts(boosts = []) {
        this.boosts = boosts.map((b) => ({ ...b }));
        this._changed();
    }

    _changed() {
        try {
            this._onChange?.(this.snapshot());
        } catch (e) {
            console.warn('[resourceLedger] onChange threw', e);
        }
    }
}

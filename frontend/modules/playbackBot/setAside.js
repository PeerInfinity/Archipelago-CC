/**
 * What the Playback Bot's Discovery has put aside in this run (⚖ the maintainer 2026-12-30, d88f2199): places and exits it can't get to. It
 * does something else first, and comes back when something has changed. Pure: no DOM, no eventBus.
 *
 * A thing comes back in a state it was not tried in yet, never twice in one; the states are counts of what a run has checked, holds,
 * found and taken, so the coming back ends in every world. An exit the player only passes stays aside for the whole run. An exit that is
 * taken after all is a way again, once: put aside a second time in the same state, it stays so until the state changes, taken or not.
 */

const exitKey = (region, exit) => `${region}\0${exit}`;

export class SetAside {
    constructor() { this.clear(); }

    /** A new run: nothing is put aside, and the list begins anew. */
    clear() {
        this._places = new Map(); // name → the states it was tried in
        this._exits = new Map(); // region\0exit → put aside now: is it for the whole run?
        this._tried = new Map(); // region\0exit → every state it was put aside in, also before it was taken; null: for the whole run
        this._again = new Map(); // region\0exit → those of them it was put aside in more than once
        this._list = [];
    }

    /** `entry` = `{kind: 'location'|'exit', region, name, from, why, state}`; `state` null: an exit that stays aside for the run. */
    put(entry) {
        const { kind, region, name, state } = entry;
        if (kind === 'exit') {
            const key = exitKey(region, name);
            if (this._tried.get(key)?.has(state)) add(this._again, key, state);
            add(this._tried, key, state);
            this._exits.set(key, state === null || this._exits.get(key) === true);
        } else add(this._places, name, state);
        this._list.push({ ...entry });
    }

    /** The player went through it after all, in `state`: a way again. Not one that was put aside in that state, or for the run, twice. */
    exitTaken(region, exit, state) {
        const key = exitKey(region, exit), again = this._again.get(key);
        if (!again?.has(state) && !again?.has(null)) this._exits.delete(key);
    }

    isEmpty() { return this._places.size + this._exits.size === 0; }
    places() { return [...this._places.keys()]; }
    exitCount() { return this._exits.size; }
    /** Everything put aside in this run, in order, also what worked later (a copy). */
    list() { return this._list.map((e) => ({ ...e })); }

    /** Is it put aside? With a `state`: and no other try in it? */
    placeWaits(name, state = undefined) { return this._places.has(name) && (state === undefined || this._places.get(name).has(state)); }
    exitWaits(region, exit, state = undefined) {
        const key = exitKey(region, exit);
        return this._exits.has(key) && (state === undefined || this._exits.get(key) || this._tried.get(key).has(state));
    }
}

function add(map, key, state) { map.set(key, (map.get(key) ?? new Set()).add(state)); }

/**
 * The looks at `view` (`discoveryPlanner.js`), one after the other; the first one that has a goal is taken. `fromStart`: look from where a
 * Restart puts the player too, before the next one. With nothing put aside there is one look, as ever.
 *  1. without what is put aside, and no exit into a region that is found already as a goal; from here only
 *  2. the places put aside that have changed, too
 *  3. without what is put aside, but every exit
 *  4. everything that has changed since it was put aside
 * An exit put aside is no way either; one into a found region always is one.
 *
 * @returns {Array<{view: object, fromStart: boolean}>}
 */
export function looksAt(view, aside, { placeState, exitState }) {
    if (aside.isEmpty()) return [{ view, fromStart: true }];
    const without = (placeIsOut, exitIsOut) => ({
        ...view,
        isLocationCheckable: (n) => !placeIsOut(n) && view.isLocationCheckable(n),
        exitsOf: (r) => (view.exitsOf(r) ?? []).map((e) => (exitIsOut(r, e.name) ? { ...e, accessible: false } : e)),
    });
    const place = (n) => aside.placeWaits(n), samePlace = (n) => aside.placeWaits(n, placeState);
    const exit = (r, e) => aside.exitWaits(r, e), sameExit = (r, e) => aside.exitWaits(r, e, exitState);
    const isOld = (x) => !!x?.to && !x.byLevel; // `byLevel`: `_discoveryView`
    const onlyNew = (v) => ({ ...v, isTaken: (r, e) => view.isTaken(r, e) || isOld((view.exitsOf(r) ?? []).find((x) => x.name === e)) });
    return [
        { view: onlyNew(without(place, exit)), fromStart: false },
        { view: onlyNew(without(samePlace, exit)), fromStart: true },
        { view: without(place, exit), fromStart: true },
        { view: without(samePlace, sameExit), fromStart: true },
    ];
}

/** What the run's last line says of what is still put aside: `; put aside: <place>, <place> and 5 exits`, or nothing. */
export function asideWords(places, exits) {
    const all = [...places, ...(exits > 0 ? [`${exits} exit${exits === 1 ? '' : 's'}`] : [])];
    if (all.length === 0) return '';
    return `; put aside: ${[all.slice(0, -1).join(', '), all.at(-1)].filter(Boolean).join(' and ')}`;
}

/**
 * ⛓ REACHABLE CHECKER — the bot's `Any reachable location` source outside Loop mode: it checks what is reachable now,
 * directly (nobody walks there), and goes on as items open more. It needs no sphere log, and no panel.
 *
 * Batch or single is an OPTION, asked at every pass: batch checks everything reachable in one worker pass (the only way
 * a world of a thousand locations is quick), single checks one location and waits `1 / rate` seconds.
 *
 * Nothing reachable: connected, another player's item may still open something, so it waits until it is stopped
 * (⚖ the maintainer 2026-12-20, 1adb5c20); offline the run ends.
 *
 * Every dependency is injected, so it runs in vitest without the app.
 */

/** How often a waiting run looks again. */
const WAIT_MS = 500;
/** Offline: a pass that finds nothing is looked at once more after this, before the run ends. */
const SETTLE_MS = 100;

export class ReachableChecker {
    /**
     * @param {Object} deps
     * @param {() => {left: number, reachable: Array<{name: string, region: string}>}} deps.view  the locations not
     *   checked yet (`left` counts them all), and those of them that can be checked now
     * @param {(names: string[]) => Promise|null} deps.checkAll
     * @param {(loc: {name: string, region: string}) => void} deps.checkOne
     * @param {(locs: Array<Object>) => Object} [deps.choose]   which one a single check takes (default: the first)
     * @param {() => Promise|null} [deps.flush]                 settle the worker's snapshot before a pass reads it
     * @param {() => boolean} [deps.isConnected]
     * @param {() => string|null} [deps.blocked]                why this may not go on (its words end the run)
     * @param {(text: string) => void} [deps.onStatus]
     * @param {() => void} [deps.onRunningChanged]
     */
    constructor(deps) {
        this._d = deps;
        this._run = null;       // this run's token; null = not running
        this._timer = null;
    }

    isRunning() { return this._run !== null; }

    /**
     * Start a run (a second start of a running one does nothing).
     * @param {Object} [options]
     * @param {() => boolean} [options.batch]  everything at once, or one at a time
     * @param {() => number} [options.rate]    single checks per second
     */
    start({ batch = () => true, rate = () => 1 } = {}) {
        if (this._run) return;
        // `attempted`: each location is sent once a run. A connected check lands only when the server echoes it, and a
        // refused one never does.
        this._run = { batch, rate, attempted: new Set(), settled: false };
        this._status('checking reachable locations…');
        this._d.onRunningChanged?.();
        this._pass(this._run);
    }

    stop() { this._end('stopped'); }

    /** Check one location now. → false when none is reachable. */
    async once() {
        await this._d.flush?.();
        if (this._d.blocked?.()) return false;
        return this._checkOne(this._open());
    }

    _status(text) { this._d.onStatus?.(text); }

    _end(status) {
        if (!this._run) return;
        this._run = null;
        if (this._timer) clearTimeout(this._timer);
        this._timer = null;
        this._status(status);
        this._d.onRunningChanged?.();
    }

    _open(attempted = new Set()) {
        return this._d.view().reachable.filter((l) => !attempted.has(l.name));
    }

    _checkOne(open, attempted = null) {
        if (open.length === 0) return false;
        const loc = this._d.choose?.(open) ?? open[0];
        attempted?.add(loc.name);
        this._d.checkOne(loc);
        return true;
    }

    async _pass(run) {
        const again = (ms) => {
            if (this._run === run) this._timer = setTimeout(() => { this._timer = null; this._pass(run); }, ms);
        };
        await this._d.flush?.();
        if (this._run !== run) return;
        const blocked = this._d.blocked?.() ?? null;
        if (blocked) { this._end(blocked); return; }
        const { left } = this._d.view();
        if (left === 0) { this._end('finished — every location is checked'); return; }
        const open = this._open(run.attempted);
        if (open.length > 0) {
            run.settled = false;
            this._status('checking reachable locations…');
            if (!run.batch()) {
                this._checkOne(open, run.attempted);
                again(1000 / Math.max(0.01, run.rate()));
                return;
            }
            const names = open.map((l) => l.name);
            for (const name of names) run.attempted.add(name);
            try {
                await this._d.checkAll(names);
            } catch (e) {
                console.warn('[playbackBot] batch check failed', e);
            }
            again(0);
            return;
        }
        if (this._d.isConnected?.()) {
            this._status('waiting: nothing is reachable until another item arrives');
            again(WAIT_MS);
            return;
        }
        if (!run.settled) { run.settled = true; again(SETTLE_MS); return; }
        this._end(`finished — nothing more is reachable, ${left} location${left === 1 ? '' : 's'} left`);
    }
}

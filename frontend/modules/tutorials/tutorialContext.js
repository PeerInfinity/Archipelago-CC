/**
 * tutorialContext.js — the `ctx` a tutorial step's `run` and `done` receive.
 * Content modules import nothing from the app (the guide generator imports
 * them in node), so everything a step reads or does goes through here.
 */
import { findRulesFileFromGameSeed } from '../../app/mode/modeDataLoader.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';
import { stateManagerProxySingleton } from '../stateManager/index.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { confirmRulesLoad } from '../commonUI/otherWorldWarning.js';
import { findControl, isPanelShowing, waitFor } from './tutorialExecutor.js';

const PRESET_INDEX = './presets/preset_files.json';
const RULES_LOADED_TIMEOUT_MS = 20000;
const quietLogger = { info() {}, warn() {}, error() {}, debug() {} };

/** The rules path `?game=<game>&seed=<seed>` resolves to — the boot path's own lookup. */
const pathCache = new Map();

export async function presetRulesPath(game, seed, player = null) {
    const key = `${game}|${seed}|${player}`;
    if (!pathCache.has(key)) pathCache.set(key, resolvePresetRulesPath(game, seed, player).catch((e) => {
        pathCache.delete(key);
        throw e;
    }));
    return pathCache.get(key);
}

async function resolvePresetRulesPath(game, seed, player) {
    const res = await fetch(PRESET_INDEX);
    if (!res.ok) throw new Error(`${PRESET_INDEX}: HTTP ${res.status}`);
    const path = findRulesFileFromGameSeed(await res.json(), game, String(seed), player, quietLogger);
    if (!path) throw new Error(`no preset for game=${game} seed=${seed}`);
    return path;
}

/**
 * The events a step's `done` can ask about (`publishedSinceStep`). Counted
 * from the moment the context is built, so the list is fixed: a name not on
 * it would have no count to compare.
 */
export const WATCHED_EVENTS = Object.freeze([
    'stateManager:rulesLoaded',
    'apworldEditor:loadRules',
    // The world's sphere log arrives AFTER its rules (fetched separately);
    // Loop mode's Generate Costs and the Loops Cost Debugger need it.
    'sphereState:dataLoaded',
    // A Loop-mode action finished. With Auto-restart on, the queue wraps at
    // once and a finished row is pending again before a poll can see it.
    'loopState:actionCompleted',
]);
/** How many payloads per event `seenSinceStep`-style questions can look back over. */
const PAYLOADS_KEPT = 200;

export function buildContext({ eventBus }) {
    // ⛓ THE STEP MARK (⚖ the user, 2026-10-10): a `done` that reads the app's
    // state alone is satisfied by a PREVIOUS run's leftovers — the bot still
    // says "finished", the last world is still the loaded one — and the panel
    // starts polling `done` the moment a step is entered. So the panel marks
    // each step as it enters it (`markStep`), and a `done` can ask what
    // happened SINCE: a rules load, or a state it has seen at some poll.
    const counts = Object.fromEntries(WATCHED_EVENTS.map((name) => [name, 0]));
    // The last PAYLOADS_KEPT payloads of each, numbered by `counts`.
    const payloads = Object.fromEntries(WATCHED_EVENTS.map((name) => [name, []]));
    let mark = { at: Date.now(), counts: { ...counts }, seen: new Set() };
    const unsubs = WATCHED_EVENTS.map((name) => eventBus?.subscribe?.(name, (data) => {
        counts[name] += 1;
        payloads[name].push(data);
        if (payloads[name].length > PAYLOADS_KEPT) payloads[name].shift();
    }, 'tutorials'));
    const publishedSinceStep = (name) => {
        if (!(name in counts)) throw new Error(`tutorial ctx: ${name} is not one of WATCHED_EVENTS`);
        return counts[name] > mark.counts[name];
    };
    // ⛓ SESSION SETTINGS — the values a step overrode (`setSetting`), as they were before its FIRST override.
    const overridden = new Map();
    const ctx = {
        eventBus,
        waitFor,
        /**
         * Set a setting (`moduleSettings.<module>.<key>`) for this session only — never saved — remembering the
         * value it had before, so `restoreSettings()` can put it back. A feature check sets its own state this way;
         * its walk row restores it however the walk ends (and so does leaving a tutorial in the panel).
         */
        async setSetting(key, value) {
            if (!overridden.has(key)) {
                // An override already in place is put back as one; otherwise the override is cleared, so the
                // saved value (or the schema default) applies again exactly as before.
                const had = settingsManager._overrides?.has?.(key) === true;
                overridden.set(key, { had, value: had ? await settingsManager.getSetting(key, undefined) : undefined });
            }
            await settingsManager.updateSetting(key, value, { persist: false });
        },
        getSetting: (key, fallback) => settingsManager.getSetting(key, fallback),
        /** Put back every setting `setSetting` changed (session-only, as they were set). */
        async restoreSettings() {
            for (const [key, { had, value }] of overridden) {
                if (had) await settingsManager.updateSetting(key, value, { persist: false });
                else await settingsManager.clearOverride(key);
            }
            overridden.clear();
        },
        /** Is every setting `setSetting` changed back to its value from before (none still overridden)? */
        settingsRestored: () => overridden.size === 0,
        /** The panel calls this as it enters a step: "since the step began" starts now. */
        markStep() {
            mark = { at: Date.now(), counts: { ...counts }, seen: new Set() };
        },
        /** Is the time `ms` (a Date.now() stamp the app drew) after the step began? */
        sinceStep: (ms) => Number(ms) > mark.at,
        /** Has one of WATCHED_EVENTS been published since the step began? */
        publishedSinceStep,
        /** Has one of WATCHED_EVENTS been published since the step began with a payload `predicate` accepts? */
        publishedSinceStepWith(name, predicate) {
            publishedSinceStep(name);
            const since = counts[name] - mark.counts[name];
            return payloads[name].slice(-Math.min(since, payloads[name].length)).some((d) => since > 0 && predicate(d));
        },
        /** Has a world been loaded (`stateManager:rulesLoaded`) since the step began? */
        rulesLoadedSinceStep: () => publishedSinceStep('stateManager:rulesLoaded'),
        /**
         * True once `predicate()` has held at any call since the step began
         * (remembered under `key`). A done check polls, so this sees a state
         * that passes — e.g. the bot NOT finished — between two of them.
         */
        seenSinceStep(key, predicate) {
            if (!mark.seen.has(key) && predicate()) mark.seen.add(key);
            return mark.seen.has(key);
        },
        /**
         * True when `value` has been the same for `ms` since the step began
         * (remembered under `key`; any change restarts the clock). A `failed`
         * check's "it has stopped moving".
         */
        unchangedFor(key, value, ms) {
            const now = Date.now();
            const last = mark.unchanged?.get(key);
            mark.unchanged ??= new Map();
            if (!last || last.value !== value) {
                mark.unchanged.set(key, { value, since: now });
                return false;
            }
            return now - last.since >= ms;
        },
        dispose() {
            for (const u of unsubs) u?.();
        },
        /** Is the panel's tab the active one of its stack? */
        isPanelShowing,
        /** The control (or, without `selector`, the panel's element), or null. */
        query: (target) => findControl(target),
        exists: (target) => Boolean(findControl(target)),
        /** The control's trimmed textContent ('' when absent) — readable on a hidden tab too. */
        text: (target) => findControl(target)?.textContent.trim() ?? '',
        snapshot: () => stateManagerProxySingleton.getSnapshot?.() ?? null,
        /** The region the player is in (null before a world is loaded). */
        region: () => getGameStateSingleton()?.getCurrentRegion?.() ?? null,
        loopMode: () => getGameStateSingleton()?.isLoopModeActive === true,
        /** The plan: what Loop mode has queued, in order (gameState's path; an Action Nodes action's id is `params.nodeId`). */
        plan: () => getGameStateSingleton()?.getPath?.() ?? [],
        /**
         * Back to the world's first room, as the Menu panel's Restart does (nothing where that module is off: no load
         * skips the first room there). A load in the default mode goes straight through a start with one exit.
         */
        restartAtMenu: () => centralRegistry.getPublicFunction('menuPanel', 'restart')?.(),
        /** Where the loaded rules came from: a preset path, or e.g. 'procgenPipeline'. */
        rulesSource: () => stateManagerProxySingleton.getRawJsonDataSource?.() ?? null,
        presetRulesPath,
        /** Is `?game=<game>&seed=<seed>`'s world the loaded one? */
        async isPresetLoaded(game, seed) {
            return ctx.rulesSource() === await presetRulesPath(game, seed);
        },
        /**
         * Load a preset's world the way the Presets panel does (`files:jsonLoaded`),
         * so it is the same load a page opened at `?game=<game>&seed=<seed>` makes.
         * Resolves once `stateManager:rulesLoaded` fires.
         */
        async loadPreset(game, seed) {
            await ctx.loadRulesPath(await presetRulesPath(game, seed));
        },
        /** Load the rules file at `path` (a `./presets/…` path) as the Presets panel does. */
        async loadRulesPath(path) {
            const res = await fetch(path);
            if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
            const jsonData = await res.json();
            const answer = confirmRulesLoad(jsonData, '1');
            if (answer !== true && !(await answer)) throw new Error('Load cancelled.'); // the step says so and stays open
            let loaded = false;
            const unsub = eventBus.subscribe('stateManager:rulesLoaded', () => { loaded = true; }, 'tutorials');
            try {
                eventBus.publish('files:jsonLoaded', { jsonData, selectedPlayerId: '1', sourceName: path }, 'tutorials');
                if (!await waitFor(() => loaded, RULES_LOADED_TIMEOUT_MS)) throw new Error(`${path} did not finish loading`);
            } finally {
                unsub?.();
            }
        },
    };
    return ctx;
}

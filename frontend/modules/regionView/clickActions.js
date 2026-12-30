/**
 * ⛓ CLICK ACTIONS — what a click on a region or a location in a map panel RUNS (mode-toggle design, slice CA-S1).
 *
 * A registry of named actions, owned by panels, and a per-panel settings object that says which of them a click
 * runs. It replaces the Region Graph's seven "On Region Node Click" checkboxes with named choices (route from path
 * end / start / player, always all the way), and lets other panels add their own actions (the Regions panel's
 * "open at it", Flash's teleport, …). The shared "On click" strip (`clickActionsUI.js`) renders and edits a panel's
 * settings; the Region Graph runs its clicks through `runClickActions` (CA-S2), the Region Map too (CA-S3),
 * the other panel-owned actions in CA-S4.
 *
 * ⚖ NO "ONE STEP" (user, 2026-11-17T23:00:54Z, session 84c8ab35): *"I think I want to entirely remove the "move
 * player one step" option."* A route always goes all the way; there is no distance choice. The migration treats the
 * old `movePlayerOneStep` key as false, and a stored route that still carries a `distance` is read without it.
 *
 * PURE. No DOM, no event bus, no singleton: every collaborator comes in through the handles `h` (the same handles as
 * `regionActions.js`, plus the few named below) and the click's `ctx`.
 *
 * ⛓ THE LISTS (PANEL-CLICKS-1, ⚖ the maintainer 488d067e): the Locations panel runs its `location` clicks and the Exits
 * panel its `exit` clicks through the same registry, each by its own settings: no box in another panel changes them. The
 * Regions panel's location clicks too (PANEL-CLICKS-2).
 *
 * AN ACTION is `{ id, owner, label, target: 'region'|'location'|'exit', kind: 'toggle'|'choice', choices?, order?, run,
 *   summary?, choiceLabels?, choiceOffered?, choiceLoaded?, initial?, offeredTo?, offLabel?, shown?, replaces?, appliesTo?, asks?, offNow?, confirmChoice?, refusalText? }`.
 *   - `id` is namespaced by its owner: `path.route`, `path.checkAll`, `path.check`, `regions.open`, `flash.teleport`.
 *   - `kind: 'toggle'` is on when the panel's setting for it is `true`. `kind: 'choice'` is on when the setting is a
 *     value (`choices` lists the allowed values), off when it is `false`, `null` or absent.
 *   - `order` places it in the R8 run order: `ORDER.path` (100) first, then `ORDER.check` (200), then the panel
 *     actions (`ORDER.panel`, 300, the default). Equal orders run in registration order.
 *   - `summary` (optional, for the strip's collapsed line): a string, or `(value) => string | null`. Default: `label`.
 *   - `choiceLabels` (optional, for the strip): `{ <choice value>: <text> }`. An unlabelled value shows as itself.
 *   - `initial(panelId)` (optional, CA-S4): the value the action has in a panel whose settings do not name it yet
 *     (`effectiveValue`). The strip writes it into the panel's settings once (`withInitialValues`, the panel's first
 *     run with the action); after that the stored value decides. `undefined` = off.
 *   - `offeredTo(panelId)` (optional, CA-S4): false hides the action from that panel (its strip, its clicks): a
 *     panel never offers to centre itself. Default: every panel.
 *   - `choiceOffered(value, panelId)` (optional): false leaves one value of a choice out of that panel's menu.
 *   - `choiceLoaded(value)` (optional): false = what the value needs is not part of this page. A menu then shows it only
 *     when it is the stored value, as "(not loaded)"; a click on it does nothing.
 *   - `offLabel` (optional): the text of a choice's first option (its off value). Default: "off".
 *   - `shown()` (optional): false = not there now (no row, no part of the line, no run); the stored value is kept. Its owner
 *     calls `clickActionsChanged()` when the answer changes.
 *   - `replaces` (optional): the id of the action this one takes the place of while it is on (`activeActions`).
 *   - `appliesTo(ctx)` (optional): false = this click is none of the action's (the clicked region is not of its kind): it
 *     does not run, and an action it `replaces` runs as if this one were off. The strip does not ask it.
 *   - `asks(h, ctx)` (optional): null, or what Loops must ask the player before ANY action of the click runs
 *     (`{indexes, options}` of `loops.askNewLoop`). Without a yes the click does nothing at all.
 *   - `offNow(value, ctx)` (optional): why the value `value` is switched off now, or null: what the clicked panel says of a click
 *     that did nothing by it. The strip shows the value grey. `ctx` is null when no click is asked about (the strip): then the
 *     answer is for the whole panel. The stored value is kept. See LOOP MODE below.
 *   - `confirmChoice(value)` (optional): a question the strip asks when the person chooses `value`, or null. "No" keeps the
 *     old choice.
 *   - `refusalText(result)` (optional): what the clicked panel says of a click whose action was not done (plain text), or
 *     null; `runClickActions` hands it on as the result's `refusal`.
 *   - `run(h, ctx)` gets the panel's handles and `{ panelId, target, regionName, locationName?, exitName?, discovery?,
 *     settings, value }` (`value` = this action's setting). It returns the `regionActions` result shape (`{ ok, … }`).
 *
 * SETTINGS (per panel, R4: `moduleSettings.<panel>.clickActions`):
 *     { enabled: true,                                   // the master switch (false → a click runs nothing)
 *       region:   { 'path.route': { from: 'pathEnd' | 'start' | 'player' } | false,
 *                   'path.checkAll': false,
 *                   'regions.open': true, … },           // ids of actions not registered here are KEPT
 *       location: { 'path.check': 'now' | 'bot' | 'addToPath' | false, 'loops.queueLocation': 'append' | 'rebuild' | false, … },
 *       exit:     { 'path.takeExit': 'now' | 'bot' | false, 'loops.queueExit': … } }   // the Exits and Regions panels
 *
 * The built-in actions (owner `path`, "Path & movement") call `regionActions.js` only, in the same sequence the
 * Region Graph's handlers do today (`regionGraph/graphInteractionManager.js` `handleRegionNodeClick` /
 * `handleLocationNodeClick`, via `navigationManager.js`). Their path moves go out under
 * `source: 'regionView-path-<panelId>'` (R7), which `loops/loopModeExemptions.js` classifies as planning.
 *
 * EXTRA HANDLES the built-ins read, beyond `regionActions`':
 *   - `h.originators` = `{ check, bulkCheck }` — the panel's `user:locationCheck` originator strings;
 *   - `h.beforePathExecute()` (optional) — passed as the path edits' `beforeExecute` (the Region Graph turns the
 *     Regions panel's "Show All Regions" off there);
 *   - `h.onError(e)` (optional) — passed to the move planners as their `onError`;
 *   - `h.checkNow(ctx)` (optional) — the panel's own "Check it now" (the Locations card's payload), instead of
 *     `regionActions.checkLocation`;
 *   - `h.takeExitNow(ctx)` — the panel's own "Go through it now" (the Exits card's click).
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import * as actions from './regionActions.js';

/**
 * The R8 run order: path first, then checks, then panel actions. `select` (CA-S4) runs BEFORE the path: the panel
 * actions that replaced a `regionGraph:nodeSelected` listener (Flash's region teleport, Discovery's discover), which
 * the Region Graph published before any action ran, keep that place, so a Graph click calls them in the base's order.
 * (CA-S5 retired the event itself; the order stays.)
 */
export const ORDER = Object.freeze({ select: 50, path: 100, check: 200, panel: 300 });

/**
 * The generic click events (design §4.3): every map panel publishes one per click, BEFORE its click actions run
 * (`{ panelId, regionName }` / `{ panelId, regionName, locationName }`). The Region Map since CA-S3, the Region Graph
 * since CA-S4. A listener that only ever heard one panel filters on `panelId`.
 */
export const REGION_CLICKED = 'regionView:regionClicked';
export const LOCATION_CLICKED = 'regionView:locationClicked';

/** Is a generic click event's payload `data` a click in panel `panelId`? (A listener that hears one map only.) */
export function isClickFromPanel(data, panelId) {
    return !!data && data.panelId === panelId;
}

/** The Locations card's `user:locationCheck` `originator`. */
export const LOCATION_CARD_ORIGINATOR = 'LocationCardClick';
/** The Regions panel's. */
export const REGION_PANEL_ORIGINATOR = 'RegionPanelCheck';

/** The `source` prefix of every built-in path move (R7). `loops/loopModeExemptions.js` plans on it. */
export const PATH_SOURCE_PREFIX = 'regionView-path';

/** The `source` a built-in path move from panel `panelId` carries. */
export function pathSourceFor(panelId) {
    return `${PATH_SOURCE_PREFIX}-${panelId}`;
}

export const TARGETS = Object.freeze(['region', 'location', 'exit']);
/** The lists a map panel shows. */
export const MAP_TARGETS = Object.freeze(['region', 'location']);

/** The built-in ids. */
export const BUILT_IN_IDS = Object.freeze({
    route: 'path.route',
    checkAll: 'path.checkAll',
    check: 'path.check',
    takeExit: 'path.takeExit',
});

/** The route choice: where the walk starts. It always goes all the way (no "one step", ⚖ 2026-11-17). */
export const ROUTE_FROM = Object.freeze(['pathEnd', 'start', 'player']);
export const LOCATION_CHECK = Object.freeze(['now', 'bot', 'addToPath']);
export const EXIT_TAKE = Object.freeze(['now', 'bot']);

/* ── the registry ────────────────────────────────────────────────────── */

const registry = new Map(); // id → { desc, seq }
let seq = 0;
const listeners = new Set(); // () => void, told after every register / unregister (the strip re-renders)

function notifyChanged() {
    for (const fn of [...listeners]) {
        try { fn(); } catch { /* a listener's failure must not break a registration */ }
    }
}

/**
 * Be told when the registry changes (an action registered or unregistered). A plain listener list: no event bus.
 * Returns the unsubscribe function.
 */
export function onClickActionsChanged(listener) {
    if (typeof listener !== 'function') throw new Error('onClickActionsChanged: a function is required');
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/** An action's owner says that its `shown()` may answer differently now: every strip draws itself again. */
export function clickActionsChanged() { notifyChanged(); }

/* ── the Loops queue ─────────────────────────────────────────────────── */

/**
 * ⛓ "IN LOOP MODE" (PANEL-CLICKS-2, ⚖ the maintainer 2026-12-20, 6cbdbfed) — a click whose panel sends it to the Loops queue
 * goes out as the panel's own event with ONE more field, `loopQueue: 'append' | 'rebuild'`, which only the Loops module's
 * handlers read (`loops/loopEvents.js`). This is the only place that asks for the field, so no other sender of a check (a
 * game, the Spoiler Checklist, the proof panels) can carry it. The Regions panel adds `loopBlock`, the block of the queue the
 * click was made in. The Loops module's rows call this (`loops/loopClickActions.js`).
 */
export function sendClickToLoopsQueue(h, ctx) {
    const queued = { ...ctx, loopQueue: ctx.value };
    if (ctx.target === 'exit') return h.takeExitNow?.(queued) ?? { ok: false, reason: 'no-exit-handle' };
    const asAction = loopRules?.queueCheck({ regionName: ctx.regionName, locationName: ctx.locationName, how: ctx.value, loopBlock: ctx.loopBlock });
    if (asAction) return asAction;
    // Discovery's "Disable Location Check UI" (Loop mode turns it on) stops checks, not planning. Loops takes no click in an
    // undiscovered room.
    if (h.checkNow) return h.checkNow(queued);
    return actions.checkLocation(h, { locationName: ctx.locationName, regionName: ctx.regionName,
        originator: h.originators?.check, loopQueue: ctx.value, loopBlock: ctx.loopBlock });
}

/**
 * ⛓ LOOP MODE (⚖ the maintainer 2026-12-27, 5f658445, 688475b1): the options that would go past the Loops queue are switched off
 * in it, in every room, also one the player plays by hand: "Move the player there", Flash's teleports, "Go through it now",
 * "Check it now" and "Check all …". Only an exit whose game says that the move is free is gone through (Action Nodes, inside
 * one region). The Loops module puts its answers here; without it (null) nothing is switched off.
 * `rules` = `{ isOn() → boolean, exitIsFree(regionName, exitName) → boolean, hasFreeExits() → boolean (has the world any?),
 * queueCheck({regionName, locationName, how, loopBlock}) → {ok, text?} | undefined, checksAreActions(regionName) → boolean }` (`loopState.js`
 * says more).
 */
let loopRules = null;
export function setLoopRules(rules) {
    loopRules = rules ?? null;
    notifyChanged();
}

export const ONLY_BY_THE_QUEUE = 'In Loop mode the player only moves with the queue.';
export const CHECKS_BY_THE_QUEUE = 'In Loop mode this click checks nothing. Add the check to the Loops queue instead.';
export const CHOOSE_THE_QUEUE = 'In Loop mode this click does nothing here. Choose "Add it to the Loops queue" under "In Loop mode".';

/** `offNow` of an option that has no place in Loop mode. */
export function offInLoopMode(text = ONLY_BY_THE_QUEUE) {
    return loopRules?.isOn() ? text : null;
}

/** Why a click that checks a location at once checks nothing now, or null: for a list without a strip. */
export function whyNoCheckNow() {
    return offInLoopMode(CHECKS_BY_THE_QUEUE);
}

/* ── the bot ─────────────────────────────────────────────────────────── */

/**
 * ⛓ "SEND THE BOT" (PANEL-CLICKS-1) — the Playback Bot module puts its one entry here; null while it is not part of the
 * page. The bot is ASKED: no `user:locationCheck` / `user:exitClicked` goes out for such a click, and the bot never takes
 * one of those events from anybody.
 * `sender` = `{ send({ kind: 'location'|'exit', name, regionName }) → { ok, reason? }, status() → string | null (what the
 * bot's own panel says; null = nothing to say), playsLoops() → does it write the Loops queue anew for each loop now,
 * onStatusChanged(fn) → unsubscribe }`.
 */
let botSender = null;
export function setBotSender(sender) {
    botSender = sender ?? null;
    notifyChanged();
}
export function getBotSender() { return botSender; }

function sendBot(target) {
    return botSender ? botSender.send(target) : { ok: false, reason: 'bot-not-loaded' };
}

/** Does a click of panel `panelId` on one of `targets` send the bot now? (The strip's "Bot: …" line shows then.) */
export function sendsBot(settings, targets = TARGETS, panelId = null) {
    return targets.some((t) => activeActions(t, panelId, settings?.[t]).some(({ desc, value }) =>
        value === 'bot' && (desc.id === BUILT_IN_IDS.check || desc.id === BUILT_IN_IDS.takeExit)));
}

/**
 * Register an action. Throws on a malformed descriptor, and on a duplicate id (by name: the owner that holds it).
 * Returns the frozen descriptor.
 */
export function registerClickAction(desc) {
    if (!desc || typeof desc !== 'object') throw new Error('registerClickAction: a descriptor object is required');
    const { id, owner, label, target, kind, choices, order, run, summary, choiceLabels, choiceOffered, choiceLoaded, initial,
        offeredTo, offLabel, shown, replaces, appliesTo, asks, offNow, confirmChoice, refusalText } = desc;
    if (typeof id !== 'string' || !id) throw new Error('registerClickAction: `id` must be a non-empty string');
    if (typeof owner !== 'string' || !owner) throw new Error(`registerClickAction(${id}): \`owner\` must be a non-empty string`);
    if (!id.startsWith(`${owner}.`)) {
        throw new Error(`registerClickAction(${id}): the id must be namespaced by its owner ("${owner}.…")`);
    }
    if (!TARGETS.includes(target)) throw new Error(`registerClickAction(${id}): \`target\` must be one of ${TARGETS.join(', ')}`);
    if (kind !== 'toggle' && kind !== 'choice') throw new Error(`registerClickAction(${id}): \`kind\` must be 'toggle' or 'choice'`);
    if (kind === 'choice' && (choices == null || typeof choices !== 'object')) {
        throw new Error(`registerClickAction(${id}): a 'choice' action needs \`choices\``);
    }
    if (typeof run !== 'function') throw new Error(`registerClickAction(${id}): \`run\` must be a function`);
    if (order !== undefined && !Number.isFinite(order)) throw new Error(`registerClickAction(${id}): \`order\` must be a number`);
    if (summary !== undefined && typeof summary !== 'string' && typeof summary !== 'function') {
        throw new Error(`registerClickAction(${id}): \`summary\` must be a string or a function`);
    }
    if (choiceLabels !== undefined && (choiceLabels === null || typeof choiceLabels !== 'object')) {
        throw new Error(`registerClickAction(${id}): \`choiceLabels\` must be an object`);
    }
    if (initial !== undefined && typeof initial !== 'function') throw new Error(`registerClickAction(${id}): \`initial\` must be a function`);
    for (const [name, fn] of Object.entries({ choiceOffered, choiceLoaded, shown, appliesTo, asks, offNow, confirmChoice, refusalText })) {
        if (fn !== undefined && typeof fn !== 'function') throw new Error(`registerClickAction(${id}): \`${name}\` must be a function`);
    }
    if (offeredTo !== undefined && typeof offeredTo !== 'function') {
        throw new Error(`registerClickAction(${id}): \`offeredTo\` must be a function`);
    }
    const held = registry.get(id);
    if (held) {
        throw new Error(`registerClickAction: duplicate id "${id}" (already registered by "${held.desc.owner}")`);
    }
    const frozen = Object.freeze({ id, owner, label: label ?? id, target, kind, choices, order: order ?? ORDER.panel, run,
        summary, choiceLabels: choiceLabels ? Object.freeze({ ...choiceLabels }) : undefined, choiceOffered, choiceLoaded, initial, offeredTo,
        offLabel, shown, replaces, appliesTo, asks, offNow, confirmChoice, refusalText });
    registry.set(id, { desc: frozen, seq: seq++ });
    notifyChanged();
    return frozen;
}

/** Unregister an action. Returns true when it was registered. */
export function unregisterClickAction(id) {
    const had = registry.delete(id);
    if (had) notifyChanged();
    return had;
}

/** The registered descriptor of `id`, or null. */
export function getClickAction(id) {
    return registry.get(id)?.desc ?? null;
}

/** Is `desc` offered to panel `panelId`? (No `offeredTo`, or no panel named: yes.) */
export function isOfferedTo(desc, panelId) {
    return panelId == null || typeof desc.offeredTo !== 'function' || desc.offeredTo(panelId) !== false;
}

/**
 * The registered actions for `target`, in run order (`order`, then registration order). With `panelId`, only those
 * offered to that panel (`offeredTo`). One that is not there now (`shown`) is left out.
 */
export function listClickActions(target, panelId = null) {
    return [...registry.values()]
        .filter((e) => e.desc.target === target && isOfferedTo(e.desc, panelId) && e.desc.shown?.() !== false)
        .sort((a, b) => (a.desc.order - b.desc.order) || (a.seq - b.seq))
        .map((e) => e.desc);
}

/**
 * The value action `desc` has for panel `panelId` in `wanted` (the panel's `settings[target]`): the stored value when
 * `wanted` names the id (even `false`), else `desc.initial(panelId)` (CA-S4; `undefined` when there is none).
 */
export function effectiveValue(desc, panelId, wanted) {
    if (wanted && Object.prototype.hasOwnProperty.call(wanted, desc.id)) return wanted[desc.id];
    return typeof desc.initial === 'function' ? desc.initial(panelId) : undefined;
}

/**
 * The panel's settings with every registered, offered action it does not name yet set to its `initial(panelId)` (one
 * that answers `undefined` stays absent). → `{ settings, added: [{ target, id, value }] }`; `settings` is `settings`
 * itself when nothing was added, else a NEW object (nothing is dropped or changed). The strip saves it once. `targets`
 * = the lists the panel shows.
 */
export function withInitialValues(panelId, settings, targets = TARGETS) {
    if (!settings || typeof settings !== 'object') return { settings, added: [] };
    const added = [];
    let next = settings;
    for (const target of targets) {
        const wanted = settings[target] ?? {};
        for (const desc of listClickActions(target, panelId)) {
            if (Object.prototype.hasOwnProperty.call(wanted, desc.id) || typeof desc.initial !== 'function') continue;
            const value = desc.initial(panelId);
            if (value === undefined) continue;
            if (next === settings) next = { ...settings };
            next[target] = { ...(next[target] ?? {}), [desc.id]: value };
            added.push({ target, id: desc.id, value });
        }
    }
    return { settings: next, added };
}

/** Is `value` an "on" setting for `desc`? A toggle: `true`. A choice: any value but `false` / `null` / absent. */
export function isOn(desc, value) {
    if (desc.kind === 'toggle') return value === true;
    return value !== false && value !== null && value !== undefined;
}

/**
 * What a click of `panelId` on `target` runs by `wanted` (the panel's `settings[target]`), in run order:
 * `[{ desc, value }]`. An action that is on and `replaces` another runs in that one's place, on or off. With `ctx` (one
 * click), only the actions that apply to it (`appliesTo`). One that is switched off now (`offNow`) carries its answer as `off`.
 */
export function activeActions(target, panelId, wanted, ctx = null) {
    const all = listClickActions(target, panelId).filter((desc) => !ctx || desc.appliesTo?.(ctx) !== false).map((desc) => ({ desc, value: effectiveValue(desc, panelId, wanted) }));
    const instead = new Map(all.filter((a) => a.desc.replaces && isOn(a.desc, a.value)).map((a) => [a.desc.replaces, a]));
    return all.filter((a) => !a.desc.replaces).map((a) => instead.get(a.desc.id) ?? a).filter((a) => isOn(a.desc, a.value)).map((a) => {
        const off = a.desc.offNow?.(a.value, ctx) ?? null;
        return off ? { ...a, off } : a;
    });
}

/**
 * Run every action this panel's settings enable for one click, in the R8 order.
 * @param {string} panelId - the clicking panel ('regionGraph', 'regionMap', 'regions', 'locations', 'exits'); names the path `source`
 * @param {'region'|'location'|'exit'} target
 * @param {object} ctx - { regionName, locationName?, exitName?, discovery? } (discovery = { active, settings })
 * @param {object} settings - the panel's `clickActions` object (never written)
 * @param {object} h - the panel's handles (see the file header)
 * → { ran: false, reason: 'disabled' | 'no-settings' | 'asked' }
 *   | { ran: true, results: [{ id, owner, result }], skipped: [{ id, reason: 'unregistered' }] }
 * An enabled id with no registered action is skipped and reported; `settings` keeps it. An action the panel's settings
 * do not name runs by its `initial(panelId)` (`effectiveValue`); one not offered to the panel never runs.
 */
export function runClickActions(panelId, target, ctx, settings, h) {
    if (!TARGETS.includes(target)) throw new Error(`runClickActions: unknown target "${target}"`);
    if (!settings || typeof settings !== 'object') return { ran: false, reason: 'no-settings', results: [], skipped: [] };
    if (settings.enabled === false) return { ran: false, reason: 'disabled', results: [], skipped: [] };
    const wanted = settings[target] ?? {};
    const results = [];
    const skipped = [];
    for (const [id, value] of Object.entries(wanted)) {
        if (registry.has(id)) continue;
        if (value === false || value === null || value === undefined) continue;
        skipped.push({ id, reason: 'unregistered' });
    }
    const runs = activeActions(target, panelId, wanted, { ...ctx, settings })
        .map(({ desc, value, off }) => ({ desc, off, ctx: { ...ctx, panelId, target, settings, value } }));
    const runAll = () => {
        for (const { desc, off, ctx: own } of runs) {
            if (off) {
                results.push({ id: desc.id, owner: desc.owner, result: { ok: false, reason: 'off-in-loop-mode' }, refusal: off });
                continue;
            }
            const result = desc.run(h, own);
            const refusal = desc.refusalText?.(result) ?? null; // what the clicked panel says of an action that was not done
            results.push({ id: desc.id, owner: desc.owner, result, ...(refusal ? { refusal } : {}) });
        }
        return { ran: true, results, skipped };
    };
    const question = runs.map((r) => r.desc.asks?.(h, r.ctx) ?? null).find((q) => q !== null);
    const ask = question ? centralRegistry.getPublicFunction('loops', 'askNewLoop') : null;
    if (!ask) return runAll();
    let answered = null;
    let later = false;
    ask(question.indexes, question.options, () => {
        answered = runAll();
        if (later) h.onAnswered?.(answered);
    });
    later = true;
    return answered ?? { ran: false, reason: 'asked', results: [], skipped };
}

/* ── the built-in actions ────────────────────────────────────────────── */

const noop = () => {};

/** A route value is `{ from }` with a known `from`. Any other field (a pre-ruling `distance`) is ignored, not refused. */
function validRoute(value) {
    return !!value && typeof value === 'object' && ROUTE_FROM.includes(value.from);
}

/**
 * Route to `regionName` the way `route` says, from panel `panelId`, ALL THE WAY (the Region Graph's precedence,
 * re-expressed; its `navigationManager.js` moves before CA-S2):
 *   pathEnd → `actions.addToPath`; start → `actions.overwritePath`; player → `planDirectMove`, then
 *   `publishRegionMove` when it plans a move.
 */
export function routeTo(h, regionName, route, panelId) {
    if (!validRoute(route)) return { ok: false, reason: 'invalid-route' };
    const source = pathSourceFor(panelId);
    const beforeExecute = h.beforePathExecute ?? null;
    if (route.from === 'pathEnd') return actions.writeQueue(h, () => actions.addToPath(h, regionName, { source, beforeExecute }));
    if (route.from === 'start') return actions.writeQueue(h, () => actions.overwritePath(h, regionName, { source, beforeExecute }));
    const plan = actions.planDirectMove(h, regionName, { onError: h.onError ?? noop });
    if (plan.ok && plan.kind === 'move') actions.publishRegionMove(h, plan.move, source);
    return plan;
}

/**
 * The status-bar text of one route result (the Region Graph's `navigationManager.js` texts before CA-S2), or null
 * for a silent one. `from` is the route's `from`.
 */
export function routeStatusText(from, target, r) {
    if (!r) return null;
    if (!r.ok) {
        if (r.reason !== 'no-path') return null;
        return from === 'player' ? `No path to ${target}` : `No path from ${r.from} to ${target}`;
    }
    if (r.kind === 'restart') return `Restart → ${r.region} (no walk from ${r.from} to ${target})`;
    if (from === 'player') {
        return r.path.length === 1 ? `Moving directly to ${target}` : `Moving directly to ${target} (skipping ${r.path.length - 1} steps)`;
    }
    if (from === 'pathEnd') return r.kind === 'path' ? `Added ${r.dispatched} region(s) to path` : null;
    if (from === 'start') return `Created path: ${r.from} → ${target} (${r.dispatched} steps)`;
    return null;
}

/**
 * The status text of a whole `runClickActions` answer: the route's (a region click's `path.route`, or a location
 * click's `path.check: 'addToPath'`, whose `moved` is the route result). → { text, from } | null.
 */
export function clickStatusOf(run, ctx, settings) {
    if (!run?.ran) return null;
    const route = settings?.region?.[BUILT_IN_IDS.route];
    if (!validRoute(route)) return null;
    for (const { id, result, refusal } of run.results) {
        if (refusal) continue; // the panel shows that sentence instead
        const r = id === BUILT_IN_IDS.route ? result : (id === BUILT_IN_IDS.check ? result?.moved : null);
        const text = routeStatusText(route.from, ctx.regionName, r);
        if (text) return { text, from: route.from };
    }
    return null;
}

/** `asks` of an action that takes route `route`. "Move the player there" writes nothing into the queue. */
function askForRoute(h, regionName, route, { adds = false } = {}) {
    if (!validRoute(route) || route.from === 'player') return null;
    return actions.questionOfWriting(h, regionName, { fromStart: route.from === 'start', adds });
}

function checksBlocked(ctx) {
    return !actions.locationChecksAllowed(ctx.discovery ?? {});
}

/** The built-in descriptors (owner `path`). Registered at module load; `resetClickActionsForTests` re-registers them. */
export const BUILT_IN_ACTIONS = Object.freeze([
    {
        id: BUILT_IN_IDS.route,
        owner: 'path',
        label: 'Route to the region',
        target: 'region',
        kind: 'choice',
        choices: { from: ROUTE_FROM },
        choiceLabels: { pathEnd: 'Extend the path from its end', start: 'Restart the path from the start',
            player: 'Move the player there' },
        summary: (v) => ({ pathEnd: 'extend path', start: 'restart path', player: 'move player' })[v?.from] ?? null,
        order: ORDER.path,
        asks: (h, ctx) => askForRoute(h, ctx.regionName, ctx.value),
        offNow: (v) => (v?.from === 'player' ? offInLoopMode() : null),
        run: (h, ctx) => routeTo(h, ctx.regionName, ctx.value, ctx.panelId),
    },
    {
        id: BUILT_IN_IDS.checkAll,
        owner: 'path',
        label: 'Check all accessible locations there',
        summary: 'check all',
        target: 'region',
        kind: 'toggle',
        order: ORDER.check,
        offNow: () => offInLoopMode(CHECKS_BY_THE_QUEUE),
        // graphInteractionManager.checkAllLocationsInRegion: the discovery gate, then (only when the region has
        // locations) the state read at click time, then the bulk check.
        run: (h, ctx) => {
            if (checksBlocked(ctx)) return { ok: false, reason: 'checks-disabled' };
            const staticData = h.stateManager.getStaticData();
            const regionData = staticData?.regions?.get(ctx.regionName);
            if (!(regionData && regionData.locations && regionData.locations.length > 0)) return { ok: true, checked: 0 };
            const snapshot = h.stateManager.getLatestStateSnapshot();
            return actions.checkAccessibleLocationsInRegion(h, ctx.regionName,
                { originator: h.originators?.bulkCheck, snapshot, staticData });
        },
    },
    {
        id: BUILT_IN_IDS.check,
        owner: 'path',
        label: 'Check the location',
        target: 'location',
        kind: 'choice',
        choices: LOCATION_CHECK,
        choiceLabels: { now: 'Check it now', bot: 'Send the bot to check it', addToPath: 'Add the check to the path' },
        // "Add the check to the path" takes the route setting of a panel with a Region list; the Regions panel adds only
        // the check, as it always did.
        choiceOffered: (v, panelId) => v !== 'addToPath' || panelId !== 'locations',
        choiceLoaded: (v) => v !== 'bot' || botSender !== null,
        summary: (v) => ({ now: 'check', bot: 'send the bot', addToPath: 'add check to path' })[v] ?? null,
        order: ORDER.check,
        asks: (h, ctx) => (!h.gameState?.isLoopModeActive || ctx.value !== 'addToPath' || checksBlocked(ctx)
            || loopRules?.checksAreActions?.(ctx.regionName) ? null // Loops asks when the game has said what it queues
            : askForRoute(h, ctx.regionName, ctx.settings?.region?.[BUILT_IN_IDS.route], { adds: true })),
        offNow: (v, ctx) => {
            if (v === 'now') return offInLoopMode(CHOOSE_THE_QUEUE);
            // "Add the check to the path" goes by the panel's route: "Move the player there" is no way in Loop mode.
            return v === 'addToPath' && ctx?.settings?.region?.[BUILT_IN_IDS.route]?.from === 'player' ? offInLoopMode() : null;
        },
        // As the "In Loop mode" row (loopClickActions.js): a dialog has said it already.
        refusalText: (r) => (r?.ok === false && !r.dialog ? r.text ?? null : null),
        // graphInteractionManager.handleLocationNodeClick: the discovery gate first (it blocks the moves too); then
        // either "add to path" (the parent region's route, by the panel's REGION route setting, then the path check),
        // or the bot asked (no check goes out), or one user:locationCheck.
        run: (h, ctx) => {
            if (checksBlocked(ctx)) return { ok: false, reason: 'checks-disabled' };
            if (ctx.value === 'addToPath') {
                const route = ctx.settings?.region?.[BUILT_IN_IDS.route];
                // A game that earns the check by an action of its own queues that, and its own way there.
                const asAction = loopRules?.isOn() ? loopRules.queueCheck({ regionName: ctx.regionName, locationName: ctx.locationName, how: route?.from === 'start' ? 'start' : 'append' }) : undefined;
                if (asAction) return asAction;
                // "Move the player there" adds nothing to the path, so the check would begin the Loops queue: asked before
                // the move, a refused click moves nobody. The other routes begin at the start.
                if (validRoute(route) && route.from === 'player'
                    && h.gameState?.refuseQueueStart?.('location', ctx.regionName, { locationName: ctx.locationName })) {
                    return { ok: false, reason: 'queue-start', moved: null };
                }
                const write = () => {
                    const moved = validRoute(route) ? routeTo(h, ctx.regionName, route, ctx.panelId) : null;
                    // No way there: in Loop mode the check would stand where the queue never brings the player.
                    if (h.gameState?.isLoopModeActive && moved?.reason === 'no-path') return { ok: false, reason: 'no-path', moved };
                    return { ...actions.addLocationCheckToPath(h, ctx.locationName, ctx.regionName), moved };
                };
                return validRoute(route) && route.from !== 'player' ? actions.writeQueue(h, write) : write();
            }
            if (ctx.value === 'bot') return sendBot({ kind: 'location', name: ctx.locationName, regionName: ctx.regionName });
            if (ctx.value === 'now') {
                if (h.checkNow) return h.checkNow(ctx);
                return actions.checkLocation(h, { locationName: ctx.locationName, regionName: ctx.regionName,
                    originator: h.originators?.check });
            }
            return { ok: false, reason: 'invalid-choice' };
        },
    },
    {
        id: BUILT_IN_IDS.takeExit,
        owner: 'path',
        label: 'Take the exit',
        target: 'exit',
        kind: 'choice',
        choices: EXIT_TAKE,
        choiceLabels: { now: 'Go through it now', bot: 'Send the bot through it' },
        choiceLoaded: (v) => v !== 'bot' || botSender !== null,
        summary: (v) => ({ now: 'go through', bot: 'send the bot' })[v] ?? null,
        // The Regions panel's exits had no setting before: what was stored there names none, and a click went through.
        initial: (panelId) => (panelId === 'regions' ? 'now' : undefined),
        order: ORDER.path,
        offNow: (v, ctx) => {
            const free = ctx ? loopRules?.exitIsFree(ctx.regionName, ctx.exitName) : loopRules?.hasFreeExits();
            return v === 'now' && !free ? offInLoopMode(CHOOSE_THE_QUEUE) : null;
        },
        run: (h, ctx) => {
            if (ctx.value === 'bot') return sendBot({ kind: 'exit', name: ctx.exitName, regionName: ctx.regionName });
            if (ctx.value === 'now') return h.takeExitNow?.(ctx) ?? { ok: false, reason: 'no-exit-handle' };
            return { ok: false, reason: 'invalid-choice' };
        },
    },
]);

function registerBuiltIns() {
    for (const d of BUILT_IN_ACTIONS) registerClickAction(d);
}
registerBuiltIns();

/** Tests only: drop every registration and put the built-ins back. */
export function resetClickActionsForTests() {
    registry.clear();
    botSender = null;
    loopRules = null;
    seq = 0;
    registerBuiltIns();
    notifyChanged();
}

/* ── settings: the migration from the Region Graph's seven keys ──────── */

/**
 * The seven `moduleSettings.regionGraph.*` click keys and their defaults (`regionGraph/layoutControlsManager.js`'s
 * checkbox list, pinned by the tests).
 */
export const LEGACY_REGION_GRAPH_CLICK_DEFAULTS = Object.freeze({
    movePlayerOneStep: false,
    movePlayerDirectly: true,
    showRegionInPanel: true,
    addToPath: true,
    overwritePath: false,
    addLocationsToPath: false,
    checkAllLocationsInRegion: false,
});

/** The Regions panel's "open at the region" action id (registered by the Regions panel, CA-S4). */
export const REGIONS_OPEN_ID = 'regions.open';

/**
 * The panel-owned actions CA-S4 added, by id (each registered by its owner's module). Their first value is PER PANEL
 * (`initial(panelId)`), so the Region Map's first-run copy of the Region Graph's config (⚖ R4) leaves them out
 * (`withoutPerPanelInitials`) and each panel takes its own: ⚖ user 2026-11-20T16:29:00Z, *"Per-map option
 * (Recommended)"*. The Loops module's two rows are here so that a "Rebuild" chosen in the Graph never starts in the Map.
 */
export const PANEL_ACTION_IDS = Object.freeze({
    flashTeleport: 'flash.teleport',                 // region (Flash panel)
    flashTeleportLocation: 'flash.teleportLocation', // location (Flash panel)
    discover: 'discovery.discover',                  // region (Discovery)
    regionsScrollTo: 'regions.scrollTo',             // location (Regions panel)
    graphCentre: 'regionGraph.centre',               // region (Region Graph; offered to the other map)
    mapCentre: 'regionMap.centre',                   // region (Region Map; offered to the other map)
    queueLocation: 'loops.queueLocation',            // location (Loops; shown in Loop mode)
    queueExit: 'loops.queueExit',                    // exit (Loops; shown in Loop mode)
    actionNodesAct: 'actionNodes.act',               // region (Action Nodes; shown in its worlds)
});

/** `settings` without the `PANEL_ACTION_IDS` (a new object; every other id kept). The Map's first-run copy. */
export function withoutPerPanelInitials(settings) {
    if (!settings || typeof settings !== 'object') return settings;
    const ids = new Set(Object.values(PANEL_ACTION_IDS));
    const next = { ...settings };
    for (const target of TARGETS) {
        if (!next[target] || typeof next[target] !== 'object') continue;
        next[target] = Object.fromEntries(Object.entries(next[target]).filter(([id]) => !ids.has(id)));
    }
    return next;
}

/**
 * The one-time migration (design §4.4) from the seven booleans to a `clickActions` object, preserving today's
 * EFFECTIVE behaviour for every config with `movePlayerOneStep` false. A missing key takes its default.
 *   - addToPath → route from 'pathEnd'; else overwritePath → 'start'; else movePlayerDirectly → 'player'; all three
 *     off → the route is off (`false`).
 *   - ⚖ `movePlayerOneStep` is IGNORED (user, 2026-11-17T23:00:54Z: the option is removed): the answer is the one
 *     the same keys give with it false. Alone it migrates to the route OFF.
 *   - showRegionInPanel → `regions.open`; checkAllLocationsInRegion → `path.checkAll`;
 *     addLocationsToPath → location `path.check: 'addToPath'`, else 'now'.
 */
export function migrateRegionGraphClickKeys(old7 = {}) {
    const o = { ...LEGACY_REGION_GRAPH_CLICK_DEFAULTS };
    for (const k of Object.keys(LEGACY_REGION_GRAPH_CLICK_DEFAULTS)) {
        if (old7 && typeof old7[k] === 'boolean') o[k] = old7[k];
    }
    let route = false;
    if (o.addToPath) route = { from: 'pathEnd' };
    else if (o.overwritePath) route = { from: 'start' };
    else if (o.movePlayerDirectly) route = { from: 'player' };
    return {
        enabled: true,
        region: {
            [BUILT_IN_IDS.route]: route,
            [BUILT_IN_IDS.checkAll]: o.checkAllLocationsInRegion,
            [REGIONS_OPEN_ID]: o.showRegionInPanel,
        },
        location: {
            [BUILT_IN_IDS.check]: o.addLocationsToPath ? 'addToPath' : 'now',
        },
    };
}

/** The default `clickActions`: the migration of today's seven defaults. A fresh object each call. */
export function defaultClickActions() {
    return migrateRegionGraphClickKeys(LEGACY_REGION_GRAPH_CLICK_DEFAULTS);
}

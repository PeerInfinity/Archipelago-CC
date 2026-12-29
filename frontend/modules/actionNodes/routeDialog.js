/**
 * actionNodes/routeDialog — **THE ROUTE DIALOG** (AN-EXITS-1, ⚖ the maintainer 2026-12-11: an action in another region is
 * "Visible, clickable, and clicking it searches for a path there, reports the cost of the path, and asks the player if
 * they accept it"; the dialog "As described").
 *
 *     The boatyard is not where you are.
 *     Go to the boatyard: 1 h
 *     Ask the foreman at the boatyard what has come across the water (1): 30 min
 *     Total: 1 h 30 min
 *     [Accept] [Cancel]
 *
 * Line 1 names the region the action is in; then a line per move (its exit's label and cost), the action in the
 * click's own words (with any wait: "waits 1 h (opens 17:00), then 30 min"), and the total. No way there: "There is no
 * open way to the boatyard yet." [OK]. The whole route cannot be paid for: the same lines with the click's refusal
 * after the total, [OK] (a click never starts what it cannot finish). Every word is regionWords.js's.
 *
 * Two halves: `routeDialogOf(model, plan, fmt)` — PURE, the lines and buttons of a plan (`nodePerformPlan.planPerform`'s
 * answer) — and `showRouteDialog(dialog, {doc})`, the DOM (a modal over the page; resolves with the button's label).
 * `lastRouteDialog()` is the dialog on screen (tests press its buttons with `choose(label)`).
 */

import { formatClock } from './actionModel.js';
import {
    OLD_WORLD_LINES, ROUTE_ACCEPT, ROUTE_CANCEL, ROUTE_OK, noOpenWayText, notWhereYouAreText, routeLineText, routeTotalText, routeWaitText,
} from './regionWords.js';

/** The dialog's kinds. */
export const ROUTE_DIALOG_KINDS = Object.freeze({ ROUTE: 'route', NO_WAY: 'no-way', SHORT: 'short', OLD_WORLD: 'old-world' });

/** The window that says why an old world cannot be played: shown when it is loaded, taken away by the next load. */
export function showOldWorldDialog(tooOld, opts) {
    if (tooOld) showRouteDialog({ kind: ROUTE_DIALOG_KINDS.OLD_WORLD, lines: OLD_WORLD_LINES, buttons: [ROUTE_OK] }, opts);
    else if (_open?.kind === ROUTE_DIALOG_KINDS.OLD_WORLD) _open.choose(ROUTE_OK);
}

/** Does this plan answer ask the player (a route to accept, no way, or a route that cannot be paid for)? */
export function asksTheRoute(plan) {
    if (!plan) return false;
    if (plan.code === 'no-way') return true;
    return (plan.moves?.length ?? 0) > 0 && (plan.ok || plan.code === 'blocked');
}

/**
 * The dialog of a plan, or null when it asks nothing.
 * @param {object} model - the runtime model
 * @param {object} plan - `planPerform`'s answer
 * @param {{amount: (n: number) => string}} fmt - the pool's amount printer ("1 h 30 min")
 * @returns {null | {kind: string, lines: string[], buttons: string[], total?: number}}
 */
export function routeDialogOf(model, plan, { amount }) {
    if (!asksTheRoute(plan)) return null;
    if (plan.code === 'no-way') return { kind: ROUTE_DIALOG_KINDS.NO_WAY, lines: [noOpenWayText(plan.regionName)], buttons: [ROUTE_OK] };
    const moves = plan.moves.map((m) => routeLineText(m.label, amount(m.cost)));
    const moveCost = plan.moves.reduce((n, m) => n + m.cost, 0);
    let actionLine;
    let actionCost;
    if (plan.ok) {
        const price = (plan.prices ?? []).reduce((n, p) => n + p, 0);
        const wait = plan.wait ?? 0;
        const node = plan.exitId ? null : model.nodes[model.nodeIx.get(plan.nodeId)];
        actionLine = routeLineText(plan.name, wait > 0 && node
            ? routeWaitText(amount(wait), formatClock(model, node.from), amount(price)) : amount(price));
        actionCost = price + wait;
    } else {
        // Short of the whole route: the action at its own price (the click's refusal says what is short).
        const i = model.nodeIx.get(plan.nodeId ?? '');
        const x = i === undefined ? model.exits?.[model.exitIx?.get(plan.nodeId ?? '')] : null;
        const name = i !== undefined ? model.nodes[i].name : (x?.label ?? '');
        actionCost = i !== undefined ? model.nodes[i].time : (x?.cost ?? 0);
        actionLine = routeLineText(name, amount(actionCost));
    }
    const total = moveCost + actionCost;
    const lines = [notWhereYouAreText(plan.elsewhere?.name ?? ''), ...moves, actionLine, routeTotalText(amount(total))];
    if (!plan.ok) return { kind: ROUTE_DIALOG_KINDS.SHORT, lines: [...lines, plan.text], buttons: [ROUTE_OK], total };
    return { kind: ROUTE_DIALOG_KINDS.ROUTE, lines, buttons: [ROUTE_ACCEPT, ROUTE_CANCEL], total };
}

let _open = null;

/** The dialog on screen, or null: `{lines, buttons, choose(label)}`. */
export function lastRouteDialog() {
    return _open;
}

/**
 * Show `dialog` as a modal; resolves with the label of the button pressed (Escape: the last button, Cancel / OK).
 * Only one at a time: a new one answers the old with its last button.
 * @param {{lines: string[], buttons: string[]}} dialog
 * @param {{doc?: Document}} [opts]
 * @returns {Promise<string>}
 */
export function showRouteDialog(dialog, { doc = globalThis.document } = {}) {
    if (_open) _open.choose(_open.buttons[_open.buttons.length - 1]);
    return new Promise((resolve) => {
        let root = null;
        const close = (label) => {
            if (_open !== handle) return;
            _open = null;
            root?.remove();
            doc?.removeEventListener?.('keydown', onKey, true);
            resolve(label);
        };
        const onKey = (ev) => {
            if (ev.key === 'Escape') { ev.preventDefault(); close(dialog.buttons[dialog.buttons.length - 1]); }
        };
        const handle = { lines: [...dialog.lines], buttons: [...dialog.buttons], kind: dialog.kind, choose: close };
        _open = handle;
        if (!doc?.createElement) return;
        root = doc.createElement('div');
        root.className = 'an-route-dialog';
        root.dataset.testid = 'an-route-dialog';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;'
            + 'background:rgba(0,0,0,0.45);';
        const box = doc.createElement('div');
        box.style.cssText = 'background:#1e1e1e;color:#eee;border:1px solid #666;border-radius:6px;padding:14px 18px;'
            + 'max-width:34em;font:14px/1.45 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,0.5);';
        dialog.lines.forEach((text, k) => {
            const line = doc.createElement('div');
            line.className = 'an-route-dialog__line';
            line.textContent = text;
            if (k === 0) line.style.fontWeight = 'bold';
            box.appendChild(line);
        });
        const row = doc.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;margin-top:12px;';
        for (const label of dialog.buttons) {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = 'an-route-dialog__button';
            b.dataset.label = label;
            b.textContent = label;
            b.addEventListener('click', () => close(label));
            row.appendChild(b);
        }
        box.appendChild(row);
        root.appendChild(box);
        doc.body?.appendChild(root);
        doc.addEventListener?.('keydown', onKey, true);
        row.querySelector('button')?.focus?.();
    });
}

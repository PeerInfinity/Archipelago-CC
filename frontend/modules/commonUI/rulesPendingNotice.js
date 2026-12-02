/**
 * "This room's rules are not loaded yet": the waiting state the location/region panels show while the client is
 * connected but this slot's rules are pending (sdc-waiting-screen, ⚖ design A accepted by the planner 2026-11-30).
 *
 * While the client's `_serverBuild` is pending (a build from the server's data, an overlay, or the logged-in wait for
 * the player's rules.json) the state manager still holds whatever rules were loaded before — at boot, the placeholder
 * Adventure rules — and clicks on them are refused (`rules_pending`). Those rules are not this slot's, so the panels
 * listing locations or regions must not show them as if they were.
 *
 * This is CONNECTION state, not game state: the static data and the snapshot are untouched (⚖ "static data stays
 * immutable after load"). The client sets the flag here (`setSlotRulesPending`, from `MessageHandler._setServerBuild`)
 * and publishes `client:slotRulesPending` / `client:slotRulesPendingCleared`; a panel reads `getSlotRulesPending()` at
 * its render entry (so a panel mounted mid-wait is right too) and re-renders on both events. No panel imports client/.
 *
 * The notice never destroys a panel's skeleton: it adds one element of its own, and hides (the `hidden` attribute) or
 * covers (`visibility: hidden`, which keeps a canvas's box) only the elements the panel names, remembering them so
 * that clearing restores exactly those. A panel that renders after the clear is the DOM it would be had it never waited.
 */

export const RULES_PENDING_NOTICE_CLASS = 'rules-pending-notice';

/**
 * `kind` 'lookup' (sdc-waiting-screen-3 (d)): a pending state carried across a socket opening / RoomInfo while
 * the client looks for the new room's rules; its game is not known yet (`game: null`).
 * @type {{game: string|null, kind: 'builder'|'overlay'|'wait'|'lookup'}|null}
 */
let pending = null;

/** The client's pending slot rules, or null. Read it at render entry. */
export function getSlotRulesPending() {
  return pending;
}

/** Set by the client only (MessageHandler._setServerBuild). `null` clears it. */
export function setSlotRulesPending(value) {
  pending = value ? { game: value.game ?? null, kind: value.kind ?? 'builder' } : null;
}

/** The notice's text for a pending state. */
export function rulesPendingText(p = pending) {
  const game = p?.game ? `${p.game} ` : '';
  const why =
    p?.kind === 'lookup'
      ? "The client is looking for this room's rules."
      : p?.kind === 'wait'
      ? "The server did not send them: load this room's rules.json (the Files panel)."
      : p?.kind === 'overlay'
        ? "The client is applying the server's data to them."
        : "The client is building them from the server's data.";
  return (
    `This room's ${game}rules are not loaded yet. ${why} ` +
    "The rules loaded before are not this slot's, so they are not listed here."
  );
}

/** Per host: the notice element and what it hid or covered (so clearing restores exactly those, and a host that
 * never showed the notice is not touched at all). */
const shown = new WeakMap();

/**
 * Show the notice in `host`. `empty`: elements whose content is cleared (a list a later render rebuilds); `hide`:
 * elements given the `hidden` attribute; `cover`: elements given `visibility: hidden` (a graph's or map's drawing
 * surface, whose box must keep its size); `overlay`: the notice is positioned over the host (which must be a
 * positioned element) rather than prepended into its flow. Idempotent; the text follows the current state.
 */
export function showRulesPendingNotice(host, { empty = [], hide = [], cover = [], overlay = false } = {}, p = pending) {
  if (!host) return null;
  let state = shown.get(host);
  if (!state) {
    state = { notice: null, hidden: new Set(), covered: new Map() };
    shown.set(host, state);
  }
  for (const el of empty) if (el) el.innerHTML = '';
  for (const el of hide) {
    // `hide` may be a host's every child (Loops): never the notice itself, on a second render.
    if (!el || el.hidden || el === state.notice) continue;
    el.hidden = true;
    state.hidden.add(el);
  }
  for (const el of cover) {
    if (!el || state.covered.has(el)) continue;
    state.covered.set(el, el.style.visibility || '');
    el.style.visibility = 'hidden';
  }
  // An `empty` host (a list's own grid) loses the notice with its content: make it again.
  if (!state.notice || !Array.prototype.includes.call(host.children ?? [], state.notice)) {
    const notice = host.ownerDocument.createElement('p');
    notice.className = RULES_PENDING_NOTICE_CLASS;
    notice.setAttribute?.('role', 'status');
    // `grid-column` / `align-self`: in a grid list (Locations, Exits) it spans the row and keeps its own height.
    notice.style.cssText =
      'margin: 8px; padding: 8px; border: 1px dashed #888; color: #ccc; background: #222; grid-column: 1 / -1; align-self: start;';
    // Over a drawing surface (a graph, a map) whose box must not move: placed on top instead of in the flow.
    if (overlay) Object.assign(notice.style, { position: 'absolute', top: '0', left: '0', right: '0', zIndex: '1001' });
    host.prepend(notice);
    state.notice = notice;
  }
  state.notice.textContent = rulesPendingText(p);
  return state.notice;
}

/** Clear it: the notice goes, and only the elements it hid or covered come back. */
export function clearRulesPendingNotice(host) {
  const state = host ? shown.get(host) : null;
  if (!state) return;
  shown.delete(host);
  state.notice?.remove();
  for (const el of state.hidden) el.hidden = false;
  for (const [el, visibility] of state.covered) el.style.visibility = visibility;
}

/** The events a panel re-renders on. */
export const RULES_PENDING_EVENTS = ['client:slotRulesPending', 'client:slotRulesPendingCleared'];

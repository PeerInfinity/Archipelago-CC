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
 * `kind` 'refused': this room can't be played with any rules at hand; `why` is the whole sentence the client printed.
 * @type {{game: string|null, kind: 'builder'|'overlay'|'wait'|'lookup'|'refused', why?: string}|null}
 */
let pending = null;

/** The client's pending slot rules, or null. Read it at render entry. */
export function getSlotRulesPending() {
  return pending;
}

/** Set by the client only (MessageHandler._setServerBuild). `null` clears it. */
export function setSlotRulesPending(value) {
  pending = value ? {
    game: value.game ?? null, kind: value.kind ?? 'builder', ...(value.why ? { why: value.why } : {}),
  } : null;
}

/** The notice's text for a pending state. */
export function rulesPendingText(p = pending) {
  if (p?.kind === 'refused') return p.why;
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

// ---- Input under the cover (sdc-frame-cover-input) ----
//
// A covered GAME stays alive (nothing is paused or posted into it), and a covered box takes no clicks (they hit the
// host). But keys go wherever focus is: Chromium (measured, evidence inert_probe.json) keeps a `visibility: hidden`
// iframe's focus and its keystrokes, `inert` does not stop them either, and a host's own refocus (a tab re-show) puts
// focus back inside a covered frame. So a host names its game elements in `block`:
//   - at the SET, focus inside one moves to the notice (handed back at the clear, through `refocus`);
//   - while pending, keydown/keypress are swallowed at the game frame's own window (capture), so no refocus path
//     reaches the game; keyup passes, so a key held across the SET is released in the game, not left down.
//     A frame that (re)loads while pending is guarded again at its `load`. An element that is not a frame (a game
//     running in the host document) gets the same guard at the host document, for keys whose target is inside it.
// The frames are same-origin (each host injects its bridge); a frame whose window refuses listeners is left to the
// focus move and to the client's hold rule, which never sends a check made in another world (client/core).

const GUARDED_KEY_EVENTS = ['keydown', 'keypress'];
const KEY_GUARD_OPTIONS = Object.freeze({ capture: true });

/** Swallow a key while this slot's rules are pending (read live: a stale guard is a no-op). */
function swallowKeyWhilePending(event) {
  if (pending) swallowKey(event);
}

/** `a` is `b` or inside it (a parentNode walk, so the fake DOM works too). */
function isInside(a, b) {
  for (let n = a; n; n = n.parentNode) if (n === b) return true;
  return false;
}

/** Swallow every key: the guard of a game the player isn't in (`setGameCovered`). */
function swallowKey(event) {
  event.preventDefault?.();
  event.stopImmediatePropagation?.();
}

const isFrame = (el) => String(el?.tagName ?? '').toUpperCase() === 'IFRAME';

/** The game frames a `block` entry stands for: itself if an iframe, else the iframes inside it. */
function framesOf(el) {
  if (!el) return [];
  if (isFrame(el)) return [el];
  try {
    return [...(el.getElementsByTagName?.('iframe') ?? [])];
  } catch {
    return [];
  }
}

/** Put the key guard on a frame's current window. Returns the window, or null (none yet, or it refused). */
function guardFrameWindow(frame, swallow) {
  try {
    const win = frame.contentWindow ?? null;
    if (!win) return null;
    for (const type of GUARDED_KEY_EVENTS) win.addEventListener(type, swallow, KEY_GUARD_OPTIONS);
    return win;
  } catch {
    return null;
  }
}

function unguardFrameWindow(win, swallow) {
  try {
    for (const type of GUARDED_KEY_EVENTS) win.removeEventListener(type, swallow, KEY_GUARD_OPTIONS);
  } catch {
    /* the window is gone, or cross-origin */
  }
}

/** Guard every frame of `block` not guarded yet (idempotent: a re-render picks up a frame made since). */
function guardBlocked(state, block) {
  for (const el of block) {
    if (!el) continue;
    state.blockedEls.add(el);
    for (const frame of framesOf(el)) {
      const entry = state.frames.get(frame);
      if (entry) {
        // The same frame, maybe a new window already (a navigation whose load has not fired yet).
        let current = null;
        try { current = frame.contentWindow ?? null; } catch { current = null; }
        if (current !== entry.win) {
          if (entry.win) unguardFrameWindow(entry.win, state.swallow);
          entry.win = guardFrameWindow(frame, state.swallow);
        }
        continue;
      }
      const fresh = { win: guardFrameWindow(frame, state.swallow), onLoad: null };
      // A reload / navigation while pending is a NEW window: guard it at its load.
      fresh.onLoad = () => {
        if (fresh.win) unguardFrameWindow(fresh.win, state.swallow);
        fresh.win = guardFrameWindow(frame, state.swallow);
      };
      frame.addEventListener?.('load', fresh.onLoad);
      state.frames.set(frame, fresh);
    }
  }
  // Non-frame game elements: the host document's own guard, for keys whose target is inside one.
  const doc = state.doc;
  if (!state.docGuard && doc?.addEventListener && [...state.blockedEls].some((el) => !isFrame(el))) {
    state.docGuard = (event) => {
      for (const el of state.blockedEls) if (!isFrame(el) && isInside(event.target, el)) return state.swallow(event);
    };
    for (const type of GUARDED_KEY_EVENTS) doc.addEventListener(type, state.docGuard, KEY_GUARD_OPTIONS);
  }
}

/** At the SET: focus inside a blocked element moves to the notice (remembered, to hand it back at the clear). */
function moveFocusOut(state) {
  const active = state.doc?.activeElement;
  if (!active || !state.notice) return;
  if (![...state.blockedEls].some((el) => isInside(active, el))) return;
  state.notice.tabIndex = -1;
  try {
    state.notice.focus?.({ preventScroll: true });
  } catch {
    /* best effort */
  }
  state.tookFocus = true;
}

function unblock(state) {
  for (const [frame, entry] of state.frames) {
    if (entry.win) unguardFrameWindow(entry.win, state.swallow);
    frame.removeEventListener?.('load', entry.onLoad);
  }
  state.frames.clear();
  if (state.docGuard) {
    for (const type of GUARDED_KEY_EVENTS) state.doc?.removeEventListener?.(type, state.docGuard, KEY_GUARD_OPTIONS);
    state.docGuard = null;
  }
  state.blockedEls.clear();
}

const newGuard = (host, swallow) => ({
  notice: null, swallow, doc: host.ownerDocument ?? null, blockedEls: new Set(), frames: new Map(), docGuard: null,
  tookFocus: false, refocus: null,
});

/** The game takes keys again. True when the focus the cover took is still where it was put (or nowhere). */
function liftGuard(state) {
  const active = state.doc?.activeElement ?? null;
  const unmoved = state.tookFocus && (!active || active === state.notice || active === state.doc?.body);
  unblock(state);
  return unmoved;
}

function giveFocusBack(state) {
  try {
    state.refocus?.();
  } catch {
    /* best effort: the game is still playable by a click */
  }
}

/**
 * Show the notice in `host`. `empty`: elements whose content is cleared (a list a later render rebuilds); `hide`:
 * elements given the `hidden` attribute; `cover`: elements given `visibility: hidden` (a graph's or map's drawing
 * surface, whose box must keep its size); `overlay`: the notice is positioned over the host (which must be a
 * positioned element) rather than prepended into its flow. `block`: game elements (frames, or a box holding them)
 * that must take no keys while pending (see "Input under the cover" above); `refocus`: called at the clear to give the
 * game its focus back, when the SET took it and the player has not put it anywhere else since. Idempotent; the text
 * follows the current state.
 */
export function showRulesPendingNotice(
  host,
  { empty = [], hide = [], cover = [], overlay = false, block = [], refocus = null } = {},
  p = pending
) {
  if (!host) return null;
  let state = shown.get(host);
  if (!state) {
    state = { ...newGuard(host, swallowKeyWhilePending), hidden: new Set(), covered: new Map() };
    shown.set(host, state);
  }
  if (refocus) state.refocus = refocus;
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
  if (block.length > 0) {
    guardBlocked(state, block);
    moveFocusOut(state);
  }
  return state.notice;
}

/** Clear it: the notice goes, and only the elements it hid or covered come back; a blocked game takes keys again,
 * and gets its focus back if the SET took it and it is still on the notice (or nowhere). */
export function clearRulesPendingNotice(host) {
  const state = host ? shown.get(host) : null;
  if (!state) return;
  shown.delete(host);
  const focusUnmoved = liftGuard(state);
  state.notice?.remove();
  for (const el of state.hidden) el.hidden = false;
  for (const [el, visibility] of state.covered) el.style.visibility = visibility;
  if (focusUnmoved) giveFocusBack(state);
}

/** Per cover (the element shown over a game): its key guard. */
const covers = new WeakMap();

/**
 * The cover over a game the player isn't in one of the regions of (⚖ the maintainer 2026-12-27) went on or off: covered, the
 * `game` element takes no keys, the same way as under the rules-pending notice. `cover` is the element shown over it, which
 * gets the focus the game had; `refocus` gives it back. Independent of that notice: under both, each keeps its own guard.
 */
export function setGameCovered(cover, game, covered, refocus = () => game?.focus?.()) {
  if (!cover || !game) return;
  let state = covers.get(cover);
  if (covered) {
    if (!state) covers.set(cover, state = { ...newGuard(cover, swallowKey), notice: cover });
    guardBlocked(state, [game]);
    moveFocusOut(state);
  } else if (state) {
    covers.delete(cover);
    state.refocus = refocus;
    if (liftGuard(state)) giveFocusBack(state);
  }
}

/** The events a panel re-renders on. */
export const RULES_PENDING_EVENTS = ['client:slotRulesPending', 'client:slotRulesPendingCleared'];

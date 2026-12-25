/**
 * When a redraw of the Loops panel's block list has to wait (⚖ the maintainer 2026-12-25, 40ff979b). A redraw builds every
 * block anew: an open menu closes, and a button pressed before it and released after it gives no click. So while the queue
 * runs, a redraw waits as long as a pointer is down on something in the list, or a menu in it is open.
 */

/** A press holds no longer than this, should its end not be reported. */
export const PRESS_LIMIT_MS = 5000;
/** The browser makes a finger's click a moment after the finger is up. */
export const CLICK_AFTER_MS = 50;
/** For a browser that cannot say whether a menu is open. */
export const MENU_LIMIT_MS = 10000;

/** The plan's entries, without how far each has come. A button of a drawn block names an entry by its place among them. */
export const planOf = (queue) => JSON.stringify(queue.map(({ progress, completed, ...entry }) => entry));

export class RedrawHold {
  /** `area`: the element whose content is redrawn. It stays itself. */
  constructor(area, win = window) {
    this.area = area;
    this._until = 0; // the end of a press
    this._menu = null; // `{select, until}`, the select pressed last
    this._listeners = new AbortController();
    const on = (target, type, handler) => target.addEventListener(type, handler, { capture: true, signal: this._listeners.signal });
    on(area, 'pointerdown', (e) => {
      if (e.button !== 0 || e.target === area) return; // the area itself: its scrollbar, whose release is not always reported
      this._until = performance.now() + PRESS_LIMIT_MS;
      const select = e.target.closest?.('select');
      this._menu = select ? { select, until: performance.now() + MENU_LIMIT_MS } : null;
    });
    on(area, 'change', () => { this._menu = null; });
    for (const type of ['pointerup', 'pointercancel']) {
      on(win, type, () => { this._until = Math.min(this._until, performance.now() + CLICK_AFTER_MS); });
    }
  }

  /** Asked again and again while it is true, so that no end can be missed. */
  isOn() { return performance.now() < this._until || this._menuIsOpen(); }

  _menuIsOpen() {
    try {
      return this.area.querySelector('select:open') !== null;
    } catch { // the browser does not know `:open`
      return this._menu !== null && performance.now() < this._menu.until && this.area.contains(this._menu.select);
    }
  }

  stop() { this._listeners.abort(); }
}

/**
 * The Bot opens the panel of a room's game itself, once, before it sends the first walk there
 * (⚖ the maintainer 2027-01-02, "All as recommended"). The panel opens without covering the one in front.
 *
 * A panel is missing when it has no tab and no live instance (on the phone a closed tab keeps its game, which plays on), and
 * the game needs one: it has no controller, or its controller says so (`needsPanel`). Loops asks the same
 * (`loopState._tellPanelMissing`). A panel the player closed, or one that was refused, is not opened by the Bot.
 */
import { getPanelOpener } from '../../app/core/panelOpener.js';

export class PanelFirst {
    constructor(opener = getPanelOpener) {
        this._opener = opener;
        this._closed = new Set();   // closed by the player, or refused
        this._behind = new Set();   // opened by the Bot and not shown since
        this._walk = null;          // the walk that waits for its panel: {type, goOn}
    }

    /**
     * Does the walk about to be sent wait for a panel? `goOn` sends it again, once, when the panel is there; not after `forget`.
     * @param {string|null} type the panel of the region's game
     * @param {object|null} controller the one that would take the walk
     */
    holds(type, controller, goOn) {
        this._walk = null;
        const opener = type ? this._opener() : null;
        if (!opener || opener.hasPanel(type) || opener.hasPanelInstance(type)) {
            this._closed.delete(type);
            return false;
        }
        if (controller && !controller.needsPanel?.()) return false;
        if (this._closed.has(type)) {
            if (controller) return false;   // it keeps the walk itself, and sends it when its page is up
            this._walk = { type, goOn };
            return true;
        }
        const walk = this._walk = { type, goOn };
        opener.ensurePanel(type, { focus: false }).then((container) => {
            this._markBehind(type, container);
            this._goOn(walk);
        }, () => {
            this._closed.add(type);
            if (controller) this._goOn(walk);   // else it waits until the panel is there, as for a closed one
        });
        return true;
    }

    /** The walk is over, or another took its place. → whether one was waiting */
    forget() {
        const waited = this._walk !== null;
        this._walk = null;
        return waited;
    }

    /** `ui:panelManuallyClosed`, by panel type. */
    onClosed(type) {
        if (type) this._closed.add(type);
        this._behind.delete(type);
    }

    /** Did the Bot open this panel, and has nobody shown it since? Then its game does not come to the front by itself. */
    isBehind(type) { return this._behind.has(type); }

    /** The opening is over when this runs, so a "show" from now on is a later one. `container`: Golden Layout's, or the phone's element. */
    _markBehind(type, container) {
        this._behind.add(type);
        const shown = () => this._behind.delete(type);
        if (typeof container?.on === 'function') container.on('show', shown);
        else container?.addEventListener?.('show', shown);
    }

    /** `ui:panelReady`: a panel opened by hand. One the Bot is opening goes on by its own promise. */
    onReady(type) {
        if (!this._closed.delete(type)) return;
        if (this._walk?.type === type) this._goOn(this._walk);
    }

    _goOn(walk) {
        if (this._walk !== walk) return;
        this._walk = null;
        walk.goOn();
    }
}

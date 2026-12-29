/**
 * lorePanel/loreTracker — **WHAT THE PLAYER HAS MET IN THIS WORLD.** It listens while the panel is closed, and remembers
 * per world, in the browser, outside the save and the loop: a new loop or a new game changes nothing here.
 *
 * Met (⚖ the maintainer 2026-12-29): a thing or a gate, by entering a region it is in; an item, by receiving it; a piece of
 * information, by reading it (`content:thingExamined`). Each is something the app announces already.
 *
 * ⛔ THE FILE COMES BEFORE THE WORLD. A load announces its document first and is confirmed later (`rulesLoaded`); until
 * then the player's region and items are the OLD world's, and two worlds can have regions of the same name. So a document
 * waits (`pending`) and counts from its own confirmation on, which is told by its source and player. The confirmation is
 * looked at after everybody has heard it: `gameState` puts the player in the new start region while it is announced.
 *
 * The storage is read again each time, so a Clear in the Storage panel holds.
 */
import { hashRulesData } from '../shared/rulesHash.js';
import { worldLore } from './worldLore.js';

const STORAGE_KEY = 'lorePanel:unlocked:v1';

function readAll(storage) {
    try {
        const all = JSON.parse(storage.getItem(STORAGE_KEY));
        return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch {
        return {};
    }
}

function writeAll(storage, all) {
    try {
        storage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch (err) {
        console.warn('[lorePanel] the browser did not store the unlocked lore:', err);
    }
}

const sameLoad = (a, b) => a.source === b.source && a.playerId === b.playerId;

/** @param {{ currentRegion: () => string|null, storage?: Storage }} deps */
export function createLoreTracker({ currentRegion, storage = globalThis.localStorage }) {
    const listeners = new Set();
    let pending = null;        // a document announced, its load not yet confirmed
    let early = null;          // a confirmation that came before any document (the first load of the page may)
    let world = null;          // { key, lore } of the confirmed world; `lore` null: it has nothing
    let held = new Set();      // the items the player holds, to see one arrive

    const changed = () => { for (const fn of listeners) fn(); };
    const unlocked = () => {
        const list = world?.lore ? readAll(storage)[world.key] : null;
        return new Set(Array.isArray(list) ? list : []);
    };

    function meet(ids) {
        const known = unlocked();
        const fresh = ids.filter((id) => world.lore.ids.has(id) && !known.has(id));
        if (!fresh.length) return;
        writeAll(storage, { ...readAll(storage), [world.key]: [...known, ...new Set(fresh)] });
        changed();
    }
    function enter(region) {
        const here = world?.lore?.inRegion.get(region);
        if (here) meet(here);
    }
    function holds(inventory) {
        if (!world?.lore?.items.size) return;
        const now = new Set([...world.lore.items.keys()].filter((name) => inventory?.[name] > 0));
        const arrived = [...now].filter((name) => !held.has(name));
        held = now;
        if (arrived.length) meet(arrived.map((name) => world.lore.items.get(name)));
    }

    function begin(doc, snapshot) {
        pending = null;
        held = new Set();
        const lore = worldLore(doc.rules, doc.playerId);
        world = { key: lore && `${hashRulesData(doc.rules)}|${doc.playerId}`, lore };
        enter(currentRegion());
        holds(snapshot?.inventory);
        changed();
    }

    return {
        /** `stateManager:rawJsonDataLoaded` */
        documentAnnounced(data) {
            const doc = { rules: data?.rawJsonData, source: data?.source, playerId: String(data?.selectedPlayerInfo?.playerId) };
            world = null;
            pending = doc;
            if (early && sameLoad(early, doc)) begin(doc, early.snapshot);
            early = null;
            changed();
        },
        /** `stateManager:rulesLoaded` */
        loadConfirmed(data) {
            const load = { source: data?.source, playerId: String(data?.playerId), snapshot: data?.snapshot };
            if (!pending) {
                if (!world) early = load;
                return;
            }
            const doc = pending;
            if (sameLoad(doc, load)) queueMicrotask(() => { if (pending === doc) begin(doc, load.snapshot); });
        },
        /** `gameState:regionChanged`; a `resync` tells a remote page where the player is: nobody moved. */
        regionChanged(data) { if (!data?.resync) enter(data?.newRegion); },
        /** `stateManager:snapshotUpdated` */
        snapshotUpdated(data) { holds(data?.snapshot?.inventory); },
        /** `content:thingExamined` */
        thingExamined(data) { if (world?.lore && data?.info) meet([data.info]); },

        /** Is a world loaded and confirmed? */
        hasWorld: () => world !== null,
        /** The ids of everything in this world that can be met (empty: none). */
        things: () => world?.lore?.ids ?? new Set(),
        unlocked,
        /** Forget what was met in this world. What the player holds, or stands beside, is not met again by staying. */
        forget() {
            if (!world?.lore) return;
            const { [world.key]: _, ...rest } = readAll(storage);
            writeAll(storage, rest);
            changed();
        },
        /** @returns {() => void} stop listening */
        onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
}

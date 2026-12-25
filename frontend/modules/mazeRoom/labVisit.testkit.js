/**
 * Test helper (not a test): one visit to the maze lab from the Maze Room panel. The real door and the lab's own close; the
 * page is a stand-in on the page transport.
 */
import { createEditSession } from '../procgenCore/editCore.js';
import { LAB_EVENTS } from '../procgenCore/labProtocol.js';
import { makeSetRecordEnvelope } from '../procgenCore/labRoomEnvelope.js';
import { createPageLabBus } from '../procgenLab/labRoomEditor.js';
import { createOpeningKeeper } from '../procgenCore/labOpening.js';
import { openLoadedRoomInLab } from './mazeLoadedRoomDoor.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const IFRAME = 'lab-visit';

/**
 * Open the panel's room, make the edits `ops`, and give back what presses CLOSE. An edit the lab refuses throws.
 * @param {object} panel
 * @param {object[]} ops
 * @param {Function} [onDone]  the panel's own, as `pressEditInLab` is given it
 */
export function openInLab(panel, ops, onDone = () => {}) {
    const bus = createPageLabBus(), keeper = createOpeningKeeper(), results = [];
    let record = null;
    const transport = { substrate: 'maze', iframeId: IFRAME, load(r, { opening }) { record = r; keeper.begin(opening); return true; }, navigate() {} };
    const res = openLoadedRoomInLab(panel, { bus, transport, onDone: (r) => { results.push(r); onDone(r); } });
    if (!res.ok) throw new Error(`the lab did not open: ${res.why}`);
    const say = (room, rec) => bus.publish(LAB_EVENTS.levelChanged,
        { substrate: 'maze', iframeId: IFRAME, payload: makeSetRecordEnvelope({ substrate: 'maze', room, record: rec, opening: keeper.report() }) });
    const set = createSetSession(createMazeSetAdapter(), { library: record, overlay: {} });
    say(null, set.record());
    keeper.roomOpened(0);
    say(0, set.record());
    const session = createEditSession(mazeSetRoomEditAdapter, deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
    for (const op of ops) {
        const r = session.apply(op);
        if (!r.ok) { res.close(); throw new Error(`the lab refused ${JSON.stringify(op)}: ${r.description ?? r.reason}`); }
    }
    return function close() {
        closeRoomSession(set, session, 0);
        keeper.roomEnded({ closed: true, placed: [] });
        say(null, set.record());
        if (results.length !== 1) throw new Error(`CLOSE was answered ${results.length} times`);
        return results[0];
    };
}
export const visitLab = (panel, ops, onDone) => openInLab(panel, ops, onDone)();

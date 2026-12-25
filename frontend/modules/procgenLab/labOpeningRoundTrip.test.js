/**
 * leave-lab-without-close (⚖ the maintainer 2026-12-20) — **ONLY CLOSE SAVES, AND ONLY FOR THE ROOM THAT WAS OPENED.**
 *
 * The REAL door (`labRoomEditor`) against the REAL page bridge (`labBridge`) and the REAL opening keeper, over one bus.
 * What is modelled is the page between them: a document, at most one open room, and the calls `mazeLabView` /
 * `watchViewer` make (`roomOpened` when a room session opens, `roomEnded` when it ends). Both pages' own calls are
 * measured in a browser, not here.
 */
import { describe, it, expect, vi } from 'vitest';
import {
    clearLabPanelInstances, createPageLabBus, createPageLabTransport, openLabRoomEditor, registerLabPanelInstance,
    unregisterLabPanelInstance,
} from './labRoomEditor.js';
import { createLabBridge } from '../procgenCore/labBridge.js';
import { createOpeningKeeper, isOpeningReport, newOpeningId } from '../procgenCore/labOpening.js';
import { LAB_EVENTS } from '../procgenCore/labProtocol.js';
import { leftWithoutCloseText, loadRefusedText, notOpenedText } from './labOpeningTexts.js';

const IFRAME = 'frame-1';
const doc = (name) => ({ name, rooms: ['r0', 'r1', 'r2'] });
const settle = () => new Promise((done) => { setTimeout(done, 0); });

/** The page between the bridge and the person. `gate` holds a load back until it is called. */
async function startPage(bus, substrate, { refuse = null, sendWhy = null, gate = null, navigateGate = null, opensRooms = true, own = null } = {}) {
    const opening = createOpeningKeeper();
    const page = { got: [], held: null, room: null, edits: 0, setArm: true, onScreen: true };
    const end = (how) => { if (page.room !== null) opening.roomEnded(how); page.room = null; page.edits = 0; };
    const open = (room) => { end(); page.room = room; opening.roomOpened(room); };
    const client = {
        connect: async () => true,
        subscribeEventBus: (event, fn) => bus.subscribe(event, (d) => { if (!page.gone) fn(d); }),
        publishEventBus: (event, data) => { if (!page.gone) bus.publish(event, data); },
        notifyAppReady: () => bus.publish('iframe:appReady', { iframeId: IFRAME }),
    };
    const bridge = await createLabBridge({
        substrate, client, iframeId: IFRAME,
        page: {
            opening,
            roomEdits: () => page.edits,
            // the maze page's two members; the Seedling page declares neither
            ...(own ? { ownRoomEdits: () => page.edits, keepOwnWork: () => own.keep(page) } : {}),
            summary: () => ({ url: 'u', source: 's', seed: null, step: null, identity: 'i', certified: null, edits: 0, directives: [] }),
            payload: () => {
                if (!page.onScreen) return null;
                if (!page.held || !page.setArm) return { level: { ladder: true } };
                return { kind: 'set-record', substrate, room: page.room, record: page.held, opening: opening.report() };
            },
            load: async (payload, ...beside) => {
                page.got.push(beside);
                if (gate) await gate();
                if (own && page.edits > 0) return { refused: 'room-open' };
                if (refuse === 'throws') throw new Error('unreadable');
                if (refuse) return { refused: refuse, ...(sendWhy ? { sendWhy } : {}) };
                end();
                page.held = structuredClone(payload);
                return undefined;
            },
            navigate: async (search) => {
                if (navigateGate) await navigateGate();
                const room = Number(new URLSearchParams(search).get('room'));
                if (opensRooms && room < page.held.rooms.length) open(room);
                bridge.announce();
            },
        },
    });
    return {
        page, opening, bridge, open, end,
        edit() { page.held.draft = 'typed'; page.edits += 1; },
        close() { page.held.saved = `room ${page.room}`; end({ closed: true }); bridge.announce(); },
        say() { bridge.announce(); },
    };
}

async function rig(substrate = 'maze', options = {}) {
    clearLabPanelInstances();
    const bus = createPageLabBus();
    const sent = [];
    bus.subscribe(LAB_EVENTS.load, (d) => sent.push(d));
    const log = [];
    for (const e of [LAB_EVENTS.stateChanged, LAB_EVENTS.levelChanged]) {
        bus.subscribe(e, (d) => log.push([e, (d.opening ?? d.payload?.opening)?.state ?? null]));
    }
    const address = { substrate, iframeId: IFRAME };
    const panel = {
        ...address,
        raised: 0,
        raise() { this.raised += 1; },
        load: (payload, beside = {}) => { bus.publish(LAB_EVENTS.load, { ...address, payload, ...beside }); return true; },
        navigate: (search) => bus.publish(LAB_EVENTS.navigate, { ...address, search }),
        release: (opening) => bus.publish(LAB_EVENTS.release, { ...address, opening }),
    };
    registerLabPanelInstance(panel);
    const lab = await startPage(bus, substrate, options);
    const press = (name, room = 0, extra = {}) => {
        const calls = [];
        const handle = openLabRoomEditor({
            page: substrate, arm: 'set', room, record: doc(name), bus,
            onSave: (record) => { calls.push(['save', record]); extra.then?.(); },
            onLeft: () => { calls.push(['left']); extra.then?.(); },
            onRefused: (why, page) => { calls.push(['refused', why, page]); extra.then?.(); },
        });
        return { handle, calls };
    };
    const opened = async (name, room) => { const h = press(name, room); await settle(); expect(h.handle.isOpen()).toBe(true); return h; };
    return { bus, sent, log, panel, lab, press, opened };
}

describe.each(['maze', 'seedling'])('the %s lab: what ends a room another panel opened', (substrate) => {
    it('CLOSE saves, with and without edits, once, and the next Edit ▸ opens', async () => {
        const r = await rig(substrate);
        for (const edits of [0, 2]) {
            const a = await r.opened('A', 1);
            for (let i = 0; i < edits; i += 1) r.lab.edit();
            r.lab.close();
            expect(a.calls).toHaveLength(1);
            expect(a.calls[0][0]).toBe('save');
            expect(a.calls[0][1].saved).toBe('room 1');
            r.lab.say();
            a.handle.close();
            expect(a.calls).toHaveLength(1);
        }
    });

    /** lab-close-once. ⛔ MUTANTS: `opening` left out of what the page gets; or sent with every load, as `null`. */
    it('the page is told of the opening beside the document, and a document nobody waits for comes alone, as before', async () => {
        const r = await rig(substrate);
        const a = await r.opened('A', 1);
        expect(r.lab.page.got).toEqual([[{ opening: r.sent[0].opening }]]);
        expect(r.sent[0].opening.id).toBeTruthy();
        r.lab.close();
        a.handle.close();
        r.panel.load(doc('B'));
        await settle();
        r.panel.load(doc('C'), { send: 3, library: { lineageId: 'l', parent: 'p' } });
        await settle();
        expect(r.lab.page.got.slice(1)).toEqual([[], [{ library: { lineageId: 'l', parent: 'p' }, send: 3 }]]);
    });

    const WAYS = {
        'the source is switched away': (r) => { r.lab.end(); r.lab.page.setArm = false; r.lab.say(); },
        'the source is switched to an arm with nothing to show': (r) => { r.lab.end(); r.lab.page.onScreen = false; r.lab.say(); },
        'another room is opened in the lab': (r) => { r.lab.open(2); r.lab.say(); },
        'the open room is moved and opened again at its new place': (r) => { r.lab.end(); r.lab.open(1); r.lab.say(); },
        'the same room is opened afresh': (r) => { r.lab.open(0); r.lab.say(); },
        'the room is discarded': (r) => { r.lab.end(); r.lab.say(); },
        'the lab is reloaded': async (r) => { r.lab.page.gone = true; r.lab = await startPage(r.bus, substrate); },
        'the lab panel is closed': (r) => { unregisterLabPanelInstance(r.panel); registerLabPanelInstance(r.panel); r.lab.end(); r.lab.say(); },
    };
    it.each(Object.entries(WAYS))('%s: nothing is saved, the panel is told once, and Edit ▸ works again', async (_way, leave) => {
        const r = await rig(substrate);
        const a = await r.opened('A');
        r.lab.edit();
        await leave(r);
        await settle();
        expect(a.calls).toEqual([['left']]);
        expect(a.handle.isOpen()).toBe(false);
        const { lab } = r;
        lab.page.setArm = true;
        lab.page.onScreen = true;
        // the room opened again in the page is the page's own: its CLOSE goes to nobody
        if (lab.page.held) { lab.open(0); lab.edit(); lab.close(); lab.say(); }
        expect(a.calls).toEqual([['left']]);
        const b = await r.opened('A');
        lab.close();
        expect(b.calls.map((c) => c[0])).toEqual(['save']);
        expect(a.calls).toEqual([['left']]);
    });

    it('the lab panel is closed: told at once, with no word from the page that went with it', async () => {
        const r = await rig(substrate);
        const a = await r.opened('A');
        r.lab.page.gone = true;
        unregisterLabPanelInstance(r.panel);
        expect(a.calls).toEqual([['left']]);
        expect(a.handle.isOpen()).toBe(false);
    });

    it('a ladder payload while the room is open is a way out', async () => {
        const r = await rig(substrate);
        const a = await r.opened('A');
        r.bus.publish(LAB_EVENTS.levelChanged, { substrate, iframeId: IFRAME, payload: { level: {} } });
        expect(a.calls).toEqual([['left']]);
    });

    describe('one room at a time', () => {
        it.each([0, 1])('%i edits: a second Edit ▸ is refused, the first room stays and CLOSE saves it', async (edits) => {
            const r = await rig(substrate);
            const a = await r.opened('A');
            if (edits) r.lab.edit();
            const before = r.sent.length;
            const b = r.press('B', 1);
            expect(b.handle).toMatchObject({ ok: false, refused: 'room-open', page: substrate });
            expect(r.sent).toHaveLength(before); // nothing is left queued or sent
            expect(a.handle.isOpen()).toBe(true);
            r.lab.close();
            expect(a.calls.map((c) => c[0])).toEqual(['save']);
            expect(a.calls[0][1].name).toBe('A');
            expect(b.calls).toEqual([]);
            const again = await r.opened('B', 1);
            r.lab.close();
            expect(again.calls[0][1].name).toBe('B');
        });

        it('the PAGE refuses too, when the second host did not know: its own opening is untouched', async () => {
            const r = await rig(substrate);
            const a = await r.opened('A');
            r.lab.edit();
            const said = [];
            r.bus.subscribe(LAB_EVENTS.stateChanged, (d) => said.push(d.opening));
            r.panel.load(doc('B'), { opening: { id: 'other-host', room: 1 } });
            await settle();
            expect(said).toContainEqual({ id: 'other-host', state: 'refused', reason: 'room-open' });
            expect(said.at(-1).state).toBe('open');
            expect(r.lab.page).toMatchObject({ room: 0, edits: 1 });
            expect(a.calls).toEqual([]);
            r.lab.close();
            expect(a.calls[0][1].name).toBe('A');
        });

        it('a document nobody waits on (the lab panel\'s SEND) is not taken while a panel waits, and is once nobody does', async () => {
            const r = await rig(substrate);
            const a = await r.opened('A');
            r.lab.edit();
            r.panel.load(doc('SENT'));
            await settle();
            expect(r.lab.page).toMatchObject({ room: 0, edits: 1 });
            expect(a.calls).toEqual([]);
            r.lab.close();
            expect(a.calls[0][1].name).toBe('A');
            r.panel.load(doc('SENT'));
            await settle();
            expect(r.lab.page.held.name).toBe('SENT');
        });

        it.each([
            ['it was left', (r) => { r.lab.end(); r.lab.say(); }],
            ['the lab was reloaded', async (r) => { r.lab.page.gone = true; r.lab = await startPage(r.bus, substrate); }],
            ['the panel that opened it was closed', (r, a) => { a.handle.close(); }],
            ['it did not open', (r) => { r.lab.end(); }, { opensRooms: false }],
        ])('…and SEND loads again once %s', async (_how, how, options = {}) => {
            const r = await rig(substrate, options);
            const a = r.press('A');
            await settle();
            await how(r, a);
            r.panel.load(doc('SENT'));
            await settle();
            expect(r.lab.page.held.name).toBe('SENT');
        });

        it('a navigate still running when a document arrives does not end that document\'s opening', async () => {
            const running = [];
            const r = await rig(substrate, { navigateGate: () => new Promise((done) => { running.push(done); }) });
            r.lab.page.held = doc('OLD');
            r.panel.navigate('?room=0');
            await settle();
            const a = r.press('A', 1);
            await settle();
            running[0](); // the old one is over
            await settle();
            expect(a.calls).toEqual([]);
            running[1](); // the door's own navigate
            await settle();
            expect(a.calls).toEqual([]);
            expect(a.handle.isOpen()).toBe(true);
        });

        it('two presses before either document arrived: the first wins, the second is refused', async () => {
            const r = await rig(substrate);
            const a = r.press('A');
            const b = r.press('B', 1);
            await settle();
            expect(a.handle.isOpen()).toBe(true);
            expect(a.calls).toEqual([]);
            expect(b.calls).toEqual([['refused', 'room-open', substrate]]);
            r.lab.close();
            expect(a.calls[0][1].name).toBe('A');
            expect(b.calls).toHaveLength(1);
        });

        it('between held and open the page refuses as well', async () => {
            const r = await rig(substrate);
            r.panel.load(doc('A'), { opening: { id: 'held-host', room: 0 } }); // held, and nobody navigates
            await settle();
            expect(r.lab.opening.report().state).toBe('held');
            const b = r.press('B', 1);
            await settle();
            expect(b.calls).toEqual([['refused', 'room-open', substrate]]);
        });

        it('after release: a room with edits still refuses, its CLOSE ends that; a room without edits is replaced', async () => {
            const r = await rig(substrate);
            const a = await r.opened('A');
            r.lab.edit();
            a.handle.close();
            const b = r.press('B', 1);
            await settle();
            expect(b.calls).toEqual([['refused', 'room-open', substrate]]);
            r.lab.close();
            expect(a.calls).toEqual([]);
            const c = await r.opened('C', 1);
            c.handle.close();
            const d = await r.opened('D');
            expect(c.calls).toEqual([]);
            expect(d.calls).toEqual([]);
        });
    });

    it('the host gives up: nothing is called, the page stops waiting, and a later CLOSE reaches nobody', async () => {
        const r = await rig(substrate);
        const a = await r.opened('A');
        expect(r.lab.opening.waits()).toBe(true);
        a.handle.close();
        expect(r.lab.opening.waits()).toBe(false);
        expect(r.lab.page.room).toBe(0);
        r.lab.close();
        expect(a.calls).toEqual([]);
    });

    it.each(['unsaved-work', 'document'])('the page does not take the document (%s): said with the reason, once', async (why) => {
        const r = await rig(substrate, { refuse: why });
        const a = r.press('A');
        await settle();
        expect(a.calls).toEqual([['refused', why, substrate]]);
        expect(r.lab.opening.report()).toBe(null);
    });

    it('the document is held but its room does not open: refused with `room`, and the next Edit ▸ works', async () => {
        const r = await rig(substrate);
        const a = r.press('A', 99);
        await settle();
        expect(a.calls).toEqual([['refused', 'room', substrate]]);
        await r.opened('B', 1);
    });
});

describe('the order of the messages', () => {
    it('`closed` comes in stateChanged BEFORE the envelope: the host waits for the record', async () => {
        const r = await rig();
        const a = await r.opened('A');
        r.log.length = 0;
        r.lab.close();
        expect(r.log).toEqual([[LAB_EVENTS.stateChanged, 'closed'], [LAB_EVENTS.levelChanged, 'closed']]);
        expect(a.calls.map((c) => c[0])).toEqual(['save']);
    });

    it('…and in the other order it saves once as well', async () => {
        const r = await rig();
        const a = await r.opened('A');
        const opening = { id: r.lab.opening.report().id, state: 'closed' };
        const address = { substrate: 'maze', iframeId: IFRAME };
        r.bus.publish(LAB_EVENTS.levelChanged, { ...address, payload: { kind: 'set-record', substrate: 'maze', room: null, record: { x: 1 }, opening } });
        r.bus.publish(LAB_EVENTS.stateChanged, { ...address, opening });
        expect(a.calls).toEqual([['save', { x: 1 }]]);
    });

    it('CLOSE and a new load in the same tick: the first host still gets its record', async () => {
        const r = await rig();
        const a = await r.opened('A');
        r.lab.close();
        const b = r.press('B', 1);
        await settle();
        expect(a.calls.map((c) => [c[0], c[1].name])).toEqual([['save', 'A']]);
        expect(b.handle.isOpen()).toBe(true);
    });

    /** A bus nobody answers on: the row says every word of the page itself. */
    const bare = (sentNow = true) => {
        const bus = createPageLabBus();
        const address = { substrate: 'maze', iframeId: IFRAME };
        const ids = [];
        const panel = { ...address, navigate() {}, release() {}, load: (_, { opening }) => { ids.push(opening.id); return sentNow; } };
        const press = () => {
            const calls = [];
            const handle = openLabRoomEditor({
                page: 'maze', arm: 'set', room: 0, record: doc('x'), bus, transport: panel,
                onSave: () => calls.push('save'), onLeft: () => calls.push('left'), onRefused: (w) => calls.push(w),
            });
            return { calls, handle };
        };
        const state = (opening) => bus.publish(LAB_EVENTS.stateChanged, { ...address, opening });
        const level = (opening, record = { r: 1 }) => bus.publish(LAB_EVENTS.levelChanged,
            { ...address, payload: { kind: 'set-record', substrate: 'maze', room: null, record, opening } });
        const ready = () => bus.publish(LAB_EVENTS.ready, { ...address, url: 'u' });
        return { bus, ids, press, state, level, ready };
    };

    it('a waiting host: an older opening and a fresh page\'s null say nothing about it; its own `left` ends it', () => {
        const b = bare();
        const a = b.press();
        const c = b.press();
        b.state(null);
        b.level({ id: b.ids[0], state: 'left' });
        expect(c.calls).toEqual([]);
        expect(a.calls).toEqual(['left']);
        b.state({ id: b.ids[1], state: 'left' });
        expect(c.calls).toEqual(['left']);
    });

    it.each(['held', 'open', 'closed', 'left'])('a later opening seen as `%s` has replaced ours', (state) => {
        const b = bare();
        const a = b.press();
        const c = b.press();
        b.state({ id: b.ids[1], state });
        expect(a.calls).toEqual(['left']);
        // ⛔ and the later one's record is never ours
        b.level({ id: b.ids[1], state: 'closed' });
        expect(a.calls).toEqual(['left']);
        expect(c.calls).toEqual([state === 'left' ? 'left' : 'save']);
    });

    it('a later opening that was REFUSED leaves ours alone, waiting or open', () => {
        const b = bare();
        const a = b.press();
        const c = b.press();
        const refused = { id: b.ids[1], state: 'refused', reason: 'room-open' };
        b.state(refused);
        expect(a.calls).toEqual([]);
        b.state({ id: b.ids[0], state: 'open' });
        b.state(refused);
        b.level({ id: b.ids[0], state: 'closed' });
        expect(a.calls).toEqual(['save']);
        expect(c.calls).toEqual(['room-open']);
    });

    it('null after our id was seen ends it; a new page in the frame ends it even before', () => {
        const b = bare();
        const a = b.press();
        b.state({ id: b.ids[0], state: 'held' });
        b.state(null);
        expect(a.calls).toEqual(['left']);
        const c = b.press();
        b.ready();
        expect(c.calls).toEqual(['left']);
    });

    it('a load QUEUED for a page that is starting: that page\'s first `ready` is not a reload, the second is', () => {
        const b = bare(false);
        const a = b.press();
        b.ready();
        b.state(null);
        expect(a.calls).toEqual([]);
        b.ready();
        expect(a.calls).toEqual(['left']);
    });

    it('onLeft may open another room from inside the call, and nothing is called twice or left listening', () => {
        const b = bare();
        const inner = [];
        const bus = b.bus;
        const panel = { substrate: 'maze', iframeId: IFRAME, navigate() {}, release() {}, load: () => true };
        const outer = [];
        openLabRoomEditor({
            page: 'maze', arm: 'set', room: 0, record: doc('x'), bus, transport: panel, onSave() {},
            onLeft: () => {
                outer.push('left');
                openLabRoomEditor({ page: 'maze', arm: 'set', room: 1, record: doc('y'), bus, transport: panel, onSave() {}, onLeft: () => inner.push('left') });
            },
        });
        b.ready();
        expect(outer).toEqual(['left']);
        expect(inner.length).toBeLessThanOrEqual(1);
        for (const e of [LAB_EVENTS.stateChanged, LAB_EVENTS.levelChanged, LAB_EVENTS.ready]) {
            expect(bus.count(e)).toBe(1 - inner.length);
        }
    });
});

describe('release', () => {
    it('an id that is not the page\'s current one does nothing', async () => {
        const r = await rig();
        const a = await r.opened('A');
        r.panel.release('somebody-else');
        expect(r.lab.opening.report().state).toBe('open');
        r.lab.close();
        expect(a.calls.map((c) => c[0])).toEqual(['save']);
    });

    it('close() after a save tells the page nothing, and `closed` stays', async () => {
        const r = await rig();
        const released = vi.fn();
        r.bus.subscribe(LAB_EVENTS.release, released);
        const a = await r.opened('A');
        r.lab.close();
        a.handle.close();
        expect(released).not.toHaveBeenCalled();
        expect(r.lab.opening.report().state).toBe('closed');
    });

    it('released while the document is still on its way: nobody waits for it when it arrives', async () => {
        let go;
        const r = await rig('maze', { gate: () => new Promise((done) => { go = done; }) });
        const a = r.press('A');
        await settle();
        a.handle.close();
        go();
        await settle();
        expect(r.lab.opening.waits()).toBe(false);
        expect(r.lab.page.held.name).toBe('A');
    });

    it('goes through the page transport, and takes the opening off a load still queued there', () => {
        const posted = [];
        const win = { location: { origin: 'http://x' }, handlers: [], addEventListener(_, h) { this.handlers.push(h); } };
        const iframe = { dataset: {}, contentWindow: { postMessage: (m) => posted.push(m) } };
        const transport = createPageLabTransport({
            page: 'seedling', src: 'watch.html', mount: { appendChild() {} }, win, doc: { createElement: () => iframe },
        });
        expect(transport.load({ d: 1 }, { opening: { id: 'o', room: 0 } })).toBe(false);
        expect(transport.release('o')).toBe(false);
        for (const type of ['IFRAME_READY', 'IFRAME_APP_READY']) {
            win.handlers[0]({ data: { type, iframeId: transport.iframeId, clientId: transport.iframeId, data: {} } });
        }
        const events = () => posted.map((m) => m.data).filter((d) => d?.eventName);
        expect(events()).toHaveLength(1);
        expect(events()[0].eventData).not.toHaveProperty('opening');
        expect(transport.release('p')).toBe(true);
        expect(events()[1]).toMatchObject({ eventName: LAB_EVENTS.release, eventData: { opening: 'p', iframeId: transport.iframeId } });
    });
});

describe('the id and the texts', () => {
    it('ids are distinct, need no crypto, and never reach the document', async () => {
        vi.stubGlobal('crypto', undefined);
        const ids = Array.from({ length: 500 }, newOpeningId);
        vi.unstubAllGlobals();
        expect(new Set(ids).size).toBe(500);
        const r = await rig();
        const a = await r.opened('A');
        expect(r.sent[0].payload).toEqual(doc('A'));
        r.lab.close();
        expect(JSON.stringify(a.calls[0][1])).not.toContain(r.sent[0].opening.id);
        expect(a.calls[0][1]).toEqual({ ...doc('A'), saved: 'room 0' });
    });

    it('a load nobody waits on behaves as before, and the page reports null', async () => {
        const r = await rig();
        r.panel.load(doc('SENT'));
        await settle();
        expect(r.lab.page.held.name).toBe('SENT');
        expect(r.lab.opening.report()).toBe(null);
        expect(isOpeningReport(null)).toBe(false);
    });

    it('⚖ the approved sentences, word for word', () => {
        expect(leftWithoutCloseText('region_3_3')).toBe('"region_3_3" was left without CLOSE, so nothing was saved. Press Edit ▸ to open it again.');
        expect(leftWithoutCloseText('room 10', { reopen: false })).toBe('"room 10" was left without CLOSE, so nothing was saved.');
        expect(notOpenedText('region_5_1', 'seedling', 'room-open')).toBe('"region_5_1" was not opened, because another room is still open in the Seedling lab. CLOSE that one first.');
        expect(notOpenedText('region_5_1', 'maze', 'room-open')).toBe('"region_5_1" was not opened, because another room is still open in the maze lab. CLOSE that one first.');
        expect(notOpenedText('region_5_1', 'seedling', 'unsaved-work')).toBe('"region_5_1" was not opened: the Seedling lab still holds unsaved work. The lab\'s status line says more.');
        for (const why of ['document', 'room']) {
            expect(notOpenedText('region_5_1', 'maze', why)).toBe('"region_5_1" was not opened: the maze lab could not open it. The lab\'s status line says more.');
            expect(notOpenedText('region_5_1', 'seedling', why)).toBe('"region_5_1" was not opened: the Seedling lab could not open it. The lab\'s status line says more.');
        }
        expect(loadRefusedText('region_3_3')).toBe('Nothing was loaded: "region_3_3" is still open for another panel. CLOSE the room first; its edits go back there.');
    });
});

/** ⚖ the maintainer 2026-12-20: a person's own work in the maze lab, and another panel's Edit ▸. */
describe('the maze lab with a person\'s own work in it', () => {
    /** A page with the person's own document, and its room 2 open with `edits`. */
    async function ownWork({ edits = 0, keep = async () => undefined, substrate = 'maze', declares = true } = {}) {
        const kept = [];
        const own = { keep: (page) => { kept.push(page.held.name); return keep(page); } };
        const r = await rig(substrate, declares ? { own } : {});
        r.lab.page.held = doc('MINE');
        r.lab.open(2);
        for (let i = 0; i < edits; i += 1) r.lab.edit();
        return { ...r, kept };
    }

    it('an own room open with edits: refused with the reason for an open room, and nothing is saved or replaced', async () => {
        const r = await ownWork({ edits: 1 });
        const b = r.press('B');
        await settle();
        expect(b.calls).toEqual([['refused', 'room-open', 'maze']]);
        expect(r.lab.page).toMatchObject({ room: 2, edits: 1 });
        expect(r.lab.page.held.name).toBe('MINE');
        expect(r.kept).toEqual([]);
        r.lab.close(); // its CLOSE is the person's own: nobody hears of it, and the next Edit ▸ opens
        expect(b.calls).toHaveLength(1);
        const again = await r.opened('B');
        r.lab.close();
        expect(again.calls[0][1].name).toBe('B');
    });

    it('an own room open without edits refuses nothing; the set is asked about before it is replaced', async () => {
        const r = await ownWork();
        await r.opened('B');
        expect(r.kept).toEqual(['MINE']);
        expect(r.lab.page.held.name).toBe('B');
    });

    it('a page that declares neither member is as before (the Seedling lab has its own refusal)', async () => {
        const r = await ownWork({ edits: 1, substrate: 'seedling', declares: false });
        await r.opened('B');
        expect(r.lab.page.held.name).toBe('B');
        expect(r.kept).toEqual([]);
    });

    it('SEND over an own room with edits: the page says which press it refused, and holds on to its own', async () => {
        const r = await ownWork({ edits: 1 });
        const refused = [];
        r.bus.subscribe(LAB_EVENTS.stateChanged, (d) => refused.push(d.sendRefused));
        r.panel.load(doc('SENT'), { send: 7 });
        await settle();
        expect(refused.filter((n) => n !== undefined)).toEqual([7]);
        expect(refused.at(-1)).toBeUndefined(); // said once, not repeated with every later state
        expect(r.lab.page).toMatchObject({ room: 2, edits: 1 });
        expect(r.lab.page.held.name).toBe('MINE');
        r.lab.close();
        r.panel.load(doc('SENT'), { send: 8 });
        await settle();
        expect(refused.filter((n) => n !== undefined)).toEqual([7]);
        expect(r.lab.page.held.name).toBe('SENT');
    });

    it.each([
        ['a broken document', { refuse: 'document' }, 'not-loaded'],
        ['a load that throws', { refuse: 'throws' }, 'not-loaded'],
        ['unsaved work', { refuse: 'unsaved-work' }, 'not-loaded'],
        ['a room with edits', { refuse: 'room-open' }, 'set-over-edits'],
        ['a room with edits, and the page says what was sent', { refuse: 'room-open', sendWhy: 'level-over-edits' }, 'level-over-edits'],
    ])('SEND that the page did not take, %s: said once, for that press, with its word, in both labs', async (_n, options, why) => {
        for (const substrate of ['maze', 'seedling']) {
            const r = await rig(substrate, options);
            const seen = [];
            r.bus.subscribe(LAB_EVENTS.stateChanged, (d) => { if (d.sendRefused !== undefined) seen.push([d.sendRefused, d.sendRefusedWhy]); });
            r.panel.load(doc('SENT'), { send: 4 });
            await settle();
            expect(seen).toEqual([[4, why]]);
        }
    });

    it('SEND into a page that takes it, and a load with no press: no word about a press', async () => {
        for (const [options, send] of [[{ substrate: 'seedling', declares: false }, 1], [{}, undefined]]) {
            const r = await ownWork({ edits: 1, ...options });
            const seen = [];
            r.bus.subscribe(LAB_EVENTS.stateChanged, (d) => seen.push(Object.hasOwn(d, 'sendRefused')));
            r.panel.load(doc('SENT'), send ? { send } : {});
            await settle();
            expect(seen.length).toBeGreaterThan(0);
            expect(seen).not.toContain(true);
            expect(r.lab.page.held.name).toBe(options.declares === false ? 'SENT' : 'MINE');
        }
        const r = await rig('maze', { refuse: 'document' });
        const seen = [];
        r.bus.subscribe(LAB_EVENTS.stateChanged, (d) => seen.push(Object.hasOwn(d, 'sendRefused')));
        r.panel.load(doc('SENT'));
        await settle();
        expect(seen).not.toContain(true);
    });

    it('another panel\'s open room is named before the person\'s own', async () => {
        const said = [];
        const order = [];
        const opening = createOpeningKeeper();
        opening.begin({ id: 'first', room: 0 });
        opening.roomOpened(0);
        const bus = createPageLabBus();
        await createLabBridge({
            substrate: 'maze', iframeId: IFRAME,
            client: { connect: async () => true, subscribeEventBus: bus.subscribe, publishEventBus: (_e, d) => said.push(d.opening), notifyAppReady() {} },
            page: {
                opening, roomEdits: () => 1, ownRoomEdits: () => { order.push('own'); return 1; }, roomOpenRefused: () => order.push('other panel'),
                summary: () => ({ url: 'u', source: 's', seed: null, step: null, identity: 'i', certified: null, edits: 0, directives: [] }),
                payload: () => null, load: () => { throw new Error('must not load'); }, navigate() {},
            },
        });
        const load = () => bus.publish(LAB_EVENTS.load, { substrate: 'maze', iframeId: IFRAME, payload: doc('B'), opening: { id: 'second', room: 0 } });
        load();
        await settle();
        expect(order).toEqual(['other panel']);
        opening.release('first');
        opening.roomEnded();
        load();
        await settle();
        // the person's own room: the page's words about ANOTHER PANEL's room are not said
        expect(order).toEqual(['other panel', 'own']);
        expect(said.filter((o) => o?.id === 'second')).toEqual(Array(2).fill({ id: 'second', state: 'refused', reason: 'room-open' }));
    });

    /** ⚖ the maintainer 2026-12-21 (a6417b4b). ⛔ MUTANT: the reason stays `room-open` — the panel says "CLOSE that one first". */
    it.each([
        ['another panel\'s room', true], ['the person\'s own room', false],
    ])('%s, removed from its set: the panel is sent to the lab\'s status line, and a SEND too', async (_what, waiting) => {
        const said = [];
        const asked = [];
        const opening = createOpeningKeeper();
        if (waiting) {
            opening.begin({ id: 'first', room: 0 });
            opening.roomOpened(0);
        }
        const bus = createPageLabBus();
        await createLabBridge({
            substrate: 'maze', iframeId: IFRAME,
            client: { connect: async () => true, subscribeEventBus: bus.subscribe, publishEventBus: (_e, d) => said.push(d), notifyAppReady() {} },
            page: {
                opening, roomEdits: () => 1, ownRoomEdits: () => 1, roomOpenRefused: () => asked.push('CLOSE'),
                roomGoneRefused: (payload, send) => { asked.push(send ?? 'edit'); return true; },
                summary: () => ({ url: 'u', source: 's', seed: null, step: null, identity: 'i', certified: null, edits: 0, directives: [] }),
                payload: () => null, load: () => { throw new Error('must not load'); }, navigate() {},
            },
        });
        bus.publish(LAB_EVENTS.load, { substrate: 'maze', iframeId: IFRAME, payload: doc('B'), opening: { id: 'second', room: 0 } });
        await settle();
        expect(said.filter((d) => d.opening?.id === 'second').map((d) => d.opening)).toEqual([{ id: 'second', state: 'refused', reason: 'unsaved-work' }]);
        expect(asked).toEqual(['edit']);
        if (!waiting) return; // ⛓ a SEND over the person's own room is the page's `load` to refuse
        bus.publish(LAB_EVENTS.load, { substrate: 'maze', iframeId: IFRAME, payload: doc('B'), send: 7 });
        await settle();
        expect(asked).toEqual(['edit', 7]);
        expect(said.find((d) => d.sendRefused === 7)).toMatchObject({ sendRefusedWhy: 'not-loaded' });
    });

    it('the replacement waits for the finished save', async () => {
        let finish;
        const r = await ownWork({ keep: () => new Promise((done) => { finish = done; }) });
        const b = r.press('B');
        await settle();
        expect(r.lab.page.held.name).toBe('MINE');
        expect(b.calls).toEqual([]);
        finish();
        await settle();
        expect(r.lab.page.held.name).toBe('B');
        expect(b.handle.isOpen()).toBe(true);
    });

    it('a save that failed: the set stays and the panel is told why', async () => {
        const r = await ownWork({ keep: async () => ({ refused: 'unsaved-work' }) });
        const b = r.press('B');
        await settle();
        expect(b.calls).toEqual([['refused', 'unsaved-work', 'maze']]);
        expect(r.lab.page.held.name).toBe('MINE');
        expect(notOpenedText('region_5_1', 'maze', 'unsaved-work'))
            .toBe('"region_5_1" was not opened: the maze lab still holds unsaved work. The lab\'s status line says more.');
    });

    it.each([
        ['the open room was edited', (page) => { page.edits = 1; }],
        ['a room was opened and edited', (page) => { page.room = 1; page.edits = 2; }],
    ])('while the save was on its way %s: refused, the set and the room stay', async (_what, during) => {
        const r = await ownWork({ keep: async (page) => { during(page); } });
        const b = r.press('B');
        await settle();
        expect(b.calls).toEqual([['refused', 'room-open', 'maze']]);
        expect(r.lab.page.held.name).toBe('MINE');
    });

    it('the panel went away while the save was on its way: no room is held for it, and the next Edit ▸ opens', async () => {
        let finish;
        const r = await ownWork({ keep: () => new Promise((done) => { finish = done; }) });
        const b = r.press('B');
        await settle();
        b.handle.close();
        finish();
        await settle();
        expect(r.lab.opening.waits()).toBe(false);
        const c = r.press('C');
        await settle();
        finish();
        await settle();
        expect(c.handle.isOpen()).toBe(true);
    });
});

/** ⚖ the maintainer 2026-12-21. ⛔ MUTANTS: `numbers` not handed on; `oneRoom` not asked; a gone room's panel told `left`; the host answers a gone room itself. */
describe('the rooms of the document move while a panel waits', () => {
    const waiting = async (extra = {}) => {
        const r = await rig('maze');
        const list = { numbers: [0, 1, 2] };
        const calls = [];
        r.lab.opening.follow(() => list.numbers);
        const handle = openLabRoomEditor({
            page: 'maze', arm: 'set', room: 1, record: doc('A'), bus: r.bus,
            onSave: (record, how) => calls.push(['save', record.rooms, how]),
            onLeft: (how) => calls.push(['left', how]),
            onRefused: (why) => calls.push(['refused', why]),
            ...extra,
        });
        await settle();
        expect(handle.isOpen()).toBe(true);
        return { ...r, list, calls, handle };
    };

    it('CLOSE hands on the document as it is and the numbers', async () => {
        const w = await waiting();
        w.list.numbers = [1, 0, 2];
        w.lab.close();
        expect(w.calls).toEqual([['save', ['r0', 'r1', 'r2'], { numbers: [1, 0, 2], leftOut: [] }]]);
    });

    it('a host of one room gets that room first, and only when rooms moved', async () => {
        const oneRoom = (record, room) => ({ ...record, rooms: [`${record.rooms[room]} at ${room}`] });
        const moved = await waiting({ oneRoom });
        moved.list.numbers = [0, 2, 1];
        moved.lab.close();
        expect(moved.calls[0][1]).toEqual(['r2 at 2']);
        const still = await waiting({ oneRoom });
        still.lab.close();
        expect(still.calls).toEqual([['save', ['r0', 'r1', 'r2'], { numbers: null, leftOut: [] }]]);
    });

    /** The app and a lab page can be of two versions (a cached frame). ⛔ MUTANT: `isOpeningReport` asks for the fields, or refuses one it doesn't know. */
    it('a page that knows nothing of moved rooms: CLOSE saves its document as it is; a page with fields this host does not know: the same', async () => {
        const oneRoom = () => { throw new Error('asked without numbers'); };
        for (const change of [({ id, state }) => ({ id, state }), ({ id, state }) => ({ id, state, later: { than: 'this host' } })]) {
            const w = await waiting({ oneRoom });
            const { report } = w.lab.opening;
            w.lab.opening.report = () => { const now = report(); return now && change(now); };
            w.list.numbers = [1, 0, 2];
            w.lab.say();
            expect(w.handle.isOpen()).toBe(true);
            w.lab.close();
            expect(w.calls).toEqual([['save', ['r0', 'r1', 'r2'], { numbers: null, leftOut: [] }]]);
        }
        const gone = await waiting();
        const { report } = gone.lab.opening;
        gone.lab.opening.report = () => { const now = report(); return now && { id: now.id, state: now.state }; };
        gone.list.numbers = [0, null, 1];
        gone.lab.end();
        gone.lab.say();
        expect(gone.calls).toEqual([['left', { gone: false }]]);
    });

    it('its room was removed: the panel hears that, not that CLOSE was not pressed', async () => {
        const w = await waiting();
        w.list.numbers = [0, null, 1];
        w.lab.end();
        w.lab.say();
        expect(w.calls).toEqual([['left', { gone: true }]]);
        expect(leftWithoutCloseText('region_5_1', { gone: true })).toBe('"region_5_1" was removed in the lab, so nothing was saved. Press Edit ▸ to open it again.');
        expect(leftWithoutCloseText('region_5_1', { gone: true, reopen: false })).toBe('"region_5_1" was removed in the lab, so nothing was saved.');
        expect(leftWithoutCloseText('region_5_1', { gone: false })).toBe('"region_5_1" was left without CLOSE, so nothing was saved. Press Edit ▸ to open it again.');
    });

    it('its room was removed and is still open: the next Edit ▸ is the page\'s to answer; after the UNDO the panel answers again', async () => {
        const w = await waiting();
        w.lab.edit();
        w.list.numbers = [0, null, 1];
        w.lab.say();
        const before = w.sent.length;
        const b = w.press('B');
        await settle();
        expect(w.sent).toHaveLength(before + 1);
        expect(b.calls).toEqual([['refused', 'room-open', 'maze']]); // this page has no word about gone rooms
        expect(w.calls).toEqual([]);
        w.list.numbers = [0, 1, 2];
        w.lab.say();
        expect(w.press('B').handle).toMatchObject({ ok: false, refused: 'room-open' });
        expect(w.sent).toHaveLength(before + 1);
    });
});

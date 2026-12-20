/**
 * nes-maze-rom S3b acceptance 3: the host side of the mailbox (apnesHost) against a FAKE
 * memory, with the test playing the ROM's part byte by byte: the attach order, ring
 * overflow, reset, a save-state reload mid-EXIT_PENDING (event acked or not), PARK and
 * STAY, checks and loc_known. The real ROM runs the same host in romDifferential*.test.js.
 */
import { describe, expect, it } from 'vitest';
import { CMD, createApnesHost, MB, ROM_STATE } from './apnesHost.js';
import { mailboxLayout } from './apHeader.js';

const SPACE = 1;
const BASE = 0x0100; // a non-zero mailbox offset: every address must go through the header
const SLOTS = 16;

function fakeHeader({ locations = 20, gates = 3, items = 9 } = {}) {
    const mb = mailboxLayout({ location_count: locations, gate_count: gates, persist_bits: 0 }, { ring_slots: SLOTS });
    return {
        spec_major: 1, spec_minor: 0, mailbox_space: SPACE, mailbox_offset: BASE, mailbox_size: mb.total,
        location_count: locations, exit_count: 4, entrance_count: 5, item_count: items, gate_count: gates, persist_bits: 0,
        ring_slots: SLOTS, tick_hz: 60,
        off_ring: mb.offsets.ring, off_loc_checked: mb.offsets.loc_checked, off_loc_known: mb.offsets.loc_known,
        off_persist: mb.offsets.persist, off_gates: mb.offsets.gates, off_ext: 0,
    };
}

/** A fake PRG-RAM that logs host writes; the test writes ROM bytes through `rom`. */
function fakeMem() {
    const ram = new Uint8Array(0x2000);
    const log = [];
    return {
        ram, log,
        readMem(space, off) { expect(space).toBe(SPACE); return ram[off]; },
        writeMem(space, off, v) { expect(space).toBe(SPACE); ram[off] = v; log.push(off - BASE); },
        rom: {
            set(off, v) { ram[BASE + off] = v & 0xFF; },
            set16(off, v) { ram[BASE + off] = v & 0xFF; ram[BASE + off + 1] = (v >> 8) & 0xFF; },
            set32(off, v) { for (let i = 0; i < 4; i++) ram[BASE + off + i] = (v >>> (8 * i)) & 0xFF; },
            get(off) { return ram[BASE + off]; },
            get16(off) { return ram[BASE + off] | (ram[BASE + off + 1] << 8); },
        },
    };
}

/** The ROM's §6.1 step 1: zero the mailbox, the nonce, BOOT_WAIT. */
function romBoot(m, nonce, size) {
    for (let i = 0; i < size; i++) m.rom.set(i, 0);
    m.rom.set(MB.boot_nonce, nonce);
    m.rom.set(MB.rom_state, ROM_STATE.BOOT_WAIT);
}

/** The ROM applies `n` ring slots (§6.3) and returns their item ids. */
function romApply(m, H, n) {
    const out = [];
    for (let k = 0; k < n; k++) {
        const done = m.rom.get16(MB.items_processed);
        if (done === m.rom.get16(MB.items_sent)) break;
        out.push(m.rom.get16(H.off_ring + (done % SLOTS) * 4));
        m.rom.set16(MB.items_processed, done + 1);
    }
    return out;
}

function attached(H, m, opts = {}) {
    romBoot(m, 1, H.mailbox_size);
    const host = createApnesHost({ mem: m, header: H, ...opts });
    host.poll();
    m.rom.set(MB.rom_state, ROM_STATE.AWAIT_ARRIVAL);
    m.rom.set32(MB.tick, 1);
    return host;
}

describe('apnesHost (spec §6–7) against a fake memory', () => {
    it('attach: loc_known, gate_mode, gates, items_sent = 0, host_ack LAST; nothing before BOOT_WAIT', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const host = createApnesHost({ mem: m, header: H, gateMode: 1, gateBits: Uint8Array.of(0b101) });
        host.know(3);
        host.know(11);
        host.poll(); // BOOTING: all zero, nothing written
        expect(m.log).toEqual([]);
        romBoot(m, 7, H.mailbox_size);
        host.poll();
        expect(host.attached).toBe(true);
        expect(m.rom.get(MB.host_ack)).toBe(7);
        expect(m.log[m.log.length - 1]).toBe(MB.host_ack);
        const order = (off) => m.log.indexOf(off);
        expect(order(H.off_loc_known)).toBeLessThan(order(MB.gate_mode));
        expect(order(MB.gate_mode)).toBeLessThan(order(H.off_gates));
        expect(order(H.off_gates)).toBeLessThan(order(MB.items_sent));
        expect(m.rom.get(H.off_loc_known)).toBe(1 << 2);
        expect(m.rom.get(H.off_loc_known + 1)).toBe(1 << 2); // id 11 = byte 1, bit 2
        expect(m.rom.get(MB.gate_mode)).toBe(1);
        expect(m.rom.get(H.off_gates)).toBe(0b101);
        expect(m.rom.get16(MB.items_sent)).toBe(0);
        // a second poll in the same BOOT_WAIT (host_ack now = nonce) is not a reset
        host.poll();
        expect(host.attaches).toBe(1);
        expect(host.resets).toBe(0);
    });

    it('ring overflow: never more than ring_slots ahead; every item reaches the ROM once, in order', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const host = attached(H, m);
        const want = Array.from({ length: 41 }, (_, i) => 1 + (i % H.item_count));
        for (const id of want) host.grant(id);
        host.poll();
        expect(m.rom.get16(MB.items_sent)).toBe(SLOTS);
        const got = [];
        for (let round = 0; round < 20 && got.length < want.length; round++) {
            got.push(...romApply(m, H, 5));
            const ahead = (m.rom.get16(MB.items_sent) - m.rom.get16(MB.items_processed)) & 0xFFFF;
            expect(ahead).toBeLessThanOrEqual(SLOTS);
            host.poll();
        }
        expect(got).toEqual(want);
        expect(host.ringWrites).toBe(want.length);
    });

    it('reset: a new nonce in BOOT_WAIT re-attaches, the received list replays from index 0, reported checks stay', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const host = attached(H, m);
        [4, 5, 6].forEach((id) => host.grant(id));
        host.poll();
        expect(romApply(m, H, 3)).toEqual([4, 5, 6]);
        // the ROM checks location 2
        m.rom.set(H.off_loc_checked, 0b10);
        m.rom.set(MB.loc_seq, 1);
        m.rom.set32(MB.tick, 50);
        host.poll();
        expect(host.takeChecks()).toEqual([2]);
        // reset: tick back to 0, the mailbox zeroed, nonce 2, BOOT_WAIT
        romBoot(m, 2, H.mailbox_size);
        host.poll();
        expect(host.resets).toBe(1);
        expect(host.attaches).toBe(2);
        expect(m.rom.get(MB.host_ack)).toBe(2);
        expect(m.rom.get16(MB.items_sent)).toBe(0);
        m.rom.set(MB.rom_state, ROM_STATE.AWAIT_ARRIVAL);
        m.rom.set32(MB.tick, 1);
        host.poll();
        expect(romApply(m, H, 10)).toEqual([4, 5, 6]);
        expect([...host.checks]).toEqual([2]); // §7: nothing on the server is undone
        // the ROM re-checks location 2 after the reset: not reported twice
        m.rom.set(H.off_loc_checked, 0b10);
        m.rom.set(MB.loc_seq, 1);
        host.poll();
        expect(host.takeChecks()).toEqual([]);
    });

    it('a tick that goes backwards is a reset even when the nonce repeats', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const host = attached(H, m);
        m.rom.set32(MB.tick, 900);
        host.poll();
        m.rom.set32(MB.tick, 3);
        host.poll();
        expect(host.resets).toBe(1);
        expect(host.attached).toBe(false);
    });

    it('an exit: the event is acked and its checks are held for the answer; ARRIVE, PARK and STAY write payload first, cmd_seq last', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const exits = [];
        const host = attached(H, m, { onExit: (x) => exits.push(x) });
        m.rom.set(MB.rom_state, ROM_STATE.PLAYING);
        // the ROM: a check on the exit cell (location 9), then EXIT_TAKEN(3), then EXIT_PENDING
        m.rom.set(H.off_loc_checked + 1, 1);
        m.rom.set(MB.loc_seq, 1);
        m.rom.set(MB.event_type, 1);
        m.rom.set16(MB.event_arg, 3);
        m.rom.set(MB.event_seq, 1);
        m.rom.set(MB.rom_state, ROM_STATE.EXIT_PENDING);
        m.log.length = 0;
        host.poll();
        expect(exits).toEqual([3]);
        expect(host.pendingExit).toBe(3);
        expect(host.takeChecks()).toEqual([]);
        expect(host.heldChecks).toEqual([9]);
        host.releaseChecks();
        expect(host.takeChecks()).toEqual([9]);
        expect(m.rom.get(MB.event_ack)).toBe(1);
        for (const [fn, cmd, arg] of [[() => host.stay(), CMD.STAY, 0], [() => host.park(), CMD.PARK, 0], [() => host.arrive(4), CMD.ARRIVE, 4]]) {
            m.log.length = 0;
            const seq = fn();
            expect(m.log[m.log.length - 1]).toBe(MB.cmd_seq);
            expect(m.rom.get(MB.cmd)).toBe(cmd);
            expect(m.rom.get16(MB.cmd_arg)).toBe(arg);
            expect(m.rom.get(MB.cmd_seq)).toBe(seq);
        }
        expect(host.pendingExit).toBe(0);
        // the host never wrote a ROM-owned byte
        const romOwned = [MB.rom_state, MB.boot_nonce, MB.tick, MB.step, MB.event_seq, MB.event_type, MB.event_arg,
            MB.cmd_ack, MB.items_processed, MB.loc_seq, MB.region_id, MB.goal, MB.player_x, MB.player_y];
        const touched = new Set(m.log);
        for (const off of romOwned) expect(touched.has(off)).toBe(false);
    });

    it('a save state cut between a step\'s marks and its exit\'s event: the marks are told with neither, until the exit is answered', () => {
        for (const yes of [true, false]) {
            const H = fakeHeader();
            const m = fakeMem();
            const host = attached(H, m);
            m.rom.set(MB.rom_state, ROM_STATE.PLAYING);
            host.poll();
            m.rom.set(H.off_loc_checked + 1, 1); // location 9 is marked; the frame ran long: no event and no loc_seq yet
            host.poll();
            expect(host.takeChecks()).toEqual([]);
            expect(host.unannounced()).toEqual([9]);
            const [saved, unannounced] = [m.ram.slice(), host.unannounced()];
            m.ram.set(saved);
            host.afterLoadState(unannounced);
            host.poll();
            expect(host.takeChecks()).toEqual([]);
            // the frame goes on: the event, then loc_seq
            m.rom.set(MB.event_type, 1);
            m.rom.set16(MB.event_arg, 3);
            m.rom.set(MB.event_seq, 1);
            m.rom.set(MB.rom_state, ROM_STATE.EXIT_PENDING);
            host.poll();
            m.rom.set(MB.loc_seq, 1);
            host.poll();
            expect([host.pendingExit, host.takeChecks(), host.unannounced()]).toEqual([3, [], []]);
            const seq = yes ? host.arrive(4) : host.stay();
            host.poll(); // the ROM still shows the mark
            if (!yes) m.rom.set(H.off_loc_checked + 1, 0);
            m.rom.set(MB.loc_seq, 2);
            m.rom.set(MB.rom_state, ROM_STATE.PLAYING);
            m.rom.set(MB.cmd_ack, seq);
            host.poll();
            expect(host.takeChecks()).toEqual(yes ? [9] : []);
            expect(host.checks.has(9)).toBe(yes);
        }
    });

    it('save-state reload mid-EXIT_PENDING, event already acked: the answer is resent with a NEW cmd_seq; the ring refills from items_processed', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const host = attached(H, m);
        m.rom.set(MB.rom_state, ROM_STATE.PLAYING);
        for (const id of [1, 2, 3, 4, 5]) host.grant(id);
        host.poll();
        expect(romApply(m, H, 3)).toEqual([1, 2, 3]);
        m.rom.set(MB.event_type, 1);
        m.rom.set16(MB.event_arg, 2);
        m.rom.set(MB.event_seq, 1);
        m.rom.set(MB.rom_state, ROM_STATE.EXIT_PENDING);
        host.poll(); // event acked
        const saved = m.ram.slice(); // the emulator's save state: event acked, not yet answered
        const seq1 = host.arrive(5);
        // the ROM carries it out, plays on, applies the rest, then the player loads the state
        m.rom.set(MB.cmd_ack, seq1);
        m.rom.set(MB.rom_state, ROM_STATE.PLAYING);
        expect(romApply(m, H, 9)).toEqual([4, 5]);
        host.grant(6);
        host.poll();
        m.ram.set(saved);
        host.afterLoadState();
        expect(host.resent).toBe(1);
        expect(m.rom.get(MB.cmd)).toBe(CMD.ARRIVE);
        expect(m.rom.get16(MB.cmd_arg)).toBe(5);
        expect(m.rom.get(MB.cmd_seq)).toBe((saved[BASE + MB.cmd_seq] + 1) & 0xFF);
        expect(m.rom.get(MB.cmd_seq)).not.toBe(m.rom.get(MB.cmd_ack));
        // items: items_sent := items_processed (3), then the list from index 3
        expect(m.rom.get16(MB.items_sent)).toBe(6);
        expect(romApply(m, H, 9)).toEqual([4, 5, 6]);
    });

    it('save-state reload with the event NOT yet acked: the host handles the event again', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const exits = [];
        const host = attached(H, m, { onExit: (x) => exits.push(x) });
        m.rom.set(MB.event_type, 1);
        m.rom.set16(MB.event_arg, 4);
        m.rom.set(MB.event_seq, 1);
        m.rom.set(MB.rom_state, ROM_STATE.EXIT_PENDING);
        const saved = m.ram.slice();
        host.poll();
        host.park();
        m.rom.set(MB.cmd_ack, 1);
        m.rom.set(MB.rom_state, ROM_STATE.PARKED);
        m.ram.set(saved);
        host.afterLoadState();
        expect(exits).toEqual([4, 4]);
        expect(host.pendingExit).toBe(4);
        expect(m.rom.get(MB.event_ack)).toBe(1);
        expect(host.resent).toBe(0); // the caller answers it afresh
    });

    it('save-state reload: unreported checks are reported now; loc_known is rewritten from the server', () => {
        const H = fakeHeader();
        const m = fakeMem();
        const host = attached(H, m);
        m.rom.set(MB.rom_state, ROM_STATE.PLAYING);
        const saved = m.ram.slice();
        saved[BASE + H.off_loc_checked] = 0b1001; // locations 1 and 4, never seen by this host
        host.know(20);
        m.ram.set(saved);
        host.afterLoadState();
        expect(host.takeChecks()).toEqual([1, 4]);
        expect(m.rom.get(H.off_loc_known + 2)).toBe(1 << 3); // id 20
    });

    it('a state saved before the attach runs §6.1 again on the next poll', () => {
        const H = fakeHeader();
        const m = fakeMem();
        romBoot(m, 3, H.mailbox_size);
        const saved = m.ram.slice();
        const host = createApnesHost({ mem: m, header: H });
        host.poll();
        m.ram.set(saved);
        host.afterLoadState();
        expect(host.attached).toBe(false);
        host.poll();
        expect(host.attached).toBe(true);
        expect(m.rom.get(MB.host_ack)).toBe(3);
    });

    it('refuses a memory without readMem/writeMem and a header of another spec major', () => {
        expect(() => createApnesHost({ mem: {}, header: fakeHeader() })).toThrow(/readMem/);
        expect(() => createApnesHost({ mem: fakeMem(), header: { ...fakeHeader(), spec_major: 2 } })).toThrow(/spec major 2/);
    });
});

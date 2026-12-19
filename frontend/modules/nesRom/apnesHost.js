/**
 * nesRom/apnesHost — the HOST side of the NES ROM ↔ AP mailbox (spec v1.0 §6–7).
 *
 * Pure and synchronous: it reads and writes the mailbox through any object with
 * `readMem(space, offset)` / `writeMem(space, offset, byte)` (the nesEmulator adapter,
 * or a fake memory in a test), and it knows the mailbox only through the ROM's parsed AP
 * header (apHeader.parseHeader / scanHeader): no engine layout, no world, no emulator.
 * The node differential drives a ROM with it, and the frontend substrate (S5) reuses it.
 *
 *   const host = createApnesHost({ mem: emu, header, gateMode: 0 });
 *   each frame (between emulator frames):  host.poll();
 *   the server sent an item:               host.grant(itemId);
 *   the server already counts a location:  host.know(locationId);
 *   the ROM raised EXIT_TAKEN:             host.pendingExit  (exit id, 0 = none) → answer
 *                                          host.arrive(entrance) / host.park() / host.stay()
 *   new checks (also passed to onLocations): host.takeChecks()
 *   after an emulator save-state load:     host.afterLoadState()
 *
 * What `poll` does, in order:
 *   1. RESET / ATTACH (§6.1, §7): a changed `boot_nonce`, a `tick` that went backwards,
 *      or `rom_state` back at BOOT_WAIT with `host_ack != boot_nonce` means the ROM
 *      (re)booted. When the ROM shows
 *      BOOT_WAIT and `host_ack != boot_nonce`, the host attaches in the spec's order:
 *      `loc_known`, (`persist`: none in v1), `gate_mode` (+ `gates`), `items_sent = 0`,
 *      and LAST `host_ack = boot_nonce`. The received list is then replayed from index 0.
 *   2. EVENT (§6.2): `event_seq != event_ack` → read `event_type`/`event_arg`, then
 *      `loc_checked` (the payload-first rule makes it consistent), then `event_ack`.
 *      EXIT_TAKEN sets `pendingExit`; the caller answers with one command.
 *   3. CHECKS (§6.4): `loc_seq` moved → diff `loc_checked` against the checks already
 *      reported; the reported set never shrinks.
 *      ⛓ S12 (⚖ the maintainer 2026-12-16 691fd225, "a refused exit changes nothing"): the checks of the step that
 *      raised an exit are HELD (`heldChecks`) until the exit is answered: `releaseChecks()` (or ARRIVE / PARK) reports
 *      them, STAY drops them, and nothing is read again until the ROM has acked that STAY, because until then it still
 *      shows them. The ROM writes `loc_seq` after the event of the exit the step landed on, so a poll in the middle of a
 *      frame that runs long sees neither, or the event.
 *   4. RING (§6.3): while `items_sent − items_processed < ring_slots` (u16) and the
 *      received list has more, write slot `items_sent mod ring_slots`, then `items_sent`.
 *
 * Every write is payload first, sequence byte last (§1). The host never writes a
 * ROM-owned byte.
 */
export const MB = Object.freeze({
    mb_magic: 0x00, mb_layout: 0x04, rom_state: 0x05, boot_nonce: 0x06, host_ack: 0x07,
    tick: 0x08, step: 0x0C, event_seq: 0x10, event_type: 0x11, event_arg: 0x12,
    event_ack: 0x14, cmd_seq: 0x15, cmd: 0x16, cmd_ack: 0x17, cmd_arg: 0x18,
    items_sent: 0x1A, items_processed: 0x1C, loc_seq: 0x1E, persist_seq: 0x1F,
    gate_mode: 0x20, realtime_mode: 0x21, region_id: 0x22, goal: 0x24,
    player_x: 0x25, player_y: 0x26, player_sub: 0x27, facing: 0x28,
});
export const ROM_STATE = Object.freeze({
    BOOTING: 0, BOOT_WAIT: 1, AWAIT_ARRIVAL: 2, PLAYING: 3, EXIT_PENDING: 4, PARKED: 5, MENU: 6, VANILLA: 7,
});
export const CMD = Object.freeze({ ARRIVE: 1, PARK: 2, STAY: 3 });
/** S9 (engine 0.9.0): CROSS_TAKEN = a step crossed into another region of a shared level world (arg = that region). */
export const EVENT = Object.freeze({ EXIT_TAKEN: 1, CROSS_TAKEN: 2 });

const bitBytes = (n) => (n + 7) >> 3;

/**
 * @param {{ mem: {readMem: Function, writeMem: Function}, header: object, gateMode?: number,
 *           gateBits?: Uint8Array, onLocations?: (ids: number[]) => void,
 *           onExit?: (exitId: number) => void, onCross?: (regionId: number) => void, onReset?: () => void }} o
 */
export function createApnesHost(o) {
    const { mem, header: H } = o;
    if (!mem || typeof mem.readMem !== 'function' || typeof mem.writeMem !== 'function') {
        throw new Error('apnesHost: mem must have readMem(space, off) and writeMem(space, off, byte)');
    }
    if (!H || H.spec_major !== 1) throw new Error(`apnesHost: spec major ${H?.spec_major} is not 1`);
    const space = H.mailbox_space;
    const base = H.mailbox_offset;
    const slots = H.ring_slots;
    const locBytes = bitBytes(H.location_count);
    const gateBytes = bitBytes(H.gate_count);
    const rd = (off) => mem.readMem(space, base + off);
    const rd16 = (off) => rd(off) | (rd(off + 1) << 8);
    const rd32 = (off) => (rd16(off) | (rd16(off + 2) << 16)) >>> 0;
    const wr = (off, v) => mem.writeMem(space, base + off, v & 0xFF);
    const wr16 = (off, v) => { wr(off, v & 0xFF); wr(off + 1, (v >> 8) & 0xFF); };

    const host = {
        header: H,
        gateMode: o.gateMode ?? 0,
        gateBits: o.gateBits ?? new Uint8Array(gateBytes),
        received: [], // the host's durable received-item list (local ids), index = AP item index
        known: new Set(), // location ids the server already counts (→ loc_known)
        checks: new Set(), // location ids the ROM checked and the host reported (never shrinks)
        newChecks: [],
        heldChecks: [], // S12: new checks that wait for the pending exit's answer
        afterStay: false, // S12: a refused exit's STAY is on its way: read nothing until it is acked
        attached: false,
        nonce: -1,
        lastTick: 0,
        cmdSeq: 0,
        lastLocSeq: 0,
        pendingExit: 0,
        pendingCross: 0, // S9: the region a crossing in flight goes to (answer ARRIVE(0) or STAY)
        answer: null, // the command answering pendingExit / pendingCross: { exit, cross, cmd, arg }
        resets: 0,
        attaches: 0,
        ringWrites: 0,
        resent: 0,

        romState() { return rd(MB.rom_state); },
        itemsSent() { return rd16(MB.items_sent); },
        itemsProcessed() { return rd16(MB.items_processed); },
        goal() { return rd(MB.goal); },
        place() { return { region: rd16(MB.region_id), x: rd(MB.player_x), y: rd(MB.player_y), step: rd32(MB.step) }; },
        locChecked(id) { const i = id - 1; return (rd(H.off_loc_checked + (i >> 3)) >> (i & 7)) & 1; },

        /** One host pass; call it between emulator frames. */
        poll() {
            const nonce = rd(MB.boot_nonce);
            const tick = rd32(MB.tick);
            const st = rd(MB.rom_state);
            const rebooted = nonce !== this.nonce || tick < this.lastTick
                || (st === ROM_STATE.BOOT_WAIT && rd(MB.host_ack) !== nonce);
            if (this.attached && rebooted) {
                this.attached = false; // §7: a reset. Nothing on the server is undone.
                this.resets += 1;
                this.pendingExit = 0;
                this.pendingCross = 0;
                this.answer = null;
                this.heldChecks = [];
                this.afterStay = false;
                o.onReset?.();
            }
            this.lastTick = tick;
            if (!this.attached) {
                if (st === ROM_STATE.BOOT_WAIT && rd(MB.host_ack) !== nonce) this.attach(nonce);
                return;
            }
            this.readEvent();
            this.readChecks();
            this.pumpRing();
        },

        /** §6.1 step 3, in the spec's order; host_ack LAST. */
        attach(nonce) {
            this.writeKnown();
            // persist: no persist bits in v1 data
            wr(MB.gate_mode, this.gateMode);
            if (this.gateMode === 1) for (let i = 0; i < gateBytes; i++) wr(H.off_gates + i, this.gateBits[i] ?? 0);
            wr16(MB.items_sent, 0);
            this.cmdSeq = rd(MB.cmd_seq);
            this.lastLocSeq = rd(MB.loc_seq);
            wr(MB.host_ack, nonce);
            this.nonce = nonce;
            this.attached = true;
            this.attaches += 1;
        },

        writeKnown() {
            for (let b = 0; b < locBytes; b++) {
                let v = 0;
                for (let k = 0; k < 8; k++) if (this.known.has(b * 8 + k + 1)) v |= 1 << k;
                wr(H.off_loc_known + b, v);
            }
        },

        readEvent() {
            const seq = rd(MB.event_seq);
            if (seq === rd(MB.event_ack)) return;
            const type = rd(MB.event_type);
            const arg = rd16(MB.event_arg);
            this.afterStay = false; // a new event: the ROM is past any STAY
            if (type === EVENT.EXIT_TAKEN) this.pendingExit = arg; // before the checks: they are held for its answer
            this.readChecks(true); // payload first: the checks before the event are complete
            wr(MB.event_ack, seq);
            if (type === EVENT.EXIT_TAKEN) {
                this.answer = null;
                o.onExit?.(arg);
            } else if (type === EVENT.CROSS_TAKEN) {
                this.pendingCross = arg;
                this.answer = null;
                o.onCross?.(arg);
            }
        },

        /** The checks the ROM shows that were not reported. */
        unreported() {
            const ids = [];
            for (let id = 1; id <= H.location_count; id++) if (!this.checks.has(id) && this.locChecked(id)) ids.push(id);
            return ids;
        },

        /** `except`: ids to leave for later (a save state's unannounced ones, `afterLoadState`). */
        readChecks(force = false, except = []) {
            if (this.afterStay) {
                if (!this.acked()) return;
                this.afterStay = false;
                force = true;
            }
            const seq = rd(MB.loc_seq);
            if (!force && seq === this.lastLocSeq) return;
            this.lastLocSeq = seq;
            const fresh = this.unreported().filter((id) => !except.includes(id));
            if (this.pendingExit) this.heldChecks = fresh;
            else this.report(fresh);
        },

        report(ids) {
            if (!ids.length) return;
            for (const id of ids) this.checks.add(id);
            this.newChecks.push(...ids);
            o.onLocations?.(ids);
        },

        /** S12: the pending exit is accepted: report the checks held for it (the app hears of them before it moves). */
        releaseChecks() {
            const ids = this.heldChecks;
            this.heldChecks = [];
            this.report(ids);
        },

        /**
         * S12: the checks the ROM shows but has not announced (its frame ran long and was cut between the marks and
         * `loc_seq` or the exit's event). A save state taken now carries them: give them to `afterLoadState`.
         */
        unannounced() {
            return this.attached && !this.pendingExit && !this.afterStay && rd(MB.loc_seq) === this.lastLocSeq
                && rd(MB.event_seq) === rd(MB.event_ack) ? this.unreported() : [];
        },

        /** The checks reported since the last call. */
        takeChecks() {
            const out = this.newChecks;
            this.newChecks = [];
            return out;
        },

        pumpRing() {
            let sent = rd16(MB.items_sent);
            const done = rd16(MB.items_processed);
            while (((sent - done) & 0xFFFF) < slots && sent < this.received.length) {
                const at = H.off_ring + (sent % slots) * 4;
                const id = this.received[sent];
                wr16(at, id);
                wr(at + 2, 0);
                wr(at + 3, 0);
                sent += 1;
                wr16(MB.items_sent, sent);
                this.ringWrites += 1;
            }
        },

        /** The server sent an item (a local id). */
        grant(itemId) {
            this.received.push(itemId);
            if (this.attached) this.pumpRing();
        },

        /** The server already counts a location (another client, a collect). */
        know(locationId) {
            this.known.add(locationId);
            if (this.attached) this.writeKnown();
        },

        /** Write one command: cmd_arg, cmd, then cmd_seq (§1, §6.2 step 4). */
        send(cmd, arg = 0) {
            if (this.pendingExit) {
                if (cmd === CMD.STAY) { this.heldChecks = []; this.afterStay = true; } else this.releaseChecks();
            }
            wr16(MB.cmd_arg, arg);
            wr(MB.cmd, cmd);
            this.cmdSeq = (this.cmdSeq + 1) & 0xFF;
            wr(MB.cmd_seq, this.cmdSeq);
            if (this.pendingExit) this.answer = { exit: this.pendingExit, cross: 0, cmd, arg };
            else if (this.pendingCross) this.answer = { exit: 0, cross: this.pendingCross, cmd, arg };
            this.pendingExit = 0;
            this.pendingCross = 0;
            return this.cmdSeq;
        },
        arrive(entrance) { return this.send(CMD.ARRIVE, entrance); },
        park() { return this.send(CMD.PARK, 0); },
        stay() { return this.send(CMD.STAY, 0); },
        acked() { return rd(MB.cmd_ack) === this.cmdSeq; },

        /** Set the gate bits (HOST_GATES): before the item that changed them is sent (§9). */
        setGateBits(bits) {
            this.gateBits = bits;
            if (this.attached && this.gateMode === 1) for (let i = 0; i < gateBytes; i++) wr(H.off_gates + i, bits[i] ?? 0);
        },

        /**
         * §7, a save-state load: the mailbox is back where the state was saved. Re-sync
         * before the next frame: items (items_sent := items_processed, then refill from the
         * received list), checks (any unreported bit is reported now), loc_known (from the
         * server), the pending event, and an EXIT_PENDING whose event was already acked
         * (the command answering it is resent with a NEW cmd_seq). S12: the checks of a pending exit's step are held
         * again for its answer; `unannounced`: what that function returned when the state was saved.
         */
        afterLoadState(unannounced = []) {
            const st = rd(MB.rom_state);
            this.nonce = rd(MB.boot_nonce);
            this.lastTick = rd32(MB.tick);
            if (st === ROM_STATE.BOOTING || st === ROM_STATE.BOOT_WAIT || rd(MB.host_ack) !== this.nonce) {
                this.attached = false; // saved before the attach: §6.1 runs again on the next poll
                return;
            }
            this.attached = true;
            this.cmdSeq = rd(MB.cmd_seq);
            wr16(MB.items_sent, rd16(MB.items_processed));
            this.pendingExit = 0;
            this.pendingCross = 0;
            this.heldChecks = [];
            this.afterStay = false;
            this.lastLocSeq = rd(MB.loc_seq);
            const eventIn = rd(MB.event_seq) !== rd(MB.event_ack); // not read yet: its own checks are read with it
            const pending = eventIn || st === ROM_STATE.EXIT_PENDING;
            if (pending && rd(MB.event_type) === EVENT.EXIT_TAKEN) this.pendingExit = rd16(MB.event_arg);
            this.readChecks(true, unannounced);
            this.writeKnown();
            if (this.gateMode === 1) for (let i = 0; i < gateBytes; i++) wr(H.off_gates + i, this.gateBits[i] ?? 0);
            if (eventIn) {
                this.readEvent();
            } else if (st === ROM_STATE.EXIT_PENDING) {
                const arg = rd16(MB.event_arg);
                const cross = rd(MB.event_type) === EVENT.CROSS_TAKEN; // S9: a crossing in flight
                const answered = this.answer && (cross ? this.answer.cross === arg : this.answer.exit === arg);
                if (cross) this.pendingCross = arg; else this.pendingExit = arg;
                if (answered) {
                    this.send(this.answer.cmd, this.answer.arg);
                    this.resent += 1;
                } // else never answered: the caller answers it now
            }
            this.pumpRing();
        },
    };
    return host;
}

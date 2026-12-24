/**
 * nes-maze-rom S24: `nesMazeSession` asks the app to pay every step the ROM makes, once, in the right room, and nothing else.
 *
 * Random play on the pad of real ROMs, with Reset, Load state, a player moved from elsewhere, refused exits and crossings, and new
 * loops. The control is the ROM's own step count in the mailbox, read after every frame: the session does not use it.
 *
 * Mutants, each red here: `made` without the refusals; `seen` not set at a load; `loadedCross` never set; a step paid before
 * `mayMove` or `mayCross` is asked; a crossing paid in the room it leaves.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { crossGateRules } from '../mazeRoom/crossGateWorld.testkit.js';
import { loadJsnes, SPACE_PRG_RAM } from '../nesEmulator/nesEmulator.js';
import { CMD, EVENT, MB } from '../nesRom/apnesHost.js';
import { blockFixtureRules } from '../nesRom/blockWorld.testkit.js';
import { strikeFixtureRules } from '../nesRom/itemActionWorld.testkit.js';
import { pullFixtureRules } from '../nesRom/pullWorld.testkit.js';
import { WAYS, refusedExitRules } from '../nesRom/refusedExit.testkit.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { bigRoom, pictureRules } from '../nesRom/scroll.testkit.js';
import { trapFixtureRules } from '../nesRom/trapWorld.testkit.js';
import { createNesMazeSession } from './nesMazeSession.js';

await loadJsnes();
const release = loadEngineRelease();
const { debug_mirror: mirror } = release.layout;
const build = (rules) => buildRomImage({ engine: release.engine, layout: release.layout, rules, art: nesArtSourcesSync(rules) });
const [, ACROSS] = WAYS;
const [BLOCKS, STRIKES, PULLS, TRAPS] = [blockFixtureRules(), strikeFixtureRules(), pullFixtureRules(), trapFixtureRules()];
const WORLDS = {
    crossGate: crossGateRules(), 'an exit behind a line': refusedExitRules(ACROSS), 'a room that scrolls': pictureRules(bigRoom(30, 9), 'walk'),
    blocks: BLOCKS.gadget, strikes: STRIKES.rock_corridor, pulls: PULLS.reel, traps: TRAPS.latch,
};

/** A session whose app says yes; `answers` and `paid`: what it was asked and what it paid since the test last looked. */
function play(rules, built = build(rules)) {
    const H = built.scan.header, space = H.mailbox_space ?? SPACE_PRG_RAM;
    const g = { paid: [], answers: [], region: null };
    const app = g.app = {
        checkLocation() {}, collectEvent() {}, remember: () => true, remembered: () => false, putPlayer: (r) => { g.region = r; },
        mayMove: () => true, mayCross: () => true, moveRegion: (m) => { g.region = m.targetRegion; return g.region; }, payStep: () => ({ newLoop: false, fromLoop: false }),
    };
    const s = g.s = createNesMazeSession({ rom: built.bytes, built, layout: release.layout, app: {
        ...app,
        checkLocation: (l) => app.checkLocation(l),
        putPlayer: (r) => app.putPlayer(r),
        moveRegion: (m, o) => app.moveRegion(m, o),
        mayMove: (m) => { const yes = app.mayMove(m); g.answers.push(['exit', yes]); return yes; },
        mayCross: (m) => { const yes = app.mayCross(m); g.answers.push(['crossing', yes]); return yes; },
        payStep: (step) => { g.paid.push(step); return app.payStep(step); },
    } });
    g.start = g.region = s.tables.startRegion;
    s.applySnapshot({ inventory: Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal' && n !== 'Victory').map((n) => [n, 2])), checkedLocations: [] });
    g.byte = (off) => s.emu.readMem(space, H.mailbox_offset + off);
    g.steps = () => g.byte(MB.step) | (g.byte(MB.step + 1) << 8);
    return g;
}

/** What one host pass should pay for the step the ROM made in its frame: `null` for none. */
function owed(event, answers, following, place) {
    if (event === 0) return following ? null : { kind: 'step', ...place };
    if (!answers.length || answers.some(([, yes]) => !yes)) return null; // refused, or the app had moved on
    return { kind: event === EVENT.EXIT_TAKEN ? 'exit' : 'crossing', x: place.x, y: place.y };
}

const random = (seed) => { let n = seed; return () => { n = (n * 1664525 + 1013904223) >>> 0; return ((n ^ (n >>> 13)) >>> 0) / 2 ** 32; }; };
const PAD = ['UP', 'RIGHT', 'DOWN', 'LEFT'];

describe('random play: what is paid is what the ROM\'s own count says', () => {
    let restarts = 0;
    it.each(Object.entries(WORLDS).map(([name, rules], i) => [name, rules, i + 1]))('%s', (_name, rules, seed) => {
        const r = random(seed * 7919), g = play(rules), { s, app } = g, wrong = [], seen = { steps: 0, loads: 0, loops: 0, restarts: 0 };
        let losing = false;
        const told = new Set(), locations = [...s.tables.locations].filter(([, l]) => l.opens === null);
        const cells = new Set(Object.values(rules.preset_sidecars['1']).flatMap((c) => c.playable_payload?.items ?? []).map((i) => `${i.x},${i.y}`));
        const toStart = () => { g.region = g.start; s.follow({ region: g.start, x: 0, y: 0 }); };
        app.mayMove = () => r() > 0.3;
        app.mayCross = () => r() > 0.3;
        app.payStep = ({ moved, x, y }) => {
            const onCheck = moved && cells.has(`${x},${y}`);
            if (r() > (onCheck ? 0.5 : 0.03)) return { newLoop: false, fromLoop: false };
            seen.loops += 1;
            toStart();
            losing = r() < 0.7;
            return { newLoop: true, fromLoop: false, lost: losing };
        };
        app.checkLocation = ({ locationName }) => { if (losing) wrong.push({ frame, lost: locationName }); told.add(locationName); };
        let emu = null, last = 0, event = 0, ack = 0, frame = 0;
        const look = () => { emu = s.emu; last = g.steps(); event = g.byte(MB.event_seq); ack = g.byte(MB.cmd_ack); };
        const { hostPass } = s;
        s.hostPass = () => {
            frame += 1;
            if (emu !== s.emu) look();
            const now = g.steps(), type = g.byte(MB.event_seq) === event ? 0 : g.byte(MB.event_type), cmd = g.byte(MB.cmd_ack) === ack ? 0 : g.byte(MB.cmd);
            // a STAY takes a step back, a room begins at 0
            const made = now - (cmd === CMD.STAY ? last - 1 : cmd === CMD.ARRIVE && now < last ? 0 : last);
            const { region, x, y } = s.place();
            g.paid.length = g.answers.length = 0;
            if (!s.following()) losing = false; // a lost check's crossing is acked some frames later
            hostPass();
            if (s.emu !== emu) seen.restarts += 1; // only a lost check restarts the console in a host pass
            // a check in the ROM is one that was told: a lost one is not kept there, else it could not be collected later
            const kept = s.following() || s.host.pendingExit ? [] : locations.filter(([id, l]) => s.host.locChecked(id) && !told.has(l.name)).map(([, l]) => l.name);
            if (kept.length) wrong.push({ frame, kept });
            const want = made > 0 ? owed(type, g.answers, s.following(), { region, x, y }) : null;
            const got = g.paid.map(({ kind, region: room, x: px, y: py }) => ({ kind, ...(kind === 'step' ? { region: room } : {}), x: px, y: py }));
            // a step that began a new loop is paid, and the player is on the way to the start after it
            const lost = made > 0 && type === 0 && got.length === 1 && s.following();
            if (made > 1 || (!lost && JSON.stringify(got) !== JSON.stringify(want ? [want] : []))) wrong.push({ frame, made, type, want, got });
            seen.steps += made;
            look();
        };
        let hold = 0, saved = null;
        for (let i = 0; i < 3000; i++) {
            if (hold-- <= 0) {
                const k = r();
                s.setButtons(k < 0.3 ? [] : k < 0.88 ? [PAD[Math.floor(r() * 4)]] : k < 0.95 ? ['A'] : k < 0.98 ? ['B', PAD[Math.floor(r() * 4)]] : [r() < 0.5 ? 'SELECT' : 'START']);
                hold = r() < 0.7 ? Math.floor(r() * 3) : Math.floor(r() * 25);
            }
            const answered = s.exitsAnswered.length;
            s.frame();
            const k = r();
            if (k < 0.006 || (s.exitsAnswered.length > answered && k < 0.5)) saved = s.saveState();
            else if (k < 0.016 && saved) {
                g.paid.length = 0;
                losing = false;
                s.loadState(saved);
                if (g.paid.length) wrong.push({ frame, load: [...g.paid] });
                g.region = s.region() ?? g.region;
                seen.loads += 1;
                look();
            } else if (k < 0.018) toStart();
            else if (k < 0.0185) { s.reset(); saved = null; }
        }
        expect(wrong.slice(0, 3)).toEqual([]);
        restarts += seen.restarts;
        expect(seen.steps).toBeGreaterThan(60);
        expect(Math.min(seen.loads, seen.loops)).toBeGreaterThan(0);
    }, 60000);
    it('lost checks restarted the console in these plays', () => expect(restarts).toBeGreaterThan(0));
});

const NAME = { N: 'up', E: 'right', S: 'down', W: 'left' };
const walk = (s, dirs) => { for (const d of dirs) { s.press(NAME[typeof d === 'number' ? 'NESW'[d] : d]); for (let i = 0; i < 90; i++) s.frame(); } };
const boot = (g) => { for (let i = 0; i < 200; i++) g.s.frame(); };

describe('a step over a line that also stands on an exit', () => {
    const rules = refusedExitRules(ACROSS), built = build(rules);
    /** The way to it is walked, and the step made: every frame of it is handed to `each`. */
    function make(each = () => {}) {
        const g = play(rules, built);
        boot(g);
        walk(g.s, ACROSS.walk);
        g.paid.length = 0;
        g.s.setButtons([PAD[ACROSS.step]]);
        for (let i = 0; i < 60; i++) { g.s.frame(); if (i === 1) g.s.setButtons([]); each(g); }
        return g;
    }
    it('is paid once, in the part it arrives in', () => {
        const g = make(), { cross, targetRegion } = g.s.exitsAnswered.find((a) => a.cross);
        expect(cross).toBeGreaterThan(0);
        expect(g.paid.map((p) => [p.kind, p.region])).toEqual([['crossing', targetRegion]]);
        expect(g.region).toBe('Out');
    });
    /** What is answered and paid from here on, 90 frames, then four more steps: each of those is paid. */
    function after(g, load) {
        const from = g.s.exitsAnswered.length;
        g.paid.length = 0;
        load();
        for (let i = 0; i < 90; i++) g.s.frame();
        const out = [g.s.exitsAnswered.slice(from).map((a) => `${a.cross ? 'crossing' : 'exit'} ${a.targetRegion} ${a.answer}`), g.paid.length], steps = g.steps();
        walk(g.s, 'EEWW');
        expect(g.steps()).toBeGreaterThan(steps);
        expect(g.paid.length).toBe(g.steps() - steps);
        return out;
    }
    const saver = () => { const o = { state: null, look: (s) => { if (!o.state && s.exitsAnswered.at(-1)?.cross && !s.host.acked()) o.state = s.saveState(); } }; return o; };
    it('a state saved between the crossing\'s answer and the ROM\'s ack, then loaded: both are answered anew, and not paid again', () => {
        const save = saver(), g = make(({ s }) => save.look(s));
        expect([save.state !== null, g.paid.length]).toEqual([true, 1]);
        expect(after(g, () => g.s.loadState(save.state))).toEqual([['crossing B ARRIVE', 'exit Out ARRIVE'], 0]);
    });
    it('the same, the last answer before the load being a crossing into the same part: the host sends that again, and the exit is not paid', () => {
        const save = saver(), g = play(crossGateRules()), { hostPass } = g.s;
        boot(g);
        walk(g.s, 'SSSEEE');
        g.s.hostPass = () => { hostPass(); save.look(g.s); };
        walk(g.s, 'E');
        expect([save.state !== null, g.region]).toEqual([true, 'Out']);
        g.region = g.start;
        g.s.follow({ region: g.start, x: 1, y: 1 });
        for (let i = 0; i < 90; i++) g.s.frame();
        walk(g.s, 'EEEE');
        expect([g.region, g.s.exitsAnswered.at(-1).cross > 0]).toEqual(['B', true]);
        expect(after(g, () => g.s.loadState(save.state))).toEqual([['exit Out ARRIVE'], 0]);
    });
});

it('a mirror that is a frame behind: the step is paid once, a frame later, and its check with it', () => {
    const g = play(crossGateRules());
    boot(g);
    g.paid.length = 0;
    const counts = ['inputs', 'refusals'].flatMap((f) => [0, 1].map((i) => Number(mirror.offset) + Number(mirror.fields[f]) + i));
    const { emu } = g.s, real = emu.readMem.bind(emu), { hostPass } = g.s;
    let before = counts.map((o) => real(mirror.space, o)), late = 0;
    g.s.hostPass = () => {
        const now = counts.map((o) => real(mirror.space, o)), old = before;
        if (now.join() !== old.join()) late += 1;
        emu.readMem = (space, off) => { const i = space === mirror.space ? counts.indexOf(off) : -1; return i < 0 ? real(space, off) : old[i]; };
        hostPass();
        emu.readMem = real;
        before = now;
    };
    const from = g.steps();
    walk(g.s, 'EEW');
    expect([late > 0, g.steps() - from, g.paid.length]).toEqual([true, 3, 3]);
});

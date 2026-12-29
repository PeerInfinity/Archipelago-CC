/**
 * boxLock + `cheap` hysteresis — the rows (R9 slice P3b, ⚖ 54 (7); trap 735/800).
 *
 * ⛔⛔ THE LOCK'S OWN ROWS RUN IN CHILD PROCESSES, POINTED AT A TEMP CACHE.
 * `BOX_LOCK_DIR` resolves `$XDG_CACHE_HOME` at module load, so a child is the
 * only way to exercise two takers — and it is also the only SAFE way: an
 * in-process test would write the REAL `~/.cache/seedling-box/lock.json` and
 * could steal the lock from a live measurement in another session. That is not
 * a test harness detail, it is the property the lock exists for.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CHEAP_BAND, CHEAP_MS, cheapFor, ciGateCommand } from './standingValues.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
let CACHE;

/** ⛓ Run a snippet against `boxLock.js` in a child with its own cache root. */
function child(code, { env = {}, expectFail = false } = {}) {
    const file = join(CACHE, `snippet-${Math.abs(hash(code))}.mjs`);
    writeFileSync(file, code);
    try {
        const out = execFileSync(process.execPath, [file], {
            cwd: REPO,
            encoding: 'utf8',
            env: { ...process.env, XDG_CACHE_HOME: CACHE, ...env },
        });
        if (expectFail) throw new Error(`expected a refusal, got:\n${out}`);
        return { out, exit: 0 };
    } catch (e) {
        if (typeof e.status !== 'number') throw e;
        return { out: `${e.stdout ?? ''}${e.stderr ?? ''}`, exit: e.status };
    }
}
const hash = (s) => [...s].reduce((a, c) => ((a * 31) + c.charCodeAt(0)) | 0, 7);

const TAKE = (name, kind, extra = '') => `
import { takeBoxLock } from '${join(HERE, 'boxLock.js')}';
takeBoxLock({ name: ${JSON.stringify(name)}, kind: ${JSON.stringify(kind)},
    repo: ${JSON.stringify(REPO)}${extra} });
console.log('TOOK');
`;

beforeAll(() => { CACHE = mkdtempSync(join(tmpdir(), 'p3b-boxlock-')); });
afterAll(() => { rmSync(CACHE, { recursive: true, force: true }); });

describe('the box lock', () => {
    it('takes the box, naming who took it and the head it froze', () => {
        const r = child(TAKE('first', 'measure'));
        expect(r.exit).toBe(0);
        expect(r.out).toMatch(/# box lock: TAKEN by first \(measure, pid \d+\)/);
        expect(r.out).toContain('tracked change(s) frozen');
    });

    /**
     * ⛔ RULE 4 — a holder that EXITS releases. Without this every run would
     * leave a lock behind and the next taker would reclaim-notice forever,
     * which is a lock nobody believes.
     */
    it('releases on exit, so the next taker takes it cleanly', () => {
        child(TAKE('first', 'measure'));
        const r = child(TAKE('second', 'measure'));
        expect(r.out).toMatch(/TAKEN by second/);
        expect(r.out).not.toMatch(/RECLAIMED/);
    });

    /**
     * ⛓⛓⛓ (m5-i) TWO TAKERS — the second REFUSES BY NAME, and the refusal
     * carries everything a human needed the hand-relayed "BOX BUSY" for.
     */
    it('refuses a second taker BY NAME, printing holder / pid / since / head', () => {
        const holder = child(`
import { takeBoxLock } from '${join(HERE, 'boxLock.js')}';
import { execFileSync } from 'node:child_process';
takeBoxLock({ name: 'the-holder', kind: 'browser', repo: ${JSON.stringify(REPO)} });
try {
  execFileSync(process.execPath, ['-e', \`
    process.env.SEEDLING_BOX_LOCK_TOKEN = '';
    const { takeBoxLock } = await import('${join(HERE, 'boxLock.js')}');
    takeBoxLock({ name: 'the-second', kind: 'measure', repo: ${JSON.stringify(REPO)} });
  \`, '--input-type=module'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
     env: { ...process.env, SEEDLING_BOX_LOCK_TOKEN: '' } });
  console.log('⛔ THE SECOND TAKER DID NOT REFUSE');
} catch (e) {
  console.log('SECOND-REFUSED');
  console.log(\`\${e.stdout ?? ''}\${e.stderr ?? ''}\`);
}
`);
        expect(holder.out).toContain('SECOND-REFUSED');
        expect(holder.out).toContain('⛔ THE BOX IS TAKEN');
        expect(holder.out).toMatch(/holder\s+the-holder \(browser\)/);
        expect(holder.out).toMatch(/pid\s+\d+ on /);
        expect(holder.out).toMatch(/since\s+\d{4}-\d\d-\d\dT/);
        expect(holder.out).toMatch(/head\s+[0-9a-f]{40}/);
        /* ⛓ …and it says how to QUEUE, so the refusal is actionable. */
        expect(holder.out).toContain('--wait-for-box=<seconds>');
    });

    /**
     * ⛓⛓⛓ (m5-ii) A KILLED HOLDER IS RECLAIMED, WITH A NOTICE. A lock that
     * outlives its process has to be deleted by hand, which is how a lock
     * becomes a thing people work around.
     */
    it('reclaims a stale lock by `kill -0`, naming whom it reclaimed from', () => {
        const lockFile = join(CACHE, 'seedling-box', 'lock.json');
        child(TAKE('the-dead', 'browser'));
        /* ⛓ …forge a holder whose pid cannot exist (the released file is gone,
         *  so this writes the shape a killed process would have left). */
        writeFileSync(lockFile, `${JSON.stringify({
            token: 'forged', pid: 2 ** 22 - 1, name: 'the-dead', kind: 'browser',
            repo: REPO, hostname: 'x', since: new Date(0).toISOString(),
            frozen: { head: 'x'.repeat(40), tracked: 'y', trackedLines: 0 },
        }, null, 2)}\n`);
        const r = child(TAKE('the-third', 'measure'));
        expect(r.exit).toBe(0);
        expect(r.out).toMatch(/# box lock: RECLAIMED a stale lock from the-dead \(pid \d+/);
        expect(r.out).toContain('that pid no longer exists');
        expect(r.out).toMatch(/TAKEN by the-third/);
    });

    /**
     * ⛔⛔ TRAP 1435 — N TAKERS THAT SEE "FREE" AT ONCE: EXACTLY ONE HOLDS.
     * The take was `writeFileSync` + a re-read of its own token, so two takers
     * that both read "free" each re-read THEIR OWN write and both won (measured
     * 2026-09-26: two `npm test` runs queued behind one holder ran at once).
     * The children spin to one shared instant so they really do race.
     */
    async function raceTakers(n, { waitSec, holdMs }) {
        const { spawn } = await import('node:child_process');
        const log = join(CACHE, `race-${n}-${waitSec}.log`);
        writeFileSync(log, '');
        const start = Date.now() + 1500;
        const code = (i) => `
import { appendFileSync } from 'node:fs';
import { takeBoxLock, releaseBoxLock } from '${join(HERE, 'boxLock.js')}';
while (Date.now() < ${start}) { /* spin to the shared instant */ }
try {
  takeBoxLock({ name: 'racer-${i}', kind: 'measure', repo: ${JSON.stringify(REPO)}, waitSec: ${waitSec}, quiet: true });
} catch (e) { console.log('REFUSED'); process.exit(3); }
appendFileSync(${JSON.stringify(log)}, 'take ${i} ' + process.hrtime.bigint() + '\\n');
const until = Date.now() + ${holdMs};
while (Date.now() < until) { /* hold the box */ }
appendFileSync(${JSON.stringify(log)}, 'release ${i} ' + process.hrtime.bigint() + '\\n');
releaseBoxLock();
console.log('TOOK');
`;
        const exits = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((res) => {
            const file = join(CACHE, `racer-${n}-${waitSec}-${i}.mjs`);
            writeFileSync(file, code(i));
            const c = spawn(process.execPath, [file], { cwd: REPO,
                env: { ...process.env, XDG_CACHE_HOME: CACHE, SEEDLING_BOX_LOCK_TOKEN: '' } });
            let out = '';
            c.stdout.on('data', (d) => { out += d; });
            c.on('exit', (status) => res({ status, out }));
        })));
        const events = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
            .map((l) => { const [what, who, t] = l.split(' '); return { what, who, t: BigInt(t) }; })
            .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
        return { exits, events };
    }

    it('lets exactly ONE of eight simultaneous takers hold the box; the rest refuse', async () => {
        const { exits, events } = await raceTakers(8, { waitSec: 0, holdMs: 1500 });
        expect(exits.filter((e) => e.out.includes('TOOK'))).toHaveLength(1);
        expect(exits.filter((e) => e.out.includes('REFUSED'))).toHaveLength(7);
        expect(events.filter((e) => e.what === 'take')).toHaveLength(1);
    }, 30000);

    it('serialises four QUEUED simultaneous takers — every one takes, no two hold at once', async () => {
        const { exits, events } = await raceTakers(4, { waitSec: 60, holdMs: 400 });
        expect(exits.filter((e) => e.out.includes('TOOK'))).toHaveLength(4);
        /* ⛓ the event stream alternates take/release: never two takes in a row. */
        let held = 0;
        let maxHeld = 0;
        for (const e of events) {
            held += e.what === 'take' ? 1 : -1;
            maxHeld = Math.max(maxHeld, held);
        }
        expect(events).toHaveLength(8);
        expect(maxHeld).toBe(1);
    }, 60000);

    /**
     * ⛓⛓⛓ RULE 3 — a CHILD of the holder passes through. `gates.mjs` takes the
     * box and then spawns twenty-seven gates that each take it; without this
     * every run deadlocks against itself, which is the shape that would have
     * made the whole mechanism get switched off.
     */
    it('lets the holder\'s own child pass through, and says that is what happened', () => {
        const r = child(`
import { takeBoxLock } from '${join(HERE, 'boxLock.js')}';
takeBoxLock({ name: 'the-runner', kind: 'browser', repo: ${JSON.stringify(REPO)} });
const again = takeBoxLock({ name: 'a-gate', kind: 'browser', repo: ${JSON.stringify(REPO)} });
console.log(\`PASSTHROUGH=\${again.passthrough}\`);
`);
        expect(r.exit).toBe(0);
        expect(r.out).toContain('PASSTHROUGH=true');
        expect(r.out).toMatch(/a-gate runs UNDER the-runner \(pid \d+\) — the holder's own child/);
    });

    /**
     * ⛔⛔ TRAP 1338 (the mechanism under trap 1334). The queue loop is
     * synchronous, so a registered release listener could never run while
     * queuing — it only suppressed the default action. Measured before the
     * fix: a SIGTERM'd queued taker lived on, took the box once the holder
     * went, and ran its payload. It must die at the signal and take nothing.
     */
    it('lets a QUEUED taker die on SIGTERM — it never takes the box later', async () => {
        const { spawn } = await import('node:child_process');
        const lockFile = join(CACHE, 'seedling-box', 'lock.json');
        const sleeper = spawn('sleep', ['120'], { stdio: 'ignore' });
        writeFileSync(lockFile, JSON.stringify({ token: 'foreign', pid: sleeper.pid,
            name: 'a-live-holder', kind: 'measure', repo: REPO, hostname: 'x',
            since: new Date().toISOString(), frozen: { head: 'f'.repeat(40) } }));
        const file = join(CACHE, 'queued-taker.mjs');
        writeFileSync(file, `${TAKE('queued', 'browser', ', waitSec: 60')}`);
        const q = spawn(process.execPath, [file], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, XDG_CACHE_HOME: CACHE, SEEDLING_BOX_LOCK_TOKEN: '' } });
        let out = '';
        q.stdout.on('data', (d) => { out += d; });
        const exited = new Promise((res) => q.on('exit', (code, sig) => res(sig)));
        for (let i = 0; i < 150 && !out.includes('BUSY'); i++) await new Promise((r) => setTimeout(r, 100));
        expect(out).toContain('BUSY');
        q.kill('SIGTERM');
        const end = await Promise.race([exited, new Promise((r) => setTimeout(() => r('ALIVE'), 5000))]);
        sleeper.kill();
        expect(end).toBe('SIGTERM');
        await new Promise((r) => setTimeout(r, 2500));
        expect(out).not.toContain('TOOK');
        rmSync(lockFile, { force: true });
    });

    it('refuses an unknown kind rather than recording a word nothing means', () => {
        const r = child(TAKE('odd', 'gpu-ish'), { expectFail: false });
        expect(r.exit).not.toBe(0);
        expect(r.out).toContain('unknown kind');
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ (m5-iii) THE TREE HALF — §44.9 item 5
 * ══════════════════════════════════════════════════════════════════════ */
describe('assertTreeUnmoved', () => {
    it('passes when nothing moved, and refuses BY ROW when the head does', async () => {
        const { assertTreeUnmoved, treeState } = await import('./boxLock.js');
        const frozen = treeState({ repo: REPO });
        expect(() => assertTreeUnmoved({ repo: REPO, frozen, row: 'a row' })).not.toThrow();
        expect(() => assertTreeUnmoved({
            repo: REPO, frozen: { ...frozen, head: '0'.repeat(40) }, row: 'gate: x',
        })).toThrow(/THE TREE MOVED UNDER THIS MEASUREMENT, at row "gate: x"/);
    });

    /**
     * ⛔ AND A TRACKED EDIT IS WHAT IT IS FOR, not a head move — §44.11's
     * `EXIT1` came from an APPEND to a tracked doc at a frozen head.
     */
    it('refuses on a tracked-porcelain move at an UNCHANGED head', async () => {
        const { assertTreeUnmoved, treeState } = await import('./boxLock.js');
        const frozen = treeState({ repo: REPO });
        expect(() => assertTreeUnmoved({
            repo: REPO, frozen: { ...frozen, tracked: 'a-different-digest' }, row: 'row 22',
        })).toThrow(/THE TREE MOVED/);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ (m6) `cheap` HYSTERESIS — trap 735, §44.11
 * ══════════════════════════════════════════════════════════════════════ */
describe('cheapFor', () => {
    it('classifies plainly outside the band', () => {
        expect(cheapFor(1000, undefined)).toEqual({ cheap: true, held: false });
        expect(cheapFor(600000, undefined)).toEqual({ cheap: false, held: false });
        expect(cheapFor(CHEAP_BAND.low - 1, false)).toEqual({ cheap: true, held: false });
        expect(cheapFor(CHEAP_BAND.high + 1, true)).toEqual({ cheap: false, held: false });
    });

    /**
     * ⛓⛓⛓ THE ROW THE TRAP IS ABOUT. `gate: seedling-editor-arm` read 57 502,
     * then 61 470, then 56 475 ms across three writes with its VALUE unchanged
     * at `226/0`. Under the bare threshold that is cheap / not-cheap / cheap —
     * three different published facts about a gate that did not change.
     */
    it('holds `cheap` across 59s -> 61s -> 59s, all three inside the band', () => {
        let cheap = true;
        for (const ms of [59000, 61000, 59000]) {
            const r = cheapFor(ms, cheap);
            cheap = r.cheap;
            expect(cheap).toBe(true);
        }
        /* ⛓ …and the ONE crossing that is real is reported as held, by name. */
        expect(cheapFor(61000, true)).toEqual({ cheap: true, held: true });
        expect(cheapFor(59000, false)).toEqual({ cheap: false, held: true });
    });

    it('reproduces the three measured `seedling-editor-arm` readings as ONE answer', () => {
        let cheap;
        const answers = [];
        for (const ms of [57502, 61470, 56475]) {
            const r = cheapFor(ms, cheap);
            cheap = r.cheap;
            answers.push(cheap);
        }
        expect(answers).toEqual([true, true, true]);
    });

    /** ⛔ A FIRST MEASUREMENT HAS NO STATE — hysteresis is a memory. */
    it('falls back to the bare threshold when there is no previous answer', () => {
        expect(cheapFor(CHEAP_MS - 1, undefined).cheap).toBe(true);
        expect(cheapFor(CHEAP_MS + 1, undefined).cheap).toBe(false);
        expect(cheapFor(CHEAP_MS + 1, undefined).held).toBe(false);
    });

    it('derives its band from the one constant, never a second number', () => {
        expect(CHEAP_BAND.low).toBe(CHEAP_MS * 0.9);
        expect(CHEAP_BAND.high).toBe(CHEAP_MS * 1.1);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE TAKER POPULATION — DERIVED, AND READ BOTH WAYS (⚖ 17)
 * ══════════════════════════════════════════════════════════════════════ */
describe('who takes the box', () => {
    /**
     * ⛔⛔ THE LINT IS TWO-DIRECTIONAL ON PURPOSE. "Every browser gate has the
     * preamble" alone is satisfied by putting it in ALL of them, and a headless
     * gate that took the box would queue a 0.4-second row behind a forty-minute
     * one — which is exactly how a lock earns the reputation that gets it
     * switched off. The set has to be EXACT, so the complement is asserted too.
     */
    it('is exactly the machine drivers — every one carries the preamble', async () => {
        const { boxLockTakers, BOX_LOCK_PREAMBLE_MARK } = await import('./boxLock.js');
        const { expected } = await boxLockTakers({ repo: REPO });
        const missing = expected.filter(({ file }) =>
            !readFileSync(join(HERE, file), 'utf8').includes(BOX_LOCK_PREAMBLE_MARK));
        expect(missing.map((m) => m.file)).toEqual([]);
        expect(expected.length).toBeGreaterThan(20);
    });

    /**
     * ⛓⛓⛓ …AND THE POPULATION IS THE WHOLE DIRECTORY, NOT THE `check-*` NAMES
     * (R9 slice 12j, ⚖ 62). This row is the one that would have caught the
     * defect: P3b derived the takers from `gateRoster`, so a 142-minute
     * `--win` differential took no lock at all. It asserts that the taker set
     * reaches instruments whose names are NOT `check-*`, which is the whole
     * content of the fix.
     */
    it('reaches instruments that are not gates at all', async () => {
        const { boxLockTakers } = await import('./boxLock.js');
        const { expected } = await boxLockTakers({ repo: REPO });
        const nonGates = expected.filter(({ file }) => !/^check-/.test(file));
        expect(nonGates.length).toBeGreaterThan(0);
        /* ⛓ the longest GPU row in the campaign, by name. */
        expect(expected.map((e) => e.file))
            .toContain('check-seedling-bot-differential.mjs');
    });

    it('and NO headless instrument carries it', async () => {
        const { boxLockTakers, BOX_LOCK_PREAMBLE_MARK, BOX_LOCK_HOLDERS } =
            await import('./boxLock.js');
        const { machineDrivers } = await import('./gateRoster.js');
        const drivers = new Set(machineDrivers({ repo: REPO }).map((d) => d.file));
        const headless = readdirSync(join(HERE))
            .filter((f) => /\.mjs$/.test(f))
            .filter((f) => !drivers.has(f) && !BOX_LOCK_HOLDERS.includes(f));
        expect(headless.length).toBeGreaterThan(0);
        const wrong = headless.filter((f) =>
            readFileSync(join(HERE, f), 'utf8').includes(BOX_LOCK_PREAMBLE_MARK));
        expect(wrong).toEqual([]);
    });

    /**
     * ⛓⛓⛓ AND THE FOUR CONDITIONAL TAKERS ARE DECLARED, NOT DISCOVERED. Each
     * CAN drive the machine and each has a headless arm that is a standing
     * identity row, so its preamble sits behind the run's own argv predicate.
     * ⛔ The row exists because "carries the mark" cannot tell a top-level
     * take from a guarded one, and a guard nobody declared is a taker that
     * silently stopped taking.
     */
    it('takes conditionally exactly where a headless arm would have been queued', () => {
        /**
         * ⛓⛓ R9 SLICE P4a — **`plan-seedling-r7-ends-meet.mjs` JOINS THEM, AND
         * `--segments` IS WHY.** ⚖ 62's rule one level in: `--segments` prints
         * one JSON line about which tapes a producer emits and drives nothing,
         * yet it took the real box on three producers — so a 1.4-second
         * metadata query could queue behind a 142-minute drive, which is the
         * second-direction failure the conditional takers exist to prevent. It
         * also made `rerecordCampaign.test.js` load-flaky, since that file
         * spawns `--segments` on several producers in one run.
         *
         * ⛔ AND THE DETECTOR IS "NOT AT COLUMN ZERO", not a one-line shape.
         * The first cut matched `^if \(.+\) takeBoxLockOrExit\(` and went red the
         * moment a guard grew a brace block — a detector that reads a
         * REFORMATTING as a defect. What makes a take unguarded is that it is a
         * TOP-LEVEL statement, and that is what column zero means here.
         *
         * ⛓⛓ R9 SLICE SG1 — **AND A TOP-LEVEL TAKE MAY BIND ITS RETURN VALUE.**
         * `takeBoxLockOrExit` returns `{ passthrough }`, which is how a gate
         * learns it is running UNDER a battery (⚖ 71 (a)); the first gate to
         * read it wrote `const BOX = takeBoxLockOrExit(…)` and this row filed
         * it as a CONDITIONAL taker — the same reformatting-as-a-defect failure
         * one paragraph up, arriving from the other side. `const <name> =` is
         * still column zero and still unconditional; a `let`, an `if`, or any
         * indentation is not.
         */
        /**
         * ⛓⛓ PROCGEN VERIFY-TIER V2 — **AND A SECOND REASON TO GUARD ONE: THE
         * IMPORT DOOR.** The five above sit behind their run's own argv
         * predicate, so a metadata query does not queue behind a drive. These
         * two sit behind `isEntryPoint(import.meta.url)` instead, because
         * `check-procgen-help.mjs`'s IMPORT door caught them taking the REAL
         * box on a bare `await import()` — which is what a vitest file
         * importing anything from this directory does. Same mechanism, other
         * cause; and the row's own warning about reading a REFORMATTING as a
         * defect applies to a MOVE into `main()` exactly as it did to a brace
         * block and to a bound return value. What both lists share is the
         * thing this row actually protects: a guard nobody declared is a taker
         * that silently stopped taking. (Seedling-pipeline T2 adds
         * `check-seedling-spiral-room-play.mjs` for the same import-door reason,
         * and T3 its sphere-growth sibling `check-seedling-sphere-room-play.mjs`;
         * seedling generated G2 the generated-room gate
         * `check-seedling-generated-room-play.mjs`, and G3 its sphere-leaf
         * sibling `check-seedling-generated-leaf-play.mjs`; G4 the host-enforced
         * gate `check-seedling-generated-host-play.mjs`; G6 its real-room
         * sibling `check-seedling-atlas-host-play.mjs`; G7 the real room's own
         * location, `check-seedling-atlas-location-play.mjs`; swim T1 the
         * water-gated generated room, `check-seedling-generated-swim-play.mjs`;
         * concept library T4 the joined concept world, `check-concept-trial-play.mjs`;
         * content sets R3 its theme-world arm, `check-meta-trial-play.mjs` (the same gate on `meta_trial`);
         * nes-maze-rom S4 the maze-only concept world, `check-concept-maze-play.mjs`;
         * solver-walk W0 the wasm host-tape probe, `probe-seedling-wasm-host-tape.mjs`, and
         * W1 its arrival → staging → solve sibling, `probe-seedling-wasm-arrival-solve.mjs`;
         * W2 the wasm PlaybackController's witness, `probe-seedling-wasm-playback.mjs`;
         * WG its generated-rooms sibling, `probe-seedling-wasm-generated-playback.mjs`;
         * W4 the arrival-composites witness, `probe-seedling-wasm-arrival-composites.mjs`;
         * W5 the level-0 (overworld hub) witness, `probe-seedling-wasm-level0.mjs`; fidelity F2 its two
         * game witnesses, `probe-seedling-f2-apitem.mjs` and `probe-seedling-f2-boundary.mjs`; W7 the
         * held-room / continuation witness, `probe-seedling-wasm-continuation.mjs`;
         * procgen-tooling-fixes the atlas maze gate, `check-seedling-atlas-maze.mjs`,
         * whose take guards on BOTH reasons: `--no-browser` and the import door;
         * W8 the cold-start adoption probe + witness, `probe-seedling-wasm-adopt.mjs`; fidelity F6
         * its re-entry witness, `probe-seedling-f6-reentry.mjs`; fidelity F7 the L16 rope re-entry
         * witness, `probe-seedling-f7-reentry.mjs`; fidelity STEP-OFF the arrival-on-a-door
         * witness, `probe-seedling-stepoff.mjs`; fidelity BURN the burn-write bracket,
         * `probe-seedling-burn-write.mjs`;
         * §5.16 the vanilla arm's map witness, `probe-seedling-wasm-vanilla-map.mjs`;
         * §5.17 the logical sub-region links witness, `probe-seedling-wasm-logical-links.mjs`;
         * seedling-wasm-leak L4 the since-begin witness, `probe-seedling-since-begin.mjs`;
         * fidelity MOONROCK the delivered-set witness, `probe-seedling-moonrock.mjs`;
         * fidelity DESCENT the fall-onto-a-door witness, `probe-seedling-descent.mjs`;
         * the mid-room replan witness, `probe-seedling-wasm-midroom-replan.mjs`;
         * fidelity DASH the sword's hit-test window witness, `probe-seedling-dash-window.mjs`;
         * RESTART the Menu panel's Restart warp witness, `probe-seedling-restart-warp.mjs`;
         * fidelity SLOTS the slot-array-is-session-state witness, `probe-seedling-slot-order.mjs`;
         * fidelity TERRAIN the held per-tick contact compare, `probe-seedling-contact-divergence.mjs`;
         * fidelity AXE the spinning axe's update-count witness, `probe-seedling-axe-phase.mjs`;
         * fidelity ARRIVAL the arrival-inside-a-solid witness, `probe-seedling-arrival-solid.mjs`;
         * RETURN TO MENU the Playback Bot's Restart-route witness, `probe-seedling-restart-route.mjs`;
         * WAVE-6 CONSUMER Restart keeps the held items, `probe-seedling-restart-held-items.mjs`, and the
         * arrival-inside-a-solid escape, `probe-seedling-arrival-escape.mjs`;
         * OBSTACLE EVENTS the break-before-first-use witness, `probe-seedling-obstacle-events.mjs`;
         * RULES game-truth-gaps the lethal-landing witness, `probe-seedling-lethal-landings.mjs`, and L57's
         * death-spawned mouth, `probe-seedling-tentacle-mouth.mjs`;
         * RULES lock-events the BossLock latch witness, `probe-seedling-bosslock-latch.mjs`;
         * RULES rocklock-pocket the encounter-lock latch witness, `probe-seedling-encounter-latch.mjs`;
         * RULES l60-l71-killlock the kill-lock arms witness, `probe-seedling-killlock-arms.mjs`;
         * the persistence-vs-reuse-path matrix, `probe-seedling-persistence-rebuild.mjs`;
         * LOOP RESTART the loop-mode Restart's first-move witness, `probe-seedling-loop-restart.mjs`;
         * fidelity CLEARTAG the clear-tag goal's write witness, `probe-seedling-cleartag.mjs`;
         * fidelity LADDER2 the grenade / lava chain / beam tower clock witness,
         * `probe-seedling-ladder2-phase.mjs`;
         * seedling-js-l107-investigate the L107 lane walk on the game, `probe-seedling-l107-lane.mjs`;
         * fidelity BOBSOLDIER the body-per-tick witness, `probe-seedling-bobsoldier-mobiles.mjs`;
         * fidelity WALLFLYER the body-and-death witness, `probe-seedling-wallflyer-mobiles.mjs`;
         * fidelity STATICLADDER the DarkTrap light-death witness, `probe-seedling-darktrap-mobiles.mjs`, and the
         * class-parametric chaser witness (K2's lavarunner), `probe-seedling-chaser-mobiles.mjs`;
         * fidelity LIGHTS the L69 Lights fight's witness (the intro, the fliers, the shots, the report),
         * `probe-seedling-lights.mjs`;
         * fidelity L1516 L15's chest probe line (the edge column the game keeps Solid, the inner control),
         * `probe-seedling-l15-chest-line.mjs`;
         * fidelity L1516 L16's enclosed pit entered across a corner (and the solver's leg-206 solve),
         * `probe-seedling-l16-corner-pit.mjs`;
         * fidelity YETI the Yeti's talk and L58's tag-1 door (talk, control, shut, revisit), `probe-seedling-yeti.mjs`;
         * hammer-phase C1 the static sword-kill witness, `probe-seedling-static-sword-mobiles.mjs`;
         * RULES l38-button-event the cross-room ButtonRoom write witness, `probe-seedling-cross-room-button.mjs`;
         * fidelity ENCOUNTERS2 the encounter per-tick witness, `probe-seedling-encounter-ticks.mjs`;
         * fidelity ENCOUNTERS2 the encounter per-tick witness, `probe-seedling-encounter-ticks.mjs`
         * and fidelity WAND the wand-shot / MagicalLock witness, `probe-seedling-wand-mobiles.mjs`;
         * RULES l37-fallrock-patch the delivered set's open L37 ↔ L38 corridor, `probe-seedling-l37-fallrock.mjs`;
         * RULES rock-remove the delivered set's open L74 / L39 / L29 rock rooms, `probe-seedling-rock-remove.mjs`;
         * RULES l32-rock-move the delivered set's moved L32 Bob-arena rock (walk-out without Fire, the pit with it), `probe-seedling-l32-rock-move.mjs`;
         * RULES block-path L15's lock held by the block (Sword), shut without a weapon, the diagonal button, the swim, `probe-seedling-l15-block-path.mjs`;
         * RULES rope-events the rope cuts: L16's from the L15 side, L28's rock holding its lock on a later visit (+ the controls), `probe-seedling-rope-events.mjs`;
         * RULES rules-l39 L39's pulser (armed by the cut) and rope run, and L43's open doorway after the Wand, `probe-seedling-l39-pulser.mjs`;
         * ER E5 the entrance retarget's witness (shuffled stairs walked on the delivered rooms), `probe-seedling-wasm-er-retarget.mjs`;
         * fidelity BOMBPUSHER the lobber/Bomb witness, `probe-seedling-bombpusher.mjs` (its `--reuse` arm runs no browser);
         * fidelity BOMBBLAST the blast-on-a-body witness, `probe-seedling-bomb-blast-body.mjs` (its `--reuse` arm, likewise);
         * ci-skip-rules RULE 3 the full-tier differential, `check-seedling-bot-differential.mjs`, whose
         * `--tier-key` reads files and drives nothing — the CI plan job asks it before any shard;
         * seedling-js IMPORT GUARD five browser probes the full `check-procgen-help.mjs` failed on the
         * import door, whose work (the take included) moved into `main()`: `probe-seedling-hold.mjs`,
         * `probe-seedling-pushblock-weapon.mjs`, `probe-seedling-u15-turret-mobiles.mjs`,
         * `probe-seedling-u7-puncher-mobiles.mjs` and `probe-seedling-u9-shield-mobiles.mjs`;
         * fidelity ROPE the `rope` verb's plans on the game, `probe-seedling-rope-verb.mjs`;
         * fidelity ROPESTANCE its spear and fire plans, `probe-seedling-rope-stance.mjs`;
         * fidelity DRILL the mixed-room drill witnesses, `probe-seedling-drill-mixed.mjs`; fidelity MASKS the swing-line
         * witnesses, `probe-seedling-mask-lines.mjs`; fidelity DRILLKILL the drill-kill witnesses,
         * `probe-seedling-drill-kill.mjs`;
         * fidelity SKINSWING the art-stand swing witnesses,
         * `probe-seedling-skin-swing.mjs`;
         * fidelity TIMEDPASS the timed-pass witnesses, `probe-seedling-timed-pass.mjs`; tile-l19-bosskey L19's boss key under
         * the ShieldBoss body, with and without the sword, `probe-seedling-l19-bosskey.mjs`;
         * fidelity PITPORT the doors on a Pit tile (L43, L100, L58 live and shut), `probe-seedling-pit-doors.mjs`;
         * fidelity SEARCHGAPS L41's crusher bait on the game, `probe-seedling-crusher-press.mjs`;
         * fidelity FIREPUSH the L40 pulser-shove witness, `probe-seedling-fire-push.mjs`;
         * fidelity FIREMOVE the L41 fire-route witness, `probe-seedling-fire-move.mjs`;
         * fidelity CORPSEBUMP the block/corpse sweep and corpse-weigh witnesses, `probe-seedling-corpse-bump.mjs`;
         * fidelity TURRETCIRCLE the L40 circling-kill and shield witnesses, `probe-seedling-turret-circle.mjs`;
         * fidelity FROZENPRESS the L40 press-in-a-freeze witnesses, `probe-seedling-frozen-press.mjs`;
         * fidelity CEREMONY126 L64's Ghostspear ceremony witnesses (the solved step, a lost press), `probe-seedling-ceremony126.mjs`;
         * fidelity KNOCKBACK376 the L40 rock-cell witnesses (a plain swing, a dash), `probe-seedling-rock-gone.mjs`;
         * fidelity TURRETSNAP the L40 live turret's snapped-body contact witnesses, `probe-seedling-turret-snap.mjs`;
         * rules-l55-waterfall L52's pools into L55, with and without the Feather, `probe-seedling-l55-waterfall.mjs`;
         * rules-l0-tighter-probe L0's lake to the L89 door, past the house and up the falls, `probe-seedling-l0-tighter.mjs`;
         * fidelity L39SHAFT the three-block shaft's witnesses (the scripted solution, the solver's plan), `probe-seedling-l39-shaft.mjs`;
         * fidelity L39PHANTOM a Pulser's kill of `spinner@112,88`, its fade and its removal, `probe-seedling-l39-pulser-kill.mjs`;
         * fidelity L40BK2 L40's Boss Key 2 chain from inside the lock room, `probe-seedling-l40bk2.mjs`;
         * rules-l66-l57-probe L66's door into Dungeon 6 under the off-grid Yellow-Key lock, `probe-seedling-l66-door.mjs`;
         * rules-collider-mismatch the six sealed-with-room cells on the game (moonrockpile, snowhill notch, ice turrets), `probe-seedling-collider-cells.mjs`;
         * tile-primitives-pixelmask-l86 L93's door into L98 up the waterfall, with and without the Feather, `probe-seedling-l93-door.mjs`;
         * fidelity CHESTSEAL L15's chest removed by `checkBySeal()` (sixteen seals) and its one-seal control, `probe-seedling-chestseal.mjs`;
         * fidelity L40LATCH L40's S-door latch under the BobSoldier (the still holder, the orbit chain), `probe-seedling-l40latch.mjs`;
         * rules-l63-darktrap-probe L63's darktraps over the two L65 arrivals, their poles and flags, `probe-seedling-l63-darktrap.mjs`;
         * the same slice's L65 and L101 in-room darktraps and the sides their poles are lit from, `probe-seedling-inroom-darktraps.mjs`;
         * tile-primitives-whole-game-tools L3's water door into L111, without and with the Conch, `probe-seedling-l3-water-door.mjs`;
         * rules-l12-bosslock-probe L12's sealed bosslock@112,192 and the stacked key + wand doors into L83, `probe-seedling-l12-bosslock.mjs`;
         * fidelity L40BK2B L40's BobSoldier in its notch above the corridor (the shipped and the projected orbit), `probe-seedling-l40bk2b.mjs`;
         * rules-oneway-event-census L82's boss rock (top entry, the L71 pit pocket shut and its lock exit) and L43's apitem wand, `probe-seedling-oneway-census.mjs`;
         * rules-l89-waterfall-probe L89's teleporter to L91 atop the waterfall, Swim-only and with the Feather, `probe-seedling-l89-waterfall.mjs`;
         * rules-ghostsword-probe the Ghost Sword Fusion with and without the Spear and the Sword (rock, pole, spear block), `probe-seedling-ghostsword-items.mjs`;
         * rules-weapon-reach-census the Spear thrust vs the Ghost Sword swing at the census's pole stances, `probe-seedling-weapon-reach.mjs`;
         * rules-l63-pole-crossings L63's spear block against its DarkTrap, `probe-seedling-l63-spear-block.mjs`;
         * rules-block-stoppers L65's spear block against its Bob (alive, and killed first), `probe-seedling-l65-bob-block.mjs`;
         * rules-l16-holder-enemies L16's walk-in block against its Bobs on the way to the button, `probe-seedling-l16-holder-bobs.mjs`;
         * tile-primitives-sphere-order-10 L78's LavaTraps on one step into two discs (the disc entered first wins), `probe-seedling-l78-pull-order.mjs`;
         * hammer-phase GHOSTROPE the ghost sword's rope cut on the game, `probe-seedling-ghost-rope.mjs`;
         * rules-er-c1-c3-witness three shuffled-world landings the solver refuses (L12's chest, L22 swordless, L40's pit), `probe-seedling-er-landings.mjs`;
         * fidelity FIRESPINNER a Fire press reaching a spinner (L39) on the game, `probe-seedling-fire-spinner.mjs`;
         * fidelity ROCKFIRE a Fire press reaching a BreakableRock (L40, L101) on the game, `probe-seedling-rock-fire.mjs`;
         * rules-no-hit-l22 the no-hit crossings of the wallflyer rooms, per door pair and item arm, `probe-seedling-wallflyer-nohit.mjs`;
         * fidelity FIREBREAK the solver's Fire break (a run with Fire and no Sword, L0) on the game, `probe-seedling-fire-break.mjs`;
         * fidelity ROCKBUTTON L28's landed rock on its button (the walk, its control, the live fall) on the game, `probe-seedling-rock-button.mjs`.)
         */
        const guarded = ['derive-seedling-tick0.mjs', 'plan-seedling-r7-ends-meet.mjs',
            'solve-seedling-r8-d2-chain.mjs', 'solve-seedling-r8-tail.mjs',
            'solve-seedling-r9-campaign.mjs',
            'measure-apworld-raw-view.mjs', 'shot-loaded-composite-map.mjs',
            'check-seedling-spiral-room-play.mjs', 'check-seedling-sphere-room-play.mjs',
            'check-seedling-generated-room-play.mjs', 'check-seedling-generated-leaf-play.mjs',
            'check-seedling-generated-host-play.mjs', 'check-seedling-atlas-host-play.mjs',
            'check-seedling-atlas-location-play.mjs', 'check-seedling-generated-swim-play.mjs',
            'check-concept-trial-play.mjs', 'check-meta-trial-play.mjs', 'check-concept-maze-play.mjs',
            'probe-seedling-wasm-host-tape.mjs', 'probe-seedling-wasm-arrival-solve.mjs',
            'probe-seedling-wasm-playback.mjs', 'probe-seedling-wasm-generated-playback.mjs',
            'probe-seedling-wasm-arrival-composites.mjs', 'probe-seedling-wasm-level0.mjs',
            'probe-seedling-f2-apitem.mjs', 'probe-seedling-f2-boundary.mjs',
            'probe-seedling-wasm-continuation.mjs', 'check-seedling-atlas-maze.mjs',
            'probe-seedling-wasm-adopt.mjs', 'probe-seedling-f6-reentry.mjs', 'probe-seedling-wasm-vanilla-map.mjs', 'probe-seedling-wasm-logical-links.mjs',
            'probe-seedling-since-begin.mjs', 'probe-seedling-f7-reentry.mjs',
            'probe-seedling-stepoff.mjs', 'probe-seedling-burn-write.mjs', 'probe-seedling-moonrock.mjs',
            'probe-seedling-descent.mjs', 'probe-seedling-wasm-midroom-replan.mjs', 'probe-seedling-dash-window.mjs',
            'probe-seedling-restart-warp.mjs', 'probe-seedling-divergence-sweep.mjs', 'probe-seedling-slot-order.mjs',
            'probe-seedling-contact-divergence.mjs', 'probe-seedling-axe-phase.mjs', 'probe-seedling-arrival-solid.mjs',
            'probe-seedling-restart-route.mjs', 'probe-seedling-walk-order.mjs', 'probe-seedling-restart-held-items.mjs', 'probe-seedling-arrival-escape.mjs',
            'probe-seedling-obstacle-events.mjs', 'probe-seedling-lethal-landings.mjs', 'probe-seedling-tentacle-mouth.mjs', 'probe-seedling-loop-restart.mjs', 'probe-seedling-bosslock-latch.mjs', 'probe-seedling-encounter-latch.mjs', 'probe-seedling-killlock-arms.mjs', 'probe-seedling-persistence-rebuild.mjs', 'probe-seedling-killlock.mjs', 'probe-seedling-iceturret-spear.mjs', 'probe-seedling-cleartag.mjs', 'probe-seedling-ladder2-phase.mjs', 'probe-seedling-l107-lane.mjs', 'probe-seedling-bobsoldier-mobiles.mjs', 'probe-seedling-wallflyer-mobiles.mjs', 'probe-seedling-darktrap-mobiles.mjs', 'probe-seedling-chaser-mobiles.mjs', 'probe-seedling-static-sword-mobiles.mjs', 'probe-seedling-cross-room-button.mjs',
            'probe-seedling-encounter-ticks.mjs',
            'probe-seedling-wand-mobiles.mjs', 'probe-seedling-l37-fallrock.mjs', 'probe-seedling-rock-remove.mjs', 'probe-seedling-l32-rock-move.mjs', 'probe-seedling-l15-block-path.mjs', 'probe-seedling-leveltiles.mjs',
            'probe-seedling-rope-events.mjs', 'probe-seedling-l39-pulser.mjs', 'probe-seedling-wasm-er-retarget.mjs',
            'probe-seedling-bombpusher.mjs', 'probe-seedling-staged-hits.mjs', 'probe-seedling-seal-delivery.mjs',
            'probe-seedling-bomb-blast-body.mjs',
            'probe-seedling-lights.mjs',
            'probe-seedling-l15-chest-line.mjs', 'probe-seedling-l16-corner-pit.mjs',
            'check-seedling-bot-differential.mjs',
            'probe-seedling-hold.mjs', 'probe-seedling-pushblock-weapon.mjs', 'probe-seedling-u15-turret-mobiles.mjs',
            'probe-seedling-u7-puncher-mobiles.mjs', 'probe-seedling-u9-shield-mobiles.mjs',
            'probe-seedling-bosskills.mjs',
            'probe-seedling-rope-verb.mjs', 'probe-seedling-rope-stance.mjs', 'probe-seedling-drill-mixed.mjs',
            'probe-seedling-yeti.mjs',
            'probe-seedling-mask-lines.mjs',
            'probe-seedling-spearrect.mjs', 'probe-seedling-drill-kill.mjs',
            'probe-seedling-skin-swing.mjs',
            'probe-seedling-timed-pass.mjs',
            'probe-seedling-l19-bosskey.mjs',
            'probe-seedling-pit-doors.mjs',
            'probe-seedling-crusher-press.mjs',
            'probe-seedling-fire-push.mjs',
            'probe-seedling-fire-move.mjs',
            'probe-seedling-corpse-bump.mjs',
            'probe-seedling-turret-circle.mjs',
            'probe-seedling-frozen-press.mjs',
            'probe-seedling-ceremony126.mjs',
            'probe-seedling-l25-apitem.mjs',
            'probe-seedling-rock-gone.mjs',
            'probe-seedling-l55-waterfall.mjs',
            'probe-seedling-l0-tighter.mjs',
            'probe-seedling-shake-exact.mjs',
            'probe-seedling-l39-shaft.mjs',
            'probe-seedling-l39-pulser-kill.mjs',
            'probe-seedling-l40bk2.mjs',
            'probe-seedling-l66-door.mjs',
            'probe-seedling-collider-cells.mjs',
            'probe-seedling-l93-door.mjs',
            'probe-seedling-chestseal.mjs',
            'probe-seedling-l40latch.mjs',
            'probe-seedling-l63-darktrap.mjs',
            'probe-seedling-inroom-darktraps.mjs',
            'probe-seedling-l3-water-door.mjs',
            'probe-seedling-l12-bosslock.mjs',
            'probe-seedling-l40bk2b.mjs',
            'probe-seedling-oneway-census.mjs',
            'probe-seedling-l89-waterfall.mjs',
            'probe-seedling-ghostsword-items.mjs',
            'probe-seedling-weapon-reach.mjs',
            'probe-seedling-l63-spear-block.mjs',
            'probe-seedling-l65-bob-block.mjs',
            // rules-l16-holder-enemies: L16's walk-in block against its Bobs on the way to the button (import door: `isEntryPoint` → main())
            'probe-seedling-l16-holder-bobs.mjs',
            'probe-seedling-l78-pull-order.mjs',
            'probe-seedling-ghost-rope.mjs',
            // seedling-js-mobile-polish: the phone-viewport fit witness (import door: `isEntryPoint` → main())
            'probe-seedling-mobile-fit.mjs',
            // seedling-js-inventory-menu: the V menu's game witness (import door: `isEntryPoint` → main())
            'probe-seedling-inventory-menu.mjs',
            // fidelity L12DOORS: the solver's L12 → L83 plans on the game (import door: `isEntryPoint` → main())
            'probe-seedling-l12doors.mjs',
            // fidelity TURRETSNAP: which box of L40's live ice turret the game touches (import door: `isEntryPoint` → main())
            'probe-seedling-turret-snap.mjs',
            // fidelity SECUSE: the X+C tick's game witness (import door: `isEntryPoint` → main())
            'probe-seedling-secondary-use.mjs',
            // fidelity FIRESPINNER: a Fire press reaching a spinner on the game (import door: `isEntryPoint` → main())
            'probe-seedling-fire-spinner.mjs',
            // fidelity ROCKFIRE: a Fire press reaching a BreakableRock on the game (import door: `isEntryPoint` → main())
            'probe-seedling-rock-fire.mjs',
            // fidelity ROCKLEAVE: a room left during a rock's break animation (import door: `isEntryPoint` → main())
            'probe-seedling-rock-leave.mjs',
            // fidelity FIREBREAK: the solver's Fire break on the game (import door: `isEntryPoint` → main())
            'probe-seedling-fire-break.mjs',
            // fidelity ROCKBUTTON: L28's rock on its button on the game (import door: `isEntryPoint` → main())
            'probe-seedling-rock-button.mjs',
            // seedling-solve-recorder: the solve recording page's check (import door: `isEntryPoint` → main())
            'check-solve-recording-page.mjs',
            // seedling-lab-static-art: the lab page's art row (import door: `isEntryPoint` → main())
            'check-seedling-lab-art.mjs',
            // seedling-lab-load-in-js: the lab page's ▶ load in JS row (import door: `isEntryPoint` → main())
            'check-seedling-lab-load-in-js.mjs',
            // seedling-editor-e1: the lab editor's everyday-editing row (import door: `isEntryPoint` → main())
            'check-seedling-editor-e1.mjs',
            // seedling-editor-e2: the lab editor's entity-links row (import door: `isEntryPoint` → main())
            'check-seedling-editor-e2.mjs',
            // seedling-editor-e3: the lab editor's world-map row (import door: `isEntryPoint` → main())
            'check-seedling-editor-e3.mjs',
            // maze-world-map: the maze lab's set-arm map row (import door: `isEntryPoint` → main())
            'check-maze-world-map.mjs',
            // seedling-js-tape-bridge: one tape on the JS core and the wasm game, drains diffed (import door: `isEntryPoint` → main())
            'probe-seedling-js-vs-wasm-tape.mjs',
            // cloudberry P2a: the embed gate and the pack maker (import door: `isEntryPoint` → main())
            'check-cloudberry-embed.mjs',
            'make-demo-cloudberry-pack.mjs',
            // cloudberry P2b: the sphere gate (generation + Generate.py + play), same door
            'check-cloudberry-sphere.mjs',
            // cloudberry P3a: the touch-↑ probe (real pointer taps at the doors), same door
            'probe-cloudberry-touch-up.mjs',
            // cloudberry P7a: the status-strip probe (shots at desktop and phone width), same door
            'probe-cloudberry-status-strip.mjs',
            // rules-certifier-tail: L3's water door and L25's apitem on the game (import door: `isEntryPoint` → main())
            'probe-seedling-certifier-tail.mjs',
            // hammer CHEST-INCIDENTAL: two chests opened on one visit, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-chest-incidental.mjs',
            // fidelity DRILLWATER: the drill-drowns-in-water witnesses (import door: `isEntryPoint` → main())
            'probe-seedling-drill-water.mjs',
            // rules-no-hit-l22: the wallflyer rooms' no-hit crossings on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wallflyer-nohit.mjs',
            // fidelity BOBIFRAME: L40's bob under the Chest ← L39 plans, the spinner wall (import door: `isEntryPoint` → main())
            'probe-seedling-bobiframe.mjs',
            // rules-er-c1-c3-witness: three shuffled-world landings on the game (import door: `isEntryPoint` → main())
            'probe-seedling-er-landings.mjs',
            // tile-rules-automation-r-a5: L40's flag-12 wand lock shut / open on the game and the model (import door: `isEntryPoint` → main())
            'probe-seedling-l40-flag12-lock.mjs',
            // rules-landing-contact-census: every landing inside an enemy's contact reach, booted on the game (import door: `isEntryPoint` → main())
            'probe-seedling-landing-contact.mjs',
            // lab document library B3: the Seedling lab's save points, reload, Recent sets, two tabs (import door: `isEntryPoint` → main())
            'check-seedling-lab-library.mjs',
            // seedling-fidelity-apchest: the p4h AP chest witness (import door: `isEntryPoint` → main())
            'probe-seedling-apchest.mjs',
            // fidelity WANDTRAPBODIES: a wand shot at a darktrap or a placed grenade, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wandtrapbodies.mjs',
            // fidelity WANDENEMYBODIES: a wand shot at the six Enemy classes, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wandenemybodies.mjs',
            // tile-l80-armed-start: L80's LavaTrap armed on a fresh start at (4,8), on the game (import door: `isEntryPoint` → main())
            'probe-seedling-l80-armed-start.mjs',
            // fidelity WANDSWINGDRILL: a wand/fire press during a swing and a drill's first-tick line, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wandswingdrill.mjs',
            // fidelity WANDKILL: the plain wand's kill of the six Enemy classes, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wandkill.mjs',
            // fidelity WANDKILLBLAST: the wand kill's Explosion — its player half and a staged second body, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wandkillblast.mjs',
            // fidelity WANDCHASERKILL: the wand kill of the six non-Bulb bridged chasers, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-wandchaserkill.mjs',
            // fidelity CRUSHERJAM: the L107 jam, unjam and control witnesses, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-crusherjam.mjs',
            // fidelity GRENADECOUNT: when a kill lock opens beside a placed grenade, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-grenadecount.mjs',
            // fidelity PULSERSEAL: a Pulser through a seal piece's dead frames and its control, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-pulserseal.mjs',
            // fidelity PULSERFORECAST: a pulser whose button the player has left, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-pulserforecast.mjs',
            // fidelity CEILINGFALL: a hit during a fall from the ceiling, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-ceilingfall.mjs',
            // fidelity SUITRECORD: the Dark Suit's contacts and their controls, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-suitrecord.mjs',
            // fidelity TOTEMRESTART: where a death in the Totem Boss's room restarts the player, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-totem-restart.mjs',
            // fidelity PODTRAP: a sand trap against a pushed block and a closing pod, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-podtrap.mjs',
            // fidelity ARROWLAG: an arrow trap whose button a pushed block presses and releases, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-arrow-lag.mjs',
            // fidelity FREEZE: what moves while the game is frozen, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-freezegroup.mjs',
            // hammer ROCK-EQUIP: the blade taken to a rock with another item in hand, on the game (import door: `isEntryPoint` → main())
            'probe-seedling-rock-equip.mjs',
            // playthrough-results1: the whole Seedling maze game by the bot (import door: `isEntryPoint` → main())
            'play-seedling-maze-whole-game.mjs'];
        const isGuarded = (f) => {
            const text = readFileSync(join(HERE, f), 'utf8');
            return text.includes('takeBoxLockOrExit(')
                && !/^(?:const [A-Za-z_$][\w$]* = )?takeBoxLockOrExit\(/m.test(text);
        };
        expect(guarded.filter((f) => !isGuarded(f))).toEqual([]);
        /* ⛔ …and nobody ELSE guards one, which is the second direction. */
        const others = readdirSync(HERE)
            .filter((f) => /\.mjs$/.test(f) && !guarded.includes(f))
            .filter(isGuarded);
        expect(others).toEqual([]);
    });

    /**
     * ⛓ THE HOLDERS ARE NAMED RATHER THAN DERIVED — none of them drives the
     * machine itself, so no derivation over what a file drives can reach one.
     * What makes the naming honest is that the name is CHECKED: a holder
     * listed without a lock would be a finding, not documentation.
     */
    it('and each named holder really does take the lock', async () => {
        const { boxLockTakers, boxLockHolderPath } = await import('./boxLock.js');
        const { runners } = await boxLockTakers({ repo: REPO });
        /* ⛓ BOX PROTOCOL P0: the `npm test` runner is one of them. */
        expect(runners).toContain('scripts/test/run-tests.js');
        for (const file of runners) {
            const path = boxLockHolderPath(file, { repo: REPO });
            const src = readFileSync(path, 'utf8');
            /* ⛓ …its own text, or a `./` module it imports (one hop): the
             *  `npm test` runner's take lives in `testRunBox.js`. */
            const hop = [...src.matchAll(/from '(\.\/[^']+)'/g)]
                .map((m) => readFileSync(join(dirname(path), m[1]), 'utf8'));
            const takes = [src, ...hop].some((t) => /takeBoxLock\(/.test(t));
            expect({ file, takes }).toEqual({ file, takes: true });
        }
    });

    /**
     * ⛓ AND THE ONE DRIVER THAT TAKES NOTHING IS NAMED WITH ITS REASON.
     * `seedling-bot-replay-win.py` is shelled by every `windows` taker, so it
     * is a CHILD in every run there is; a lock of its own would be a second
     * taker inside its own parent. ⛔ The row checks the exemption is REAL —
     * the file exists and holds no lock — so the list cannot become prose
     * about a file that has since grown one.
     */
    it('exempts the Windows driver BY NAME, and the exemption is checked', async () => {
        const { boxLockTakers } = await import('./boxLock.js');
        const { exempt } = await boxLockTakers({ repo: REPO });
        expect(exempt).toEqual(['seedling-bot-replay-win.py']);
        for (const file of exempt) {
            const src = readFileSync(join(HERE, file), 'utf8');
            expect({ file, takes: /takeBoxLock/.test(src) }).toEqual({ file, takes: false });
        }
    });

    /**
     * ⛓⛓⛓ **AND THE PREAMBLE IS DRIVEN, NOT ONLY GREPPED** (trap 869: a fix
     * whose subject is a live instrument must be RUN before its mutant). A
     * REAL gate is spawned while another process holds the box, with the
     * holder's token cleared so it is a genuine second taker.
     *
     * ⛔ IT ALSO PROVES THE PREAMBLE RUNS *BEFORE* THE MACHINE IS SPENT: the
     * gate must refuse without printing a single one of its own rows. A lock
     * taken after the browser launched would serialise nothing.
     */
    it('makes a REAL browser gate refuse before it spends anything', () => {
        const gate = join(HERE, 'check-seedling-editor-arm.mjs');
        const r = child(`
import { takeBoxLock } from '${join(HERE, 'boxLock.js')}';
import { execFileSync } from 'node:child_process';
takeBoxLock({ name: 'the-holder', kind: 'measure', repo: ${JSON.stringify(REPO)} });
try {
  execFileSync(process.execPath, [${JSON.stringify(gate)}], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, SEEDLING_BOX_LOCK_TOKEN: '' },
  });
  console.log('⛔ THE GATE DID NOT REFUSE');
} catch (e) {
  console.log(\`GATE-EXIT=\${e.status}\`);
  console.log(\`\${e.stdout ?? ''}\${e.stderr ?? ''}\`);
}
`);
        expect(r.out).toContain('GATE-EXIT=1');
        expect(r.out).toContain('⛔ THE BOX IS TAKEN');
        expect(r.out).toContain('check-seedling-editor-arm.mjs (browser) refuses');
        /* ⛓ …a printed sentence, NOT a stack trace: `gates.mjs` reserves
         *  "exit 1 with no total line" for a gate that CRASHED. */
        expect(r.out).not.toContain('at takeBoxLock');
        /* ⛓ …and not one of the gate's own rows ran. */
        expect(r.out).not.toMatch(/^PASS:/m);
        expect(r.out).not.toContain('ALL CHECKS PASSED');
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ (g) WHICH ROWS COME FROM CI — ⚖ 54 (6), DERIVED
 *
 * ⛓ S4 (⚖ 72) MOVED `ciSourced` TO `ciGatePlan.js` and its rows to
 * `ciGatePlan.test.js`, beside `ciRunnable` — one of the four facts the rule
 * now reads off the roster row it is handed. What stays here is the COMMAND
 * the rule builds, because that string is this file's business: it is what a
 * standing row publishes, and ⚖ 8 reads a published command as identity.
 * ══════════════════════════════════════════════════════════════════════ */
describe('ciGateCommand', () => {
    it('builds a command the CI reader actually accepts', () => {
        expect(ciGateCommand('gate: seedling-wasm-pins'))
            .toBe('node scripts/procgen/ci-summary.mjs --gate="gate: seedling-wasm-pins" --json');
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ (d)/(g) THE STRUCTURE FACE CANNOT BE QUOTED AS A VALUE
 * ══════════════════════════════════════════════════════════════════════ */
describe('the CI face', () => {
    /**
     * ⛔⛔ TRAP 806's SHAPE, CLOSED AT BOTH ENDS. `ALL PASS …` is a parseable
     * verdict, so a `--structure` run yields a `pass/fail` headline that on the
     * box reads `18/0` — identical to the VALUE row. The protection is that
     * nothing DERIVES a `--structure` command into a standing row.
     */
    it('never derives a --structure command into a standing row', async () => {
        const { standingRows } = await import('./standingValues.js');
        const rows = standingRows({ repo: REPO });
        expect(rows.filter((r) => r.command.includes('--structure'))).toEqual([]);
        expect(rows.length).toBeGreaterThan(50);
    });

    /**
     * ⛓ …and the gates that declare a face are named, read from the gates
     * themselves.
     *
     * ⛓⛓⛓ S5 (⚖ 72) — **THE LIST IS ONE SHORTER, AND THIS ROW GOING RED IS
     * HOW A READER FINDS OUT.** P4a gave `check-procgen-help` a BOUNDED
     * `--doors=ci` face because `ci-gates.mjs` ran it on every push in the one
     * job a push waits on. S3 put the browser arms in a parallel matrix, so
     * the full pass costs the push nothing it was not already waiting for —
     * while a faced row can never be CI-sourced, so the bounded face cost the
     * BOX 402.8 s of every full-freight `--write`. S5 retired it: the gate
     * declares `@ci-argv --in-place` instead (the SAME claim under the SAME
     * key, plus the flag a checkout needs to ask it), and CI now publishes
     * `gate: procgen-help` with `--doors=all`.
     *
     * ⛔ THE LIST STAYS TYPED, DELIBERATELY, AND IT IS THE ONE PLACE IN THIS
     * MECHANISM THAT SHOULD BE. Everything downstream is derived from the
     * declarations — which is exactly why a face APPEARING or DISAPPEARING is
     * invisible everywhere else: `ciSourced` simply selects one more row and
     * nothing goes red. This pin is what makes that change announce itself.
     */
    it('is DECLARED by the gate, not detected from its text', async () => {
        const { gateRoster, ciFaceIn } = await import('./gateRoster.js');
        const declaring = gateRoster({ repo: REPO }).filter((g) => g.ciFace);
        /** ⛓ H2 (2026-09-12) enrols the differential, deliberately: it became a
         *  `dual` gate, its DEFAULT tier is the 150-tape `full` roster (CI:
         *  `workflow_dispatch:` only), so per push it answers a bounded SMOKE
         *  question under its own key (planner ruling, plan §12). */
        expect(declaring.map((g) => g.file).sort())
            .toEqual(['check-seedling-bot-differential.mjs', 'check-seedling-producer-boundaries.mjs']);
        expect(Object.fromEntries(declaring.map((g) => [g.file, g.ciFace]))).toEqual({
            'check-seedling-bot-differential.mjs':
                { prefix: 'smoke', argv: ['--tier=fast', '--only=friction-stop'] },
            'check-seedling-producer-boundaries.mjs': { prefix: 'structure', argv: ['--structure'] },
        });
        /** ⛔ …and the retired one is not merely absent: the gate that used to
         *  declare it now declares the OTHER tag, so this row cannot pass
         *  because somebody deleted a declaration and left the gate mute. */
        const argvDeclaring = gateRoster({ repo: REPO }).filter((g) => g.ciArgv);
        expect(argvDeclaring.map((g) => g.file)).toEqual(['check-procgen-help.mjs']);
        expect(argvDeclaring[0].ciArgv.argv).toEqual(['--in-place']);
        /* ⛓ …and no two gates share a prefix, which is what keeps the keys apart. */
        expect(new Set(declaring.map((g) => g.ciFace.prefix)).size).toBe(declaring.length);
        /* ⛔ a malformed declaration is a refusal BY NAME, never a skip. */
        expect(() => ciFaceIn(' * @ci-face nonsense-with-no-colon\n', { file: 'x.mjs' }))
            .toThrow(/malformed @ci-face line/);
        expect(() => ciFaceIn(' * @ci-face a: b\n * @ci-face c: d\n', { file: 'x.mjs' }))
            .toThrow(/declares 2 @ci-face lines/);
    });
});

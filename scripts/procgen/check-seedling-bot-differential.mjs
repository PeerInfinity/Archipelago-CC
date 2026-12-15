#!/usr/bin/env node
/**
 * check-seedling-bot-differential — replay every committed tape through
 * the REAL recompiled Seedling and compare what the game did against the
 * committed observation streams.
 *
 * This is the oracle leg of the region-atlas Phase 8 v1 rung. Brief:
 * `CC/docs/plans/seedling-bot-v1-opus-kickoff.md`.
 *
 * ── The division of labour ────────────────────────────────────────────
 * The wasm artifact is machine-local forever (there is no CI build in
 * either repo), so the observation streams it produces are COMMITTED and
 * vitest checks JS-vs-recording on every CI run. That leaves this script
 * exactly one job in its default mode: the STALENESS GATE — "the
 * committed recordings still match what the live game does". Without the
 * artifact it SKIPs (exit 0), like every other seedling verifier.
 *
 *   default        replay + compare against the committed streams
 *   --record       write the streams as ORACLE recordings (expectations/<name>.json)
 *   --only=a,b     restrict the sweep to these fixture names
 *   --shard=i/n    replay shard i (1-based) of the tier's n-way partition (H3)
 *   --shard-plan=n print the tier's n-way partition and exit (no browser, no
 *                  lock); add --json for the CI plan job
 *   --tier-key     print the tier's input key and exit (no browser, no lock):
 *                  `fullTierKey.js` — the CI plan job quotes a green run that
 *                  already measured the same key (ci-skip-rules rule 3)
 *
 * `--record` is the only thing in the repo allowed to write a
 * non-provisional expectation. `fixtures/regenerate.mjs` writes only
 * `.provisional.json`, so the two can never be confused for each other.
 *
 * The recorded stream's `transitions` are DERIVED here, not drained:
 * `botDrain` hardcodes `[]`, and the ruling's definition of an entry makes
 * it a pure function of the ticks. See `withDerivedTransitions` below for
 * where and why, and `tapeFormat.js`'s docblock for the contract.
 *
 * `--only` exists BECAUSE of that: recording a newly authored fixture
 * would otherwise rewrite every already-oracle-recorded expectation on the
 * way past, and `--record` does not compare before it writes, so a genuine
 * drift in an old fixture would be silently baked in instead of reported.
 * Narrow the write; leave the regression net alone.
 *
 * ── Prereqs ───────────────────────────────────────────────────────────
 *   - dev server on :8000 at the REPO ROOT (`python -m http.server 8000`)
 *   - the wasm artifact at
 *     frontend/modules/flashPanel/wasm/seedling_bot_ap_p4h/ — the DEFAULT
 *     since R9 slice DEF (⚖ user, 2026-09-27; licence: the CI full tier on
 *     p4e, run 36350758799, 154 tapes 3745/0/46), p4d before it from EDITOR
 *     INTEGRATION slice P2 (⚖ user, 2026-08-30) — p4d stays pinned as the
 *     `hold`/`tag` CONTROL (`SEEDLING_PAGE=seedling_bot_ap_p4d`). The p4d
 *     default had been the only bot build since slice R2 retired p4b/p4c
 *     (⚖ user, 2026-09-12); the
 *     149-tape byte-inert sweep
 *     (plan §17.4.6: 3,607 rows, 0 FAIL on p4d, `--win`) is what says the
 *     oracle recordings below — made on the p4b/p4c lineages — still hold.
 *     ⛓ No longer
 *     uncommitted: since `0aa7878e8` that directory is the submodule
 *     PeerInfinity/seedling-wasm, so a `--recurse-submodules` checkout has it.
 *     ⛓ AND THE DEFAULT MOVED OFF `seedling_bot_ap` at the wasm-hygiene
 *     slice. This gate is what earned the move: 20 r8-* tapes, `--win`, the
 *     expectations being seedling_bot_ap's OWN oracle recordings, run on both
 *     builds back to back with nothing edited between them —
 *     534 PASS / 0 FAIL / 67 SKIP on each, 602 check lines agreeing in order
 *     and in text but for 13, every one of them a free-running clock
 *     (`game_time`, `hits_timer`) whose CONTROL arm — the same build re-run —
 *     moved at least as far. `seedling_bot_ap` is retired from the submodule;
 *     it stays reachable here as `SEEDLING_PAGE=seedling_bot_ap` on any box
 *     that still has the directory on disk.
 *
 * Runs headless on swiftshader with `HEADLESS_LOGIC_ONLY_ARGS`
 * (`headlessChromium.js`). The page needs a real user gesture to start, which
 * a Playwright click supplies.
 *
 * ⛓⛓ R1 (2026-09-12) — **LOGIC-ONLY, AND IT IS ASSERTED ON THE PAGE, NOT
 * ASSUMED.** H1 put every headless Seedling launch on the Vulkan pair, which
 * keeps the WebGPU device ALIVE. That was right for the PINNED build, whose
 * 283-layer bitmap array SwiftShader refused anyway — the canvas was black
 * either way, so a live device cost nothing and bought 25–28 frames/s. The
 * rebuild (SWFRecomp-CC `254145a5b`) changes the arithmetic: the pools now fit
 * the device's limits, so a live device actually RASTERISES, on the CPU, at
 * 4–12 ticks/s. This instrument reads STATE through the bridge and never reads
 * a pixel, so it wants the other mode — the device lost at the first present,
 * no pixels, ~30 ticks/s, which is where `SECONDS_PER_FRAME` was derived.
 * ⛔ Nothing here can MAKE Chromium lose a device, so `assertLogicOnlyChannel`
 * proves it on the page before the first tape and refuses by name otherwise.
 *
 * ⚠ TWO THINGS THIS IS SLOW AND FIDDLY ABOUT, both measured, not guessed:
 *
 * 1. **The recompiled game runs at roughly HALF A FRAME PER SECOND here**
 *    (measured 2026-07-30: 38 ticks in 80s, headless and headed alike, on
 *    software WebGPU). A 140-tick tape therefore takes ~5 minutes, and the
 *    ~18-20 `blackCover` fade frames after every world load cost ~40s on
 *    their own. Timeouts below are SCALED from the tape length for that
 *    reason; a fixed 60s deadline times out before the fade even clears
 *    and looks exactly like a dead bot. (`NO_GRAPHICS` exists in the
 *    runtime but `build_wasm_avm2.sh` does not expose it — building a
 *    graphics-less variant is the obvious speed-up if this becomes
 *    painful.)
 *    ⛓⛓ H1 (2026-09-11): NOT software WebGPU — a LOST device. SwiftShader
 *    lost the WebGPU device at the first present and the pinned runtime
 *    parked every other frame for ~4.4 s; the Vulkan pair in
 *    `headlessChromium.js` keeps it alive, and headless now replays a
 *    1,556-tick map-walk tape in 110 s (`--win`: 168 s). The deadlines stay
 *    SCALED from the tape length, re-derived at H1 — see `SECONDS_PER_FRAME`.
 *
 * 2. **Each tape gets a FRESH PAGE.** The bot's `botReset` forgets the
 *    tape, but it cannot rewind the GAME — the player stays wherever the
 *    previous tape left them, so a second tape replayed on the same page
 *    starts from the wrong position and every observation after it is
 *    wrong. Reloading is the honest reset, and against a multi-minute
 *    replay the extra page load is noise.
 *
 * Run: node scripts/procgen/check-seedling-bot-differential.mjs [--record]
 *
 * ── ⛓⛓ `--resume` — THE SWEEP IS INTERRUPTIBLE (R5 slice 11) ──────────
 *
 *   node scripts/procgen/check-seedling-bot-differential.mjs --win --resume
 *
 * A full `--win` sweep is ~2.5 hours of SERIAL browser replay and it used
 * to keep nothing: results were stdout lines and an in-memory counter, so
 * an interrupt at tape 78 threw away 78 tapes. This slice killed the sweep
 * twice — once for the `--win` channel, once because the run had gone
 * stale — and paid full price both times.
 *
 * Every tape's verdict is now appended to
 * `test-results/seedling-differential/checkpoint.jsonl` as it completes,
 * with its `{stream, status}` beside it, and `--resume` reuses a stored
 * PASS **only when its fingerprint still matches**. The fingerprint covers
 * the tape, its expectation, every `.js` under `seedlingDemo/`, the atlas,
 * the wasm artifact's bytes (H3; a size+mtime stamp until then) and (H1) the channel — `--win` or headless — so
 * any edit to the model invalidates the checkpoint wholesale, and neither
 * channel ever reuses the other's PASS.
 *
 * ⛔ THAT BLUNTNESS IS THE POINT, and it is this slice's own finding
 * turned into a mechanism: a sweep that imported its modules before an
 * edit gates the PARENT commit, not the change (§24.2), and it happened
 * TWICE in one day. A resume that trusted a stored PASS across a model
 * edit would make that mistake silent and permanent.
 *
 * Three things are deliberately never reused: a stored FAIL (the failure
 * is what the run exists to surface), anything under `--record` (a
 * recording run must write every expectation it selects), and a verdict
 * whose cached evidence is missing.
 *
 * ── ⛓⛓ THE CI FACE (H2, ⚖ planner ruling 2026-09-12) ─────────────────
 *
 * Headless is the default channel, so this gate is `dual` and CI runs it — but
 * its DEFAULT TIER IS `full`, the 150-tape roster, which in CI is
 * `workflow_dispatch:` ONLY (`.github/workflows/seedling-full-tier.yml`), and
 * `--tier=fast` is 100 tapes, far over one shard. Per push CI therefore asks a
 * DIFFERENT, bounded question under its own key: does the runner boot p4d on
 * the logic-only channel (the `CHANNEL:` line, or a refusal) and replay one
 * real tape, with every roster-wide check around it:
 *
 * @ci-face smoke: --tier=fast --only=friction-stop
 *
 * ⛔ A face, never `@ci-argv`: this is a narrowed run, and a narrowed run
 * published under the standing key is the hazard `gateRoster.js` names.
 *
 * ── ⛓⛓ THE STANDING ROW IS THE COMPOSITE (F1 task 0, planner ruling 2026-09-13)
 *
 * Being CI-runnable also enrolled this gate in `standing-values --write`, as a
 * `gate:` row whose command is the DEFAULT arm — the full tier — and an
 * unselected write started that tier on the box. This gate's standing value
 * was never a `gate:` row; it is the composite, written per category from a
 * dispatched tier run (ruling C) by `record-standing-value.mjs --category=`:
 *
 * @standing-row roster: --tier=full: the value is the 150-tape composite, quoted per category from a tier run; the default arm is that whole tier and never a battery row
 */

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    appendFileSync, existsSync, mkdirSync, readFileSync,
    unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateWithArtifactFiles, updateWithModuleDir } from './artifactContentHash.js';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';

/**
 * ⛓ R9 P3b, ⚖ 54 (7); ⚖ 62 at 12j — **THE BOX LOCK.** This instrument drives
 * the machine (windows), so it takes the box before it starts and refuses BY
 * NAME if another instrument holds it — replacing a hand-relayed "BOX BUSY".
 * A run UNDER a holder (`gates.mjs`, `standing-values`,
 * `rerecord-seedling-campaign`) recognises the holder's token and passes
 * through. `--wait-for-box=<sec>` queues instead of refusing.
 */

import { argvHelp } from './argvHelp.js';
import { arg } from './reference/lib.mjs';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');

const {
    LEGACY_ONLY_LEVELS, LEGACY_TAPES, ROSTER_CATEGORIES, TIERS, assertTiersComplete,
    tapesInTier, tapesInTiers,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/fixtures/tiers.js'));

/**
 * ⛓⛓ R9 slice CAT — `--tier=` IS PARSED AND VALIDATED **BEFORE THE BOX LOCK**,
 * and the reason is a measurement: with the box held by another session, a
 * misspelled `--tier=mechnic` did not print its refusal at all — it printed
 * ⛔ THE BOX IS TAKEN and exited 1, because the lock was taken twenty lines
 * above the parse. An argument error must never queue for a GPU, and a
 * refusal a reader cannot see is a refusal that teaches nothing.
 *
 * ⛓ R9 slice CAT (⚖ 69 (c) / ⚖ 70 (b)) — `--tier=` ALSO TAKES THE THREE
 * DERIVED CATEGORIES, AND A COMMA LIST OF THEM. The user's direction is that
 * the full tier runs only for what can be tested no other way; everything
 * else re-drives the categories its reach names. That is a SELECTION, so it
 * belongs on the flag the sweep already has rather than in a second one.
 * `fast`, `gate`, `legacy` and `full` keep their meanings exactly.
 *
 * ⛔ AN UNKNOWN NAME IS REFUSED BY NAME. A comma list that quietly dropped a
 * misspelling would run a SMALLER sweep and print the same green — the shape
 * `--only`'s own unknown-name check exists for.
 */
const TIER_ARG = process.argv.filter((a) => a.startsWith('--tier='))
    .map((a) => a.slice('--tier='.length).trim()).pop();
const TIER = TIER_ARG ?? 'full';
const TIER_LIST = TIER.split(',').map((t) => t.trim()).filter(Boolean);
const CATEGORY_TIER = TIER_LIST.length > 0 && TIER_LIST.every((t) => ROSTER_CATEGORIES.includes(t));
if (!CATEGORY_TIER && !Object.keys(TIERS).includes(TIER)) {
    const unknown = TIER_LIST.filter((t) => !Object.keys(TIERS).includes(t));
    console.error(`--tier must be one of ${Object.keys(TIERS).join(', ')} — or a comma list `
        + `of the categories (${ROSTER_CATEGORIES.join(', ')}); got "${TIER}"`
        + `${unknown.length ? ` (unknown: ${unknown.join(', ')})` : ''}`);
    process.exit(1);
}

const {
    EXPECTATIONS_DIR, fixtureNames, loadExpectation, loadTape,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/fixtures/index.js'));
const {
    describePartition, describeShard, parseShardArg, parseShardCount, partitionTapes,
} = await import(join(HERE, 'fullTierShards.js'));

/**
 * FAST is every tape at or below this many ticks — see `--tier=fast|full`
 * below. ⚠ Declared up here because `tierRoster` reads it before the lock.
 */
const FAST_TIER_MAX_TICKS = 600;

/**
 * ⛓ THE TIER'S ROSTER — ONE SPELLING, read by the run below AND by the shard
 * plan above the lock. Two spellings would let the plan job partition one
 * roster while each shard job replays another.
 */
function tierRoster(allNames) {
    if (TIER === 'fast') return allNames.filter((n) => loadTape(n).tick_count <= FAST_TIER_MAX_TICKS);
    if (CATEGORY_TIER) return tapesInTiers(TIER_LIST, allNames);
    if (TIER === 'gate' || TIER === 'legacy') return tapesInTier(TIER, allNames);
    return allNames;
}

/**
 * ⛓⛓ H3 — `--shard=i/n` AND `--shard-plan=<n> [--json]` (⚖ user 2026-09-13:
 * split the tier across shards, 10 by default, the long tapes not all on one).
 *
 * The tier's roster is priced per tape and packed longest-first into EXACTLY
 * `n` shards (`fullTierShards.js`); `--shard=i/n` replays shard `i` only, and
 * `--shard-plan=<n>` prints the whole partition and exits — no browser, no
 * lock, no wasm — which is what the CI plan job runs. Parsed and refused HERE,
 * above the lock, for the reason `--tier=` is.
 *
 * ⛔ REFUSED WITH `--only=`: that is a second partition of the same roster, and
 * a shard that quietly intersected the two would replay neither.
 * ⛓ A shard DEFERS the cross-tape acceptance findings and the live bot-driver
 * task to the merge (`--resume` over every shard's checkpoint): they need the
 * whole roster's replays, and must run once.
 */
const SHARD_ARG = process.argv.filter((a) => a.startsWith('--shard='))
    .map((a) => a.slice('--shard='.length)).pop();
const SHARD_PLAN_ARG = process.argv.filter((a) => a.startsWith('--shard-plan='))
    .map((a) => a.slice('--shard-plan='.length)).pop();
const SHARD_JSON = process.argv.includes('--json');
let SHARD = null;
if (SHARD_ARG !== undefined || SHARD_PLAN_ARG !== undefined) {
    let shardError = null;
    let count;
    if (process.argv.some((a) => a.startsWith('--only='))) {
        shardError = `--${SHARD_ARG !== undefined ? 'shard' : 'shard-plan'} is refused together with --only=: `
            + 'two partitions of one roster. Shard the tier, or name the tapes — not both.';
    } else if (SHARD_ARG !== undefined && SHARD_PLAN_ARG !== undefined) {
        shardError = '--shard= and --shard-plan= are refused together: one runs a shard, the other '
            + 'prints the plan and exits.';
    } else {
        try {
            if (SHARD_ARG !== undefined) SHARD = parseShardArg(SHARD_ARG);
            count = SHARD ? SHARD.count : parseShardCount(SHARD_PLAN_ARG);
        } catch (e) {
            shardError = e.message;
        }
    }
    if (shardError) {
        console.error(shardError);
        process.exit(1);
    }
    const roster = tierRoster(fixtureNames());
    const plan = partitionTapes(roster.map((name) => ({ name, ticks: loadTape(name).tick_count })), count);
    if (SHARD_PLAN_ARG !== undefined) {
        if (SHARD_JSON) {
            console.log(JSON.stringify({
                tier: TIER, ...plan, matrix: plan.shards.map((s) => s.shard),
            }));
        } else {
            for (const line of describePartition(plan, { tier: TIER })) console.log(line);
        }
        process.exit(0);
    }
    SHARD.tapes = new Set(plan.shards[SHARD.index - 1].tapes);
    for (const line of describeShard(plan, SHARD.index, { tier: TIER })) console.log(line);
}

// ⛓ H2: the lock kind follows the channel — `--win` drives Windows Chrome, the
// default is this machine's headless Chromium.
/** ⛓ RULE 3 — `--tier-key` reads files and drives nothing, so it takes no lock. */
const TIER_KEY = process.argv.includes('--tier-key');
if (!TIER_KEY) {
    takeBoxLockOrExit({ name: 'check-seedling-bot-differential.mjs',
        kind: process.argv.includes('--win') ? 'windows' : 'browser' });
}

// ⛓ OVERRIDABLE SINCE PHASE 3b of the external-level-sets plan, on the
// precedent `probe-seedling-level-set-transport.mjs` set: a slice that changes
// the AS3 stages its build BESIDE the current one and needs to run the same
// sweep against both, and swapping directories on disk to do that is how a
// baseline gets lost. The artifact identity rides in the checkpoint
// fingerprint below, so a resumed run can never reuse another build's verdict.
const PAGE_NAME = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
const ARTIFACT = join(REPO, 'frontend', 'modules', 'flashPanel', 'wasm', PAGE_NAME);
// ⚠ THE DIRECTORY IS NOT THE PAYLOAD NAME, IN EITHER DIRECTION.
// `deploy_wasm_avm2.sh` names the payload after the BUILD, not the folder, so
// a renamed variant directory still holds `seedling_bot_ap.js/.wasm` — which
// is why a check for `${PAGE_NAME}.wasm` would SKIP silently on it, reading
// exactly like a green run. That was the whole reason this was a CONSTANT.
//
// ⛓ BUT A CONSTANT IS THE OTHER HALF OF THE SAME MISTAKE: builds whose
// payload really IS named after their directory (`seedling_bot_ap_p4c`) then
// SKIP just as silently, and the wasm-hygiene slice needed exactly that
// comparison. So the name is read where the browser reads it — out of
// `game.html`'s own <script src>, the authority `check-seedling-wasm-pins.mjs`
// already uses — and only falls back to the old constant when there is no
// page to read (in which case the existsSync below SKIPs anyway).
function payloadBase() {
    const page = join(ARTIFACT, 'game.html');
    if (!existsSync(page)) return 'seedling_bot_ap';
    const srcs = [...readFileSync(page, 'utf8').matchAll(/<script\s+src="([^"]+)"/g)]
        .map((m) => m[1]);
    const glue = srcs.find((s) => s !== 'swf_bridge_avm2.js' && s.endsWith('.js'));
    return glue ? glue.slice(0, -'.js'.length) : 'seedling_bot_ap';
}
const PAGE_BASE = payloadBase();

if (!existsSync(join(ARTIFACT, 'game.html'))
    || !existsSync(join(ARTIFACT, `${PAGE_BASE}.wasm`))) {
    console.log(`SKIP: seedling bot wasm artifact not staged at ${ARTIFACT}`
        + ' — build it with build_bot.sh in the seedling bot build directory and the'
        + ' pipeline documented in that script, then copy the deployed page here');
    process.exit(0);
}

const {
    diffObservationStreams, gameStreamFromDrain, gameVisibleTape,
    serializeObservationStream,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/tapeFormat.js'));
// ⛓ `fixtures/tiers.js` and `fixtures/index.js` are imported ABOVE the box
// lock — `--tier=` and `--shard=` are validated before anything queues for the GPU.
// ⛓ R7 slice 1: the seam latch's consumer, DERIVED by mapping the signature
// over the game's `botSeam()` envelope. The findings function lives beside
// the signature it maps, so a row added there cannot go unreported here.
const {
    seamLatchFindings,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/r7Acceptance.js'));
const {
    DEFAULT_TOLERANCE,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/botDriverV1.js'));
const {
    synthesizeLegs,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/botDriverV2.js'));
const {
    atlasLevelSource,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/levelSource.js'));
const {
    runTape, runTapeToStream,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/tapeRunner.js'));
const {
    autoAdvanceArrivals,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/dialogue.js'));
const { r2AcceptanceFindings } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/r2Acceptance.js'));
const { r2TapeSpecs } = await import(join(REPO, 'frontend/modules/seedlingDemo/r2Walk.js'));
const R2_ROUTE = JSON.parse(readFileSync(
    join(REPO, 'frontend/modules/seedlingDemo/fixtures/r2-route.json'), 'utf8'));
const { r3AcceptanceFindings } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/r3Acceptance.js'));
const { r3TapeSpecs } = await import(join(REPO, 'frontend/modules/seedlingDemo/r3Walk.js'));
const R3_ROUTE = JSON.parse(readFileSync(
    join(REPO, 'frontend/modules/seedlingDemo/fixtures/r3-route.json'), 'utf8'));
const { r4AcceptanceFindings } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/r4Acceptance.js'));
const { r5AcceptanceFindings } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/r5Acceptance.js'));
// ⛓ R7 slice 2: the segment chain. `isPlaythroughSegment` is what decides
// whether a tape's latch is held to `requireCalm` — the 118 committed
// fixtures do not end at arrivals and a segment does, by construction.
const { playthroughAcceptanceFindings } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/playthroughAcceptance.js'));
const { assertChainsWellFormed, isPlaythroughSegment } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/playthroughWalk.js'));
// ⛓ R9 slice L18b — a TERMINAL segment claims no arrival, so no calm is required.
const { isTerminalSegment } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/campaignChain.js'));
// ⛔ The declared ENCOUNTER exemption — see `r5Chain.MODEL_EXEMPT`. A
// scripted boss is not a mechanic the engine can model, so the three
// mirror checks below are AMENDED by a per-fixture declaration rather than
// skipped: the game is asserted against `mirror + earned`, which is a
// harder claim than the unamended one.
const { MODEL_EXEMPT } = await import(join(REPO, 'frontend/modules/seedlingDemo/r5Chain.js'));
// ⛓⛓ The fade band, R5 slice 12 — derived and asserted in the module, so
// this file spends it rather than defining it. ⛓ Swim R5 D5: and the budget's
// terms (`deadFrameBudget`), which spend the MEASURED ceremony constants.
const {
    deadFrameBudget, describeFadeBand, fadeBand,
} = await import(join(REPO, 'frontend/modules/seedlingDemo/deadFrameBand.js'));
// ⛔ The declared DROWN exemption — see `r5Swim.DROWN_EXPECTED`. Same
// doctrine, different assert: an armed-water pair needs one arm whose timer
// MOVED, and a declared arm that reports 0 is a RED rather than a pass.
const { drownDeclarationRosterFindings, drownFinding } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/r5Swim.js'));
const { ITEM_PROPERTIES, inventorySlotsFor } =
    await import(join(REPO, 'frontend/modules/seedlingDemo/tapeFormat.js'));
const { r4TapeSpecs } = await import(join(REPO, 'frontend/modules/seedlingDemo/r4Walk.js'));
const R4_ROUTE = JSON.parse(readFileSync(
    join(REPO, 'frontend/modules/seedlingDemo/fixtures/r4-route.json'), 'utf8'));

const RECORD = process.argv.includes('--record');
/** `--only=name[,name...]` — restrict the sweep. Empty means "everything". */
const ONLY = new Set(
    process.argv.filter((a) => a.startsWith('--only='))
        .flatMap((a) => a.slice('--only='.length).split(','))
        .map((s) => s.trim())
        .filter(Boolean),
);
/**
 * `--win` drives real-GPU Windows Chrome from WSL instead of the local
 * SwiftShader Chromium. MEASURED 2026-07-30 on this box: 22.1 frames/sec
 * (Intel gen-9) versus ~0.5 on WSL software rendering — a ~44x speedup,
 * which turns a 20-minute fixture sweep into well under a minute. (⛓ H1: the
 * ~0.5 was a lost WebGPU device; with `HEADLESS_WEBGPU_ARGS` the headless
 * channel is 25–28 frames/s and no longer the slow one — `--win` stays the
 * default pending the user's ⚖ on whether headless may discharge its rows.) The
 * physics is identical either way (a deterministic tick loop does not care
 * what draws it); this only buys time. Recipe and the interop rules:
 * SWFRecomp-CC `tools/divergence/perf/WINDOWS_PLAYWRIGHT_FROM_WSL.md`.
 */
const WIN = process.argv.includes('--win');
/**
 * ⛓⛓ H1 — THE CHANNEL IS PART OF THE FINGERPRINT. Before H1 a headless full
 * tier was a 30-hour thought experiment, so a `--resume` never had to ask which
 * browser produced a stored PASS. It does now: without this, a `--win --resume`
 * at the same tree would REUSE a headless tier's PASSes and publish them as the
 * `roster: --tier=full` row (then `roster: --win --tier=full`; and the reverse) — silently answering the
 * open ⚖ "may a headless tier discharge the Windows row?". The physics is the
 * same either way; the CLAIM is not, so the two never share a cache entry.
 */
const CHANNEL = WIN ? 'win' : 'headless';

// ── ⛓⛓ THE CHECKPOINT, R5 slice 11 ───────────────────────────────────
//
// A full `--win` sweep is ~2.5 hours of SERIAL browser replay, and until
// now it kept nothing: results existed as stdout lines and an in-memory
// counter, so an interrupt at tape 78 threw away 78 tapes. That is not a
// theoretical cost — this slice killed the sweep TWICE, once because the
// `--win` channel was needed and once because the run had gone stale, and
// paid full price both times.
//
// ⛔⛔ AND "IT HAD GONE STALE" IS THE HALF THAT MAKES A NAIVE RESUME
// DANGEROUS. This same slice found that slice 10's baseline sweep gated
// the PARENT commit, because it imported its modules before the edits
// landed — and then did it AGAIN: a run launched at 20:36 was still going
// when `r5Acceptance.js` (which this file imports) changed at 20:40. A
// resume that trusted a stored PASS would bake exactly that mistake into
// the tooling and make it silent.
//
// So the checkpoint stores a FINGERPRINT beside every result, and a stored
// PASS is reused only when the fingerprint still matches. The fingerprint
// covers everything a per-tape verdict depends on:
//
//   · the tape file's own bytes;
//   · every `.js` under `frontend/modules/seedlingDemo/` — the model, all
//     of it, because "which module does this check depend on" is not
//     answerable statically and a wrong answer here is a false green;
//   · the committed atlas the model reads levels from;
//   · the wasm artifact's bytes (and `game.html`'s) — the GAME side. By
//     content since H3: a stamp is host-dependent (see below).
//
// ⇒ any edit under `seedlingDemo/` invalidates the whole checkpoint. That
// is deliberately blunt: a resume that is wrong once is worse than a
// resume that is coarse every time.
const RESUME = process.argv.includes('--resume');
const CHECKPOINT_DIR = join(REPO, 'test-results', 'seedling-differential');
const CHECKPOINT = join(CHECKPOINT_DIR, 'checkpoint.jsonl');

/** Hash the model + data the per-tape verdicts depend on. */
function modelFingerprint() {
    const h = createHash('sha256');
    // ⛔⛔ THIS FILE FIRST, and it was missing from the first cut — which is
    // the same hole one level up. A verdict is produced by the CHECKS as
    // much as by the model: edit a threshold, a band, or the dead-frame
    // budget's arithmetic, and every stored PASS is about a question that
    // is no longer being asked. The fingerprint has to cover the asker.
    h.update(readFileSync(fileURLToPath(import.meta.url)));
    // …and the driver that produces the stream on the game side.
    // ⚠ THE PATH IS INLINE, NOT `WIN_DRIVER`. That const is declared ~115
    // lines below this function's only call site, and reading it here is
    // the temporal dead zone this slice opened with (§24.2) — very nearly
    // reproduced inside the fix for it, and caught by checking the
    // declaration order rather than by trusting that a name in scope is a
    // name with a value.
    const winDriver = join(HERE, 'seedling-bot-replay-win.py');
    if (existsSync(winDriver)) h.update(readFileSync(winDriver));
    const moduleDir = join(REPO, 'frontend', 'modules', 'seedlingDemo');
    updateWithModuleDir(h, moduleDir);
    // ⛓ F1 — …and `fixtures/*.js`: the tier and roster definitions and the
    // expectation loader decide WHICH tapes a tier holds and what each is
    // compared against, so a byte there must invalidate like one above.
    updateWithModuleDir(h, join(moduleDir, 'fixtures'), { prefix: 'fixtures/' });
    const atlas = join(REPO, 'frontend', 'modules', 'flashPanel', 'atlases', 'seedling-map.json');
    if (existsSync(atlas)) h.update(readFileSync(atlas));
    // ⛓⛓ H3 — THE GAME SIDE, BY CONTENT, NOT BY STAMP. A rebuilt wasm is a
    // different game and must invalidate. Until H3 this hashed `size:mtimeMs`,
    // on the argument that hashing 34 MB bought nothing a stamp did not. The
    // sharded CI tier is what that argument missed: `actions/checkout` sets
    // every file's mtime to the CHECKOUT time, so ten shard jobs at one SHA
    // would bank ten different fingerprints and the merge's `--resume` would
    // reuse none of them — replaying the whole roster while looking like a
    // slow success. The same BYTES are the same game on any host; the hash
    // costs ~145 ms once per process (measured on the p4d payload).
    h.update(`page:${PAGE_NAME}`);
    h.update(`channel:${CHANNEL}`);
    updateWithArtifactFiles(h, ARTIFACT, ['game.html', `${PAGE_BASE}.wasm`]);
    return h.digest('hex').slice(0, 16);
}
const FINGERPRINT = modelFingerprint();
/**
 * Per-tape: the model fingerprint, the tape's own bytes, AND ITS
 * EXPECTATION's.
 *
 * ⛔ THE EXPECTATION IS THE COMPARISON TARGET, so leaving it out would let
 * a `--record` of one tape invalidate that tape's verdict while a stored
 * PASS from before the re-record went on being reused. The oracle changing
 * is precisely when a cached verdict is worthless.
 */
function tapeFingerprint(name) {
    const h = createHash('sha256').update(FINGERPRINT);
    h.update(readFileSync(join(REPO, 'frontend/modules/seedlingDemo/fixtures/tapes', `${name}.json`)));
    const exp = join(EXPECTATIONS_DIR, `${name}.json`);
    // An absent expectation is itself a state the verdict depends on (the
    // tape fails by name), so it is hashed as such rather than skipped.
    h.update(existsSync(exp) ? readFileSync(exp) : 'NO-EXPECTATION');
    return h.digest('hex').slice(0, 16);
}

/**
 * ⛓⛓ ci-skip-rules RULE 3 — THE TIER'S INPUT KEY, built from the SAME two
 * fingerprints `--resume` trusts (see `fullTierKey.js` for what it adds).
 */
if (TIER_KEY) {
    const { tierKeyAt } = await import(join(HERE, 'fullTierKey.js'));
    const tapes = tierRoster(fixtureNames()).map((name) => ({ name, fp: tapeFingerprint(name) }));
    const { key, files } = tierKeyAt({ repo: REPO, entry: fileURLToPath(import.meta.url),
        tier: TIER, fingerprint: FINGERPRINT, tapes, roster: fixtureNames() });
    console.log(`TIER-KEY: ${key} (tier ${TIER}, ${tapes.length} tape(s), page ${PAGE_NAME}, `
        + `channel ${CHANNEL}, fingerprint ${FINGERPRINT}, ${files} file(s) outside it)`);
    process.exit(0);
}

/**
 * Everything the checkpoint already knows, keyed by tape AND fingerprint.
 *
 * ⚠ NOT BY TAPE ALONE. Keying on the name means last-write-wins, and the
 * iteration loop this exists to serve is *edit, run, revert, run* — under
 * which last-write-wins throws away the pre-edit result that just became
 * valid again. Keyed by `tape@fp` the file is an accumulating cache across
 * model states: reverting a change makes its results reusable again,
 * because they were never overwritten. Found by testing the revert, which
 * is the case a "does the fingerprint invalidate?" test does not reach.
 */
function loadCheckpoint() {
    const out = new Map();
    if (!existsSync(CHECKPOINT)) return out;
    for (const line of readFileSync(CHECKPOINT, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
            const r = JSON.parse(line);
            if (r && r.tape && r.fp) out.set(`${r.tape}@${r.fp}`, r);
        } catch { /* a torn last line from a kill -9; ignore it */ }
    }
    return out;
}

/**
 * Append one tape's verdict. ⚠ APPEND, and one JSON object per line —
 * a rewritten whole-file state can be truncated by a kill mid-write, and
 * the thing this exists to survive is being killed.
 */
function recordCheckpoint(entry) {
    if (!existsSync(CHECKPOINT_DIR)) mkdirSync(CHECKPOINT_DIR, { recursive: true });
    appendFileSync(CHECKPOINT, `${JSON.stringify(entry)}\n`);
}

/**
 * ⛓⛓ AND THE REPLAY PAYLOAD IS CACHED TOO, which is what keeps a resumed
 * run a real gate rather than a partial one.
 *
 * The cross-tape findings (`r2AcceptanceFindings` and its four siblings)
 * take the `replayed` map and REFUSE to assert when an arm is missing —
 * "a pair asserted from one arm is not a pair". So a resume that skipped
 * tapes but kept only PASS/FAIL would turn every one of those claims into
 * a SKIP, and the run would exit 0 having checked far less than it looks
 * like. That is the shape this whole slice has been finding, and building
 * it deliberately would be worse than finding it.
 *
 * So each tape's `{stream, status}` is written beside its verdict, under
 * the fingerprint, and a reused tape puts its payload back into
 * `replayed`. A resumed run then evaluates exactly the findings a
 * contiguous one does. ⚠ ~12 MB for the full roster; `test-results/` is
 * gitignored.
 */
const payloadPath = (name) => join(CHECKPOINT_DIR, 'payloads', FINGERPRINT, `${name}.json`);
// ⛓ R7 slice 2: the SEAM rides along. Without it a `--resume` run would
// rebuild `replayed` with no latch and every chain row would read UNCLAIMED
// — correct behaviour and a useless run, which is exactly the shape a
// checkpoint must not be able to produce.
function writePayload(name, stream, status, seam) {
    const dir = dirname(payloadPath(name));
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(payloadPath(name), JSON.stringify({ stream, status, seam }));
}
function readPayload(name) {
    try { return JSON.parse(readFileSync(payloadPath(name), 'utf8')); } catch { return null; }
}

/**
 * `--tier=fast|full` — the sweep is ~55 minutes at full, and R1's own
 * numbers are why: 31,476 ticks across 25 tapes, at a rate that swings
 * 1–25 fps BY LEVEL (the big rooms crawl; L40 measured about 1/s). An
 * iteration loop that costs an hour is one nobody runs, and a gate nobody
 * runs is a gate that is not protecting anything.
 *
 * FAST is every tape below a tick threshold — the pre-walk fixtures, the
 * collision oracles, the contrast pairs. FULL is everything, including the
 * R1 chain and both headlines, and it is what a gate run means.
 *
 * ⚠ The split is on TICK COUNT, read from each tape, not on a hand-kept
 * name list. A list would go stale the first time a fixture was added and
 * nobody thought about which tier it belonged in — and the failure mode is
 * a fast tier that silently stops covering the thing you just wrote.
 * `feedback_coincidental_predicate_rots`, avoided by construction.
 */
// ⛓ `--tier=` is parsed and validated above the box lock (R9 slice CAT), and
// `FAST_TIER_MAX_TICKS` (a tape longer than it is FULL-tier only; the R1
// segments started at 910) is declared there since H3 — `tierRoster` reads it.
const WIN_SCRATCH_WSL = '/mnt/c/playwright';
const WIN_SCRATCH_DOS = 'C:\\playwright';
const WIN_PY = '/mnt/c/Windows/py.exe';
const WIN_DRIVER = join(HERE, 'seedling-bot-replay-win.py');
/**
 * ⛔ THE PORT IS OVERRIDABLE, AND A WORKTREE IS WHY (EDITOR INTEGRATION M1b).
 * :8000 is the long-running dev server over the PRIMARY checkout, so a build
 * that exists only in a worktree — which is what every unpushed submodule
 * commit is — 404s there while the run looks like an ordinary boot timeout.
 * `SEEDLING_PORT` names a repo-root static server over the tree being gated.
 * ⚠ Windows Chrome reaches WSL through `localhost`, so the server must be bound
 * where it can see it (`python3 -m http.server <port>` at the repo root).
 */
const PAGE_HOST = arg('host', `http://localhost:${process.env.SEEDLING_PORT || '8000'}`).replace(/\/+$/, '');
const PAGE_URL = `${PAGE_HOST}/frontend/modules/flashPanel/wasm/${PAGE_NAME}/game.html`;

let failures = 0;
/**
 * ⛓ The checks made since `beginTape()`, so the checkpoint can store a
 * tape's verdict rather than just its pass/fail bit. A stored FAIL is
 * re-printed verbatim on resume — a resumed run must report the same
 * failures as the run it continues, or "resume" quietly means "forget".
 */
let tapeChecks = null;
const beginTape = () => { tapeChecks = []; };
const endTape = () => { const c = tapeChecks; tapeChecks = null; return c ?? []; };

function check(name, ok, detail = '') {
    console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failures++;
    if (tapeChecks) tapeChecks.push({ name, ok, detail });
}

// Only the local (SwiftShader) path needs a browser here; --win drives
// Windows Chrome out-of-process, per tape.
const browser = WIN ? null : await chromium.launch({
    args: HEADLESS_LOGIC_ONLY_ARGS,
});

/**
 * Measured frame budget. Scale the deadline from the tape length with
 * generous slack rather than guessing a constant — under-waiting is
 * indistinguishable from a dead bot. Every world load burns ~20 `blackCover`
 * fade frames before tick 0.
 *
 * ⛓⛓ H1 (2026-09-11) — RE-DERIVED, because the old number measured a LOST
 * DEVICE, not the game. `2.5` was sized for "~0.5 ticks/s here", and that
 * rate was the pinned runtime parking every other frame for ~4.4 s after
 * SwiftShader lost its WebGPU device (`headlessChromium.js` has the root cause
 * and the two flags that cure it). Measured with those flags, pinned p4d, this
 * box, by harvesting every frame of `__swfPerf` over two whole committed tapes
 * (wall = `iv`, the frame PERIOD, not `cpu`, the frame's own work):
 *
 *   r2-walk-3-darksword-torch   1795 frames / 110.3 s   period p50 35.9 p95 76.3
 *     (map-walk, 11 loads)                              p99 121.9 ms
 *   r5-l40-join (the WORST      1252 frames / 120.8 s   period p50 83.8 p95 103.3
 *     `--win` tape, big L40)                            p99 118.6 ms
 *
 * ⇒ `SECONDS_PER_FRAME` = 3 × the WORST p95 period (103.3 ms), rounded up to
 * 0.31 s. ⚖ The 3× is the margin, written down: it covers the p95→p99 gap
 * (×1.15), a busy shared box (the probe's median frame moved 20 → 27 ms
 * between two runs 30 min apart) and a room heavier than L40. It also covers
 * `--win`, which shares this budget: the slowest `--win` tape of the last full
 * tier needed 0.082 s/frame under this same formula (`r5-l40-join`, 164 s for
 * 1271 frames). ⛔ The FULL TIER is the real witness — every tape's `secs` in
 * the checkpoint against its own budget — and H1's as-built records the
 * largest fraction any tape used.
 */
const SECONDS_PER_FRAME = 0.31;
const FADE_FRAMES = 25;
/**
 * ⛓ H1 — A LEVEL LOAD IS NOT A FRAME COUNT, SO IT GETS ITS OWN ALLOWANCE.
 * A heavy room's load is ONE frame of CPU work, and it is huge: 10.4 s and
 * 9.8 s for the two loads into L12, 14.3 s for the boot into L40 (present
 * 1 ms each — CPU, not GPU; the peer's 10–12 s overworld load, reproduced).
 * The model's dead frames count the ~20 fade frames AFTER a load, never the
 * load, and inflating the per-frame constant to cover a 14 s frame would
 * multiply it by every frame of every tape. ⇒ one allowance per transition
 * the MODEL predicts (`runTape(...).transitions`), = 2 × the worst load frame
 * measured (14.3 s), rounded up. The tape's BOOT load sits in the fixed
 * 60 s, which also covers the page's own boot.
 *
 * ⛓⛓ R1 (2026-09-12) — **30 → 80, BECAUSE 14.3 s WAS A QUIET BOX AND THIS IS
 * A SHARED ONE.** H1's own tier measured the same L40 boot load at **37,928 ms**
 * when it was re-harvested while another session was building (load average
 * 15.3), against the 14,339 ms on a quiet box that produced the 30. The tape
 * still finished inside its budget — the per-frame term dominates — but H1
 * recorded, correctly, that the allowance was NOT a bound on a loaded box.
 * ⇒ SAME MULTIPLIER, HONEST BASE: 2 × the worst load frame ACTUALLY measured
 * (37.9 s) = 75.9, rounded up to **80**. The 2× is what it always was: a room
 * heavier than L40, and it is written down rather than felt.
 * ⛔ THE BASE IS FROM THE PINNED BUILD AND IS NOT RE-MEASURED HERE. A level
 * load is CPU — present was 1 ms on every one of H1's giants — and the headless
 * channel's GPU calls are no-ops on a lost device either way, so the rebuild
 * has no mechanism to change it; but "no mechanism" is an argument, not a
 * measurement, so the FULL TIER is the witness and R1's as-built records the
 * largest fraction of its own budget any tape used, exactly as H1's did.
 * ⛓ Raising it can only make the harness WAIT LONGER (the docblock below says
 * why that direction is sound), which is why this is a safe correction to make
 * on an argument and a stale base rather than on a fresh 37.9 s of its own.
 * ⛓ C4 (2026-09-14) — WHAT THE BIG FRAME IS, PROFILED (the demo's menu load
 * into L12, a `--profiling-funcs` relink that strips to the pinned bytes): NOT
 * the XML parse. `loadlevel` runs the frame BEFORE (470 ms, E4X 4 %); the
 * 10.5 s frame is the first `Game.update`'s one-shot `check()` pass, where every
 * `Tile.check` makes four `Entity.collide("Tile")` calls, each a linear walk of
 * the Tile list — ~11.7 M box tests on L12's ~2,400 tiles (89 % of the frame;
 * allocator + GC 1.5 %). The QUADRATIC is the game's (the same loop on V8's JIT:
 * ~90 ms); the ~800 ns per test is the recompiled runtime's property-get,
 * numeric and type-check helpers. p4d's L12 was not profiled.
 */
const LOAD_ALLOWANCE_SEC = 80;

/**
 * ⚠ THE ROOM-LOAD FADE IS A BAND, NOT A CONSTANT — R5 slice 10 — AND ITS
 * SHAPE IS `mean * N ± c * √N`, NOT LINEAR — R5 slice 12.
 *
 * `blackCover` decays from `cover()`, i.e. per RENDER, while `Bot.update`'s
 * dead-frame gate samples per UPDATE. So the number of dead frames a load
 * costs is "how many renders fit inside twenty units of decay", which is not
 * the same quantity whenever the two loops are not locked 1:1.
 *
 * ⛔ The linear `[17*N, 24*N]` this used to be was wrong on both sides at
 * once: its floor was the smallest observation (so a STARVED run went red)
 * and its ceiling grew 5 frames per load (so on the four FULL WALKS it was
 * blind to a 150-frame freeze the model had missed — measured, by name).
 * The derivation, the banked observations and the two-sided check now live
 * in `deadFrameBand.js` + `deadFrameBand.test.js`.
 */
/**
 * ⛔⛔⛔ R6 SLICE 4: AND THE BUDGET WAS SCALED FROM THE WRONG QUANTITY.
 *
 * `tick_count` is what the BOT counts. What the browser has to render is
 * ENGINE FRAMES, and every frozen frame a ceremony spends is a frame the
 * bot does not count — `Game.freezeObjects` gates `Bot.update`'s tick, not
 * the engine's. `r6-totem-control` is 490 ticks and **~930 engine frames**
 * (a 99-frame wand fade, a 150-frame `specialTimer`, a 186-frame fallrock
 * drop), so a budget of `490 * 2.5 s` timed out at 1347 s with the tape
 * still running — indistinguishable, from the outside, from a dead bot.
 *
 * ⇒ the model already knows the number. `runTape`'s `frozenFramesOwed` is
 * the same quantity the dead-frame budget spends below, so the deadline
 * spends it too rather than inventing slack.
 * [[feedback_read_the_harness_own_constants]] — one instrument over.
 */
const deadlineFor = (tickCount, deadFrames = 0, loads = 0) =>
    Math.ceil((tickCount + deadFrames + FADE_FRAMES) * SECONDS_PER_FRAME * 1000)
        + loads * LOAD_ALLOWANCE_SEC * 1000 + 60000;

/**
 * The frozen frames and the level loads the MODEL says this tape spends —
 * memoised, because `runTape` is milliseconds offline and the deadline is
 * asked for twice.
 *
 * ⚠ A MODEL NUMBER IN A HARNESS BUDGET, and that is sound in exactly one
 * direction: it can only make the harness WAIT LONGER. A model that
 * under-counts the freeze produces the timeout that used to happen anyway;
 * one that over-counts costs patience and nothing else. It is never an
 * assertion.
 */
const modelBudgetCache = new Map();
const modelBudget = (name, tapeObj) => {
    if (modelBudgetCache.has(name)) return modelBudgetCache.get(name);
    let budget = { deadFrames: 0, loads: 0 };
    try {
        // ⛓ R8 slice 8: `deadFramesOwed`, not `frozenFramesOwed` — the clock's
        // whole ledger, so the budget stops being short by one room-load fade
        // per build and one phase A per ceremony. Still never an assertion:
        // a larger number can only make the harness wait longer.
        const run = runTape(tapeObj, { levelSource: atlasLevelSource() });
        budget = { deadFrames: run.deadFramesOwed ?? 0, loads: run.transitions?.length ?? 0 };
    } catch {
        // A tape the model refuses is a tape the comparison will report on
        // properly in a moment; the budget just falls back to the old one.
    }
    modelBudgetCache.set(name, budget);
    return budget;
};
const tapeDeadlineMs = (name, tapeObj) => {
    const { deadFrames, loads } = modelBudget(name, tapeObj);
    return deadlineFor(tapeObj.tick_count, deadFrames, loads);
};

/**
 * ⛓⛓ R1 — **PROVE THE HEADLESS CHANNEL IS THE LOGIC-ONLY ONE, ONCE, BEFORE
 * THE FIRST TAPE.** The refusal and its reasons live in `seedlingChannel.js`
 * since H2, shared by every logic-only Seedling gate (the readout, never the
 * `device.lost` text; absence refused too; `texFail`/`stalls` a second refusal).
 */
let logicOnlyProved = false;
async function proveLogicOnlyChannel(page) {
    if (WIN || logicOnlyProved) return;
    await assertLogicOnlyChannel(page);
    logicOnlyProved = true;
}

/** Boot a fresh page with the bot armed-ready. Each tape gets its own. */
async function freshPage() {
    const page = await browser.newPage();
    const logs = [];
    page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
    page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
    page.__logs = logs;

    await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
    await waitFor(page, 'runtime ready', () => page.evaluate(() => !!window.__runtimeReady));
    await page.click('#btn-start');
    await waitFor(page, 'bot callbacks registered',
        () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)));
    await proveLogicOnlyChannel(page);
    return page;
}

async function waitFor(page, desc, fn, timeoutMs = 120000) {
    const start = Date.now();
    let polls = 0;
    for (;;) {
        const v = await fn();
        if (v) return v;
        polls++;
        if (Date.now() - start > timeoutMs) {
            console.log('PAGE LOGS (last 30):\n' + (page.__logs ?? []).slice(-30).join('\n'));
            throw new Error(`timeout waiting for: ${desc} (${polls} polls in `
                + `${((Date.now() - start) / 1000).toFixed(1)}s)`);
        }
        await page.waitForTimeout(500);
    }
}

const botOn = (page, name, arg) => page.evaluate(
    ([n, a]) => {
        const g = window.__swfBridge && window.__swfBridge.game;
        if (!g || typeof g[n] !== 'function') return null;
        return a === undefined ? g[n]() : g[n](a);
    },
    [name, arg],
);

const botJsonOn = async (page, name, arg) => {
    const raw = await botOn(page, name, arg);
    if (raw === null) throw new Error(`bot.${name} returned null `
        + '(the page shim maps "" to null — a callback must never return the empty string)');
    try {
        return JSON.parse(raw);
    } catch {
        throw new Error(`bot.${name} returned non-JSON: ${raw}`);
    }
};

/**
 * Replay one tape on real-GPU Windows Chrome. The Python driver is a dumb
 * browser driver — all fixture and diff logic stays here, so the tape
 * format has exactly one implementation on the JS side.
 *
 * Windows `py.exe` cannot take Linux paths, so the driver and both JSON
 * files are staged under C:\\playwright\\ (= /mnt/c/playwright/).
 */
function replayOnWindows(name, tapeObj) {
    mkdirSync(WIN_SCRATCH_WSL, { recursive: true });
    const driverWsl = join(WIN_SCRATCH_WSL, 'seedling-bot-replay-win.py');
    writeFileSync(driverWsl, readFileSync(WIN_DRIVER));
    const tapeWsl = join(WIN_SCRATCH_WSL, `tape-${name}.json`);
    const outWsl = join(WIN_SCRATCH_WSL, `stream-${name}.json`);
    // ⛓ R7 slice 6d: the GAME-VISIBLE PROJECTION, at every game-facing
    // channel. A model-only tape feature never crosses to the game — see
    // `gameVisibleTape`'s docblock for why that is a claim and not a hack.
    writeFileSync(tapeWsl, JSON.stringify(gameVisibleTape(tapeObj)));
    try { unlinkSync(outWsl); } catch { /* first run */ }

    // ⚠ `execFileSync` with a pipe means NOTHING the driver prints is
    // visible until it exits, and an R1 walk tape is ten minutes long. The
    // driver therefore rewrites a progress sidecar every second, and this
    // names it up front so a watcher knows where to look — the alternative
    // is a run whose only observable states are "still going" and "done".
    const progressWsl = join(WIN_SCRATCH_WSL, `progress-${name}.json`);
    try { unlinkSync(progressWsl); } catch { /* first run */ }
    console.log(`    progress: tail ${progressWsl}`);
    // ⚠ `execFileSync` THROWS on a non-zero exit and its `message` is only
    // the command line — so a driver that failed and printed exactly why
    // (`REPLAY_FAIL`, plus the last 25 page log lines) would have all of it
    // discarded, leaving "Command failed" as the entire diagnosis. Re-raise
    // with the driver's own output attached.
    let out;
    try {
        out = runWindowsDriver(name, tapeObj);
    } catch (e) {
        const said = [e.stdout, e.stderr].filter(Boolean).join('\n').trim();
        throw new Error(`${e.message}${said ? `\n${said.split('\n')
            .filter((l) => !/wsl\.localhost|CMD\.EXE|UNC paths/i.test(l))
            .map((l) => `      ${l}`).join('\n')}` : ''}`);
    }
    // cmd.exe/py.exe launched from a WSL cwd emit a harmless UNC warning.
    const clean = out.replace(/\r/g, '').split('\n')
        .filter((l) => l && !/wsl\.localhost|CMD\.EXE|UNC paths/i.test(l));
    clean.forEach((l) => console.log(`    ${l}`));
    if (!existsSync(outWsl)) {
        throw new Error(`windows driver wrote no stream for ${name}`);
    }
    return JSON.parse(readFileSync(outWsl, 'utf8'));
}

/** The `py.exe` invocation itself, split out so its failure can be reported. */
function runWindowsDriver(name, tapeObj) {
    return execFileSync(WIN_PY, [
        '-3.12', `${WIN_SCRATCH_DOS}\\seedling-bot-replay-win.py`,
        '--url', PAGE_URL,
        '--tape', `${WIN_SCRATCH_DOS}\\tape-${name}.json`,
        '--out', `${WIN_SCRATCH_DOS}\\stream-${name}.json`,
        '--progress', `${WIN_SCRATCH_DOS}\\progress-${name}.json`,
        '--deadline-sec',
        String(Math.ceil(tapeDeadlineMs(name, tapeObj) / 1000)),
    ], { cwd: WIN_SCRATCH_WSL, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * The GAME's `transitions`, derived from the ticks it drained.
 *
 * `Bot.as`'s `botDrain` hardcodes `transitions: []` — the game does not
 * hand the field over and re-recording will never populate it — but §1
 * ruling 2 defines an entry as "the first observation tick whose `level` is
 * the new level", which makes it a pure function of the tick stream. So
 * this is where the game's side is filled in, on BOTH paths (record and
 * compare), from the one derivation in `tapeFormat.js`. The JS engine keeps
 * deriving ITS side from its own world swap; if both sides read the level
 * field, the transitions diff would degenerate into diffing the tick stream
 * against itself.
 *
 * The empty-field check is the reason this is a function and not an inline
 * spread: if a future AS3 build starts reporting transitions for real, that
 * should be a NAMED failure to reconcile, not something the derivation
 * quietly overwrites.
 *
 * ⛓⛓ THE WRAP ITSELF MOVED TO `tapeFormat.gameStreamFromDrain` (the per-tick
 * slice, 2026-08-19) AND THIS IS NOW ITS `check`. It was spelled here and
 * again in `run-seedling-director.mjs`, and `watch.html`'s per-tick verdict
 * would have been the third — in a page whose whole claim is that it feeds the
 * SAME comparator the SAME vocabulary this script does. ⛔ What stayed here is
 * the only part that is this harness's: turning the disagreement into a row.
 */
function withDerivedTransitions(name, drained) {
    const game = gameStreamFromDrain(drained);
    if (game.reported.length > 0) {
        check(`${name}: the game's own transitions agree with the derivation`,
            game.agrees, game.detail);
    }
    return game.stream;
}

/**
 * R0's ACCEPTANCE SIGNAL, asserted from the GAME's own `botStatus`.
 *
 * ⚠ The JS inventory mirror is NOT consulted for the verdict. It supplies
 * the EXPECTATION — which tick a grant should fire on, and which properties
 * should be true afterwards — and the game supplies the answer. Reading the
 * mirror for both would be the mirror agreeing with itself; the whole point
 * of putting the readout in the batch is that the recompiled game is the
 * oracle for the acceptance signal too, not only for positions.
 *
 * `saw_auto_advance` is checked on EVERY tape, not only the relaxed ones.
 * The auto-advance ships dark at R0 because every route avoids every
 * ceremony — so a non-zero count means the proximity-hazard census missed
 * something and a freeze fired that nobody planned for. That is exactly the
 * failure the sticky counter exists to make visible rather than absorb.
 */
function checkReadout(name, tape, status, stream, seam) {
    if (!status || typeof status !== 'object') {
        check(`${name}: botStatus is readable`, false, 'no status object');
        return null;
    }
    // The batch's readout must be PRESENT. A build without it would make
    // every assertion below vacuously true by comparing undefined to
    // undefined.
    const hasReadout = status.items && typeof status.items === 'object'
        && Array.isArray(status.cutscene) && typeof status.menu === 'boolean'
        && Array.isArray(status.grants);
    check(`${name}: botStatus carries the R0 readout`, !!hasReadout,
        hasReadout ? `${Object.keys(status.items).length} item properties, `
            + `cutscene=${JSON.stringify(status.cutscene)}, menu=${status.menu}`
            : 'items/cutscene/menu/grants missing — is this the pre-R0 build?');
    if (!hasReadout) return null;

    // ⚠ VERSION-SCOPED FROM R4, and the scoping is the whole point. The
    // counter used to increment on the RELEASE, and a `Help` ends its
    // freeze on the PRESS — so the sword's `Help(3)` was auto-advanced on
    // every run that collected it and the readout still said 0. The R4
    // batch counts a Help's ARRIVAL instead, which is NOT byte-inert: it
    // changes the reported value for the ~8 frozen R3 collection fixtures.
    // Gating the fix on `tape_version >= 4` is what keeps those fixtures'
    // committed expectations true, so the inertness gate stays a gate
    // rather than failing by being correct.
    //
    // For v<=3 the claim is unchanged and still a CENSUS GUARD: a non-zero
    // count means a freeze fired that nobody planned for. For a v4 tape the
    // count is honest, and the walk asserts it as a POSITIVE.
    // ⚠⚠ R5 SLICE 10: THE GATE WAS `tape_version < 4` AND EVERY R5 TAPE IS
    // v4 OR v5, so the arc's own fixtures had NO census guard at all. The
    // refuted shaft tape reported 217 dead frames with zero transitions and
    // nothing in the sweep said so (§22.8).
    //
    // ⛔ AND RE-ARMING IT IS NOT ENOUGH, which is the part worth writing
    // down. `Bot.autoAdvance`'s predicate is `Game.talking || helpUp`, and
    // v5's stated unit is "a FREEZE ARRIVAL, whatever raised it". Two
    // classes on this arc raise one and are NEITHER:
    //
    //   · `SealController` (§22.3) — the chest ceremony's 181 frames;
    //   · `FallRock` (slice 10)    — 197 frames, and it is what actually
    //                                happened on the shaft.
    //
    // So `saw_auto_advance == 0` is a guard over DIALOGUE freezes, and it
    // is armed here as exactly that. The freezes it cannot see are caught
    // by the dead-frame budget below, which is a different instrument and
    // is the one that would have caught the shaft.
    // ⚠ THE ASSERTION ITSELF IS BELOW, beside the dead-frame budget, because
    // its expectation is DERIVED from the model's collection list and
    // `expected` does not exist yet at this point in the function. Reaching
    // backwards for it is the temporal dead zone slice 11 opened with — the
    // third time this file's ordering has mattered, so the check moved to
    // the data rather than the data being dragged up to the check.

    // The JS side's expectation for this tape, from the same tape the game
    // just ran. `runTape` throws if a grant never fires, so a stale route is
    // caught before the comparison rather than by it.
    //
    // ⚠ A throw here is a NAMED failure for THIS tape, never an exception
    // that aborts the sweep — the same rule a missing expectation already
    // follows, and for the same reason: one unmodelled tape must not leave
    // every tape after it unreported. It is also what lets a rung RECORD an
    // oracle for a mechanic the JS does not model yet (the v2 slice-0
    // inversion): the recording is about the GAME, so `--record` still
    // writes it, and this check stays red until the transcription lands.
    let expected;
    try {
        expected = runTape(tape, { levelSource: atlasLevelSource() });
    } catch (e) {
        check(`${name}: the JS model runs this tape`, false,
            `${e.message} — the recording is still valid (it is the game's), but every `
            + 'readout expectation below needs the model, so they are not evaluated');
        return null;
    }

    // ── ⛓⛓ THE DEAD-FRAME BUDGET, R5 slice 10 ────────────────────────────
    //
    // `dead_frames` is `blackCover > 0 || Game.freezeObjects`, summed over
    // the run. Three things put frames in it and the model knows two of them
    // exactly:
    //
    //   · the freezes the RUN causes    `expected.frozenFramesOwed`
    //                                   (a FallRock's fall, exactly derived)
    //   · a ceremony's own freeze       `expected.sealCollections`
    //   · one room-load fade per BUILD  ⚠ NOT A CONSTANT — §22.6 measured
    //                                   21/20 on one level and 20/19 on
    //                                   another, because `blackCover` decays
    //                                   per RENDER and the gate samples per
    //                                   UPDATE. So it is a BAND, per load.
    //
    // The claim is therefore about the RESIDUE, and it is falsifiable: the
    // shaft tape's residue was 217 against one load, twenty times the band.
    // A check that could only ever pass would be worth nothing here — this
    // one is the reason the refutation is diagnosable at all.
    //
    // ⛔⛔ AND IT SITS *BELOW* `expected`, WHICH IS WHERE SLICE 11 HAD TO
    // MOVE IT. Slice 10 wrote it above the `let expected` declaration, so
    // every tape died in the temporal dead zone with `Cannot access
    // 'expected' before initialization` — a HARNESS error, reported once
    // and aborting the sweep on tape one. It was invisible for a whole
    // slice because that slice's baseline sweep had imported the modules
    // BEFORE the edit (§23.10), so the gate that would have caught it was
    // measuring the parent commit. ⇒ a sweep whose result predates the
    // change it is meant to gate is not a gate.
    // ── ⛔⛔ THE AUTO-ADVANCE EXPECTATION IS EARNED, NOT ZERO ───────────
    //
    // Slice 10 re-armed this guard as `saw_auto_advance === 0` for every
    // tape. Its first run reported `r4-walk-1-sword` and `r4-walk-full` at
    // 1 — and both are RIGHT. `Bot.autoAdvance`'s own docblock says so:
    // *"The sword's `Help(3)` is auto-advanced on every run that collects
    // the sword … a v4 tape gets the honest one, and R4 asserts it as a
    // POSITIVE."*
    //
    // ⛓ THREE `new Help(...)` EXIST IN THE WHOLE GAME, and only one is on
    // any route here:
    //
    //   `Inventory.as:174`   `new Help(0)`  — behind `if (help)`, which is
    //                                         exactly what R1's one AS3 line
    //                                         (`Inventory.help = false`)
    //                                         turns off. The suppression
    //                                         HOLDS; this is not it.
    //   `Game.as:938`        `new Help(2)`  — the intro cutscene's end.
    //   `Pickups/Sword.as:48` `new Help(3)` — in `Sword.removed()`, with NO
    //                                         `help` guard at all.
    //
    // ⇒ collecting the sword raises a Help that nothing suppresses, and the
    // counter reporting it is the readout working. The defect was a
    // CONSTANT expectation for a value the route earns.
    //
    // ⚠ AND IT IS STILL A CENSUS GUARD, because the expectation is exact:
    // a Help the route did NOT earn still goes red, and a sword collection
    // that FAILS to raise one goes red too. Version-scoped to match
    // `autoAdvance`'s own scoping — a v<=3 tape's counter is
    // bug-compatible and reports 0 however many Helps it dismissed.
    // ── ⛓⛓⛓ R7 SLICE 1: THE SCOPING IS GONE, AND IT IS THE BATCH'S ────
    //     ONLY VISIBLE EFFECT ON THE ROSTER
    //
    // `Bot.autoAdvance` had three counting rules (v<=3 counted phase-1
    // RELEASES, v4 a `Help`'s ARRIVAL, v5+ any freeze's arrival) and both
    // scopings were justified by "the committed expectations of the ~8
    // frozen R3 collection fixtures say `saw_auto_advance: 0`". ⛔ Measured
    // at R7 slice 0 over all 118 expectation files: **none of them carries
    // the field.** They are exactly `{ticks, transitions}`. What asserts it
    // is THIS LINE, re-derived from the model on every run.
    //
    // So the fork unified the counter (one rule, every version: count a
    // freeze ARRIVAL) and this expectation drops its version arm to match.
    // Without the co-change the three v<=3 sword tapes — `r3-collect-sword`,
    // `r3-walk-1-sword`, `r3-walk-full` — go RED BY BEING CORRECT: they
    // report the `Help(3)` they always raised and always dismissed.
    //
    // ⚠ THE PRESS SCHEDULE DID NOT MOVE. `dispatchKey` is unconditional on
    // every version and stayed that way (the batch's stated refusal), so no
    // frozen frame shifted, no LFSR draw moved, and the roster is expected
    // BYTE-IDENTICAL. This is the whole of what changed.
    // ── ⛓⛓⛓ R9 SLICE 12e⁗: THE EXPECTATION IS THE HELP MODEL'S, NOT ────
    //     THE PICKUP COUNT'S — AND THE PREMISE IT REPLACES IS ONE 12e‴
    //     MEASURED FALSE
    //
    // What stood here was `wantAutoAdvance = swordPickups`, justified as
    // *"each raising `Sword.removed()`'s unguarded `Help(3)`"*. A sword
    // pickup DOES raise the Help — that half was never wrong. What is wrong
    // is the step from "a Help was raised" to "`Bot.autoAdvance` counted an
    // arrival", because `autoAdvance()` is reached ONLY from the dead-frame
    // branch (`Bot.as:2877-2882`) and `Help.update` raises AND lowers the
    // freeze inside one update when the TAPE presses X or C
    // (`NPCs/Help.as:92-110`) — and `Main.as:67` puts `Bot.update()` above
    // `super.update()`, so `Bot` samples the freeze the PREVIOUS frame's
    // `Help.update()` left behind. A Help the tape dismisses on its own first
    // update is therefore never seen by the counter at all.
    //
    // ⛔ THE THIRD RE-RECORD RUN IS WHERE THAT CAME DUE (R9 §37.7): the
    // 78-tick `r8-solve-10` collects its sword, the game raises the Help, the
    // ceremony is priced, the inventory mirror matches — and the game's
    // `saw_auto_advance` is 0 against this check's 1. The counter was right
    // and the derivation was stale.
    //
    // `autoAdvanceArrivals` reads the model's OWN ledger (`drainPickupHelp`
    // already carries the `Input.pressed` edge predicate; a dismissed Help
    // spends zero frames and `gameClock.spend` drops a zero-frame span), so
    // there is one rule in one place rather than a second spelling of it here.
    //
    // ⛓ AND THE CHANGE CANNOT MOVE THIS GATE'S VERDICT ON ANYTHING COMMITTED,
    // WHICH IS MEASURED RATHER THAN HOPED: over all 149 committed tapes the
    // new derivation equals the old `swordPickups` on every one (149/149,
    // 0 disagreements) — `dialogueAutoAdvance.test.js` re-runs that agreement
    // on every suite run, so a future tape that separates them reds THERE
    // instead of surprising a `--win` sweep.
    const swordPickups = (expected.collected ?? []).filter((c) => c.item === 'sword').length;
    const wantAutoAdvance = autoAdvanceArrivals(expected.deadFrameSpans);
    const dismissed = swordPickups - wantAutoAdvance;
    check(`${name}: dialogue auto-advance is exactly what the route earns`,
        status.saw_auto_advance === wantAutoAdvance,
        status.saw_auto_advance === wantAutoAdvance
            ? `saw_auto_advance=${status.saw_auto_advance}, and the Help model earns `
                + `${wantAutoAdvance}${swordPickups > 0
                    ? ` — ${swordPickups} sword pickup(s) raising \`Sword.removed()\`'s`
                        + ` unguarded \`Help(3)\`, ${dismissed} of them dismissed by the`
                        + ' TAPE on the Help\'s own first update (`NPCs/Help.as:92-110`),'
                        + ' which `Bot.autoAdvance` never gets a dead frame to see'
                    : ''}`
            : `saw_auto_advance=${status.saw_auto_advance} against ${wantAutoAdvance} earned `
                + `(${swordPickups} sword pickup(s), ${dismissed} dismissed by the tape, `
                + `tape v${tape.tape_version}). `
                + (status.saw_auto_advance > wantAutoAdvance
                    ? 'A dialogue or Help the route was supposed to avoid froze the game, so '
                        + 'the proximity-hazard census missed something.'
                    : 'The model says this route leaves a Help standing into a dead frame and '
                        + 'the game counted no arrival — so either the pickup never fired, or '
                        + 'the tape dismissed the Help on a tick the model has in the wrong '
                        + 'place.'));

    // ── ⛓⛓ AND ITS FIRST RUN FOUND WHAT IT WAS MISSING — R5 slice 11 ───
    //
    // The budget shipped counting `sealCollections` — R5's CHEST seal — and
    // nothing else, which was every ceremony the slice that wrote it had in
    // front of it. Its first contact with the roster (it was in a TDZ until
    // slice 11, so it had never run) reported 26 tapes OUT OF BAND, and
    // every one of them by an exact multiple of a constant already banked:
    //
    //   23 tapes   150 x items collected   the ORDINARY `special` pickup
    //                                      ceremony — which is what R3 and
    //                                      R4 exist to drive
    //    3 tapes   174 + 150 x spawned     `FallRockLarge`'s freeze in L32,
    //                                      plus the BobBoss's RUNTIME-SPAWNED
    //                                      reward, which is in no level's
    //                                      pickup list and so in no
    //                                      `collected` record
    //
    // ⛓⛓ AND THE INSTRUMENT REDISCOVERED TWO FACTS THE MODEL HAD ALREADY
    // WRITTEN DOWN AND NEVER FED IT. `MODEL_EXEMPT` has described the
    // runtime-spawned reward and the 174-frame rock since R5 slice 3, in
    // prose. An independent stratum converging on the record is the thing
    // §14's law keeps asking for, and it is the evidence that this budget
    // measures the world rather than the model's assumptions.
    //
    // ⚠ EVERY TERM COMES FROM A BANKED CONSTANT, none from a literal here:
    // `CEREMONY_DEAD_FRAMES.pickup` is the measured 150 and
    // `MODEL_EXEMPT[name].freezeFrames` is `rockSchedule().bossSpawnsAt`,
    // which runs the fall as a loop because the closed form rounds wrong.
    // ⛓⛓⛓ R6 SLICE 3: A DEATH IS A LOAD THE TRANSITION LIST CANNOT SEE.
    //
    // `restartLevel()` builds a whole new `Game` in the SAME level, so the
    // level field never changes and `deriveTransitions` — the one derivation
    // both sides share — reports nothing. Its fade is a real fade all the
    // same, so a run that died and was counted as `transitions + 1` would be
    // one whole load of dead frames over its ceiling. ⛔ AND THE FIX IS
    // TWO-SIDED: the term comes from the MODEL's `playerDeaths`, so a model
    // that invented a death the game did not take blows the band from the
    // other direction.
    // ⛓⛓⛓ R6 SLICE 6d: AND A SAME-LEVEL ENDING REBOOT IS A LOAD NOBODY CAN
    // SEE EITHER — the death's own argument, on the other two `Seed` arms.
    // `Seed.update`'s plain and tree arms are both `new Game(level, …)`, so
    // the level field never changes and `deriveTransitions` reports nothing;
    // W-seed pays THREE load fades against a transition list of zero. Read
    // from the MODEL's `endingReboots`, so a model that invented one blows
    // the band from the other direction.
    // ⛔ …EXCEPT THE TERMINAL ONE, AND THE FENCEPOST IS THE HARNESS'S.
    // `Bot.update` disarms at the TOP of the frame `tick >= tickCount`, and
    // W-seed's credits reboot happens LATER IN THAT SAME FRAME — so its load
    // fade is never counted, because by the time it starts the bot has
    // stopped looking. A reboot on the tape's last observation costs the
    // dead-frame ledger nothing; every earlier one costs a whole fade.
    // ⛓⛓ SWIM R5, D5: the terms live in `deadFrameBand.deadFrameBudget`, which
    // `probe-seedling-deadframe-band` calls too, so the probe that derives the
    // band and this gate cannot drift apart again (the probe had missed every
    // R6 term above, and the ceremony STARTS term below: a tape that ends
    // mid-ceremony still paid its 150 frames, `r6-seed-control`'s first
    // recording).
    const exempt = MODEL_EXEMPT[name] ?? null;
    const {
        loads, runFreeze, sealFrames, pickupFrames, spawnedFrames, declaredFreeze, bootFadeSpent,
        modelled,
    } = deadFrameBudget({
        tape, expected, transitions: stream.transitions.length, exempt,
        armedAt: status.arm?.armed_at ?? null,
    });
    const residue = status.dead_frames - modelled;
    const { lo, hi } = fadeBand(loads);
    check(`${name}: the dead frames are accounted for`,
        residue >= lo && residue <= hi,
        `${status.dead_frames} dead = ${modelled} modelled `
        // ⚠ ITEMISED, not a single "ceremony" total. The failure this check
        // exists to diagnose is "which freeze is missing", and a lump sum
        // makes every one of them look the same — the 26 that failed its
        // first run were told apart by hand arithmetic off a single number.
        + `(${runFreeze} run freeze + ${sealFrames} seal + `
        + `${pickupFrames} pickup + ${spawnedFrames} spawned + ${declaredFreeze} declared`
        + `${bootFadeSpent ? ` − ${bootFadeSpent} boot fade spent before the arm` : ''}) `
        + `+ ${residue} residue, against ${describeFadeBand(loads)}`
        + `${residue >= lo && residue <= hi ? '' : ' ⛔ OUT OF BAND — a '
            + 'freeze fired that the model does not know about, and no positional '
            + 'comparison would report it: a frozen frame advances no tape tick'}`);

    // ⚠ Compared FIELD BY FIELD, not by JSON.stringify. AS3's JSON writer
    // emits object keys in its own order ({items, level, t}) and JS in
    // insertion order ({t, level, items}), so a stringify comparison
    // reports identical data as a mismatch — which is exactly what it did
    // on the first recording run.
    const renderGrant = (g) => `{t:${g.t}, L${g.level}, ${[...g.items].sort().join('+')}}`;
    const gameGrants = status.grants.map(renderGrant).join(' ');
    const wantGrants = expected.grants.map(renderGrant).join(' ');
    check(`${name}: the game fired the grants the tape asked for, at the same ticks`,
        gameGrants === wantGrants,
        `game: [${gameGrants}], expected: [${wantGrants}]`);

    // Every one of the 14, positives AND negatives. The negatives are what
    // catch a grant firing early or a table wired to the wrong setter — a
    // check that only asserted the granted item would pass a build that
    // granted all fourteen.
    // ⛔ AMENDED BY THE DECLARED ENCOUNTER EXEMPTION, and the amendment is
    // announced. `r5Chain.MODEL_EXEMPT` names, per fixture, the items the
    // GAME earns through a mechanic the engine cannot model — a boss's
    // runtime-spawned reward is in no level's pickup list, so no reading of
    // the extract could ever produce it. Folding them in makes this check
    // HARDER: a run that fought the boss and lost now fails here.
    // ⚠ `exempt` is bound ONCE, up in the dead-frame budget — the budget
    // spends the same row's `earned` and `freezeFrames`, so two bindings of
    // the same lookup would be two places to keep in step.
    const mirror = { ...expected.inventory };
    for (const item of exempt?.earned ?? []) {
        const spec = ITEM_PROPERTIES[item];
        if (!spec) {
            check(`${name}: the exemption names a real item`, false,
                `MODEL_EXEMPT["${name}"].earned lists "${item}", which is not one of the `
                + `fourteen (${Object.keys(ITEM_PROPERTIES).join(', ')})`);
            continue;
        }
        if (spec.kind === 'add') mirror[spec.property] = spec.base + spec.value;
        else mirror[spec.property] = true;
    }
    if (exempt) {
        console.log(`MODEL-EXEMPT: ${name} — earns [${exempt.earned.join(', ') || 'nothing'}]`
            + `${exempt.refusesInput ? ', refuses input' : ''}. ${exempt.why}`);
    }
    const wrong = Object.entries(mirror)
        .filter(([prop, want]) => status.items[prop] !== want)
        .map(([prop, want]) => `${prop}: game ${status.items[prop]}, expected ${want}`);
    check(`${name}: all 14 item properties match, positives and negatives`,
        wrong.length === 0, wrong.length ? wrong.join('; ')
            : `hitsMax=${status.items.hitsMax}, `
            + `${Object.values(mirror).filter((v) => v === true).length} `
            + `flag(s) true${exempt?.earned.length ? ` (${exempt.earned.length} EARNED, `
                + 'not granted)' : ''}`);
    // ...and the exemption has to be EXERCISED. An entry whose fixture
    // matches the plain mirror is a fixture that did not do the thing it is
    // exempt for, which is exactly the shape a stale exemption takes.
    if (exempt && exempt.earned.length > 0) {
        const plainWrong = Object.entries(expected.inventory)
            .filter(([prop, want]) => status.items[prop] !== want);
        check(`${name}: the encounter exemption is EXERCISED`, plainWrong.length > 0,
            plainWrong.length > 0
                ? `the game's item set really does differ from the tape's mirror by `
                    + `[${exempt.earned.join(', ')}] — the encounter fired`
                : 'the game matches the UNAMENDED mirror, so nothing was earned and this '
                    + 'exemption is hiding a run that did not happen');
    }

    // ── R4: THE EQUIP, TWO-SIDEDLY ────────────────────────────────────
    // A new tape field is a place for two consumers to disagree, and this
    // one is the worst-shaped kind: `Player.useItem` switches on
    // `Inventory.getItem(Main.primary)` and falls through to NOTHING for a
    // slot that does not exist, so a mirror that had the slot ORDER wrong
    // would not error — every press would just quietly be a sword slash,
    // and the first symptom would be a bridge that never opened, thousands
    // of ticks away from the cause.
    //
    // So both halves are read from the GAME (`Main.primary`, and
    // `Inventory` SCANNED slot by slot) and compared against the JS
    // mirror's own transcription of `addItemsFromSave`. Asserted on EVERY
    // tape, not just the ones that equip: a v1/v2/v3 fixture's expectation
    // is `primary = 0` and a slot array that follows from its own grants,
    // which is exactly the negative control this needs.
    if (status.primary !== undefined) {
        check(`${name}: Main.primary matches the mirror`,
            status.primary === expected.primary,
            `game: ${status.primary}, expected: ${expected.primary}`);
        const gameSlots = (status.inventory_slots ?? []).join(',');
        // ⛔ RECOMPUTED FROM THE AMENDED MIRROR. `addItemsFromSave` builds the
        // slot array from the item booleans, so an earned item is a slot the
        // tape's own mirror cannot have — and reading the unamended array
        // here would report the encounter's success as a slot-order defect.
        const wantSlots = (exempt?.earned.length
            ? inventorySlotsFor(mirror) : (expected.inventorySlots ?? [])).join(',');
        check(`${name}: the inventory slot ARRAY matches the mirror`,
            gameSlots === wantSlots,
            `game: [${gameSlots}], expected: [${wantSlots}] `
            + '(ids: 0 sword, 1 fire, 2 wand, 3 spear, 4 ghostsword, 5 firewand)');
        // And the two together: the slot the tape selected must actually
        // hold something. This is the check `parseTape` cannot make (it
        // sees a tape, not a run) and the one `Bot.as` defers (the array
        // does not exist until the first `inventory.update()`).
        const held = status.inventory_slots ?? [];
        check(`${name}: the selected slot holds an item`,
            held.length === 0 ? status.primary === 0 : status.primary < held.length,
            `primary=${status.primary} against ${held.length} slot(s)`);
    }

    // ⚠ `drownTimer` is CUMULATIVE and never reset off-hazard, so this is a
    // POSITIVE control for the forbidden-floor policy rather than a
    // formality: a walk that declares lava armed and still reports 0 has,
    // in the game's own accounting, never once stood on an unprotected
    // hazard tile. Every tape on the ladder to date should report 0 —
    // R1-R3 coerce all four hazards, so nothing can touch it.
    //
    // ⛔ AMENDED BY THE DECLARED DROWN EXEMPTION (R5 slice 4 step 4), and
    // like `MODEL_EXEMPT` it HARDENS. `r5Swim.DROWN_EXPECTED` names, per
    // fixture, the arm that is supposed to drown and the band its contact
    // must fall in — and a declared arm reporting 0 fails, because a
    // drowning control that did not drown is a pair that proves nothing
    // about armed water. The logic is a pure function so all four quadrants
    // are mutated red in vitest rather than only ever seen passing here.
    const drown = drownFinding(name, status.drown_timer);
    if (drown) check(drown.name, drown.ok, drown.detail);

    // ── ⛓⛓⛓ R6 SLICE 6d: THE WIN STATICS, AND THE FIRST TAPE TO MOVE ONE ──
    //
    // The baseline was "they stay false until R6 actually beats the game",
    // pinned so the terminal assertion had something to flip. W-blood is the
    // flip: `Seed.update`'s bloody arm sets `Game.cutscene[1] = true` on the
    // line above `FP.world = new Game(1, 64, 96, false)`.
    //
    // ⛔⛔ AND THE EXPECTATION IS DERIVED FROM THE MODEL, not from a new tape
    // field — `endingReboots` already says which arm ran and therefore which
    // `cutscene` slot it set. So the check is TWO-SIDED in the strong sense:
    // a run that declared no ending must leave every static false (the old
    // pin, unchanged), and a run whose model rebooted must find the flag SET
    // in the game or the arm never ran.
    //
    // ⛔ `menu` STAYS FALSE ON BOTH, and that is the sharpest thing here.
    // W-blood lands in L1 with `cutscene[1]` armed and parks 23.5 px from an
    // Oracle whose `doneTalking()` is `exitToMenu()`; a `menu = true` in this
    // window means the HARNESS walked that dialogue (trap 92), and the record
    // would be a claim about the instrument. `R6_BLOOD_MENU_DERIVATION`.
    // ⛔ THE COMPARISON IS AGAINST THE MODEL'S OWN FINAL ARRAY, not against
    // the arms it ran — because the tree arm SETS `[2]` on the way in and
    // CLEARS it on the way out (`Seed.as:78`, the only thing in the game
    // that does), so W-seed runs two reboots and finishes with every flag
    // false again. An expectation derived from "which arms fired" would
    // demand a `true` the game is right not to have.
    const modelCutscene = expected.cutscene ?? [false, false, false, false];
    const ranEnding = (expected.endingReboots ?? []).length > 0;
    if (!ranEnding) {
        check(`${name}: the win statics are still false`,
            status.menu === false && status.cutscene.every((c) => c === false),
            `menu=${status.menu}, cutscene=${JSON.stringify(status.cutscene)}`);
    } else {
        const same = JSON.stringify(status.cutscene) === JSON.stringify(modelCutscene);
        check(`${name}: \`Game.cutscene\` is exactly what the model's ending arms left`,
            same,
            same
                ? `cutscene=${JSON.stringify(status.cutscene)} after `
                + `${(expected.endingReboots ?? [])
                    .map((r) => `${r.arm} L${r.fromLevel}->L${r.toLevel}@${r.t}`)
                    .join(', ')}`
                : `cutscene=${JSON.stringify(status.cutscene)} against the model's `
                + `${JSON.stringify(modelCutscene)}. A flag the model set and the game `
                + 'did not means the terminal arm never ran; the other way round means '
                + 'a second arm fired that nothing accounts for.');
        if (expected.credits) {
            // ── ⛓⛓⛓ THE RUNG'S TERMINAL: "the game says it was beaten" ──
            //
            // `menu_state` is a DIRECT readout since slice 6a, so this is a
            // measurement rather than the elimination §8.8 had to settle
            // for. The elimination stays as the second stratum — the readout
            // says it is a menu with index 2, `R6_MENU_WRITERS` says the 2
            // came from the tree — and `menuWriterEliminations('W-seed')` is
            // asserted in vitest rather than restated here.
            check(`${name}: ⛓⛓⛓ THE CREDITS — the game's own \`menu_state\` reads 2`,
                status.menu === true && status.menu_state === expected.credits.menuState,
                status.menu === true && status.menu_state === expected.credits.menuState
                    ? `menu=true, menu_state=${status.menu_state} — the ladder's first `
                    + '"the game says it was beaten", conditional on the declared save '
                    + `state. The model reached it at tick ${expected.credits.t}`
                    : `menu=${status.menu}, menu_state=${status.menu_state} against the `
                    + `model's ${expected.credits.menuState}. \`menuState\` survives `
                    + '`Game`\'s constructor only because `Game.menu = true` is assigned '
                    + 'BEFORE the world (`end()`\'s `if (!menu) menuState = 0` would '
                    + 'wipe it), so a 0 here means the tree arm did not run.');
        } else {
            check(`${name}: …and no menu — the harness did not walk the Oracle`,
                status.menu === false,
                status.menu === false
                    ? 'menu=false with `cutscene[1]` armed in L1, which is the whole point '
                    + 'of ending the tape with no key edge: `Oracle.doneTalking()` under '
                    + 'that flag is `exitToMenu()`'
                    : 'menu=TRUE — something completed L1\'s Oracle dialogue. The tape '
                    + 'presses nothing after the reboot, so the only candidate is '
                    + '`Bot.autoAdvance` (trap 92) and this record is a claim about the '
                    + 'harness, not the game');
        }
    }

    // ── ⛓⛓⛓ R6 SLICE 3: WHAT THE RUN TOOK, FROM THE GAME'S OWN READOUT ──
    //
    // `hits` and `hits_timer` are R5-batch readouts that NOTHING consumed
    // until this slice — the arc's own "a readout with no reader is a
    // bounded vacuity" debt, paid. They are the terminal state of
    // `playerDamage`'s two counters, and asserting them turns every
    // `noDamage: false` tape into a check on the damage model rather than
    // only on the positions it produces.
    //
    // ⛔ ASSERTED ON EVERY TAPE, not only the ones that take damage. A
    // guarded tape reporting `hits: 0` is the NEGATIVE control for the whole
    // model: a build in which `Bot.noDamage` had stopped working would move
    // this number on ninety-nine fixtures at once, and no position
    // comparison would say why.
    //
    // ⚠ `hits` is a Number in the game (`WandShot` damage is 0.5), so this
    // compares numerically and not by identity of ints.
    if (status.hits !== undefined) {
        /**
         * ⛓⛓⛓ R9 SLICE RR, ⚖ 47b (2) / ⚖ 64 — **THE COMPARED COUNTERS COME
         * OFF THE FROZEN LATCH, NOT OFF THE POLL.**
         *
         * ⛔⛔ WHAT THE THREE SURFACES SAID, AND WHAT IS TRUE. This block, and
         * `plan-seedling-r9-l6-harmless-window.mjs`, and ⚖ 47b (2) itself all
         * said the status was read *"up to ~8 engine frames after the tape's
         * last observation, with the tape's last keys STILL HELD because
         * nothing dispatches a release"*. The second half is FALSE and was
         * never measured: `Bot.update` releases every span whose `to == tick`
         * at `tick == tickCount`, above `recordEdges()` and above the disarm
         * block, and its own comment says so — *"the final observation has
         * been recorded and every hold released"*. Measured over the committed
         * roster at this head: `max(span.to) <= tick_count` on 149 of 149
         * tapes, and 74 of them end a span exactly AT `tick_count`. What
         * actually spends those frames is the WORLD — bodies move,
         * `hitUpdate()` counts down, and the player coasts out its friction —
         * which is enough to produce every failure the sentence was written
         * for.
         *
         * ⛓⛓⛓ AND THE FIX WAS ALREADY ON THE WIRE. `Bot.latchSeam` runs at
         * the disarm tick, AFTER the final observation and BEFORE that frame's
         * `super.update()`, and it carries `arrival.velocity =
         * {vx, vy, hits, hits_timer}`. The Windows driver already drains it
         * through `botSeam` and already writes it into `--out` as `seam`, on
         * both the single-tape and the `--tapes` shapes. Nothing had to be
         * built: this comparison simply had to READ it.
         *
         * ⇒ the drift is ZERO BY CONSTRUCTION rather than by timing, and it
         * does not depend on `poll_sec`, on the frame rate, on machine load,
         * or on a tape's post-tape margin. ⛔ SO `hits_timer` IS AN EQUALITY
         * AGAIN (see below), and the quiet `die()`-to-zero failure this block
         * used to warn about cannot happen: a hit taken after the latch moves
         * nothing this compares.
         *
         * ⛔ NO FALLBACK. A missing or player-less latch REDS THE ROW BY NAME
         * rather than dropping back to the poll — a fallback would silently
         * reinstate exactly the defect it replaced, and the polled value is
         * kept only in the DETAIL, where it is a free per-tape measurement of
         * the post-tape drift instead of the hidden variable it used to be.
         */
        const frozen = seam && seam.seam ? seam.seam['arrival.velocity'] : null;
        const drift = (a, b) => (typeof a === 'number' && typeof b === 'number'
            ? `${a === b ? 'no' : `${a - b}`} post-tape drift` : 'polled value absent');
        check(`${name}: the seam latch carries the frozen terminal counters`,
            !!frozen && typeof frozen.hits === 'number'
                && typeof frozen.hits_timer === 'number',
            frozen
                ? `hits ${frozen.hits}, hits_timer ${frozen.hits_timer}, latched at tick `
                    + `${seam.seam['latch.tick']}`
                : '⛔ no `arrival.velocity` on the latch — `latchSeam` takes it from '
                    + '`findPlayer()`, so a null here is a disarm with no player in scope. '
                    + 'The polled `botStatus` is NOT substituted: it is read up to a poll '
                    + 'after the tape and the counters it carries are a different frame\'s.');
        check(`${name}: the game's own \`hits\` matches the damage model`,
            !!frozen && frozen.hits === expected.damage.hits,
            `game (frozen at the last observation): ${frozen ? frozen.hits : '—'}, `
            + `model: ${expected.damage.hits}; polled ${status.hits} `
            + `(${drift(status.hits, frozen ? frozen.hits : null)})`
            + `${expected.playerHits.length ? ` — ${expected.playerHits.length} landed hit(s), `
                + `${expected.playerDeaths.length} death(s); a death RESETS \`hits\`, so a `
                + 'mismatch here can be a death the model placed on the wrong tick' : ''}`);
        /**
         * ⛓⛓⛓ R9 SLICE RR — **AND SO `hits_timer` IS AN EQUALITY AGAIN.**
         *
         * ⛔ THE HISTORY, KEPT BECAUSE IT IS WHY THE BOUND EXISTED. R6 turned
         * this into a one-sided bound on its first non-zero tape:
         * `r6-contact-pair-standing` ended mid-window with the model saying 1
         * and the game saying 0, all 91 observations byte-identical.
         * `hitUpdate()` runs in `Player.update`, which kept running after the
         * tape's last observation, and the POLL read it some unbounded number
         * of engine frames later — a countdown is exactly the quantity a few
         * extra frames destroy. R9 slice 12c‴ then measured that the `hits`
         * EQUALITY above was not safe by contrast either: a further hit that
         * is the KILLING one moves `hits` to ZERO (`Player.hit`'s
         * `hits >= hitsMax` arm calls `die()`), so the same frames that only
         * ever LOWER the countdown can RESET the counter, and the diagnostic
         * then reads *"the model over-counted"* — a true sentence about the
         * wrong subject.
         *
         * ⛓ BOTH OF THOSE ARE ARTEFACTS OF READING A POLL. The latch is taken
         * at the disarm tick, so the frozen counters are the tape's OWN
         * terminal state and the model's terminal state is the same instant's.
         * A bound would now be strictly weaker than the measurement supports —
         * and its weak direction was NAMED here for two rungs: *"a model that
         * thought the window LONGER than it is passes this bound"*. That gap
         * closes with the equality, and what used to catch it (the position
         * stream, tick for tick) becomes corroboration rather than the only
         * witness.
         *
         * ⇒ the polled value stays on the DETAIL line as the drain gap it
         * always was. Every tape in a roster run now reports its own post-tape
         * drift, which is the census nobody could take while the drift was the
         * thing being compared.
         */
        check(`${name}: the game's own \`hits_timer\` matches the damage model`,
            !!frozen && frozen.hits_timer === expected.damage.hitsTimer,
            `game (frozen at the last observation): ${frozen ? frozen.hits_timer : '—'}, `
            + `model: ${expected.damage.hitsTimer}; polled ${status.hits_timer} `
            + `(${drift(status.hits_timer, frozen ? frozen.hits_timer : null)}`
            + `${frozen && status.hits_timer < frozen.hits_timer
                ? ' — `hitUpdate` keeps running after the tape\'s last observation, which is'
                  + ' what the poll used to be measuring' : ''})`);
    }

    // ── ⛓⛓⛓ R7 SLICE 1: `botStatus.save`, CONSUMED AT LAST (R6 debt 6) ─
    //
    // `Bot.saveReadout()` has shipped since R5 slice 23, live off
    // `Player.hasTotemPart(i)` / `Player.hasKey(i)` / `Main.hasSealPart(i)`,
    // and the sweep read fourteen other `botStatus` fields and not this one.
    // So the sixteen BOOTED seals and every DRIVEN key collect were asserted
    // from the model side and the observation stream, never from the game's
    // own save array — `botMobiles`' shape of debt, one readout later.
    //
    // ⛔ THE READOUT MUST BE PRESENT. A build without it would make every
    // assertion below vacuously true by comparing undefined to undefined,
    // which is the failure the R0 acceptance-signal check exists to prevent.
    if (status.save !== undefined) {
        const want = expected.saveState;
        const gameKeys = (status.save.keys ?? []).map(Boolean);
        const gameTotem = (status.save.totem_parts ?? []).map(Boolean);
        const gameSeals = (status.save.seal_parts ?? []).map(Number);
        if (!want) {
            check(`${name}: the model reports a save state to check against`, false,
                'runTape returned no `saveState` — the v1 engine ran (noclip with no '
                + 'levelSource), so the game\'s array has nothing to be compared with');
        } else {
            // ⛓ KEYS ARE AN EQUALITY, and they are the strong arm: the model
            // knows every key it booted with (the v6 `save` block) and every
            // key a ceremony earned (`BossKey.removed()` writes
            // `Player.hasKeySet(keyType, true)`), so both directions are
            // real. A key the game holds and the model does not is an
            // unmodelled collection; the reverse is a ceremony that never
            // completed.
            check(`${name}: the game's own \`hasKey\` array matches the model`,
                gameKeys.join(',') === want.keys.join(','),
                `game: [${gameKeys}], model: [${want.keys}]`
                + `${gameKeys.join(',') === want.keys.join(',') ? '' : ' — a key the '
                    + 'model does not hold was collected (or a ceremony the model '
                    + 'completed never wrote its flag)'}`);
            // ⛓ SAME FOR THE TOTEM PARTS, and this arm found its own defect:
            // the census carried a `bosskey`'s `keyType` and NOT a
            // `totempart`'s index, so the model could never have said which
            // of the five moved. Fixed in this batch (`levelWorld`'s pickup
            // row) — the consumer is what made the silence visible, which is
            // debt 6's whole shape.
            check(`${name}: the game's own \`hasTotemPart\` array matches the model`,
                gameTotem.join(',') === want.totem_parts.join(','),
                `game: [${gameTotem}], model: [${want.totem_parts}]`);
            // ⛔⛔ THE SEALS ARE A SHAPE CLAIM, NOT AN IDENTITY ONE, AND
            // SAYING SO IS THE POINT. `Chest.open()` picks the identity with
            // a REJECTION SAMPLER — `floor(Math.random()*16)` redrawn until
            // `getSealPart` finds an unused slot, the commit being a side
            // effect inside the predicate — so which seal lands in which slot
            // is a fact about the run's stream position. What the model does
            // know, exactly:
            //
            //   · the boot-declared prefix is untouched (positional, v6);
            //   · one slot fills per chest OPENED (not per ceremony
            //     completed — the identity commits at open, so open-and-die
            //     still awards it);
            //   · every filled slot holds a legal, UNIQUE identity in 0..15
            //     and every empty one holds -1, because the sampler cannot
            //     produce anything else.
            //
            // An equality check here would be a check that could only pass by
            // accident, and a skipped check would be a silence.
            const filled = gameSeals.filter((v) => v !== -1);
            const wantFilled = want.bootSealParts.length + want.sealSlotsEarned;
            const prefixOk = want.bootSealParts
                .every((id, i) => gameSeals[i] === id);
            const uniqueOk = new Set(filled).size === filled.length
                && filled.every((v) => v >= 0 && v < gameSeals.length);
            const compactOk = gameSeals.slice(filled.length).every((v) => v === -1);
            check(`${name}: the game's own \`hasSealPart\` array has the shape the run earns`,
                filled.length === wantFilled && prefixOk && uniqueOk && compactOk,
                `game: [${gameSeals}] — ${filled.length} filled against `
                + `${want.bootSealParts.length} booted + ${want.sealSlotsEarned} chest(s) `
                + `opened${prefixOk ? '' : '; the BOOTED PREFIX MOVED'}`
                + `${uniqueOk ? '' : '; a repeated or out-of-range identity, which the '
                    + 'rejection sampler cannot produce'}`
                + `${compactOk ? '' : '; a -1 BELOW a filled slot, which `getSealPart` '
                    + '(first empty slot wins) cannot produce'}`
                + ' (identities are RNG at chest OPEN and are not predicted)');
        }
    } else {
        check(`${name}: botStatus carries the save readout`, false,
            '`save` is missing — this is a pre-R5-slice-23 build, and every save '
            + 'assertion would be vacuous against it');
    }

    // ── ⛓ R7 SLICE 1: THE EDGE ECHO (R6 debt 4) ───────────────────────
    //
    // The debt asks for "one boolean that separates the candidate mechanisms
    // in one run" — did the GAME see the edge on the tick the tape named.
    // `Bot.recordEdges` latches `Input.pressed`/`released`/`check` at the top
    // of each armed tick, so the totals are what the game actually received.
    //
    // ⛔ ASSERTED AGAINST THE TAPE'S OWN SPANS, which is what makes it a
    // check rather than a printout: every span is one press and one release,
    // so the totals are `spans per key` — EXCEPT for `primary`, which
    // `autoAdvance` also dispatches, and there the tape's count is a LOWER
    // BOUND. A key whose totals fall short means an edge the game never saw.
    if (status.input && status.input.press_totals) {
        const spansPerKey = {};
        for (const span of tape.inputs) {
            spansPerKey[span.key] = (spansPerKey[span.key] ?? 0) + 1;
        }
        // ⚠ EVERY span is observable, including one ending exactly at
        // `tick_count`: `recordEdges` runs after the dispatch loops and
        // BEFORE the disarm, so the final tick's release is latched too.
        // `autoAdvance`'s presses are NOT — they fire on DEAD frames, which
        // return before the echo — so `primary` may only ever run OVER.
        const short = Object.entries(spansPerKey)
            .filter(([k, n]) => (status.input.press_totals[k] ?? 0) < n
                || (status.input.release_totals[k] ?? 0) < n)
            .map(([k, n]) => `${k}: ${status.input.press_totals[k] ?? 0} press / `
                + `${status.input.release_totals[k] ?? 0} release against ${n} span(s)`);
        check(`${name}: the game saw every edge the tape dispatched`,
            short.length === 0,
            short.length === 0
                ? `${Object.entries(spansPerKey).map(([k, n]) => `${k} x${n}`).join(', ')
                    || '(no spans)'} — all seen`
                + `${(status.input.press_totals.primary ?? 0) > (spansPerKey.primary ?? 0)
                    ? `; primary +${(status.input.press_totals.primary ?? 0)
                        - (spansPerKey.primary ?? 0)} from autoAdvance` : ''}`
                : `${short.join('; ')} — an edge was dispatched and the game never `
                    + 'reported seeing it');
    }

    // ── R3: the first half of the crutch LEDGER ───────────────────────
    // `Lock.turnOff()` calls `Game.setPersistence(tag, false)`, so a lock
    // the PLAYER opened leaves its flag in `persistence_cleared` — the R3
    // batch's readout, scanned from `Main.levelPersistence` rather than
    // echoed from the tape. This asserts the direction that is already
    // true: everything the model says was opened by hand really is off in
    // the game's own array.
    //
    // ⚠ Deliberately NOT the exact-set claim yet. A pickup's `removed()`
    // clears a flag too, so the full ledger — "off in the game iff the tape
    // declared it or the run earned it" — needs the collected pickups'
    // tags as well, and that lands with the walk.
    const clearedInGame = new Set((status.persistence_cleared ?? [])
        .map((c) => `${c.level}:${c.tag}`));
    const opened = expected.lockSnaps ?? [];
    if (opened.length > 0) {
        const missing = opened
            .filter((s) => !clearedInGame.has(`${s.level}:${s.persistTag}`))
            .map((s) => `${s.id} (${s.level}:${s.persistTag})`);
        check(`${name}: every touch-lock the player opened wrote its persistence flag`,
            missing.length === 0,
            missing.length === 0
                ? `${opened.map((s) => `${s.id} -> ${s.level}:${s.persistTag}`).join(', ')} `
                + `off, out of ${clearedInGame.size} flag(s) off in all`
                : `${missing.join(', ')} still SET — the lock opened but nothing wrote `
                + 'the flag, so the clear crutch has not actually been retired for it');
    }

    // ── ⛓ SWIM U5: THE BOBBOSS ENCOUNTER'S WRITES, FROM THE GAME'S OWN ARRAY ──
    //
    // `FallRockLarge.fall()` clears the rock's tag on the ARM frame, and
    // `Fire.removed()` runs `setPersistence(-1, false)`, which lands in L31's
    // last slot. Both are in the model's `bobBoss` ledger; both must be off
    // in the game. (The exact-set claim stays `r5Acceptance`'s.)
    const bobWrites = (expected.bobBoss ?? []).filter((r) => r.flag);
    if (bobWrites.length > 0) {
        const missing = bobWrites
            .filter((r) => !clearedInGame.has(`${r.flag.level}:${r.flag.tag}`))
            .map((r) => `${r.what} (${r.flag.level}:${r.flag.tag})`);
        check(`${name}: every BobBoss-encounter write the model made is off in the game`,
            missing.length === 0,
            missing.length === 0
                ? bobWrites.map((r) => `${r.what} -> ${r.flag.level}:${r.flag.tag}`).join(', ')
                : `${missing.join(', ')} still SET in the game`);
    }

    // ── ⛓ SEEDLING FIDELITY F4: A STATIC BODY THE MODEL KILLED WROTE ITS TAG ──
    //
    // `SandTrap.removed()` runs `Game.setPersistence(tag, false)` when `endAnim`
    // removes the body, so every row of the model's `staticBodyDeaths` must be off
    // in the game's own array, whichever channel the model wrote it through.
    const staticDeaths = expected.staticBodyDeaths ?? [];
    if (staticDeaths.length > 0) {
        const missing = staticDeaths
            .filter((d) => !clearedInGame.has(`${d.level}:${d.tag}`))
            .map((d) => `${d.id} (${d.level}:${d.tag})`);
        check(`${name}: every static body the model killed wrote its own tag in the game`,
            missing.length === 0,
            missing.length === 0
                ? staticDeaths.map((d) => `${d.id} -> ${d.level}:${d.tag} (removed t${d.removedAt}, `
                    + `${d.write})`).join(', ')
                : `${missing.join(', ')} still SET — the model removed a body the game did not`);
    }

    // ── ⛓⛓⛓ R6 SLICE 4: THE BOSS-KILL LEDGER, FROM THE GAME'S OWN ARRAY ──
    //
    // The rung's HEADLINE (§3.1) is "kills by persistence tag, asserted
    // from the game's own persistence readout", and this is where it is
    // asserted. `BossTotem.removed()` runs `Game.setPersistence(tag,
    // false)`, so a kill lands in `persistence_cleared` exactly like a
    // touch-lock's open — the polarity is a CLEAR, not a set.
    //
    // ⛔⛔ AND THE NEGATIVE ARM IS ASSERTED TOO, on every tape that reaches
    // a boss room without killing anything. `r6-totem-control` lands NINE of
    // the ten shots and its whole claim is that `{43,5}` stayed SET — which
    // is a statement about the game's array and not about the model's, so
    // it is checked here rather than only in vitest. A one-sided ledger
    // ("every kill wrote its flag") would pass on a build that cleared the
    // flag for every visitor.
    if ((expected.bossKills ?? []).length > 0) {
        const missing = expected.bossKills
            .filter((k) => k.flag && !clearedInGame.has(`${k.flag.level}:${k.flag.tag}`))
            .map((k) => `${k.id} (${k.flag.level}:${k.flag.tag})`);
        check(`${name}: every boss the run KILLED wrote its persistence flag`,
            missing.length === 0,
            missing.length === 0
                ? `${expected.bossKills.map((k) => `${k.id} -> ${k.flag.level}:${k.flag.tag} `
                    + `(kill ${k.killTick}, tag ${k.tagTick})`).join(', ')} off`
                : `${missing.join(', ')} still SET — the model killed a boss the game did `
                + 'not, or `removed()` never ran (the white-out is 240 RENDER frames and '
                + 'the tape may have stopped inside it)');
    } else if ((expected.bossWalks ?? []).length > 0) {
        // The run woke a boss and did NOT kill it: its tag must still be on.
        const wronglyCleared = [...clearedInGame]
            .filter((k) => k === '43:5');
        check(`${name}: the boss the run did NOT kill kept its flag`,
            wronglyCleared.length === 0,
            wronglyCleared.length === 0
                ? '{43,5} still set, with the boss awake and walking'
                : `${wronglyCleared.join(', ')} CLEARED by a run that never killed him`);
    }

    // ── ⛓⛓⛓ R6 SLICE 5: THE SHIELDSPIRE'S ROW OF THE SAME LEDGER ─────
    //
    // ⛔ AND ITS WRITE SITE IS NOT `removed()`. `ShieldBoss.startDeath` is
    // `Game.setPersistence(tag, false); play("die")` — the flag is written
    // by the killing HIT, 34 ticks before the body leaves the world. So a
    // tape that stops between the two still owes `{19,0}` in the game's
    // array, which is the OPPOSITE fencepost from the totem's (whose flag
    // lands 241 ticks after the kill and whose tape must NOT stop early).
    //
    // ⛔⛔ TWO-SIDED, like the totem's. `r6-shield-control` lands two of the
    // three hits and its whole claim is that `{19,0}` stayed SET — and it
    // is a claim about the GAME's array, so a build that cleared the flag
    // for every visitor would pass a one-sided check.
    const shieldKills = (expected.shieldBossKills ?? []).filter((k) => k.what === 'tag');
    const shieldSaw = (expected.shieldBossBand ?? []).length > 0;
    if (shieldKills.length > 0) {
        const missing = shieldKills
            .filter((k) => k.flag && !clearedInGame.has(`${k.flag.level}:${k.flag.tag}`))
            .map((k) => `${k.id} (${k.flag.level}:${k.flag.tag})`);
        check(`${name}: every ShieldBoss the run KILLED wrote its persistence flag`,
            missing.length === 0,
            missing.length === 0
                ? shieldKills.map((k) => `${k.id} -> ${k.flag.level}:${k.flag.tag} off at `
                    + `tick ${k.t} (destroy ${k.destroyTick}, removed ${k.removedTick})`)
                    .join(', ')
                : `${missing.join(', ')} still SET — the model killed a ShieldBoss the `
                + 'game did not. `startDeath` writes the flag INSIDE the killing hit, so '
                + 'this cannot be a tape that stopped too early.');
    } else if (shieldSaw) {
        // The run stood in the band and did NOT finish him: the tag stays on.
        const wronglyCleared = [...clearedInGame].filter((k) => k === '19:0');
        check(`${name}: the ShieldBoss the run did NOT kill kept its flag`,
            wronglyCleared.length === 0,
            wronglyCleared.length === 0
                ? '{19,0} still set, with the fight driven and unfinished'
                : `${wronglyCleared.join(', ')} CLEARED by a run that never killed him`);
    }

    // ── ⛓⛓⛓ R6 SLICE 6c: THE WATCHER'S ROW — NOT A KILL ──────────────
    //
    // `Watcher.doneTalking()` is `if (Game.checkPersistence(tag))
    // Game.setPersistence(tag, false)`, so `{114,0}` lands in
    // `persistence_cleared` with the same polarity as every other row on
    // this ledger and a completely different cause: a dialogue read to its
    // last page.
    //
    // ⛔⛔ TWO-SIDED, and this pair needs it more than the fights do.
    // `r6-watcher-control` is ONE X release short of twenty pages and its
    // whole claim is that `{114,0}` stayed SET — a claim about the game's
    // array, not the model's. And the negative arm is checked from the
    // presence of a WATCHER IN THE ROOM (`watcherSeedLive`, or a live
    // dialogue) rather than from "the model wrote nothing", because "the
    // model wrote nothing" is exactly what a broken model says.
    const talks = expected.watcherTalks ?? [];
    const sawWatcher = talks.length > 0 || (expected.watcherSeedLive ?? []).length > 0;
    if (talks.length > 0) {
        const missing = talks
            .filter((k) => !clearedInGame.has(`${k.flag.level}:${k.flag.tag}`))
            .map((k) => `${k.id} (${k.flag.level}:${k.flag.tag})`);
        check(`${name}: every Watcher the run talked out wrote its persistence flag`,
            missing.length === 0,
            missing.length === 0
                ? talks.map((k) => `${k.id} -> ${k.flag.level}:${k.flag.tag} off at tick `
                    + `${k.t} (cause ${k.cause}, page ${k.page} of ${k.pages})`).join(', ')
                : `${missing.join(', ')} still SET — the pages are exhausted in the `
                + 'model and nothing wrote in the game. `doneTalking()` runs from the '
                + '`talking` '
                + 'SETTER, so a page count one short leaves the flag alone.');
    } else if (sawWatcher) {
        const wronglyCleared = [...clearedInGame].filter((k) => k === '114:0');
        check(`${name}: the Watcher the run did NOT talk out kept its flag`,
            wronglyCleared.length === 0,
            wronglyCleared.length === 0
                ? '{114,0} still set, with the dialogue driven and unfinished'
                : `${wronglyCleared.join(', ')} CLEARED by a run that never exhausted `
                + 'the pages — either the model is a page out, or the run left the 24 px '
                + 'circle, which runs `doneTalking()` through the `talking` setter and '
                + 'earns the flag for nothing (trap 102)');
    }

    // ── ⛓⛓ fidelity YETI D2: THE YETI'S TWO — A DIALOGUE THAT OPENS A DOOR ──
    //
    // `Yeti.doneTalking()` writes `setPersistence(tag, false)` AND `setPersistence(1, false)` (`NPCs/Yeti.as:43-49`),
    // so `{58,0}` and `{58,1}` land in `persistence_cleared` together, on either cause (the pages exhausted, or the
    // circle left). ⛔ TWO-SIDED, and the negative arm is read off the YETI IN THE ROOM (a talk circle the model
    // stood in, or a dialogue it opened) rather than off "the model wrote nothing".
    const yetiWrites = (expected.yetiFlags ?? []).filter((f) => !f.bootCleared);
    const yetiEvents = expected.yetiEvents ?? [];
    if (yetiWrites.length > 0) {
        const missing = yetiWrites
            .filter((f) => !clearedInGame.has(`${f.level}:${f.tag}`))
            .map((f) => `${f.id} (${f.level}:${f.tag})`);
        const close = yetiEvents.find((e) => e.what === 'yeti-close' && e.wrote);
        check(`${name}: every flag the Yeti's doneTalking() wrote is off in the game`,
            missing.length === 0,
            missing.length === 0
                ? `${yetiWrites.map((f) => `${f.level}:${f.tag}`).join(' + ')} off (the model's close at tick `
                    + `${close?.t}, cause ${close?.cause})`
                : `${missing.join(', ')} still SET — the model ran the Yeti's doneTalking() and the game did not`);
    } else if (yetiEvents.length > 0) {
        const wronglyCleared = [...clearedInGame].filter((k) => k === '58:0' || k === '58:1');
        check(`${name}: the Yeti the run did NOT talk out kept both flags`,
            wronglyCleared.length === 0,
            wronglyCleared.length === 0
                ? '{58,0} and {58,1} still set, with the dialogue opened and unfinished'
                : `${wronglyCleared.join(', ')} CLEARED by a run whose model never closed the Yeti's dialogue`);
    }

    // ── ⛓⛓⛓ R6 SLICE 6c: THE FINAL DOOR'S ROW ────────────────────────
    //
    // `FinalDoor.removed()` is `Game.setPersistence(tag, false)` and
    // `animEnd` is its only caller, so `{113,0}` lands in
    // `persistence_cleared` on the same tick the 32x32 body stops
    // colliding — the OPPOSITE fencepost from the ShieldBoss's, whose flag
    // precedes its corpse by 34 ticks.
    //
    // ⛔⛔ TWO-SIDED, and the negative arm is checked from the CEREMONY
    // rather than from the absence of a write. `r6-final-door-control`
    // approaches the door and fires the SealController exactly as the drive
    // does — the overlay is unconditional — and its whole claim is that
    // `{113,0}` stayed SET because `!checkPersistence(0, 114)` was false.
    // "The model wrote nothing" is what a broken model also says; "the model
    // ran the ceremony and wrote nothing" is a claim.
    const doorFlags = expected.finalDoorFlags ?? [];
    const sawDoor = (expected.doorCeremonies ?? []).length > 0;
    if (doorFlags.length > 0) {
        const missing = doorFlags
            .filter((f) => !clearedInGame.has(`${f.level}:${f.tag}`))
            .map((f) => `${f.id} (${f.level}:${f.tag})`);
        check(`${name}: every FinalDoor the run opened wrote its persistence flag`,
            missing.length === 0,
            missing.length === 0
                ? doorFlags.map((f) => `${f.id} -> ${f.level}:${f.tag} off`).join(', ')
                + ` (open ${(expected.doorEvents ?? []).find((e) => e.what === 'open')?.t}, `
                + `removed ${(expected.doorEvents ?? []).find((e) => e.what === 'removed')?.t})`
                : `${missing.join(', ')} still SET — the model opened a door the game did `
                + 'not. `animEnd` fires on graphic update 57 and the play frame is update '
                + '1, so a model one tick out here is a model one tick out everywhere.');
    } else if (sawDoor) {
        const wronglyCleared = [...clearedInGame].filter((k) => k === '113:0');
        check(`${name}: the FinalDoor the run did NOT open kept its flag`,
            wronglyCleared.length === 0,
            wronglyCleared.length === 0
                ? '{113,0} still set, with the approach driven and the seal ceremony run'
                : `${wronglyCleared.join(', ')} CLEARED by a run whose second condition `
                + '(`!checkPersistence(0, 114)`, the Watcher) was never met');
    }

    // ── ⛓⛓⛓ R6 SLICE 6h: THE OWL'S TWO — THE RUNG'S LAST LEDGER ROWS ──
    //
    // `FinalBoss.endAnim`'s "dead" arm writes BOTH `{112,0}` and `{112,1}`
    // (`setPersistence(tag, false)` twice), 109 ticks after the kill — so the
    // pair lands in `persistence_cleared` together or not at all, and a model
    // one tick out on either fencepost of the die/dead chain writes neither.
    //
    // ⛔⛔ TWO-SIDED, and the negative arm needs the FIGHT and not just the
    // room. The Owl is `onlyHitBy = "Lava"`: nothing the player does can
    // damage him, so "no flag was written" is what a run that never entered
    // L112 also reports. `r6-owl-control` is the same tape with the THIRD
    // press deleted — it lands two of the three lava self-hits, the Owl
    // survives on `hits` 2 of 3, and its whole claim is that both flags
    // stayed SET. That is a statement about the game's own array.
    const owlFlags = expected.finalBossFlags ?? [];
    const owlLava = (expected.finalBossLava ?? []).filter((l) => l.landed);
    if (owlFlags.length > 0) {
        const missing = owlFlags
            .filter((f) => !clearedInGame.has(`${f.level}:${f.tag}`))
            .map((f) => `${f.id} (${f.level}:${f.tag})`);
        const tags = (expected.finalBossKills ?? []).find((k) => k.what === 'tagsWritten');
        const kill = (expected.finalBossKills ?? []).find((k) => k.what === 'startDeath');
        check(`${name}: every FinalBoss the run killed wrote BOTH persistence flags`,
            missing.length === 0 && owlFlags.length === 2,
            missing.length === 0
                ? `${owlFlags.map((f) => `${f.level}:${f.tag}`).join(' + ')} off, `
                + `${owlLava.length} lava self-hit(s), kill at tick ${kill?.t} -> tags at `
                + `${tags?.t} (${tags?.t - kill?.t} ticks — the die/dead chain)`
                : `${missing.join(', ')} still SET — the model ran endAnim's "dead" arm `
                + 'and the game did not. The chain is `play("die")` inside `update()` '
                + '(48 ticks) then `play("dead")` inside the die CALLBACK (61 more), and '
                + 'either fencepost being one out writes neither flag.');
    } else if (owlLava.length > 0) {
        const wronglyCleared = [...clearedInGame]
            .filter((k) => k === '112:0' || k === '112:1');
        check(`${name}: the FinalBoss the run did NOT kill kept both flags`,
            wronglyCleared.length === 0,
            wronglyCleared.length === 0
                ? `{112,0} and {112,1} still set, with ${owlLava.length} of 3 lava `
                + 'self-hits driven and the Owl alive'
                : `${wronglyCleared.join(', ')} CLEARED by a run that landed only `
                + `${owlLava.length} of the three lava self-hits — either the model is a `
                + 'shove short, or something other than `endAnim` writes this pair');
    }

    // ── ⛓⛓⛓ R6 SLICE 6d: THE ENDING REBOOT — A ROW WITH NO FLAG IN IT ──
    //
    // Every other line of this ledger is a persistence write. W-blood has
    // none: `Seed` overrides `removeSelf` with two lines that never reach
    // `removed()`, so the pickup grants nothing and clears nothing. What it
    // does instead is move the player to another ROOM, and the game's own
    // level field is where that shows up.
    //
    // ⛔⛔ TWO-SIDED, and the negative arm is checked from the HIT that did
    // not spawn a seed rather than from the absence of a reboot.
    // `r6-watcher-blood-control` lands three of the four hits — the sword
    // reaches him, the counter moves, `hitsTimer` refuses four tests per
    // press exactly as on the drive — and its whole claim is that
    // `hits > dieFrames.length` was never met. "The model rebooted nothing"
    // is what a broken model says too; "the model swung three times and
    // rebooted nothing" is a claim.
    // ⛔ CROSS-LEVEL ONLY. `deriveTransitions` reads the observation
    // stream's LEVEL field, so a `Seed` arm that reboots into the same room
    // is invisible to it by construction — W-seed's two reboots produce
    // zero transitions and that is correct, not a divergence. Their witness
    // is the DEAD-FRAME BAND (one load fade each, via `sameLevel`) and the
    // `cutscene` array, both checked above.
    const reboots = (expected.endingReboots ?? []).filter((r) => !r.sameLevel);
    const swung = (expected.watcherHits ?? []).filter((h) => h.landed);
    if (reboots.length > 0) {
        const want = reboots.map((r) => `${r.fromLevel}->${r.toLevel}`).join(', ');
        const got = stream.transitions.map((t) => `${t.from_level}->${t.to_level}`).join(', ');
        check(`${name}: the game took the ending reboot the model ordered`,
            want === got,
            want === got
                ? `${got} at tick(s) ${stream.transitions.map((t) => t.t).join(', ')} — `
                + `derived from the GAME's own level field, against the model's `
                + `${reboots.map((r) => `${r.arm}@${r.t}`).join(', ')}`
                : `the model ordered ${want} and the game's stream shows ${got}. A `
                + '`Seed` terminal arm is a `FP.world = new Game(...)` written inside a '
                + 'pickup: if the game did not take it, the cover fade never reached '
                + '`coverAlpha >= 1` and the ceremony is a different length.');
    } else if (swung.length > 0) {
        // ⛓⛓⛓ SEEDLING FIDELITY WATCHER: a level change the MODEL also made is a
        // door, not the seed's reboot. `watcher-l114-talk` lands one sword hit on
        // the watcher it has just talked to (its tag is cleared, so `hit()` counts)
        // and then leaves by `teleporter@64,144`, which the model's own stream
        // carries; only a change the model did not make is a seed the model missed.
        const modelMade = (t) => (expected.transitions ?? []).some((m) => m.t === t.t
            && m.from_level === t.from_level && m.to_level === t.to_level);
        const unexplained = stream.transitions.filter((t) => !modelMade(t));
        check(`${name}: the Watcher the run did NOT finish rebooted nothing`,
            unexplained.length === 0,
            stream.transitions.length === 0
                ? `${swung.length} hit(s) landed and the run never left level `
                + `${swung[0].level} — one short of \`hits > dieFrames.length\``
                : unexplained.length === 0
                    ? `${swung.length} hit(s) landed; the game's level change(s) `
                    + `(${stream.transitions.map((t) => `${t.from_level}->${t.to_level}@${t.t}`)
                        .join(', ')}) are the model's own doors, not a seed's reboot`
                    : `${swung.length} hit(s) landed and the game changed level `
                    + `(${unexplained.map((t) => `${t.from_level}->${t.to_level}`)
                        .join(', ')}) — the seed spawned in the game and not in the model, `
                    + 'so the hit counter is a hit out.');
    }

    return expected;
}

/**
 * R2's terminal assertions and segment chains, from the GAME's own reports.
 * (R1's went with its tapes — ⚖ ruling 26.)
 *
 * The logic itself lives in `frontend/modules/seedlingDemo/r<N>Acceptance.js`,
 * deliberately: a claim that only ever runs against a passing eleven-minute
 * replay is a claim nobody has ever seen FAIL, and a check that has never
 * failed is indistinguishable from one that cannot. As a pure function over
 * the drained status and stream, every one of its assertions is mutated and
 * asserted-red in vitest, in milliseconds. This is just the printer.
 */
function checkAcceptance(replayed) {
    if (replayed.size === 0) return;
    const findings = [
        // ⛓ R1's arm is GONE — ⚖ ruling 26 (user, 2026-08-22) retired the
        // seven `r1-walk-*` tapes, and `r1Acceptance.js` / `r1Walk.js`'s
        // tape-spec half went with them. R2 re-walks the same route with
        // solids restored, R3 without the grants, R4 with the hazards back,
        // so the family below still witnesses everything R1's arm asserted.
        ...r2AcceptanceFindings(R2_ROUTE, r2TapeSpecs(R2_ROUTE), replayed),
        ...r3AcceptanceFindings(R3_ROUTE, r3TapeSpecs(R3_ROUTE), replayed),
        ...r4AcceptanceFindings(R4_ROUTE, r4TapeSpecs(R4_ROUTE), replayed),
        // R5 slice 3: the first live kill, asserted as a PAIR. It needs no
        // route or specs — the claim is entirely "what did these two arms,
        // one field apart, do to the game's own ledger".
        ...r5AcceptanceFindings(replayed),
        // ⛓ R7 slice 2: ENDS-MEET v2. `chainFindings` needs the TAPES as
        // well as the replays — the boot side of every seam is the
        // successor tape's own eight blocks — so they are loaded here from
        // the same `loadTape` the sweep used, never re-derived.
        ...playthroughAcceptanceFindings(
            new Map([...replayed.keys()].map((n) => [n, loadTape(n)])), replayed),
    ];
    for (const f of findings) {
        if (f.skipped) {
            console.log(`SKIP: ${f.name} — ${f.detail}`);
            continue;
        }
        check(f.name, f.ok, f.detail);
    }
}

/** Replay one tape on its own fresh page and return the drained stream. */
async function replay(name, tapeObj) {
    if (WIN) {
        const { stream, status, seam } = replayOnWindows(name, tapeObj);
        return { stream: withDerivedTransitions(name, stream), status, seam };
    }
    const page = await freshPage();
    try {
        const loaded = await botOn(page, 'botLoadTape',
            JSON.stringify(gameVisibleTape(tapeObj)));
        if (loaded !== 'ok') throw new Error(`botLoadTape(${name}): ${loaded}`);
        const started = await botOn(page, 'botStart');
        if (started !== 'ok') throw new Error(`botStart(${name}): ${started}`);

        const status = await waitFor(page, `tape ${name} to finish`, async () => {
            const st = await botJsonOn(page, 'botStatus');
            return st.finished ? st : null;
        }, tapeDeadlineMs(name, tapeObj));

        const drained = await botJsonOn(page, 'botDrain');
        // ⛓ R7 slice 1: the seam latch, read ONCE after the tape finished —
        // its own callback for `botMobiles`' reason (a few KB on a poll that
        // shares the update/render thread the dead-frame band rides on). A
        // build without it returns null, which `checkSeamLatch` reports as a
        // FAILURE rather than skipping: an absent readout that makes every
        // assertion below it vacuous is the one shape a gate must not have.
        const rawSeam = await botOn(page, 'botSeam');
        const seam = rawSeam === null ? null : JSON.parse(rawSeam);
        return { stream: withDerivedTransitions(name, drained), status, seam };
    } finally {
        await page.close();
    }
}

try {
    // Boot once up front purely as a positive control: if the bot never
    // registers or never sees a player, everything below would "pass"
    // vacuously by never running. Under --win the per-tape driver does this
    // itself (it fails loudly if the callbacks never appear) and each replay
    // prints its WebGPU adapter, so a silent software fallback is visible.
    if (!WIN) {
        const probe = await freshPage();
        check('bot control surface registered', true,
            'botLoadTape/botStart/botStatus/botDrain/botReset');
        const boot = await botJsonOn(probe, 'botStatus');
        check('bot reports a live player before any tape', Number.isFinite(boot.x),
            `x=${boot.x} y=${boot.y} level=${boot.level}`);
        await probe.close();
    } else {
        console.log('MODE: real-GPU Windows Chrome (--win)');
    }
    /**
     * ⛓⛓ **THE RUN ANNOUNCES WHICH BUILD IT DROVE, AND THAT IS A GAP THIS
     * SLICE FOUND BY NEEDING THE ANSWER** (EDITOR INTEGRATION P2). ⛔ THIRD
     * OCCURRENCE of the same family — traps 820 and 827 were *a guard cannot
     * see which BUILD it drives; make the artifact ANNOUNCE it*, and this is
     * the one where the READER is the victim rather than a guard.
     *
     * `check-seedling-wasm-pins` reads a DEFAULT out of the SOURCE, which is a
     * claim about the file, not about the run — so when
     * slice P2 moved this default from p4c to p4d there was nothing in a
     * green log that said which build the green was about. It printed the
     * mode and the adapter and not the subject.
     *
     * ⛔ Off `PAGE_NAME` and `PAGE_URL`, the values actually used, never a
     * literal — a banner spelling its own constant would agree with itself
     * whatever `SEEDLING_PAGE` said. `payloadBase()` is printed beside it
     * because a build's payload filename is NOT always its directory name.
     */
    console.log(`BUILD: ${PAGE_NAME}${process.env.SEEDLING_PAGE
        ? ' (SEEDLING_PAGE override)' : ' (the DEFAULT)'} — payload `
        + `${payloadBase()}.wasm — ${PAGE_URL}`);

    const allNames = fixtureNames();
    check('fixture roster is non-empty', allNames.length > 0, `${allNames.length} tapes`);

    // ⚠ A stale drown declaration is SILENT — it is consulted only when its
    // fixture is replayed, so a renamed or deleted arm leaves a weakening
    // in the table that nobody ever reaches. Asserted against the WHOLE
    // roster, not the `--only` selection: a narrowed sweep must not narrow
    // this.
    for (const f of drownDeclarationRosterFindings(allNames)) check(f.name, f.ok, f.detail);

    if (ONLY.size > 0) {
        // A misspelled --only would otherwise "pass" by sweeping nothing.
        const unknown = [...ONLY].filter((n) => !allNames.includes(n));
        check('every --only name is a real fixture', unknown.length === 0,
            unknown.length ? `unknown: ${unknown.join(', ')}` : `${ONLY.size} selected`);
    }
    // ⛔ THE TIER LIST IS ASSERTED AGAINST THE WHOLE ROSTER, ALWAYS — even
    // under `--only`, and even at `--tier=full` which never skips anything.
    // A demotion list whose names no longer exist demotes nothing and reads
    // exactly like one that works, so the check must not be reachable only
    // from the tier that uses it. See `fixtures/tiers.js`.
    try {
        const { categories } = assertTiersComplete(allNames);
        check('the tier assignment still names real fixtures',
            true, `${LEGACY_TAPES.length} legacy, ${allNames.length - LEGACY_TAPES.length} gate`
            + `; the three DERIVED categories PARTITION the roster — `
            + `${ROSTER_CATEGORIES.map((c) => `${categories[c].length} ${c}`).join(', ')}`);
    } catch (e) {
        check('the tier assignment still names real fixtures', false, e.message);
    }
    // ⛔ THE SAME RULE FOR THE CHAINS, and for the same reason: a chain
    // naming a tape that no longer exists asserts nothing and prints the
    // same green as one that works. Asserted against the WHOLE roster, not
    // the `--only` selection — a narrowed sweep must not narrow this.
    try {
        const r = assertChainsWellFormed(allNames);
        // ⛓ R8 slice 0: the KIND tally rides along, including a kind with
        // ZERO chains. A kind nobody uses must be distinguishable from a kind
        // nobody implemented — trap 119, reported where the gate can see it
        // rather than only in the offline suite.
        const kinds = Object.entries(r.byKind).map(([k, n]) => `${n} ${k}`).join(', ');
        check('the playthrough chains still name real fixtures', true,
            `${r.chains} chain(s) (${kinds}), ${r.segments} segment(s), `
            + `${r.seams} seam(s)`);
    } catch (e) {
        check('the playthrough chains still name real fixtures', false, e.message);
    }

    let names = ONLY.size > 0 ? allNames.filter((n) => ONLY.has(n)) : allNames;
    if (TIER === 'fast' && ONLY.size === 0) {
        names = tierRoster(allNames);
        const deferred = allNames.filter((n) => !names.includes(n));
        // ⚠ NAMED, NOT SILENT. A tier that quietly dropped tapes would read
        // as "everything passed" — the same shape as a truncated roster
        // reporting green. Say what was not run and how to run it.
        console.log(`TIER fast: ${names.length} tape(s); DEFERRED to --tier=full `
            + `(> ${FAST_TIER_MAX_TICKS} ticks): ${deferred.join(', ')}`);
    } else if (CATEGORY_TIER && ONLY.size === 0) {
        /**
         * ⛓ R9 slice CAT — a CATEGORY sweep. It names what it did NOT run,
         * exactly as `gate` does: a tier that quietly dropped tapes reads as
         * "everything passed", which is the same shape as a truncated roster
         * reporting green.
         */
        names = tierRoster(allNames);
        const cats = assertTiersComplete(allNames).categories;
        const notRun = ROSTER_CATEGORIES.filter((c) => !TIER_LIST.includes(c));
        console.log(`TIER ${TIER_LIST.join(' + ')}: ${names.length} tape(s) of `
            + `${allNames.length}; NOT RUN HERE — `
            + `${notRun.map((c) => `${c} (${cats[c].length})`).join(', ') || 'nothing'}`
            + `. Run them with --tier=${notRun.join(',') || 'full'} or --tier=full.`);
    } else if ((TIER === 'gate' || TIER === 'legacy') && ONLY.size === 0) {
        names = tierRoster(allNames);
        const skipped = allNames.filter((n) => !names.includes(n));
        console.log(`TIER ${TIER}: ${names.length} tape(s); NOT RUN HERE `
            + `(run them with --tier=${TIER === 'gate' ? 'legacy' : 'gate'} or `
            + `--tier=full): ${skipped.join(', ')}`);
        if (TIER === 'legacy') {
            // ⛓ R9 slice CAT — the alias survives one slice and announces it.
            console.log('  ⚠ `--tier=legacy` is DEPRECATED: it is `LEGACY_TAPES` ∩ `map-walk`, '
                + 'and `assertTiersComplete` proves that is `LEGACY_TAPES` itself. Ask for '
                + '`--tier=map-walk` to drive the whole hand-walk category.');
        }
        if (TIER === 'gate') {
            // ⚠ The coverage the demotion bounded, restated on every run that
            // benefits from it. A bounded sweep must name what it bounded,
            // and the place to name it is the run that is doing the bounding.
            console.log(`  ⚠ COVERAGE NOT IN THIS TIER: level(s) `
                + `${LEGACY_ONLY_LEVELS.join(', ')} are reached by no gate tape.`);
        }
    } else if (ONLY.size === 0) {
        console.log(`TIER full: ${names.length} tape(s), every one of them`);
    }
    if (SHARD) {
        // ⛓ H3 — the shard's slice of the tier, in roster order. The plan
        // above the lock partitioned `tierRoster(fixtureNames())`, the same
        // roster as `names` here; a tape it placed that this run does not
        // hold would be a tape no shard replays, so it is a harness error.
        const missing = [...SHARD.tapes].filter((n) => !names.includes(n));
        if (missing.length) throw new Error(`shard ${SHARD.index}/${SHARD.count} names tapes outside the tier: ${missing.join(', ')}`);
        names = names.filter((n) => SHARD.tapes.has(n));
        console.log(`SHARD ${SHARD.index}/${SHARD.count}: replaying ${names.length} tape(s) of the tier; `
            + 'DEFERRED to the merge (--resume over every shard\'s checkpoint): the cross-tape '
            + 'acceptance findings (R2, R3, R4, R5, playthrough chains) and the live bot-driver '
            + 'task — they need every tape\'s replay in one process, and run once.');
    }
    /** Every tape this run replayed, for the cross-tape R1 checks. */
    const replayed = new Map();

    // ── ⛓⛓ THE RESUME, and what it refuses to reuse ───────────────────
    //
    // ⛔ RECORDING NEVER RESUMES. `--record` exists to write the game's
    // stream, and skipping a tape because a previous run passed would
    // leave the expectation unwritten while the sweep reported success.
    const prior = (RESUME && !RECORD) ? loadCheckpoint() : new Map();
    const reused = [];
    if (RESUME) {
        if (RECORD) {
            console.log('RESUME: IGNORED under --record — a recording run must write '
                + 'every expectation it selects, so nothing is skipped.');
        } else {
            console.log(`RESUME: checkpoint at ${CHECKPOINT}, fingerprint ${FINGERPRINT} `
                + `(model + atlas + wasm bytes + channel ${CHANNEL}), ${prior.size} prior result(s)`);
        }
    }
    for (const name of names) {
        const p = prior.get(`${name}@${tapeFingerprint(name)}`);
        // ⚠ A STORED **FAIL** IS NOT REUSED. A failure is the thing the run
        // exists to surface; re-deriving it costs one tape and removes any
        // way for a stale red to outlive its cause.
        if (!p || !p.ok) continue;
        const payload = readPayload(name);
        if (!payload) continue;   // the verdict is cached and its evidence is not
        replayed.set(name, payload);
        for (const c of p.checks ?? []) {
            console.log(`PASS: ${c.name}${c.detail ? ` — ${c.detail}` : ''} [checkpoint]`);
        }
        reused.push(name);
    }
    if (reused.length > 0) {
        // ⚠ NAMED, NOT SILENT — the same rule `--tier=fast` follows. A run
        // that reused half its roster and printed nothing about it is a run
        // whose green means something different from what it looks like.
        console.log(`RESUME: reusing ${reused.length} tape(s) whose fingerprint still `
            + `matches: ${reused.join(', ')}`);
    }
    const todo = names.filter((n) => !reused.includes(n));
    if (RESUME) {
        console.log(`RESUME: ${todo.length} tape(s) to replay`);
    }

    for (const name of todo) {
        const tape = loadTape(name);
        let result;
        const t0 = Date.now();
        beginTape();
        try {
            result = await replay(name, tape);
        } catch (e) {
            check(`${name}: replays`, false, e.message);
            recordCheckpoint({
                tape: name, fp: tapeFingerprint(name), ok: false, checks: endTape(),
            });
            continue;
        }
        const { stream, status, seam } = result;
        replayed.set(name, { stream, status, seam });

        // ── ⛓⛓⛓ R7 SLICE 1: THE SEAM LATCH, ON EVERY TAPE ─────────────
        //
        // The batch's headline instrument, and the roster is its first
        // customer. No fixture here ends at a calm ARRIVAL — that convention
        // arrives with the segments — so the invariants are REPORTED and not
        // required (`requireCalm: false`). What IS required on all 118 is the
        // part that would otherwise ship dark, which is exactly the debt-6
        // shape this batch is paying off elsewhere: the latch FIRES, it is
        // WHOLE (not a failure disarm's partial), and it carries EVERY
        // signature row.
        //
        // ⛔ A missing envelope is a FAILURE, never a skip. A build without
        // `botSeam` would make every seam assertion in slice 2 vacuous, and
        // "the readout must be present" is the R0 acceptance-signal law.
        // ⛓⛓ R7 SLICE 2: `requireCalm` IS NOW A BRANCH, and this is the
        // line the segment convention lives on. A committed R1..R6 fixture
        // ends wherever its window ended, so its invariants are REPORTED;
        // a SEGMENT claims a level arrival by construction (§3.1), so the
        // spent fade, the zero shake, the absent freeze/dialogue/menu and
        // the zero-velocity fresh Player are REQUIRED of it. The six
        // predicates are `r7Acceptance`'s, already mutation-tested — this
        // consumes them, it does not restate them.
        const claimsArrival = isPlaythroughSegment(name) && !isTerminalSegment(name);
        const latchRows = seamLatchFindings(seam ?? null, { requireCalm: claimsArrival });
        const unclaimed = latchRows.filter((r) => !r.ok);
        check(`${name}: the seam latch fired and carries the whole signature`
            + `${claimsArrival ? ', AT A CALM ARRIVAL' : ''}`,
            unclaimed.length === 0,
            unclaimed.length === 0
                ? `${Object.keys(seam.seam).length} field(s) latched at tick `
                    + `${seam.seam['latch.tick']} (${latchRows.length - 1} signature rows)`
                : `${unclaimed.length} row(s) not claimed: `
                    + `${unclaimed.slice(0, 6).map((r) => `${r.name} [${r.detail}]`).join('; ')}`
                    + `${unclaimed.length > 6 ? ` …and ${unclaimed.length - 6} more` : ''}`);
        // ⛓ AND THE MARKER AGREES WITH THE BLOCK. `botStatus.seam` is a
        // three-field marker served by a DIFFERENT callback from the block
        // itself; two readouts of one latch that could disagree are two
        // readouts nobody can trust. Cheap, and it is the only thing that
        // says the split was done right.
        if (status.seam) {
            check(`${name}: botStatus's seam marker agrees with botSeam's block`,
                status.seam.latched === Boolean(seam?.latched)
                && status.seam.partial === Boolean(seam?.partial),
                `marker {latched: ${status.seam.latched}, partial: ${status.seam.partial}} `
                + `vs block {latched: ${seam?.latched}, partial: ${seam?.partial}}`);
        }
        const secs = ((Date.now() - t0) / 1000).toFixed(0);

        // ⚠ THE READOUT CHECKS ARE THEMSELVES PER-TAPE FALLIBLE, and slice 11
        // paid for learning it. `checkReadout` already turns a `runTape`
        // throw into a named failure — but a defect in the CHECKING code
        // (slice 10's dead-frame budget read `expected` in its temporal dead
        // zone) throws past all of that, out to the harness-level catch, and
        // kills the sweep on tape one. Seventy-eight tapes went unreported
        // behind a single line, which is precisely the failure the
        // missing-expectation rule was written to prevent — stated for
        // `runTape` and not for the code around it. So the boundary is here,
        // where the per-tape loop is, and it names the tape.
        let expectedRun;
        try {
            expectedRun = checkReadout(name, tape, status, stream, seam);
        } catch (e) {
            check(`${name}: the readout checks run`, false,
                `${e.message} — this is a defect in the VERIFIER, not in the game or the `
                + 'tape. Named against this tape so the rest of the roster still reports.');
            expectedRun = null;
        }

        /**
         * ⛓⛓⛓ R8 SLICE 8 — **THE ACCUMULATOR'S DIRECT ORACLE, AND IT WAS ON
         * THE WIRE THE WHOLE TIME.**
         *
         * `botStatus.game_time` has been a READOUT since R5 slice 3 and
         * NOTHING has ever consumed it — a ledger with no caller reads exactly
         * like a ledger that is empty (trap 119). `gameClock` gives it a
         * consumer: the model counts `Game.time` from the boot value plus
         * every `Game.update()`, and this is the GAME's own number for the
         * same instant.
         *
         * ⛔ THE INSTANT IS THE TERMINAL LATCH's, NOT `botStatus`'s.
         * `botStatus` is served on demand from JS, and `Game.time` keeps
         * advancing while the page runs — so the status field is a moving
         * target that can only be compared as a LOWER BOUND. The seam's
         * terminal block is latched at the disarm and is stable, so the
         * EQUALITY is asked of that and the status field is asked for the
         * inequality it can actually answer.
         *
         * ⚠ Only where the model HAS a clock — a tape without
         * `pins: ["dead_frames"]` gets `null` and says why.
         */
        if (expectedRun?.gameTime != null) {
            const latched = seam?.seam?.['save.time'];
            if (latched !== undefined) {
                check(`${name}: the game's own latched \`save.time\` is the model's clock`,
                    latched === expectedRun.gameTime,
                    `game ${latched}, model ${expectedRun.gameTime}`
                    + `${latched === expectedRun.gameTime ? '' : ` (Δ ${latched - expectedRun.gameTime}`
                        + ` over ${expectedRun.deadFramesOwed} dead frame(s) the model counted)`}`);
            }
            if (status.game_time !== undefined && status.game_time !== null) {
                check(`${name}: the live \`game_time\` readout is at or past the model's clock`,
                    status.game_time >= expectedRun.gameTime,
                    `game ${status.game_time} >= model ${expectedRun.gameTime} `
                    + '(the status is served after the disarm and keeps advancing)');
            }
        }

        // ⚠ `receiveInput == false` stopped being unconditionally a defect at
        // R1. A pit transport refuses input BY DESIGN — `checkFallingInPit`
        // sets it false for the twenty fall-out ticks and the arrival keeps it
        // refused for the whole fall-from-ceiling descent. So the flag is read
        // TWO-SIDEDLY, against the model's own answer:
        //
        //   the model says a transport happened  -> refusal is REQUIRED, and
        //     its absence means the fall never fired and the fixture is vacuous
        //   the model says none happened         -> refusal is a defect, as before
        //
        // Deriving the expectation from the model rather than from a new tape
        // field is deliberate: a tape field would have to be validated by
        // `Bot.as` too, i.e. an AS3 change and a pipeline run, to state
        // something both sides can already work out.
        //
        // ⚠ R3 ADDS A SECOND WAY TO EARN IT, and it is a different mechanic
        // rather than another fall: `ShieldLock.update` sets
        // `receiveInput = false` for its whole ~101-tick fade. So the
        // expectation is "the model says SOMETHING refuses input here",
        // named by which, and the negative arm below is unchanged — a
        // refusal the model cannot account for is still a defect.
        const transports = expectedRun?.transports ?? [];
        const lockSnaps = expectedRun?.lockSnaps ?? [];
        // ⛓⛓⛓ R6 SLICE 6d ADDS A THIRD WAY TO EARN IT, and it is the
        // longest-lived: `Game.as:956`'s `cutscene[1]` arm writes
        // `p.receiveInput = false` on EVERY frame from the bloody reboot to
        // the end of the tape. A pit transport is ~83 px of falling and a
        // ShieldLock is ~101 ticks; this one never ends.
        const endingReboots = expectedRun?.endingReboots ?? [];
        // ⛓ SWIM U5 ADDS A FOURTH, which used to be `MODEL_EXEMPT`'s declared
        // take-over: `BobBoss.death` writes `receiveInput = false` on every
        // frame of each 120-frame form transition, and the model now runs it.
        const bobKills = (expectedRun?.bobBoss ?? [])
            .filter((r) => r.what === 'boss-hit' && r.killed);
        // ⛓ R3-swim ADDS A FIFTH: a fall into a pit with no control block is
        // the same `checkFallingInPit` (`receiveInput = false`) ending in
        // `die()` instead of a transport.
        const pitDeaths = (expectedRun?.playerDeaths ?? []).filter((d) => d.source === 'pit');
        const causes = [
            ...(bobKills.length ? [`${bobKills.length} BobBoss form transition(s)`] : []),
            ...(transports.length ? [`${transports.length} pit transport(s)`] : []),
            ...(pitDeaths.length ? [`${pitDeaths.length} pit death(s)`] : []),
            ...lockSnaps.map((s) => `${s.id} for ${s.ticks} tick(s)`),
            // ⛓ TWO SHAPES, ONE LINE. `cutscene[1]` walks the player north
            // with `receiveInput = false`; `cutscene[2]` adds
            // `active = false` and holds them still. Both write the first
            // term of `Player.input()`'s guard, and the tree arm's reboot
            // (which CLEARS the flag) is the one that does not.
            ...endingReboots.filter((r) => r.arm !== 'tree').map((r) => `the `
                + `cutscene[${r.cutscene}] ${r.arm === 'bloody' ? 'scripted walk' : 'tree hold'} `
                + `from tick ${r.t} in L${r.toLevel}`),
        ];
        if (causes.length > 0) {
            check(`${name}: the game refused input where the model says it must`,
                status.saw_input_refused === true,
                status.saw_input_refused
                    ? `${causes.join(', ')} modelled`
                    : `the model expects ${causes.join(', ')} but the game never refused `
                    + 'input — the mechanic never fired, so this fixture proves nothing '
                    + 'about it');
        } else if (status.saw_input_refused && MODEL_EXEMPT[name]?.refusesInput) {
            // A DECLARED take-over. `BobBoss.death` sets `receiveInput =
            // false` for each 120-frame form transition, so the refusal is
            // the encounter working — and it is asserted as a POSITIVE:
            // a fixture that declared it and did NOT get it never fought.
            check(`${name}: the declared encounter take-over fired`, true,
                'receiveInput went false mid-tape, which is what '
                + `MODEL_EXEMPT["${name}"] says the script does`);
        } else if (status.saw_input_refused) {
            // Surfaced, not silently tolerated: receiveInput==false means the
            // game dropped input mid-tape and the stream is not comparable.
            check(`${name}: game accepted input throughout`, false,
                'receiveInput went false mid-tape (cutscene/pit/boss/shield lock?) and '
                + 'the model accounts for it with neither a pit transport nor a '
                + 'touch-lock window');
        } else if (MODEL_EXEMPT[name]?.refusesInput) {
            check(`${name}: the declared encounter take-over fired`, false,
                `MODEL_EXEMPT["${name}"] says this script sets receiveInput = false, and `
                + 'the game never refused input — so the encounter did not run');
        }

        // Quantitative pin: a bot that recorded nothing, or teleported,
        // would satisfy a purely positional comparison.
        const expectedTicks = tape.tick_count + 1;
        check(`${name}: observation count`, stream.ticks.length === expectedTicks,
            `${stream.ticks.length} (expected tick_count+1 = ${expectedTicks}), `
            + `${stream.transitions.length} transition(s) derived, `
            + `${status.dead_frames} fade frames skipped, ${secs}s`);

        if (RECORD) {
            writeFileSync(join(EXPECTATIONS_DIR, `${name}.json`),
                serializeObservationStream(stream));
            console.log(`RECORDED: ${name}.json (${stream.ticks.length} observations)`);
            // ── ⛔⛔ R5 SLICE 10: A RECORDING IS NOT EVIDENCE ABOUT THE
            //        MODEL, AND THIS IS WHERE THAT STOPPED BEING PROSE ─────
            //
            // §22.7: the shaft was recorded, `--record` came back green, and
            // it was READ as "the plan survived the game". It was not. What
            // `--record` did was write the game's stream and then `continue`
            // past every comparison — a run with nothing to disagree with.
            // The refutation surfaced later, in `tapeRunner.test.js`'s
            // fixture differential, which is MODEL against RECORDING.
            //
            // So the chain is STRUCTURAL now: recording runs that
            // differential immediately, against the stream just written, and
            // a `--record` sweep whose model is refuted comes back RED. The
            // ordering can no longer be forgotten, because it is not an
            // ordering any more.
            //
            // ⚠ IT IS A NAMED FAILURE FOR THIS TAPE, never a throw — the
            // recording is the GAME's and stays valid whatever the model
            // says. That is the same rule a missing expectation follows, and
            // it is what lets a rung record an oracle for a mechanic the JS
            // does not model yet.
            let modelStream = null;
            try {
                modelStream = runTapeToStream(tape, { levelSource: atlasLevelSource() });
            } catch (e) {
                check(`${name}: THE MODEL RUNS THE TAPE IT JUST RECORDED`, false,
                    `${e.message} — the recording is the game's and is valid; the model `
                    + 'cannot reproduce it, so this fixture is not yet a regression net');
            }
            if (modelStream) {
                const modelDiff = diffObservationStreams(stream, modelStream);
                check(`${name}: ⛓⛓ THE MODEL REPRODUCES THE RECORDING IT JUST MADE`,
                    modelDiff === null,
                    modelDiff === null
                        ? `${stream.ticks.length} observations, `
                            + `${stream.transitions.length} transition(s) — the recording is `
                            + 'an ORACLE and the model already agrees with it'
                        : `${modelDiff} ⛔ THE RECORDING IS VALID AND THE MODEL IS `
                            + 'REFUTED. Do not commit this fixture: a fixture whose model '
                            + 'is wrong is either a permanent red or a silenced one, and '
                            + 'neither is a finding (§22.7).');
            }
            // ⛔ NO CHECKPOINT UNDER --record. The verdict a recording run
            // reaches is about an oracle it wrote moments earlier, and the
            // fingerprint it would be filed under is already stale — the
            // expectation is part of that fingerprint and has just changed.
            endTape();
            continue;
        }

        // A fixture with no expectation yet must be a NAMED failure for that
        // one tape, not an exception that aborts the sweep and leaves every
        // tape after it unreported.
        let expected;
        let provisional;
        try {
            ({ stream: expected, provisional } = loadExpectation(name));
        } catch (e) {
            check(`${name}: has a committed expectation`, false,
                `${e.message} — record it with --record --only=${name}`);
            recordCheckpoint({
                tape: name, fp: tapeFingerprint(name), ok: false, checks: endTape(),
            });
            continue;
        }
        const diff = diffObservationStreams(expected, stream);
        check(`${name}: live game matches the committed `
            + `${provisional ? 'PROVISIONAL' : 'oracle'} stream`,
            diff === null, diff ?? '');

        // ── ⛓ THE TAPE IS DONE: bank it, evidence and all ──────────────
        const checks = endTape();
        const ok = checks.every((c) => c.ok);
        if (ok) writePayload(name, stream, status, seam);
        // ⛓ H1: the BUDGET rides beside the wall time, and the channel beside
        // both, so "what fraction of its deadline did the slowest tape use" is
        // read off the checkpoint rather than re-derived from a model that may
        // have moved since.
        recordCheckpoint({
            tape: name, fp: tapeFingerprint(name), ok, checks, secs: Number(secs),
            budgetSecs: Math.ceil(tapeDeadlineMs(name, tape) / 1000), channel: CHANNEL,
        });
    }

    if (!SHARD) {
        // ⛓ H3 — named, so a merge's log says it ran what its shards deferred.
        console.log(`ROSTER-WIDE: the cross-tape acceptance findings over ${replayed.size} `
            + `replayed tape(s)${RESUME ? ` (${reused.length} from the checkpoint)` : ''}`);
        checkAcceptance(replayed);
    }

    if (!RECORD && ONLY.size === 0 && !SHARD) {
        console.log('ROSTER-WIDE: the live bot-driver task');
        // ── The live bot-driver task (v2 slice 4) ────────────────────────
        // Targets in, tape synthesized by `botDriverV2` AT RUN TIME, and
        // every claim asserted from the GAME's own drained observations —
        // the game's word, not the driver's.
        //
        // v1's task was a straight line to one point with collision off,
        // which the driver could not get wrong. This one is the brief's
        // "thread-the-gap + cross-level" task: it plans A* around level 0's
        // lake and its statue, walks into a NAMED teleporter, and plans
        // again in level 94 — so a wrong hitbox, a wrong tile classification
        // or a wrong transition anywhere in the model makes the real game
        // end up somewhere else. It is deliberately NOT one of the committed
        // fixtures: those replay a tape recorded earlier, while this plans
        // a fresh one against the geometry as it stands right now.
        const task = [
            { level: 0, targets: [{ x: 264, y: 216 }], exit: { x: 0, y: 128 } },
            { level: 94, targets: [{ x: 216, y: 200 }] },
        ];
        const levelSource = atlasLevelSource();
        const { tape, arrivals, transitions } = synthesizeLegs(task, {
            levelSource, name: 'live-driver',
        });
        const { stream } = await replay('live-driver', tape);
        for (const a of arrivals) {
            const o = stream.ticks[a.tick];
            const ok = o
                && o.level === a.level
                && Math.abs(o.x - a.target.x) <= DEFAULT_TOLERANCE
                && Math.abs(o.y - a.target.y) <= DEFAULT_TOLERANCE;
            check(`live driver reaches leg ${a.leg} target ${a.index} `
                + `(${a.target.x},${a.target.y}) in level ${a.level}`,
                !!ok, o ? `game reported (${o.x}, ${o.y}) in level ${o.level} at tick `
                    + `${a.tick}` : 'no observation');
        }
        // The crossing is the other half of the claim, and it is checked
        // against the transitions DERIVED from the game's level field —
        // which is why a driver that merely believed it had teleported
        // cannot pass this.
        check('live driver crosses exactly where it planned to',
            JSON.stringify(stream.transitions) === JSON.stringify(transitions),
            `game: ${JSON.stringify(stream.transitions)}, `
            + `driver: ${JSON.stringify(transitions)}`);
    }
} catch (e) {
    console.log(`FAIL: harness error — ${e.message}`);
    failures++;
} finally {
    if (browser) await browser.close();
}

console.log(failures === 0
    ? `\nALL CHECKS PASSED${RECORD ? ' (recording mode)' : ''}`
    : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

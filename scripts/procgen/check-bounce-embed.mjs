/**
 * @ci-box V3b adopted this script's NAME, not its RUN: it drives a repo-root dev server at `localhost:8000` by default, and `--host=` points it elsewhere.
 *   ⇒ deleting this one line is how a later slice adopts it into CI.
 */
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from './boxLock.js';

// 8b in-app playthrough — seed 1 canonical placement.
// Spiral chain: region_1_0 (bounceStack) -E-> region_2_0 (easyTower)
//   -S-> region_2_1 (fillerClimb) -W-> region_1_1 (springGap)
//   -W-> region_0_1 (fork).
// Phase A: real physics — zone 0 auto-collects loc_arrow (no input).
// Phase B: remaining checks/moves driven via the __swfBridge contract
//   (the exact calls the game makes on pickup/portal landings).

// ⛓ R9 P3b, ⚖ 54 (7); ⚖ 62 at 12j — **THE BOX LOCK.** This instrument drives
// the machine (browser), so it takes the box before it starts and refuses BY
// NAME if another instrument holds it — replacing a hand-relayed "BOX BUSY".
// A run UNDER a holder (`gates.mjs`, `standing-values`,
// `rerecord-seedling-campaign`) recognises the holder's token and passes
// through. `--wait-for-box=<sec>` queues instead of refusing.

import { argvHelp } from './argvHelp.js';
import { arg } from './reference/lib.mjs';
import { checkLine, failOnCrash, totalLine } from './gateTotal.js';

argvHelp(import.meta.url);
failOnCrash();
takeBoxLockOrExit({ name: 'check-bounce-embed.mjs', kind: 'browser' });

const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
const browser = await chromium.launch();
const page = await browser.newPage();
const logs = [];
page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));

await page.goto(`${HOST}/frontend/?game=bounce_worldgen&seed=1`);
await page.waitForTimeout(8000);

function bounceFrame() {
    const f = page.frames().find((fr) => fr.url().includes('bounceDemo/game/index.html'));
    if (!f) throw new Error('bounce iframe not found');
    return f;
}

async function status() {
    return bounceFrame().evaluate(() => document.getElementById('status')?.textContent ?? '');
}

async function snapshot() {
    return page.evaluate(async () => {
        const { default: proxy } = await import('./modules/stateManager/stateManagerProxySingleton.js');
        await proxy.pingWorker('sync');
        const s = proxy.uiCache ?? {};
        return {
            inventory: s.inventory ?? null,
            checked: s.checkedLocations ?? null,
        };
    });
}

async function gameDebug() {
    return bounceFrame().evaluate(() => window.__bounceDebug?.() ?? null);
}

async function waitFor(desc, fn, timeoutMs = 30000) {
    const start = Date.now();
    for (;;) {
        const v = await fn();
        if (v) return v;
        if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting for: ${desc}`);
        await page.waitForTimeout(500);
    }
}

// ── initial load: start region configured into the iframe ──
const st0 = await waitFor('initial bounce region load', async () =>
    (await status()).includes('region:') ? await status() : null);
console.log('START STATUS:', st0);

// ── Phase A: real-physics auto-collect of zone 0's pickup ──
await waitFor('loc_arrow auto-checked by physics', async () => {
    const s = await snapshot();
    return s.checked?.includes?.('region_1_0__loc_arrow') ? s : null;
}, 60000);
let s = await snapshot();
console.log('AFTER PHASE A: checked =', JSON.stringify(s.checked),
    'Right arrow =', JSON.stringify(s.inventory?.['Right arrow']));

// The granted item must flow BACK into the game (snapshotUpdated ->
// bridge pollItems -> setItems), not just into the host inventory —
// this is what unlocks abilities/suppressed geometry in-game.
const dbgA = await waitFor('Right arrow ability active IN-GAME', async () => {
    const d = await gameDebug();
    return d?.abilities?.right ? d : null;
});
console.log('IN-GAME after A: items =', JSON.stringify(dbgA.items),
    'abilities =', JSON.stringify(dbgA.abilities));

// ── Phase B: drive the rest via the bridge contract ──
async function sendExit(portalId, side, expectRegion) {
    await bounceFrame().evaluate(([p, sd]) => window.__swfBridge.sendExit(p, sd), [portalId, side]);
    const st = await waitFor(`region ${expectRegion} loaded`, async () => {
        const t = await status();
        return t.includes(expectRegion) ? t : null;
    });
    console.log(`MOVE ${side} ->`, st);
}

async function sendLocation(pickupId, expectLocation, expectItem) {
    await bounceFrame().evaluate((p) => window.__swfBridge.sendLocation(p), pickupId);
    const snap = await waitFor(`${expectLocation} checked`, async () => {
        const x = await snapshot();
        return x.checked?.includes?.(expectLocation) ? x : null;
    });
    // ...and the item must reach the game session, not just the host.
    const dbg = await waitFor(`${expectItem} received IN-GAME`, async () => {
        const d = await gameDebug();
        return d?.items?.includes?.(expectItem) ? d : null;
    });
    console.log(`CHECK ${pickupId} -> ${expectLocation}; ${expectItem} =`,
        JSON.stringify(snap.inventory?.[expectItem]),
        `(in-game: ${dbg.items.includes(expectItem)})`);
}

await sendExit('side_exit_E', 'E', 'region_2_0');
await sendLocation('loc_easy', 'region_2_0__loc_easy', 'Left arrow');
await sendLocation('loc_easy2', 'region_2_0__loc_easy2', 'Springs');

// ── revisit leg: a fresh session must be seeded with the host's
// already-checked pickups (no re-offer, no double locationCheck) ──
await sendExit('side_exit_W', 'W', 'region_1_0');
const dbgBack = await gameDebug();
if (!dbgBack?.collected?.includes('loc_arrow')) {
    throw new Error(`revisit region_1_0: collected not seeded: ${JSON.stringify(dbgBack)}`);
}
console.log('REVISIT region_1_0: collected seeded =', JSON.stringify(dbgBack.collected));
await sendExit('side_exit_E', 'E', 'region_2_0');
const dbgBack2 = await gameDebug();
if (!dbgBack2?.collected?.includes('loc_easy') || !dbgBack2?.collected?.includes('loc_easy2')) {
    throw new Error(`revisit region_2_0: collected not seeded: ${JSON.stringify(dbgBack2)}`);
}
console.log('REVISIT region_2_0: collected seeded =', JSON.stringify(dbgBack2.collected));

await sendExit('side_exit_S', 'S', 'region_2_1');
await sendExit('side_exit_W', 'W', 'region_1_1');
await sendLocation('loc_spring', 'region_1_1__loc_spring', 'Jetpacks');
await sendExit('side_exit_W', 'W', 'region_0_1');
await sendLocation('loc_right', 'region_0_1__loc_right', 'Blue platforms');
await sendLocation('loc_left', 'region_0_1__loc_left', 'Victory');

s = await snapshot();
console.log('FINAL inventory:', JSON.stringify(s.inventory));
console.log('FINAL checked:', JSON.stringify(s.checked));
const dbgFinal = await gameDebug();
console.log('FINAL in-game:', JSON.stringify(dbgFinal));

const errors = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]'))
    .filter((l) => !l.includes("Couldn't find skill") && !l.includes('isLoopModeActive'));
console.log('ERRORS (' + errors.length + '):');
for (const e of errors.slice(0, 15)) console.log(' ', e.slice(0, 300));

/**
 * ⛓⛓⛓ V3b — **THE VERDICT LINE, AND WHY IT IS ONE LINE.**
 *
 * ⛔ The verify-tier survey called this the one MISFILED row of 62: it drives
 * a full two-phase playthrough with two revisit assertions, it CAN fail
 * (`waitFor` throws on timeout, and the two revisit checks throw explicitly —
 * measured exit 1 under contention, 0 solo), and it printed NO summary at all.
 * A green run was therefore indistinguishable from a run that died halfway and
 * a reader who scrolled to the end saw the same thing either way. The survey's
 * own conclusion: *"The fix is one `console.log`, not a redesign."*
 *
 * ⛔⛔ AND IT CLAIMS ONLY WHAT THE RUN ASSERTED. The `ERRORS (n)` count above is
 * DIAGNOSTIC and always has been — this script exits 0 whatever `n` is. Making
 * that count fail the run would be a NEW claim, not a rename, so it is named as
 * a ⚖ candidate in `CC/docs/procgen-verify-tier.md` §V3b rather than smuggled
 * in here. What reaching this line does mean is exact: every `waitFor` resolved
 * and both revisit assertions held.
 */
console.log(`\n${checkLine(true, 'bounce embed: both phases walked, both revisits held')} `
    + `(${errors.length} console error(s) listed above, not asserted)`);

await browser.close();
console.log(totalLine(0));

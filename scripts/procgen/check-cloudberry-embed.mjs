#!/usr/bin/env node
/**
 * check-cloudberry-embed — **A CLOUDBERRY WORLD, FROM THE DEMO PACK THROUGH THE PYTHON ROUND
 * TRIP INTO THE REAL FRONTEND, PLAYED** (cloudberry P2a gate).
 *
 *   committed demo pack (frontend/region-libraries/demo-cloudberry-pack.json)
 *     → JS pipeline (arrangeShuffledSpiral, the library content source → buildRulesJson)
 *     → world_generator --canonical-seed 1   (keeps the pack's captured items in place)
 *     → Generate.py --seed 1                 (AP's own fill + sphere log: the world is winnable)
 *     → the frontend on that export (?rules=…), the Cloudberry page in the cloudberry panel:
 *
 *   1. the start region configures in the panel (the page plays the hash-checked level);
 *   2. an UNHELD item: its platforms are not landable — the bot walking to the check coin
 *      behind them dies, and nothing is sent;
 *   3. the free check coin, collected by the bot → `user:locationCheck` → the AP location is
 *      checked in the tracker → the host's checked set reaches the page (setCheckedLocations:
 *      the coin is drawn as an outline) and the item it holds is received
 *      (pollItems: the platforms become landable);
 *   4. RECEIVING the item: the bot now reaches the coin it died on in 2, and it is checked;
 *   5. the END DOOR's exit menu: the player stands at the door, Up opens the menu, → chooses
 *      east → `sendExit` → `user:regionMove` → the next region loads in the panel.
 *
 *   6. (P3a) A SPHERE world from the same pack (sphere growth, the pack the only content source,
 *      Moving Blocks + Bouncy Blocks + Victory over 3 spheres, seed 1): the oracle holds, every
 *      region is reachable and Victory placed (the pack's levels fit only where their geometry is
 *      sound: `libraryEntryFitsSpecs`) → world_generator + Generate.py → the frontend, where the
 *      PLAYBACK BOT plays it from the sphere log to Victory (`--no-sphere` skips it).
 *
 * The bot is the page's own (the computer's recording, P1a); it is driven through the
 * substrate's host-side PlaybackProxy (the surface loops and the Playback Bot use), except in 5,
 * where the page's own `botWalkTo` parks the player at the door by a side the region has no
 * exit on (so the door does not leave by itself) and the KEYBOARD opens and answers the menu.
 *
 * Needs a Cloudberry build on disk (`node scripts/setup/fetch-cloudberry-site.mjs --zip <your build ZIP>`) and a
 * dev server serving this tree. Runs in a throwaway world/preset and cleans up (restores
 * preset_files.json). Screenshots: `--shots <dir>`.
 *
 *   node scripts/procgen/check-cloudberry-embed.mjs [--port <n>] [--shots <dir>] [--keep] [--bundled] [--no-sphere]
 *
 * @ci-box V3b adopted this script's NAME, not its RUN: it shells out to this tree's Python venv and `Generate.py`, and needs the fetched Cloudberry site and a dev server.
 * @tree-writes frontend/presets/preset_files.json: `Generate.py` registers this gate's export there, and the gate restores the file's bytes in its `finally` — which a SIGKILL skips.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from 'playwright';

import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg } from './reference/lib.mjs';
import { takeBoxLockOrExit } from './boxLock.js';
import { failOnCrash, totalLine } from './gateTotal.js';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { generatePythonOrExit } from './repoPython.js';
import { preloadScriptContent } from './preloadContent.js';

argvHelp(import.meta.url);

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    takeBoxLockOrExit({ name: 'check-cloudberry-embed.mjs', kind: 'browser' });

    const argv = process.argv.slice(2);
    const opt = (name) => {
        const eq = argv.find((a) => a.startsWith(`${name}=`));
        if (eq) return eq.slice(name.length + 1);
        const i = argv.indexOf(name);
        return i >= 0 ? argv[i + 1] : undefined;
    };
    const HOST = arg('host', `http://localhost:${Number(opt('--port') ?? process.env.TEST_PORT ?? 8000)}`)
        .replace(/\/+$/, '');
    const SHOTS = opt('--shots') ? path.resolve(opt('--shots')) : null;
    const KEEP = argv.includes('--keep');
    // --bundled: the deployed boot (frontend/dist/bundle.js; build it first with `npm run build`). Only step 1
    // runs there (the module is in the bundle and the region configures through the bridge): the play steps'
    // helpers import frontend modules into the page, which under the bundle are SECOND copies, not the app's.
    const BUNDLED = argv.includes('--bundled');
    const SPHERE = !argv.includes('--no-sphere') && !BUNDLED;

    const here = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(here, '../..');
    const GAME_NAME = 'Cloudberry Library Spiral';
    const WORLD_DIR = path.join(repoRoot, 'worlds/cloudberry_library_spiral_worldgen');
    const PRESET_NAME = 'cloudberry_library_spiral_worldgen';
    const PRESET_DIR = path.join(repoRoot, 'frontend/presets', PRESET_NAME);
    const PRESET_FILES_JSON = path.join(repoRoot, 'frontend/presets/preset_files.json');
    const OUTPUT_DIR = path.join(repoRoot, 'output');
    const LIBRARY_FILE = path.join(repoRoot, 'frontend/region-libraries/demo-cloudberry-pack.json');
    const SITE_DIR = path.join(repoRoot, 'frontend/external/cloudberry');
    const SEED = 1;
    const tmpRules = path.join(repoRoot, 'scripts/procgen/.cloudberry-spiral-rules.json');
    const tmpTemplates = path.join(repoRoot, 'scripts/procgen/.cloudberry-spiral-templates');
    const SPH = {
        game: 'Cloudberry Library Sphere', name: 'cloudberry_library_sphere_worldgen',
        world: path.join(repoRoot, 'worlds/cloudberry_library_sphere_worldgen'),
        preset: path.join(repoRoot, 'frontend/presets/cloudberry_library_sphere_worldgen'),
        rules: path.join(repoRoot, 'scripts/procgen/.cloudberry-library-sphere-rules.json'),
    };

    let failures = 0;
    failOnCrash(() => failures);
    const ok = (cond, msg) => {
        console.log(`${cond ? 'PASS' : 'FAIL'}: ${msg}`);
        if (!cond) failures++;
        return cond;
    };
    const run = (cmd, args) => execFileSync(cmd, args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

    if (!fs.existsSync(path.join(SITE_DIR, 'index.html'))) {
        console.error(`REFUSED: no Cloudberry site at ${path.relative(repoRoot, SITE_DIR)} — run: node scripts/setup/fetch-cloudberry-site.mjs --zip <your build ZIP>`);
        process.exit(2);
    }
    const py = generatePythonOrExit('check-cloudberry-embed.mjs');
    const presetFilesBefore = fs.existsSync(PRESET_FILES_JSON) ? fs.readFileSync(PRESET_FILES_JSON, 'utf8') : null;

    function cleanup() {
        fs.rmSync(tmpTemplates, { recursive: true, force: true });
        fs.rmSync(tmpRules, { force: true });
        fs.rmSync(SPH.rules, { force: true });
        if (presetFilesBefore !== null) fs.writeFileSync(PRESET_FILES_JSON, presetFilesBefore);
        if (KEEP) { console.log(`[kept] ${WORLD_DIR}\n[kept] ${PRESET_DIR}\n[kept] ${SPH.world}\n[kept] ${SPH.preset}`); return; }
        for (const p of [WORLD_DIR, PRESET_DIR, SPH.world, SPH.preset]) fs.rmSync(p, { recursive: true, force: true });
        if (fs.existsSync(OUTPUT_DIR)) {
            for (const f of fs.readdirSync(OUTPUT_DIR)) if (/^AP_\d+\.zip$/.test(f)) fs.rmSync(path.join(OUTPUT_DIR, f), { force: true });
        }
    }

    /** 6. A sphere world from the pack, played by the Playback Bot to Victory (P3a). */
    async function sphereFromLibrary({ ok, run, py, imp, lib, browser, base, shot }) {
        const { buildRunFromState, runPresetHeadless } = await imp('frontend/modules/procgenPipeline/presetRun.js');
        const state = {
            mode: 'sphereGrowth',
            params: { seed: SEED, regionWidth: 8, regionHeight: 6, maxItemsPerRegion: 2, sphereCount: 3, fillerCount: 0, revisitPercent: 0 },
            scenario: { items: { 'Moving Blocks': 1, 'Bouncy Blocks': 1, Victory: 1 }, obstacles: {} },
            substrateQuotas: {}, substrateMix: {}, substrateMode: 'quotas',
        };
        const r = await runPresetHeadless(buildRunFromState(state, { resolvedLibraries: [{ library: lib, count: 7 }] }));
        const regions = r.rulesJson.regions['1'];
        const sidecars = r.rulesJson.preset_sidecars?.['1'] ?? {};
        ok(Array.isArray(r.oracleErrors) && r.oracleErrors.length === 0, `6. sphere from the library: the oracle holds (${JSON.stringify(r.oracleErrors)})`);
        const entries = Object.values(sidecars).map((v) => lib.entries.find((e) => e.payload.docSha256 === v.playable_payload?.params?.docSha256)?.entry_id);
        ok(entries.length === 3 && entries.every(Boolean), `6. three regions, each a pack level (${entries.join(', ')})`);
        const locs = Object.values(regions).flatMap((g) => g.locations ?? []);
        ok(locs.some((l) => (l.item?.name ?? l.item) === 'Victory'), '6. Victory placed');
        fs.writeFileSync(SPH.rules, JSON.stringify(r.rulesJson, null, 2));
        fs.rmSync(SPH.preset, { recursive: true, force: true });
        run(py, ['-m', 'world_generator', SPH.rules, '-o', SPH.world, '--game-name', SPH.game, '--force', '--canonical-seed', '1']);
        run(py, ['-c', `from Options import generate_yaml_templates; generate_yaml_templates(${JSON.stringify(tmpTemplates)})`]);
        run(py, ['Generate.py', '--weights_file_path', path.join(tmpTemplates, `${SPH.game}.yaml`), '--multi', '1', '--seed', String(SEED)]);
        const ap = fs.readdirSync(SPH.preset).find((n) => n.startsWith('AP_'));
        ok(!!ap, `6. Generate.py: an export (${ap})`);
        const sphereLog = fs.readFileSync(path.join(SPH.preset, ap, `${ap}_sphere_log.jsonl`), 'utf8');
        const exported = fs.readFileSync(path.join(SPH.preset, ap, `${ap}_rules.json`), 'utf8');
        ok(/"Victory"/.test(exported), '6. Generate.py: Victory placed (a winnable seed)');

        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        const plogs = [];
        page.on('pageerror', (e) => plogs.push(`[pageerror] ${e.message}`));
        await page.goto(`${base}?rules=${encodeURIComponent(`./presets/${SPH.name}/${ap}/${ap}_rules.json`)}`);
        // ⚖ 2026-12-01: no automatic local copy — choose the on-disk build through the panel's path option.
        await (await import('./cloudberrySite.mjs')).usePathInFrontend(page);
        const frame = () => page.frames().find((f) => f.url().includes('/external/cloudberry/index.html') && f.url().includes('loadRegionEvent'));
        const appNow = () => frame()?.evaluate(() => {
            const a = window.__cloudberryEmbed?.app;
            return a ? { region: a.config?.regionId ?? null, ok: !!a.playResult?.ok, refusal: a.refusal ?? null,
                exits: (a.events ?? []).filter((e) => e.kind === 'sendExit') } : null;
        });
        const until = async (desc, fn, ms) => {
            const t0 = Date.now();
            for (;;) {
                let v = null;
                try { v = await fn(); } catch { /* reloading */ }
                if (v) return v;
                if (Date.now() - t0 > ms) throw new Error(`6. timeout waiting for: ${desc}`);
                await page.waitForTimeout(500);
            }
        };
        const start = regions.Menu.exits[0].connected_region;
        const a0 = await until(`${start} configured`, async () => { const a = await appNow(); return a?.region === start && (a.ok || a.refusal) ? a : null; }, 180000);
        ok(!a0.refusal, `6. the start level ${start} configures (${a0.refusal ?? 'hash ok'})`);
        await page.evaluate(async () => {
            const { default: eventBus } = await import('./app/core/eventBus.js');
            eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
        });
        const status = () => page.evaluate(() => document.querySelector('.playback-bot .playback-bot-status')?.textContent ?? '');
        await until('the Playback Bot has the sphere log', async () => ((await status()).startsWith('Sphere log loaded') ? true : null), 30000);
        const t0 = Date.now();
        await page.locator('.playback-bot .playback-control-bar-button-play').click();
        const done = await until('the Playback Bot finishes', async () => {
            const st = await status();
            if (st.startsWith('error')) return st;
            return st.startsWith('finished') ? st : null;
        }, 600000);
        const inv = await page.evaluate(async () => {
            const { default: proxy } = await import('./modules/stateManager/stateManagerProxySingleton.js');
            await proxy.pingWorker('sync');
            return proxy.uiCache?.inventory ?? {};
        });
        ok(done.startsWith('finished') && Number(inv.Victory) > 0,
            `6. the Playback Bot played the library sphere world to Victory in ${Math.round((Date.now() - t0) / 1000)} s (${done})`);
        const a1 = await appNow();
        console.log(`  (the page's exits on the last level: ${JSON.stringify(a1?.exits ?? [])})`);
        if (shot) await shot(page, '7-library-sphere-victory');
        const errs = plogs.filter((l) => !l.includes('unwind'));
        ok(errs.length === 0, `6. no page errors (${errs.slice(0, 3).join(' | ')})`);
        ok(sphereLog.length > 0, '6. a sphere log was written');
        await page.close();
    }

    let browser = null;
    try {
        fs.rmSync(PRESET_DIR, { recursive: true, force: true });
        fs.rmSync(WORLD_DIR, { recursive: true, force: true });

        // ── Pass A: the JS pipeline ─────────────────────────────────────────
        const imp = (p) => import(pathToFileURL(path.join(repoRoot, p)));
        await imp('frontend/modules/cloudberryDemo/cloudberryLibrary.js');
        await preloadScriptContent(); // ⛓ CONTENT SETS C4 — the default packs, after the libraries register
        const engine = await imp('frontend/modules/procgenPipeline/procgenPipelineEngine.js');
        const validator = await imp('frontend/modules/procgenPipeline/regionLibraryValidator.js');
        const { substrateRegistry } = await imp('frontend/modules/shared/procgen/substrateRegistry.js');
        const cloudberry = substrateRegistry.get('cloudberry');

        const lib = JSON.parse(fs.readFileSync(LIBRARY_FILE, 'utf8'));
        const vr = validator.validateRegionLibrary(lib, { entryCapabilityCheck: (e) => cloudberry.validateLibraryEntry(e) });
        ok(vr.ok, `demo Cloudberry pack validates (${vr.errors.join('; ') || 'no errors'})`);
        const srcId = engine.librarySourceId(lib.library_id);
        const { grid, startCell } = engine.arrangeShuffledSpiral({
            regionSize: { width: 8, height: 6 }, seed: SEED,
            itemPool: {}, obstaclePool: {}, regionParams: {},
            growthParams: { substrateQuotas: { [srcId]: 4 }, substrateConfig: { [srcId]: { libraryDoc: lib } }, assumeBidirectional: true },
        });
        const regions = [...grid.allRegions()];
        ok(regions.length === 4 && regions.every((r) => r.substrate === 'cloudberry'),
            `Pass A: 4 regions, every one cloudberry (${regions.map((r) => r.substrate).join(',')})`);
        const rules = engine.buildRulesJson(grid, {
            startCell, seed: SEED, completionConditionItem: 'Victory',
            procgenMetadata: { driver: 'shuffled-spiral', stop_reason: 'spiral_complete' },
        });
        const compiled = Object.fromEntries(Object.values(rules.regions).flatMap((byName) => Object.entries(byName)));
        const start = compiled.Menu?.exits?.[0]?.connected_region;
        ok(typeof start === 'string' && start.startsWith('region_'), `Pass A: the world starts in ${start}`);
        const startRegion = compiled[start];
        const free = startRegion.locations.filter((l) => l.access_rule?.rule === 'True_');
        const gated = startRegion.locations.filter((l) => l.access_rule?.rule === 'Has');
        ok(free.length >= 1 && gated.length >= 1,
            `Pass A: ${start} has a free check coin (${free.map((l) => l.name)}) and one behind an item (${gated.map((l) => `${l.name}: ${l.access_rule.args.item_name}`)})`);
        const needed = gated[0]?.access_rule?.args?.item_name;
        ok(free.some((l) => l.item?.name === needed || l.item === needed),
            `Pass A: the free coin holds what the gated one needs (${needed}) — captured items kept`);
        ok(startRegion.exits.every((e) => JSON.stringify(e.access_rule).includes(needed)),
            `Pass A: every exit of ${start} needs S_last (${startRegion.exits.map((e) => JSON.stringify(e.access_rule)).join(' | ')})`);
        ok(!JSON.stringify(rules).includes(lib.library_id), 'Pass A: no library residency in the compiled world');
        fs.writeFileSync(tmpRules, JSON.stringify(rules, null, 2));

        // ── world_generator + Generate.py ─────────────────────────────────────
        run(py, ['-m', 'world_generator', tmpRules, '-o', WORLD_DIR, '--game-name', GAME_NAME, '--force', '--canonical-seed', '1']);
        run(py, ['-c', `from Options import generate_yaml_templates; generate_yaml_templates(${JSON.stringify(tmpTemplates)})`]);
        run(py, ['Generate.py', '--weights_file_path', path.join(tmpTemplates, `${GAME_NAME}.yaml`), '--multi', '1', '--seed', String(SEED)]);
        const apDirs = fs.readdirSync(PRESET_DIR).filter((n) => n.startsWith('AP_'));
        ok(apDirs.length === 1, `Generate.py: one AP_* export (${apDirs.join(',')})`);
        const seedId = apDirs[0];
        const exportRel = `./presets/${PRESET_NAME}/${seedId}/${seedId}_rules.json`;
        const exported = JSON.parse(fs.readFileSync(path.join(PRESET_DIR, seedId, `${seedId}_rules.json`), 'utf8'));
        const exportedLocs = Object.values(exported.regions).flatMap((b) => Object.values(b)).flatMap((r) => r.locations ?? []);
        const allLocs = Object.values(compiled).flatMap((r) => r.locations ?? []).map((l) => l.name);
        ok(allLocs.every((n) => exportedLocs.some((l) => l.name === n)), `Generate.py: all ${allLocs.length} check coins exported`);
        const sphereLocs = new Set();
        for (const line of fs.readFileSync(path.join(PRESET_DIR, seedId, `${seedId}_sphere_log.jsonl`), 'utf8').split('\n').filter(Boolean)) {
            for (const pd of Object.values(JSON.parse(line).player_data ?? {})) {
                for (const l of [...(pd.new_accessible_locations ?? []), ...(pd.checked_locations ?? [])]) sphereLocs.add(l);
            }
        }
        ok(allLocs.every((n) => sphereLocs.has(n)), `Generate.py: the sphere log reaches every check coin (${sphereLocs.size}/${allLocs.length})`);
        ok(exportedLocs.some((l) => l.item?.name === 'Victory'), 'Generate.py: Victory placed (a winnable seed)');
        const placedAt = (name) => exportedLocs.find((l) => l.name === name)?.item?.name;
        const freeName = free.find((l) => (l.item?.name ?? l.item) === needed)?.name;
        ok(placedAt(freeName) === needed, `Generate.py (canonical): ${freeName} still holds ${needed}`);

        // ── the frontend ─────────────────────────────────────────────────────
        browser = await chromium.launch({ args: [...HEADLESS_LOGIC_ONLY_ARGS] });
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
        const logs = [];
        page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        // The game panel's iframe only (the whole UI is mostly other panels).
        const shot = async (name) => {
            if (!SHOTS) return;
            fs.mkdirSync(SHOTS, { recursive: true });
            await page.locator('iframe[src*="/external/cloudberry/index.html"]').screenshot({ path: path.join(SHOTS, `${name}.png`) });
        };

        const base = `${HOST}/frontend/`;
        await page.goto(`${base}?rules=${encodeURIComponent(exportRel)}${BUNDLED ? '&bundled=true' : ''}`);
        // ⚖ 2026-12-01: no automatic local copy — choose the on-disk build through the panel's path option.
        await (await import('./cloudberrySite.mjs')).usePathInFrontend(page);
        const frame = () => page.frames().find((f) => f.url().includes('/external/cloudberry/index.html'));
        const game = (fn, a) => frame().evaluate(fn, a);
        const app = () => game(() => {
            const a = window.__cloudberryEmbed?.app;
            return a ? { region: a.config?.regionId ?? null, refusal: a.refusal ?? null, play: a.playResult ?? null,
                items: a.itemsState ?? null, checked: [...(a.checked ?? [])], events: a.events ?? [], menu: a.menu ?? null } : null;
        });
        async function waitFor(desc, fn, timeoutMs = 90000) {
            const t0 = Date.now();
            for (;;) {
                let v = null;
                try { v = await fn(); } catch { /* the frame may be reloading */ }
                if (v) return v;
                if (Date.now() - t0 > timeoutMs) {
                    console.log(logs.filter((l) => /cloudberry|flash-bridge|pageerror|error/i.test(l)).slice(-20).join('\n'));
                    throw new Error(`timeout waiting for: ${desc}`);
                }
                await page.waitForTimeout(250);
            }
        }
        const snapshot = () => page.evaluate(async () => {
            const { default: proxy } = await import('./modules/stateManager/stateManagerProxySingleton.js');
            await proxy.pingWorker('sync');
            const s = proxy.uiCache ?? {};
            const checked = s.checkedLocations;
            return { inventory: s.inventory ?? {}, checked: checked instanceof Set ? [...checked] : (Array.isArray(checked) ? checked : Object.keys(checked ?? {})) };
        });
        const walkTo = (target) => page.evaluate(async (t) => {
            const { substrateRegistry } = await import('./modules/shared/procgen/substrateRegistry.js');
            const c = substrateRegistry.get('cloudberry')?.getPlaybackController?.();
            if (!c) return false;
            c.walkTo(t);
            return true;
        }, target);
        const botResults = async () => (await app()).events.filter((e) => e.kind === 'bot');
        // A walk's OWN result: the first bot event after `before` whose goal is this walk's goal. Matching by goal, not
        // by "any new bot event", keeps one walk's late result from being read as the next walk's (CI 42436823323:
        // step 4's 'reached' landed after step 5 sampled its baseline, and step 5 passed on it).
        const walkResult = (desc, before, goal, timeoutMs) => waitFor(desc, async () => (await botResults()).slice(before)
            .find((e) => e.goal?.kind === goal.kind && e.goal?.id === goal.id) ?? null, timeoutMs);
        // A walk to a GATE with its item unheld. A page that plays on (Cloudberry P7b, features.botContinuous) collects the
        // coins before the gate on its way, and the free coin holds the gate's item: such a walk asks for the pre-P7b walk
        // (options.respawn: respawn at the goal's piece), so it tests the gate. The PlaybackController's walkTo passes
        // the options to the page's botWalkTo.
        const walkToGate = async (target) => {
            if (!(await game(() => window.__cloudberryEmbed.features?.botContinuous === true))) return walkTo(target);
            return page.evaluate(async (t) => {
                const { substrateRegistry } = await import('./modules/shared/procgen/substrateRegistry.js');
                const c = substrateRegistry.get('cloudberry')?.getPlaybackController?.();
                if (!c) return false;
                c.walkTo(t, { respawn: true });
                return true;
            }, target);
        };

        // 1. the start region in the panel
        const a1 = await waitFor(`${start} configured in the cloudberry panel`, async () => {
            const a = await app();
            return a?.play?.ok || a?.refusal ? a : null;
        }, 180000);
        ok(!a1.refusal && a1.region === start, `1. ${start} configured and playing (${a1.refusal ?? `${a1.play.pieces} pieces, ${a1.play.checks} checks`})`);
        ok(frame().url().startsWith(base), `1. the page is same-origin (${frame().url().split('?')[0]})`);
        ok((a1.items?.platforms ?? []).length === 0, `1. nothing held (${JSON.stringify(a1.items?.platforms)})`);
        const look = await waitFor('the check-coin look', () => game(() => window.__cloudberryEmbed.app.look ?? null), 20000);
        ok(look.source === 'logo' && look.sheet?.startsWith(`${base}packs/archipelago/`),
            `1. the check coins draw the Archipelago logo from THIS server's art library (${look.sheet ?? look.reason})`);
        await page.waitForTimeout(3000);
        await shot('1-start-region');
        if (BUNDLED) {
            console.log('(--bundled: steps 2–5 skipped — their helpers would read a second copy of the modules)');
            throw Object.assign(new Error('bundled stop'), { bundledStop: true });
        }

        const flashName = (apName) => apName.slice(start.length + 2);
        const freeCheck = flashName(freeName);
        const gatedName = gated.find((l) => l.access_rule.args.item_name === needed).name;
        const gatedCheck = flashName(gatedName);

        // 2. unheld platforms are not landable
        let before = (await botResults()).length;
        ok(await walkToGate({ kind: 'location', name: gatedName }), `2. walkTo ${gatedName} (needs ${needed}, unheld)`);
        const died = await walkResult('the bot\'s walk to the gated coin ends', before, { kind: 'pickup', id: gatedCheck });
        ok(died.result === 'died' || died.status === 'died' || JSON.stringify(died).includes('died'), `2. the bot died — ${needed} platforms are not landable (${JSON.stringify(died)})`);
        ok(!(await snapshot()).checked.includes(gatedName), `2. ${gatedName} not checked`);
        await shot('2-unheld-dashed');

        // 3. the free coin → tracker → outline + item received
        before = (await botResults()).length;
        ok(await walkTo({ kind: 'location', name: freeName }), `3. walkTo ${freeName}`);
        const s3 = await waitFor(`${freeName} checked in the tracker`, async () => {
            const s = await snapshot();
            return s.checked.includes(freeName) ? s : null;
        });
        ok(Number(s3.inventory[needed]) > 0, `3. ${freeName} checked → ${needed} received by the host`);
        const a3 = await waitFor(`the page has ${freeCheck} checked and ${needed} held`, async () => {
            const a = await app();
            return a.checked.includes(freeCheck) && (a.items?.platforms ?? []).length > 0 ? a : null;
        });
        ok(a3.checked.includes(freeCheck), `3. setCheckedLocations reached the page: ${freeCheck} drawn as the outline (${JSON.stringify(a3.checked)})`);
        ok(a3.items.platforms.length > 0, `3. pollItems reached the page: platforms held ${JSON.stringify(a3.items.platforms)}`);
        const tracker = await page.evaluate(() => document.body.innerText.match(/Checked: \d+\/\d+/)?.[0] ?? null);
        ok(tracker === `Checked: 1/${allLocs.length}`, `3. the tracker counts it (${tracker})`);
        await page.waitForTimeout(1500);
        await shot('3-checked-outline');

        // 4. receiving the item made the platforms landable
        before = (await botResults()).length;
        ok(await walkTo({ kind: 'location', name: gatedName }), `4. walkTo ${gatedName} again, ${needed} held`);
        await waitFor(`${gatedName} checked in the tracker`, async () => ((await snapshot()).checked.includes(gatedName) ? true : null));
        // The walk's own result, not the tracker: the coin is collected inside a level step and the page emits the
        // walk's 'reached' on the NEXT game frame (EmbedMode's StepBot runs before the level step), so the tracker's
        // check can land before the bot event exists. Wait for the walk's result event itself.
        const r4 = await walkResult(`the bot's walk to ${gatedName} ends`, before, { kind: 'pickup', id: gatedCheck }, 20000);
        ok(r4.result === 'reached', `4. the bot reached it (${JSON.stringify(r4)})`);

        // 5. the end door's menu, chosen by keyboard → user:regionMove
        const exits = startRegion.exits.map((e) => e.name.split('__').pop());
        const away = ['north', 'east', 'south', 'west'].find((s) => !exits.includes(`exit_${s[0].toUpperCase()}`));
        const choose = ['east', 'south', 'west', 'north'].find((s) => exits.includes(`exit_${s[0].toUpperCase()}`));
        const target = startRegion.exits.find((e) => e.name.endsWith(`exit_${choose[0].toUpperCase()}`)).connected_region;
        before = (await botResults()).length;
        await game((side) => window.__swfBridge.botWalkTo({ kind: 'portal', id: side }), away);
        const parked = await walkResult('the bot parks at the end door', before, { kind: 'portal', id: away });
        ok(parked.result === 'reached' && (await app()).region === start,
            `5. the bot parked the player at the end door; no ${away} exit, so nothing left (${JSON.stringify(parked)})`);
        await frame().locator('canvas').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
        await game(() => window.__cloudberryEmbed.rearmDoors());
        await page.keyboard.down('ArrowUp');
        const menu = await waitFor('the exit menu opens on Up', async () => ((await app()).menu ? (await app()).menu : null), 10000)
            .catch(() => null);
        await page.keyboard.up('ArrowUp');
        ok(menu?.door === 'end', `5. Up at the end door opened the exit menu (${JSON.stringify(menu)})`);
        const entries = await game(() => [...document.querySelectorAll('button, [role=button], div')]
            .map((el) => el.textContent).filter((t) => /exit_[NESW]/.test(t ?? '')).slice(-4));
        ok(entries.some((t) => t.includes(`to ${target}`)), `5. the menu labels the exit with its target region (${JSON.stringify(entries.slice(0, 2))})`);
        await page.waitForTimeout(500);
        await shot('5-exit-menu');
        const key = { north: 'ArrowUp', east: 'ArrowRight', south: 'ArrowDown', west: 'ArrowLeft' }[choose];
        await page.keyboard.press(key);
        const moved = await waitFor(`${target} configured after choosing ${choose}`, async () => {
            const a = await app();
            return a?.region === target && a.play?.ok ? a : null;
        }, 120000);
        ok(moved.region === target, `5. → ${choose} sent the exit: user:regionMove → ${target} loaded in the panel`);
        const sent = (await app()).events.filter((e) => e.kind === 'sendExit');
        ok(sent.length === 0 || sent.every((e) => e.door !== 'start'), '5. no start-door exit was sent');
        await page.waitForTimeout(3000);
        await shot('6-next-region');

        const errors = logs.filter((l) => l.startsWith('[pageerror]') && !l.includes('unwind'));
        ok(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
        await page.close();

        if (SPHERE) await sphereFromLibrary({ ok, run, py, imp, lib, browser, base, shot: SHOTS ? (p, n) => p.locator('iframe[src*="/external/cloudberry/index.html"][src*="loadRegionEvent"]').screenshot({ path: path.join(SHOTS, `${n}.png`) }) : null });
    } catch (err) {
        if (!err?.bundledStop) ok(false, `crashed: ${err.stack ?? err}`);
    } finally {
        if (browser) await browser.close();
        cleanup();
    }
    console.log(failures === 0 ? '\nAll cloudberry embed assertions passed.' : `\n${failures} assertion(s) FAILED.`);
    console.log(totalLine(failures));
    process.exit(failures === 0 ? 0 : 1);
}

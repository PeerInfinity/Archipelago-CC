import { test, expect } from '@playwright/test';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import { TEST_FRONTEND_URL } from '../../scripts/test/testServer.js';

/**
 * A room joined a second time is the same world (⚖ the maintainer 2026-12-29, 07d0a48d): a maze world beside APQuest,
 * generated here, on a real MultiServer that keeps running. The player joins, records a walk through the first room and
 * saves Loops, checks a location that holds an item of the other player, reloads the page and joins again: the
 * recording and the save are found. Both are kept under the fingerprint of the rules, which are built on joining.
 *
 * Run: npx playwright test test_json/e2e/rejoinServer.spec.js (takes the dev server of testServer.js).
 */
const GAME = 'Procgen Maze WorldGen';
// In this seed two locations of the maze hold different items of the other player.
const SEED = '4';
const python = process.env.PYTHON_PATH ? path.resolve(process.env.PYTHON_PATH)
  : fs.existsSync('.venv/bin/python3') ? path.resolve('.venv/bin/python3') : 'python3';

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, 'localhost', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test.describe('A room joined again', () => {
  test.setTimeout(240000);
  let dir; let server; let serverLog = '';

  test.afterEach(() => {
    server?.kill();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const host = async () => {
    const env = { ...process.env };
    delete env.DISPLAY; // nothing here may open a window
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rejoin-server-'));
    const home = path.join(dir, 'Archipelago');
    const py = (args, cwd) => execFileSync(python, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });
    py(['scripts/test/player_folder.py', home], process.cwd());
    fs.writeFileSync(path.join(home, 'Players', 'one.yaml'), 'name: Friend\ngame: APQuest\nAPQuest: {}\n');
    fs.writeFileSync(path.join(home, 'Players', 'two.yaml'), JSON.stringify({ name: 'Walker', game: GAME, [GAME]: {} }));
    py(['Generate.py', '--seed', SEED], home);
    const room = fs.readdirSync(path.join(home, 'output')).find((f) => f.endsWith('.zip'));
    const port = await freePort();
    server = spawn(python, ['MultiServer.py', '--host', 'localhost', '--port', String(port), '--disable_save',
      path.join('output', room)], { cwd: home, env, stdio: ['pipe', 'pipe', 'pipe'] });
    for (const out of [server.stdout, server.stderr]) out.on('data', (d) => { serverLog += d; });
    await expect.poll(() => server.exitCode !== null ? `exited\n${serverLog}` : /server listening/i.test(serverLog),
      { timeout: 120000 }).toBe(true);
    return port;
  };

  test('after a check that holds the other player\'s item, the recording and the Loops save are found', async ({ browser }) => {
    const port = await host();
    const page = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    /** Once the rules of the room are in and Loops is on them; the maze and the Loops panel open, Loop mode on. */
    const joined = async () => {
      await page.waitForFunction((game) => window.stateManagerProxy?.getGameName?.() === game
        && window.centralRegistry?.getPublicFunction('client', 'getScoutedLocations')?.()?.length > 0
        && window.centralRegistry.getPublicFunction('loops', 'getLoopState')?.()?._rulesHash?.(), GAME, { timeout: 90000 });
      return page.evaluate(async () => {
        await window.stateManagerProxy.pingWorker('joined', 10000);
        const { getPanelOpener } = await import('/frontend/app/core/panelOpener.js'); // the page's layout has no Loops panel
        for (const id of ['mazeRoomPanel', 'loopsPanel']) await getPanelOpener().ensurePanel(id);
        // The world names no costs: the panel asks, and the answer turns Loop mode on.
        const gs = window.centralRegistry.getPublicFunction('gameState', 'getState')();
        for (let i = 0; i < 200 && !gs.isLoopModeActive; i++) {
          [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Accept Defaults' && b.offsetParent)?.click();
          await new Promise((r) => setTimeout(r, 100));
        }
        const loops = window.centralRegistry.getPublicFunction('loops', 'getLoopState')();
        return { hash: loops._rulesHash(), scouts: window.centralRegistry.getPublicFunction('client', 'getScoutedLocations')() };
      });
    };
    /** What this world has kept: the recordings of the first room, and what Load Game brings back. */
    const found = () => page.evaluate(async () => {
      const { getGameStateSingleton } = await import('/frontend/modules/gameState/singleton.js');
      const { getSavedQueues } = await import('/frontend/modules/loops/savedQueueStore.js');
      const gs = getGameStateSingleton();
      const loops = window.centralRegistry.getPublicFunction('loops', 'getLoopState')();
      const before = gs.getRegionXP('region_1_0')?.xp ?? 0;
      document.querySelector('#loop-ui-load-state').click();
      return { before, recordings: getSavedQueues(loops._rulesHash(), sessionStorage.recordedRoom, 'maze').length, xp: gs.getRegionXP('region_1_0')?.xp ?? 0 };
    });

    await page.goto(`${TEST_FRONTEND_URL}?autoConnect=true&server=ws://localhost:${port}&playerName=Walker`);
    const first = await joined();
    await page.waitForSelector('#loop-ui-save-state', { timeout: 15000, state: 'attached' });

    // One room on Record, walked by keys out of its first open exit.
    const walked = await page.evaluate(async () => {
      const { getPanelInstance } = await import('/frontend/modules/mazeRoom/index.js');
      const { keysOut } = await import('/frontend/modules/tests/testCases/mazeRecordLeftByPanelTests.js');
      const { getGameStateSingleton } = await import('/frontend/modules/gameState/singleton.js');
      const until = async (what, f) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`not reached: ${what}`); };
      const [gs, loops, p] = [getGameStateSingleton(), window.centralRegistry.getPublicFunction('loops', 'getLoopState')(), getPanelInstance];
      await until('a maze', () => p()?.world && p().currentRegionId === gs.getCurrentRegion() && p().externalInventory !== null);
      const room = gs.getCurrentRegion();
      const [exit] = window.stateManagerProxy.getStaticData().regions.get(room).exits; // open, and the only one
      const door = [...p().world.exits.keys()].find((name) => exit.name === name || exit.name.endsWith(`__${name}`));
      if (!door) throw new Error(`${exit.name} is not among ${[...p().world.exits.keys()]}`);
      loops.setAutoRestartQueue(false);
      loops.clearQueue();
      gs.updatePath(exit.connected_region, exit.name, room);
      loops.setBlockMode(room, 1, 'record');
      loops.startProcessing();
      await until('the queue waits for the player', () => loops.livePlayRegion() === room);
      for (const k of keysOut(p(), door)) p().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' }[k], bubbles: true }));
      await until('out of the room', () => gs.getCurrentRegion() === exit.connected_region);
      loops.addRegionXP('region_1_0', 30);
      sessionStorage.recordedRoom = room;
      document.querySelector('#loop-ui-save-state').click();
      return room;
    });
    const kept = await found();
    expect(kept, `${walked}: recorded, and Load Game reads the save`).toMatchObject({ recordings: 1 });
    expect(kept.xp).toBeGreaterThanOrEqual(30);

    // The check: the lowest location with an item of the other player, so that asked "missing first" it would come last.
    const foreign = first.scouts.filter((s) => s.playerName === 'Friend').sort((a, b) => a.locationId - b.locationId);
    expect(foreign.length, `two items of the other player: ${JSON.stringify(first.scouts)}`).toBeGreaterThan(1);
    const [{ locationId }] = foreign;
    await page.evaluate((id) => {
      const [name] = [...window.stateManagerProxy.getStaticData().locations.values()].filter((l) => l.id === id).map((l) => l.name);
      return window.centralRegistry.getPublicFunction('client', 'sendBatchLocationChecks')([name]);
    }, locationId);
    await expect.poll(() => serverLog, { message: 'the server took the check', timeout: 15000 }).toMatch(/Walker\S* sent .* to Friend/);

    await page.reload();
    const second = await joined();
    expect(second.hash, 'the same room is the same world').toBe(first.hash);
    await page.waitForSelector('#loop-ui-load-state', { timeout: 15000, state: 'attached' });
    expect(await found(), 'after the second join').toEqual({ before: 0, recordings: 1, xp: kept.xp });
  });
});

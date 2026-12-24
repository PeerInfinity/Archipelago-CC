import { test, expect } from '@playwright/test';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import { TEST_BASE_URL, TEST_FRONTEND_URL } from '../../scripts/test/testServer.js';

/**
 * A time-loop mystery case played in a multiworld: The Last Tide and APQuest, generated here, hosted on a real
 * MultiServer, joined by slot name only (no game named, no rules loaded), and played to its goal by the Playback Bot.
 * The other player is a bare connection that checks every APQuest location, so the case's items arrive.
 *
 * Run: npx playwright test test_json/e2e/mysteryServer.spec.js (takes the dev server of testServer.js).
 */
const GAME = 'Mystery - The Last Tide';
const SEED = '7';
const python = process.env.PYTHON_PATH ? path.resolve(process.env.PYTHON_PATH)
  : fs.existsSync('.venv/bin/python3') ? path.resolve('.venv/bin/python3') : 'python3';

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, 'localhost', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test.describe('A mystery case on a real server', () => {
  test.setTimeout(300000);
  let dir; let server; let serverLog = '';

  const env = { ...process.env };
  delete env.DISPLAY; // nothing here may open a window

  /** A game of the case and APQuest in a player's copy of the folder: `{home, room}`, the room's file. */
  const generate = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mystery-server-'));
    const home = path.join(dir, 'Archipelago');
    const py = (args, cwd) => execFileSync(python, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });

    py(['scripts/test/player_folder.py', home], process.cwd());
    fs.writeFileSync(path.join(home, 'Players', 'one.yaml'), 'name: Friend\ngame: APQuest\nAPQuest: {}\n');
    // The bot plays from the slot's own spoiler data; a player has no use for it.
    fs.writeFileSync(path.join(home, 'Players', 'two.yaml'), JSON.stringify(
      { name: 'Detective', game: GAME, [GAME]: { spoiler_data_in_slot_data: 'own_slot' } }));
    py(['Generate.py', '--seed', SEED], home);
    const room = fs.readdirSync(path.join(home, 'output')).find((f) => f.endsWith('.zip'));
    expect(room, 'Generate.py wrote a room').toBeTruthy();
    return { home, room };
  };

  /** Host the room's file, with no save of its own: hosted again, it is the same room with nothing checked. */
  const host = async ({ home, room }) => {
    const port = await freePort();
    serverLog = '';
    server = spawn(python, ['MultiServer.py', '--host', 'localhost', '--port', String(port), '--disable_save',
      path.join('output', room)], { cwd: home, env, stdio: ['pipe', 'pipe', 'pipe'] });
    for (const out of [server.stdout, server.stderr]) out.on('data', (d) => { serverLog += d; });
    await expect.poll(() => server.exitCode !== null ? `exited\n${serverLog}` : /server listening/i.test(serverLog),
      { timeout: 120000 }).toBe(true);
    return port;
  };

  test.afterEach(() => {
    server?.kill();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('The Last Tide: joined by slot only, played to its goal, each check sent once', async ({ browser }) => {
    const port = await host(generate());

    const context = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    // The other player.
    const friend = await context.newPage();
    await friend.goto(`${TEST_BASE_URL}/frontend/modes.json`);
    await friend.evaluate((p) => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${p}`);
      ws.onerror = () => reject(new Error('the friend cannot reach the server'));
      ws.onopen = () => ws.send(JSON.stringify([{ cmd: 'Connect', password: null, name: 'Friend', game: 'APQuest',
        uuid: 'friend', version: { major: 0, minor: 6, build: 8, class: 'Version' }, items_handling: 7, tags: [], slot_data: false }]));
      ws.onmessage = (e) => {
        for (const m of JSON.parse(e.data)) {
          if (m.cmd === 'ConnectionRefused') reject(new Error(`friend refused: ${m.errors}`));
          if (m.cmd === 'Connected') {
            ws.send(JSON.stringify([{ cmd: 'LocationChecks', locations: m.missing_locations }]));
            resolve();
          }
        }
      };
    }), port);

    const page = await context.newPage();
    const sent = [];
    let inRoom = null;
    page.on('websocket', (ws) => {
      ws.on('framesent', (f) => { try { sent.push(...JSON.parse(f.payload)); } catch { /* not ours */ } });
      ws.on('framereceived', (f) => {
        try { inRoom = JSON.parse(f.payload).find((m) => m.cmd === 'Connected') ?? inRoom; } catch { /* not ours */ }
      });
    });
    await page.goto(`${TEST_FRONTEND_URL}?autoConnect=true&server=ws://localhost:${port}&playerName=Detective`);

    // The case is on screen: its game found, its rules from the server.
    await page.waitForFunction((game) => window.stateManagerProxy?.getGameName?.() === game
      && window.centralRegistry?.getPublicFunction('actionNodes', 'getRuntime')?.()?.isLoaded?.(), GAME, { timeout: 90000 });
    expect(inRoom, 'the server took the slot').toBeTruthy();

    // Each question the game solves while its location is still open.
    await page.evaluate(() => {
      const proxy = window.stateManagerProxy;
      const { locations } = Object.values(proxy.getStaticData().world).find((w) => w.slot_data?.mystery).slot_data.mystery;
      const locationOf = Object.fromEntries(Object.entries(locations).map(([name, question]) => [question, name]));
      window.solvedLocations = new Set();
      window.eventBus.subscribe('mystery:questionSolved', ({ questionId }) => {
        const name = locationOf[questionId];
        if (name && !proxy.getLatestStateSnapshot().checkedLocations.includes(name)) window.solvedLocations.add(name);
      }, 'mysteryArchipelago');
    });

    await page.evaluate(async () => {
      const settings = (await import('/frontend/app/core/settingsManager.js')).default;
      const { startAppBotTestSpeed } = await import('/frontend/modules/tests/botTestSpeed.js');
      const bot = await import('/frontend/modules/playbackBot/index.js');
      await settings.updateSetting('moduleSettings.mysteryArchipelago.botSolvePace', 'instant', { persist: false });
      await startAppBotTestSpeed();
      window.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'playbackBot');
      for (let i = 0; i < 100 && !bot.getActivePanel()?.getBot?.(); i++) await new Promise((r) => setTimeout(r, 100));
      window.testBot = bot.getActivePanel().getBot();
      await window.testBot.play();
    });
    await expect.poll(() => page.evaluate(() => window.testBot.getStatus()), { timeout: 90000 }).toMatch(/^finished/);
    await expect.poll(() => serverLog, { timeout: 15000 }).toMatch(/Detective \(Team #1\) has completed their goal/);

    const checks = sent.filter((m) => m.cmd === 'LocationChecks').flatMap((m) => m.locations);
    expect(checks.length, 'checks were sent').toBeGreaterThan(0);
    expect(checks.length, `each location is sent once: ${checks}`).toBe(new Set(checks).size);
    // What the GAME checked (its visits, its solved questions), not the page's checked list: connected, that list is the
    // server's own answer, so a check lost on the way is not in it. The rest the server releases after the goal.
    const { made, names } = await page.evaluate(() => {
      const data = window.stateManagerProxy.getStaticData();
      return {
        made: [...window.centralRegistry.getPublicFunction('actionNodes', 'getRuntime')().sentChecks, ...window.solvedLocations],
        names: [...data.locations.values()].filter((l) => l.id).map((l) => [l.id, l.name]),
      };
    });
    expect(names.length, 'the case has locations').toBe(inRoom.missing_locations.length);
    expect(made, 'the game solved the goal question').toContain('Where is the ledger now?');
    const unsent = names.filter(([id]) => !checks.includes(id)).map(([, name]) => name);
    expect(unsent.filter((name) => made.includes(name)), 'every check the game made was sent').toEqual([]);
    console.log(`left to the server's release: ${unsent.join(', ') || 'nothing'}`);
    console.log(`connected trying: ${sent.filter((m) => m.cmd === 'Connect').map((m) => m.game).join(', ')}; ${checks.length} checks`);
    console.log(serverLog.split('\n').filter((l) => /goal|released/i.test(l)).join('\n'));
  });

  // MYSTERY-CLEAR-1: the same room file hosted twice is the same game by name, with nothing checked the second time.
  test('The same room hosted again: the page asks before it shows the earlier timeline, and clearing checks nothing', async ({ browser }) => {
    const files = generate();
    const context = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    const join = async (port) => {
      const page = await context.newPage();
      const checks = [];
      page.on('websocket', (ws) => ws.on('framesent', (f) => {
        try { checks.push(...JSON.parse(f.payload).filter((m) => m.cmd === 'LocationChecks').flatMap((m) => m.locations)); } catch { /* not ours */ }
      }));
      await page.goto(`${TEST_FRONTEND_URL}?autoConnect=true&server=ws://localhost:${port}&playerName=Detective`);
      await showCase(page);
      return { page, checks };
    };
    const showCase = async (page) => {
      await page.waitForFunction((game) => window.stateManagerProxy?.getGameName?.() === game
        && window.centralRegistry?.getPublicFunction('actionNodes', 'getRuntime')?.()?.isLoaded?.(), GAME, { timeout: 90000 });
      await page.evaluate(() => window.eventBus.publish('ui:activatePanel', { panelId: 'mysteryPanel' }, 'tests'));
    };
    const casePage = (page) => page.frameLocator('.mystery-panel-container iframe');
    const box = (page) => casePage(page).locator('dialog.ask[open]');
    const started = (page) => page.waitForFunction(() => {
      const d = document.querySelector('.mystery-panel-container iframe')?.contentWindow;
      return !!d?.__ap?.onAutoSolve && d.__ap.first?.connected === true;
    }, null, { timeout: 60000 });
    const history = (page) => page.evaluate(() => {
      const rt = window.centralRegistry.getPublicFunction('actionNodes', 'getRuntime')();
      return { loop: rt.loopNumber, before: rt.completedBefore().length };
    });

    const first = await join(await host(files));
    await started(first.page);
    await expect(box(first.page), 'a first game is not asked about').toHaveCount(0);
    await first.page.evaluate(() => {
      const rt = window.centralRegistry.getPublicFunction('actionNodes', 'getRuntime')();
      rt.perform(rt.snapshot().nodes.find((n) => !rt.whyNotAct(n.id)).id, { fromLoop: true });
    });
    await expect.poll(() => first.checks.length, { timeout: 15000 }).toBeGreaterThan(0);
    // The player's connection is lost: the page stays in its game.
    server.kill();
    await first.page.waitForTimeout(1500);
    await expect(box(first.page), 'a dropped connection asks nothing').toHaveCount(0);
    await first.page.close();

    const room = await host(files);
    const second = await join(room);
    await expect(box(second.page), 'hosted again, the page asks').toBeVisible({ timeout: 60000 });
    expect(await casePage(second.page).locator('#story').innerText(), 'nothing of the story is shown').toBe('');
    await box(second.page).locator('[data-answer=yes]').click();
    await started(second.page);
    expect(await history(second.page)).toEqual({ loop: 1, before: 0 });
    expect(second.checks, 'clearing sends no check').toEqual([]);

    await second.page.reload();
    await showCase(second.page);
    await started(second.page);
    await expect(box(second.page), 'a page reload asks nothing').toHaveCount(0);

    // The room's own file played with no server, and then the room joined from the same app: the checks made offline are
    // on their way to it, so it is no game with nothing checked, although the room has a played save of its own.
    for (let i = 0; i < 2; i++) await casePage(second.page).locator('#next').click();
    const roomSaves = () => second.page.evaluate(() => Object.entries(localStorage).filter(([k]) => /-world-ap-(?!offline)/.test(k)).map(([, v]) => JSON.parse(v).log?.length ?? 0));
    await expect.poll(async () => Math.max(...await roomSaves()), { message: 'the room has a played save' }).toBeGreaterThan(1);
    const { doc, player } = await second.page.evaluate(async () => {
      const raw = (await import('/frontend/modules/stateManager/index.js')).getLastRawJsonData();
      return { doc: raw.rawJsonData, player: raw.selectedPlayerInfo.playerId };
    });
    await second.page.close();
    const playOffline = async (ctx) => {
      const page = await ctx.newPage();
      await page.goto(TEST_FRONTEND_URL);
      await page.waitForFunction(() => window.stateManagerProxy?.getGameName?.(), null, { timeout: 60000 });
      await page.evaluate(({ rules, id }) => {
        const [loader] = window.eventBus.publishers['files:jsonLoaded'].keys();
        window.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: String(id), sourceName: 'played-offline' }, loader);
      }, { rules: doc, id: player });
      await page.waitForFunction((game) => window.stateManagerProxy?.getGameName?.() === game
        && window.centralRegistry?.getPublicFunction('actionNodes', 'getRuntime')?.()?.isLoaded?.(), GAME, { timeout: 90000 });
      return page;
    };
    const offlinePage = (page) => page.waitForFunction(() => document.querySelector('.mystery-panel-container iframe')?.contentWindow?.__ap?.first?.connected === false, null, { timeout: 60000 });
    const connect = (page, port) => page.evaluate((address) => window.centralRegistry.getPublicFunction('client', 'connect')(address, 'Detective'), `ws://localhost:${port}`);
    const alone = await playOffline(context);
    await showCase(alone);
    await offlinePage(alone);
    await alone.evaluate(() => {
      const rt = window.centralRegistry.getPublicFunction('actionNodes', 'getRuntime')();
      rt.perform(rt.snapshot().nodes.find((n) => !rt.whyNotAct(n.id)).id, { fromLoop: true });
      window.saidAfterConnect = [];
      const at = performance.now();
      window.eventBus.subscribe('mystery:state', (st) => window.saidAfterConnect.push(
        { ms: Math.round(performance.now() - at), connected: st.connected, newGame: st.newGame, history: st.history, solved: st.solved.length }), 'mysteryArchipelago');
    });
    await alone.waitForFunction(() => window.stateManagerProxy.getLatestStateSnapshot().checkedLocations.length > 0, null, { timeout: 15000 });
    const sentLater = [];
    alone.on('websocket', (ws) => ws.on('framesent', (f) => {
      try { sentLater.push(...JSON.parse(f.payload).filter((m) => m.cmd === 'LocationChecks').flatMap((m) => m.locations)); } catch { /* not ours */ }
    }));
    await connect(alone, room);
    await expect.poll(async () => (await box(alone).count()) > 0 || alone.evaluate(() => {
      const d = document.querySelector('.mystery-panel-container iframe')?.contentWindow;
      return !!d?.__ap?.onAutoSolve && d.__ap.first?.connected === true;
    }), { timeout: 60000 }).toBe(true);
    console.log(`played offline, then joined: ${JSON.stringify(await alone.evaluate(() => window.saidAfterConnect))}`);
    await expect(box(alone), 'what was just played offline is not asked about').toHaveCount(0);
    await expect.poll(() => sentLater.length, { message: 'the app sends the offline check', timeout: 20000 }).toBeGreaterThan(0);
    console.log(`the page's room save and the shared loops: ${JSON.stringify(await history(alone))}; offline checks sent: ${sentLater.length}`);
    await alone.close();

    // Loops played offline with no check to send, and then the room: it has nothing checked, so the page asks, whether
    // it was up before the connect or comes after it.
    server.kill();
    const empty = await host(files);
    for (const pageFirst of [true, false]) {
      const own = await browser.newContext({ viewport: { width: 1600, height: 950 } });
      const page = await playOffline(own);
      if (pageFirst) { await showCase(page); await offlinePage(page); }
      const left = await page.evaluate(async () => {
        const { WAIT_ACTION } = await import('/frontend/modules/shared/procgen/loopCustomActions.js');
        const rt = window.centralRegistry.getPublicFunction('actionNodes', 'getRuntime')();
        const nodeId = rt.snapshot().nodes.find((n) => !rt.whyNotAct(n.id)).id;
        rt.onActionCompleted({ actionName: WAIT_ACTION, regionName: nodeId, params: { nodeId, units: 1 } });
        rt.env.fireReset();
        await new Promise((resolve) => setTimeout(resolve, 500));
        return { loop: rt.loopNumber, checked: window.stateManagerProxy.getLatestStateSnapshot().checkedLocations.length };
      });
      expect(left, 'a loop was played and nothing checked').toEqual({ loop: 2, checked: 0 });
      await connect(page, empty);
      if (!pageFirst) {
        await expect.poll(() => page.evaluate(() => window.centralRegistry.getPublicFunction('client', 'getConnectionInfo')()?.slot ?? null), { timeout: 30000 }).not.toBeNull();
        await page.waitForTimeout(1500);
        await showCase(page);
      }
      await expect(box(page), `loops without a check, the page up ${pageFirst ? 'before' : 'after'} the connect: asked`).toHaveCount(1, { timeout: 60000 });
      await showCase(page); // connecting may bring another panel to the front
      await expect(box(page), `loops without a check, the page up ${pageFirst ? 'before' : 'after'} the connect: the question is seen`).toBeVisible({ timeout: 15000 });
      await own.close();
    }
  });
});

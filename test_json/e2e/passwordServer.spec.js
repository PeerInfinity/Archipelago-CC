import { test, expect } from '@playwright/test';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { execFileSync, spawn } from 'child_process';
import { TEST_FRONTEND_URL } from '../../scripts/test/testServer.js';

/**
 * Joining a room that has a password, on a real MultiServer, from the mystery guide's link: the Console comes to the
 * front and asks, a wrong password is named, the right one logs in, and a check arrives. What was sent is read from the
 * SERVER's log (it quotes a refused Connect whole), not from the page. The passwords are this test's own.
 *
 * Run: npx playwright test test_json/e2e/passwordServer.spec.js (takes the dev server of testServer.js).
 */
const GAME = 'Mystery - The Last Tide';
const PASSWORD = 'e2e right password';
const WRONG = 'e2e wrong password';
const python = process.env.PYTHON_PATH ? path.resolve(process.env.PYTHON_PATH)
  : fs.existsSync('.venv/bin/python3') ? path.resolve('.venv/bin/python3') : 'python3';

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, 'localhost', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test.describe('A room with a password on a real server', () => {
  test.setTimeout(180000);
  let dir; let server; let serverLog = '';

  test.afterEach(() => {
    server?.kill();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('asked, wrong, right, and a check arrives', async ({ page }) => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'password-server-'));
    const home = path.join(dir, 'Archipelago');
    const env = { ...process.env };
    delete env.DISPLAY; // nothing here may open a window
    const py = (args, cwd) => execFileSync(python, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
    py(['scripts/test/player_folder.py', home], process.cwd());
    fs.writeFileSync(path.join(home, 'Players', 'one.yaml'), JSON.stringify({ name: 'Detective', game: GAME, [GAME]: {} }));
    py(['Generate.py', '--seed', '7'], home);
    const room = fs.readdirSync(path.join(home, 'output')).find((f) => f.endsWith('.zip'));
    expect(room, 'Generate.py wrote a room').toBeTruthy();

    const port = await freePort();
    server = spawn(python, ['MultiServer.py', '--host', 'localhost', '--port', String(port), '--password', PASSWORD, '--disable_save',
      path.join('output', room)], { cwd: home, env, stdio: ['pipe', 'pipe', 'pipe'] });
    for (const out of [server.stdout, server.stderr]) out.on('data', (d) => { serverLog += d; });
    await expect.poll(() => server.exitCode !== null ? `exited\n${serverLog}` : /server listening/i.test(serverLog),
      { timeout: 60000 }).toBe(true);

    let questions = 0; // "Enter your slot name:" is a browser dialog
    page.on('dialog', (d) => { questions += 1; d.accept(); });
    const address = `ws://localhost:${port}`;
    await page.goto(`${TEST_FRONTEND_URL}?mode=mystery&autoConnect=true&server=${address}&playerName=Detective`);

    // The link's layout opens with the Console behind another tab.
    const status = page.locator('#server-status');
    const box = page.locator('#client-password');
    await expect(status).toHaveText('This room needs a password.', { timeout: 60000 });
    await expect(box).toBeVisible();
    await expect(box).toBeFocused();
    // Dots drawn by CSS on a text box: Chrome offers to save what is typed in a password box.
    await expect(box).toHaveAttribute('type', 'text');
    await expect(box).toHaveCSS('-webkit-text-security', 'disc');
    await expect(page.locator('#server-address')).toHaveValue(address);
    expect(serverLog, 'nothing was sent without a password').not.toMatch(/connection was refused|has joined/);

    // Typed, then the page reloaded: the text is gone.
    await box.fill(PASSWORD);
    await page.reload();
    await expect(status).toHaveText('This room needs a password.', { timeout: 60000 });
    await expect(box).toBeVisible();
    await expect(box).toHaveValue('');
    expect(serverLog, 'nothing was sent without a password').not.toMatch(/connection was refused|has joined/);

    await box.fill(WRONG);
    await page.locator('.connect-button').click();
    await expect(status).toHaveText('Wrong password.');
    await expect(box).toBeVisible();
    await expect(box).toHaveValue('');
    await expect.poll(() => serverLog).toContain(`'password': '${WRONG}'`);
    expect(serverLog.match(/connection was refused/g), 'one Connect, refused once').toHaveLength(1);

    await box.fill(PASSWORD);
    await box.press('Enter');
    await expect(status).toHaveText('Connected', { timeout: 60000 });
    await expect(box).toBeHidden();
    await expect.poll(() => serverLog).toMatch(/Detective \(Team #1\) playing .* has joined/);
    expect(serverLog.match(/connection was refused/g)).toHaveLength(1);
    expect(questions, 'the link gave the name; it is not asked').toBe(0);

    // A check of the first location in logic, as the Locations panel makes one.
    const location = await page.evaluate(async () => {
      const proxy = window.stateManagerProxy;
      await proxy.pingWorker('passwordServer');
      const { locationReachability, checkedLocations } = proxy.getLatestStateSnapshot();
      const found = [...proxy.getStaticData().locations.values()]
        .find((l) => l.id && locationReachability[l.name] === 'reachable' && !checkedLocations.includes(l.name));
      if (found) window.eventDispatcher.publish('client', 'user:locationCheck', { locationName: found.name, regionName: found.region, originator: 'passwordServer' }, { initialTarget: 'bottom' });
      return found?.name ?? null;
    });
    expect(location, 'a location is in logic').toBeTruthy();
    await expect.poll(() => serverLog, { timeout: 15000 }).toContain(`(${location})`);

    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, window.location.href]));
    for (const text of [WRONG, PASSWORD]) expect(stored, 'the password is not stored').not.toContain(text);
  });
});

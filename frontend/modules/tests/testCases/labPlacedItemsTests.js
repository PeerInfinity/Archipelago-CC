// ⛓ lab-placed-items (⚖ the maintainer 2026-12-24, 059a7b85) — the in-app row that PLAYS a room after "Edit in Maze Lab ▸": a check whose
// item was erased is made by walking to it, a check whose lock was erased with it stays shut, and the panel says what happened.
//
// ⛓ The row SETS its own state (⚖): its world, the JS view, Loop mode off, the Edit section open, the lab's frame on a database of its own.
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance as mazePanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { CHECK_KEEPS_ITEM_TEXT, ITEMS_ONLY_DRAWN_TEXT, changedText } from '../../mazeRoom/mazeLoadedRoomDoor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-erased-check-is-made';
const PRESET = './presets/procgen_topdown/AP_1/AP_1_rules.json';
const ROOM = 'Overworld';
const WAIT = 20000;
const MOVES = Object.freeze([['ArrowUp', 0, -1], ['ArrowRight', 1, 0], ['ArrowDown', 0, 1], ['ArrowLeft', -1, 0]]);
const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };
const keyOf = ({ x, y }) => `${x},${y}`;

async function erasedCheckIsMade(tc) {
  const gs = getGameStateSingleton();
  const dbName = dbNameOf(ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  let view = 'js';
  let editWasOpen = true;
  try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
  try {
    clearCaches();
    await startRowDb(tc, dbName);
    lab.iframe.src = `${bootSrc}&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForCondition(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete' && !!doc()?.getElementById('labSetPalette');
      } catch { return false; }
    }, 'the maze lab frame reloaded on the row\'s database', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
    if (gs.isLoopModeActive) gs.setLoopModeActive(false);
    await ctx.loadRulesPath(PRESET);
    await tc.stateManager.pingWorker(`${ROW_ID}-load`, 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'tests');
    moveToRegion(ROOM, gs.getCurrentRegion());
    const up = await tc.pollForCondition(() => {
      const p = mazePanelInstance();
      return p?.currentRegionId === ROOM && gs.getCurrentRegion() === ROOM && !!p.state && p.externalInventory !== null
        && !!p.loadedRoomForLab?.()?.rules?.preset_sidecars;
    }, `the player is in ${ROOM}`, WAIT, 100);
    tc.reportCondition(`the player is in ${ROOM}`, !!up);
    if (!up) return tc.getOverallResult();

    const panel = mazePanelInstance();
    const { world } = panel;
    const at = () => keyOf(panel.state.player_pos);
    const isMade = (name) => new Set(tc.stateManager.getLatestStateSnapshot?.()?.checkedLocations ?? []).has(name);
    const exits = new Set([...world.exits.values()].map(keyOf));
    /** The keys from where the player stands to `goal`, over open floor without an item (`goal` itself may hold one, or be shut); null when there is no way. */
    const wayTo = (goal) => {
      const ways = new Map([[at(), []]]);
      for (const cell of ways.keys()) {
        if (cell === goal) return ways.get(cell);
        const c = cellOf(cell);
        for (const [key, dx, dy] of MOVES) {
          const n = { x: c.x + dx, y: c.y + dy };
          const k = keyOf(n);
          if (n.x < 0 || n.y < 0 || n.x >= world.width || n.y >= world.height || ways.has(k) || world.tiles[n.y * world.width + n.x] !== 0) continue;
          if (k !== goal && (exits.has(k) || world.items.has(k) || world.obstacles.has(k))) continue;
          ways.set(k, [...ways.get(cell), key]);
        }
      }
      return null;
    };
    const walk = (keys) => { for (const key of keys) panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); };

    // ── the room's checks: two without a lock, one behind its own lock, all within reach; and a free tile ──
    const reached = [...world.itemLocationNames].map(([cell, name]) => ({ cell, name, lock: world.obstacles.get(cell) ?? null })).filter((c) => wayTo(c.cell));
    const [plain, other] = reached.filter((c) => !c.lock);
    const locked = reached.find((c) => c.lock);
    const free = [...Array(world.tiles.length).keys()].map((i) => keyOf({ x: i % world.width, y: Math.floor(i / world.width) }))
      .find((k) => k !== at() && !exits.has(k) && !world.items.has(k) && !world.obstacles.has(k) && k !== keyOf(world.entrance) && wayTo(k));
    tc.reportCondition('precondition: two checks without a lock and one with, all within reach, and a free tile', !!plain && !!other && !!locked && !!free);
    if (!plain || !other || !locked || !free) return tc.getOverallResult();
    const loadedItems = JSON.stringify([...world.items].sort());

    editWasOpen = panel.expandedSections.has('edit');
    panel.expandedSections.add('edit');
    panel.render();
    const says = () => panel.rootElement.querySelector('.maze-room-lab-text')?.textContent ?? null;
    /** "Edit in Maze Lab ▸", one click in the room per `[tool, cell]`, CLOSE. */
    const visit = async (label, clicks, want) => {
      panel.rootElement.querySelector('.maze-room-edit-in-lab').click();
      const opened = await tc.pollForCondition(() => S()?.openRoom === 0 && S()?.mounted === true, `${label}: the room is open in the lab`, WAIT, 100);
      tc.reportCondition(`${label}: the room is open in the lab`, !!opened);
      if (!opened) return false;
      for (const [i, [tool, cell]] of clicks.entries()) {
        doc().querySelector(`#labSetPalette button[data-type="${tool}"]`).click();
        const canvas = doc().getElementById('canvas');
        const r = canvas.getBoundingClientRect();
        const { x, y } = cellOf(cell);
        canvas.dispatchEvent(new (win().MouseEvent)('click', {
          bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / world.width, clientY: r.top + ((y + 0.5) * r.height) / world.height,
        }));
        const took = await tc.pollForCondition(() => S()?.openRoomOps === i + 1, `${label}: ${tool} at ${cell}`, WAIT, 50);
        tc.reportCondition(`${label}: ${tool} at ${cell}`, !!took);
        if (!took) return false;
      }
      doc().getElementById('editRoomClose').click();
      await tc.pollForCondition(() => says() === want, `${label}: the panel answered the close`, WAIT, 50);
      tc.assertEqual(`${label}: the panel says`, want, says());
      return true;
    };

    // ── 1. both checks erased (one takes its lock with it), an item put on the free tile ──
    if (!await visit('erase', [['erase', plain.cell], ['erase', locked.cell], ['item', free]],
      `${changedText(ROOM)} ${ITEMS_ONLY_DRAWN_TEXT} ${CHECK_KEEPS_ITEM_TEXT}`)) return tc.getOverallResult();
    tc.assertEqual('the lock is back on its check', locked.lock, world.obstacles.get(locked.cell) ?? null);

    // ── 2. the shut check: the way to it ends in front of it ──
    const toLock = wayTo(locked.cell);
    walk(toLock.slice(0, -1));
    const inFront = at();
    walk(toLock.slice(-1));
    await tc.stateManager.pingWorker(`${ROW_ID}-lock`, 5000);
    tc.reportCondition('the player went up to the lock', wayTo(locked.cell)?.length === 1);
    tc.assertEqual('without what opens it, the player stays in front of it', inFront, at());
    tc.assertEqual('…and its check is not made', false, isMade(locked.name));

    // ── 3. the placed item gives nothing; the erased check is made by walking to it ──
    const held = () => JSON.stringify(Object.entries(tc.stateManager.getLatestStateSnapshot?.()?.inventory ?? {}).filter(([, n]) => n > 0));
    tc.assertEqual('the check is not made yet', false, isMade(plain.name));
    const heldBefore = held();
    walk(wayTo(free));
    await tc.stateManager.pingWorker(`${ROW_ID}-placed`, 5000);
    tc.assertEqual('the player stands on the placed item', free, at());
    tc.assertEqual('…and has nothing more than before', heldBefore, held());
    walk(wayTo(plain.cell));
    tc.assertEqual('the player stands on the check that was erased', plain.cell, at());
    tc.reportCondition(`"${plain.name}" is made`, !!await tc.pollForCondition(() => isMade(plain.name), 'the check is made', WAIT, 50));

    // ── 4. another item put where a check's item lies: the panel says so, though the room is what it was ──
    const roomBefore = JSON.stringify([...world.items].sort());
    if (!await visit('replace', [['erase', other.cell], ['item', other.cell]], CHECK_KEEPS_ITEM_TEXT)) return tc.getOverallResult();
    tc.assertEqual('the room holds what it held', roomBefore, JSON.stringify([...world.items].sort()));
    tc.assertEqual('…its own items and the one on the free tile', loadedItems, JSON.stringify([...world.items].filter(([k]) => k !== free).sort()));
  } catch (e) {
    tc.reportCondition(`the row ran without throwing: ${e.message}`, false);
  } finally {
    if (!editWasOpen) mazePanelInstance()?.expandedSections.delete('edit');
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false });
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: ROW_ID,
  name: 'Maze panel → "Edit in Maze Lab ▸": a check whose item was erased is still made by walking to it, its lock stays, and the panel says so',
  description: 'lab-placed-items (⚖ the maintainer 2026-12-24): procgen_topdown AP_1, the player in Overworld. In the lab a check\'s item is erased, a second '
    + 'check with its lock, and an item is put on a free tile; CLOSE. The panel says the approved sentences; the lock is shut without what opens it, the '
    + 'placed item gives nothing, and walking to the erased check makes it. Then another item is put where a check\'s item lies: the room is what it was, and '
    + 'the panel says that the check keeps its own. Frame put back; world reloaded; database deleted.',
  testFunction: erasedCheckIsMade,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

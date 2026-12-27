/**
 * Whatever the player clicks to clear the calculator asks first when that starts a new loop (⚖ the maintainer 2026-12-27, fc4584eb): No
 * changes nothing. A world that loads is no click. The real module and panel; Loops and gameState are stand-ins.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ staticData: null }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getStaticData: () => world.staticData, getLatestStateSnapshot: () => null } }));

const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { REGION_CLICKED, clickedFromPanel } = await import('../regionView/clickActions.js').then((m) => ({ clickedFromPanel: { panelId: 'regionGraph' }, ...m }));
const { APCalcUI } = await import('./apcalcUI.js');
const { initialize, register } = await import('./index.js');

const WORLD = { playerId: '1', world: { 1: { slot_data: { nodes: { R1: { value: 5, layer: 0, location_name: 'Check 1' } }, edges: [], starting_buttons: { 5: 2 } } } } };
let asked, answer, sent, handlers, calc, ui, done;

beforeEach(async () => {
  [asked, answer, sent, handlers] = [[], true, [], new Map()];
  world.staticData = WORLD;
  centralRegistry.registerPublicFunction('gameState', 'trimmedBy', () => [0, 1]);
  centralRegistry.registerPublicFunction('loops', 'askNewLoop', (entries, _options, then) => { asked.push(entries); if (answer) then(entries); });
  globalThis.document = { head: { appendChild() {} }, createElement: () => ({ on: {}, dataset: {}, classList: { add() {} }, appendChild() {}, addEventListener(n, f) { this.on[n] = f; } }) };
  const functions = {};
  const eventBus = { subscribe: (n, f) => { handlers.set(n, f); }, publish() {} };
  const dispatcher = { publish: (n) => sent.push(n) };
  register(new Proxy({}, { get: () => (...a) => { if (typeof a[2] === 'function') functions[a[1]] = a[2]; } }));
  done = await initialize('apcalc', 0, { getEventBus: () => eventBus, getDispatcher: () => dispatcher, getModuleFunction: () => null });
  calc = functions.getGameState();
  ui = Object.assign(Object.create(APCalcUI.prototype), { render() {}, _flashResult() {} });
  Object.defineProperty(ui, 'gameState', { value: calc });
  calc.pressNumber(5);
  calc.pressEquals();
  sent.length = 0;
});
afterEach(() => {
  done?.();
  centralRegistry.publicFunctions.get('gameState')?.delete('trimmedBy');
  centralRegistry.publicFunctions.get('loops')?.delete('askNewLoop');
  delete globalThis.document;
});

it.each([
  ['"C"', () => ui._makeButton(calc, 'C').on.click()],
  ['Escape', () => ui._handleKeyDown({ key: 'Escape', preventDefault() {} })],
  ['c', () => ui._handleKeyDown({ key: 'c', preventDefault() {} })],
  ['a listed path', () => ui._loadPath(calc, { sequence: [] })],
  ['node C of the Region Graph', () => handlers.get(REGION_CLICKED)({ ...clickedFromPanel, regionName: 'C' })],
])('%s asks once: No leaves everything, Yes clears', (_what, click) => {
  answer = false;
  click();
  expect([asked, calc.currentNode, sent]).toEqual([[[0, 1]], 'R1', []]);
  answer = true;
  click();
  expect([asked.length, calc.currentNode, sent]).toEqual([2, null, ['gameState:trimPath']]);
});

it('a world that loads clears without a question', () => {
  handlers.get('stateManager:rulesLoaded')();
  expect(asked).toEqual([]);
});

it('without Loops it clears at once', () => {
  centralRegistry.publicFunctions.get('loops').delete('askNewLoop');
  ui._handleKeyDown({ key: 'c', preventDefault() {} });
  expect(calc.currentNode).toBeNull();
});

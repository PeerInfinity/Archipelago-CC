/**
 * In-app: the Loops queue takes the exit it names (⚖ the maintainer 2026-12-30, 3b634186). The committed Seedling playthrough maze in Loop
 * mode, its Level 16: seven pits and a staircase to Level 17, one pit shut in by the others. The queue begins in Level 17 here.
 *
 *   named-exit-walked — every item held. The list of the level's exits: each with a name of its own, the shut one grey and not to be
 *     clicked. The queue names a far pit, says so in its row, and the Bot leaves by that one. A click on another pit in that block then
 *     asks, and the question says by which exit the block will be left.
 *   named-exit-no-way — nothing held: the queue stops at the named pit, and the line names it and the level. "Rebuild the Loops queue"
 *     for an exit of a place that nothing leads to: the Loops panel says that there is no path, and the queue stays.
 *
 * `inLoopWorld` loads the world and puts everything back; where the queue begins is put back here.
 */
import settingsManager from '../../../app/core/settingsManager.js';
import { registerTest } from '../testRegistry.js';
import { ROOT_CLASS } from '../../commonUI/questionWindow.js';
import { NEW_LOOP_NO } from '../../loops/askNewLoop.js';
import { inBlock } from './mazeQueueSkipTests.js';
import { inLoopWorld } from './mazeRecordLeftByPanelTests.js';

const PRESET = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const [START, IN, PITS, LEVEL] = ['level_17', 'level_16__r1c1', 'level_16__r1c9', 'level_16'];
/** Two of the level's pits, by the rules' own names: the far one and the one shut in; and what the player reads. */
const FAR = { name: `${PITS} -> ${START} #7`, label: `${START} (pit r5 c13)` }, SHUT = `${START} (pit r4 c13)`;
const NAMES = ['level_15 (stairs)', ...['r3 c12', 'r3 c13', 'r3 c14', 'r4 c12', 'r4 c13', 'r4 c14', 'r5 c13'].map((at) => `${START} (pit ${at})`),
    `${START} (stairs)`, 'level_18 (stairs)'];
const ISLAND = 'Island';

/** The committed world, which stores no prices, with prices: then Loop mode comes on by itself when it is loaded. */
async function seedlingWorld() {
    const rules = await (await fetch(PRESET)).json();
    const regions = Object.fromEntries(Object.keys(rules.regions['1']).map((name) => [name, { moveCost: 1, xpEffect: 'cost' }]));
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'named-exits', regions, locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 } };
    return rules;
}

const row = (id, name, description, { items, prepare = null }, play) => registerTest({
    id, name, description, category: 'Named exits', enabled: false,
    testFunction: (tc) => {
        let rules = null;
        return inLoopWorld(tc, id, async (rig) => {
            const { gs, p, loops } = rig, L = loops();
            const inRoom = async (region, what) => tc.reportCondition(what, !!await tc.pollForCondition(() => gs.getCurrentRegion() === region && p()?.currentRegionId === region, what, 15000, 20));
            if (items) for (const i of Object.values(rules.items['1']).filter((x) => !x.event)) await tc.stateManager.addItemToInventory(i.name, i.max_count ?? 1);
            await tc.stateManager.pingWorker('items', 5000);
            L._resolveLoopStartRegion = () => START;
            try {
                L.clearQueue();
                await inRoom(START, 'the player is where the queue begins');
                const first = tc.stateManager.getStaticData().regions.get(START).exits.find((e) => e.connected_region === IN);
                gs.updatePath(IN, first.name, START);
                gs.updatePath(START, FAR.name, PITS);
                for (const block of [START, LEVEL]) L.setBlockMode(block, 1, 'bot');
                await play(tc, { ...rig, L, inRoom });
            } finally {
                L.stopProcessing();
                delete L._resolveLoopStartRegion; // the class's own is back
            }
        }, { world: async () => (rules = await seedlingWorld()), prepare });
    },
});

const exitsOf = (block) => [...block.querySelectorAll('.region-exits-list li')];
const nameOf = (li) => li.querySelector('.compact-item-name').textContent;
const quick = (p) => p()?._visualizer?.setRate(20);

row('named-exit-walked', 'Loops: the Bot leaves by the exit that the queue names',
    'The Seedling playthrough maze in Loop mode, every item held. Level 16\'s block lists each exit by its own name, and the one that nobody can walk to is grey. The queue names a far pit; the Bot leaves by it. A click on another pit then asks, and names it.',
    { items: true },
    async (tc, { gs, p, L, inRoom, said }) => {
        const list = await inBlock(tc, LEVEL, (block) => (exitsOf(block).length > 0 ? block : null));
        if (!list) return;
        const out = () => exitsOf(document.querySelector(`.loop-region-block[data-region="${LEVEL}"][data-region-instance="1"]`));
        tc.assertEqual('each way out of the level has a name of its own', NAMES.join(', '), out().map(nameOf).filter((n) => !n.includes('→')).sort().join(', '));
        const grey = out().filter((li) => li.classList.contains('exit-shut'));
        tc.assertEqual('one is grey, and says why', `${SHUT}: can't be reached: only pits and walls around it`, grey.map((li) => `${nameOf(li)}: ${li.querySelector('.compact-item-why').textContent}`).join('; '));
        const queued = () => JSON.stringify(gs.getPath()), before = queued();
        grey[0]?.click();
        tc.assertEqual('a click on it changes nothing', before, queued());
        const rowText = await inBlock(tc, LEVEL, (block) => [...block.querySelectorAll('.loop-action-name')].map((el) => el.textContent).find((t) => t.startsWith('Move')));
        tc.assertEqual('the row of the queue names the pit', true, !!rowText?.includes(FAR.label));

        const left = [], onMove = (d) => left.push(d.exitName);
        tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
        try {
            L.startProcessing();
            await tc.pollForCondition(() => { quick(p); return L.getProcessingState() === 'completed'; }, 'the queue ends', 40000, 25);
        } finally { tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests'); }
        tc.assertEqual('the queue ended as usual', `completed, ${START}`, `${L.getProcessingState()}, ${gs.getCurrentRegion()}`);
        tc.assertEqual('the Bot left by the pit that is named', FAR.name, left.at(-1));
        tc.assertEqual('no line', '', said());

        const other = await inBlock(tc, LEVEL, (block) => exitsOf(block).find((li) => nameOf(li) === `${START} (pit r3 c12)`));
        const was = queued();
        other?.click();
        const shown = await tc.pollForValue(() => document.querySelector(`.${ROOT_CLASS}`), 'the question', 4000, 10);
        tc.reportCondition('the question says by which exit the block will be left', !!shown?.textContent.includes(`This block will then be left by ${START} (pit r3 c12).`));
        [...shown?.querySelectorAll('button') ?? []].find((b) => b.textContent === NEW_LOOP_NO)?.click();
        tc.assertEqual('Cancel: nothing has changed', was, queued());
    });

row('named-exit-no-way', 'Loops: the queue stops at an exit there is no way to, and says which',
    'The Seedling playthrough maze in Loop mode, nothing held. The queue names a pit behind an obstacle: it stops there, and the line names the pit and the level. "Rebuild the Loops queue" for a place that nothing leads to: the Loops panel says so, and the queue stays.',
    { items: false, prepare: (rules) => {
        rules.regions['1'][ISLAND] = { name: ISLAND, locations: [], exits: [{ name: `${ISLAND} -> ${START}`, connected_region: START, access_rule: { rule: 'True_' } }] };
    } },
    async (tc, { gs, p, L, open, said }) => {
        const banner = () => { const el = document.querySelector('#loop-state-banner'); return el && el.style.display !== 'none' ? el.textContent : ''; };
        L.startProcessing();
        await tc.pollForCondition(() => { quick(p); return banner().includes('was refused'); }, 'the queue stops', 40000, 25);
        tc.assertEqual('the line names the pit and the level', `Loop queue stopped — Move to ${FAR.label} in ${LEVEL} was refused: The maze found no way to ${FAR.label}. `
            + 'Fix the queue (or reset the loop) and press Start.', banner());
        tc.assertEqual('the player is still in the level', LEVEL, L.blockNameOf(gs.getCurrentRegion()));

        await settingsManager.updateSetting( // `inLoopWorld` puts it back
            'moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': false, 'loops.queueExit': 'rebuild' } }, { persist: false });
        open('exitsPanel');
        const card = await tc.pollForValue(() => [...document.querySelectorAll('.exit-card[data-exit]')].find((el) => JSON.parse(decodeURIComponent(el.dataset.exit)).name === `${ISLAND} -> ${START}`), 'the exit in the Exits panel', 8000, 50);
        tc.reportCondition('the Exits panel shows the exit', !!card);
        const before = JSON.stringify(gs.getPath());
        card?.click();
        await tc.pollForCondition(() => said() !== '', 'the Loops panel says something', 4000, 20);
        tc.assertEqual('the Loops panel says that there is no path', `Cannot find a path to ${ISLAND} in discovery mode.`, said());
        tc.assertEqual('the queue stays', before, JSON.stringify(gs.getPath()));
    });

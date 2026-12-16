/**
 * Procgen: the Seedling features (catalogue P3): Seedling rooms inside a
 * generated world — a generated room as a sphere leaf, the generated room
 * world in a spiral — the Flash Panel, the Seedling Procgen Lab, and the
 * bot. ⚖ The user, 2026-10-10: on the wasm runtime (getting the bot through
 * Seedling on wasm is a high priority), mentioning the switch to JS. Ready
 * (⚖ the user, 2026-10-10); its walk row needs a WebGPU browser (batch flag).
 * Shape: ../../tutorialShape.js; shared steps: ../steps/procgen.js.
 *
 * ⛔ Imports only content (the guide generator imports it in node).
 */
import {
    SEEDLING_RUNTIME_NOTE, botPlaysToTheEnd, choosePreset, loadIntoFrontend, look, resetPipeline, runAll,
    startSeedlingGame,
} from '../steps/procgen.js';

const LAB = { panel: 'seedlingProcgenLabPanel' };
const labStatus = { ...LAB, selector: '.procgen-lab-status' };

export const PROCGEN_SEEDLING = Object.freeze({
    id: 'procgen-seedling',
    title: 'Procgen: Seedling rooms',
    summary: 'Put generated Seedling rooms into a procgen world, play them in the original game, look at a room in the Procgen Lab, and watch the bot.',
    track: 'procgen',
    status: 'ready', // ⚖ the user, 2026-10-10 (tutorial-bugs)
    doc: 'docs/json/user/tutorials/procgen-seedling.md',
    // ⛓ procgen-lab-split: the 'open standalone' prose names the Maze Procgen Lab too; before the split both
    //   labs were one panel type, which this tutorial covered.
    covers: ['mazeProcgenLabPanel'],
    intro: [
        { prose: '*Seedling* is a Flash game this project runs in the browser, recompiled from its SWF. Its rooms can be regions of a generated world: either real rooms from the game (the *region atlas*) or new rooms generated in its style, with the game\'s own physics deciding what is reachable.' },
        { prose: SEEDLING_RUNTIME_NOTE },
    ],
    sections: [
        {
            id: 'world',
            title: 'A world with generated Seedling rooms',
            blocks: [
                ...resetPipeline('reset-start', 'Open the **Procgen Pipeline** tab and press **Reset panel** (beside the Preset drop-down), so you start from a fresh setup.'),
                ...choosePreset('choose-preset', 'shipped:seedling-generated-room-demo', 'Generated Seedling rooms in a maze spiral'),
                { prose: 'Two mazes and two generated Seedling rooms, laid out by Shuffled spiral. Each Seedling room has its goal, one door into the other room and one into a maze. The **Parameters** section shows the room generator\'s knobs too.' },
                ...runAll('generate', 'Generate'),
                ...loadIntoFrontend('load'),
            ],
        },
        {
            id: 'play',
            title: 'Play it',
            blocks: [
                { prose: 'The Seedling regions play in the **Flash Panel**, in the original game.' },
                ...startSeedlingGame('start-game'),
                ...botPlaysToTheEnd('bot-plays'),
            ],
        },
        {
            id: 'lab',
            title: 'The Seedling Procgen Lab',
            blocks: [
                ...look('open-lab', LAB, 'Open the **Seedling Procgen Lab** tab: the Seedling room generator\'s own page, inside the app. Its status line says when it is connected.',
                    (ctx) => ctx.text(labStatus).includes('· connected')),
                {
                    step: {
                        id: 'lab-take',
                        text: 'Press **TAKE — the page\'s level**: the room the lab is showing comes into the box below, as data. **SEND — load this payload** does the reverse — load a room you paste into the box.',
                        actions: [{ click: { ...LAB, selector: 'button.procgen-lab-take' } }],
                        done: (ctx) => Boolean(ctx.query({ ...LAB, selector: 'textarea.procgen-lab-box' })?.value.trim()),
                    },
                },
                { prose: '**open standalone ↗** opens the same lab page in a tab of its own; its links lead to the procgen demo catalogue and the glossary. The **Maze Procgen Lab** tab does the same for maze rooms.' },
            ],
        },
        {
            id: 'tidy-up',
            title: 'Tidy up',
            blocks: [
                ...resetPipeline('reset-end'),
            ],
        },
    ],
    outro: {
        title: 'Next',
        blocks: [
            { prose: 'The pipeline\'s Preset list has more Seedling worlds: a real atlas room as a sphere leaf, a room whose chest is a check, a room gated by water. The *Seedling* track goes further — the whole original game, recompiled and randomized.' },
        ],
    },
});

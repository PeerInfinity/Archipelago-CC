/**
 * Other: the Mystery Game, two tutorials (⚖ the maintainer 2026-12-24: "Mystery two", their titles, and every step's text
 * "Yes, as they stand").
 *
 * M1 finds the way around whichever case is open. It gives nothing away, so its steps on the case's page are the person's
 * to do and nothing checks them: a saved case may be part way through, and nothing need change on the page. ⛔ Their
 * stand-ins do nothing, so M1's walk proves only that the case opens and that every step can be passed.
 *
 * M2 plans loops on the Action Nodes example, the way the time loop cases are played. Shape: ../../tutorialShape.js.
 *
 * ⛔ Imports only content (the guide generator imports it in node).
 */
const MYSTERY = { panel: 'mysteryPanel' };
const GRAPH = { panel: 'regionGraphPanel' };
const LOOPS = { panel: 'loopsPanel' };
const CASE = Object.freeze({ game: 'mystery_custom_house_fire', seed: 1 });
const VILLAGE = Object.freeze({ game: 'action_nodes_example', seed: 1 });

// ── M1: finding your way around a case ───────────────────────────────────

const casePage = { ...MYSTERY, selector: 'iframe' };
/** How long the panel gets to frame the case that is open, before the step takes it that none is. */
const CASE_OPENS_MS = 4000;
const byHand = (id, text) => ({ step: { id, text: `${text} *(by hand)*`, byHand: true, standIn: async () => {} } });

export const MYSTERY_FINDING_YOUR_WAY = Object.freeze({
    id: 'mystery-finding-your-way',
    title: 'Mystery: finding your way around a case',
    summary: 'Where things are on a case\'s page, and how to read on. It solves nothing and gives nothing away.',
    modes: ['mystery'],
    track: 'other',
    status: 'ready',
    doc: 'docs/json/user/tutorials/mystery-finding-your-way.md',
    intro: [],
    sections: [{
        id: 'the-page',
        title: 'The case\'s page',
        blocks: [
            { prose: 'Uses the case that is open. In the default mode, where none is open, the first step loads The Fire at the Custom House.' },
            {
                step: {
                    id: 'open-case',
                    text: 'Open the **Mystery Game** tab. The case\'s page opens in it.',
                    actions: [{ activate: MYSTERY }],
                    run: async (ctx) => {
                        if (!await ctx.waitFor(() => ctx.exists(casePage), CASE_OPENS_MS)) await ctx.loadPreset(CASE.game, CASE.seed);
                    },
                    done: (ctx) => ctx.isPanelShowing(MYSTERY) && ctx.exists(casePage),
                    doneTimeoutMs: 30000,
                },
            },
            byHand('read-on', '**The story** is what the narrator tells you, a paragraph at a time. With **The story** in front, press **Read on ▶** to read the next one. If it stops you, the page says what it is waiting for.'),
            byHand('papers', 'Papers you hold have tabs of their own beside **The story**. Open one if you have one: **Read on ▶** reads whichever tab you are looking at. In a time loop case you start with no papers; your visits bring them.'),
            byHand('timeline', 'Find the **Timeline**: what you have read, in the order it happened. On a narrow page, press its tab. An entry in grey reached you through somebody else, or a paper, and you have not decided yet whether to believe it.'),
            byHand('questions', 'Find the **Questions**, on a narrow page behind a tab too. They appear as the story raises them, so there may be none yet: in The Fire at the Custom House the story\'s first comes at paragraph 7. Each question shows possible answers. You answer it by linking the timeline entries that bear on it (**Link observations…**). Usually the page then crosses out the answers they rule out, and circles the one that follows.'),
        ],
    }],
    outro: {
        title: 'At the end',
        blocks: [{ prose: [
            '- Stuck? **Hint** on the case\'s page starts with a small push. Press it again after a short wait and it says more.',
            '- The guide explains everything with a made-up example: the **?** at the top of the page, or **How to play** in its **Settings**.',
            '- In the time loop cases you also plan visits. The tutorial **Mystery: planning a loop** shows how.',
        ].join('\n') }],
    },
});

// ── M2: planning a loop ──────────────────────────────────────────────────

/** The village's actions (actionNodes/graphs/example-village.json): their node ids and names. */
const NODES = Object.freeze({
    'train': 'Train',
    'move-the-boulder': 'Move the Boulder',
    'do-chores': 'Do Chores',
    'bribe-the-guard': 'Bribe the Guard',
    'guards-locker': 'Guard\'s Locker',
});
/** A card's title in the Region Graph, once the action is discovered (until then the card reads ???). */
const card = (id) => ({ ...GRAPH, selector: `.an-node-card[data-node-card="${id}"] .an-card__title`, text: NODES[id] });
const runButton = (label) => ({ ...LOOPS, selector: '#loop-ui-toggle-pause', text: label });
const planned = (ctx, id) => ctx.plan().filter((e) => e.type === 'customAction' && e.params?.nodeId === id).length;
/** The plan ran to its end since the step began: an action finished, and the button offers to run it all again. */
const ran = (ctx) => ctx.publishedSinceStep('loopState:actionCompleted') && ctx.exists(runButton('Restart'));
const isChecked = (ctx, name) => (ctx.snapshot()?.checkedLocations ?? []).includes(name);
const RUN_TIMEOUT_MS = 90000;

export const MYSTERY_PLANNING_A_LOOP = Object.freeze({
    id: 'mystery-planning-a-loop',
    title: 'Mystery: planning a loop',
    summary: 'Plan what to do before the loop runs out, run it, and use what you learned in the next one. On a small village, not a mystery.',
    modes: ['mystery'],
    track: 'other',
    status: 'ready',
    doc: 'docs/json/user/tutorials/mystery-planning-a-loop.md',
    intro: [],
    sections: [
        {
            id: 'first-loop',
            title: 'The first loop',
            blocks: [
                { prose: 'The time loop cases are played this way: there an action is a visit and the price is time. Here the price is mana. **The village replaces the world that is open now.** To go back to a case, open its link again; the last step has them.' },
                {
                    step: {
                        id: 'load',
                        text: 'Load **Action Nodes** (seed 1), a small village. Press **Do it**: it loads the village for you.',
                        run: (ctx) => ctx.loadPreset(VILLAGE.game, VILLAGE.seed),
                        // The world turns Loop mode on when it has loaded; before that, a click on a card acts at once.
                        done: async (ctx) => ctx.rulesLoadedSinceStep() && ctx.loopMode() && ctx.isPresetLoaded(VILLAGE.game, VILLAGE.seed),
                        doneTimeoutMs: 30000,
                    },
                },
                {
                    step: {
                        id: 'open-graph',
                        text: 'Open the **Region Graph** tab. Each card is one action, with its price. **???** is an action you have not discovered yet.',
                        actions: [{ activate: GRAPH }],
                        done: (ctx) => ctx.isPanelShowing(GRAPH) && ctx.exists(card('train')),
                    },
                },
                {
                    step: {
                        id: 'plan-train',
                        text: 'Click the card **Train**. It joins the plan; nothing has happened yet.',
                        actions: [{ click: card('train') }],
                        done: (ctx) => planned(ctx, 'train') === 1,
                    },
                },
                {
                    step: {
                        id: 'run-train',
                        text: 'Open the **Loops** tab. Your plan is there, with the mana you have for this loop. Press **Start** and watch it run.',
                        actions: [{ click: runButton('Start') }],
                        done: ran,
                        doneTimeoutMs: RUN_TIMEOUT_MS,
                    },
                },
            ],
        },
        {
            id: 'one-thing-more',
            title: 'The same loop, with one thing more',
            blocks: [
                {
                    step: {
                        id: 'plan-boulder',
                        text: 'Back in the **Region Graph**, training has shown what it leads to: **Move the Boulder**. Click it to add it to the plan.',
                        actions: [{ click: card('move-the-boulder') }],
                        done: (ctx) => planned(ctx, 'train') === 1 && planned(ctx, 'move-the-boulder') === 1,
                    },
                },
                {
                    step: {
                        id: 'run-boulder',
                        text: 'In **Loops**, press **Restart**. A new loop begins with all its mana and runs the whole plan: Train, then the boulder. Under the boulder is a Strength Boost.',
                        actions: [{ click: runButton('Restart') }],
                        done: (ctx) => ran(ctx) && isChecked(ctx, 'Move the Boulder'),
                        doneTimeoutMs: RUN_TIMEOUT_MS,
                    },
                },
            ],
        },
        {
            id: 'another-plan',
            title: 'A different plan',
            blocks: [
                {
                    step: {
                        id: 'clear-queue',
                        text: 'Press **Clear Queue**. The plan is empty and a new loop begins. What you did is undone, but you keep the Strength Boost and everything you discovered.',
                        actions: [{ click: { ...LOOPS, selector: '#loop-ui-clear-queue' } }],
                        done: (ctx) => Object.keys(NODES).every((id) => planned(ctx, id) === 0) && ctx.exists(runButton('Start')),
                    },
                },
                {
                    step: {
                        id: 'run-chores',
                        text: 'In the **Region Graph**, click **Do Chores** twice: it earns gold, and may be done twice in a loop. Then press **Start** in **Loops**.',
                        actions: [{ click: card('do-chores') }, { click: card('do-chores') }, { click: runButton('Start') }],
                        done: (ctx) => planned(ctx, 'do-chores') === 2 && ran(ctx),
                        doneTimeoutMs: RUN_TIMEOUT_MS,
                    },
                },
                {
                    step: {
                        id: 'run-bribe',
                        text: 'The chores have shown **Bribe the Guard**. Click it, then press **Restart**.',
                        actions: [{ click: card('bribe-the-guard') }, { click: runButton('Restart') }],
                        done: (ctx) => planned(ctx, 'bribe-the-guard') === 1 && ran(ctx),
                        doneTimeoutMs: RUN_TIMEOUT_MS,
                    },
                },
                {
                    step: {
                        id: 'run-locker',
                        text: 'Now you know what the guard was hiding: **Guard\'s Locker**. Click it and press **Restart** once more. The locker holds Pocket Money.',
                        actions: [{ click: card('guards-locker') }, { click: runButton('Restart') }],
                        done: (ctx) => ran(ctx) && isChecked(ctx, 'Guard\'s Locker'),
                        doneTimeoutMs: RUN_TIMEOUT_MS,
                    },
                },
            ],
        },
    ],
    outro: {
        title: 'At the end',
        blocks: [{ prose: 'That is the whole idea: try, learn, plan again. One action is left, **Leave the Village**. If you like, find a loop that reaches it. The [Action Nodes guide](../modules/actionNodes.md) has more, and the links to the time loop cases.' }],
    },
});

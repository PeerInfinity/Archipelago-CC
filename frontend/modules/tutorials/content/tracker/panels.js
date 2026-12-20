/**
 * Tracking: one short tutorial per tracker panel (catalogue "Tracker (ALTTP)
 * — own tutorials"). Each loads A Link to the Past seed 1 fresh, then shows
 * its panel. In progress: each walk row measures `firstFailingStep`.
 * Shape: ../../tutorialShape.js.
 *
 * ⛔ Imports only content (the guide generator imports it in node).
 */
import { ALTTP, addItem, isChecked, loadAlttp } from '../steps/tracker.js';
import { CLIENT } from '../steps/multiworld.js';

const PATH = { panel: 'pathAnalyzerPanel' };
const GRAPH = { panel: 'regionGraphPanel' };
const DUNGEONS = { panel: 'dungeonsPanel' };
const HELPERS = { panel: 'helpersPanel' };
const CHECKLIST = { panel: 'spoilerChecklistPanel' };
const MODULES = { panel: 'modulesPanel' };
const CM6 = { panel: 'editorCodeMirror6Panel' };
const EDITOR = { panel: 'editorPanel' };

const intro = (what) => [
    { prose: what },
    { prose: `It uses an exported seed of *${ALTTP.title}*, loaded fresh; the *Track a game* tutorial covers the basics.` },
];

const tracker = ({ id, title, summary, intro: introText, sections, outro = null, firstFailingStep = null, covers }) => Object.freeze({
    id,
    title,
    summary,
    track: 'tracker',
    status: 'in-progress',
    firstFailingStep,
    ...(covers ? { covers } : {}),
    doc: null,
    intro: intro(introText),
    sections: [{ id: 'load', title: 'Load the game', blocks: loadAlttp() }, ...sections],
    outro,
});

/** Tick (or untick) a module in the Modules panel; the box is left alone when it is already that way. */
const moduleBox = (moduleId, on) => ({
    click: {
        ...MODULES,
        selector: `.module-entry[data-module-id="${moduleId}"] .module-controls input[type="checkbox"]${on ? ':not(:checked)' : ':checked'}`,
        optional: true,
    },
});

// ── Path Analyzer ────────────────────────────────────────────────────────

const pathInput = { ...PATH, selector: '[data-testid="path-analyzer-region-input"]' };
const pathResults = { ...PATH, selector: '.path-analysis-results' };

export const TRACKER_PATH_ANALYZER = tracker({
    id: 'tracker-path-analyzer',
    title: 'Tracking: why can\'t I get there?',
    summary: 'Ask the Path Analyzer how to reach a region, and which items each way needs.',
    intro: 'The **Path Analyzer** finds the ways into a region from where you are, and what each way needs — the answer to "what am I missing?".',
    sections: [{
        id: 'analyze',
        title: 'Analyze a path',
        blocks: [
            {
                step: {
                    id: 'region',
                    text: 'Open the **Path Analyzer** tab and type **Death Mountain** as the target region.',
                    actions: [{ fill: { ...pathInput, value: 'Death Mountain' } }],
                    done: (ctx) => ctx.query(pathInput)?.value === 'Death Mountain',
                },
            },
            {
                step: {
                    id: 'analyze',
                    text: 'Press **Analyze Paths**. The result lists the paths in and the requirements along them — here, lifting the rock at the Death Mountain entrance, or the Flute.',
                    actions: [{ click: { ...PATH, selector: '[data-testid="path-analyzer-analyze-button"]' } }],
                    done: (ctx) => ctx.text(pathResults).includes('Analysis complete!'),
                    failed: (ctx) => ctx.text({ ...PATH, selector: '.path-analysis-results .error-message' }),
                    doneTimeoutMs: 60000,
                },
            },
            { prose: 'Each region in the **Regions** panel has its own **Analyze Paths** button, which does the same for that region.' },
        ],
    }],
});

// ── Region Graph ─────────────────────────────────────────────────────────

const goTo = { ...GRAPH, selector: 'details.rg-pick' };
const graphLocation = "Blind's Hideout - Left";

export const TRACKER_REGION_GRAPH = tracker({
    id: 'tracker-region-graph',
    title: 'Tracking: the Region Graph',
    summary: 'Track a game on the Region Graph: regions coloured by reachability, clicked to move, check and show.',
    intro: 'The **Region Graph** draws the game as regions joined by exits, coloured by what you can reach; each region shows its counts of checked, reachable and unreachable locations.',
    sections: [{
        id: 'graph',
        title: 'The graph',
        blocks: [
            {
                step: {
                    id: 'open-graph',
                    text: 'Open the **Region Graph** tab. Drag to pan, scroll to zoom; the player is the marker on the start region.',
                    actions: [{ activate: GRAPH }],
                    done: (ctx) => ctx.isPanelShowing(GRAPH) && ctx.exists({ ...GRAPH, selector: 'canvas' }),
                },
            },
            {
                step: {
                    id: 'open-click-strip',
                    text: 'The **On click** strip at the top says what a click does: on a region, extend the path to it and show it in the Regions panel; on a location, check it. Unfold it with **▸** to choose; **⏸** turns every click action off.',
                    actions: [{ click: { ...GRAPH, selector: '.click-actions-strip[data-expanded="false"] .click-actions-strip-toggle', optional: true } }],
                    done: (ctx) => ctx.query({ ...GRAPH, selector: '.click-actions-strip-body' })?.style?.display === 'block',
                },
            },
            {
                step: {
                    id: 'open-controls',
                    text: 'Press **+** beside *Controls* for the graph\'s own settings: the view, the layout, and which locations it draws.',
                    actions: [{ click: { ...GRAPH, selector: '#controlsHeader', optional: true } }],
                    done: (ctx) => ctx.text({ ...GRAPH, selector: '#toggleControls' }) === '−',
                },
            },
            {
                step: {
                    id: 'open-go-to',
                    text: 'Unfold **Go to**: it picks a region or a location by name and does what clicking its node does — handy when a node is hard to find.',
                    actions: [{ click: { ...GRAPH, selector: 'details.rg-pick:not([open]) > summary', optional: true } }],
                    done: (ctx) => ctx.query(goTo)?.open === true,
                },
            },
            {
                step: {
                    id: 'go-to-region',
                    text: 'Choose the region **Blinds Hideout**: the player moves there, and the Regions panel shows it.',
                    actions: [{ fill: { ...GRAPH, selector: 'input.rg-pick-region', value: 'Blinds Hideout' } }],
                    done: (ctx) => ctx.text({ ...GRAPH, selector: '.rg-pick-status' }) === 'Went to region Blinds Hideout.',
                },
            },
            {
                step: {
                    id: 'go-to-location',
                    text: `Back on the **Region Graph**, choose the location **${graphLocation}**: it is checked, as a click on its node would, and the region's counts change.`,
                    actions: [{ fill: { ...GRAPH, selector: 'input.rg-pick-location', value: graphLocation } }],
                    done: (ctx) => isChecked(ctx, graphLocation),
                },
            },
            {
                step: {
                    id: 'fold-go-to',
                    text: 'Fold **Go to** and the controls again.',
                    actions: [
                        { click: { ...GRAPH, selector: 'details.rg-pick[open] > summary', optional: true } },
                        { click: { ...GRAPH, selector: '#controlsHeader' } },
                    ],
                    done: (ctx) => ctx.query(goTo)?.open === false && ctx.text({ ...GRAPH, selector: '#toggleControls' }) === '+',
                },
            },
        ],
    }],
});

// ── Dungeons ─────────────────────────────────────────────────────────────

const eastern = { ...DUNGEONS, selector: '.region-block[data-dungeon="Eastern Palace"]' };

export const TRACKER_DUNGEONS = tracker({
    id: 'tracker-dungeons',
    title: 'Tracking: dungeons',
    summary: 'See a dungeon\'s regions and boss in the Dungeons panel.',
    intro: 'The **Dungeons** panel groups a game\'s regions by dungeon, with its bosses.',
    sections: [{
        id: 'dungeon',
        title: 'A dungeon',
        blocks: [
            {
                step: {
                    id: 'search',
                    text: 'Open the **Dungeons** tab and type **Eastern** in the search box.',
                    actions: [{ fill: { ...DUNGEONS, selector: '#dungeon-search', value: 'Eastern' } }],
                    done: (ctx) => ctx.exists(eastern),
                },
            },
            {
                step: {
                    id: 'unfold',
                    text: 'Click **Eastern Palace** to unfold it: its regions, and its boss. A region links to the Regions panel.',
                    actions: [{ click: { ...DUNGEONS, selector: '.region-block[data-dungeon="Eastern Palace"].collapsed .region-header', optional: true } }],
                    done: (ctx) => ctx.query(eastern)?.classList.contains('expanded') === true,
                },
            },
            {
                step: {
                    id: 'clear',
                    text: 'Clear the search box.',
                    actions: [{ fill: { ...DUNGEONS, selector: '#dungeon-search', value: '' } }],
                    done: (ctx) => ctx.query({ ...DUNGEONS, selector: '#dungeon-search' })?.value === '',
                },
            },
        ],
    }],
});

// ── Helpers ──────────────────────────────────────────────────────────────

const liftRocks = { ...HELPERS, selector: '.region-block[data-helper="can_lift_rocks"] .region-status' };

export const TRACKER_HELPERS = tracker({
    id: 'tracker-helpers',
    title: 'Tracking: helpers',
    summary: 'Watch a game\'s helper rules — "can lift rocks" and the like — turn true as you collect items.',
    intro: 'A game\'s logic is built from **helpers**: named rules such as *can lift rocks*, used by many locations and exits. The **Helpers** panel shows each one\'s current answer.',
    sections: [{
        id: 'helper',
        title: 'A helper',
        blocks: [
            {
                step: {
                    id: 'search',
                    text: 'Open the **Helpers** tab and type **can_lift_rocks**: it is *false* — you have no gloves.',
                    actions: [{ fill: { ...HELPERS, selector: '#helper-search', value: 'can_lift_rocks' } }],
                    done: (ctx) => ctx.text(liftRocks) === 'false',
                },
            },
            ...addItem('glove', 'Progressive Glove', 'the first one is the Power Glove'),
            {
                step: {
                    id: 'true-now',
                    text: 'Back in **Helpers**, **can_lift_rocks** is *true* now — and every rule that uses it has changed with it.',
                    actions: [{ activate: HELPERS }],
                    done: (ctx) => ctx.text(liftRocks) === 'true',
                },
            },
            {
                step: {
                    id: 'clear',
                    text: 'Clear the search box.',
                    actions: [{ fill: { ...HELPERS, selector: '#helper-search', value: '' } }],
                    done: (ctx) => ctx.query({ ...HELPERS, selector: '#helper-search' })?.value === '',
                },
            },
        ],
    }],
});

// ── Spoiler Checklist ────────────────────────────────────────────────────

const checklistLocation = "Blind's Hideout - Left";

export const TRACKER_SPOILER_CHECKLIST = tracker({
    id: 'tracker-spoiler-checklist',
    title: 'Tracking: the Spoiler Checklist',
    summary: 'Follow a seed\'s spoiler sphere by sphere, and see which item each location holds.',
    intro: 'The **Spoiler Checklist** lists a seed\'s locations in the order its spoiler log solves them — sphere by sphere — with the item each one holds. It spoils the seed, by design.',
    sections: [{
        id: 'checklist',
        title: 'The checklist',
        blocks: [
            {
                step: {
                    id: 'open',
                    text: 'Open the **Spoiler Checklist** tab: the current sphere is highlighted; later ones are what you cannot reach yet.',
                    actions: [{ activate: CHECKLIST }],
                    done: (ctx) => ctx.exists({ ...CHECKLIST, selector: '.sphere-section' }),
                },
            },
            {
                step: {
                    id: 'check',
                    text: `Click **${checklistLocation}** (it holds the Flute) to check it: the Flute is yours, and what it opens moves up.`,
                    actions: [{ click: { ...CHECKLIST, selector: '.location-row .location-name', text: checklistLocation } }],
                    done: (ctx) => isChecked(ctx, checklistLocation),
                },
            },
            { prose: '**Simulate received items** gives you each checked location\'s item, as a single-player game would; **Sync Now** brings the checklist up to date with checks made elsewhere.' },
        ],
    }],
});

// ── Checking reachable locations automatically (the Playback Bot) ────────

const BOT = { panel: 'playbackBotPanel' };
const botSource = { ...BOT, selector: '.playback-bot .playback-bot-target-source select' };
const botPlay = { ...BOT, selector: '.playback-bot .playback-control-bar-button-play' };
const botStop = { ...BOT, selector: '.playback-bot .playback-control-bar-button-stop' };
const botStatus = { ...BOT, selector: '.playback-bot .playback-bot-status' };
const checksLine = { ...CLIENT, selector: '#console-checks-line' };
const QL = { panel: 'quickLaunchPanel' };
const miniToggle = (row) => ({ ...QL, selector: `.ql-mini-row[data-mini="${row}"] .ql-mini-toggle` });
const CHECKS_PANEL = { panel: 'checksPanel' };
const checksPanelLine = { ...CHECKS_PANEL, selector: '.checks-panel-content' };
const botRoot = { ...BOT, selector: '.playback-bot-panel' };
const botMiniChecks = { ...BOT, selector: '.pb-mini-checks' };
const botExpand = { ...BOT, selector: '.pb-mini-expand' };
const isBotMini = (ctx) => ctx.query(botRoot)?.classList.contains('pb-mini') === true;

export const TRACKER_TIMER = tracker({
    id: 'tracker-timer',
    covers: ['checksPanel'],
    title: 'Tracking: check reachable locations automatically',
    summary: 'Let the Playback Bot check every reachable location by itself; keep it and the count in the mini row.',
    intro: 'The **Playback Bot** can check reachable locations by itself — a game that plays itself, for testing or for watching the logic unfold. Set it to **any reachable location** and it checks what is reachable now, then goes on as more opens. The **Console** counts the checks.',
    sections: [
        {
            id: 'bot',
            title: 'Any reachable location',
            blocks: [
                {
                    step: {
                        id: 'source',
                        text: 'Open the **Playback Bot** tab and set **Check next** to **Any reachable location**.',
                        actions: [{ select: { ...botSource, value: 'reachable' } }],
                        done: (ctx) => ctx.query(botSource)?.value === 'reachable',
                    },
                },
                {
                    step: {
                        id: 'play',
                        text: 'Press **▶** (Play): the bot checks one reachable location after another, at its **Speed** (tick **Instant** to check them all at once). The **Console**\'s *Checked* count goes up; **▶|** (Step) checks a single one instead.',
                        actions: [{ click: botPlay }],
                        done: (ctx) => /^Checked: [1-9]/.test(ctx.text(checksLine)),
                        doneTimeoutMs: 60000,
                    },
                },
                {
                    step: {
                        id: 'stop',
                        text: 'Press **⏹** (Stop). (Offline, the bot also stops by itself once nothing more is reachable; connected to a server, it waits for the next item.)',
                        actions: [{ click: botStop }],
                        done: (ctx) => /^(stopped|finished)/.test(ctx.text(botStatus)),
                    },
                },
                {
                    step: {
                        id: 'back',
                        text: 'Set **Check next** back to **Sphere log, in order**, the bot\'s usual way of playing.',
                        actions: [{ select: { ...botSource, value: 'sphere' } }],
                        done: (ctx) => ctx.query(botSource)?.value === 'sphere',
                    },
                },
            ],
        },
        {
            id: 'mini',
            title: 'In the mini row',
            blocks: [
                { prose: 'The bot and the *Checked* count can also sit in a thin **mini row** above the middle column, so they stay in view whatever tab is in front. The **Quick Launch** panel\'s **Mini panels** section switches them.' },
                {
                    step: {
                        id: 'checks-on',
                        text: 'In **Quick Launch → Mini panels**, press **Turn on** beside **Checks**: the *Checked* line appears in a row of its own above the middle column.',
                        actions: [{ click: miniToggle('checks') }],
                        done: (ctx) => /^Checked: /.test(ctx.text(checksPanelLine)),
                    },
                },
                {
                    step: {
                        id: 'bot-mini',
                        text: 'Press **Make mini** beside **Playback Bot**: the bot shrinks to its buttons and status line in the mini row, and the *Checked* line moves in beside them.',
                        actions: [{ click: miniToggle('bot') }],
                        done: (ctx) => isBotMini(ctx) && /^Checked: /.test(ctx.text(botMiniChecks)) && !ctx.query(CHECKS_PANEL),
                    },
                },
                {
                    step: {
                        id: 'expand',
                        text: 'Press **⤢** at the end of the bot\'s mini row: it is the full panel again, and *Checked* is back in a row of its own.',
                        actions: [{ click: botExpand }],
                        done: (ctx) => !isBotMini(ctx) && /^Checked: /.test(ctx.text(checksPanelLine)),
                    },
                },
                {
                    step: {
                        id: 'checks-off',
                        text: 'Press **Turn off** beside **Checks**: the mini row is gone.',
                        actions: [{ click: miniToggle('checks') }],
                        done: (ctx) => !ctx.query(CHECKS_PANEL),
                    },
                },
            ],
        },
    ],
});

// ── The Editor ───────────────────────────────────────────────────────────

const cmSource = { ...CM6, selector: '.editor-controls select' };
const EDITOR_MODULE = 'editor';

export const TRACKER_EDITOR = tracker({
    id: 'tracker-editor',
    covers: ['editorPanel'],
    title: 'Tracking: the rules in the Editor',
    summary: 'Read the loaded game\'s rules JSON — and other data — in the Editor.',
    intro: 'The **Editor** shows the loaded game\'s logic as JSON — the `rules.json` the tracker reads — and other data: the latest state snapshot, the static data, the command queue.',
    sections: [
        {
            id: 'editor',
            title: 'The rules',
            blocks: [
                {
                    step: {
                        id: 'rules',
                        text: 'Open the **Editor** tab and choose **Active Rules JSON** in its drop-down: the whole file, with its regions, items, locations and rules.',
                        actions: [{ select: { ...cmSource, value: 'rules' } }],
                        done: (ctx) => ctx.text({ ...CM6, selector: '.cm-content' }).includes('"regions"'),
                        doneTimeoutMs: 30000,
                    },
                },
                {
                    step: {
                        id: 'fold',
                        text: 'Press **Fold All** to see only the top-level keys; **Unfold All** opens them again.',
                        actions: [{ click: { ...CM6, selector: '.editor-controls button', text: 'Fold All' } }],
                        done: (ctx) => ctx.exists({ ...CM6, selector: '.cm-foldPlaceholder' }),
                    },
                },
                {
                    step: {
                        id: 'snapshot',
                        text: 'Choose **Latest Snapshot** instead: the current state — inventory, checked locations, reachable regions.',
                        actions: [{ select: { ...cmSource, value: 'latestSnapshot' } }],
                        done: (ctx) => ctx.query(cmSource)?.value === 'latestSnapshot',
                    },
                },
            ],
        },
        {
            id: 'plain',
            title: 'The plain editor',
            blocks: [
                {
                    step: {
                        id: 'enable-plain',
                        text: 'There is also a plain-text **Editor**, for very large files. Open the **Modules** tab and tick **Editor** to open it.',
                        actions: [moduleBox(EDITOR_MODULE, true)],
                        done: (ctx) => ctx.exists({ ...EDITOR, selector: 'textarea.editor-textarea' }),
                    },
                },
                {
                    step: {
                        id: 'disable-plain',
                        text: 'Untick **Editor** in the **Modules** tab to close it again.',
                        actions: [moduleBox(EDITOR_MODULE, false)],
                        done: (ctx) => !ctx.query(EDITOR),
                    },
                },
            ],
        },
    ],
});


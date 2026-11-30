/**
 * Feature check: The Same Monday played to Victory by the Playback Bot, the mystery page solving its question
 * (AN-MYST-2; ⚖ Robert 2026-11-26 Q6 "Load + bot plays to Victory": "Load the preset in Loop mode with the mystery
 * page beside it, start the Playback Bot, and watch it take visits over 3 loops while papers arrive in the page. The
 * page's visible solver links the evidence when the papers allow, the question location checks, and the goal is
 * reached." Q4 "Visible, with controls").
 *
 * The world is an ActionNodes world linked to a mystery case: the visits are its nodes, the papers its items, and its
 * goal is the case's question, a location only the page's solve checks. The Playback Bot plays the visits in Loop mode
 * and, once the question's papers are held, asks the page's own careful reader for it by name; the reader plays it
 * VISIBLY (the `botSolvePace` setting at its default, set here for the session), with its cursor, captions and speed
 * strip; its solved question is the check that holds Victory.
 *
 * ⛔ What is read: the page's own word that it started (`window.__ap.first`), the papers the host sends it
 * (`mystery:state`), the bot's request and the page's status (`mystery:autoSolve`, `mystery:autoSolveStatus`), the
 * page's `mystery:questionSolved`, the Playback Bot's status line and the app's inventory. No question, paper, visit or
 * count is named here: the question is whatever the bot asks for.
 * ⛔ Imports only content files.
 */

const GAME = 'action_nodes_same_monday';
const PANEL = Object.freeze({ panel: 'mysteryPanel' });
const PAGE = Object.freeze({ ...PANEL, frame: 'iframe', selector: 'body' });
const LOOPS = Object.freeze({ panel: 'loopsPanel' });
const BOT = Object.freeze({ panel: 'playbackBotPanel' });
const botStatus = { ...BOT, selector: '.playback-bot .playback-bot-status' };
const botPlay = { ...BOT, selector: '.playback-bot .playback-control-bar-button-play' };
const loopToggle = { ...LOOPS, selector: '#loop-ui-toggle-loop-mode' };
const PACE_SETTING = 'moduleSettings.mysteryArchipelago.botSolvePace';

/** The game page's window, once the panel has framed it. */
const pageWindow = (ctx) => ctx.query(PAGE)?.ownerDocument?.defaultView ?? null;
/** The page's own bridge state (`window.__ap`): set once the page has started on a state from the host. */
const pageBridge = (ctx) => pageWindow(ctx)?.__ap ?? null;
const botFinished = (ctx) => ctx.text(botStatus).startsWith('finished');
const botError = (ctx) => {
    const status = ctx.text(botStatus);
    return status.startsWith('error') || /the mystery page failed/.test(status) ? `the Playback Bot says "${status}"` : null;
};

function steps() {
    // What the bus has carried since the bot started, in order, and the listeners' undo.
    const seen = { order: [], papers: [], asks: [], statuses: [], solved: [] };
    let unsubscribe = null;
    const listen = (ctx) => {
        unsubscribe?.();
        for (const k of Object.keys(seen)) seen[k] = [];
        const handlers = {
            'mystery:state': (d) => { seen.papers.push((d?.papers ?? []).length); },
            'mystery:autoSolve': (d) => { if (d?.question) { seen.asks.push(d); seen.order.push('ask'); } },
            'mystery:autoSolveStatus': (d) => { seen.statuses.push(d); },
            'mystery:questionSolved': (d) => { seen.solved.push(d); seen.order.push('solved'); },
        };
        for (const [event, handler] of Object.entries(handlers)) ctx.eventBus.subscribe(event, handler, 'tutorials');
        unsubscribe = () => { for (const [event, handler] of Object.entries(handlers)) ctx.eventBus.unsubscribe?.(event, handler, 'tutorials'); };
    };
    /** A questionSolved before the bot asked comes from a timeline saved on this device by an earlier run. */
    const solvedBeforeAsked = () => seen.order.indexOf('solved') >= 0
        && (seen.order.indexOf('ask') < 0 || seen.order.indexOf('solved') < seen.order.indexOf('ask'));
    const STALE = 'the page sent the question solved before the bot asked for it: this device holds a timeline saved by an '
        + 'earlier run (answer OK to the page\'s "new room?" question, or clear this site\'s saved data, and start again)';
    return [
        {
            step: {
                id: 'load',
                text: `Load **The Same Monday**: open the page with \`?game=${GAME}&seed=1\`. **Do it** loads it for you. It is an ActionNodes world: each of its nodes is a visit of the mystery case, each paper a visit finds is an item, and its goal is the case's question.`,
                run: async (ctx) => {
                    // The pace this check shows: the page's reader at its visible default (session-only; restored after).
                    await ctx.setSetting(PACE_SETTING, 'visible');
                    await ctx.loadPreset(GAME, 1);
                },
                done: async (ctx) => ctx.rulesLoadedSinceStep() && ctx.isPresetLoaded(GAME, 1),
                doneTimeoutMs: 30000,
            },
        },
        {
            step: {
                id: 'loop-mode',
                text: 'Open the **Loops** tab: the world comes up in **Loop mode**, a day of a few hours per loop. A visit costs hours; when the day runs out, the loop resets to Monday morning, with the papers kept.',
                actions: [{ activate: LOOPS }, { click: { ...LOOPS, selector: '#loop-ui-generate-costs-inline', optional: true } }],
                done: (ctx) => ctx.text(loopToggle) === 'Exit Loop Mode' && !ctx.exists({ ...LOOPS, selector: '#loop-ui-generate-costs-inline' }),
                doneTimeoutMs: 20000,
            },
        },
        {
            step: {
                id: 'open-page',
                text: 'Open the **Mystery Game** tab beside it (Quick Launch lists it, under *Non-procgen Games*). The case opens on day 1 with no papers yet: the app answers the page itself, with no server. If the page asks whether this is a new room, a timeline from an earlier run is saved on this device: **OK** starts a fresh one.',
                actions: [{ activate: PANEL }],
                done: (ctx) => {
                    const first = pageBridge(ctx)?.first;
                    return typeof first?.game === 'string' && first.game.startsWith('offline:');
                },
                doneTimeoutMs: 60000,
            },
        },
        {
            step: {
                id: 'bot-plays',
                text: 'Open the **Playback Bot** tab and press **▶** (Play), then come back to the **Mystery Game** tab. The bot plans each loop itself: it makes the visits it can, and each paper a visit finds arrives in the page ("A paper has come"). When the papers the question needs are held, the bot asks the page\'s own **careful reader** to solve it: watch its cursor and captions link the evidence on the timeline.',
                run: (ctx) => listen(ctx),
                actions: [{ activate: BOT }, { click: botPlay }, { activate: PANEL }],
                done: (ctx) => {
                    if (solvedBeforeAsked()) throw new Error(STALE);
                    const err = botError(ctx);
                    if (err) throw new Error(err);
                    // The bot has asked for a question by name, at the visible pace, and the page's reader is at it.
                    return seen.asks.some((a) => a.instant !== true)
                        && seen.statuses.some((st) => st.state === 'running' && st.question === seen.asks.at(-1).question);
                },
                doneTimeoutMs: 180000,
            },
        },
        {
            step: {
                id: 'victory',
                text: 'The reader answers the question: the page sends it solved, which is the check of the question\'s location in the app, and that location holds **Victory**. The bot stops by itself ("finished") once the goal is done.',
                actions: [{ activate: PANEL }],
                done: (ctx) => {
                    if (solvedBeforeAsked()) throw new Error(STALE);
                    const err = botError(ctx);
                    if (err) throw new Error(err);
                    const failed = seen.statuses.find((st) => st.state === 'failed');
                    if (failed) throw new Error(`the careful reader failed: ${JSON.stringify(failed.failed ?? failed)}`);
                    const asked = seen.asks.at(-1)?.question;
                    const ok = !!asked && seen.solved.some((x) => x.questionId === asked)
                        && Number(ctx.snapshot()?.inventory?.Victory ?? 0) > 0 && botFinished(ctx);
                    if (ok) { unsubscribe?.(); unsubscribe = null; }
                    return ok;
                },
                doneTimeoutMs: 180000,
            },
        },
    ];
}

export const CHECK_AN_MYSTERY_SAME_MONDAY = Object.freeze({
    id: 'an-mystery-same-monday',
    title: 'Mystery in ActionNodes: The Same Monday, played to Victory by the bot and the page',
    summary: 'Load The Same Monday in Loop mode with the mystery page beside it, start the Playback Bot, and watch it make the visits over its loops while the papers arrive in the page; then the page\'s own careful reader solves the question, visibly, and that check is Victory.',
    status: 'ready',
    doc: null,
    intro: [
        { prose: 'In an ActionNodes world linked to a mystery case, the visits are played in the world and the question is solved in the mystery page: the papers come from the visits, and the question\'s location is checked only when the page solves it. The Playback Bot plays the visits and asks the page\'s own solver for the question once its papers are held.' },
    ],
    sections: [
        { id: 'play', title: 'Load, play, and solve', blocks: steps() },
    ],
    outro: null,
});

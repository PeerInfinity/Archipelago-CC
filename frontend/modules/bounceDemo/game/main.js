/**
 * Bounce Demo game page.
 *
 * The page OWNS `window.__swfBridge.configure/pollItems` (the game
 * side of the flashSubstrate contract); the host bridge injects
 * `sendLocation` when embedded in an iframe. Standalone (opened
 * directly in a tab, window === window.parent) the dev harness plays
 * host: fake configure/pollItems drivers + logged outward calls — so
 * the page is host-naive and embedding is a swap, not a migration.
 *
 * Outward calls the game makes:
 *  - __swfBridge.sendLocation(pickupId) — pickup landed (the bridge
 *    maps pickupId -> AP location name via the region's ap_locations).
 *  - __swfBridge.sendExit(portalId, side) — portal landed. NOTE: a
 *    bridge extension; the real flash bridge doesn't implement it yet
 *    (documented embed-time work: dispatch user:regionMove).
 *  - __swfBridge.setPlayClock(running, {gameSeconds}) — the seconds played on this visit (playClock.js).
 *
 * Auto-start: the loop runs from page load (capability start:'auto').
 */

import { resolvePhysicsStamp } from '../physics.js';
import { createGameSession } from '../gameCore.js';
import { createBotDriver } from '../botDriver.js';
import { createPlayClock } from '../playClock.js';
import { renderFrame } from './render.js';
import { installDevHarness } from './devBridge.js';
import {
    installTouchControls, resolveTouchOverride,
} from '../../shared/touchInput.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

let session = null;
let portalSides = {};   // portal id -> grid side (from params.sidePortals)
let backExitSide = null; // the entrance side (the region's back exit)
// What falling off the level bottom does (params.fallBehavior):
//   'current'  — respawn at this level's entrance (default)
//   'previous' — exit to the previous region via the back exit
//   'start'    — reserved (return to the starting region; v2)
// Routing never depends on this: every non-start region carries a
// real back portal in its geometry.
let fallBehavior = 'current';
let physicsProfileId = 'experimental'; // from params.physics?.profile (debug surface)
let fellExitSent = false; // one fall exit per configure (no double moves)
let lastItems = [];
let message = '';
let messageTimer = 0;
// declared before the bridge exists: configure() assigns it, and the
// standalone dev harness calls configure during module init (with the
// declaration further down, that call hit the TDZ and killed the page)
let frameMs = 1000 / 60;
const playClock = createPlayClock((running, stats) => window.__swfBridge?.setPlayClock?.(running, stats));

// Playback-bot driver (botDriver.js). Engaged via the optional
// __swfBridge.botWalkTo / botStop contract methods — the host bridge
// translates AP location/exit names to game-local goal ids before
// calling in. The driver synthesizes per-frame inputs that merge with
// (and never block) real keyboard input. Rebuilt per configure so its
// solver graph uses the region's resolved physics constants.
let botDriver = createBotDriver();

// gateStates getter for the driver's route planning: an OPEN
// non-target portal en route would exit the region mid-leg, so the
// driver avoids its host platform when an alternative exists.
function isPortalOpen(id) {
    return session ? session.gateStates.portals[id] !== false : true;
}

function setMessage(text) {
    message = text;
    messageTimer = 150;
}

// ── keyboard ────────────────────────────────────────────────────
const keys = { left: false, right: false };
const KEYMAP = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' };
window.addEventListener('keydown', (e) => {
    const dir = KEYMAP[e.key];
    if (!dir) return;
    keys[dir] = true;
    if (e.key.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
    const dir = KEYMAP[e.key];
    if (dir) keys[dir] = false;
});

// ── touch (input synthesis via the shared helper; plan §6) ──────
// Two zones split the whole panel: left half holds Left, right half
// holds Right — the same keys flags the keyboard sets (abilities
// already gate whether held input applies). Pointer-id tracked;
// shown on coarse pointers, ?touch=1, or a host params.touchControls
// override.
const touchFlags = {};
const TOUCH_ZONES = [
    {
        id: 'left', flag: 'left', label: '◀',
        hitTest: (nx) => nx < 0.5,
        css: { left: '1%', top: '1%', width: '48%', height: '98%' },
    },
    {
        id: 'right', flag: 'right', label: '▶',
        hitTest: (nx) => nx >= 0.5,
        css: { right: '1%', top: '1%', width: '48%', height: '98%' },
    },
];
const urlTouchOverride = resolveTouchOverride(window.location.search);
let touch = { visible: false, tracker: null, destroy() {} };
function installTouch(hostOverride) {
    touch.destroy();
    touch = installTouchControls({
        container: document.getElementById('gamewrap'),
        zones: TOUCH_ZONES,
        flags: touchFlags,
        override: hostOverride ?? urlTouchOverride,
    });
}
installTouch(null);

// ── game side of the __swfBridge contract ───────────────────────
const gameSide = {
    configure(config) {
        const params = config?.params ?? {};
        if (!params.bounceLevel) {
            console.warn('[bounce-game] configure without params.bounceLevel', config);
            return;
        }
        const sidePortals = params.sidePortals ?? {};
        portalSides = Object.fromEntries(
            Object.entries(sidePortals).map(([side, id]) => [id, side]));
        backExitSide = params.backExitSide ?? null;
        fallBehavior = params.fallBehavior ?? 'current';
        fellExitSent = false;
        // Physics profile stamp ({ profile, constants } on params;
        // absent = classic). The session, the bot driver's solver
        // graph, and the renderer all read the SAME resolved C — a
        // world plays under the constants its rules were derived with.
        const constants = resolvePhysicsStamp(params.physics);
        physicsProfileId = params.physics?.profile ?? 'experimental';
        frameMs = 1000 / (constants.TICK_HZ || 60);
        // Goal ids are region-local: a target from the previous region
        // is meaningless here. The host bridge re-sends botWalkTo for
        // this region (it holds the pending AP-name target) right
        // after configure. Rebuilding the driver also drops the old
        // region's cached graph.
        botDriver = createBotDriver({ constants });
        session = createGameSession(params.bounceLevel, { constants });
        // Pickups the host already has checked (region revisits) — by
        // their in-game ids; the bridge inverts ap_locations for us.
        session.seedCollected(config?.checkedLocations);
        session.setItems(lastItems);
        playClock.start(constants.TICK_HZ || 60);
        if (params.touchControls !== undefined) installTouch(!!params.touchControls);
        // Gate states start open (the session default). NOT carried
        // across configure like lastItems: ids are region-local, and
        // the bridge pushes this region's fresh states (when it has
        // gate_rules) in the same task as configure — no frame runs
        // in between.
        statusEl.textContent = `region: ${config.regionId ?? '?'} — level: `
            + `${params.bounceLevel.id} — arrows/A/D to move (when unlocked)`;
    },
    pollItems(received) {
        lastItems = Array.isArray(received) ? received : [];
        session?.setItems(lastItems);
    },
    /**
     * Rule-gated portals/pickups: the bridge evaluates the region's
     * authored gate rules against live inventory and pushes per-goal
     * booleans ({ portals: {id: bool}, pickups: {id: bool} },
     * true = open). The game never sees the rules — only the booleans.
     */
    setGateStates(states) {
        session?.setGateStates(states);
    },
    /** Restart the current level (collected checks persist). */
    reset() {
        session?.reset();
        setMessage('level reset');
    },
    /**
     * Playback bot: steer toward a game-local goal
     * ({ kind: 'pickup' | 'portal', id }). The driver re-plans on
     * every landing, so a mid-flight call engages cleanly.
     */
    botWalkTo(goal) {
        botDriver.setTarget(goal);
        if (goal?.id) setMessage(`bot: heading to ${goal.id}`);
    },
    /** The game is covered (`on`), or it isn't any more. */
    setStandStill(on) { still = on; },
    /** Playback bot: release synthesized inputs (keyboard untouched). */
    botStop() {
        botDriver.clearTarget();
    },
};
window.__swfBridge = Object.assign(window.__swfBridge ?? {}, gameSide);

// Test/debug surface (NOT part of the __swfBridge contract):
// check-bounce-embed.mjs reads this to assert that host-granted items
// actually reached the game (the bridge pollItems path), not just the
// host inventory.
window.__bounceDebug = () => ({
    items: [...lastItems],
    abilities: session ? { ...session.abilities } : null,
    collected: session ? [...session.collected] : null,
    gateStates: session ? session.gateStates : null,
    levelId: session?.level?.id ?? null,
    // ⛓ PRESET SIDECARS M3 — the portal → side map this page inverted from
    //   `params.sidePortals`: the play witness of an exit moved to another side.
    portalSides: { ...portalSides },
    backExitSide,
    fallBehavior,
    physicsProfile: physicsProfileId,
    botStatus: botDriver.getStatus(),
    touchVisible: touch.visible,
    touchFlags: { ...touchFlags },
    player: session ? {
        x: session.state.x,
        y: session.state.y,
        onGround: session.state.onGround ?? null,
    } : null,
});

// ── standalone dev harness ──────────────────────────────────────
if (window === window.parent) {
    installDevHarness(window.__swfBridge, document.getElementById('devpanel'));
}

// ── events out ──────────────────────────────────────────────────
function handleEvent(ev) {
    const bridge = window.__swfBridge;
    const botTarget = botDriver.getStatus().target;
    if (ev.type === 'pickup') {
        setMessage(`checked: ${ev.id}`);
        if (botTarget?.kind === 'pickup' && botTarget.id === ev.id) {
            botDriver.clearTarget(); // arrived — next walkTo comes from the bot
        }
        playClock.settle();
        bridge.sendLocation?.(ev.id);
    } else if (ev.type === 'lockedPickup' || ev.type === 'lockedPortal') {
        setMessage('locked — something is still missing');
    } else if (ev.type === 'exit') {
        const side = portalSides[ev.portalId] ?? null;
        setMessage(`exit ${ev.direction ?? '?'}${side ? ` (side ${side})` : ''}`);
        if (botTarget?.kind === 'portal' && botTarget.id === ev.portalId) {
            botDriver.clearTarget(); // region unloads; bridge re-targets after configure
        }
        playClock.settle();
        bridge.sendExit?.(ev.portalId, side);
    } else if (ev.type === 'fell') {
        botDriver.notifyFell();
        // gameCore auto-respawns at the entrance either way; in
        // 'previous' mode we additionally exit via the back side (one
        // shot per configure so a fall during the host round-trip
        // can't move twice).
        const how = ev.teleport ? 'teleported home' : 'fell';
        if (fallBehavior === 'previous' && backExitSide && !fellExitSent) {
            fellExitSent = true;
            setMessage(`${how}! back to the previous level`);
            playClock.settle();
            bridge.sendExit?.('__fall_back', backExitSide);
        } else {
            setMessage(`${how}! back to the entrance`);
        }
    }
}

// ── fixed-timestep loop (C.TICK_HZ logic, rAF render) ───────────
// classic runs 60Hz; the dj profile runs its native 20Hz — the
// constants are DJ-native px/tick, so the tick rate is part of the
// physics. frameMs follows the configured region's resolved profile
// (declared up top — configure assigns it during module init).
let acc = 0;
let last = performance.now();
let still = false; // covered: no tick, and no time to catch up afterwards
function frame(now) {
    if (still) last = now;
    acc = Math.min(acc + (now - last), 250); // clamp away tab-switch spirals
    last = now;
    while (acc >= frameMs) {
        acc -= frameMs;
        if (session) {
            playClock.step();
            // Bot input merges with (never blocks) the keyboard. The
            // driver sees the PREVIOUS tick's state, so it observes
            // each landing exactly once — its re-plan trigger.
            const bot = botDriver.nextInput(
                session.state, session.level, session.abilities, { isPortalOpen });
            for (const ev of session.tick({
                left: keys.left || !!touchFlags.left || !!bot?.left,
                right: keys.right || !!touchFlags.right || !!bot?.right,
            })) {
                handleEvent(ev);
            }
        }
        if (messageTimer > 0 && --messageTimer === 0) message = '';
    }
    if (session) renderFrame(ctx, session, { message });
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

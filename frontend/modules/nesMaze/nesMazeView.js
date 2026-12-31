/**
 * nesMazeView — the Maze panel's NES VIEW (slice S5; ⚖ the maintainer c62a4131, 2026-12-13, "View of maze, in S5"):
 * a maze world played as an NES ROM against the AP state, and a Build ROM button (⚖ 53308e3a Q2) that builds the
 * ROM in the browser for the loaded world, plays it, and offers the `.nes` as a download. The Maze panel
 * (`mazeRoom/mazeRoomUI.js`) shows it in place of its JS canvas when its setting `view` is 'nes'.
 *
 *   Build ROM   the loaded rules.json (`stateManager:rawJsonDataLoaded`, or getLastRawJsonData() for a panel
 *               opened later) → nesMazeRom.buildNesRom; a refusal is shown by name (room + feature); else the
 *               session starts and the download link is set (`<game>-<rom_id>.nes`)
 *   canvas      256×240, scaled, the emulator's frame buffer at 60 Hz (requestAnimationFrame, a fixed step)
 *   keys        only while the panel has the keyboard: arrows / WASD = the pad, Space or Z = A (the maze's wait),
 *               X = B, Enter = Start, Shift = Select. Standalone (`ownKeys`) the view listens on its own root; hosted
 *               by the Maze panel, the panel's key handler hands every key to `handleKey` and the JS engine gets none
 *   AP bridge   nesMazeSession: checks → `system:locationCheck` (as the maze's own keyboard play publishes them),
 *               EXIT_TAKEN → `user:regionMove`, answered from the app's answer (gameState's region afterwards), the
 *               AP snapshot (`stateManager:snapshotUpdated`) → the ring and loc_known
 *   Reset / Save state / Load state   spec §7 (nesMazeSession)
 *
 * `NesMazeView` is ONE self-contained component (its canvas, buttons, session and subscriptions; `destroy()`
 * releases them): no Golden Layout container, no panel of its own. It hands its host three elements (S6b):
 * `rootElement` the screen (the canvas, with the data-* mirrors), `controlsElement` the bar (Build ROM, Download .nes,
 * Pause, Reset, Save state, Load state) with the status and message lines, and `keysElement` the key help. The AP adapter reaches the
 * dispatcher through `getDispatcher` (the host panel's).
 */
import { createObstacleEventCollector } from '../mazeRoom/mazeObstacleEvents.js';
import { mazeObstacleMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { getLastRawJsonData } from '../stateManager/index.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import eventBus from '../../app/core/eventBus.js';
import { buildNesRom, fetchEngineRelease, NesRomRefusal } from './nesMazeRom.js';
import { createNesMazeSession } from './nesMazeSession.js';
import { PLACE_PREFIX } from '../nesRom/rememberedPlaces.js';

export const NES_W = 256;
export const NES_H = 240;
const FRAME_MS = 1000 / 60;
const STATE_NAMES = ['BOOTING', 'BOOT_WAIT', 'AWAIT_ARRIVAL', 'PLAYING', 'EXIT_PENDING', 'PARKED', 'MENU', 'VANILLA'];

/** Keyboard → NES pad buttons (KeyboardEvent.key, lower-cased for letters). */
export const NES_KEY_MAP = Object.freeze({
    ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
    w: 'UP', s: 'DOWN', a: 'LEFT', d: 'RIGHT',
    ' ': 'A', z: 'A', x: 'B', Enter: 'START', Shift: 'SELECT',
});
export const keyButton = (key) => NES_KEY_MAP[key] ?? NES_KEY_MAP[String(key).toLowerCase()] ?? null;

/** S21: what the ROM reports now is the doing of a walk's press: the walk's answer to it, or undefined when it has none. */
const askWalk = (view, what, data) => (view.session?.drive?.pressing === true ? view.walk?.[what]?.({ ...data }) : undefined);

/** S19: Load state in loop mode, a state saved in another room. */
export const otherRoomRefusal = (region) => `Not loaded: in loop mode you stay in the loop's room, and this state was saved in ${region}.`;

/** lab-nes-changed-rooms (⚖ the maintainer 2026-12-24, 70f7bc50), exactly these: a ROM with rooms changed in the maze lab, and one built before a change. */
export const HAS_CHANGES_TEXT = 'It has your changes from the maze lab.';
export const changedAfterText = (room) => `You changed "${room}" after this ROM was built. Press Build ROM to play it.`;

/**
 * ⛓ S21 (⚖ the maintainer 2026-12-21 5dddbe40 Q2, "Make them play the ROM"): AN AUTOMATIC WALK ON THE ROM. The host's walker
 * plans; the view presses (nesMazeDrive.js):
 *
 *   startWalk(walk) → the session's drive, or null with no console; endWalk(walk, keys): not when another one has begun since;
 *                   `keys`: the buttons that ended it, which the ROM hears now
 *   walk.check({ locationName, regionName }) / walk.move({ sourceRegion, targetRegion, exitName, crossing })
 *                   what a step of the walk set off, for the host to publish as its own walk's; `false` = the view publishes it
 *   walk.mayMove(move)
 *                   the walk's own answer to "may the player leave by this exit?"; undefined = the view asks the gate
 *   walk.gone()     the console was closed (a new world, a new ROM, the JS view): no press of it is answered any more
 *   whenReady(fn)   the drive's, with the frame loop on: a walk that needs its next press starts a paused console, as the press
 *                   itself closes the pause menu (⚖ the maintainer 2026-12-22 68f00246, "Go on by itself"). Nothing is said for it
 *   instant()       the press and what follows it, now, in frames nobody sees; the last one is drawn
 *
 * A region load inside `walk.move` is the console's news as any other: the host tells `follow` of it.
 */
export class NesMazeView {
    /**
     * `getPlace`: where the host's player is (their region and cell), or null. `getResetPlace`: where the host's own Reset
     * Player puts them; null, or a place in another region: their region's own entrance. Read in loop mode only.
     * @param {{ getDispatcher: () => object|null, getPlace?: () => ({ region: string, x: number, y: number }|null),
     *   getResetPlace?: () => ({ region: string, x: number, y: number }|null), ownKeys?: boolean,
     *   onCollected?: (name: string) => void, onBuilt?: () => void, isWalked?: () => boolean,
     *   withChanges?: (rules: object, player: string) => object,
     *   payStep?: (step: object) => { newLoop: boolean, fromLoop: boolean, lost?: boolean }, mayCross?: (move: object) => boolean, recorder?: object }} opts   S21: an obstacle's event was collected; a build ended;
     *   somebody walks for the player now, so Build ROM is off (`showBuildButton` after a change). S24: `payStep`, `mayCross`: the
     *   session's (`nesMazeSession.js`), answered by the host. `withChanges(rules, player)`: the rules to build from, a copy of
     *   the loaded ones with the rooms changed in the maze lab, or the same object when there are none. `recorder`: the list of the player's steps: the session's `noteInput`, `noteAnswer`,
     *   `startedOver` and `stateLoaded`; `check(name)`, a check was made; `opened()`, an obstacle's event was sent; `leave(move)`, before an exit's move is told; `rebuilt(at)`,
     *   the player's place in a new ROM, or null
     */
    constructor(opts = {}) {
        if (typeof opts.getDispatcher !== 'function') throw new Error('NesMazeView: needs getDispatcher()');
        this.getDispatcher = opts.getDispatcher;
        this.getPlace = opts.getPlace ?? (() => null);
        this.getResetPlace = opts.getResetPlace ?? (() => null);
        this.ownKeys = opts.ownKeys !== false;
        this.onCollected = opts.onCollected ?? null;
        this.onBuilt = opts.onBuilt ?? null;
        this.isWalked = opts.isWalked ?? (() => false);
        this.payStep = opts.payStep ?? null;
        this.mayCross = opts.mayCross ?? null;
        this.recorder = opts.recorder ?? null;
        this.withChanges = opts.withChanges ?? ((rules) => rules);
        this.changedRoom = null; // the room changed last since the rules of this ROM were taken
        this.lastRefusal = null;
        this.session = null;
        this.rom = null; // { bytes, built, fileName }
        this.release = null;
        this.rulesPayload = getLastRawJsonData();
        this.held = new Set();
        this.running = false; // the frame loop is on
        this.wanted = false; // it is to be on: started, and not paused by the player
        this.still = opts.standsStill === true; // the panel is covered: the loop waits, whoever starts it
        this.raf = null;
        this.lastTime = 0;
        this.acc = 0;
        this.saved = null;
        this.fb = null;
        this.downloadUrl = null;
        this.message = '';
        this.refusal = false;
        this.building = false;
        this.walk = null; // S21: the automatic walk that plays the console
        this.placeIsOld = false; // a world was loaded, and no region of it yet: the host's place is the old world's
        this._destroyed = false;
        this._unsubs = [];
        this._build();
        this._subscribe();
        this._renderStatus();
    }

    _btn(label, cls, fn, title) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.className = cls;
        if (title) b.title = title;
        b.addEventListener('click', fn);
        return b;
    }

    _build() {
        const root = document.createElement('div');
        root.className = 'nes-maze-view';
        if (this.ownKeys) {
            root.tabIndex = 0;
            root.addEventListener('keydown', (e) => this.handleKey(e, true));
            root.addEventListener('keyup', (e) => this.handleKey(e, false));
        }
        root.addEventListener('blur', () => this.releaseKeys());
        const bar = document.createElement('div');
        bar.className = 'nes-maze-bar';
        this.buildButton = this._btn('Build ROM', 'nes-maze-build', () => this.buildRom(), 'Build an NES ROM of the loaded world and play it');
        this.download = document.createElement('a');
        this.download.className = 'nes-maze-download';
        this.download.textContent = 'Download .nes';
        this.download.hidden = true;
        this.pauseButton = this._btn('Pause', 'nes-maze-pause', () => (this.wanted ? this.stop() : this.start()));
        this.resetButton = this._btn('Reset', 'nes-maze-reset', () => this.reset(), 'Reset the console: the ROM restarts and gets its items again');
        this.saveButton = this._btn('Save state', 'nes-maze-save', () => this.saveState());
        this.loadButton = this._btn('Load state', 'nes-maze-load', () => this.loadState());
        bar.append(this.buildButton, this.download, this.pauseButton, this.resetButton, this.saveButton, this.loadButton);
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'nes-maze-screen';
        this.canvas.width = NES_W;
        this.canvas.height = NES_H;
        this.ctx = this.canvas.getContext('2d');
        this.image = this.ctx.createImageData(NES_W, NES_H);
        this.pixels = new Uint32Array(this.image.data.buffer);
        this.statusEl = document.createElement('div');
        this.statusEl.className = 'nes-maze-status';
        this.messageEl = document.createElement('div');
        this.messageEl.className = 'nes-maze-message';
        this.changedEl = document.createElement('div');
        this.changedEl.className = 'nes-maze-changed';
        const keys = document.createElement('div');
        keys.className = 'nes-maze-keys';
        keys.textContent = 'Click the screen, then: arrows / WASD move, Space or Z = A (wait), X = B, Enter = Start, Shift = Select.';
        // ⛓ nes-maze-rom S6b (⚖ the maintainer 2026-12-14 f8763ea4): the root is the SCREEN alone (the canvas and the
        // data-* mirrors); the host places the ROM controls (the bar, the status and message lines) and the key help
        // in its own sections under it (the Maze panel: "NES ROM" and "Keys").
        root.append(this.canvas);
        const controls = document.createElement('div');
        controls.className = 'nes-maze-controls';
        controls.append(bar, this.changedEl, this.statusEl, this.messageEl);
        this.canvas.addEventListener('click', () => (this.ownKeys ? root : root.closest('[tabindex]') ?? root).focus?.());
        this.rootElement = root;
        this.controlsElement = controls;
        this.keysElement = keys;
    }

    _subscribe() {
        const on = (event, fn) => {
            eventBus.subscribe(event, fn, 'mazeRoom');
            this._unsubs.push(() => eventBus.unsubscribe(event, fn, 'mazeRoom'));
        };
        on('stateManager:rawJsonDataLoaded', (payload) => {
            this.rulesPayload = payload; // a build that is running sees it is out of date and starts again (`buildRom`)
            this.placeIsOld = true;
            if (this.session) {
                this._endSession();
                this._say('A new world was loaded: press Build ROM to play it.');
            }
        });
        on('stateManager:snapshotUpdated', (data) => {
            if (data?.snapshot) this.session?.applySnapshot(data.snapshot);
        });
    }

    _say(text, refusal = false) {
        this.message = text;
        this.refusal = refusal;
        this.messageEl.textContent = text;
        this.messageEl.classList.toggle('nes-maze-refusal', refusal);
    }

    /** The app adapter the session talks to (the dispatcher and gameState). */
    _app() {
        const dispatcher = this.getDispatcher();
        // S11: the maze panel's own collector (forced, local, never a server check; a held event is not sent again)
        const events = createObstacleEventCollector({
            checkLocation: (...args) => stateManagerProxySingleton.checkLocation(...args),
            getSnapshot: () => stateManagerProxySingleton.getLatestStateSnapshot?.() ?? null,
            onCollected: this.onCollected,
        });
        return {
            collectEvent: (name) => { if (events.collect([name]).length > 0) this.recorder?.opened?.(); },
            // S14: the maze panel's own list. With no AP state the panel keeps none either.
            remember: (place) => {
                if (!stateManagerProxySingleton.getLatestStateSnapshot?.()) return false;
                mazeObstacleMemory.add([place]);
                return true;
            },
            remembered: (place) => mazeObstacleMemory.has(place),
            payStep: (step) => this.payStep?.(step),
            mayCross: (move) => this.mayCross?.(move) ?? true,
            noteInput: (step) => this.recorder?.noteInput(step),
            noteAnswer: (answer) => this.recorder?.noteAnswer(answer),
            startedOver: () => this.recorder?.startedOver(),
            stateLoaded: (how) => this.recorder?.stateLoaded(how),
            checkLocation: ({ locationName, regionName }, { fromLoop = false } = {}) => {
                this.recorder?.check(locationName);
                if ((askWalk(this, 'check', { locationName, regionName }) ?? false) !== false) return;
                dispatcher?.publish?.('system:locationCheck', { locationName, regionName, ...(fromLoop ? { fromLoop: true } : {}) }, { initialTarget: 'bottom' });
            },
            // S12 (⚖ the maintainer 2026-12-16 691fd225): the loop-mode gate, asked before an exit's move with the move's own
            // data, as the maze panel asks it (mazeRoomUI `_exitGate`); without the exit's name it would always say yes. No
            // loops module: nothing refuses.
            mayMove: (move) => {
                const answer = askWalk(this, 'mayMove', move);
                if (answer !== undefined) return answer;
                const gate = centralRegistry?.getPublicFunction?.('loops', 'gateSubstrateAction');
                return typeof gate !== 'function' || gate({ kind: 'move', regionName: move.sourceRegion, data: { ...move } }) !== false;
            },
            moveRegion: (move, { crossing = false } = {}) => {
                if (!crossing) this.recorder?.leave(move); // Loops takes the recording while the move is told
                if ((askWalk(this, 'move', { ...move, crossing }) ?? false) === false) dispatcher?.publish?.('user:regionMove', { ...move }, { initialTarget: 'bottom' });
                // the dispatcher chain runs synchronously: the app's answer is where it has the player now
                return getGameStateSingleton()?.getCurrentRegion?.() ?? null;
            },
            // S19: a move that names no exit, as the maze panel's own Reset Player publishes it. After a Reset (`fresh`) the path is
            // cut back to the player's last stay in that room, when it has one; a loaded state is a teleport, and its move is a step.
            putPlayer: (region, { fresh = false } = {}) => {
                const gs = getGameStateSingleton();
                const from = gs?.getCurrentRegion?.() ?? null;
                const back = fresh && gs?.isLoopModeActive !== true ? gs?.lastMoveInto?.(region) ?? null : null;
                if (from !== region) {
                    dispatcher?.publish?.('user:regionMove', { sourceRegion: from, targetRegion: region, exitName: null,
                        ...(back !== null ? { updatePath: false } : {}) }, { initialTarget: 'bottom' });
                }
                if (back !== null) gs.cutPathAfter(back);
            },
            whereIs: () => this._startPlace() ?? { region: getGameStateSingleton()?.getCurrentRegion?.() ?? null },
            // S19 (⚖ the maintainer 2026-12-21 918109fe): in loop mode the room is the loop's
            staysAt: ({ always = false } = {}) => {
                const gs = getGameStateSingleton();
                if (gs?.isLoopModeActive !== true && !always) return null;
                const region = gs.getCurrentRegion(), at = this.getResetPlace();
                return at?.region === region ? at : { region };
            },
            goal: () => this._say('Goal reached.'),
        };
    }

    startWalk(walk) {
        if (!this.session) return null;
        this.walk = walk;
        return this.session.startDrive();
    }

    endWalk(walk = this.walk, keys = []) {
        if (walk !== this.walk) return;
        this.walk = null;
        this.session?.endDrive(keys);
    }

    whenReady(fn) {
        if (!this.walk) return;
        this.start();
        this.session.drive.whenReady(fn);
    }

    /** False: the ROM did not come to rest. */
    instant() {
        if (!this.walk) return false;
        const rest = this.session.drive.run();
        this.draw();
        this._renderStatus();
        return rest;
    }

    /**
     * ⛓ S18 (⚖ the maintainer 2026-12-20 4d84b897): a region load put the player at `{ region, x, y }`: the console goes there
     * too, unless the load was its own exit's (`nesMazeSession.follow`). With no console, nothing: a new one asks for the place.
     */
    follow(at) {
        this.placeIsOld = false;
        this.session?.follow(at);
    }

    /** S19: where a new ROM starts: the player's place, or null (the world's start) when the app has them nowhere in the maze. */
    _startPlace() {
        const at = this.placeIsOld ? null : this.getPlace();
        return at && at.region === getGameStateSingleton()?.getCurrentRegion?.() ? at : null;
    }

    /**
     * The ROM of the loaded world, or null when the view was closed meanwhile. S18: a world loaded during the build makes it
     * start again from that one, so an old world's ROM never runs and its refusal is never shown. `asked` is compared with the
     * LOADED payload; the copy with the changed rooms is made in here, as late as it can be. The answer's `changed`: it has some.
     * A refusal's `fromChanges`: without them the world would build.
     */
    async _buildLoaded() {
        while (!this._destroyed) {
            const asked = this.rulesPayload;
            const over = () => this._destroyed || this.rulesPayload !== asked;
            let withoutChanges = null;
            try {
                const payload = asked ?? getLastRawJsonData();
                const rules = payload?.rawJsonData;
                if (!rules) throw new NesRomRefusal('no world is loaded: load a maze world first');
                const player = String(payload.selectedPlayerInfo?.playerId ?? '1');
                this.release = this.release ?? await fetchEngineRelease();
                const { release } = this;
                if (over()) continue;
                const played = this.withChanges(rules, player);
                this.changedRoom = null; // a CLOSE from here on is not in this ROM
                if (played !== rules) withoutChanges = () => buildNesRom({ rules, player, release });
                const rom = await buildNesRom({ rules: played, player, release });
                await loadJsnes();
                if (!over()) return { ...rom, changed: played !== rules };
            } catch (e) {
                if (!over() && e instanceof NesRomRefusal && withoutChanges) e.fromChanges = await withoutChanges().then(() => true, () => false);
                if (!over()) throw e;
            }
        }
        return null;
    }

    /**
     * Build the ROM of the loaded world and start it. `{ grantMode: 'held', autoplay: false }` is the tape row's:
     * a fresh console that does not run until the tape drives it. Resolves to the session, or null when refused or closed.
     */
    async buildRom({ grantMode = 'live', autoplay = true } = {}) {
        if (this.building) return null;
        this.building = true;
        this.buildButton.disabled = true;
        this._endSession();
        this.lastRefusal = null;
        this._say('Building the ROM…');
        try {
            const rom = await this._buildLoaded();
            if (!rom) return null;
            this.rom = rom;
            this.session = createNesMazeSession({
                rom: rom.bytes, built: rom.built, app: this._app(), grantMode, layout: this.release.layout,
                onFrame: (b) => { this.fb = b; },
            });
            const snap = stateManagerProxySingleton.getLatestStateSnapshot?.();
            if (snap) this.session.applySnapshot(snap);
            // S19 (⚖ the maintainer 2026-12-21 5dddbe40): in the player's room; a tape's presses start at the world's start
            const at = grantMode === 'live' ? this._startPlace() : null;
            if (at) this.session.follow(at);
            this.recorder?.rebuilt(at);
            this._setDownload(rom);
            this._say(`Built ${rom.fileName} (${rom.built.manifest.game}, rom_id ${rom.built.manifest.rom_id}).${rom.changed ? ` ${HAS_CHANGES_TEXT}` : ''}`);
            if (autoplay) this.start();
            return this.session;
        } catch (e) {
            if (e instanceof NesRomRefusal) this.lastRefusal = e;
            this._say(e instanceof NesRomRefusal ? `Cannot build: ${e.message}` : `Build failed: ${e.message}`, true);
            if (!(e instanceof NesRomRefusal)) console.error('[nesMaze] build failed', e);
            return null;
        } finally {
            this.building = false;
            this._renderStatus();
            this.onBuilt?.();
        }
    }

    _setDownload(rom) {
        if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
        this.downloadUrl = null;
        // a mixed world plays in the app only (⚖ the maintainer 2026-12-25 028b9ddf): the file alone would be a part of it
        this.download.hidden = this.session.tables.mixed;
        if (this.download.hidden) return;
        this.downloadUrl = URL.createObjectURL(new Blob([rom.bytes], { type: 'application/octet-stream' }));
        this.download.href = this.downloadUrl;
        this.download.download = rom.fileName;
    }

    _endSession() {
        this.changedRoom = null;
        this.stop();
        const { walk } = this;
        this.endWalk();
        this.session = null;
        walk?.gone?.();
        this.saved = null;
        this.fb = null;
    }

    start() {
        if (!this.session) return;
        this.wanted = true;
        this.pauseButton.textContent = 'Pause';
        if (this.still || this.running) return;
        this.running = true;
        const loop = this.loop = {}, on = () => this.running && this.loop === loop;
        this.lastTime = 0;
        this.acc = 0;
        // A frame can stop the loop and start it again (a move out of the maze and back): the loop that was stopped ends there.
        const tick = (t) => {
            if (!on()) return;
            if (this.lastTime) this.acc = Math.min(this.acc + (t - this.lastTime), FRAME_MS * 4);
            else this.acc = FRAME_MS;
            this.lastTime = t;
            let n = 0;
            while (this.acc >= FRAME_MS && n < 4 && on()) { this.session.frame(); this.acc -= FRAME_MS; n += 1; }
            if (n) { this.draw(); this._renderStatus(); }
            this.raf = requestAnimationFrame(tick);
        };
        this.raf = requestAnimationFrame(tick);
    }

    stop() {
        this.wanted = false;
        this._halt();
        this.pauseButton.textContent = 'Play';
        this._renderStatus();
    }

    _halt() {
        this.running = false;
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = null;
    }

    /** The panel is covered (`on`), or it isn't any more: what was wanted goes on. */
    standStill(on) {
        this.still = on;
        if (on) this._halt();
        else if (this.wanted) this.start();
    }

    draw() {
        const b = this.fb;
        if (!b) return;
        for (let i = 0; i < NES_W * NES_H; i++) this.pixels[i] = 0xFF000000 | b[i];
        this.ctx.putImageData(this.image, 0, 0);
    }

    reset() { if (this.session) { this.session.reset(); this._say('Reset.'); this._renderStatus(); } }
    saveState() {
        if (!this.session) return;
        this.saved = this.session.saveState();
        this._say(`State saved at frame ${this.saved.frames}.`);
    }
    loadState() {
        if (!this.session || !this.saved) return;
        if (!this.session.loadState(this.saved)) {
            if (!this.session.away()) this._say(otherRoomRefusal(this.saved.room), true); // elsewhere, the button is covered
            return;
        }
        this.draw();
        this._say(`State loaded (frame ${this.saved.frames}).`);
        this._renderStatus();
    }

    /** Release every held pad button (the keyboard left the panel). */
    releaseKeys() { this.held.clear(); this.session?.setButtons([]); }

    /** A key event for the pad. Returns true when it was one of the pad's keys (and it is consumed). */
    handleKey(e, down) {
        const button = keyButton(e.key);
        if (!button) return false;
        e.preventDefault();
        e.stopPropagation();
        if (down) this.held.add(button); else this.held.delete(button);
        this.session?.setButtons([...this.held]);
        return true;
    }

    /**
     * Replay a tape through the panel (the in-app row): a fresh console in grantMode 'held', the tape's presses at
     * their frames and each grant released when the AP state has given that item (polled; frames wait meanwhile).
     */
    async playTape(tape, { grantTimeoutMs = 10000, pollMs = 25 } = {}) {
        const s = await this.buildRom({ grantMode: 'held', autoplay: false });
        if (!s) return null;
        const waitGrant = async (item) => {
            const end = Date.now() + grantTimeoutMs;
            while (Date.now() < end) {
                if (s.heldGrants.includes(item)) return true;
                this.draw();
                this._renderStatus();
                await new Promise((r) => setTimeout(r, pollMs));
            }
            return false;
        };
        const result = await s.playTape(tape, { waitGrant });
        // after the tape: back to live play, with whatever the AP state gave that the tape never named
        s.grantMode = 'live';
        for (const id of [...s.heldGrants]) s.releaseGrant(id);
        this.draw();
        this._renderStatus();
        return result;
    }

    /** A CLOSE in the maze lab changed `room`: said while a ROM runs that was built before it. */
    roomChanged(room) {
        this.changedRoom = room;
        this._renderStatus();
    }

    /** ⚖ the maintainer 2026-12-22: no new ROM under a walk of the Bot, the queue or a recording. The view's own builds go on. */
    showBuildButton() { this.buildButton.disabled = this.building || this.isWalked(); }

    _renderStatus() {
        const s = this.session;
        this.showBuildButton();
        this.changedEl.textContent = s && this.changedRoom !== null ? changedAfterText(this.changedRoom) : '';
        if (!s) {
            const loaded = (this.rulesPayload ?? getLastRawJsonData())?.rawJsonData?.game_name;
            this.statusEl.textContent = loaded ? `Loaded world: ${loaded}. Press Build ROM to play it as an NES ROM.` : 'No world loaded.';
            for (const b of [this.pauseButton, this.resetButton, this.saveButton, this.loadButton]) b.disabled = true;
            return;
        }
        for (const b of [this.pauseButton, this.resetButton, this.saveButton]) b.disabled = false;
        this.loadButton.disabled = !this.saved;
        this._mirrorState(s);
        const m = this.rom.built.manifest;
        const locs = m.locations.filter((l) => !l.retired && l.opens !== 'memory').length;
        const items = s.itemCounts();
        this.statusEl.textContent = [
            `${m.game}  rom_id ${m.rom_id}  ${this.running ? 'running' : 'paused'}  frame ${s.frames}`,
            `state ${STATE_NAMES[s.romState()] ?? s.romState()}  room ${s.region() ?? '-'}  checks ${s.checksReported()}/${locs}${s.tables.mixed ? ' in the maze rooms' : ''}  items ${items.done}/${items.total}${s.goal() ? '  GOAL' : ''}`,
        ].join('\n');
    }

    /**
     * data-* mirrors of the console on the view's root (nes-maze-rom S6): what a scripted walk (the "NES maze view"
     * feature check) reads, since content files import nothing from the app. Nothing is drawn from them.
     *   data-room / data-x / data-y: the player's place (mailbox); data-rom-state: the mailbox's rom_state;
     *   data-frames: the console's frame count; data-running: the frame loop is on; data-held: the pad buttons held;
     *   data-cycles: the session's resyncs / resets / arrivals (a failure message names them).
     * From the debug mirror (its offset and fields read off the release's engine.layout.json, never a literal):
     *   data-rom-ready: the debug mirror's rom_state, written at the END of each ROM main-loop frame. The mailbox
     *     says PLAYING before ARRIVE's room draw; a press made during that draw is no input (draw_room re-reads the
     *     pad), so a script presses only once this says PLAYING too (measured: a key held from the first 6 frames
     *     after the mailbox's PLAYING never steps);
     *   data-menu-open: the pause menu is up (menu_open, engine 0.6.0); data-held-kinds: item ids with a count ≥ 1
     *     in the ROM's inventory; data-rom-inputs: the ROM's input / refusal / command counters.
     */
    _mirrorState(s) {
        const d = this.rootElement.dataset;
        const p = s.place();
        d.romState = String(s.romState());
        d.frames = String(s.frames);
        d.running = this.running ? '1' : '0';
        d.held = [...this.held].join('+');
        d.cycles = `resyncs ${s.resyncs} resets ${s.resets} arrivals ${s.arrivals}`;
        d.room = p.region ?? '';
        d.x = String(p.x);
        d.y = String(p.y);
        const L = this.release?.layout;
        const f = L?.debug_mirror?.fields;
        if (f?.menu_open !== undefined) {
            // A read-only test hook: these data-* fields are the app's only reads of the debug mirror.
            const base = parseInt(L.debug_mirror.offset, 16);
            const at = (k, i = 0) => s.emu.readMem(L.debug_mirror.space, base + parseInt(f[k], 16) + i);
            const dbg16 = (k) => at(k) | (at(k, 1) << 8);
            d.romReady = String(at('rom_state'));
            d.menuOpen = String(at('menu_open'));
            let kinds = 0;
            const items = at('item_count');
            for (let id = 1; id <= items; id++) if (at('inventory', id) > 0 && !s.tables.itemName.get(id)?.startsWith(PLACE_PREFIX)) kinds += 1;
            d.heldKinds = String(kinds);
            d.romInputs = `inputs ${dbg16('inputs')} refusals ${dbg16('refusals')} last_refused ${at('last_refused')} cmds ${dbg16('cmds')} last_cmd ${at('last_cmd')}`;
        }
    }

    destroy() {
        this._destroyed = true;
        this.stop();
        const { walk } = this;
        this.endWalk();
        walk?.gone?.(); // it can go on in the JS view, and on the next console, but not on this one
        for (const u of this._unsubs) u();
        this._unsubs = [];
        if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
        this.downloadUrl = null;
    }
}

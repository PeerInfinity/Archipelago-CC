/**
 * playthroughResult — ONE JSON FILE PER WHOLE-GAME SEEDLING RUN (slice playthrough-results1; ⚖ the maintainer 2026-12-28:
 * "one result file per run"). The whole-game players share it: walk-seedling-whole-game.mjs, probe-seedling-walk-order.mjs
 * and play-seedling-maze-whole-game.mjs. Each takes `--result-dir=<dir>` and has NO default: without it nothing is written.
 *
 * The file: `mode` (`PLAYTHROUGH_MODES`), `at` (the run's end, UTC), `reached`, `total`, `finished`, `stopped` (short plain
 * words for a reader who never saw the log), `error` (the bot's own words, one line), `seconds` (from the bot's Play to the end
 * of the run, loading left out; a run the stall rule ended counts to its last movement), `speed` (the game speed asked for; left out at 1), `how`, `seed`, `commit`. A key nobody knows
 * is left out. It is written under another name and renamed, so a reader never sees half a file.
 */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { readGameSpeed } from '../../frontend/modules/flashPanel/seedlingGameSpeedSettings.js';

export const PLAYTHROUGH_MODES = Object.freeze(['js', 'js-items', 'js-er', 'maze', 'maze-items', 'maze-er', 'maze-items-er', 'wasm', 'nes']);
/** The longest `error` kept: the run's log has the rest. */
export const ERROR_MAX = 400;

/** `--result-dir=`'s value as a folder; a shell leaves a `~/` after `=` alone, so it is read here. Empty → null (off). */
export function resultDirOf(value, home = homedir()) {
    if (!value) return null;
    return resolve(value === '~' || value.startsWith('~/') ? join(home, value.slice(1)) : value);
}

/**
 * `--speed=`'s value: the JS runtime's game speed (`flashPanel.seedlingJsSpeed`, whose own check this is). undefined → 1.
 * Throws by name on a value the setting would not take, and on any speed but 1 off the JS runtime, where the setting does
 * nothing.
 */
export function speedOf(value, { js }) {
    if (value === undefined || value === null) return 1;
    const r = value === '' ? { ok: false, reason: 'no number given' } : readGameSpeed(value);
    if (!r.ok) throw new Error(`--speed=${value}: ${r.reason}`);
    if (r.speed !== 1 && !js) throw new Error(`--speed=${value} is for the JS runtime only: the game speed setting does nothing on wasm`);
    return r.speed;
}

/** `level_099__r2c4` → 99; null when the region names no level. */
export function levelOf(region) {
    const m = /^level_0*(\d+)(?:__|$)/.exec(region ?? '');
    return m ? Number(m[1]) : null;
}

/** A location in plain words: `Level 071 - Chest` → `the Chest in level 71`; an obstacle's event → `an obstacle in level 58`. */
function placeWords(name) {
    const place = /^Level 0*(\d+) - (.+?)(?: \d+,\d+)?$/.exec(name ?? '');
    if (place) return `the ${place[2]} in level ${place[1]}`;
    const event = /^L(\d+) flag \d+:/.exec(name ?? '');
    return event ? `an obstacle in level ${event[1]}` : null;
}

/**
 * Where a run stopped, in short plain words: "level 99, way out to level 100". Read off the bot's status, which names the
 * exit or the place it could not walk to; `head` is the place it was after when the status names none.
 * `limit`: `time` (the run's budget ran out) or `stall` (nothing moved), said first.
 */
export function stoppedText({ status = null, region = null, head = null, limit = null } = {}) {
    const at = levelOf(region);
    const exit = /cannot walk to exit "[^"]*?-> ([^"]+)"/.exec(status ?? '');
    const place = /cannot walk to location "([^"]+)"/.exec(status ?? '');
    const to = exit ? levelOf(exit[1]) : null;
    let goal = null;
    if (exit) goal = to === null || to === at ? 'way to another part of the level' : `way out to level ${to}`;
    else {
        const words = placeWords(place?.[1] ?? head);
        if (words) goal = `on the way to ${words}`;
    }
    const why = limit === 'time' ? 'the time ran out' : limit === 'stall' ? 'nothing moved any more' : null;
    return [why, at === null ? null : `level ${at}`, goal].filter(Boolean).join(', ') || 'not known';
}

/** The bot's words on one line, without a home folder, cut at `ERROR_MAX`. Nothing → undefined. */
export function errorText(text, home = homedir()) {
    if (!text) return undefined;
    const line = text.split(home).join('~').replace(/\s+/g, ' ').trim();
    return line.length > ERROR_MAX ? `${line.slice(0, ERROR_MAX - 1)}…` : line;
}

/** A run's `seconds`: from Play to the end, or to the last movement when the stall rule ended it: the wait is the script's, not the run's. Times in ms. */
export const runSeconds = ({ playedAt, endedAt, movedAt, stalled }) => ((stalled ? movedAt : endedAt) - playedAt) / 1000;

/** The file's object. Throws on a mode the reader doesn't know. A finished run has no `stopped` and no `error`. */
export function playthroughResult({ mode, at = new Date(), reached = null, total = null, finished, stopped, error, seconds, speed = 1, how, seed, commit }) {
    if (!PLAYTHROUGH_MODES.includes(mode)) throw new Error(`playthrough result: unknown mode ${JSON.stringify(mode)}`);
    const row = {
        mode, at: `${at.toISOString().slice(0, 19)}Z`, reached, total, finished: finished === true,
        ...(finished === true ? {} : { stopped, error: errorText(error) }),
        seconds: Number.isFinite(seconds) ? Math.round(seconds) : undefined, speed: speed === 1 ? undefined : speed, how, seed, commit,
    };
    return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined && v !== null));
}

/** Write one result into `dir` (made when missing) and return the file's path. The name sorts by time. */
export function writePlaythroughResult(dir, result) {
    mkdirSync(dir, { recursive: true });
    const name = `${result.at.replace(/[-:]/g, '')}-${result.mode}`;
    const file = join(dir, `${name}.json`);
    const partial = join(dir, `.${name}.${process.pid}.partial`);
    writeFileSync(partial, `${JSON.stringify(result, null, 2)}\n`);
    renameSync(partial, file);
    return file;
}

/**
 * How the maze draws its queue entries: one sign per entry, for the panel's icon row and for a saved queue in the Loops
 * panel (the registry's `savedQueue.draw`). The words are `describeMazeAction`'s.
 */
import {
    ACTION_CROSS, ACTION_LOCATION_CHECK, ACTION_MOVE, ACTION_TURN, ACTION_USE, ACTION_WAIT, describeMazeAction,
} from './mazeKeys.js';

const SIGNS = Object.freeze({
    [ACTION_MOVE]: { N: '↑', S: '↓', E: '→', W: '←' },
    [ACTION_TURN]: { N: '⇡', S: '⇣', E: '⇢', W: '⇠' },
    [ACTION_WAIT]: '◌',
    [ACTION_LOCATION_CHECK]: '✓',
    [ACTION_USE]: '⚔',
    [ACTION_CROSS]: '⇥',
});

/** The sign of one entry; '?' for one the maze does not know. */
export function mazeActionSign(entry) {
    const sign = SIGNS[entry?.actionType];
    return (typeof sign === 'object' ? sign[entry.actionId] : sign) ?? '?';
}

/** What one entry says when it is pointed at, with how often it is done. */
export function mazeActionTitle(entry) {
    return describeMazeAction(entry) + (entry?.loops > 1 ? ` ×${entry.loops}` : '');
}

/** A recording's entries into `el`, one `.loop-queue-action` each (the look is the Loops panel's, `loop.css`). */
export function drawMazeLoopQueue(el, { recording }) {
    for (const entry of recording?.actions ?? []) {
        const chip = el.ownerDocument.createElement('span');
        chip.className = 'loop-queue-action';
        chip.textContent = mazeActionSign(entry) + (entry.loops > 1 ? ` ${entry.loops}` : '');
        chip.title = mazeActionTitle(entry);
        el.appendChild(chip);
    }
}

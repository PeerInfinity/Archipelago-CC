/**
 * How Idle Loops draws a saved queue in the Loops panel (the registry's `savedQueue.draw`; ⚖ the maintainer 2026-12-27): the
 * game's own picture of each action with its count. Also the one owner of the action names a player reads: the engine's names
 * are ids ("Buy Mana Z1"), the game shows others ("Buy Mana").
 */

/** Relative to the page, as the game's own frame is. */
const IMAGES = './modules/omsi-loops/img/';

/**
 * The names that no rule gives. From the game's texts (`omsi-loops/lang/en-EN/game.xml`), which only the game's frame loads,
 * and which are too big to fetch for this; `omsiLoopQueue.test.js` compares every action of the engine with them.
 */
const NAMES = Object.freeze({
    'Map': 'Purchase Map',
    'Mine Soulstones': 'Mine Soulstone',
    'Accept Donations': 'Collect Donation',
    'Gift Artifact': 'Donate Artifact',
    'Seek Citizenship': 'Citizenship',
    'Fight Frost Giants': 'Fight Giants',
    'Purchase Supplies': 'Buy Supplies',
    'Dead Trial': 'Trial of the Dead',
    'Fight Jungle Monsters': 'Fight Jungle',
    'Rescue Survivors': 'Rescue Survivor',
    'Explorers Guild': 'Explorers\' Guild',
    'Guild Assassin': 'Assassins Guild',
    'Secret Trial': 'Trial of Vanity',
    'Gods Trial': 'Trial of the Gods',
});

const isAssassination = (id) => id.startsWith('Assassin');

/** What the game calls an action: without the number of its town. */
export function omsiActionName(id) {
    return NAMES[id] ?? (isAssassination(id) ? 'Assassinate' : id.replace(/ ?Z\d$/u, ''));
}

/** The name of an action's picture: the engine's `imageName`. */
export function omsiActionImage(id) {
    if (isAssassination(id)) return 'assassin';
    return id.replace(/^\w|[A-Z]|\b\w|\s+/gu, (match, index) => {
        if (match.trim() === '') return '';
        return index === 0 ? match.toLowerCase() : match.toUpperCase();
    });
}

/** A recording's steps into `el`, one `.loop-queue-action` each, and ⇥ where it leaves the room. */
export function drawOmsiLoopQueue(el, { recording }) {
    const make = (tag, props, ...children) => {
        const made = Object.assign(el.ownerDocument.createElement(tag), props);
        made.append(...children);
        return made;
    };
    for (const { actionId = '?', loops = 1, disabled } of recording?.actions ?? []) {
        const name = omsiActionName(actionId);
        const times = loops === 1 ? '' : `×${loops}`; // the game keeps a step that was counted down to 0
        const picture = make('img', { alt: name, src: `${IMAGES}${encodeURIComponent(omsiActionImage(actionId))}.svg` });
        picture.addEventListener('error', () => picture.replaceWith(make('span', {}, name)));
        el.append(make('span', {
            className: `loop-queue-action omsi-queue-action${disabled ? ' switched-off' : ''}`,
            title: `${name}${times && ` ${times}`}${disabled ? ' (switched off)' : ''}`,
        }, picture, times));
    }
    if (recording?.exit) {
        const title = 'leaves this room';
        el.append(make('span', { className: 'loop-queue-action', title, role: 'img', ariaLabel: title }, '⇥'));
    }
}

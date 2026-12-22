/**
 * ⚖ the maintainer 2026-12-21 — what the Seedling lab answers when something would replace a person's work, case by case
 * (`watchKeepWork.js`). The real page behind it is the in-app row `seedling-lab-keeps-work`; the maze lab's half of the SOURCE
 * menu is `maze-lab-source-keeps-room`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK } from '../procgenCore/labOpening.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { goneWithEditsText } from '../procgenCore/setRoomTexts.js';
import {
    BY_EDIT, BY_OWN, BY_REMAKE, BY_ROOM, BY_SEND, BY_SOURCE, NOTHING_HELD, ROOM_CLOSED_TEXT, ROOM_ENDED_TEXT, keepWorkVerdict, refusingWhenOver,
} from './watchKeepWork.js';
import { handoverRefusalOf } from './watchSetIdentity.js';

const VIEWER = readFileSync(fileURLToPath(new URL('./watchViewer.js', import.meta.url)), 'utf8');
/** A set held, saved, with no room open; and one of its rooms open with an edit. */
const SET = Object.freeze({ ...NOTHING_HELD, heldSetId: 'mine' });
const ROOM = Object.freeze({ ...SET, openRoom: 0, roomEdits: 1 });
const refusal = (asked, held) => keepWorkVerdict(asked, held)?.refuse ?? null;

describe('a room of the set, open with edits', () => {
    it('the SOURCE and SIDE menus are refused', () => {
        expect(keepWorkVerdict({ by: BY_SOURCE }, ROOM)).toEqual({
            refuse: 'The source was not changed, because a room with edits is still open. CLOSE it first.', reason: REFUSED_ROOM_OPEN,
        });
    });

    it('a level by SEND is refused', () => {
        expect(keepWorkVerdict({ by: BY_SEND, what: 'level' }, ROOM)).toEqual({
            refuse: 'The level was not loaded, because a room with edits is still open. CLOSE it first.', reason: REFUSED_ROOM_OPEN, sendWhy: 'level-over-edits',
        });
    });

    it('a set by SEND is refused, over a room with edits and over a changed set', () => {
        for (const held of [ROOM, { ...SET, unsaved: true }]) {
            expect(keepWorkVerdict({ by: BY_SEND, what: 'levelset', setId: 'theirs' }, held)).toEqual({
                refuse: 'The set was not loaded, because this lab still holds unsaved work. CLOSE any open room and download your set, then press SEND again.',
                reason: REFUSED_UNSAVED_WORK,
            });
        }
    });

    it.each([
        ['a set', 'levelset', 'The set was not loaded, because a room with edits is still open. CLOSE it first.'],
        ['an overlay', 'overlay', 'The overlay was not loaded, because a room with edits is still open. CLOSE it first.'],
        ['a level', 'level', 'The level was not loaded, because a room with edits is still open. CLOSE it first.'],
    ])('the page\'s own load of %s is refused', (_n, what, text) => {
        expect(refusal({ by: BY_OWN, what }, ROOM)).toBe(text);
    });

    it('Edit ▸ of a set keeps the line it had', () => {
        expect(keepWorkVerdict({ by: BY_EDIT, what: 'levelset', setId: 'theirs' }, ROOM)).toEqual({
            refuse: `the HAND-OVER was REFUSED — ${handoverRefusalOf({ ...ROOM, handedSetId: 'theirs' })}`, reason: REFUSED_UNSAVED_WORK,
        });
    });
});

/** ⚖ the maintainer 2026-12-21 (a6417b4b): "CLOSE it first" would drop these edits. The same presses over a room that is still there are above. */
describe('a room open with edits that was removed from the set', () => {
    const TEXT = goneWithEditsText('level_10', 1, 'set');
    const GONE = Object.freeze({ ...ROOM, gone: TEXT });
    it.each([
        ['the SOURCE and SIDE menus', { by: BY_SOURCE }, 'The source was not changed. '],
        ['the page\'s own load of a set', { by: BY_OWN, what: 'levelset' }, 'The set was not loaded. '],
        ['…of an overlay', { by: BY_OWN, what: 'overlay' }, 'The overlay was not loaded. '],
        ['…of a level', { by: BY_OWN, what: 'level' }, 'The level was not loaded. '],
        ['a set by SEND', { by: BY_SEND, what: 'levelset', setId: 'theirs' }, 'The set was not loaded. '],
        ['an overlay by SEND', { by: BY_SEND, what: 'overlay' }, 'The overlay was not loaded. '],
        ['a level by SEND', { by: BY_SEND, what: 'level' }, 'The level was not loaded. '],
        ['Edit ▸ of another panel', { by: BY_EDIT, what: 'levelset', setId: 'theirs' }, ''],
    ])('%s: what keeps the edits, and the panel is sent to this line', (_n, asked, head) => {
        for (const hostRoomOpen of [false, true]) {
            expect(keepWorkVerdict(asked, { ...GONE, hostRoomOpen })).toEqual({
                refuse: `${head}"level_10" is no longer in this set, but it is still open with 1 edit(s). To keep them, undo set changes until it is back. CLOSE drops them.`,
                reason: REFUSED_UNSAVED_WORK,
            });
        }
    });
});

describe('an edited level that is no room of a set', () => {
    const LEVEL = Object.freeze({ ...NOTHING_HELD, editedLevel: 3 });
    it('the SOURCE and SIDE menus ask, with the level\'s own number', () => {
        expect(keepWorkVerdict({ by: BY_SOURCE }, LEVEL)).toEqual({ ask: 'Level 3 has unsaved edits. Discard them and change the source?' });
        expect(keepWorkVerdict({ by: BY_SOURCE }, { ...SET, editedLevel: 3 })).toEqual(keepWorkVerdict({ by: BY_SOURCE }, LEVEL)); // a set held too
        expect(keepWorkVerdict({ by: BY_SOURCE }, { ...LEVEL, editedLevel: 0 })).toEqual({ ask: 'Level 0 has unsaved edits. Discard them and change the source?' });
    });
});

describe('a level with unsaved edits, and something sent or opened over it', () => {
    const LEVEL = Object.freeze({ ...NOTHING_HELD, editedLevel: 3 });
    const REST = 'because level 3 has unsaved edits. Download the level or undo its edits, then press';
    it.each([
        ['a level by SEND', { by: BY_SEND, what: 'level' }, `The level was not loaded, ${REST} SEND again.`],
        ['a set by SEND', { by: BY_SEND, what: 'levelset', setId: 'theirs' }, `The set was not loaded, ${REST} SEND again.`],
        ['a panel\'s Edit ▸', { by: BY_EDIT, what: 'levelset', setId: 'theirs' }, `The room was not opened, ${REST} Edit ▸ again.`],
    ])('%s is refused', (_n, asked, text) => {
        expect(keepWorkVerdict(asked, LEVEL)).toEqual({ refuse: text, reason: REFUSED_UNSAVED_WORK });
    });

    it('the page\'s own load of a set or an overlay leaves the level where it is', () => {
        for (const what of ['levelset', 'overlay']) expect(refusal({ by: BY_OWN, what }, LEVEL)).toBe(null);
    });

    it('the page\'s own load of a level asks', () => {
        expect(keepWorkVerdict({ by: BY_OWN, what: 'level' }, LEVEL)).toEqual({ ask: 'Level 3 has unsaved edits. Discard them and load this level?' });
    });

    it('…also while a saved set is held', () => {
        expect(refusal({ by: BY_SEND, what: 'levelset', setId: 'theirs' }, { ...SET, editedLevel: 3 })).toBe(`The set was not loaded, ${REST} SEND again.`);
    });

    it('an unsaved set is named before the level', () => {
        expect(refusal({ by: BY_SEND, what: 'levelset', setId: 'theirs' }, { ...SET, unsaved: true, editedLevel: 3 })).toMatch(/still holds unsaved work/);
    });
});

/** ⚖ the maintainer 2026-12-22: EDIT's LOAD box refuses the payload of such a level, so the sentence names the button that keeps it. */
describe('a level from GENERATE that EDIT holds, with unsaved edits', () => {
    const MADE = Object.freeze({ ...NOTHING_HELD, editedLevel: 900, levelMade: true });
    const REST = 'because level 900 has unsaved edits. Press "Download the ROOM as OEL", then press';
    it.each([
        ['a level by SEND', { by: BY_SEND, what: 'level' }, `The level was not loaded, ${REST} SEND again.`],
        ['a set by SEND', { by: BY_SEND, what: 'levelset', setId: 'theirs' }, `The set was not loaded, ${REST} SEND again.`],
        ['an overlay by SEND', { by: BY_SEND, what: 'overlay' }, `The overlay was not loaded, ${REST} SEND again.`],
        ['a panel\'s Edit ▸', { by: BY_EDIT, what: 'levelset', setId: 'theirs' }, `The room was not opened, ${REST} Edit ▸ again.`],
    ])('%s is refused, and the button is named', (_n, asked, text) => {
        expect(keepWorkVerdict(asked, MADE)).toEqual({ refuse: text, reason: REFUSED_UNSAVED_WORK });
        expect(keepWorkVerdict(asked, { ...MADE, editedLevel: null })).toBe(null);
    });

    it('the button is called so on the page', () => {
        const html = readFileSync(fileURLToPath(new URL('./watch.html', import.meta.url)), 'utf8');
        expect(html).toContain('<button id="editDownloadOel">Download the ROOM as OEL</button>');
    });

    it('the questions are those of any level', () => {
        for (const asked of [{ by: BY_SOURCE }, { by: BY_OWN, what: 'level' }, { by: BY_ROOM, room: 0 }]) {
            expect(keepWorkVerdict(asked, MADE)).toEqual(keepWorkVerdict(asked, { ...MADE, levelMade: false }));
            expect(keepWorkVerdict(asked, MADE).ask).toMatch(/^Level 900 has unsaved edits\. Discard them and /);
        }
    });
});

describe('a set over a changed set, in another view than EDIT', () => {
    const KEPT = Object.freeze({ ...SET, unsaved: true, elsewhere: true });
    it('by SEND: the way out starts at the SOURCE menu', () => {
        expect(refusal({ by: BY_SEND, what: 'levelset', setId: 'theirs' }, KEPT)).toBe('The set was not loaded, because this lab still holds unsaved work. '
            + 'Set SOURCE to EDIT and download your set, then press SEND again.');
    });
    it('by Edit ▸: only the end of the sentence is another one', () => {
        const asked = { by: BY_EDIT, what: 'levelset', setId: 'theirs' };
        const [there, here] = [refusal(asked, KEPT), refusal(asked, { ...KEPT, elsewhere: false })];
        const END = 'Set SOURCE to EDIT and download your set, then press Edit ▸ again.';
        expect(there).toBe(here.replace('Download the set (or its bundle), or reload this page to discard it, then press Edit ▸ again.', END));
        expect(there.endsWith(` it was NOT replaced. ${END}`)).toBe(true);
    });
});

describe('an overlay by SEND', () => {
    it('is refused over a set with edits, downloaded or not', () => {
        for (const unsaved of [true, false]) {
            expect(keepWorkVerdict({ by: BY_SEND, what: 'overlay' }, { ...SET, unsaved, setOps: 1 })).toEqual({
                refuse: 'The overlay was not loaded, because the set in this lab has changes. Undo them, then press SEND again.', reason: REFUSED_UNSAVED_WORK,
            });
        }
    });
    it('is refused over a room with edits, with the panel\'s general word; the room is named before the set', () => {
        for (const setOps of [0, 1]) {
            expect(keepWorkVerdict({ by: BY_SEND, what: 'overlay' }, { ...ROOM, setOps })).toEqual({
                refuse: 'The overlay was not loaded, because a room with edits is still open. CLOSE it first.', reason: REFUSED_ROOM_OPEN, sendWhy: 'not-loaded',
            });
        }
    });
    it('is refused over an edited level; a changed set is named before the level', () => {
        const LEVEL = { ...SET, editedLevel: 3 };
        expect(keepWorkVerdict({ by: BY_SEND, what: 'overlay' }, LEVEL)).toEqual({
            refuse: 'The overlay was not loaded, because level 3 has unsaved edits. Download the level or undo its edits, then press SEND again.', reason: REFUSED_UNSAVED_WORK,
        });
        expect(refusal({ by: BY_SEND, what: 'overlay' }, { ...LEVEL, setOps: 1 })).toMatch(/the set in this lab has changes/);
    });
    it('goes onto a set without edits', () => {
        expect(refusal({ by: BY_SEND, what: 'overlay' }, SET)).toBe(null);
    });
});

describe('a room of the held set opened over an edited level', () => {
    it('asks, with both numbers', () => {
        expect(keepWorkVerdict({ by: BY_ROOM, room: 0 }, { ...SET, editedLevel: 3 })).toEqual({ ask: 'Level 3 has unsaved edits. Discard them and open room 0?' });
    });
});

/** `MADE`: GENERATE holds a level with unsaved edits and nothing else; `BOTH`: the person's changed set is kept as well. */
describe('a generated level with unsaved edits', () => {
    const MADE = { ...NOTHING_HELD, generated: true };
    const BOTH = { ...MADE, heldSetId: 'mine', unsaved: true, setOps: 1, elsewhere: true };
    const ASK = { ask: 'The generated level has unsaved edits. Discard them and go on?' };
    const text = (head, press) => `The ${head}, because the generated level has unsaved edits. Download the level or undo its edits, then press ${press} again.`;

    it.each([['alone', MADE], ['beside a changed set', BOTH]])('the menu and the buttons that make the level anew ask: %s', (_n, held) => {
        for (const source of ['edit', 'replay']) expect(keepWorkVerdict({ by: BY_SOURCE, source }, held)).toEqual(ASK);
        expect(keepWorkVerdict({ by: BY_REMAKE }, held)).toEqual(ASK);
        // ⚖ 909ccc05: these two show the level with its edits, as their buttons do
        for (const source of ['solve', 'manual']) expect(keepWorkVerdict({ by: BY_SOURCE, source }, held)).toBe(null);
    });

    it.each([
        ['a set by SEND', { by: BY_SEND, what: 'levelset', setId: 'theirs' }, text('set was not loaded', 'SEND')],
        ['an overlay by SEND', { by: BY_SEND, what: 'overlay' }, text('overlay was not loaded', 'SEND')],
        ['a level by SEND', { by: BY_SEND, what: 'level' }, text('level was not loaded', 'SEND')],
        ['Edit ▸', { by: BY_EDIT, what: 'levelset', setId: 'theirs' }, text('room was not opened', 'Edit ▸')],
    ])('%s is refused', (_n, asked, refuse) => {
        expect(keepWorkVerdict(asked, MADE)).toEqual({ refuse, reason: REFUSED_UNSAVED_WORK });
        expect(keepWorkVerdict(asked, { ...BOTH, unsaved: false, setOps: 0 })).toEqual({ refuse, reason: REFUSED_UNSAVED_WORK });
    });

    it('a changed set is named first, where it is in the way too', () => {
        expect(refusal({ by: BY_SEND, what: 'levelset', setId: 'theirs' }, BOTH)).toMatch(/this lab still holds unsaved work\. Set SOURCE to EDIT/);
        expect(refusal({ by: BY_SEND, what: 'overlay' }, BOTH)).toMatch(/the set in this lab has changes/);
        expect(refusal({ by: BY_EDIT, what: 'levelset', setId: 'theirs' }, BOTH)).toMatch(/^the HAND-OVER was REFUSED/);
        expect(refusal({ by: BY_SEND, what: 'level' }, BOTH)).toBe(text('level was not loaded', 'SEND'));
    });
});

describe('a room that is over, on the canvas', () => {
    const op = (tile) => ({ op: 'tile', tile });
    const shared = Object.freeze({
        name: 'toy', apply: (_r, o) => ({ ok: true, record: o.tile, description: 'painted' }), describe: () => 'painted', equal: (a, b) => a === b,
        writeOps: () => [], readCell: () => null, bounds: () => ({ w: 1, h: 1 }),
    });

    it.each([
        ['closed', 'This room is closed. Press OPEN to edit it again.'],
        ['ended', 'This room is no longer open. Press OPEN on a room of the set to edit it.'],
    ])('%s: refuses a finished press with its sentence, and takes it while the room is open', (how, text) => {
        let over = null;
        const session = createEditSession(refusingWhenOver(shared, () => over), 'a');
        expect(session.apply(op('b')).applied).toBe(true);
        over = how;
        expect(session.apply(op('c'))).toMatchObject({ ok: false, reason: `room-${how}`, description: text });
        expect([session.record(), session.ops().length]).toEqual(['b', 1]);
        over = null;
        expect(session.apply(op('c')).applied).toBe(true);
    });

    it('leaves another session on the shared adapter alone', () => {
        refusingWhenOver(shared, () => 'ended');
        expect(createEditSession(shared, 'a').apply(op('b')).applied).toBe(true);
        expect('pressRefusal' in shared).toBe(false);
    });

    it('the page asks before UNDO and REDO, which ask no adapter', () => {
        expect(VIEWER.match(/if \(refuseOnRoomOver\(\)\) return;/g)).toHaveLength(2);
        expect([ROOM_CLOSED_TEXT, ROOM_ENDED_TEXT]).toEqual(['This room is closed. Press OPEN to edit it again.',
            'This room is no longer open. Press OPEN on a room of the set to edit it.']);
    });
});

describe('nothing to lose: everything goes on', () => {
    const asks = [{ by: BY_SOURCE }, { by: BY_SEND, what: 'level' }, { by: BY_EDIT, what: 'levelset', setId: 'theirs' }, { by: BY_SEND, what: 'levelset', setId: 'theirs' },
        { by: BY_OWN, what: 'levelset' }, { by: BY_OWN, what: 'overlay' }, { by: BY_OWN, what: 'level' }, { by: BY_ROOM, room: 0 }, { by: BY_REMAKE }];
    it.each([
        ['nothing held', NOTHING_HELD], ['a saved set, no room open', SET], ['a room open without edits, or undone to none', { ...ROOM, roomEdits: 0 }],
    ])('%s', (_n, held) => {
        for (const ask of asks) expect(keepWorkVerdict(ask, held)).toBe(null);
    });
});

describe('the page', () => {
    it('asks before it checks a set or an overlay of its own, and not for a panel\'s document', () => {
        expect(VIEWER.match(/if \(!fromHost && \(refuseWhileHostRoomOpen\(\) \|\| refuseOverRoom\('(levelset|overlay)'\)\)\) return false;/g)).toHaveLength(2);
    });

    it('counts the open room\'s edits in one place', () => {
        expect(VIEWER.match(/openRoom !== null && session \?/g)).toHaveLength(1);
        expect(VIEWER).not.toMatch(/openRoom !== null[^\n]*session\??\.ops\(\)\.length > 0/);
    });
});
